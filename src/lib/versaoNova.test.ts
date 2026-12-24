import { describe, expect, it } from "vitest";
import { ehVersaoAntiga, podeRecarregar } from "./versaoNova";

describe("ehVersaoAntiga", () => {
  it.each([
    Object.assign(new Error("x"), { name: "ChunkLoadError" }),
    new Error("Failed to load chunk /_next/static/chunks/abc.js from module 123"),
    new Error('Server Action "40ab" was not found on the server.'),
    new TypeError("Failed to fetch dynamically imported module: https://x/y.js"),
    new TypeError("Importing a module script failed."),
  ])("%s", (e) => expect(ehVersaoAntiga(e)).toBe(true));
  it.each([new TypeError("Failed to fetch"), new Error("forbidden"), null, "Failed to load chunk"])(
    "não confunde %s",
    (e) => expect(ehVersaoAntiga(e)).toBe(false),
  );
});

it("recarrega sozinho no máximo uma vez por minuto", () => {
  const m = new Map<string, string>();
  const g = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  expect(podeRecarregar(g, 1_000_000)).toBe(true);
  expect(podeRecarregar(g, 1_030_000)).toBe(false);
  expect(podeRecarregar(g, 1_061_000)).toBe(true);
  expect(podeRecarregar({ getItem: () => { throw new Error(); }, setItem: () => {} }, 1)).toBe(false);
});
