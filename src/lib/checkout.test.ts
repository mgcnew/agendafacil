import { describe, it, expect } from "vitest";
import { descontoDoVale, receitaNaoEntrouNoCaixa, valesParaCobranca, type ValeConquista } from "./checkout";

/**
 * O `finalize_appointment` só lança a receita quando há caixa aberto E valor
 * positivo. Nos outros casos ele conclui o atendimento e devolve
 * `cash_recorded: false` — e por muito tempo ninguém leu esse retorno.
 */
describe("receitaNaoEntrouNoCaixa", () => {
  it("avisa quando concluiu com valor e o caixa estava fechado", () => {
    expect(receitaNaoEntrouNoCaixa({ cash_recorded: false, amount: 35 })).toBe(true);
  });

  it("cala quando a receita entrou", () => {
    expect(receitaNaoEntrouNoCaixa({ cash_recorded: true, amount: 35 })).toBe(false);
  });

  it("cala quando não havia nada a lançar — avisar seria ruído", () => {
    expect(receitaNaoEntrouNoCaixa({ cash_recorded: false, amount: 0 })).toBe(false);
  });

  // Atendimento cortesia, ou serviço "a combinar" que ficou sem preço: o
  // caixa está aberto, mas não há valor. Não é o mesmo problema.
  it("cala quando o valor vem ausente", () => {
    expect(receitaNaoEntrouNoCaixa({ cash_recorded: false })).toBe(false);
  });

  it("cala quando a resposta não traz o campo — versão antiga da função", () => {
    expect(receitaNaoEntrouNoCaixa({ amount: 35 })).toBe(false);
    expect(receitaNaoEntrouNoCaixa(null)).toBe(false);
  });

  // O RPC devolve numeric do Postgres, que chega como string no JSON.
  it("entende o valor em texto, como vem do banco", () => {
    expect(
      receitaNaoEntrouNoCaixa({ cash_recorded: false, amount: "35.00" as unknown as number }),
    ).toBe(true);
  });
});

const base: ValeConquista = {
  id: "v1",
  title: "Toda a equipe",
  label: "",
  type: "percent",
  value: 15,
  service_id: null,
  service_name: null,
  service_price: null,
  expires_at: "2027-03-19T00:00:00Z",
};

describe("descontoDoVale", () => {
  it("percentual sobre o total, arredondado em centavos (igual ao banco)", () => {
    expect(descontoDoVale({ ...base, value: 15 }, 70)).toBe(10.5);
    expect(descontoDoVale({ ...base, value: 10 }, 33.33)).toBe(3.33);
  });

  it("valor fixo não passa do total", () => {
    expect(descontoDoVale({ ...base, type: "amount", value: 20 }, 50)).toBe(20);
    expect(descontoDoVale({ ...base, type: "amount", value: 80 }, 50)).toBe(50);
  });

  it("serviço grátis usa o preço no atendimento", () => {
    const v = { ...base, type: "service" as const, service_id: "s1", service_name: "Barba", service_price: 35 };
    expect(descontoDoVale(v, 90)).toBe(35);
  });

  it("serviço grátis somado agora no caixa também vale", () => {
    const v = { ...base, type: "service" as const, service_id: "s1", service_name: "Barba" };
    expect(descontoDoVale(v, 90, [{ service_id: "s1", price: 30 }])).toBe(30);
  });

  it("serviço grátis fora do atendimento não se aplica", () => {
    const v = { ...base, type: "service" as const, service_id: "s1", service_name: "Barba" };
    expect(descontoDoVale(v, 90)).toBeNull();
    expect(valesParaCobranca([v], 90)[0].motivo).toContain("Barba");
  });
});
