import { describe, expect, it } from "vitest";
import { ehGravacao } from "./gravou";

const u = (c: string) => `https://api.exemplo.com/rest/v1/${c}`;
describe("ehGravacao", () => {
  it("leitura não avisa, inclusive função de consulta (POST)", () => {
    expect(ehGravacao(u("clients?select=id"))).toBe(false);
    for (const f of ["get_availability", "clients_overview", "report_overview", "agenda_revenue_by_hour", "client_credit"])
      expect(ehGravacao(u("rpc/" + f), "POST")).toBe(false);
  });
  it("gravação avisa", () => {
    expect(ehGravacao(u("clients?id=eq.1"), "DELETE")).toBe(true);
    expect(ehGravacao(u("services"), "POST")).toBe(true);
    for (const f of ["create_staff_appointment", "swap_appointments", "add_client_credit", "register_deposit", "charge_appointment"])
      expect(ehGravacao(u("rpc/" + f), "POST")).toBe(true);
  });
  it("marca de lido, login e fotos não avisam", () => {
    expect(ehGravacao(u("notifications?id=eq.1"), "PATCH")).toBe(false);
    expect(ehGravacao("https://api.exemplo.com/auth/v1/token", "POST")).toBe(false);
  });
});
