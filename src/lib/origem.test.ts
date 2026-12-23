import { describe, expect, it } from "vitest";
import { origemPublica } from "./origem";

const pedido = (url: string, headers: Record<string, string> = {}) => new Request(url, { headers });

describe("origemPublica", () => {
  it("usa o domínio do proxy, não o endereço do contêiner", () => {
    expect(
      origemPublica(pedido("https://0.0.0.0:3000/auth/enter", {
        host: "teste.zulan.com.br", "x-forwarded-host": "teste.zulan.com.br", "x-forwarded-proto": "https",
      })),
    ).toBe("https://teste.zulan.com.br");
  });
  it("com vários proxies, vale o primeiro valor", () => {
    expect(
      origemPublica(pedido("http://0.0.0.0:3000/", { "x-forwarded-host": "zulan.com.br, interno", "x-forwarded-proto": "https, http" })),
    ).toBe("https://zulan.com.br");
  });
  it("no computador, mantém http e a porta", () => {
    expect(origemPublica(pedido("http://localhost:3000/", { host: "localhost:3000" }))).toBe("http://localhost:3000");
  });
  it("sem cabeçalho ou com valor inválido, fica com a URL do pedido", () => {
    expect(origemPublica(pedido("https://zulan.com.br/x"))).toBe("https://zulan.com.br");
    expect(origemPublica(pedido("https://zulan.com.br/x", { host: "a b" }))).toBe("https://zulan.com.br");
  });
});
