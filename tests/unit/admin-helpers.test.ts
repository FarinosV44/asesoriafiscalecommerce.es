import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { parseCursor, encodeCursor, parsePlan, parseSearch, parseStatus, isUuid, listHref } = await import("@/server/admin/query");
const { parseCaseStatus, parseReplyBody, parseReplyStatus, parseSetStatus, replyBodyResult, CASE_REPLY_MAX } = await import("@/server/admin/cases-query");
const { parseAdminNote, parsePaymentLink, parseRequestStatus } = await import("@/server/admin/advisory-query");
const { csvText, EXPORT_MAX_ROWS, usersCsv } = await import("@/server/admin/users-csv");
const { sanitizeAuditMeta, AUDIT_ACTIONS } = await import("@/server/admin/audit-meta");
const { systemInfo } = await import("@/server/admin/system");
const { fmtDate, fmtDateTime, mailtoHref } = await import("@/server/admin/format");

describe("parámetros de la URL: listas cerradas y cursores", () => {
  it("solo pasan los planes y estados conocidos", () => {
    expect(parsePlan("control")).toBe("control");
    expect(parsePlan(["empresa", "x"])).toBe("empresa");
    for (const bad of ["gestion", "CONTROL", "", undefined, "free; drop"]) expect(parsePlan(bad as string)).toBeNull();
    expect(parseStatus("past_due")).toBe("past_due");
    expect(parseStatus("cancelled")).toBeNull();
    expect(parseCaseStatus("waiting_client")).toBe("waiting_client");
    expect(parseCaseStatus("open")).toBeNull();
    expect(parseRequestStatus("encargo_enviado")).toBe("encargo_enviado");
    expect(parseRequestStatus("x")).toBeNull();
    expect(parseRequestStatus(["activa"])).toBe("activa");
  });

  it("la búsqueda se recorta y se acota a 100 caracteres", () => {
    expect(parseSearch("  ana  ")).toBe("ana");
    expect(parseSearch("x".repeat(500))).toHaveLength(100);
    expect(parseSearch(undefined)).toBe("");
  });

  it("el cursor exige marca de tiempo con zona y uuid; conserva los microsegundos", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect(parseCursor(`2026-11-01T10:00:00.123456+00:00|${id.toUpperCase()}`)).toEqual({ ts: "2026-11-01T10:00:00.123456+00:00", id });
    expect(encodeCursor({ ts: "2026-11-01T10:00:00Z", id })).toBe(`2026-11-01T10:00:00Z|${id}`);
    for (const bad of ["", "2026-11-01|" + id, `2026-11-01T10:00:00Z|no-uuid`, `2026-11-01T10:00:00Z|${id}|x`, `'; drop table x;--|${id}`, undefined]) expect(parseCursor(bad as string), String(bad)).toBeNull();
    expect(isUuid(id)).toBe(true);
    expect(isUuid("1111")).toBe(false);
  });

  it("listHref omite los vacíos y codifica", () => {
    expect(listHref("/admin/x/", { q: "a b", plan: null, after: "" })).toBe("/admin/x/?q=a+b");
    expect(listHref("/admin/x/", {})).toBe("/admin/x/");
  });
});

describe("expedientes: estados y respuesta", () => {
  it("la respuesta solo puede fijar en curso, esperando al cliente o cerrado; el cambio de estado nunca vuelve a «requested»", () => {
    expect(parseReplyStatus("closed")).toBe("closed");
    expect(parseReplyStatus("accepted")).toBeNull();
    expect(parseSetStatus("quoted")).toBe("quoted");
    expect(parseSetStatus("requested")).toBeNull();
    expect(parseSetStatus(undefined)).toBeNull();
  });

  it("la respuesta se normaliza, no puede ir vacía ni pasar del tope", () => {
    expect(parseReplyBody("  hola\r\nmundo  ")).toEqual({ ok: true, body: "hola\nmundo" });
    expect(parseReplyBody("   ").ok).toBe(false);
    expect(parseReplyBody(undefined).ok).toBe(false);
    expect(parseReplyBody("x".repeat(CASE_REPLY_MAX)).ok).toBe(true);
    expect(parseReplyBody("x".repeat(CASE_REPLY_MAX + 1)).ok).toBe(false);
  });

  it("la respuesta aplica el criterio de los mensajes (auditoría D9, hallazgo 4): sin controles ni bidi, tope en caracteres", () => {
    for (const bad of ["Importe\u200e 120 EUR", "linea1\u2028linea2", "a\u000cb", "ho\u202ela", "ho\ufeffla"]) {
      expect(parseReplyBody(bad), JSON.stringify(bad)).toEqual({ ok: false, reason: "La respuesta tiene caracteres invisibles o de control que no se admiten. Quítalos (suelen venir al copiar de un correo o un PDF) y vuelve a enviarla." });
    }
    expect(parseReplyBody("hola\tmundo\n🙂")).toEqual({ ok: true, body: "hola\tmundo\n🙂" });
    expect(parseReplyBody("🙂".repeat(CASE_REPLY_MAX)).ok).toBe(true);
  });

  it("la respuesta rechazada vuelve al panel con su propio motivo, no con «Escribe una respuesta» (re-auditoría D9, I1)", () => {
    expect(replyBodyResult("ho‮la")).toBe("caracteres");
    expect(replyBodyResult("x".repeat(CASE_REPLY_MAX + 1))).toBe("largo");
    expect(replyBodyResult("   ")).toBe("vacio");
    expect(replyBodyResult(undefined)).toBe("vacio");
    expect(replyBodyResult("hola")).toBeNull();
  });
});

describe("encargos: enlace de pago y nota", () => {
  it("solo se acepta una URL de Stripe o vacío", () => {
    expect(parsePaymentLink("https://buy.stripe.com/test_abc123")).toEqual({ ok: true, link: "https://buy.stripe.com/test_abc123" });
    expect(parsePaymentLink("https://checkout.stripe.com/c/pay/cs_test_1")).toEqual({ ok: true, link: "https://checkout.stripe.com/c/pay/cs_test_1" });
    expect(parsePaymentLink("  ")).toEqual({ ok: true, link: null });
    expect(parsePaymentLink(null)).toEqual({ ok: true, link: null });
    for (const bad of ["http://buy.stripe.com/x", "https://buy.stripe.com.evil.example/x", "https://evil.example/buy.stripe.com/x", "javascript:alert(1)", "https://buy.stripe.com/x y", 5]) expect(parsePaymentLink(bad), String(bad)).toEqual({ ok: false });
  });

  it("la nota se recorta y se acota", () => {
    expect(parseAdminNote("  ok  ")).toEqual({ ok: true, note: "ok" });
    expect(parseAdminNote("   ")).toEqual({ ok: true, note: null });
    expect(parseAdminNote("x".repeat(2001))).toEqual({ ok: false });
    expect(parseAdminNote(3)).toEqual({ ok: false });
  });
});

describe("CSV de usuarios", () => {
  const row = { id: "u1", email: "ana@example.test", full_name: "Ana", company_name: "Nordlicht GmbH", country_of_establishment: "DE", created_at: "2026-11-01T10:00:00Z", last_sign_in_at: null, plan: "control", status: "active", cases: 2 };

  it("lleva BOM, separador «;», CRLF y etiquetas legibles, sin NIF-IVA", () => {
    const csv = usersCsv([row]);
    expect(csv.startsWith("﻿ID;Correo;Nombre;Empresa;País;Alta;Último acceso;Plan;Suscripción;Expedientes\r\n")).toBe(true);
    expect(csv).toContain("u1;ana@example.test;Ana;Nordlicht GmbH;DE;2026-11-01;;Control;Activa;2\r\n");
    expect(csv.toLowerCase()).not.toContain("vat");
  });

  it("neutraliza fórmulas y cita lo que lleva separadores o comillas", () => {
    const csv = usersCsv([{ ...row, email: "=HYPERLINK(\"http://evil\")", full_name: "+SUM(A1)", company_name: "@cmd", country_of_establishment: "-1", id: "a;b", created_at: "2026-11-01T10:00:00Z" }]);
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain("'+SUM(A1)");
    expect(csv).toContain("'@cmd");
    expect(csv).toContain("'-1");
    expect(csv).toContain('"a;b"');
    expect(csv).toContain('"\'=HYPERLINK(""http://evil"")"');
  });

  it("neutraliza también la fórmula que sigue a un separador o salto interno, o a espacios", () => {
    for (const v of ["ok;=1+1", "ok,+cmd", "ok\n-2+3", "ok\r\n@SUM(A1)", " =1+1", "ok;  @x"]) expect(csvText(v), v).toMatch(/^"?'/);
    // Lo que no es el inicio de un trozo queda igual.
    for (const v of ["a+b@example.test", "x = y", "Nordlicht-Werke", "10-20", "ok;fin"]) expect(csvText(v), v).not.toContain("'");
  });

  it("las fechas van en hora de Madrid, no en UTC", () => {
    // 23:30 UTC del 5/12 (invierno, UTC+1) ya es el 6/12 en Madrid; 22:30 UTC del 30/6 (verano, UTC+2) es el 1/7.
    const csv = usersCsv([{ ...row, created_at: "2026-12-05T23:30:00Z", last_sign_in_at: "2026-06-30T22:30:00Z" }]);
    expect(csv).toContain(";2026-12-06;2026-07-01;");
    expect(usersCsv([{ ...row, created_at: "no-fecha" }])).toContain("ana@example.test;Ana;Nordlicht GmbH;DE;;;");
  });

  it("una exportación truncada lo dice en una última fila de la propia hoja", () => {
    expect(usersCsv([row]).split("\r\n").at(-2)).not.toContain("AVISO");
    const lines = usersCsv([row], { truncated: true }).split("\r\n");
    expect(lines.at(-2)).toBe(`"AVISO: exportación incompleta, máximo ${EXPORT_MAX_ROWS} filas. Afina el filtro para obtener el resto."`);
    expect(lines).toHaveLength(4); // cabecera, fila, aviso y el salto final
  });
});

describe("auditoría: metadatos y catálogo de acciones", () => {
  it("los metadatos son valores simples y cortos con claves en minúsculas", () => {
    const out = sanitizeAuditMeta({ q_len: 3, plan: "control", text: "x".repeat(200), Bad: 1, "a-b": 2, ok: true, none: null, gone: undefined });
    expect(out).toEqual({ q_len: 3, plan: "control", text: "x".repeat(80), ok: true, none: null });
    expect(sanitizeAuditMeta(undefined)).toEqual({});
    expect(Object.keys(sanitizeAuditMeta(Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`k${i}`, i])))).length).toBe(12);
  });

  it("todas las acciones cumplen la restricción de la columna action", () => {
    for (const a of AUDIT_ACTIONS) expect(a).toMatch(/^[a-z][a-z0-9_.]{0,59}$/);
    expect(new Set(AUDIT_ACTIONS).size).toBe(AUDIT_ACTIONS.length);
  });

  it("el filtro de auditoría lista toda acción que escriben las migraciones y las de los dominios de U1 y U7", () => {
    const dir = path.resolve(import.meta.dirname, "../../supabase/migrations");
    const written = new Set<string>();
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".sql"))) {
      for (const m of readFileSync(path.join(dir, f), "utf8").matchAll(/insert into public.admin_audit_log[^;]*?values \([^']*'([a-z][a-z0-9_.]*)'/g)) written.add(m[1]);
    }
    // Las migraciones de U1 (encargos, documentos, capacidades) y U7 (planes) llegan al integrar sus ramas.
    for (const a of ["capability.set", "registration.hand_back", "document.retention", "engagement.create", "engagement.update", "engagement.transition", "plan.config_set", "plan.config_reset", "plan.override_set", "plan.override_deleted", "plan.enforcement_set"]) written.add(a);
    expect(written.size).toBeGreaterThan(15);
    expect([...written].filter((a) => !(AUDIT_ACTIONS as readonly string[]).includes(a))).toEqual([]);
  });
});

describe("estado del sistema: nunca revela secretos", () => {
  const SECRET = "clave-stripe-secreta-de-prueba";
  const env = {
    NODE_ENV: "production",
    NEXT_PUBLIC_SUPABASE_URL: "https://proyecto-secreto.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-clave-secreta",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-secreta",
    STRIPE_SECRET_KEY: SECRET,
    STRIPE_WEBHOOK_SECRET: "whsec_secreto",
    RESEND_API_KEY: "re_secreta",
    EMAIL_FROM: "ECC <hola@example.test>",
    EMAIL_TEAM_TO: "equipo@example.test",
    ADMIN_USER: "usuario-admin",
    ADMIN_PASSWORD: "contraseña-admin",
    ADMIN_EMAILS: "uno@example.test, dos@example.test",
    BILLING_ENABLED: "true",
  } as unknown as NodeJS.ProcessEnv;

  it("devuelve solo booleanos y versiones: ningún valor de variable aparece en la salida", () => {
    const json = JSON.stringify(systemInfo(env));
    for (const v of [SECRET, "service-role-secreta", "anon-clave-secreta", "whsec_secreto", "re_secreta", "proyecto-secreto", "contraseña-admin", "usuario-admin", "equipo@example.test", "uno@example.test", "hola@example.test"]) expect(json, v).not.toContain(v);
  });

  it("indica qué está definido, el cobro y la lista de correos de /admin (solo cuántos)", () => {
    const s = systemInfo(env);
    expect(s.supabaseConfigured).toBe(true);
    expect(s.serviceRoleConfigured).toBe(true);
    expect(s.billingEnabled).toBe(true);
    expect(s.mfaRequired).toBe(true);
    expect(s.adminAllowlist).toBe(2);
    const by = Object.fromEntries(s.flags.map((f) => [f.name, f]));
    expect(by.STRIPE_SECRET_KEY).toMatchObject({ set: true, secret: true });
    expect(by.RESEND_API_KEY).toMatchObject({ set: true, secret: true });
    expect(by.GOOGLE_CLIENT_SECRET).toBeUndefined();
    expect(by.ADMIN_REQUIRE_MFA.set).toBe(false);
  });

  it("sin configurar: lo marca como no definido y sin lista de correos", () => {
    const s = systemInfo({ NODE_ENV: "test" } as unknown as NodeJS.ProcessEnv);
    expect(s.supabaseConfigured).toBe(false);
    expect(s.serviceRoleConfigured).toBe(false);
    expect(s.billingEnabled).toBe(false);
    expect(s.adminAllowlist).toBeNull();
    expect(s.flags.every((f) => !f.set)).toBe(true);
  });

  it("el cobro exige también la clave de Stripe", () => {
    expect(systemInfo({ BILLING_ENABLED: "true" } as unknown as NodeJS.ProcessEnv).billingEnabled).toBe(false);
  });
});

describe("fechas del panel", () => {
  it("siempre en hora de Madrid y con guion si falta o no es válida", () => {
    expect(fmtDateTime("2026-12-05T11:30:00Z")).toBe("05/12/2026 12:30");
    expect(fmtDateTime("2026-07-01T10:00:00Z")).toBe("01/07/2026 12:00");
    expect(fmtDate("2026-12-05T23:30:00Z")).toBe("06/12/2026");
    for (const bad of [null, undefined, "", "no-fecha"]) {
      expect(fmtDateTime(bad)).toBe("—");
      expect(fmtDate(bad)).toBe("—");
    }
  });
});

describe("enlace mailto del panel", () => {
  it("codifica la dirección: una cadena con «?bcc=» o «&body=» no añade cabeceras", () => {
    expect(mailtoHref("ana@example.org")).toBe("mailto:ana@example.org");
    const evil = mailtoHref("ana@example.org?bcc=otra@x.es&body=hola");
    expect(evil).toBe("mailto:ana@example.org%3Fbcc%3Dotra@x.es%26body%3Dhola");
    expect(new URL(evil).search).toBe("");
    expect(mailtoHref("ana@example.org", "Tu solicitud ECC-1")).toBe("mailto:ana@example.org?subject=Tu%20solicitud%20ECC-1");
  });
});

describe("aviso de resultado del panel", () => {
  it("solo pinta claves propias del catálogo, no las del prototipo", async () => {
    const { ResultNotice } = await import("@/components/admin/list");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const messages = { ok: { tone: "ok" as const, text: "Hecho" } };
    expect(renderToStaticMarkup(ResultNotice({ result: "ok", messages }))).toContain("Hecho");
    for (const r of ["constructor", "__proto__", "toString", "hasOwnProperty", "nada", undefined]) expect(renderToStaticMarkup(ResultNotice({ result: r, messages })), String(r)).toBe("");
  });
});

describe("pie del panel: el segundo factor solo se afirma si se exige", () => {
  it("el texto «segundo factor activo» depende de mfaRequired()", () => {
    const shell = readFileSync(path.resolve(import.meta.dirname, "../../src/components/admin/shell.tsx"), "utf8");
    expect(shell).toMatch(/mfaRequired\(process\.env\) \? " · segundo factor activo" : ""/);
  });
});
