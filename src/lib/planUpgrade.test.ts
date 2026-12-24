import { describe, expect, it } from "vitest";
import {
  parseUpgradeReference,
  planForUpgradeEvent,
  upgradeCost,
  upgradeDueDate,
  upgradeReference,
} from "./planUpgrade";

const END = "2027-02-08T02:59:59.000Z"; // fim de 07/02 em Brasília; mês de 31 dias
const sub = { trial_ends_at: "2026-11-01T12:00:00Z", current_period_end: END };
const SALON = "11111111-2222-3333-4444-555555555555";

describe("upgradeCost", () => {
  it("mês inteiro paga a diferença inteira; metade paga metade", () => {
    expect(upgradeCost("basic", "pro", sub, new Date("2027-01-07T23:00:00Z"))).toEqual({ value: 30, days: 31 });
    expect(upgradeCost("basic", "pro", sub, new Date("2027-01-23T12:00:00Z"))).toEqual({ value: 14.52, days: 15 });
  });
  it("não cobra os dias que ainda são de teste grátis", () => {
    const trial = { ...sub, trial_ends_at: "2027-01-07T10:00:00Z" };
    expect(upgradeCost("basic", "pro", trial, new Date("2026-12-24T12:00:00Z")).value).toBe(30);
  });
  it("renovação paga adiantada: cobra os dois meses que faltam", () => {
    expect(upgradeCost("basic", "pro", sub, new Date("2026-12-24T12:00:00Z")).days).toBe(45);
  });
  it("abaixo do mínimo do Asaas, ou já vencido, não cobra", () => {
    expect(upgradeCost("basic", "pro", sub, new Date("2027-02-04T12:00:00Z")).value).toBe(0);
    expect(upgradeCost("basic", "pro", sub, new Date("2027-03-04T12:00:00Z")).value).toBe(0);
  });
});

it("a diferença vence em 3 dias, sem passar do fim do período", () => {
  expect(upgradeDueDate(END, new Date("2027-01-10T12:00:00Z"))).toBe("2027-01-13");
  expect(upgradeDueDate(END, new Date("2027-02-07T12:00:00Z"))).toBe("2027-02-07");
});

it("a referência vai e volta; outras são recusadas", () => {
  const ref = upgradeReference(SALON, "basic", "pro", END);
  expect(parseUpgradeReference(ref)).toEqual({ salonId: SALON, from: "basic", to: "pro", period: "2027-02-07" });
  expect(parseUpgradeReference(SALON)).toBeNull();
  expect(parseUpgradeReference(ref.replace(":pro:", ":vip:"))).toBeNull();
  expect(parseUpgradeReference(null)).toBeNull();
});

describe("planForUpgradeEvent", () => {
  const ref = { from: "basic", to: "pro", period: "2027-02-07" } as const;
  const row = (o = {}) => ({ plan: "basic", pending_plan: null, current_period_end: END, ...o });

  it("pagar libera; vencer sem pagar não muda nada", () => {
    expect(planForUpgradeEvent(row(), ref, "PAYMENT_CONFIRMED")).toBe("pro");
    expect(planForUpgradeEvent(row(), ref, "PAYMENT_OVERDUE")).toBeNull();
  });
  it("segundo aviso do cartão, no mês seguinte, não sobe o plano de graça", () => {
    const next = row({ current_period_end: "2027-03-08T02:59:59.000Z" });
    expect(planForUpgradeEvent(next, ref, "PAYMENT_RECEIVED")).toBeNull();
  });
  it("segundo aviso não desfaz uma descida agendada", () => {
    expect(planForUpgradeEvent(row({ plan: "pro", pending_plan: "basic" }), ref, "PAYMENT_RECEIVED")).toBeNull();
  });
  it("estorno da diferença volta ao plano anterior", () => {
    expect(planForUpgradeEvent(row({ plan: "pro" }), ref, "PAYMENT_REFUNDED")).toBe("basic");
  });
});
