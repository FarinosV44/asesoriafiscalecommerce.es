/**
 * Calendario (supabase/migrations/20261207100000_calendar.sql, unidad D6) sobre PGlite: tipo de correo, idioma de las
 * preferencias, enlaces .ics (solo el resumen del secreto, ilegible para el cliente, RLS, MFA), y las dos funciones de
 * service_role (el .ics y la tarea de recordatorios) con su aislamiento entre empresas, el plan y la reversión.
 */
import path from "node:path";
import { createHash } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, migrationFiles, readSql, rollbackDir, type TestDb } from "./helpers/pglite";

const MIGRATION = "20261207100000_calendar";
const OWNER = "d6000000-0000-4000-8000-000000000001";
const MEM = "d6000000-0000-4000-8000-000000000002"; // member
const VIEW = "d6000000-0000-4000-8000-000000000003"; // viewer
const OTHER = "d6000000-0000-4000-8000-000000000004"; // owner de otra empresa
const MFA = "d6000000-0000-4000-8000-000000000005"; // owner con factor verificado (sesión aal1 = pendiente)
const UNCONFIRMED = "d6000000-0000-4000-8000-000000000006"; // miembro con correo sin confirmar

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const H_OWNER = sha("secreto-owner");
const H_VIEW = sha("secreto-viewer");
const H_OTHER = sha("secreto-other");

let t: TestDb;
let EA: string;
let EB: string;
let EM: string;

beforeAll(async () => {
  t = await createTestDb();
  await t.users(OWNER, MEM, VIEW, OTHER, MFA, UNCONFIRMED);
  await t.db.query(`update auth.users set email_confirmed_at = now() where id <> $1`, [UNCONFIRMED]);
  // Confirmar el correo reinicia la aceptación de condiciones (LEGAL-2): se vuelve a aceptar lo vigente, que no es lo que se prueba aquí.
  await t.acceptCurrent(OWNER, MEM, VIEW, OTHER, MFA);
  await t.db.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [MFA]);
  const mk = async (owner: string, name: string, country = "DE") => {
    const id = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment, intra_eu_operations) values ($1, $2, $3, true) returning id`, [owner, name, country])).id;
    await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [id, owner]);
    return id;
  };
  EA = await mk(OWNER, "Acme GmbH");
  EB = await mk(OTHER, "Beta SARL", "FR");
  EM = await mk(MFA, "Mfa Ltd");
  await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'member'), ($1, $3, 'viewer'), ($1, $4, 'member')`, [EA, MEM, VIEW, UNCONFIRMED]);
  await t.db.query(`insert into public.country_registrations (entity_id, country, kind, status, granted_on) values ($1, 'ES', 'oss_union', 'granted', '2026-01-01')`, [EA]);
  await t.db.query(`insert into public.deadline_marks (entity_id, deadline_key, state, calendar_version) values ($1, 'oss-2026-1', 'filed', '2026.11-c3')`, [EA]);
  await t.db.query(`insert into public.custom_deadlines (entity_id, due_on, title) values ($1, '2027-01-15', 'Renovar poder'), ($2, '2027-01-16', 'Secreto de Beta')`, [EA, EB]);
}, 60_000);

describe("estructura y privilegios", () => {
  it("la migración va después de D1 y del cobro, y tiene su reversión", () => {
    const names = migrationFiles().map((f) => path.basename(f));
    expect(names).toContain(`${MIGRATION}.sql`);
    for (const earlier of ["20261203230000_app_domain.sql", "20261204100000_billing.sql"]) expect(names.indexOf(`${MIGRATION}.sql`)).toBeGreaterThan(names.indexOf(earlier));
    expect(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`))).toMatch(/drop table if exists public\.calendar_feed_tokens/);
  });

  it("RLS activada y política restrictiva mfa_required en los enlaces", async () => {
    const r = await t.one<{ rls: boolean; qual: string }>(
      `select c.relrowsecurity as rls, (select p.qual from pg_policies p where p.tablename = 'calendar_feed_tokens' and p.policyname = 'mfa_required' and p.permissive = 'RESTRICTIVE') as qual
         from pg_class c where c.oid = 'public.calendar_feed_tokens'::regclass`,
    );
    expect(r.rls).toBe(true);
    expect(r.qual).toMatch(/mfa_ok\(\).*not_anonymous\(\)/s);
  });

  it("privilegios: anon nada; authenticated no lee token_hash; service_role ningún privilegio de tabla", async () => {
    const col = async (role: string, priv: string, c: string) => (await t.one<{ ok: boolean }>(`select has_column_privilege($1, 'public.calendar_feed_tokens', $3, $2) as ok`, [role, priv, c])).ok;
    const tab = async (role: string, priv: string) => (await t.one<{ ok: boolean }>(`select has_table_privilege($1, 'public.calendar_feed_tokens', $2) as ok`, [role, priv])).ok;
    for (const p of ["select", "insert", "update", "delete"]) {
      expect(await tab("anon", p), `anon ${p}`).toBe(false);
      expect(await tab("service_role", p), `service ${p}`).toBe(false);
    }
    expect(await col("authenticated", "select", "token_hash")).toBe(false);
    expect(await col("authenticated", "select", "last_used_at")).toBe(true);
    expect(await col("authenticated", "insert", "token_hash")).toBe(true);
    expect(await col("authenticated", "update", "token_hash")).toBe(true);
    expect(await col("authenticated", "update", "rotated_at")).toBe(false);
    expect(await col("authenticated", "update", "entity_id")).toBe(false);
    expect(await col("authenticated", "update", "user_id")).toBe(false);
  });

  it("las funciones del calendario solo las ejecuta service_role (ni anon ni authenticated, ni las de app_private)", async () => {
    const q = async (sig: string, role: string) => (await t.one<{ ok: boolean }>(`select has_function_privilege($1, $2::regprocedure, 'execute') as ok`, [role, sig])).ok;
    for (const sig of ["public.calendar_feed_resolve(text)", "public.deadline_reminder_sources(uuid, integer)"]) {
      expect(await q(sig, "service_role"), sig).toBe(true);
      expect(await q(sig, "anon"), sig).toBe(false);
      expect(await q(sig, "authenticated"), sig).toBe(false);
    }
    for (const sig of ["app_private.calendar_bundle(uuid)", "app_private.calendar_feed_tokens_rotated()"]) {
      for (const role of ["anon", "authenticated", "service_role"]) expect(await q(sig, role), `${sig} ${role}`).toBe(false);
    }
  });
});

describe("tipo de correo e idioma de las preferencias", () => {
  it("email_log admite deadline_reminder y sigue rechazando un tipo desconocido", async () => {
    const r = await t.asService<{ outcome: string }>(`select outcome from public.email_log_claim($1, 'deadline_reminder', 'dl:x:y:2027-01-15')`, [OWNER]);
    expect(r[0].outcome).toBe("claimed");
    const again = await t.asService<{ outcome: string }>(`select outcome from public.email_log_claim($1, 'deadline_reminder', 'dl:x:y:2027-01-15')`, [OWNER]);
    expect(again[0].outcome).toBe("duplicate");
    await expect(t.asService(`select * from public.email_log_claim($1, 'otro', 'k')`, [OWNER])).rejects.toThrow();
  });

  it("un miembro guarda sus preferencias con idioma; un idioma ajeno a en/es se rechaza; el valor por defecto es en", async () => {
    await t.as(MEM, "aal1", `insert into public.deadline_alert_prefs (entity_id, user_id, topic, days_before, lang) values ($1, $2, 'oss', 7, 'es')`, [EA, MEM]);
    await t.as(MEM, "aal1", `insert into public.deadline_alert_prefs (entity_id, user_id, topic, days_before) values ($1, $2, '349', 3)`, [EA, MEM]);
    const rows = await t.as<{ topic: string; lang: string }>(MEM, "aal1", `select topic, lang from public.deadline_alert_prefs where entity_id = $1 order by topic`, [EA]);
    expect(rows).toEqual([{ topic: "349", lang: "en" }, { topic: "oss", lang: "es" }]);
    await expect(t.as(MEM, "aal1", `update public.deadline_alert_prefs set lang = 'fr' where entity_id = $1`, [EA])).rejects.toThrow();
    await t.as(MEM, "aal1", `update public.deadline_alert_prefs set lang = 'en' where entity_id = $1 and topic = 'oss'`, [EA]);
    await t.as(MEM, "aal1", `update public.deadline_alert_prefs set lang = 'es' where entity_id = $1`, [EA]);
  });
});

describe("enlaces .ics: RLS", () => {
  it("un miembro (también un visor) crea su enlace; otro usuario no puede crear el suyo a nombre ajeno ni en una empresa ajena", async () => {
    await t.as(OWNER, "aal1", `insert into public.calendar_feed_tokens (entity_id, user_id, token_hash) values ($1, $2, $3)`, [EA, OWNER, H_OWNER]);
    await t.as(VIEW, "aal1", `insert into public.calendar_feed_tokens (entity_id, user_id, token_hash) values ($1, $2, $3)`, [EA, VIEW, H_VIEW]);
    await t.as(OTHER, "aal1", `insert into public.calendar_feed_tokens (entity_id, user_id, token_hash) values ($1, $2, $3)`, [EB, OTHER, H_OTHER]);
    // A nombre de otra persona.
    await expect(t.as(MEM, "aal1", `insert into public.calendar_feed_tokens (entity_id, user_id, token_hash) values ($1, $2, $3)`, [EA, OWNER, sha("x")])).rejects.toThrow(/row-level security|violates/);
    // En una empresa de la que no es miembro.
    await expect(t.as(MEM, "aal1", `insert into public.calendar_feed_tokens (entity_id, user_id, token_hash) values ($1, $2, $3)`, [EB, MEM, sha("y")])).rejects.toThrow(/row-level security|violates|foreign key/);
    // Una sola fila por miembro y empresa.
    await expect(t.as(OWNER, "aal1", `insert into public.calendar_feed_tokens (entity_id, user_id, token_hash) values ($1, $2, $3)`, [EA, OWNER, sha("z")])).rejects.toThrow(/duplicate key/);
  });

  it("el resumen debe ser SHA-256 en hexadecimal: un secreto en claro o corto se rechaza; el resumen es único", async () => {
    await expect(t.as(MEM, "aal1", `insert into public.calendar_feed_tokens (entity_id, user_id, token_hash) values ($1, $2, 'secreto-en-claro')`, [EA, MEM])).rejects.toThrow(/check constraint/);
    await expect(t.as(MEM, "aal1", `insert into public.calendar_feed_tokens (entity_id, user_id, token_hash) values ($1, $2, $3)`, [EA, MEM, H_OWNER])).rejects.toThrow(/duplicate key/);
  });

  it("el cliente ve sus filas sin token_hash; leer la columna es un error de privilegio; no ve las de otras personas", async () => {
    const rows = await t.as<Record<string, unknown>>(OWNER, "aal1", `select entity_id, user_id, created_at, rotated_at, last_used_at from public.calendar_feed_tokens`);
    expect(rows).toHaveLength(1);
    expect(rows[0].user_id).toBe(OWNER);
    await expect(t.as(OWNER, "aal1", `select token_hash from public.calendar_feed_tokens`)).rejects.toThrow(/permission denied/);
    await expect(t.as(OWNER, "aal1", `select * from public.calendar_feed_tokens`)).rejects.toThrow(/permission denied/);
    expect(await t.as(MEM, "aal1", `select 1 from public.calendar_feed_tokens`)).toHaveLength(0);
    expect(await t.as(OTHER, "aal1", `select 1 from public.calendar_feed_tokens where entity_id = $1`, [EA])).toHaveLength(0);
  });

  it("anon, una sesión aal1 con factor verificado y una sesión anónima no leen ni escriben", async () => {
    await expect(t.as(null, "aal1", `select 1 from public.calendar_feed_tokens`)).rejects.toThrow(/permission denied/);
    await t.db.query(`insert into public.calendar_feed_tokens (entity_id, user_id, token_hash) values ($1, $2, $3)`, [EM, MFA, sha("mfa")]);
    expect(await t.as(MFA, "aal1", `select 1 from public.calendar_feed_tokens`)).toHaveLength(0);
    expect(await t.as(MFA, "aal2", `select 1 from public.calendar_feed_tokens`)).toHaveLength(1);
    await expect(t.as(MFA, "aal1", `insert into public.calendar_feed_tokens (entity_id, user_id, token_hash) values ($1, $2, $3)`, [EM, MFA, sha("otra")])).rejects.toThrow();
    expect(await t.as(OWNER, "aal1", `select 1 from public.calendar_feed_tokens`, [], { is_anonymous: true })).toHaveLength(0);
  });

  it("rotar cambia el resumen, anota la rotación y reinicia el último uso; el cliente no puede escribir rotated_at ni mover la fila", async () => {
    await t.db.query(`update public.calendar_feed_tokens set last_used_at = now() where user_id = $1`, [OWNER]);
    const before = await t.as<{ rotated_at: string | null; last_used_at: string | null }>(OWNER, "aal1", `select rotated_at, last_used_at from public.calendar_feed_tokens`);
    expect(before[0].rotated_at).toBeNull();
    expect(before[0].last_used_at).not.toBeNull();
    await t.as(OWNER, "aal1", `update public.calendar_feed_tokens set token_hash = $3 where entity_id = $1 and user_id = $2`, [EA, OWNER, sha("secreto-owner-2")]);
    const after = await t.as<{ rotated_at: string | null; last_used_at: string | null }>(OWNER, "aal1", `select rotated_at, last_used_at from public.calendar_feed_tokens`);
    expect(after[0].rotated_at).not.toBeNull();
    expect(after[0].last_used_at).toBeNull();
    await expect(t.as(OWNER, "aal1", `update public.calendar_feed_tokens set rotated_at = null`)).rejects.toThrow(/permission denied/);
    await expect(t.as(OWNER, "aal1", `update public.calendar_feed_tokens set user_id = $1`, [MEM])).rejects.toThrow(/permission denied/);
    // El resumen viejo ya no abre nada; el nuevo, sí.
    expect(await t.asService(`select public.calendar_feed_resolve($1) as r`, [H_OWNER])).toEqual([{ r: null }]);
    expect((await t.asService<{ r: unknown }>(`select public.calendar_feed_resolve($1) as r`, [sha("secreto-owner-2")]))[0].r).not.toBeNull();
    await t.as(OWNER, "aal1", `update public.calendar_feed_tokens set token_hash = $3 where entity_id = $1 and user_id = $2`, [EA, OWNER, H_OWNER]);
  });

  it("revocar borra la fila y el enlace deja de abrir; dejar de ser miembro también lo borra", async () => {
    await t.as(VIEW, "aal1", `delete from public.calendar_feed_tokens where entity_id = $1`, [EA]);
    expect(await t.asService(`select public.calendar_feed_resolve($1) as r`, [H_VIEW])).toEqual([{ r: null }]);
    await t.as(VIEW, "aal1", `insert into public.calendar_feed_tokens (entity_id, user_id, token_hash) values ($1, $2, $3)`, [EA, VIEW, H_VIEW]);
    await t.db.query(`delete from public.entity_members where entity_id = $1 and user_id = $2`, [EA, VIEW]);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.calendar_feed_tokens where user_id = $1`, [VIEW])).n).toBe(0);
    expect(await t.asService(`select public.calendar_feed_resolve($1) as r`, [H_VIEW])).toEqual([{ r: null }]);
    await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'viewer')`, [EA, VIEW]);
  });
});

describe("calendar_feed_resolve (el .ics, service_role)", () => {
  it("ni anon ni authenticated pueden llamarla", async () => {
    await expect(t.as(OWNER, "aal1", `select public.calendar_feed_resolve($1)`, [H_OWNER])).rejects.toThrow(/permission denied/);
    await expect(t.as(null, "aal1", `select public.calendar_feed_resolve($1)`, [H_OWNER])).rejects.toThrow(/permission denied/);
  });

  it("devuelve los datos de UNA empresa (la del enlace) y solo las columnas del calendario", async () => {
    const r = (await t.asService<{ r: Record<string, unknown> }>(`select public.calendar_feed_resolve($1) as r`, [H_OWNER]))[0].r as {
      entity: Record<string, unknown>;
      registrations: Array<Record<string, unknown>>;
      marks: unknown[];
      custom: Array<Record<string, unknown>>;
    };
    expect(r.entity.id).toBe(EA);
    expect(Object.keys(r.entity).sort()).toEqual(["country_of_establishment", "created_at", "id", "intra_eu_operations", "intrastat_obliged", "legal_name"]);
    expect(r.registrations).toHaveLength(1);
    expect(Object.keys(r.registrations[0]).sort()).toEqual(["country", "granted_on", "id", "kind", "representative", "status", "stream", "valid_until"]);
    expect(r.marks).toEqual([{ deadline_key: "oss-2026-1", state: "filed" }]);
    expect(r.custom).toHaveLength(1);
    expect(r.custom[0].title).toBe("Renovar poder");
    // Nada de la otra empresa.
    expect(JSON.stringify(r)).not.toContain("Secreto de Beta");
    expect(JSON.stringify(r)).not.toContain(EB);
  });

  it("el enlace de otra empresa devuelve la suya, un resumen desconocido o mal formado devuelve null", async () => {
    const o = (await t.asService<{ r: { entity: { id: string }; custom: Array<{ title: string }> } }>(`select public.calendar_feed_resolve($1) as r`, [H_OTHER]))[0].r;
    expect(o.entity.id).toBe(EB);
    expect(o.custom.map((c) => c.title)).toEqual(["Secreto de Beta"]);
    for (const bad of [sha("no-existe"), "no-es-hex", "", "A".repeat(64)]) expect(await t.asService(`select public.calendar_feed_resolve($1) as r`, [bad]), bad).toEqual([{ r: null }]);
    expect(await t.asService(`select public.calendar_feed_resolve(null) as r`)).toEqual([{ r: null }]);
  });

  it("anota el último uso como mucho una vez por hora", async () => {
    await t.db.query(`update public.calendar_feed_tokens set last_used_at = null where user_id = $1`, [OTHER]);
    await t.asService(`select public.calendar_feed_resolve($1)`, [H_OTHER]);
    const first = (await t.one<{ last_used_at: string }>(`select last_used_at from public.calendar_feed_tokens where user_id = $1`, [OTHER])).last_used_at;
    expect(first).not.toBeNull();
    await t.db.query(`update public.calendar_feed_tokens set last_used_at = now() - interval '10 minutes' where user_id = $1`, [OTHER]);
    const tenMinutes = (await t.one<{ last_used_at: string }>(`select last_used_at from public.calendar_feed_tokens where user_id = $1`, [OTHER])).last_used_at;
    await t.asService(`select public.calendar_feed_resolve($1)`, [H_OTHER]);
    expect((await t.one<{ last_used_at: string }>(`select last_used_at from public.calendar_feed_tokens where user_id = $1`, [OTHER])).last_used_at).toEqual(tenMinutes);
    await t.db.query(`update public.calendar_feed_tokens set last_used_at = now() - interval '2 hours' where user_id = $1`, [OTHER]);
    const old = (await t.one<{ last_used_at: string }>(`select last_used_at from public.calendar_feed_tokens where user_id = $1`, [OTHER])).last_used_at;
    await t.asService(`select public.calendar_feed_resolve($1)`, [H_OTHER]);
    expect(new Date((await t.one<{ last_used_at: string }>(`select last_used_at from public.calendar_feed_tokens where user_id = $1`, [OTHER])).last_used_at).getTime()).toBeGreaterThan(new Date(old).getTime());
  });
});

describe("deadline_reminder_sources (tarea de recordatorios, service_role)", () => {
  type Source = { entity: { id: string }; recipients: Array<{ user_id: string; email: string; lang: string; prefs: Array<{ topic: string; days: number }> }>; marks: unknown[]; custom: unknown[]; registrations: unknown[] };
  const run = async (after: string | null = null, limit = 25) => (await t.asService<{ r: Source[] }>(`select public.deadline_reminder_sources($1, $2) as r`, [after, limit]))[0].r;

  it("ni anon ni authenticated pueden llamarla", async () => {
    await expect(t.as(OWNER, "aal1", `select public.deadline_reminder_sources()`)).rejects.toThrow(/permission denied/);
    await expect(t.as(null, "aal1", `select public.deadline_reminder_sources()`)).rejects.toThrow(/permission denied/);
  });

  it("solo las empresas con preferencias de plazos; los destinatarios son los miembros con correo confirmado y sus preferencias", async () => {
    await t.db.query(`delete from public.deadline_alert_prefs`);
    expect(await run()).toEqual([]);
    await t.db.query(
      `insert into public.deadline_alert_prefs (entity_id, user_id, topic, days_before, lang) values
         ($1, $2, 'oss', 7, 'es'), ($1, $2, '349', 3, 'es'), ($1, $3, 'custom', 1, 'en'), ($1, $4, 'oss', 5, 'en'),
         ($1, $2, 'document_expiry', 30, 'es')`,
      [EA, MEM, OWNER, UNCONFIRMED],
    );
    const sources = await run();
    expect(sources.map((s) => s.entity.id)).toEqual([EA]);
    const rec = sources[0].recipients;
    expect(rec.map((r) => r.user_id).sort()).toEqual([MEM, OWNER].sort());
    const mem = rec.find((r) => r.user_id === MEM)!;
    expect(mem.email).toBe(`${MEM}@example.test`);
    expect(mem.lang).toBe("es");
    // Solo los temas de plazos: document_expiry es de otra unidad y no se envía desde aquí.
    expect(mem.prefs).toEqual([{ topic: "349", days: 3 }, { topic: "oss", days: 7 }]);
    expect(rec.find((r) => r.user_id === OWNER)!.prefs).toEqual([{ topic: "custom", days: 1 }]);
    expect(sources[0].marks).toHaveLength(1);
    expect(sources[0].custom).toHaveLength(1);
    expect(JSON.stringify(sources)).not.toContain("Secreto de Beta");
  });

  it("pagina por id con cursor y respeta el límite", async () => {
    await t.db.query(`insert into public.deadline_alert_prefs (entity_id, user_id, topic, days_before) values ($1, $2, 'oss', 3)`, [EB, OTHER]);
    const ids = [EA, EB].sort();
    const first = await run(null, 1);
    expect(first.map((s) => s.entity.id)).toEqual([ids[0]]);
    const second = await run(ids[0], 1);
    expect(second.map((s) => s.entity.id)).toEqual([ids[1]]);
    expect(await run(ids[1], 1)).toEqual([]);
    expect((await run(null, 1000)).length).toBe(2);
    expect((await run(null, 0)).length).toBe(1);
  });

  it("con el cobro aplicado, solo las empresas cuyo propietario tiene Control (suscripción o encargo); con el cobro sin aplicar, todas", async () => {
    await t.db.query(`update public.billing_config set enforce_limits = true where id`);
    try {
      expect(await run()).toEqual([]);
      await t.db.query(
        `insert into public.subscriptions (user_id, plan, status, billing_interval, stripe_customer_id, stripe_subscription_id) values ($1, 'control', 'active', 'month', 'cus_d6', 'sub_d6')`,
        [OWNER],
      );
      expect((await run()).map((s) => s.entity.id)).toEqual([EA]);
      await t.db.query(`update public.subscriptions set status = 'past_due' where user_id = $1`, [OWNER]);
      expect(await run()).toEqual([]);
    } finally {
      await t.db.query(`update public.billing_config set enforce_limits = false where id`);
      await t.db.query(`delete from public.subscriptions where user_id = $1`, [OWNER]);
    }
    expect((await run()).length).toBe(2);
  });
});

describe("lo que se guarda lo lee el calendario (CHECK iguales que el lector)", () => {
  const insertTitle = (title: string, due = "2027-01-24") => t.as(MEM, "aal1", `insert into public.custom_deadlines (entity_id, due_on, title) values ($1, $2, $3) returning id`, [EA, due, title]);
  const BAD: Array<[string, string]> = [
    ["NBSP al principio", "\u00a0Pagar la tasa"],
    ["tabulador al final", "Pagar la tasa\t"],
    ["salto de línea al final", "Pagar la tasa\n"],
    ["U+3000 al final", "Pagar la tasa\u3000"],
    ["U+FEFF al principio", "\ufeffPagar"],
    ["control en medio", "Pagar\u0007 la tasa"],
    ["U+2028 en medio", "Pagar\u2028la tasa"],
    ["RLO U+202E", "Pagar \u202etasa"],
    ["aislante bidi U+2067", "Pagar \u2067tasa"],
    ["ancho cero U+200B", "Pagar\u200bla tasa"],
    ["selector de variación U+FE0F", "Pagar\ufe0f"],
    ["etiqueta U+E0041", "Pagar \u{E0041}"],
  ];
  for (const [name, title] of BAD) {
    it(`rechaza el título: ${name}`, async () => {
      await expect(insertTitle(title)).rejects.toThrow(/custom_deadlines_title_plain|check constraint/);
    });
  }
  it("admite títulos normales: con acentos, ZWNJ/ZWJ y espacios dobles dentro; y el UPDATE también se vigila", async () => {
    for (const ok of ["Renovar poder", "می\u200cخواهم", "Pagar  la tasa", "Año fiscal 2027"]) await insertTitle(ok);
    await expect(t.as(MEM, "aal1", `update public.custom_deadlines set title = $2 where entity_id = $1 and title = 'Renovar poder'`, [EA, "x\t"])).rejects.toThrow(/check constraint/);
  });
  it("due_on: 2000-01-01 y 2100-12-31 entran; 1999-12-31 y 2101-01-01 no (el año 10000 ni siquiera cabe en date de PostgreSQL)", async () => {
    await insertTitle("Extremo bajo", "2000-01-01");
    await insertTitle("Extremo alto", "2100-12-31");
    for (const due of ["1999-12-31", "2101-01-01"]) await expect(insertTitle("Fuera", due)).rejects.toThrow(/custom_deadlines_due_range|check constraint/);
  });
  it("fechas de registros: dentro de 2000..2100 o nulas; fuera, rechazadas (alta y cambio)", async () => {
    const ins = (extra: string) => t.as(MEM, "aal1", `insert into public.country_registrations (entity_id, country, kind, status${extra ? ", valid_until" : ""}) values ($1, 'IT', 'vat', 'granted'${extra ? `, '${extra}'` : ""}) returning id`, [EA]);
    const row = (await ins("2030-06-30"))[0] as { id: string };
    await expect(t.as(MEM, "aal1", `update public.country_registrations set valid_until = '2101-01-01' where id = $1`, [row.id])).rejects.toThrow(/reg_date_range|check constraint/);
    await expect(t.as(MEM, "aal1", `update public.country_registrations set granted_on = '1999-12-31' where id = $1`, [row.id])).rejects.toThrow(/reg_date_range|check constraint/);
    await t.db.query(`delete from public.country_registrations where id = $1`, [row.id]);
  });
  it("calendar_bundle lleva created_by y el nombre de quien añadió cada plazo propio", async () => {
    await t.db.query(`update public.profiles set full_name = 'Marta Pérez' where id = $1`, [MEM]);
    const id = ((await t.as(MEM, "aal1", `insert into public.custom_deadlines (entity_id, due_on, title) values ($1, '2027-02-02', 'Con autor') returning id`, [EA]))[0] as { id: string }).id;
    await t.db.query(`insert into public.calendar_feed_tokens (entity_id, user_id, token_hash) values ($1, $2, $3) on conflict do nothing`, [EA, MEM, H_VIEW]);
    const r = await t.asService<{ r: { custom: Array<{ id: string; created_by: string | null; author: string | null }> } }>(`select public.calendar_feed_resolve($1) as r`, [H_VIEW]);
    const mine = r[0]!.r.custom.find((c) => c.id === id)!;
    expect(mine.created_by).toBe(MEM);
    expect(mine.author).toBe("Marta Pérez");
    await t.db.query(`delete from public.calendar_feed_tokens where user_id = $1 and token_hash = $2`, [MEM, H_VIEW]);
  });
  it("deadline_reminder_sources devuelve por destinatario las claves ya reservadas (no las fallidas ni las de otra empresa)", async () => {
    await t.db.query(`insert into public.deadline_alert_prefs (entity_id, user_id, topic, days_before) values ($1, $2, 'custom', 7) on conflict do nothing`, [EA, OWNER]);
    await t.asService(`select * from public.email_log_claim($1, 'deadline_reminder', $2)`, [OWNER, `dl:${EA}:custom-aaa:2027-01-30`]);
    await t.asService(`select * from public.email_log_claim($1, 'deadline_reminder', $2)`, [OWNER, `dl:${EB}:custom-bbb:2027-01-30`]);
    const failed = (await t.asService<{ id: string }>(`select id from public.email_log_claim($1, 'deadline_reminder', $2)`, [OWNER, `dl:${EA}:custom-ccc:2027-01-30`]))[0]!;
    await t.db.query(`update public.email_log set status = 'failed' where dedupe_key = $1`, [`dl:${EA}:custom-ccc:2027-01-30`]);
    void failed;
    const r = await t.asService<{ r: Array<{ entity: { id: string }; recipients: Array<{ user_id: string; claimed: string[] }> }> }>(`select public.deadline_reminder_sources(null, 100) as r`);
    const src = r[0]!.r.find((x) => x.entity.id === EA)!;
    const me = src.recipients.find((x) => x.user_id === OWNER)!;
    expect(me.claimed).toEqual([`dl:${EA}:custom-aaa:2027-01-30`]);
  });
});

describe("reversión", () => {
  it("revertir no toca email_log (deadline_reminder es de D1), quita la tabla, las funciones y el idioma, y se puede volver a aplicar", async () => {
    const x = await createTestDb();
    await x.users(OWNER);
    await x.asService(`select * from public.email_log_claim($1, 'deadline_reminder', 'k1')`, [OWNER]);
    await x.asService(`select * from public.email_log_claim($1, 'welcome', 'k2')`, [OWNER]);
    await x.db.exec(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`)));
    expect((await x.one<{ n: number }>(`select count(*)::int as n from public.email_log`)).n).toBe(2);
    expect((await x.asService<{ outcome: string }>(`select outcome from public.email_log_claim($1, 'deadline_reminder', 'k3')`, [OWNER]))[0].outcome).toBe('claimed');
    expect((await x.one<{ n: number }>(`select count(*)::int as n from pg_class where relname = 'calendar_feed_tokens'`)).n).toBe(0);
    expect((await x.one<{ n: number }>(`select count(*)::int as n from pg_proc where proname in ('calendar_feed_resolve', 'deadline_reminder_sources', 'calendar_bundle')`)).n).toBe(0);
    expect((await x.one<{ n: number }>(`select count(*)::int as n from information_schema.columns where table_name = 'deadline_alert_prefs' and column_name = 'lang'`)).n).toBe(0);
    await x.db.exec(readSql(path.join(path.dirname(rollbackDir), "migrations", `${MIGRATION}.sql`)));
    await x.asService(`select * from public.email_log_claim($1, 'deadline_reminder', 'k4')`, [OWNER]);
  }, 60_000);
});
