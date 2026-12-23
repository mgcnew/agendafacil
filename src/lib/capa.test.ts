import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { capaUrl, comCapa } from "./capa";

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://exemplo.supabase.co"));
afterEach(() => vi.unstubAllEnvs());

describe("capaUrl", () => {
  it("monta o endereço a partir do caminho gravado", () => {
    expect(capaUrl({ capa: "abc-123-capa?v=42" })).toBe(
      "https://exemplo.supabase.co/storage/v1/object/public/logos/abc-123-capa?v=42",
    );
  });
  it("sem capa ou com valor estranho, não mostra nada", () => {
    for (const t of [null, undefined, {}, [], "x", { capa: null }, { capa: 1 }, { capa: "https://outro.com/a.jpg" }, { capa: "../x?v=1" }]) {
      expect(capaUrl(t)).toBeNull();
    }
  });
});

describe("comCapa", () => {
  it("troca e remove sem perder o resto do tema", () => {
    const t = comCapa({ outro: 1 }, "a-capa?v=1");
    expect(t).toEqual({ outro: 1, capa: "a-capa?v=1" });
    expect(comCapa(t, null)).toEqual({ outro: 1 });
    expect(comCapa(null, "a-capa?v=1")).toEqual({ capa: "a-capa?v=1" });
  });
});
