import { describe, expect, it } from "vitest";
import { desistenciasNovas, erroDaFila, esqueceuDeFinalizar, faixaEspera, horaMarcada, horaPrevista, linkDoQr, textoEspera } from "./fila";
import { desenharQr } from "./qr";

const AGORA = "2027-01-04T15:00:00.000Z";
const daqui = (min: number) => new Date(Date.parse(AGORA) + min * 60_000).toISOString();

describe("desistências", () => {
  const d = (id: string, min: number) => ({ id, number: 1, name: "Ana", left_at: daqui(min), called_member_id: null, services: "Corte" });
  it("avisa só as recentes que ninguém fechou", () => {
    expect(desistenciasNovas({ now: AGORA, left: [d("a", -1), d("b", -29), d("c", -31), d("e", -2)] }, ["e"]).map((x) => x.id)).toEqual(["a", "b"]);
  });
  it("banco ainda sem a lista não quebra a tela", () => {
    expect(desistenciasNovas({ now: AGORA }, [])).toEqual([]);
  });
});

it("horário marcado diz quando é de amanhã, pelo dia do Brasil", () => {
  expect(horaMarcada("2027-01-04T18:40:00Z", AGORA)).toBe("15:40");
  expect(horaMarcada("2027-01-05T02:30:00Z", AGORA)).toBe("23:30");
  expect(horaMarcada("2027-01-05T14:00:00Z", AGORA)).toBe("amanhã às 11:00");
});

describe("espera", () => {
  it("o exemplo do plano: 75 min viram 1h10 a 1h35", () => {
    expect(textoEspera(daqui(75), AGORA)).toBe("entre 1h10 e 1h35");
  });
  it("sempre uma faixa, nunca um número só", () => {
    for (let m = 5; m < 400; m++) {
      const f = faixaEspera(m)!;
      expect(f.ate).toBeGreaterThan(f.de);
      expect(f.de).toBeGreaterThan(0);
    }
  });
  it("perto de zero e sem previsão", () => {
    expect(textoEspera(daqui(2), AGORA)).toBe("menos de 5 min");
    expect(textoEspera(daqui(-3), AGORA)).toBe("menos de 5 min");
    expect(textoEspera(null, AGORA)).toBeNull();
  });
  it("hora prevista no fuso do salão, de 5 em 5", () => {
    expect(horaPrevista(daqui(42))).toBe("12:45");
  });
  it("esqueceram de finalizar só depois de 1 hora", () => {
    expect(esqueceuDeFinalizar(daqui(-59), AGORA)).toBe(false);
    expect(esqueceuDeFinalizar(daqui(-61), AGORA)).toBe(true);
  });
});

describe("QR e mensagens", () => {
  it("desenha um quadrado com margem, e muda com o código", () => {
    const a = desenharQr(linkDoQr("https://zulan.com.br", "salao", "a".repeat(16)));
    const b = desenharQr(linkDoQr("https://zulan.com.br", "salao", "b".repeat(16)));
    expect(a.lado).toBeGreaterThanOrEqual(21 + 8);
    expect(a.caminho).toMatch(/^M\d+ \d+h1v1h-1z/);
    expect(a.caminho).not.toBe(b.caminho);
  });
  it("traduz o erro do banco e não mostra o que não conhece", () => {
    expect(erroDaFila({ message: "phone_in_queue" })).toMatch(/já tem uma senha/);
    expect(erroDaFila({ message: "xyz_interno" })).not.toMatch(/xyz/);
  });
});
