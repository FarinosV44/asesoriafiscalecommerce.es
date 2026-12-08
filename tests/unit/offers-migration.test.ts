/**
 * Migración de ofertas personalizadas (20261206110000_offers.sql, OFFERS/O1) sobre PGlite con todas las anteriores: máquina de
 * estados, contenido inmutable tras enviar, token solo como sha256, búsqueda mínima por huella (correo enmascarado, estados finales
 * sin contenido), «vista» una sola vez, aceptación de un solo uso ligada al correo verificado (sin plegado Unicode) o a la empresa,
 * caducidad con el reloj de la base, historial de sesiones de Checkout y pago validado, anonimización y purga, RLS (nada para anon ni
 * para otros usuarios), backoffice auditado y reversión.
 *
 * El tiempo: las funciones no aceptan una hora del llamante. Para «envejecer» una oferta, la prueba usa el propietario con los
 * disparadores desactivados (session_replication_role = replica) y desplaza sus fechas.
 */
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { generateLinkToken } from "@/lib/security/link-token";
import { createTestDb, migrationFiles, readSql, rollbackDir, type TestDb } from "./helpers/pglite";

const MIGRATION = "20261206110000_offers";
const ADMIN = "c0000000-0000-4000-8000-000000000001";
const SUPPORT = "c0000000-0000-4000-8000-000000000002";
const CLIENT = "c0000000-0000-4000-8000-000000000003"; // recibe la oferta (correo = su correo)
const OTHER = "c0000000-0000-4000-8000-000000000004";
const COWORKER = "c0000000-0000-4000-8000-000000000005"; // administrador de la empresa de la oferta, con otro correo
const UNVERIFIED = "c0000000-0000-4000-8000-000000000006";
const KELVIN = "c0000000-0000-4000-8000-000000000007"; // U+212A "ai@acme.test" (signo Kelvin)
const UPPER = "c0000000-0000-4000-8000-000000000008"; // Kai@ACME.test
const NO_ACCOUNT = "c0000000-0000-4000-8000-0000000000ff";
const ZERO = "00000000-0000-0000-0000-000000000000";
const emailOf = (id: string) => `${id}@example.test`;
const EUR = (n: number) => n * 100;
const KELVIN_EMAIL = `${String.fromCharCode(0x212a)}ai@acme.test`;

let t: TestDb;
let entity: string;
let otherEntity: string;

const ITEMS = [
  { description: "Alta en el registro de IVA", quantity: 1, unit_amount_cents: EUR(900) },
  { description: "Declaración trimestral", quantity: 4, unit_amount_cents: EUR(150) },
];
const TOTAL = EUR(900) + 4 * EUR(150);
const base = (extra: object = {}) => ({ recipient_email: emailOf(CLIENT), title: "Representación fiscal en España", items: ITEMS, ...extra });

const svc = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => t.asService<T>(sql, params);
const create = async (extra: object = {}): Promise<{ id: string; reference: string }> =>
  (await svc<{ r: { id: string; reference: string } }>(`select public.admin_offer_create($1, 'admin@ecc.test', $2::jsonb) as r`, [ADMIN, JSON.stringify(base(extra))]))[0]!.r;
const send = async (id: string, hash: string, terms = "2026-12-06") =>
  (await svc<{ r: Record<string, unknown> }>(`select public.admin_offer_send($1, 'admin@ecc.test', $2, $3, $4) as r`, [ADMIN, id, hash, terms]))[0]!.r;
const sent = async (extra: object = {}) => {
  const o = await create(extra);
  const tok = generateLinkToken();
  await send(o.id, tok.hash);
  return { ...o, ...tok };
};
const lookup = async (hash: string) => (await svc<{ r: Record<string, unknown> | null }>(`select public.offer_lookup($1) as r`, [hash]))[0]!.r;
const view = async (hash: string) => (await svc<{ r: Record<string, unknown> | null }>(`select public.offer_mark_viewed($1) as r`, [hash]))[0]!.r;
const accept = async (hash: string, user: string, ent: string | null = null) =>
  (await svc<{ r: Record<string, unknown> }>(`select public.offer_accept($1, $2, $3) as r`, [hash, user, ent]))[0]!.r;
const cancel = async (id: string, reason = "x") =>
  (await svc<{ r: { changed: boolean; open_session_ids: string[] } }>(`select public.admin_offer_cancel($1, 'admin@ecc.test', $2, $3) as r`, [ADMIN, id, reason]))[0]!.r;
const row = (id: string) => t.one<Record<string, unknown>>(`select * from public.offers where id = $1`, [id]);
const sessions = async (id: string) => (await t.db.query<{ session_id: string; state: string }>(`select session_id, state from app_private.offer_sessions where offer_id = $1 order by created_at, session_id`, [id])).rows;
const audit = async (action: string, target?: string) =>
  (await t.db.query<{ admin_id: string; admin_email: string | null; meta: Record<string, unknown>; target_id: string | null }>(
    `select admin_id, admin_email, meta, target_id from public.admin_audit_log where action = $1 and ($2::text is null or target_id = $2) order by id`, [action, target ?? null])).rows;

let sessionSeq = 0;
const newSession = () => `cs_test_${String(++sessionSeq).padStart(4, "0")}Abc`;
const setSession = async (id: string, user: string, s: string, prev: string | null) =>
  (await svc<{ r: boolean }>(`select public.offer_set_checkout_session($1, $2, $3, $4) as r`, [id, user, s, prev]))[0]!.r;
const recordSession = async (id: string, s: string, state: string) =>
  (await svc<{ r: string }>(`select public.offer_record_session($1, $2, $3) as r`, [id, s, state]))[0]!.r;
let piSeq = 0;
const pay = async (id: string, s: string | null, over: { amount?: number | null; currency?: string; payer?: string | null } = {}) => {
  const o = await row(id);
  const amount = over.amount === undefined ? o.amount_cents : over.amount;
  const payer = over.payer === undefined ? o.accepted_by : over.payer;
  return (await svc<{ r: string }>(`select public.offer_mark_paid($1, $2, null, $3, $4, $5, $6, 'paid') as r`, [id, s, `pi_${++piSeq}`, amount, over.currency ?? "eur", payer]))[0]!.r;
};
/** Devolución del cobro registrado de la oferta (su PaymentIntent) o de otro. */
const refundOf = async (id: string, re: string, full = true, pi?: string) =>
  (await svc<{ r: string }>(`select public.offer_mark_refunded($1, $2, $3, $4) as r`, [id, pi ?? ((await row(id)).stripe_payment_intent_id as string), re, full]))[0]!.r;
/** Oferta aceptada por CLIENT con una sesión de Checkout abierta. */
const acceptedWithSession = async (extra: object = {}) => {
  const o = await sent(extra);
  await accept(o.hash, CLIENT);
  const session = newSession();
  await setSession(o.id, CLIENT, session, null);
  return { ...o, session };
};
const paidOffer = async () => {
  const o = await acceptedWithSession();
  expect(await pay(o.id, o.session)).toBe("paid");
  return o;
};
/** Desplaza hacia atrás todas las fechas de la oferta (sin disparadores: solo el propietario puede). */
async function age(id: string, days: number) {
  await t.db.exec(`set session_replication_role = replica`);
  try {
    const cols = ["created_at", "updated_at", "sent_at", "last_sent_at", "expires_at", "first_viewed_at", "accepted_at", "paid_at", "declined_at", "refunded_at", "cancelled_at"];
    await t.db.query(`update public.offers set ${cols.map((c) => `${c} = ${c} - make_interval(days => $2)`).join(", ")} where id = $1`, [id, days]);
  } finally {
    await t.db.exec(`reset session_replication_role`);
  }
}
const sentExpired = async (extra: object = {}) => {
  const o = await sent({ validity_days: 1, ...extra });
  await age(o.id, 2);
  return o;
};

beforeAll(async () => {
  t = await createTestDb();
  await t.users(ADMIN, SUPPORT, CLIENT, OTHER, COWORKER, UNVERIFIED);
  await t.db.query(`update auth.users set email_confirmed_at = now() where id <> $1`, [UNVERIFIED]);
  await t.db.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $3, now()), ($2, 'Kai@ACME.test', now())`, [KELVIN, UPPER, KELVIN_EMAIL]);
  await t.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'Admin'), ($2, 'support', 'Soporte')`, [ADMIN, SUPPORT]);
  await t.db.query(`update public.profiles set privacy_accepted_at = now()`);
  entity = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Acme GmbH', 'DE') returning id`, [OTHER])).id;
  await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'admin')`, [entity, OTHER, COWORKER]);
  otherEntity = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Otra SL', 'ES') returning id`, [CLIENT])).id;
  await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [otherEntity, CLIENT]);
}, 60_000);

describe("fichero y reversión", () => {
  it("va después de cobro, tiene reversión y la reversión deja la base sin rastro de ofertas", async () => {
    const names = migrationFiles().map((f) => path.basename(f, ".sql"));
    expect(names.indexOf(MIGRATION)).toBeGreaterThan(names.indexOf("20261204100000_billing"));
    expect(names.indexOf(MIGRATION)).toBeGreaterThan(names.indexOf("20261203230000_app_domain"));
    const down = readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`));
    expect(down).toMatch(/drop table if exists public\.offers/);

    const t2 = await createTestDb();
    // Las reversiones se aplican en orden inverso: primero las de las migraciones posteriores que ampliaron ofertas (O2 añadió una
    // función y una sobrecarga de admin_offer_send que la reversión de O1 no conoce; D-089 cambió las funciones de partidas y añadió una
    // restricción; O3 añadió offer_record_service_payment), después la de O1.
    for (const later of ["20261208153000_offers_o3", "20261208120000_offers_suplidos_discounts", "20261206167000_offers_o2", "20261206166000_offers_mark_paid_strict"]) await t2.db.exec(readSql(path.join(rollbackDir, `${later}.down.sql`)));
    await t2.db.exec(down);
    const left = await t2.db.query<{ n: number }>(
      `select (select count(*) from pg_tables where tablename in ('offers', 'offer_counters', 'offer_sessions', 'offer_refunds'))
            + (select count(*) from pg_proc where proname like 'offer%' or proname like 'admin_offer%' or proname = 'next_offer_reference' or proname = 'valid_offer_items'
                                                or proname in ('norm_email', 'mask_email', 'require_token_hash', 'require_session_id'))
            + (select count(*) from information_schema.columns where column_name = 'offer_id') as n`,
    );
    expect(Number(left.rows[0]!.n)).toBe(0);
    // Y se puede volver a aplicar.
    await t2.db.exec(readSql(migrationFiles().find((f) => f.includes(MIGRATION))!));
  }, 60_000);

  it("ninguna función de ofertas acepta una hora del llamante (el reloj es el de la base)", async () => {
    const r = await t.db.query<{ proname: string }>(
      `select proname from pg_proc where (proname like 'offer%' or proname like 'admin_offer%') and (proargnames::text like '%p_now%' or proargnames::text like '%now%')`);
    expect(r.rows).toEqual([]);
    // Llamar con una hora de más ya no existe como función: no se puede adelantar ni atrasar un plazo.
    const o = await sentExpired();
    await expect(svc(`select public.offer_accept($1, $2, null, '2000-01-01')`, [o.hash, CLIENT])).rejects.toThrow(/does not exist/);
    await expect(svc(`select public.offers_expire_due('2999-01-01')`)).rejects.toThrow(/does not exist/);
    await expect(accept(o.hash, CLIENT)).rejects.toThrow(/offer_not_available/);
  });
});

describe("creación y referencia", () => {
  it("crea un borrador con referencia ECC-O-AAAA-NNNN, importe = suma de partidas y auditoría", async () => {
    const o = await create();
    expect(o.reference).toMatch(new RegExp(`^ECC-O-${new Date().getUTCFullYear()}-\\d{4}$`));
    const r = await row(o.id);
    expect(r).toMatchObject({ status: "draft", amount_cents: TOTAL, billing_interval: "one_off", currency: "eur", validity_days: 30, token_hash: null, terms_version: null, created_by: ADMIN });
    const [a] = await audit("offer.create", o.id);
    expect(a).toMatchObject({ admin_id: ADMIN, admin_email: "admin@ecc.test" });
    expect(JSON.stringify(a!.meta)).not.toContain("@");
  });

  it("las referencias son únicas y correlativas aunque se creen en paralelo", async () => {
    const refs = (await Promise.all(Array.from({ length: 5 }, () => create()))).map((o) => o.reference);
    expect(new Set(refs).size).toBe(5);
    const n = refs.map((x) => Number(x.slice(-4))).sort((a, b) => a - b);
    expect(n[4]! - n[0]!).toBe(4);
  });

  it("normaliza el correo (recorta y minúsculas SOLO ASCII) y rechaza datos no válidos", async () => {
    const o = await create({ recipient_email: "  Cliente@Example.TEST " });
    expect((await row(o.id)).recipient_email).toBe("cliente@example.test");
    const k = await create({ recipient_email: KELVIN_EMAIL.toUpperCase() });
    expect((await row(k.id)).recipient_email).toBe(`${String.fromCharCode(0x212a)}ai@acme.test`.replace(/[A-Z]/g, (c) => c.toLowerCase()));
    const bad: object[] = [
      { recipient_email: "sin-arroba" },
      { items: [] },
      { items: [{ description: "x", quantity: 0, unit_amount_cents: 100 }] },
      { items: [{ description: "x", quantity: 1, unit_amount_cents: 1.5 }] },
      { items: [{ description: "x", quantity: 1, unit_amount_cents: 100, extra: 1 }] },
      { items: [{ description: "  ", quantity: 1, unit_amount_cents: 100 }] },
      { items: [{ description: "x", quantity: 1, unit_amount_cents: "100" }] },
      { items: [{ description: "x", quantity: 1, unit_amount_cents: 100_000_000 }] }, // por línea ≤ 99.999.999
      { items: Array.from({ length: 2 }, () => ({ description: "x", quantity: 100, unit_amount_cents: 99_999_999 })) }, // total > 100.000.000
      { billing_interval: "week" },
      { grants_plan: "control" },
      { plan_limits: { seats: 3 } }, // límites sin plan Empresa
      { grants_plan: "empresa", plan_limits: { nope: 1 } },
      { validity_days: 91 },
      { validity_days: 0 },
      { validity_days: "30" },
      { engagement_template: "Con Mayúsculas" },
      { conditions: "x".repeat(8001) },
      { title: "" },
      { entity_id: "no-es-uuid" },
      { desconocido: true },
    ];
    for (const extra of bad) await expect(create(extra), JSON.stringify(extra)).rejects.toThrow();
    await expect(svc(`select public.admin_offer_create($1, 'a@b.test', '[]'::jsonb)`, [ADMIN])).rejects.toThrow(/offer_invalid_data/);
    await expect(svc(`select public.admin_offer_create($1, 'a@b.test', $2::jsonb)`, [ADMIN, JSON.stringify({ title: "Sin partidas", recipient_email: "a@b.test" })])).rejects.toThrow(/offer_invalid_items/);
  });

  it("el tope de importe se rechaza con un error de datos (no de desbordamiento) y el máximo exacto pasa", async () => {
    const over = Array.from({ length: 20 }, () => ({ description: "x", quantity: 100, unit_amount_cents: 99_999_999 }));
    await expect(create({ items: over })).rejects.toThrow(/offer_invalid_items/);
    const ok = await create({ items: [{ description: "tope", quantity: 1, unit_amount_cents: 99_999_999 }, { description: "resto", quantity: 1, unit_amount_cents: 1 }] });
    expect((await row(ok.id)).amount_cents).toBe(100_000_000);
  });

  it("acepta periodicidad, plan Empresa con límites válidos, plantilla y vigencia de hasta 90 días", async () => {
    const o = await create({ billing_interval: "quarter", grants_plan: "empresa", plan_limits: { seats: 10, storageMb: 2048 }, engagement_template: "gestion-recurrente", validity_days: 90, entity_id: entity, recipient_name: "Ana" });
    expect(await row(o.id)).toMatchObject({ billing_interval: "quarter", grants_plan: "empresa", engagement_template: "gestion-recurrente", validity_days: 90, entity_id: entity });
  });

  it("actualiza un borrador solo en los campos enviados, recalcula el importe y audita los campos", async () => {
    const o = await create({ title: "Original" });
    await svc(`select public.admin_offer_update($1, 'admin@ecc.test', $2, $3::jsonb)`, [ADMIN, o.id, JSON.stringify({ title: "Nuevo título", items: [{ description: "Solo una", quantity: 2, unit_amount_cents: 5000 }] })]);
    expect(await row(o.id)).toMatchObject({ title: "Nuevo título", amount_cents: 10000, recipient_email: emailOf(CLIENT) });
    const [a] = await audit("offer.update", o.id);
    expect((a!.meta.fields as string[]).slice().sort()).toEqual(["items", "title"]);
    await expect(svc(`select public.admin_offer_update($1, 'a@b.test', $2, '{"desconocido":1}'::jsonb)`, [ADMIN, o.id])).rejects.toThrow(/offer_invalid_data/);
    await expect(svc(`select public.admin_offer_update($1, 'a@b.test', $2, '{"title":"x"}'::jsonb)`, [ADMIN, "c9999999-0000-4000-8000-000000000000"])).rejects.toThrow(/offer_not_found/);
  });
});

describe("envío: contenido congelado y token solo como sha256", () => {
  it("envía: congela términos y huella del contenido, guarda solo el hash y fija la caducidad con el reloj de la base", async () => {
    const o = await create({ validity_days: 10 });
    const tok = generateLinkToken();
    const r = await send(o.id, tok.hash, "2026-12-06");
    expect(r).toMatchObject({ reference: o.reference, resend: false, terms_version: "2026-12-06" });
    const saved = await row(o.id);
    expect(saved).toMatchObject({ status: "sent", token_hash: tok.hash, terms_version: "2026-12-06", send_count: 1 });
    expect(saved.content_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(new Date(saved.expires_at as string).getTime() - new Date(saved.last_sent_at as string).getTime()).toBe(10 * 86_400_000);
    expect(Math.abs(Date.now() - new Date(saved.sent_at as string).getTime())).toBeLessThan(120_000);
    // El token en claro no está en ninguna columna de la fila.
    expect(JSON.stringify(saved)).not.toContain(tok.token);
    expect((await audit("offer.send", o.id))[0]!.meta).toMatchObject({ terms_version: "2026-12-06", send_count: 1 });
    expect(JSON.stringify((await audit("offer.send", o.id))[0]!.meta)).not.toContain(tok.token);
  });

  it("la huella del contenido es la de sus campos y distinta si cambia el contenido", async () => {
    const a = await sent({ title: "Uno" });
    const b = await sent({ title: "Dos" });
    expect((await row(a.id)).content_sha256).not.toBe((await row(b.id)).content_sha256);
  });

  it("rechaza hashes y versiones de términos mal formados", async () => {
    const o = await create();
    await expect(send(o.id, "no-es-hex")).rejects.toThrow(/offer_invalid_data/);
    await expect(send(o.id, generateLinkToken().token)).rejects.toThrow(/offer_invalid_data/); // el token en claro no es un hash
    await expect(send(o.id, generateLinkToken().hash, "con espacios")).rejects.toThrow(/offer_invalid_data/);
    expect((await row(o.id)).status).toBe("draft");
  });

  it("tras enviar, el contenido es inmutable por cualquier camino (función y SQL directo)", async () => {
    const o = await sent();
    await expect(svc(`select public.admin_offer_update($1, 'a@b.test', $2, '{"title":"Otro"}'::jsonb)`, [ADMIN, o.id])).rejects.toThrow(/offer_not_editable/);
    const forbidden = [
      "title = 'Otro'",
      "amount_cents = 1, items = '[{\"description\":\"x\",\"quantity\":1,\"unit_amount_cents\":1}]'::jsonb",
      "recipient_email = 'otro@example.test'",
      "recipient_name = 'Otra persona'",
      "conditions = 'nuevas'",
      "billing_interval = 'month'",
      "terms_version = 'otra'",
      "content_sha256 = repeat('a', 64)",
      "grants_plan = 'empresa'",
      "validity_days = 90",
      "token_hash = repeat('a', 64)",
      "expires_at = now() + interval '1 year'",
      "reference = 'ECC-O-2026-9999'",
    ];
    for (const set of forbidden) {
      await expect(t.db.query(`update public.offers set ${set} where id = $1`, [o.id]), set).rejects.toThrow(/offer_immutable|offer_amount_mismatch|offer_resend_must_rotate/);
    }
    expect((await row(o.id)).title).toBe("Representación fiscal en España");
  });

  it("no cambia el importe sin cambiar las partidas (ni siquiera en un borrador)", async () => {
    const o = await create();
    await expect(t.db.query(`update public.offers set amount_cents = amount_cents + 1 where id = $1`, [o.id])).rejects.toThrow(/offer_amount_mismatch/);
  });

  it("reenviar rota el enlace (el anterior deja de valer), renueva la caducidad y no toca el contenido", async () => {
    const o = await sent({ validity_days: 5 });
    await age(o.id, 1);
    const before = await row(o.id);
    const second = generateLinkToken();
    const r = await send(o.id, second.hash, "otra-version");
    expect(r).toMatchObject({ resend: true, terms_version: "2026-12-06" }); // los términos NO se vuelven a congelar
    const after = await row(o.id);
    expect(after).toMatchObject({ status: "sent", send_count: 2, token_hash: second.hash, content_sha256: before.content_sha256, terms_version: "2026-12-06" });
    expect(new Date(after.expires_at as string).getTime() - new Date(after.last_sent_at as string).getTime()).toBe(5 * 86_400_000);
    expect(new Date(after.expires_at as string).getTime()).toBeGreaterThan(new Date(before.expires_at as string).getTime());
    expect(new Date(after.sent_at as string).toISOString()).toBe(new Date(before.sent_at as string).toISOString());
    expect(await lookup(o.hash)).toBeNull();
    expect(await lookup(second.hash)).toMatchObject({ id: o.id });
    expect((await audit("offer.resend", o.id)).length).toBe(1);
    await expect(send(o.id, second.hash)).rejects.toThrow(); // mismo hash otra vez: rechazado
  });

  it("reenviar una oferta ya vista la devuelve a «enviada»; una aceptada, pagada, caducada (aunque no barrida) o cancelada no se reenvía", async () => {
    const o = await sent();
    await view(o.hash);
    expect((await row(o.id)).status).toBe("viewed");
    await send(o.id, generateLinkToken().hash);
    expect((await row(o.id)).status).toBe("sent");
    const acc = await sent();
    await accept(acc.hash, CLIENT);
    await expect(send(acc.id, generateLinkToken().hash)).rejects.toThrow(/offer_not_sendable/);
    const stale = await sentExpired(); // enlace vencido, sin barrer: tampoco se reenvía
    expect((await row(stale.id)).status).toBe("sent");
    await expect(send(stale.id, generateLinkToken().hash)).rejects.toThrow(/offer_not_sendable/);
    await svc(`select public.offers_expire_due()`);
    await expect(send(stale.id, generateLinkToken().hash)).rejects.toThrow(/offer_not_sendable/);
    const can = await create();
    await cancel(can.id);
    await expect(send(can.id, generateLinkToken().hash)).rejects.toThrow(/offer_not_sendable/);
    const p = await paidOffer();
    await expect(send(p.id, generateLinkToken().hash)).rejects.toThrow(/offer_not_sendable/);
  });

  it("el hash del token es único: el mismo enlace no puede apuntar a dos ofertas", async () => {
    const a = await sent();
    const b = await create();
    await expect(send(b.id, a.hash)).rejects.toThrow(/unique|duplicate/i);
  });
});

describe("máquina de estados", () => {
  const states = ["draft", "sent", "viewed", "accepted", "paid", "declined", "refunded", "expired", "cancelled"];
  const allowed: Record<string, string[]> = {
    draft: ["sent", "cancelled"],
    sent: ["viewed", "accepted", "expired", "cancelled"],
    viewed: ["sent", "accepted", "expired", "cancelled"],
    accepted: ["paid", "cancelled"],
    paid: ["declined", "refunded"],
    declined: ["refunded"],
    refunded: [],
    expired: [],
    cancelled: [],
  };

  /** Lleva una oferta nueva a `state` por el camino legítimo. */
  async function reach(state: string): Promise<{ id: string }> {
    if (state === "draft") return create();
    if (state === "cancelled") {
      const o = await create();
      await cancel(o.id);
      return o;
    }
    if (state === "expired") {
      const o = await sentExpired();
      await svc(`select public.offers_expire_due()`);
      return o;
    }
    if (state === "accepted") return acceptedWithSession();
    if (state === "paid") return paidOffer();
    if (state === "declined" || state === "refunded") {
      const o = await paidOffer();
      if (state === "declined") await svc(`select public.admin_offer_decline($1, 'a@b.test', $2, 'x')`, [ADMIN, o.id]);
      else await refundOf(o.id, `re_${o.id.replace(/-/g, "")}`);
      return o;
    }
    const o = await sent();
    if (state === "viewed") await view(o.hash);
    return o;
  }

  // Matriz completa por SQL directo (el disparador guarda cualquier camino). Los campos exigidos por las restricciones se aportan.
  const extra: Record<string, string> = {
    sent: `token_hash = md5(random()::text) || md5(random()::text), send_count = send_count + 1, sent_at = coalesce(sent_at, now()), last_sent_at = now(), expires_at = now() + interval '1 day', terms_version = coalesce(terms_version, 'v1'), content_sha256 = coalesce(content_sha256, repeat('e', 64)), content_salt = coalesce(content_salt, repeat('e', 32))`,
    viewed: `first_viewed_at = now()`,
    accepted: `accepted_at = now(), accepted_by = '${CLIENT}'`,
    paid: `paid_at = now()`,
    declined: `declined_at = now()`,
    refunded: `refunded_at = now(), stripe_refund_id = 're_matrix'`,
    expired: `expires_at = expires_at`,
    cancelled: `cancelled_at = now()`,
  };
  for (const from of states) {
    for (const to of states) {
      if (from === to) continue;
      const ok = allowed[from]!.includes(to);
      it(`${from} → ${to}: ${ok ? "permitida" : "rechazada"}`, async () => {
        const o = await reach(from);
        expect((await row(o.id)).status).toBe(from);
        if (to === "expired" && ok) await age(o.id, 400); // solo caduca una oferta con el enlace vencido
        const sets = [`status = '${to}'`, extra[to]].filter(Boolean).join(", ");
        const q = t.db.query(`update public.offers set ${sets} where id = $1`, [o.id]);
        if (ok) await expect(q).resolves.toBeDefined();
        else await expect(q).rejects.toThrow(/offer_transition_invalid|offers_sent_fields/);
        expect((await row(o.id)).status).toBe(ok ? to : from);
      });
    }
  }

  it("no se puede insertar una oferta que no sea borrador ni cambiar su id o su creador", async () => {
    await expect(t.db.query(
      `insert into public.offers (reference, status, recipient_email, title, items, amount_cents, created_by)
       values ('ECC-O-2026-8888', 'paid', 'a@b.test', 't', '[{"description":"x","quantity":1,"unit_amount_cents":5}]', 5, $1)`, [ADMIN])).rejects.toThrow(/offer_transition_invalid/);
    const o = await create();
    await expect(t.db.query(`update public.offers set created_by = $2 where id = $1`, [o.id, SUPPORT])).rejects.toThrow(/offer_immutable/);
  });

  it("los estados finales no admiten más cambios de aceptación, pago ni cancelación", async () => {
    const o = await reach("cancelled");
    await expect(t.db.query(`update public.offers set cancel_reason = 'otro' where id = $1`, [o.id])).rejects.toThrow(/offer_immutable/);
    const a = await sent();
    await expect(t.db.query(`update public.offers set accepted_at = now(), accepted_by = $2 where id = $1`, [a.id, CLIENT])).rejects.toThrow(/offer_immutable/);
    await expect(t.db.query(`update public.offers set paid_at = now() where id = $1`, [a.id])).rejects.toThrow(/offer_immutable/);
    await expect(t.db.query(`update public.offers set cancel_reason = 'x' where id = $1`, [a.id])).rejects.toThrow(/offer_immutable/);
    const p = await paidOffer();
    await expect(t.db.query(`update public.offers set declined_at = now() where id = $1`, [p.id])).rejects.toThrow(/offer_immutable/);
    await expect(t.db.query(`update public.offers set refunded_at = now(), stripe_refund_id = 're_x' where id = $1`, [p.id])).rejects.toThrow(/offer_immutable/);
  });

  it("no hay pagada sin sesión de Checkout ni enviada sin enlace (restricciones de fila)", async () => {
    const a = await sent();
    await accept(a.hash, CLIENT); // aceptada, SIN sesión
    await expect(t.db.query(`update public.offers set status = 'paid', paid_at = now() where id = $1`, [a.id])).rejects.toThrow();
    expect((await row(a.id)).status).toBe("accepted");
  });
});

describe("guarda de campos congelados (L7)", () => {
  it("la empresa solo se fija al aceptar: no cambia tras aceptar ni tras pagar (sí se anula si se borra la empresa)", async () => {
    const o = await acceptedWithSession({ entity_id: entity });
    await t.db.query(`update public.offers set status = 'accepted' where id = $1`, [o.id]); // sin cambios: permitido
    await expect(t.db.query(`update public.offers set entity_id = $2 where id = $1`, [o.id, otherEntity])).rejects.toThrow(/offer_immutable/);
    const p = await paidOffer();
    await expect(t.db.query(`update public.offers set entity_id = $2 where id = $1`, [p.id, otherEntity])).rejects.toThrow(/offer_immutable/);
    const e = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Efímera', 'FR') returning id`, [OTHER])).id;
    const f = await sent();
    await accept(f.hash, CLIENT, otherEntity);
    expect((await row(f.id)).entity_id).toBe(otherEntity);
    await t.db.query(`delete from public.entities where id = $1`, [e]);
  });

  it("la primera visita no se reescribe (ni se fija tras aceptar o pagar)", async () => {
    const o = await sent();
    await view(o.hash);
    await expect(t.db.query(`update public.offers set first_viewed_at = '2001-01-01' where id = $1`, [o.id])).rejects.toThrow(/offer_immutable/);
    await accept(o.hash, CLIENT);
    await expect(t.db.query(`update public.offers set first_viewed_at = '2001-01-01' where id = $1`, [o.id])).rejects.toThrow(/offer_immutable/);
    const p = await paidOffer();
    await expect(t.db.query(`update public.offers set first_viewed_at = null where id = $1`, [p.id])).rejects.toThrow(/offer_immutable/);
  });

  it("toda entrada en «sent» rota el enlace: viewed → sent sin hash nuevo se rechaza", async () => {
    const o = await sent();
    await view(o.hash);
    await expect(t.db.query(`update public.offers set status = 'sent' where id = $1`, [o.id])).rejects.toThrow(/offer_resend_must_rotate/);
    expect(await row(o.id)).toMatchObject({ status: "viewed", token_hash: o.hash, send_count: 1 });
    const d = await create();
    await expect(t.db.query(`update public.offers set status = 'sent', terms_version = 'v1', content_sha256 = repeat('a', 64), sent_at = now(), last_sent_at = now(), expires_at = now() + interval '1 day' where id = $1`, [d.id])).rejects.toThrow(/offer_immutable|offer_resend_must_rotate|offers_sent_fields/);
  });

  it("la sesión de Checkout no cambia junto a un cambio de estado (pago o cancelación) ni fuera del estado «accepted»", async () => {
    const o = await acceptedWithSession();
    await expect(t.db.query(`update public.offers set status = 'paid', paid_at = now(), stripe_checkout_session_id = 'cs_test_otra' where id = $1`, [o.id])).rejects.toThrow(/offer_immutable/);
    await expect(t.db.query(`update public.offers set status = 'cancelled', cancelled_at = now(), stripe_checkout_session_id = 'cs_test_otra' where id = $1`, [o.id])).rejects.toThrow(/offer_immutable/);
    const s = await sent();
    await expect(t.db.query(`update public.offers set stripe_checkout_session_id = 'cs_test_zz' where id = $1`, [s.id])).rejects.toThrow(/offer_immutable/);
    const p = await paidOffer();
    await expect(t.db.query(`update public.offers set stripe_checkout_session_id = 'cs_test_zz' where id = $1`, [p.id])).rejects.toThrow(/offer_immutable/);
  });
});

describe("cancelar y rechazar", () => {
  it("cancela borradores, enviadas, vistas y aceptadas; es idempotente; audita sin el texto del motivo", async () => {
    for (const make of [() => create(), () => sent(), async () => { const o = await sent(); await view(o.hash); return o; }, async () => { const o = await sent(); await accept(o.hash, CLIENT); return o; }]) {
      const o = await make();
      const first = await cancel(o.id, "Motivo interno confidencial");
      expect(first).toEqual({ changed: true, open_session_ids: [], has_settling_payment: false });
      expect(await row(o.id)).toMatchObject({ status: "cancelled", cancelled_by: ADMIN, cancel_reason: "Motivo interno confidencial" });
      expect((await cancel(o.id, "otra vez")).changed).toBe(false);
      const a = await audit("offer.cancel", o.id);
      expect(a).toHaveLength(1);
      expect(JSON.stringify(a[0]!.meta)).not.toContain("confidencial");
    }
  });

  it("al cancelar una aceptada con sesión abierta devuelve esa sesión para que se caduque en Stripe", async () => {
    const o = await acceptedWithSession();
    expect(await cancel(o.id)).toEqual({ changed: true, open_session_ids: [o.session], has_settling_payment: false });
    expect((await audit("offer.cancel", o.id))[0]!.meta).toMatchObject({ open_sessions: 1 });
    expect(await cancel(o.id)).toEqual({ changed: false, open_session_ids: [o.session], has_settling_payment: false });
    await recordSession(o.id, o.session, "expired");
    expect((await cancel(o.id)).open_session_ids).toEqual([]);
  });

  it("una oferta pagada no se cancela; un enlace cancelado se ve como cancelado y ya no se acepta", async () => {
    const paid = await paidOffer();
    await expect(cancel(paid.id)).rejects.toThrow(/offer_not_cancellable/);
    const o = await sent();
    await cancel(o.id);
    expect(await lookup(o.hash)).toEqual({ reference: o.reference, status: "cancelled" });
    await expect(accept(o.hash, CLIENT)).rejects.toThrow(/offer_not_available/);
  });

  it("ECC rechaza el encargo tras el pago (D-045): paid → declined (idempotente, auditado) y luego refunded", async () => {
    const o = await paidOffer();
    const dec = async () => (await svc<{ r: boolean }>(`select public.admin_offer_decline($1, 'admin@ecc.test', $2, 'Conflicto de intereses') as r`, [ADMIN, o.id]))[0]!.r;
    expect(await dec()).toBe(true);
    expect(await row(o.id)).toMatchObject({ status: "declined", declined_by: ADMIN, decline_reason: "Conflicto de intereses" });
    expect(await dec()).toBe(false);
    const a = await audit("offer.decline", o.id);
    expect(a).toHaveLength(1);
    expect(JSON.stringify(a[0]!.meta)).not.toContain("Conflicto");
    const refund = (id: string, pi?: string) => refundOf(o.id, id, true, pi);
    await expect(refund("no-es-devolucion")).rejects.toThrow(/offer_invalid_data/);
    expect(await refund("re_ABC123")).toBe("refunded");
    expect(await refund("re_ABC123")).toBe("already_refunded");
    expect(await refund("re_OTRA", "pi_otrocobro1")).toBe("recorded_other");
    expect(await row(o.id)).toMatchObject({ status: "refunded", stripe_refund_id: "re_ABC123" });
    expect(await dec()).toBe(false);
    const sentOnly = await sent();
    await expect(svc(`select public.admin_offer_decline($1, 'a@b.test', $2, 'x')`, [ADMIN, sentOnly.id])).rejects.toThrow(/offer_not_declinable/);
    expect(await refundOf(sentOnly.id, "re_X1", true, "pi_cualquiera1")).toBe("recorded_other"); // sin cobro propio: solo se registra
  });

  it("paid → refunded directo (devolución por otro motivo) también vale", async () => {
    const o = await paidOffer();
    expect(await refundOf(o.id, "re_DIRECT1")).toBe("refunded");
  });
});

describe("búsqueda por token (destinatario)", () => {
  it("abierta: solo los campos mínimos, correo ENMASCARADO y sin empresa vinculada, ni token_hash, creador, huella ni ids de Stripe", async () => {
    const o = await sent({ conditions: "Pago a 30 días", grants_plan: "empresa", plan_limits: { seats: 7 }, entity_id: entity, recipient_name: "Ana Pérez" });
    const r = (await lookup(o.hash))!;
    expect(Object.keys(r).sort()).toEqual(
      ["amount_cents", "billing_interval", "conditions", "currency", "expires_at", "grants_plan", "id", "items", "plan_limits", "recipient_email_masked", "recipient_name", "reference", "sent_at", "status", "terms_version", "title"],
    );
    expect(r).toMatchObject({ id: o.id, status: "sent", amount_cents: TOTAL, grants_plan: "empresa", conditions: "Pago a 30 días", recipient_email_masked: `${CLIENT[0]}***@example.test` });
    const json = JSON.stringify(r);
    expect(json).not.toContain(o.hash);
    expect(json).not.toContain(emailOf(CLIENT));
    expect(json).not.toContain(entity);
  });

  it("en estados finales o con dinero SOLO referencia y estado (sin correo, nombre, condiciones ni importes)", async () => {
    const mk = async (extra: object = {}) => sent({ recipient_name: "Ana Pérez", conditions: "Condiciones privadas", entity_id: otherEntity, ...extra });
    const cancelled = await mk();
    await cancel(cancelled.id);
    const expired = await mk({ validity_days: 1 });
    await age(expired.id, 2); // vencida sin barrer: ya se ve como caducada
    const paid = await acceptedWithSession({ recipient_name: "Ana Pérez", conditions: "Condiciones privadas" });
    await pay(paid.id, paid.session);
    const declined = await acceptedWithSession({ recipient_name: "Ana Pérez" });
    await pay(declined.id, declined.session);
    await svc(`select public.admin_offer_decline($1, 'a@b.test', $2, 'x')`, [ADMIN, declined.id]);
    const refunded = await acceptedWithSession({ recipient_name: "Ana Pérez" });
    await pay(refunded.id, refunded.session);
    await refundOf(refunded.id, "re_FINAL1");
    for (const [o, status] of [[cancelled, "cancelled"], [expired, "expired"], [paid, "paid"], [declined, "declined"], [refunded, "refunded"]] as const) {
      expect(await lookup(o.hash), status).toEqual({ reference: o.reference, status });
    }
  });

  it("no revela nada con un hash desconocido, mal formado o de un borrador (siempre null, sin error)", async () => {
    const draft = await create();
    expect(await lookup(generateLinkToken().hash)).toBeNull();
    expect(await lookup("zzz")).toBeNull();
    expect(await lookup("A".repeat(64))).toBeNull();
    expect(await lookup(null as never)).toBeNull();
    expect((await row(draft.id)).token_hash).toBeNull();
    const o = await sent();
    expect(await lookup(o.token)).toBeNull(); // el token en claro no sirve como hash
  });

  it("el GET (lookup) no marca la oferta como vista", async () => {
    const o = await sent();
    await lookup(o.hash);
    await lookup(o.hash);
    expect(await row(o.id)).toMatchObject({ status: "sent", first_viewed_at: null });
  });

  it("muestra «expired» cuando el enlace venció aunque el barrido aún no haya pasado", async () => {
    const o = await sent({ validity_days: 3 });
    expect(await lookup(o.hash)).toMatchObject({ status: "sent" });
    await age(o.id, 4);
    expect(await lookup(o.hash)).toEqual({ reference: o.reference, status: "expired" });
    expect((await row(o.id)).status).toBe("sent");
  });

  it("el correo completo solo sale por offer_recipient_email (enviada o vista con el enlace vigente), no de aceptadas, estados finales ni anonimizadas", async () => {
    const email = async (hash: string) => (await svc<{ r: string | null }>(`select public.offer_recipient_email($1) as r`, [hash]))[0]!.r;
    const o = await sent();
    expect(await email(o.hash)).toBe(emailOf(CLIENT));
    await accept(o.hash, CLIENT);
    expect(await email(o.hash)).toBeNull();
    expect(await email("mal")).toBeNull();
    expect(await email(generateLinkToken().hash)).toBeNull();
    const stale = await sentExpired();
    expect(await email(stale.hash)).toBeNull();
    const c = await sent();
    await cancel(c.id);
    expect(await email(c.hash)).toBeNull();
  });
});

describe("«vista» (POST)", () => {
  it("marca sent → viewed una sola vez y conserva la primera hora", async () => {
    const o = await sent();
    expect(await view(o.hash)).toMatchObject({ status: "viewed" });
    const first = (await row(o.id)).first_viewed_at as string;
    expect(first).not.toBeNull();
    expect(await view(o.hash)).toMatchObject({ status: "viewed" });
    expect(new Date((await row(o.id)).first_viewed_at as string).toISOString()).toBe(new Date(first).toISOString());
  });

  it("no marca una oferta vencida, cancelada o desconocida", async () => {
    const o = await sentExpired();
    expect(await view(o.hash)).toEqual({ reference: o.reference, status: "expired" });
    expect((await row(o.id)).status).toBe("sent");
    expect(await view(generateLinkToken().hash)).toBeNull();
    expect(await view("mal")).toBeNull();
  });
});

describe("aceptación (un solo uso, ligada al correo verificado o a la empresa)", () => {
  it("acepta con el correo verificado del destinatario, de una sola vez (idempotente para la misma cuenta)", async () => {
    const o = await sent();
    const r = await accept(o.hash, CLIENT);
    expect(r).toMatchObject({ status: "accepted" });
    expect(await row(o.id)).toMatchObject({ status: "accepted", accepted_by: CLIENT });
    expect((await row(o.id)).first_viewed_at).not.toBeNull();
    expect(await accept(o.hash, CLIENT)).toMatchObject({ status: "accepted" }); // repetir: sin cambios
    await expect(accept(o.hash, OTHER)).rejects.toThrow(/offer_not_available/); // otra cuenta: ya está consumida
  });

  it("rechaza otro correo, una cuenta sin correo verificado, una sin perfil y un destinatario distinto", async () => {
    const o = await sent();
    await expect(accept(o.hash, OTHER)).rejects.toThrow(/offer_email_mismatch/);
    const own = await sent({ recipient_email: emailOf(UNVERIFIED) });
    await expect(accept(own.hash, UNVERIFIED)).rejects.toThrow(/offer_email_mismatch/);
    await expect(accept(o.hash, NO_ACCOUNT)).rejects.toThrow(/offer_email_mismatch/);
    await expect(accept(o.hash, null as never)).rejects.toThrow(/offer_invalid_data/);
    expect((await row(o.id)).status).toBe("sent");
  });

  it("compara el correo en minúsculas ASCII: las mayúsculas no impiden aceptar", async () => {
    const o = await sent({ recipient_email: emailOf(CLIENT).toUpperCase() });
    expect(await accept(o.hash, CLIENT)).toMatchObject({ status: "accepted" });
    const k = await sent({ recipient_email: "kai@acme.test" });
    expect(await accept(k.hash, UPPER)).toMatchObject({ status: "accepted" }); // cuenta Kai@ACME.test
  });

  it("NO pliega Unicode: la cuenta con el signo Kelvin (U+212A) no acepta la oferta de «kai@acme.test», ni al revés", async () => {
    const o = await sent({ recipient_email: "kai@acme.test" });
    await expect(accept(o.hash, KELVIN)).rejects.toThrow(/offer_email_mismatch/);
    const folded = (await t.one<{ n: string }>(`select app_private.norm_email($1) as n`, [KELVIN_EMAIL])).n;
    expect(folded).toBe(KELVIN_EMAIL);
    expect(folded).not.toBe("kai@acme.test");
    // Una oferta emitida a la dirección con Kelvin la acepta esa cuenta y no la de «kai».
    const k = await sent({ recipient_email: KELVIN_EMAIL });
    await expect(accept(k.hash, UPPER)).rejects.toThrow(/offer_email_mismatch/);
    expect(await accept(k.hash, KELVIN)).toMatchObject({ status: "accepted" });
  });

  it("ligada a la empresa: un administrador de la empresa vinculada acepta con otro correo; un ajeno, no", async () => {
    const o = await sent({ entity_id: entity, recipient_email: "tercero@example.test" });
    await expect(accept(o.hash, CLIENT)).rejects.toThrow(/offer_email_mismatch/);
    expect(await accept(o.hash, COWORKER)).toMatchObject({ status: "accepted" });
    expect(await row(o.id)).toMatchObject({ accepted_by: COWORKER, entity_id: entity });
  });

  it("p_entity: solo una empresa de la que quien acepta es propietario o administrador, y no otra distinta de la vinculada", async () => {
    const free = await sent();
    await expect(accept(free.hash, CLIENT, entity)).rejects.toThrow(/offer_entity_forbidden/); // CLIENT no es miembro de entity
    expect(await accept(free.hash, CLIENT, otherEntity)).toMatchObject({ status: "accepted" });
    expect((await row(free.id)).entity_id).toBe(otherEntity);
    const linked = await sent({ entity_id: entity, recipient_email: emailOf(COWORKER) });
    await expect(accept(linked.hash, COWORKER, otherEntity)).rejects.toThrow(/offer_entity_forbidden/);
    expect(await accept(linked.hash, COWORKER, entity)).toMatchObject({ status: "accepted" });
  });

  it("no acepta con el enlace vencido, cancelado o rotado", async () => {
    const o = await sentExpired();
    await expect(accept(o.hash, CLIENT)).rejects.toThrow(/offer_not_available/);
    await expect(accept(generateLinkToken().hash, CLIENT)).rejects.toThrow(/offer_not_found/);
    const r = await sent();
    const old = r.hash;
    await send(r.id, generateLinkToken().hash);
    await expect(accept(old, CLIENT)).rejects.toThrow(/offer_not_found/);
  });

  it("dos aceptaciones simultáneas de cuentas distintas: exactamente una gana (bloqueo de fila)", async () => {
    const o = await sent({ entity_id: entity, recipient_email: emailOf(CLIENT) });
    const results = await Promise.allSettled([accept(o.hash, CLIENT), accept(o.hash, COWORKER)]);
    expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((x) => x.status === "rejected")).toHaveLength(1);
  });
});

describe("caducidad", () => {
  it("el barrido caduca solo enviadas y vistas con el enlace vencido; no toca aceptadas, pagadas ni borradores", async () => {
    const stale = await sentExpired();
    const staleViewed = await sent({ validity_days: 1 });
    await view(staleViewed.hash);
    await age(staleViewed.id, 2);
    const acceptedOld = await sent({ validity_days: 1 });
    await accept(acceptedOld.hash, CLIENT);
    await age(acceptedOld.id, 2);
    const fresh = await sent({ validity_days: 90 });
    const draft = await create();
    const [{ n }] = await svc<{ n: number }>(`select public.offers_expire_due() as n`);
    expect(n).toBeGreaterThanOrEqual(2);
    expect((await row(stale.id)).status).toBe("expired");
    expect((await row(staleViewed.id)).status).toBe("expired");
    expect((await row(acceptedOld.id)).status).toBe("accepted");
    expect((await row(fresh.id)).status).toBe("sent");
    expect((await row(draft.id)).status).toBe("draft");
    const sweep = (await audit("offer.expire_sweep")).at(-1)!;
    expect(sweep.admin_id).toBe(ZERO);
    expect(sweep.meta.expired).toBeGreaterThanOrEqual(2);
    expect(await lookup(stale.hash)).toEqual({ reference: stale.reference, status: "expired" });
    await expect(accept(stale.hash, CLIENT)).rejects.toThrow(/offer_not_available/);
    // Idempotente: una segunda pasada no cambia nada ni audita.
    const before = (await audit("offer.expire_sweep")).length;
    const [{ n: n2 }] = await svc<{ n: number }>(`select public.offers_expire_due() as n`);
    expect(n2).toBe(0);
    expect((await audit("offer.expire_sweep")).length).toBe(before);
  });
});

describe("sesiones de Checkout (historial) y pago validado", () => {
  it("offer_checkout_data solo devuelve ofertas ACEPTADAS por ese usuario", async () => {
    const o = await sent();
    const get = async (id: string, user: string) => (await svc<{ r: Record<string, unknown> | null }>(`select public.offer_checkout_data($1, $2) as r`, [id, user]))[0]!.r;
    expect(await get(o.id, CLIENT)).toBeNull(); // aún no aceptada
    await accept(o.hash, CLIENT);
    expect(await get(o.id, CLIENT)).toMatchObject({ id: o.id, status: "accepted", amount_cents: TOTAL, terms_version: "2026-12-06", billing_interval: "one_off", currency: "eur", has_completed_session: false });
    expect(await get(o.id, OTHER)).toBeNull();
    expect(await get(ZERO, CLIENT)).toBeNull();
  });

  it("offer_set_checkout_session: solo quien aceptó, solo aceptada, comparar y cambiar, y queda en el historial", async () => {
    const o = await sent();
    const a1 = newSession();
    const a2 = newSession();
    await expect(setSession(o.id, CLIENT, a1, null)).rejects.toThrow(/offer_not_found/); // sin aceptar: nadie la ha aceptado
    await accept(o.hash, CLIENT);
    await expect(setSession(o.id, OTHER, a1, null)).rejects.toThrow(/offer_not_found/); // otro usuario
    await expect(setSession(o.id, CLIENT, "no-es-sesion", null)).rejects.toThrow(/offer_invalid_data/);
    await expect(setSession(o.id, CLIENT, "cs_test_" + "a".repeat(201), null)).rejects.toThrow(/offer_invalid_data/);
    await expect(setSession(o.id, CLIENT, "cs_test_a_b", null)).rejects.toThrow(/offer_invalid_data/); // solo letras y cifras
    await expect(svc(`select public.offer_set_checkout_session($1, null, $2, null)`, [o.id, a1])).rejects.toThrow(/offer_invalid_data/);
    expect(await setSession(o.id, CLIENT, a1, null)).toBe(true);
    expect(await setSession(o.id, CLIENT, a2, null)).toBe(false); // otra petición se adelantó
    expect(await setSession(o.id, CLIENT, a2, a1)).toBe(true);
    expect((await row(o.id)).stripe_checkout_session_id).toBe(a2);
    expect((await sessions(o.id)).map((s) => [s.session_id, s.state])).toEqual([[a1, "open"], [a2, "open"]]);
  });

  it("una sesión completada impide abrir otra: offer_session_completed (la regla de reusableSession de U7)", async () => {
    const o = await acceptedWithSession();
    expect(await recordSession(o.id, o.session, "completed")).toBe("completed");
    await expect(setSession(o.id, CLIENT, newSession(), o.session)).rejects.toThrow(/offer_session_completed/);
    expect((await svc<{ r: { has_completed_session: boolean } }>(`select public.offer_checkout_data($1, $2) as r`, [o.id, CLIENT]))[0]!.r.has_completed_session).toBe(true);
    // Una completada no vuelve atrás; una caducada sí puede completarse (carrera).
    expect(await recordSession(o.id, o.session, "expired")).toBe("completed");
    const e = await acceptedWithSession();
    expect(await recordSession(e.id, e.session, "expired")).toBe("expired");
    expect(await recordSession(e.id, e.session, "expired")).toBe("expired");
    expect(await recordSession(e.id, e.session, "completed")).toBe("completed");
    await expect(recordSession(o.id, newSession(), "completed")).rejects.toThrow(/offer_session_unknown/);
    await expect(recordSession(o.id, o.session, "open")).rejects.toThrow(/offer_invalid_data/);
    await expect(recordSession(e.id, o.session, "completed")).rejects.toThrow(/offer_session_unknown/); // sesión de otra oferta
  });

  it("el pago de una sesión ANTIGUA (sustituida) se reconoce; el de la nueva después se marca como duplicado a devolver", async () => {
    const o = await sent();
    await accept(o.hash, CLIENT);
    const first = newSession();
    const second = newSession();
    await setSession(o.id, CLIENT, first, null);
    await setSession(o.id, CLIENT, second, first);
    expect(await pay(o.id, first)).toBe("paid"); // la antigua cobra: se reconoce
    expect(await row(o.id)).toMatchObject({ status: "paid", stripe_checkout_session_id: first });
    expect(await pay(o.id, first)).toBe("already_paid"); // reintento del evento
    expect(await pay(o.id, second)).toBe("duplicate"); // segundo cobro: devolver
    expect((await sessions(o.id)).map((s) => s.state)).toEqual(["completed", "completed"]);
    expect((await row(o.id)).stripe_checkout_session_id).toBe(first);
  });

  it("offer_mark_paid exige sesión (NULL o mal formada rechazadas), sesión conocida de ESTA oferta y datos de Stripe coherentes", async () => {
    const a = await acceptedWithSession();
    await expect(pay(a.id, null)).rejects.toThrow(/offer_invalid_data/);
    await expect(pay(a.id, "cs_malformada")).rejects.toThrow(/offer_invalid_data/);
    await expect(pay(a.id, newSession())).rejects.toThrow(/offer_session_unknown/);
    const other = await acceptedWithSession();
    await expect(pay(a.id, other.session)).rejects.toThrow(/offer_session_unknown/); // la sesión es de otra oferta
    await expect(pay(a.id, a.session, { amount: TOTAL - 1 })).rejects.toThrow(/offer_payment_mismatch/);
    await expect(pay(a.id, a.session, { amount: TOTAL + 1 })).rejects.toThrow(/offer_payment_mismatch/);
    await expect(pay(a.id, a.session, { amount: null })).rejects.toThrow(/offer_payment_mismatch/);
    await expect(pay(a.id, a.session, { currency: "usd" })).rejects.toThrow(/offer_payment_mismatch/);
    await expect(pay(a.id, a.session, { payer: OTHER })).rejects.toThrow(/offer_payment_mismatch/);
    await expect(pay(a.id, a.session, { payer: null })).rejects.toThrow(/offer_payment_mismatch/);
    expect((await row(a.id)).status).toBe("accepted"); // nada se marcó
    expect(await pay(a.id, a.session, { currency: "EUR" })).toBe("paid");
    expect(await row(a.id)).toMatchObject({ status: "paid" });
    expect(new Date((await row(a.id)).paid_at as string).getTime()).toBeLessThan(Date.now() + 1000);
    // No se puede reescribir el pago por SQL.
    await expect(t.db.query(`update public.offers set paid_at = now() where id = $1`, [a.id])).rejects.toThrow(/offer_immutable/);
  });

  it("un cobro de una oferta cancelada no se marca pagado: 'not_payable' (el webhook devuelve) y la sesión queda completada", async () => {
    const c = await acceptedWithSession();
    await cancel(c.id);
    expect(await pay(c.id, c.session)).toBe("not_payable");
    expect((await row(c.id)).status).toBe("cancelled");
    expect((await sessions(c.id))[0]!.state).toBe("completed");
    const d = await acceptedWithSession();
    expect(await pay(d.id, d.session)).toBe("paid");
  });

  it("los vínculos offer_id de service_payments y user_plan_overrides existen y son nulos por defecto", async () => {
    const cols = await t.db.query<{ table_name: string; is_nullable: string }>(
      `select table_name, is_nullable from information_schema.columns where column_name = 'offer_id' and table_schema = 'public' order by table_name`);
    expect(cols.rows).toEqual([{ table_name: "service_payments", is_nullable: "YES" }, { table_name: "user_plan_overrides", is_nullable: "YES" }]);
  });
});

describe("anonimización y purga (privacidad)", () => {
  const erased = (id: string) => `erased+${id}@invalid.invalid`;
  const anonymise = async (id: string) => (await svc<{ r: boolean }>(`select public.admin_offer_anonymise($1, 'admin@ecc.test', $2) as r`, [ADMIN, id]))[0]!.r;

  it("una cancelada o caducada se anonimiza al momento: correo-marcador, nombre, condiciones y motivos nulos; el resto se conserva", async () => {
    const c = await sent({ recipient_name: "Ana Pérez", conditions: "Condiciones privadas" });
    await cancel(c.id, "Motivo con datos personales");
    expect(await anonymise(c.id)).toBe(true);
    expect(await row(c.id)).toMatchObject({
      recipient_email: erased(c.id), recipient_name: null, conditions: null, cancel_reason: null, accepted_by: null, status: "cancelled",
      title: "[erased]", amount_cents: TOTAL, content_salt: null,
    });
    expect((await row(c.id)).anonymised_at).not.toBeNull();
    expect(await anonymise(c.id)).toBe(false); // idempotente
    expect(await lookup(c.hash)).toEqual({ reference: c.reference, status: "cancelled" });
    const a = await audit("offer.anonymise", c.id);
    expect(a).toHaveLength(1);
    expect(JSON.stringify(a[0]!.meta)).not.toContain("Ana");
    const e = await sentExpired({ recipient_name: "Ana" });
    await svc(`select public.offers_expire_due()`);
    expect(await anonymise(e.id)).toBe(true);
  });

  it("no se anonimiza una oferta viva, aceptada o con dinero reciente: offer_not_erasable (y el disparador lo impide por SQL)", async () => {
    const shape = (id: string) => `recipient_email = '${erased(id)}', recipient_name = null, conditions = null, accepted_by = null, anonymised_at = now()`;
    for (const make of [() => create(), () => sent(), () => acceptedWithSession(), () => paidOffer()]) {
      const o = await make();
      await expect(anonymise(o.id)).rejects.toThrow(/offer_not_erasable/);
      await expect(t.db.query(`update public.offers set ${shape(o.id)} where id = $1`, [o.id])).rejects.toThrow(/offer_immutable/);
    }
    const d = await paidOffer();
    await svc(`select public.admin_offer_decline($1, 'a@b.test', $2, 'x')`, [ADMIN, d.id]);
    await expect(anonymise(d.id)).rejects.toThrow(/offer_not_erasable/);
  });

  it("con dinero (pagada, declinada, devuelta) solo pasado el plazo de conservación (2190 días, provisional)", async () => {
    const p = await paidOffer();
    await age(p.id, 2189);
    await expect(anonymise(p.id)).rejects.toThrow(/offer_not_erasable/);
    await age(p.id, 2);
    expect(await anonymise(p.id)).toBe(true);
    expect(await row(p.id)).toMatchObject({ status: "paid", recipient_email: erased(p.id), accepted_by: null });
    expect(await lookup(p.hash)).toEqual({ reference: p.reference, status: "paid" });
    const r = await paidOffer();
    await refundOf(r.id, "re_PLAZO1");
    await age(r.id, 2191);
    expect(await anonymise(r.id)).toBe(true);
  });

  it("el disparador solo admite la forma exacta del borrado: otro correo, nombre o condiciones no vale, ni anonimizar dos veces", async () => {
    const c = await sent({ recipient_name: "Ana", conditions: "c" });
    await cancel(c.id);
    await expect(t.db.query(`update public.offers set recipient_email = 'otro@example.test', recipient_name = null, conditions = null, anonymised_at = now() where id = $1`, [c.id])).rejects.toThrow(/offer_immutable/);
    await expect(t.db.query(`update public.offers set recipient_email = '${erased(c.id)}', anonymised_at = now() where id = $1`, [c.id])).rejects.toThrow(/offer_immutable/); // nombre y condiciones siguen
    await expect(t.db.query(`update public.offers set status = 'cancelled', recipient_email = '${erased(c.id)}', recipient_name = null, conditions = null, cancel_reason = null, accepted_by = null, anonymised_at = now(), title = 'x' where id = $1`, [c.id])).rejects.toThrow(/offer_immutable/); // título: contenido
    await anonymise(c.id);
    await expect(t.db.query(`update public.offers set anonymised_at = null where id = $1`, [c.id])).rejects.toThrow(/offer_immutable/);
    await expect(t.db.query(`update public.offers set recipient_name = 'Ana' where id = $1`, [c.id])).rejects.toThrow(/offer_immutable/);
  });

  it("la purga anonimiza caducadas y canceladas pasados 90 días, y con dinero pasados 2190, y deja la auditoría del sistema", async () => {
    const t2 = await createTestDb();
    await t2.db.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, 'admin@ecc.test', now()), ($2, 'ana@acme.test', now())`, [ADMIN, CLIENT]);
    await t2.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'Admin')`, [ADMIN]);
    const svc2 = <T = Record<string, unknown>>(sql: string, p: unknown[] = []) => t2.asService<T>(sql, p);
    const mk = async (extra: object = {}) => {
      const o = (await svc2<{ r: { id: string } }>(`select public.admin_offer_create($1, 'a@ecc.test', $2::jsonb) as r`, [ADMIN, JSON.stringify({ recipient_email: "ana@acme.test", title: "t", items: ITEMS, ...extra })]))[0]!.r;
      const tok = generateLinkToken();
      await svc2(`select public.admin_offer_send($1, 'a@ecc.test', $2, $3, 'v1')`, [ADMIN, o.id, tok.hash]);
      return o.id;
    };
    const shift = async (id: string, days: number) => {
      await t2.db.exec(`set session_replication_role = replica`);
      await t2.db.query(`update public.offers set ${["created_at", "sent_at", "last_sent_at", "expires_at", "cancelled_at"].map((c) => `${c} = ${c} - make_interval(days => $2)`).join(", ")} where id = $1`, [id, days]);
      await t2.db.exec(`reset session_replication_role`);
    };
    const young = await mk({ validity_days: 1 });
    await shift(young, 30); // venció hace 29 días
    const old = await mk({ validity_days: 1 });
    await shift(old, 100); // venció hace 99 días
    const oldCancelled = await mk();
    await svc2(`select public.admin_offer_cancel($1, 'a@ecc.test', $2, 'x')`, [ADMIN, oldCancelled]);
    await shift(oldCancelled, 100);
    const live = await mk({ validity_days: 90 });
    const [{ n }] = await svc2<{ n: number }>(`select public.offers_purge_due() as n`);
    expect(n).toBe(2);
    const get = async (id: string) => (await t2.db.query<{ status: string; recipient_email: string; anonymised_at: string | null }>(`select status, recipient_email, anonymised_at from public.offers where id = $1`, [id])).rows[0]!;
    expect(await get(old)).toMatchObject({ status: "expired", recipient_email: erased(old) });
    expect(await get(oldCancelled)).toMatchObject({ status: "cancelled", recipient_email: erased(oldCancelled) });
    expect((await get(young)).anonymised_at).toBeNull(); // el barrido la caducó, pero aún no toca purgarla
    expect((await get(young)).status).toBe("expired");
    expect((await get(live)).anonymised_at).toBeNull();
    const logged = (await t2.db.query<{ admin_id: string; meta: { anonymised: number } }>(`select admin_id, meta from public.admin_audit_log where action = 'offer.purge'`)).rows;
    expect(logged).toEqual([{ admin_id: ZERO, meta: { anonymised: 2 } }]);
    const [{ n: n2 }] = await svc2<{ n: number }>(`select public.offers_purge_due() as n`);
    expect(n2).toBe(0);
    await expect(t2.as(CLIENT, "aal2", `select public.offers_purge_due()`)).rejects.toThrow(/permission denied/);
  }, 120_000);
});

describe("RLS y privilegios", () => {
  it("anon, otro usuario, el personal y hasta el titular de la aceptación NO tocan la tabla (permission denied)", async () => {
    const o = await sent();
    await accept(o.hash, CLIENT);
    for (const who of [null, CLIENT, OTHER, SUPPORT, ADMIN]) {
      for (const aal of ["aal1", "aal2"] as const) {
        for (const sql of [`select * from public.offers`, `select token_hash from public.offers`, `select id from public.offers where id = '${o.id}'`]) {
          await expect(t.as(who, aal, sql), `${who} ${aal} ${sql}`).rejects.toThrow(/permission denied/);
        }
        await expect(t.as(who, aal, `update public.offers set title = 'x' where id = '${o.id}'`)).rejects.toThrow(/permission denied/);
        await expect(t.as(who, aal, `delete from public.offers where id = '${o.id}'`)).rejects.toThrow(/permission denied/);
        await expect(t.as(who, aal, `insert into public.offers (reference, recipient_email, title, items, amount_cents, created_by) values ('ECC-O-2026-7777', 'a@b.test', 't', '[{"description":"x","quantity":1,"unit_amount_cents":5}]', 5, '${ADMIN}')`)).rejects.toThrow(/permission denied/);
      }
    }
  });

  it("ni service_role toca la tabla directamente: todo pasa por funciones (la máquina de estados y la auditoría no se saltan)", async () => {
    await expect(svc(`select * from public.offers`)).rejects.toThrow(/permission denied/);
    await expect(svc(`update public.offers set status = 'paid'`)).rejects.toThrow(/permission denied/);
  });

  it("las tablas internas (contadores y sesiones) tampoco son accesibles", async () => {
    for (const who of [null, CLIENT]) {
      await expect(t.as(who, "aal1", `select * from app_private.offer_counters`)).rejects.toThrow(/permission denied/);
      await expect(t.as(who, "aal1", `select * from app_private.offer_sessions`)).rejects.toThrow(/permission denied/);
    }
    await expect(svc(`select * from app_private.offer_sessions`)).rejects.toThrow(/permission denied/);
  });

  const calls: Record<string, string> = {
    admin_offer_create: `select public.admin_offer_create('${ADMIN}', 'a@b.test', '{}'::jsonb)`,
    admin_offer_update: `select public.admin_offer_update('${ADMIN}', 'a@b.test', '${ZERO}', '{}'::jsonb)`,
    admin_offer_send: `select public.admin_offer_send('${ADMIN}', 'a@b.test', '${ZERO}', repeat('a', 64), 'v1')`,
    admin_offer_cancel: `select public.admin_offer_cancel('${ADMIN}', 'a@b.test', '${ZERO}', 'x')`,
    admin_offer_decline: `select public.admin_offer_decline('${ADMIN}', 'a@b.test', '${ZERO}', 'x')`,
    admin_offer_list: `select * from public.admin_offer_list('${ADMIN}', 'a@b.test')`,
    admin_offer_detail: `select public.admin_offer_detail('${ADMIN}', 'a@b.test', '${ZERO}')`,
    admin_offer_anonymise: `select public.admin_offer_anonymise('${ADMIN}', 'a@b.test', '${ZERO}')`,
    offers_expire_due: `select public.offers_expire_due()`,
    offers_purge_due: `select public.offers_purge_due()`,
    offer_lookup: `select public.offer_lookup(repeat('a', 64))`,
    offer_recipient_email: `select public.offer_recipient_email(repeat('a', 64))`,
    offer_mark_viewed: `select public.offer_mark_viewed(repeat('a', 64))`,
    offer_accept: `select public.offer_accept(repeat('a', 64), '${CLIENT}')`,
    offer_checkout_data: `select public.offer_checkout_data('${ZERO}', '${CLIENT}')`,
    offer_set_checkout_session: `select public.offer_set_checkout_session('${ZERO}', '${CLIENT}', 'cs_test_1', null)`,
    offer_record_session: `select public.offer_record_session('${ZERO}', 'cs_test_1', 'expired')`,
    offer_mark_paid: `select public.offer_mark_paid('${ZERO}', 'cs_test_1', null, null, 1, 'eur', '${CLIENT}', 'paid')`,
    offer_mark_refunded: `select public.offer_mark_refunded('${ZERO}', 'pi_1', 're_1', true)`,
    offer_bind_payment_intent: `select public.offer_bind_payment_intent('${ZERO}', 'sub_1', 'pi_1')`,
    admin_offer_mark_subscription_cancel: `select public.admin_offer_mark_subscription_cancel('${ADMIN}', 'x', '${ZERO}')`,
    offer_subscription_cancel_marked: `select public.offer_subscription_cancel_marked('sub_1')`,
    offer_lookup_by_stripe: `select public.offer_lookup_by_stripe('cs_test_1', null, null)`,
  };
  it("ninguna función de ofertas la ejecuta anon ni un usuario autenticado (ni el administrador desde el navegador)", async () => {
    for (const [name, sql] of Object.entries(calls)) {
      for (const who of [null, CLIENT, ADMIN]) await expect(t.as(who, "aal2", sql), `${name} ${who}`).rejects.toThrow(/permission denied/);
    }
  });

  it("las funciones comprueban además el rol del JWT (un JWT no service_role con EXECUTE no pasa)", async () => {
    await t.db.exec(`grant execute on function public.offer_lookup(text), public.admin_offer_create(uuid, text, jsonb), public.admin_offer_list(uuid, text, text, text, timestamptz, uuid, integer) to authenticated`);
    try {
      await expect(t.as(CLIENT, "aal1", `select public.offer_lookup(repeat('a', 64))`)).rejects.toThrow(/permission denied/);
      await expect(t.as(ADMIN, "aal2", `select public.admin_offer_create('${ADMIN}', 'a@b.test', '{}'::jsonb)`)).rejects.toThrow(/permission denied/);
      await expect(t.as(ADMIN, "aal2", `select * from public.admin_offer_list('${ADMIN}', 'a@b.test')`)).rejects.toThrow(/permission denied/);
    } finally {
      await t.db.exec(`revoke execute on function public.offer_lookup(text), public.admin_offer_create(uuid, text, jsonb), public.admin_offer_list(uuid, text, text, text, timestamptz, uuid, integer) from authenticated`);
    }
  });

  it("todas las funciones de ofertas: SECURITY DEFINER con search_path fijo; nadie salvo service_role ejecuta las públicas", async () => {
    const rows = (await t.db.query<{ fn: string; definer: boolean; config: string | null; anon: boolean; authn: boolean; svc: boolean; schema: string }>(
      `select p.oid::regprocedure::text as fn, n.nspname as schema, p.prosecdef as definer, array_to_string(p.proconfig, ',') as config,
              has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as authn,
              has_function_privilege('service_role', p.oid, 'execute') as svc
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where (n.nspname = 'public' and (p.proname like 'offer%' or p.proname like 'admin_offer%'))
           or (n.nspname = 'app_private' and (p.proname like '%offer%' or p.proname in ('require_token_hash', 'require_session_id', 'norm_email', 'mask_email')))`)).rows;
    expect(rows.length).toBeGreaterThan(25);
    for (const r of rows) {
      expect(r.anon, r.fn).toBe(false);
      expect(r.authn, r.fn).toBe(false);
      if (r.schema === "public") expect(r.svc, r.fn).toBe(true);
      if (r.definer) expect(r.config, r.fn).toMatch(/search_path=/);
    }
  });

  it("las funciones de administración exigen un administrador activo: ni el personal de soporte ni un usuario ni un administrador dado de baja", async () => {
    const o = await sent();
    const asAdmin = (user: string) => svc(`select public.admin_offer_cancel($1, 'a@b.test', $2, 'x')`, [user, o.id]);
    await expect(asAdmin(SUPPORT)).rejects.toThrow(/permission denied/);
    await expect(asAdmin(CLIENT)).rejects.toThrow(/permission denied/);
    await expect(svc(`select public.admin_offer_create($1, 'a@b.test', $2::jsonb)`, [SUPPORT, JSON.stringify(base())])).rejects.toThrow(/permission denied/);
    await expect(svc(`select public.admin_offer_detail($1, 'a@b.test', $2)`, [SUPPORT, o.id])).rejects.toThrow(/permission denied/);
    await expect(svc(`select public.admin_offer_send($1, 'a@b.test', $2, $3, 'v1')`, [SUPPORT, o.id, generateLinkToken().hash])).rejects.toThrow(/permission denied/);
    await expect(svc(`select * from public.admin_offer_list($1, 'a@b.test')`, [SUPPORT])).rejects.toThrow(/permission denied/);
    await expect(svc(`select public.admin_offer_decline($1, 'a@b.test', $2, 'x')`, [SUPPORT, o.id])).rejects.toThrow(/permission denied/);
    await expect(svc(`select public.admin_offer_anonymise($1, 'a@b.test', $2)`, [SUPPORT, o.id])).rejects.toThrow(/permission denied/);
    await t.db.query(`update public.staff set active = false where user_id = $1`, [ADMIN]);
    try {
      await expect(asAdmin(ADMIN)).rejects.toThrow(/permission denied/);
    } finally {
      await t.db.query(`update public.staff set active = true where user_id = $1`, [ADMIN]);
    }
    expect((await row(o.id)).status).toBe("sent");
  });
});

describe("backoffice: lista, ficha y auditoría de cada acción", () => {
  const list = (a: unknown[] = []) =>
    svc<{ id: string; status: string; effective_status: string; reference: string; recipient_email: string }>(
      `select * from public.admin_offer_list($1, 'admin@ecc.test', $2, $3, $4, $5, $6)`, [ADMIN, a[0] ?? null, a[1] ?? null, a[2] ?? null, a[3] ?? null, a[4] ?? 50]);

  it("lista con filtro por estado y búsqueda, paginada por clave, con estado efectivo", async () => {
    const stale = await sent({ validity_days: 1, title: "Oferta antigua zebra" });
    await age(stale.id, 2);
    const hit = await list([null, "zebra"]);
    expect(hit.map((r) => r.id)).toEqual([stale.id]);
    expect(hit[0]).toMatchObject({ status: "sent", effective_status: "expired" });
    expect((await list(["sent", "zebra"])).length).toBe(1);
    expect((await list(["draft", "zebra"])).length).toBe(0);
    expect((await list([null, stale.reference.toLowerCase()])).map((r) => r.id)).toEqual([stale.id]);
    await expect(list(["otro"])).rejects.toThrow(/offer_invalid_data/);
    const page1 = await list([null, null, null, null, 3]);
    expect(page1).toHaveLength(3);
    const last = await t.one<{ created_at: string; id: string }>(`select created_at, id from public.offers where id = $1`, [page1[2]!.id]);
    const page2 = await list([null, null, last.created_at, last.id, 3]);
    expect(page2.every((r) => !page1.some((p) => p.id === r.id))).toBe(true);
  });

  it("el listado queda auditado con el administrador y solo metadatos (nunca el texto de la búsqueda ni correos)", async () => {
    const before = (await audit("offer.list")).length;
    await list(["sent", "acme.test"]);
    const rows = await audit("offer.list");
    expect(rows.length).toBe(before + 1);
    const last = rows.at(-1)!;
    expect(last).toMatchObject({ admin_id: ADMIN, admin_email: "admin@ecc.test" });
    expect(last.meta).toMatchObject({ status: "sent", search_chars: 9, limit: 50 });
    expect(JSON.stringify(last.meta)).not.toContain("acme");
    // Un listado rechazado (estado no válido) no deja auditoría.
    await expect(list(["otro"])).rejects.toThrow();
    expect((await audit("offer.list")).length).toBe(before + 1);
  });

  it("la ficha no incluye el token_hash, indica si hay enlace, lista las sesiones y audita la lectura (sin datos personales)", async () => {
    const o = await acceptedWithSession();
    const [{ r }] = await svc<{ r: Record<string, unknown> }>(`select public.admin_offer_detail($1, 'admin@ecc.test', $2) as r`, [ADMIN, o.id]);
    expect(r).toMatchObject({ id: o.id, stored_status: "accepted", has_link: true, accepted_by: CLIENT, accepted_by_email: emailOf(CLIENT), created_by: ADMIN, recipient_email: emailOf(CLIENT) });
    expect(r.sessions).toEqual([{ session_id: o.session, state: "open" }]);
    expect(JSON.stringify(r)).not.toContain(o.hash);
    expect(r).not.toHaveProperty("token_hash");
    const a = await audit("offer.detail", o.id);
    expect(a).toHaveLength(1);
    expect(JSON.stringify(a[0]!.meta)).not.toContain("@");
    const [{ r: none }] = await svc<{ r: unknown }>(`select public.admin_offer_detail($1, 'a@b.test', $2) as r`, [ADMIN, ZERO]);
    expect(none).toBeNull();
  });

  it("cada acción del personal deja su fila de auditoría con el administrador y el id de la oferta", async () => {
    const o = await create();
    await svc(`select public.admin_offer_update($1, 'admin@ecc.test', $2, '{"title":"X"}'::jsonb)`, [ADMIN, o.id]);
    await send(o.id, generateLinkToken().hash);
    await send(o.id, generateLinkToken().hash);
    await cancel(o.id);
    await svc(`select public.admin_offer_anonymise($1, 'admin@ecc.test', $2)`, [ADMIN, o.id]);
    const rows = (await t.db.query<{ action: string; admin_id: string; admin_email: string }>(`select action, admin_id, admin_email from public.admin_audit_log where target_id = $1 order by id`, [o.id])).rows;
    expect(rows.map((r) => r.action)).toEqual(["offer.create", "offer.update", "offer.send", "offer.resend", "offer.cancel", "offer.anonymise"]);
    for (const r of rows) expect(r).toMatchObject({ admin_id: ADMIN, admin_email: "admin@ecc.test" });
  });

  it("una acción rechazada no deja auditoría (misma transacción)", async () => {
    const o = await sent();
    const before = (await audit("offer.update", o.id)).length;
    await expect(svc(`select public.admin_offer_update($1, 'a@b.test', $2, '{"title":"x"}'::jsonb)`, [ADMIN, o.id])).rejects.toThrow();
    expect((await audit("offer.update", o.id)).length).toBe(before);
  });
});
