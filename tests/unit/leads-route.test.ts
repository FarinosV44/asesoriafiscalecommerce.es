import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { POST } from "@/app/api/leads/route";

const post = (body: unknown, headers: Record<string, string> = {}) =>
  POST(new NextRequest("https://asesoriafiscalecommerce.es/api/leads/", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) }));

describe("/api/leads: IP para el límite", () => {
  it("toma la entrada del proxy de confianza (derecha), no la que escribe el cliente (izquierda): M2", async () => {
    const codes: number[] = [];
    // Cuerpo no válido: responde 400 sin guardar nada, pero el límite cuenta igualmente.
    for (let i = 0; i < 7; i++) codes.push((await post("no es json", { "x-forwarded-for": `10.20.${i}.1, 203.0.113.80` })).status);
    expect(codes.filter((c) => c === 429).length).toBe(2); // 5 por 10 min; si volviera a la izquierda no habría ninguno
    // Otra IP real no queda bloqueada por las falsas de la primera.
    expect((await post("no es json", { "x-forwarded-for": "10.20.0.1, 203.0.113.81" })).status).toBe(400);
  });
  it("a prueba de fallos: si la IP no es identificable (privada, loopback, sin cabeceras) no se aplica el límite por IP", async () => {
    for (const xff of ["10.0.0.5", "127.0.0.1", "192.168.1.9", "100.64.1.1", "::1", "fd00::1", undefined]) {
      for (let i = 0; i < 8; i++) expect((await post("no es json", xff ? { "x-forwarded-for": xff } : {})).status, String(xff)).toBe(400);
    }
  });
  it("si XFF trae una sola entrada privada y X-Real-IP es pública, usa X-Real-IP", async () => {
    const codes: number[] = [];
    for (let i = 0; i < 7; i++) codes.push((await post("no es json", { "x-forwarded-for": "10.1.1.1", "x-real-ip": "203.0.113.90" })).status);
    expect(codes.filter((c) => c === 429).length).toBe(2);
  });
});
