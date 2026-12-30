import { describe, expect, it } from "vitest";
import { avisoAssinatura, diasAte } from "./avisosAssinatura";

const agora = new Date("2027-01-10T15:00:00Z");
/** Fim do dia em Brasília, como o webhook grava. */
const fim = (dia: string) => new Date(Date.parse(`${dia}T23:59:59-03:00`)).toISOString();
const teste = (dia: string) => ({ status: "trialing", trial_ends_at: fim(dia), current_period_end: null });
const com = (status: string, dia: string | null) => ({ status, trial_ends_at: fim("2026-12-01"), current_period_end: dia && fim(dia) });

describe("diasAte", () => {
  it("conta dias de calendário no Brasil", () => {
    expect(diasAte(fim("2027-01-10"), agora)).toBe(0);
    expect(diasAte(fim("2027-01-11"), agora)).toBe(1);
    // 01h em UTC ainda é o dia anterior em Brasília.
    expect(diasAte(fim("2027-01-10"), new Date("2027-01-10T01:00:00Z"))).toBe(1);
  });
});

describe("avisoAssinatura", () => {
  it("teste grátis: avisa a partir de 7 dias e reaparece em 3 e 1", () => {
    expect(avisoAssinatura(teste("2027-01-18"), false, agora)).toBeNull();
    const ids = ["2027-01-17", "2027-01-15", "2027-01-13", "2027-01-12", "2027-01-11"].map(
      (d) => avisoAssinatura(teste(d), false, agora)!.id.split("-").at(-1),
    );
    expect(ids).toEqual(["7", "7", "3", "3", "1"]);
    expect(avisoAssinatura(teste("2027-01-11"), false, agora)!.message).toContain("amanhã (11/01)");
  });

  it("teste acabou sem assinar: a tela de bloqueio cuida disso", () => {
    expect(avisoAssinatura(teste("2027-01-09"), false, agora)).toBeNull();
  });

  it("mensalidade: avisa 3 dias antes", () => {
    expect(avisoAssinatura(com("active", "2027-01-14"), true, agora)).toBeNull();
    expect(avisoAssinatura(com("active", "2027-01-13"), true, agora)!.message).toContain("vence em 3 dias (13/01)");
    expect(avisoAssinatura(com("active", "2027-01-10"), true, agora)!.message).toContain("vence hoje");
  });

  it("primeira mensalidade no fim do teste não vira aviso de escolher plano", () => {
    expect(avisoAssinatura(teste("2027-01-12"), true, agora)!.message).toContain("mensalidade");
    expect(avisoAssinatura(teste("2027-01-16"), true, agora)).toBeNull();
  });

  it("cortesia e demonstração não recebem aviso", () => {
    expect(avisoAssinatura(com("active", null), false, agora)).toBeNull();
    expect(avisoAssinatura(com("active", "2027-01-11"), false, agora)).toBeNull();
  });

  it("atraso: diz até quando e volta no dia seguinte", () => {
    const a = avisoAssinatura(com("past_due", "2027-01-09"), true, agora)!;
    expect(a.message).toContain("liberado até 12/01");
    expect(a.id).toBe("atraso-2027-01-10");
    expect(avisoAssinatura(com("past_due", "2027-01-05"), true, agora)).toBeNull();
  });

  it("cancelada: avisa o fim do acesso e sugere baixar os dados", () => {
    expect(avisoAssinatura(com("canceled", "2027-01-30"), false, agora)).toBeNull();
    expect(avisoAssinatura(com("canceled", "2027-01-13"), false, agora)!.message).toContain("Baixe uma cópia");
    expect(avisoAssinatura(com("canceled", "2027-01-09"), false, agora)).toBeNull();
  });
});
