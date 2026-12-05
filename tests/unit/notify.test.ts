import { afterEach, describe, expect, it, vi } from "vitest";
import { notify } from "@/lib/leads/notify";
import type { StoredLead } from "@/lib/leads/store";

const lead = {
  reference: "ECC-20261128-ABC123",
  receivedAt: "2026-11-28T12:00:00.000Z",
  status: "nuevo",
  funnel: "express",
  name: "Ana Prueba",
  email: "ana@example.com",
  markets: [],
  channels: [],
  services: [],
  urgent: true,
  sourcePage: "/contacto/",
  privacy: true,
  marketing: false,
  notification: { team: "pendiente", client: "pendiente" },
} as unknown as StoredLead;

afterEach(() => vi.restoreAllMocks());

describe("notify (Resend)", () => {
  it("sin clave no envía ni simula", async () => {
    const f = vi.spyOn(globalThis, "fetch");
    expect(await notify(lead, {})).toEqual({ team: "no_configurado", client: "desactivado" });
    expect(f).not.toHaveBeenCalled();
  });

  it("envía al equipo con respuesta al cliente y confirma al cliente con respuesta a comercial@", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    const r = await notify(lead, { RESEND_API_KEY: "re_test", EMAIL_FROM: "ECC <s@asesoriafiscalecommerce.es>", SEND_CLIENT_CONFIRMATION: "true" });
    expect(r).toEqual({ team: "enviado", client: "enviado" });
    const bodies = f.mock.calls.map((c) => JSON.parse(String((c[1] as RequestInit).body)));
    const team = bodies.find((b) => b.to[0] === "comercial@asesoriafiscalecommerce.es");
    const client = bodies.find((b) => b.to[0] === "ana@example.com");
    expect(team.reply_to).toBe("ana@example.com");
    expect(team.subject).toContain("[URGENTE]");
    expect(client.reply_to).toBe("comercial@asesoriafiscalecommerce.es");
  });

  it("variables vacías o con solo espacios caen en site.email (equipo y respuesta al cliente)", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    const r = await notify(lead, { RESEND_API_KEY: "re_test", EMAIL_FROM: "ECC <s@asesoriafiscalecommerce.es>", SEND_CLIENT_CONFIRMATION: "true", EMAIL_TEAM_TO: "", EMAIL_REPLY_TO: "  " });
    expect(r).toEqual({ team: "enviado", client: "enviado" });
    const bodies = f.mock.calls.map((c) => JSON.parse(String((c[1] as RequestInit).body)));
    expect(bodies.find((b) => b.to[0] === "ana@example.com").reply_to).toBe("comercial@asesoriafiscalecommerce.es");
    expect(bodies.find((b) => b.to[0] !== "ana@example.com").to[0]).toBe("comercial@asesoriafiscalecommerce.es");
  });
});
