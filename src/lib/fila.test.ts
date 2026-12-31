import { describe, expect, it } from "vitest";
import { erroDaFila, esqueceuDeFinalizar, faixaEspera, horaPrevista, linkDoQr, textoEspera } from "./fila";
import { desenharQr } from "./qr";

const AGORA = "2027-01-04T15:00:00.000Z";
const daqui = (min: number) => new Date(Date.parse(AGORA) + min * 60_000).toISOString();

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
