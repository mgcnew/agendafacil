import { describe, it, expect } from "vitest";
import {
  decideWebhookUpdate,
  firstDueDate,
  graceUntil,
  isSubscriptionEndedEvent,
  periodEndFromDueDate,
  pickPayablePayment,
  statusForPaymentEvent,
} from "./asaasBilling";

describe("statusForPaymentEvent", () => {
  it("pagamento confirmado ou recebido ativa", () => {
    expect(statusForPaymentEvent("PAYMENT_CONFIRMED")).toBe("active");
    expect(statusForPaymentEvent("PAYMENT_RECEIVED")).toBe("active");
  });

  it("vencido vira inadimplente; estorno e contestação cancelam", () => {
    expect(statusForPaymentEvent("PAYMENT_OVERDUE")).toBe("past_due");
    expect(statusForPaymentEvent("PAYMENT_REFUNDED")).toBe("canceled");
    expect(statusForPaymentEvent("PAYMENT_CHARGEBACK_REQUESTED")).toBe("canceled");
  });

  // O Asaas apaga as pendentes ao cancelar a assinatura: não pode cortar o
  // período que a pessoa já pagou.
  it("cobrança apagada não mexe no status", () => {
    expect(statusForPaymentEvent("PAYMENT_DELETED")).toBeNull();
  });

  it("eventos que não interessam são ignorados", () => {
    expect(statusForPaymentEvent("PAYMENT_CREATED")).toBeNull();
    expect(statusForPaymentEvent(undefined)).toBeNull();
  });
});

describe("isSubscriptionEndedEvent", () => {
  it("reconhece assinatura apagada ou inativada", () => {
    expect(isSubscriptionEndedEvent("SUBSCRIPTION_DELETED")).toBe(true);
    expect(isSubscriptionEndedEvent("SUBSCRIPTION_INACTIVATED")).toBe(true);
    expect(isSubscriptionEndedEvent("SUBSCRIPTION_UPDATED")).toBe(false);
  });
});

describe("periodEndFromDueDate", () => {
  // Fim do dia em Brasília (UTC-3), para a data da tela não voltar um dia.
  it("cobre um mês a partir do vencimento", () => {
    expect(periodEndFromDueDate("2026-11-10")).toBe("2026-12-11T02:59:59.000Z");
  });

  it("vira o ano", () => {
    expect(periodEndFromDueDate("2026-12-15")).toBe("2027-01-16T02:59:59.000Z");
  });

  it("dia que não existe no mês seguinte cai no último dia", () => {
    expect(periodEndFromDueDate("2027-01-31")).toBe("2027-03-01T02:59:59.000Z");
    expect(periodEndFromDueDate("2028-01-31")).toBe("2028-03-01T02:59:59.000Z");
  });
});

describe("graceUntil", () => {
  const sub = (o = {}) => ({
    status: "past_due",
    trial_ends_at: "2026-11-01T12:00:00.000Z",
    current_period_end: "2026-12-11T02:59:59.000Z" as string | null,
    ...o,
  });

  it("dá 3 dias depois do fim do período pago, e nem um segundo a mais", () => {
    expect(graceUntil(sub(), new Date("2026-12-11T12:00:00Z"))).toBe("2026-12-14T02:59:59.000Z");
    expect(graceUntil(sub(), new Date("2026-12-14T02:59:59Z"))).toBeNull();
  });

  it("na primeira cobrança conta do fim do teste grátis", () => {
    const first = sub({ status: "trialing", current_period_end: null });
    expect(graceUntil(first, new Date("2026-10-30T12:00:00Z"))).toBeNull();
    expect(graceUntil(first, new Date("2026-11-02T12:00:00Z"))).toBe("2026-11-04T12:00:00.000Z");
  });

  it("não vale para quem está em dia ou cancelou", () => {
    const now = new Date("2026-12-11T12:00:00Z");
    expect(graceUntil(sub({ status: "active" }), now)).toBeNull();
    expect(graceUntil(sub({ status: "canceled" }), now)).toBeNull();
  });
});

describe("decideWebhookUpdate", () => {
  const row = (o: Partial<Parameters<typeof decideWebhookUpdate>[0]> = {}) => ({
    status: "active",
    pending_plan: null,
    current_period_end: periodEndFromDueDate("2026-12-10"),
    ...o,
  });

  it("primeiro pagamento ativa e cobre um mês", () => {
    expect(
      decideWebhookUpdate(row({ status: "trialing", current_period_end: null }), "PAYMENT_CONFIRMED", "2026-12-10"),
    ).toEqual({ status: "active", current_period_end: periodEndFromDueDate("2026-12-10") });
  });

  it("renovação estende o período e aplica a descida de plano agendada", () => {
    expect(decideWebhookUpdate(row({ pending_plan: "basic" }), "PAYMENT_CONFIRMED", "2027-01-10")).toEqual({
      status: "active",
      current_period_end: periodEndFromDueDate("2027-01-10"),
      applyPendingPlan: true,
    });
  });

  // Cartão: RECEIVED da mesma cobrança chega uns 30 dias depois do CONFIRMED.
  it("segundo aviso da mesma cobrança não antecipa a descida de plano", () => {
    expect(decideWebhookUpdate(row({ pending_plan: "basic" }), "PAYMENT_RECEIVED", "2026-12-10")).toBeNull();
  });

  it("segundo aviso do mês anterior não reativa quem está devendo", () => {
    expect(decideWebhookUpdate(row({ status: "past_due" }), "PAYMENT_RECEIVED", "2026-12-10")).toBeNull();
  });

  it("pagar a mensalidade atrasada reativa", () => {
    expect(decideWebhookUpdate(row({ status: "past_due" }), "PAYMENT_RECEIVED", "2027-01-10")?.status).toBe("active");
  });

  it("vencimento novo deixa pendente; o de um mês já pago é ignorado", () => {
    expect(decideWebhookUpdate(row(), "PAYMENT_OVERDUE", "2027-01-10")).toEqual({ status: "past_due" });
    expect(decideWebhookUpdate(row(), "PAYMENT_OVERDUE", "2026-12-10")).toBeNull();
    expect(decideWebhookUpdate(row({ status: "canceled" }), "PAYMENT_OVERDUE", "2027-01-10")).toBeNull();
  });

  it("desistir sem ter pago mantém o teste grátis; depois de pagar, cancela", () => {
    expect(decideWebhookUpdate(row({ status: "trialing" }), "SUBSCRIPTION_DELETED", undefined)).toEqual({
      status: "trialing",
      ended: true,
    });
    expect(decideWebhookUpdate(row(), "SUBSCRIPTION_DELETED", undefined)).toEqual({ status: "canceled", ended: true });
  });

  it("estorno corta o acesso na hora e para a cobrança", () => {
    const now = new Date("2026-12-24T12:00:00Z");
    expect(decideWebhookUpdate(row(), "PAYMENT_REFUNDED", "2026-12-10", now)).toEqual({
      status: "canceled",
      current_period_end: now.toISOString(),
      ended: true,
      cancelAtAsaas: true,
    });
  });
});

describe("pickPayablePayment", () => {
  const p = (status: string, dueDate: string, invoiceUrl: string | null = "u-" + dueDate) => ({
    status,
    dueDate,
    invoiceUrl,
  });

  it("ignora fatura paga e pega a aberta mais antiga", () => {
    const got = pickPayablePayment([
      p("RECEIVED", "2026-10-10"),
      p("PENDING", "2026-12-10"),
      p("OVERDUE", "2026-11-10"),
    ]);
    expect(got?.dueDate).toBe("2026-11-10");
  });

  it("sem fatura aberta, não devolve nada", () => {
    expect(pickPayablePayment([p("RECEIVED", "2026-10-10"), p("PENDING", "2026-11-10", null)])).toBeNull();
  });
});

describe("firstDueDate", () => {
  const now = new Date("2026-11-24T12:00:00Z");

  it("no teste grátis, cobra no fim do teste", () => {
    expect(firstDueDate("2026-12-05T10:00:00Z", null, now)).toBe("2026-12-05");
  });

  it("quem cancelou e volta dentro do período pago só paga no fim dele", () => {
    expect(firstDueDate("2026-07-01T00:00:00Z", periodEndFromDueDate("2026-11-20"), now)).toBe("2026-12-20");
  });

  it("tudo vencido: amanhã", () => {
    expect(firstDueDate("2026-07-01T00:00:00Z", "2026-10-01T00:00:00Z", now)).toBe("2026-11-25");
    expect(firstDueDate(null, null, now)).toBe("2026-11-25");
  });
});
