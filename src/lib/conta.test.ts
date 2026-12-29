import { describe, expect, it } from "vitest";
import { dividirConta, jaRecebidoAntes, prazoTexto, sinalAoCancelar } from "./conta";

const conta = (saldo: number, sinal: number) => ({ saldo, sinal, temCliente: true });

describe("dividirConta", () => {
  it("sem conta, falta o total com desconto", () => {
    expect(dividirConta({ total: 100, servicos: 100, desconto: 10, conta: null, usarSaldo: true }).falta).toBe(90);
  });
  it("sinal abate sozinho; saldo só se pedir", () => {
    const r = dividirConta({ total: 100, servicos: 100, desconto: 0, conta: conta(20, 30), usarSaldo: false });
    expect(r).toMatchObject({ sinal: 30, saldo: 0, podeUsar: 20, falta: 70 });
    expect(dividirConta({ total: 100, servicos: 100, desconto: 0, conta: conta(20, 30), usarSaldo: true }).falta).toBe(50);
  });
  it("não usa mais saldo do que a conta pede", () => {
    const r = dividirConta({ total: 50, servicos: 50, desconto: 0, conta: conta(200, 0), usarSaldo: true });
    expect(r).toMatchObject({ saldo: 50, falta: 0 });
  });
  it("sinal maior que a conta sobra para a cliente", () => {
    const r = dividirConta({ total: 50, servicos: 50, desconto: 20, conta: conta(10, 50), usarSaldo: true });
    expect(r).toMatchObject({ sinal: 30, sobraSinal: 20, saldo: 0, falta: 0 });
  });
  it("produtos não são pagos com sinal nem saldo", () => {
    const r = dividirConta({ total: 130, servicos: 100, desconto: 0, conta: conta(500, 40), usarSaldo: true });
    expect(r).toMatchObject({ sinal: 40, saldo: 60, falta: 30, faltaServicos: 0 });
  });
  it("centavos fecham", () => {
    const r = dividirConta({ total: 0.3, servicos: 0.3, desconto: 0, conta: conta(0.1, 0.2), usarSaldo: true });
    expect(r.falta).toBe(0);
  });
});

describe("regras do sinal", () => {
  const h = 3_600_000;
  it("no limite do prazo ainda vira saldo", () => {
    expect(sinalAoCancelar(new Date(24 * h).toISOString(), 24, 0)).toBe("saldo");
    expect(sinalAoCancelar(new Date(24 * h).toISOString(), 24, 1)).toBe("salao");
  });
  it("texto do prazo", () => {
    expect([1, 24, 36, 48, 72].map(prazoTexto)).toEqual(["1 hora", "24 horas", "36 horas", "2 dias", "3 dias"]);
  });
  it("saldo e sinal não são dinheiro novo no caixa", () => {
    expect(["saldo", "sinal", "pix", "credito", null].map(jaRecebidoAntes)).toEqual([true, true, false, false, false]);
  });
});
