import { existsSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

const dir = mkdtempSync(path.join(tmpdir(), "ecc-leads-"));
process.env.LEADS_DIR = dir;

const post = async (body: unknown, ip: string) => {
  const { POST } = await import("@/app/api/leads/route");
  return POST(new NextRequest("https://asesoriafiscalecommerce.es/api/leads/", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify(body) }));
};
const stored = () => (existsSync(dir) ? readdirSync(dir).length : 0);

describe("/api/leads: honeypot", () => {
  const valid = { funnel: "quick", name: "Ana Pérez", email: "ana@example.com", privacy: true, startedAt: Date.now() - 60_000 };
  it("un bot que rellena `website` recibe la respuesta de bot (200 con referencia, no 422) y no se guarda nada", async () => {
    const res = await post({ ...valid, website: "https://spam.example" }, "198.51.100.30");
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.reference).toMatch(/\S+/);
    expect(stored()).toBe(0);
  });
  it("un envío en menos de 2 segundos tampoco se guarda", async () => {
    const res = await post({ ...valid, startedAt: Date.now() - 200 }, "198.51.100.31");
    expect(res.status).toBe(200);
    expect(stored()).toBe(0);
  });
  it("un envío legítimo (website vacío) sí se guarda", async () => {
    const res = await post({ ...valid, website: "" }, "198.51.100.32");
    expect(res.status).toBe(200);
    expect(stored()).toBeGreaterThan(0);
  });
});
