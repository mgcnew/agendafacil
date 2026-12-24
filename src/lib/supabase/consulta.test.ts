import { describe, expect, it } from "vitest";
import { buscarTodos, caiu, carregar, exigir, FalhaDeConexao } from "./consulta";

const ok = (data: unknown) => ({ data, error: null, status: 200 });
const erro = (status: number) => ({ data: null, error: { message: "x" }, status });

describe("caiu", () => {
  it("queda de rede, servidor fora e tempo esgotado contam", () => {
    for (const s of [0, 429, 500, 502, 503, 504]) expect(caiu(erro(s))).toBe(true);
  });
  it("permissão negada e regra do banco não contam", () => {
    for (const s of [400, 401, 403, 404]) expect(caiu(erro(s))).toBe(false);
  });
  it("ignora o que não é resposta de consulta", () => {
    for (const v of [null, undefined, [], new Set(), { data: 1 }, ok([])]) expect(caiu(v)).toBe(false);
  });
});

describe("carregar", () => {
  it("devolve na ordem, com tudo que não é consulta intacto", async () => {
    const perms = new Set(["a"]);
    const [a, b, c] = await carregar([Promise.resolve(ok([1])), Promise.resolve(perms), erro(403)]);
    expect(a.data).toEqual([1]);
    expect(b).toBe(perms);
    expect(c.data).toBeNull();
  });
  it("lança quando uma caiu", async () => {
    await expect(carregar([ok([]), erro(503)])).rejects.toBeInstanceOf(FalhaDeConexao);
  });
});

it("exigir lança até em permissão negada", async () => {
  await expect(exigir(Promise.resolve(erro(403)))).rejects.toBeInstanceOf(FalhaDeConexao);
});

describe("buscarTodos", () => {
  const tabela = (n: number) => Array.from({ length: n }, (_, id) => ({ id }));
  const servidor = (n: number, falhaNaPagina = -1) => {
    let pedidos = 0;
    const t = tabela(n);
    return {
      pagina: async (de: number, ate: number) =>
        pedidos++ === falhaNaPagina ? { data: null, error: { message: "x" }, status: 503 }
          // Como o PostgREST: nunca mais de 1.000, mesmo que peçam.
          : { data: t.slice(de, Math.min(ate + 1, de + 1000)), error: null, status: 200 },
      pedidos: () => pedidos,
    };
  };
  it.each([[0, 1], [999, 1], [1000, 2], [1001, 2], [2500, 3]])("%i linhas em %i pedidos", async (n, esperado) => {
    const s = servidor(n);
    const r = await buscarTodos(s.pagina);
    expect(r.data).toEqual(tabela(n));
    expect(s.pedidos()).toBe(esperado);
  });
  it("falha no meio não devolve lista pela metade", async () => {
    const r = await buscarTodos(servidor(2500, 1).pagina);
    expect(r.data).toBeNull();
    expect(caiu(r)).toBe(true);
  });
});
