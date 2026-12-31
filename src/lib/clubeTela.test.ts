import { describe, expect, it } from "vitest";
import { avisoCobertura, diasTexto, incluidosNoPlano, seloCobertura, situacaoAssinante, sobraDoPlano, type Cobertura, type LinhaCobertura, type MeuClube } from "./clube";
import { descontoDoVale, type ValeConquista } from "./checkout";

const linha = (o: Partial<LinhaCobertura>): LinhaCobertura => ({ line_id: "l", service_id: "corte", name: "Corte", price: 50, source: null, reason: null, plan: null, used: null, total: null, ...o });
const cob = (...lines: LinhaCobertura[]): Cobertura => ({ id: "a", covered: 0, lines });

describe("textos do painel", () => {
  it("dias da semana", () => {
    expect(diasTexto([4, 1, 3, 2])).toBe("seg a qui");
    expect(diasTexto([0, 1, 2, 3, 4, 5, 6])).toBe("todos os dias");
    expect(diasTexto([1, 3])).toBe("seg, qua");
  });
  it("selo conta o atendimento de agora; extra fora do plano não vira aviso", () => {
    expect(seloCobertura(cob(linha({ source: "club", used: 1, total: 4 })))).toBe("Clube 2/4");
    expect(seloCobertura(cob(linha({ source: "club", used: 9, total: null })))).toBe("Clube");
    expect(seloCobertura(cob(linha({ source: "package", used: 0, total: 5 })))).toBe("Pacote 1/5");
    expect(avisoCobertura(cob(linha({ reason: "not_in_plan" })))).toBeNull();
    expect(avisoCobertura(cob(linha({ reason: "late" })))).toBe("Corte: mensalidade atrasada. Cobrar normal.");
  });
  it("situação e sobra", () => {
    expect(situacaoAssinante("active", "2027-02-10", "2027-02-10")).toBe("atrasado");
    expect(situacaoAssinante("active", "2027-02-10", "2027-02-07")).toBe("vence");
    expect(situacaoAssinante("active", "2027-02-10", "2027-02-01")).toBe("ok");
    expect(situacaoAssinante("cancelled", "2027-02-10", "2027-02-01")).toBe("cancelado");
    expect(sobraDoPlano(100, 12.5, 5)).toBe(37.5);
  });
  it("serviço grátis da recompensa não desconta o que o plano já pagou", () => {
    const vale = { type: "service", service_id: "corte", service_price: 50, value: 0 } as ValeConquista;
    expect(descontoDoVale(vale, 30, [], [linha({ source: "club" })])).toBeNull();
    expect(descontoDoVale(vale, 80, [], [linha({ source: "club" }), linha({})])).toBe(50);
  });
});

describe("preço no link da cliente", () => {
  const clube: MeuClube = {
    plan: "Clube", starts_on: "2027-01-10", renews_on: "2027-02-10", cancelled: false, weekdays: [1, 2, 3, 4], cancel_hours: 2, min_interval_days: 0,
    members_off: ["cadeira"], items: [{ service_id: "corte", name: "Corte", total: 4, used: 2, booked: 1, last_used: "2027-01-11" }],
  };
  const vale = (c: MeuClube | null, dia: string, membro: string | null = null) => incluidosNoPlano(c, ["corte", "barba"], dia, membro).has("corte");
  it("dentro do mês e do dia permitido", () => {
    expect(vale(clube, "2027-01-12")).toBe(true); // terça
    expect(incluidosNoPlano(clube, ["corte", "barba"], "2027-01-12", null).has("barba")).toBe(false);
  });
  it("fora: sábado, depois do vencimento, cadeira alugada, sem saldo, sem plano", () => {
    expect(vale(clube, "2027-01-16")).toBe(false);
    expect(vale(clube, "2027-02-10")).toBe(false);
    expect(vale(clube, "2027-01-12", "cadeira")).toBe(false);
    expect(vale({ ...clube, items: [{ ...clube.items[0], booked: 2 }] }, "2027-01-12")).toBe(false);
    expect(vale(null, "2027-01-12")).toBe(false);
  });
  it("ilimitado: um aberto por vez e intervalo", () => {
    const livre = { ...clube, min_interval_days: 7, items: [{ ...clube.items[0], total: null, booked: 0 }] };
    expect(vale(livre, "2027-01-14")).toBe(false);
    expect(vale(livre, "2027-01-18")).toBe(true);
    expect(vale({ ...livre, items: [{ ...livre.items[0], booked: 1 }] }, "2027-01-18")).toBe(false);
  });
});
