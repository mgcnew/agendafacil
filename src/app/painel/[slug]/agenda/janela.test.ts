import { describe, expect, it } from "vitest";
import { acrescentar, bloqueiosDos, diasDaVisao, horariosDos, juntarBloqueios, juntarHorarios } from "./janela";

const em = (id: string, dia: string, h = "10:00") => ({ id, starts_at: new Date(`${dia}T${h}:00`).toISOString() });
const bl = (id: string, de: string, ate: string) => ({
  id, starts_at: new Date(`${de}:00`).toISOString(), ends_at: new Date(`${ate}:00`).toISOString(),
});

describe("janela da agenda", () => {
  it("o mês cobre a semana e o dia de qualquer data dele", () => {
    for (const data of ["2026-12-01", "2026-12-31", "2027-02-28", "2026-08-31"]) {
      const mes = new Set(diasDaVisao("mes", data));
      expect(mes.size).toBe(42);
      expect(diasDaVisao("semana", data).every((d) => mes.has(d))).toBe(true);
      expect(diasDaVisao("dia", data)).toEqual([data]);
    }
    expect(diasDaVisao("semana", "2026-12-29")[0]).toBe("2026-12-28");
    // Domingo fecha a semana, não abre a próxima.
    expect(diasDaVisao("semana", "2026-12-27")[0]).toBe("2026-12-21");
    expect(diasDaVisao("mes", "2026-12-29")[0]).toBe("2026-11-30");
  });

  it("a busca do dia não apaga os outros dias e tira quem foi embora", () => {
    const atual = [em("a", "2026-12-28"), em("b", "2026-12-29"), em("c", "2026-12-29", "15:00")];
    const r = juntarHorarios(atual, [em("b", "2026-12-29", "16:00")], ["2026-12-29"]);
    expect(r.map((x) => x.id)).toEqual(["a", "b"]);
  });

  it("quem mudou de dia não aparece duas vezes", () => {
    const r = juntarHorarios([em("a", "2026-12-28")], [em("a", "2026-12-29")], ["2026-12-29"]);
    expect(r).toHaveLength(1);
    expect(horariosDos(r, ["2026-12-28"])).toHaveLength(0);
  });

  it("a busca antecipada não passa por cima do que já mudou na tela", () => {
    const tela = [{ ...em("a", "2026-12-29"), status: "confirmed" }];
    const r = acrescentar(tela, [{ ...em("a", "2026-12-29"), status: "pending" }, { ...em("b", "2026-12-30"), status: "pending" }]);
    expect(r.map((x) => x.status)).toEqual(["confirmed", "pending"]);
  });

  it("bloqueio que atravessa dias aparece nos dois e some quando removido", () => {
    const b = bl("x", "2026-12-28T20:00", "2026-12-29T10:00");
    expect(bloqueiosDos([b], ["2026-12-29"])).toHaveLength(1);
    expect(bloqueiosDos([b], ["2026-12-30"])).toHaveLength(0);
    expect(juntarBloqueios([b], [], ["2026-12-29"])).toHaveLength(0);
  });
});
