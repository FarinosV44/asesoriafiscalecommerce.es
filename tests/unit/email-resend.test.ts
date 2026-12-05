import { describe, expect, it, vi } from "vitest";
import { site } from "@/content/site";
import { DEFAULT_REPLY_TO, RESEND_ENDPOINT, isEmailConfigured, isValidAddress, isValidSender, sendEmail, senderConfig } from "@/server/email/resend";

// Clave ficticia de prueba: nunca una real.
const FAKE_KEY = "re_test_" + "x".repeat(20);
const FROM = "European Commerce Compliance <solicitudes@asesoriafiscalecommerce.es>";
const ENV = { RESEND_API_KEY: FAKE_KEY, EMAIL_FROM: FROM };
const msg = { to: "ana@ejemplo.es", subject: "Nuevo inicio de sesión en tu cuenta", html: "<p>h</p>", text: "t", kind: "login_alert", idempotencyKey: "ecc-1-1" };

function okFetch(id = "4ef9a417-02e9-4d39-ad75-9611e0fcc33c") {
  return vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response(JSON.stringify({ id }), { status: 200, headers: { "content-type": "application/json" } }));
}

describe("envío por la API de Resend", () => {
  it("sin RESEND_API_KEY no llama a la red, no lanza y registra sin datos personales", async () => {
    const fetch = okFetch();
    const logs: string[] = [];
    const r = await sendEmail(msg, { fetch: fetch as unknown as typeof globalThis.fetch, env: { EMAIL_FROM: FROM }, log: (e, d) => logs.push(JSON.stringify({ e, ...d })) });
    expect(r).toEqual({ status: "disabled" });
    expect(fetch).not.toHaveBeenCalled();
    expect(logs.join()).not.toContain("ana@ejemplo.es");
    expect(logs.join()).toContain("email_disabled");
  });

  it("sin EMAIL_FROM tampoco se envía: no hay remitente por defecto (nunca se inventa uno)", async () => {
    const fetch = okFetch();
    expect(await sendEmail(msg, { fetch: fetch as unknown as typeof globalThis.fetch, env: { RESEND_API_KEY: FAKE_KEY }, log: () => {} })).toEqual({ status: "disabled" });
    expect(await sendEmail(msg, { fetch: fetch as unknown as typeof globalThis.fetch, env: { RESEND_API_KEY: FAKE_KEY, EMAIL_FROM: "no válido\r\nBcc: x@y.es" }, log: () => {} })).toEqual({ status: "disabled" });
    expect(fetch).not.toHaveBeenCalled();
    expect(isEmailConfigured({ RESEND_API_KEY: FAKE_KEY })).toBe(false);
    expect(isEmailConfigured({ EMAIL_FROM: FROM })).toBe(false);
    expect(isEmailConfigured(ENV)).toBe(true);
  });

  it("el cuerpo lleva from, reply_to, to, subject, html, text y la etiqueta; cabeceras de autorización e idempotencia", async () => {
    const fetch = okFetch();
    const logs: string[] = [];
    const r = await sendEmail(msg, { fetch: fetch as unknown as typeof globalThis.fetch, env: ENV, log: (e, d) => logs.push(JSON.stringify({ e, ...d })) });
    expect(r).toEqual({ status: "sent", id: "4ef9a417-02e9-4d39-ad75-9611e0fcc33c" });
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe(RESEND_ENDPOINT);
    expect(init!.method).toBe("POST");
    const h = init!.headers as Record<string, string>;
    expect(h.authorization).toBe(`Bearer ${FAKE_KEY}`);
    expect(h["idempotency-key"]).toBe("ecc-1-1");
    const body = JSON.parse(init!.body as string);
    expect(body).toEqual({
      from: FROM,
      to: ["ana@ejemplo.es"],
      reply_to: "comercial@asesoriafiscalecommerce.es",
      subject: "Nuevo inicio de sesión en tu cuenta",
      html: "<p>h</p>",
      text: "t",
      tags: [{ name: "kind", value: "login_alert" }],
    });
    // La respuesta por defecto es el buzón de contacto único (site.email, D-067).
    expect(DEFAULT_REPLY_TO).toBe(site.email);
    // Ni la clave ni el destinatario aparecen en los registros.
    expect(logs.join()).not.toContain(FAKE_KEY);
    expect(logs.join()).not.toContain("ana@ejemplo.es");
  });

  it("EMAIL_REPLY_TO configurable y respuesta propia del mensaje; lo no válido (p. ej. con salto de línea) cae en los valores seguros", async () => {
    expect(senderConfig({ EMAIL_FROM: "Avisos <avisos@asesoriafiscalecommerce.es>", EMAIL_REPLY_TO: "hola@asesoriafiscalecommerce.es" })).toEqual({
      from: "Avisos <avisos@asesoriafiscalecommerce.es>",
      replyTo: "hola@asesoriafiscalecommerce.es",
    });
    expect(senderConfig({ EMAIL_FROM: "X <a@b.es>\r\nBcc: c@d.es", EMAIL_REPLY_TO: "no es correo" })).toEqual({ from: null, replyTo: DEFAULT_REPLY_TO });
    expect(isValidSender(FROM)).toBe(true);
    const fetch = okFetch();
    await sendEmail({ ...msg, replyTo: "cliente@ejemplo.es" }, { fetch: fetch as unknown as typeof globalThis.fetch, env: ENV, log: () => {} });
    expect(JSON.parse(fetch.mock.calls[0]![1]!.body as string).reply_to).toBe("cliente@ejemplo.es");
  });

  it("error HTTP, red caída o plazo agotado: 'failed', sin lanzar y sin registrar el cuerpo de error", async () => {
    const logs: string[] = [];
    const log = (e: string, d: Record<string, unknown>) => logs.push(JSON.stringify({ e, ...d }));
    const http = vi.fn(async () => new Response(JSON.stringify({ message: "ana@ejemplo.es no válido" }), { status: 422 }));
    expect(await sendEmail(msg, { fetch: http as unknown as typeof fetch, env: ENV, log })).toEqual({ status: "failed", reason: "http", httpStatus: 422 });
    const down = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await sendEmail(msg, { fetch: down as unknown as typeof fetch, env: ENV, log })).toEqual({ status: "failed", reason: "network" });
    const slow = vi.fn((_u: unknown, init?: RequestInit) => new Promise<Response>((_, rej) => init!.signal!.addEventListener("abort", () => rej(init!.signal!.reason))));
    expect(await sendEmail(msg, { fetch: slow as unknown as typeof fetch, env: ENV, log, timeoutMs: 20 })).toEqual({ status: "failed", reason: "timeout" });
    expect(logs.join()).not.toContain("ana@ejemplo.es");
  });

  it("una variable de plantilla sin sustituir no es una dirección válida", async () => {
    const fetch = okFetch();
    expect(isValidAddress("{{ .Email }}@x.es")).toBe(false);
    expect(isValidAddress("a@x.es")).toBe(true);
    expect((await sendEmail({ ...msg, to: "{{.Email}}@ejemplo.es" }, { fetch: fetch as unknown as typeof globalThis.fetch, env: ENV, log: () => {} })).status).toBe("failed");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("una respuesta 2xx sin id es un fallo (no se anota como enviado)", async () => {
    const noId = vi.fn(async () => new Response("{}", { status: 200 }));
    expect(await sendEmail(msg, { fetch: noId as unknown as typeof fetch, env: ENV, log: () => {} })).toEqual({ status: "failed", reason: "response" });
  });

  it("rechaza un destinatario o asunto que permitiría inyectar cabeceras", async () => {
    const fetch = okFetch();
    expect((await sendEmail({ ...msg, to: "a@b.es\r\nBcc: x@y.es" }, { fetch: fetch as unknown as typeof globalThis.fetch, env: ENV, log: () => {} })).status).toBe("failed");
    expect((await sendEmail({ ...msg, subject: "Hola\nBcc: x" }, { fetch: fetch as unknown as typeof globalThis.fetch, env: ENV, log: () => {} })).status).toBe("failed");
    expect(fetch).not.toHaveBeenCalled();
  });
});
