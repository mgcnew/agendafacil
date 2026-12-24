/**
 * Regras de cobrança do Asaas que não dependem de rede nem de banco — ficam
 * aqui para serem testadas (asaasBilling.test.ts). O cliente HTTP mora em
 * ./asaas (server-only) e o webhook em app/api/asaas/webhook.
 */

export type SubStatusUpdate = "active" | "past_due" | "canceled";

/**
 * Evento de COBRANÇA do Asaas → status interno da assinatura.
 *
 * PAYMENT_DELETED fica de fora de propósito: o próprio Asaas apaga as
 * cobranças pendentes quando a assinatura é cancelada, e tratar isso como
 * "cancelado agora" cortava o acesso que a pessoa já tinha pago.
 */
export function statusForPaymentEvent(event?: string): SubStatusUpdate | null {
  switch (event) {
    case "PAYMENT_CONFIRMED":
    case "PAYMENT_RECEIVED":
      return "active";
    case "PAYMENT_OVERDUE":
      return "past_due";
    case "PAYMENT_REFUNDED":
    case "PAYMENT_CHARGEBACK_REQUESTED":
      return "canceled";
    default:
      return null;
  }
}

/** Eventos de ASSINATURA que significam que ela não cobra mais. */
export function isSubscriptionEndedEvent(event?: string): boolean {
  return event === "SUBSCRIPTION_DELETED" || event === "SUBSCRIPTION_INACTIVATED";
}

/**
 * Fim do período coberto por uma cobrança paga. A mensalidade é paga
 * adiantada: a cobrança que vence em D cobre de D até D + 1 mês. Antes o
 * webhook gravava o próprio D, e a "próxima renovação" aparecia no passado.
 * Dia que não existe no mês seguinte (31/01) cai no último dia (28/02).
 *
 * Vale até 23:59:59 de Brasília desse dia (02:59:59Z do dia seguinte): a
 * data do Asaas é de calendário brasileiro, e meia-noite UTC aparecia na tela
 * como o dia anterior.
 */
export function periodEndFromDueDate(dueDate: string): string {
  const [y, m, d] = dueDate.slice(0, 10).split("-").map(Number);
  const lastDayNext = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d, lastDayNext), 23 + 3, 59, 59)).toISOString();
}

/** Dias de acesso depois do vencimento. Quem libera é o SQL `salon_access_status`: mude nos dois. */
export const GRACE_DAYS = 3;

/** Fim da tolerância, se o salão está usando esses dias agora. Só para textos. */
export function graceUntil(
  sub: { status: string; trial_ends_at: string; current_period_end: string | null },
  now: Date = new Date(),
): string | null {
  if (sub.status !== "past_due" && sub.status !== "trialing") return null;
  const due = new Date(sub.current_period_end ?? sub.trial_ends_at);
  if (sub.status === "trialing" && due > now) return null;
  const end = new Date(due.getTime() + GRACE_DAYS * 86_400_000);
  return end > now ? end.toISOString() : null;
}

type SubscriptionState = {
  status: string;
  pending_plan: string | null;
  current_period_end: string | null;
};

export type WebhookDecision = {
  status: "trialing" | SubStatusUpdate;
  /** Só vem quando muda. */
  current_period_end?: string;
  /** Aplicar o plano agendado (pending_plan) agora. */
  applyPendingPlan?: boolean;
  /** A assinatura acabou: soltar o id e o agendamento. */
  ended?: boolean;
  /** O dinheiro voltou: parar de cobrar no Asaas também. */
  cancelAtAsaas?: boolean;
} | null;

/**
 * O que um aviso do Asaas muda na assinatura do salão. null = nada.
 *
 * A mesma cobrança gera mais de um aviso: no cartão, CONFIRMED na hora e
 * RECEIVED uns 30 dias depois. Por isso um pagamento só conta quando AUMENTA o
 * período coberto. Antes, o segundo aviso do mês anterior reativava quem estava
 * devendo o mês atual e aplicava antes da hora a descida de plano agendada.
 */
export function decideWebhookUpdate(
  row: SubscriptionState,
  event: string | undefined,
  dueDate: string | undefined,
  now: Date = new Date(),
): WebhookDecision {
  if (isSubscriptionEndedEvent(event)) {
    // Nunca pagou e ainda está no teste grátis: desistir não tira o teste.
    // Nos demais, o período já pago continua valendo até o fim.
    return { status: row.status === "trialing" ? "trialing" : "canceled", ended: true };
  }

  const next = statusForPaymentEvent(event);
  if (!next) return null;

  // Estorno/contestação: o dinheiro voltou, então o acesso acaba agora.
  if (next === "canceled") {
    return { status: "canceled", current_period_end: now.toISOString(), ended: true, cancelAtAsaas: true };
  }

  const covers = dueDate ? periodEndFromDueDate(dueDate) : null;
  const alreadyCovered =
    !!covers && !!row.current_period_end && new Date(covers) <= new Date(row.current_period_end);
  if (alreadyCovered) return null;

  // Quem já cancelou não vira "inadimplente" por uma cobrança velha.
  if (next === "past_due") return row.status === "canceled" ? null : { status: "past_due" };

  return {
    status: "active",
    ...(covers ? { current_period_end: covers } : {}),
    ...(row.pending_plan ? { applyPendingPlan: true } : {}),
  };
}

type PaymentLike = { status: string; dueDate: string; invoiceUrl: string | null };

/**
 * Cobrança que a pessoa deve pagar agora: a pendente ou vencida mais antiga.
 * Antes pegava a primeira da lista, que podia ser uma fatura já paga.
 */
export function pickPayablePayment<T extends PaymentLike>(payments: T[]): T | null {
  const open = payments.filter(
    (p) => (p.status === "PENDING" || p.status === "OVERDUE") && p.invoiceUrl,
  );
  if (!open.length) return null;
  return [...open].sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1))[0];
}

/**
 * Primeira cobrança de uma assinatura nova: no fim do teste grátis ou do
 * período já pago (quem cancelou e volta não paga duas vezes o mesmo mês);
 * se ambos já passaram, amanhã. Formato YYYY-MM-DD, no fuso de Brasília.
 */
export function firstDueDate(
  trialEndsAt: string | null,
  periodEnd: string | null,
  now: Date = new Date(),
): string {
  const amanha = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const candidatos = [trialEndsAt, periodEnd]
    .filter((x): x is string => !!x)
    .map((x) => new Date(x))
    .filter((d) => d > now);
  const due = candidatos.length
    ? new Date(Math.max(...candidatos.map((d) => d.getTime())))
    : amanha;
  // Data de calendário em Brasília: o fim do período é 23:59 daqui, que em
  // UTC já é o dia seguinte.
  return due.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}
