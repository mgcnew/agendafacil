import { describe, expect, it } from "vitest";
import { ABRIR_NO_PAINEL, contaNoCookie } from "./contaNoAparelho";

const cookie = (email: string, extra = "") =>
  "base64-" + Buffer.from(JSON.stringify({ refresh_token: "r", user: { email }, extra })).toString("base64url");

describe("contaNoCookie", () => {
  it("sem sessão", () => {
    for (const c of ["", "outro=1", "sb-x-auth-token-code-verifier=abc", "sb-x-auth-token=lixo"])
      expect(contaNoCookie(c)).toBeNull();
  });
  it("conta e demonstração", () => {
    expect(contaNoCookie(`a=1; sb-x-auth-token=${cookie("ana@example.com")}`)).toBe("conta");
    expect(contaNoCookie(`sb-x-auth-token=${cookie("demo.salao@teste.com")}`)).toBe("demo");
  });
  it("cookie dividido e fora de ordem, com acento no nome", () => {
    const v = cookie("ana@example.com", "João ".repeat(900));
    const p = v.match(/.{1,600}/g)!.map((x, i) => `sb-x-auth-token.${i}=${x}`);
    expect(p.length).toBeGreaterThan(10);
    expect(contaNoCookie(p.reverse().join("; "))).toBe("conta");
  });
});

describe("abrir o app no painel", () => {
  const abrir = (o: { path?: string; app?: boolean; ls?: Record<string, string> }) => {
    let foi: string | null = null;
    new Function("location", "matchMedia", "navigator", "localStorage", "document", ABRIR_NO_PAINEL)(
      { pathname: o.path ?? "/", replace: (u: string) => { foi = u; } },
      () => ({ matches: o.app ?? true }), {}, { getItem: (k: string) => o.ls?.[k] ?? null },
      { documentElement: { style: {} } },
    );
    return foi;
  };
  it("só no app instalado, em / e com conta", () => {
    expect(abrir({ ls: { "af:rt": "x" } })).toBe("/painel");
    expect(abrir({})).toBeNull();
    expect(abrir({ app: false, ls: { "af:rt": "x" } })).toBeNull();
    expect(abrir({ path: "/painel", ls: { "af:rt": "x" } })).toBeNull();
    expect(abrir({ ls: { "af:rt": "x", "af:demo": "1" } })).toBeNull();
  });
});
