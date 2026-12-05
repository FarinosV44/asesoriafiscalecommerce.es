import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { site } from "@/content/site";
import { sendEmail as sendLeadEmail } from "@/lib/email/send";
import { AUTH_TEMPLATE_NAMES, AUTH_TEMPLATES, renderAccessEmail, renderAuthTemplate } from "@/server/email/auth-templates";
import { absoluteUrl } from "@/server/email/layout";
import { DEFAULT_REPLY_TO, sendEmail as sendAccountEmail, senderConfig } from "@/server/email/resend";
import { EMAIL_KINDS, sampleEmail } from "@/server/email/templates";

/** Marcas del proyecto de origen (Asesoría Fiscal Digital): no pueden aparecer en nada que reciba un cliente de ECC. */
const FOREIGN = [/Asesor[ií]a\s+Fiscal\s+Digital/i, /asesoriafiscaldigital/i, /\bAFD\b/, /notificaciones@/i, /comercial@(?!asesoriafiscalecommerce\.es(?![\w-]|\.\w))/i, /VERI\*?FACTU/i];

const root = path.resolve(import.meta.dirname, "../..");
const rendered = (): { name: string; value: string }[] => {
  const out: { name: string; value: string }[] = [];
  for (const kind of EMAIL_KINDS) {
    for (const opts of [undefined, { baseUrl: "https://asesoriafiscalecommerce.es" }]) {
      const e = sampleEmail(kind, opts);
      out.push({ name: `${kind}:subject`, value: e.subject }, { name: `${kind}:html`, value: e.html }, { name: `${kind}:text`, value: e.text });
    }
  }
  for (const n of AUTH_TEMPLATE_NAMES) {
    out.push({ name: `auth:${n}:subject`, value: AUTH_TEMPLATES[n].subject }, { name: `auth:${n}:html`, value: renderAuthTemplate(n) });
  }
  for (const n of ["confirmation", "recovery"] as const) {
    const e = renderAccessEmail(n, { url: absoluteUrl("/auth/confirm/?token_hash=abc&type=signup"), email: "ana@example.com" });
    out.push({ name: `access:${n}:subject`, value: e.subject }, { name: `access:${n}:html`, value: e.html }, { name: `access:${n}:text`, value: e.text });
  }
  return out;
};

describe("marca: ningún correo menciona al proyecto de origen", () => {
  it("ningún asunto, HTML ni texto plano contiene marcas, dominios, remitentes ni funciones de Asesoría Fiscal Digital", () => {
    const all = rendered();
    expect(all.length).toBeGreaterThan(40);
    for (const { name, value } of all) for (const re of FOREIGN) expect(value, `${name} ${re}`).not.toMatch(re);
  });

  it("los correos llevan la marca y los datos de ECC", () => {
    for (const kind of EMAIL_KINDS) {
      const e = sampleEmail(kind);
      expect(e.html, kind).toContain(site.name);
      expect(e.text, kind).toContain(site.name);
      expect(e.html, kind).toContain(site.email);
      expect(e.text, kind).toContain(site.email);
    }
  });

  it("las plantillas de Supabase de supabase/templates tampoco", () => {
    const dir = path.join(root, "supabase/templates");
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".html"));
    expect(files.sort()).toEqual(AUTH_TEMPLATE_NAMES.map((n) => `${n}.html`).sort());
    for (const f of files) {
      const s = fs.readFileSync(path.join(dir, f), "utf8");
      for (const re of FOREIGN) expect(s, `${f} ${re}`).not.toMatch(re);
    }
  });

  it("el código y las pruebas del correo no arrastran las marcas de origen (salvo este archivo)", () => {
    const files = [
      ...fs.readdirSync(path.join(root, "src/server/email")).map((f) => path.join(root, "src/server/email", f)),
      path.join(root, "src/lib/email/send.ts"),
    ];
    for (const f of files) {
      const s = fs.readFileSync(f, "utf8");
      for (const re of FOREIGN) expect(s, `${path.basename(f)} ${re}`).not.toMatch(re);
    }
  });

  it("el filtro de buzón ajeno bloquea imitaciones y el comercial@ de AFD, y deja pasar solo el buzón de ECC", () => {
    const comercial = FOREIGN.find((re) => re.source.startsWith("comercial@"))!;
    for (const bad of ["comercial@asesoriafiscalecommerce.es.evil.com", "comercial@asesoriafiscalecommerce.esx", "comercial@asesoriafiscalecommerce.es-evil.com", "comercial@asesoriafiscaldigital.es", "comercial@otro.com"]) {
      expect(bad, bad).toMatch(comercial);
    }
    for (const ok of [site.email, "Escríbenos a comercial@asesoriafiscalecommerce.es.", "comercial@asesoriafiscalecommerce.es, gracias"]) expect(ok, ok).not.toMatch(comercial);
  });

  it("remitente y respuesta: ninguno de AFD ni inventado; sin EMAIL_FROM no hay remitente y la respuesta es el buzón de contacto único (site.email)", () => {
    expect(senderConfig({})).toEqual({ from: null, replyTo: site.email });
    expect(DEFAULT_REPLY_TO).toBe("comercial@asesoriafiscalecommerce.es");
    for (const re of FOREIGN) expect(DEFAULT_REPLY_TO).not.toMatch(re);
  });
});

describe("un solo emisor", () => {
  it("la URL de la API de Resend solo aparece en src/server/email/resend.ts", () => {
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(e.name) && fs.readFileSync(p, "utf8").includes("api.resend.com")) hits.push(path.relative(root, p).replaceAll("\\", "/"));
      }
    };
    walk(path.join(root, "src"));
    expect(hits).toEqual(["src/server/email/resend.ts"]);
  });

  it("los avisos del formulario (send.ts) y los correos de cuenta (resend.ts) hablan con Resend igual: mismo endpoint, mismas cabeceras y mismo cuerpo base", async () => {
    const env = { RESEND_API_KEY: "re_test_" + "y".repeat(20), EMAIL_FROM: "European Commerce Compliance <solicitudes@asesoriafiscalecommerce.es>", EMAIL_REPLY_TO: "comercial@asesoriafiscalecommerce.es" };
    const f = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ id: "re_1" }), { status: 200 }));
    try {
      await sendLeadEmail("ana@example.com", { subject: "Asunto", html: "<p>h</p>", text: "t" }, "ECC-1:client", env);
      await sendAccountEmail({ to: "ana@example.com", subject: "Asunto", html: "<p>h</p>", text: "t", kind: "welcome", idempotencyKey: "ecc-1" }, { env, log: () => {} });
      const a = f.mock.calls[0] as unknown as [string, RequestInit];
      const b = f.mock.calls[1] as unknown as [string, RequestInit];
      expect(a[0]).toBe(b[0]);
      const ha = a[1].headers as Record<string, string>;
      const hb = b[1].headers as Record<string, string>;
      expect(ha.authorization).toBe(hb.authorization);
      // send.ts conserva la clave de idempotencia que le pasa el aviso (referencia del lead + destinatario).
      expect(ha["idempotency-key"]).toBe("ECC-1:client");
      expect(hb["idempotency-key"]).toBe("ecc-1");
      const ba = JSON.parse(String(a[1].body));
      const bb = JSON.parse(String(b[1].body));
      for (const k of ["from", "to", "subject", "html", "text", "reply_to"]) expect(ba[k], k).toEqual(bb[k]);
    } finally {
      f.mockRestore();
    }
  });

  it("send.ts conserva su contrato: sin clave o sin remitente no envía y no falla", async () => {
    const f = vi.spyOn(globalThis, "fetch");
    try {
      expect((await sendLeadEmail("a@b.es", { subject: "s", text: "t" }, "k", {})).status).toBe("skipped");
      expect((await sendLeadEmail("a@b.es", { subject: "s", text: "t" }, "k", { RESEND_API_KEY: "re_test_x" })).status).toBe("skipped");
      expect(f).not.toHaveBeenCalled();
    } finally {
      f.mockRestore();
    }
  });

  it("send.ts reintenta 5xx con espera y no reintenta 4xx; el detalle no lleva direcciones", async () => {
    const env = { RESEND_API_KEY: "re_test_" + "z".repeat(20), EMAIL_FROM: "ECC <s@asesoriafiscalecommerce.es>" };
    const f = vi.spyOn(globalThis, "fetch");
    try {
      f.mockImplementation(async () => new Response(JSON.stringify({ name: "internal_server_error", message: "falló para ana@example.com" }), { status: 500 }));
      const r5 = await sendLeadEmail("ana@example.com", { subject: "s", text: "t" }, "k", env, 1);
      expect(r5).toMatchObject({ status: "failed", attempts: 3, lastError: "http_500:internal_server_error" });
      expect(r5.detail).not.toContain("ana@example.com");
      f.mockClear();
      f.mockImplementation(async () => new Response(JSON.stringify({ name: "validation_error", message: "mal" }), { status: 422 }));
      expect(await sendLeadEmail("ana@example.com", { subject: "s", text: "t" }, "k", env, 1)).toMatchObject({ status: "failed", attempts: 1, lastError: "http_422:validation_error" });
      expect(f).toHaveBeenCalledTimes(1);
      // 429 se reintenta; un fallo de red (TypeError de fetch) también, hasta 3 intentos.
      f.mockClear();
      f.mockImplementation(async () => new Response(JSON.stringify({ name: "rate_limit_exceeded", message: "x" }), { status: 429 }));
      expect(await sendLeadEmail("ana@example.com", { subject: "s", text: "t" }, "k", env, 1)).toMatchObject({ status: "failed", attempts: 3, lastError: "http_429:rate_limit_exceeded" });
      expect(f).toHaveBeenCalledTimes(3);
      f.mockClear();
      f.mockImplementation(async () => {
        throw new TypeError("fetch failed");
      });
      expect(await sendLeadEmail("ana@example.com", { subject: "s", text: "t" }, "k", env, 1)).toMatchObject({ status: "failed", attempts: 3, lastError: "TypeError" });
      expect(f).toHaveBeenCalledTimes(3);
    } finally {
      f.mockRestore();
    }
  });
});
