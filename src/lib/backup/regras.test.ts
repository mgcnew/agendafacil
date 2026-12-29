import { describe, expect, it } from "vitest";
import { avaliar, maisRecente } from "./regras";

describe("cópia de segurança", () => {
  it("escolhe a mais recente e ignora o que não é pacote pronto", () => {
    expect(maisRecente([
      "zulan-20261228-033001.tar.gz", "zulan-20261229-033001.tar.gz",
      "zulan-20261230-033001.tar.gz.parcial", "zulan-20261231-033001", "../../etc/passwd", ".env",
    ])).toBe("zulan-20261229-033001.tar.gz");
    expect(maisRecente([])).toBeNull();
  });

  const agora = new Date("2026-12-29T15:00:00Z");
  const ha = (dias: number) => new Date(agora.getTime() - dias * 86_400_000);

  it("lembra quando nunca baixou ou passou uma semana", () => {
    expect(avaliar(ha(0.3), 1, null, agora).lembrar).toBe(true);
    expect(avaliar(ha(0.3), 1, ha(7).toISOString(), agora).lembrar).toBe(true);
    expect(avaliar(ha(0.3), 1, ha(6.9).toISOString(), agora).lembrar).toBe(false);
  });

  it("avisa quando a cópia automática falhou uma noite", () => {
    expect(avaliar(ha(1), 1, null, agora).atrasado).toBe(false);
    expect(avaliar(ha(1.6), 1, null, agora).atrasado).toBe(true);
  });
});
