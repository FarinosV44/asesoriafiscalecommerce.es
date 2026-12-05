/**
 * Migración de ofertas personalizadas (20261206110000_offers.sql, OFFERS/O1) sobre PGlite con todas las anteriores: máquina de
 * estados, contenido inmutable tras enviar, token solo como sha256, búsqueda mínima por huella, «vista» una sola vez, aceptación de
 * un solo uso ligada al correo verificado o a la empresa, caducidad, RLS (nada para anon ni para otros usuarios), backoffice
 * auditado y reversión.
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
const NO_ACCOUNT = "c0000000-0000-4000-8000-0000000000ff";
const ZERO = "00000000-0000-0000-0000-000000000000";
const emailOf = (id: string) => `${id}@example.test`;
const EUR = (n: number) => n * 100;

let t: TestDb;
let entity: string;
let otherEntity: string;

const ITEMS = [
  { description: "Alta en el registro de IVA", quantity: 1, unit_amount_cents: EUR(900) },
  { description: "Declaración trimestral", quantity: 4, unit_amount_cents: EUR(150) },
];
const base = (extra: object = {}) => ({ recipient_email: emailOf(CLIENT), title: "Representación fiscal en España", items: ITEMS, ...extra });

const svc = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => t.asService<T>(sql, params);
const create = async (extra: object = {}): Promise<{ id: string; reference: string }> =>
  (await svc<{ r: { id: string; reference: string } }>(`select public.admin_offer_create($1, 'admin@ecc.test', $2::jsonb) as r`, [ADMIN, JSON.stringify(base(extra))]))[0]!.r;
const send = async (id: string, hash: string, terms = "2026-12-06", now: string | null = null) =>
  (await svc<{ r: Record<string, unknown> }>(`select public.admin_offer_send($1, 'admin@ecc.test', $2, $3, $4, $5) as r`, [ADMIN, id, hash, terms, now]))[0]!.r;
const sent = async (extra: object = {}, now: string | null = null) => {
  const o = await create(extra);
  const tok = generateLinkToken();
  await send(o.id, tok.hash, "2026-12-06", now);
  return { ...o, ...tok };
};
const lookup = async (hash: string, now: string | null = null) =>
  (await svc<{ r: Record<string, unknown> | null }>(`select public.offer_lookup($1, $2) as r`, [hash, now]))[0]!.r;
const view = async (hash: string, now: string | null = null) =>
  (await svc<{ r: Record<string, unknown> | null }>(`select public.offer_mark_viewed($1, $2) as r`, [hash, now]))[0]!.r;
const accept = async (hash: string, user: string, ent: string | null = null, now: string | null = null) =>
  (await svc<{ r: Record<string, unknown> }>(`select public.offer_accept($1, $2, $3, $4) as r`, [hash, user, ent, now]))[0]!.r;
const row = (id: string) => t.one<Record<string, unknown>>(`select * from public.offers where id = $1`, [id]);
const audit = async (action: string, target?: string) =>
  (await t.db.query<{ admin_id: string; admin_email: string | null; meta: Record<string, unknown>; target_id: string | null }>(
    `select admin_id, admin_email, meta, target_id from public.admin_audit_log where action = $1 and ($2::text is null or target_id = $2) order by id`, [action, target ?? null])).rows;
let sessionSeq = 0;
const acceptedWithSession = async () => {
  const o = await sent();
  const accepted = (await accept(o.hash, CLIENT)) as { id: string };
  const session = `cs_test_${++sessionSeq}abc`;
  await svc(`select public.offer_set_checkout_session($1, $2, null)`, [accepted.id, session]);
  return { ...o, session };
};

beforeAll(async () => {
  t = await createTestDb();
  await t.users(ADMIN, SUPPORT, CLIENT, OTHER, COWORKER, UNVERIFIED);
  await t.db.query(`update auth.users set email_confirmed_at = now() where id <> $1`, [UNVERIFIED]);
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
    await t2.db.exec(down);
    const left = await t2.db.query<{ n: number }>(
      `select (select count(*) from pg_tables where tablename in ('offers', 'offer_counters'))
            + (select count(*) from pg_proc where proname like 'offer%' or proname like 'admin_offer%' or proname = 'next_offer_reference' or proname = 'valid_offer_items')
            + (select count(*) from information_schema.columns where column_name = 'offer_id') as n`,
    );
    expect(Number(left.rows[0]!.n)).toBe(0);
    // Y se puede volver a aplicar.
    await t2.db.exec(readSql(migrationFiles().find((f) => f.includes(MIGRATION))!));
  }, 60_000);
});

describe("creación y referencia", () => {
  it("crea un borrador con referencia ECC-O-AAAA-NNNN, importe = suma de partidas y auditoría", async () => {
    const o = await create();
    expect(o.reference).toMatch(new RegExp(`^ECC-O-${new Date().getUTCFullYear()}-\\d{4}$`));
    const r = await row(o.id);
    expect(r).toMatchObject({ status: "draft", amount_cents: EUR(900) + 4 * EUR(150), billing_interval: "one_off", currency: "eur", validity_days: 30, token_hash: null, terms_version: null, created_by: ADMIN });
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

  it("normaliza el correo y rechaza datos no válidos", async () => {
    const o = await create({ recipient_email: "  Cliente@Example.TEST " });
    expect((await row(o.id)).recipient_email).toBe("cliente@example.test");
    const bad: object[] = [
      { recipient_email: "sin-arroba" },
      { items: [] },
      { items: [{ description: "x", quantity: 0, unit_amount_cents: 100 }] },
      { items: [{ description: "x", quantity: 1, unit_amount_cents: 1.5 }] },
      { items: [{ description: "x", quantity: 1, unit_amount_cents: 100, extra: 1 }] },
      { items: [{ description: "  ", quantity: 1, unit_amount_cents: 100 }] },
      { items: [{ description: "x", quantity: 1, unit_amount_cents: "100" }] },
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
  it("envía: congela términos y huella del contenido, guarda solo el hash y fija la caducidad", async () => {
    const o = await create({ validity_days: 10 });
    const tok = generateLinkToken();
    const r = await send(o.id, tok.hash, "2026-12-06", "2026-12-06T10:00:00Z");
    expect(r).toMatchObject({ reference: o.reference, resend: false, terms_version: "2026-12-06" });
    const saved = await row(o.id);
    expect(saved).toMatchObject({ status: "sent", token_hash: tok.hash, terms_version: "2026-12-06", send_count: 1 });
    expect(saved.content_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(new Date(saved.expires_at as string).toISOString()).toBe("2026-12-16T10:00:00.000Z");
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
    const forbidden: [string, string][] = [
      ["title = 'Otro'", "content"],
      ["amount_cents = 1, items = '[{\"description\":\"x\",\"quantity\":1,\"unit_amount_cents\":1}]'::jsonb", "content"],
      ["recipient_email = 'otro@example.test'", "content"],
      ["conditions = 'nuevas'", "content"],
      ["billing_interval = 'month'", "content"],
      ["terms_version = 'otra'", "content"],
      ["content_sha256 = repeat('a', 64)", "content"],
      ["grants_plan = 'empresa'", "content"],
      ["validity_days = 90", "content"],
      ["token_hash = repeat('a', 64)", "link"],
      ["expires_at = now() + interval '1 year'", "link"],
      ["reference = 'ECC-O-2026-9999'", "offer_immutable"],
    ];
    for (const [set, why] of forbidden) {
      await expect(t.db.query(`update public.offers set ${set} where id = $1`, [o.id]), set).rejects.toThrow(/offer_immutable|offer_amount_mismatch|offer_resend_must_rotate/);
      void why;
    }
    expect((await row(o.id)).title).toBe("Representación fiscal en España");
  });

  it("no cambia el importe sin cambiar las partidas (ni siquiera en un borrador)", async () => {
    const o = await create();
    await expect(t.db.query(`update public.offers set amount_cents = amount_cents + 1 where id = $1`, [o.id])).rejects.toThrow(/offer_amount_mismatch/);
  });

  it("reenviar rota el enlace (el anterior deja de valer), renueva la caducidad y no toca el contenido", async () => {
    const o = await sent({ validity_days: 5 }, "2026-12-01T00:00:00Z");
    const before = await row(o.id);
    const second = generateLinkToken();
    const r = await send(o.id, second.hash, "otra-version", "2026-12-04T00:00:00Z");
    expect(r).toMatchObject({ resend: true, terms_version: "2026-12-06" }); // los términos NO se vuelven a congelar
    const after = await row(o.id);
    expect(after).toMatchObject({ status: "sent", send_count: 2, token_hash: second.hash, content_sha256: before.content_sha256, terms_version: "2026-12-06" });
    expect(new Date(after.expires_at as string).toISOString()).toBe("2026-12-09T00:00:00.000Z");
    expect(new Date(after.sent_at as string).toISOString()).toBe(new Date(before.sent_at as string).toISOString());
    expect(await lookup(o.hash)).toBeNull();
    expect(await lookup(second.hash)).toMatchObject({ id: o.id });
    expect((await audit("offer.resend", o.id)).length).toBe(1);
    // Mismo hash otra vez: rechazado por unicidad/rotación.
    await expect(send(o.id, second.hash)).rejects.toThrow();
  });

  it("reenviar una oferta ya vista la devuelve a «enviada»; una aceptada, pagada, caducada o cancelada no se reenvía", async () => {
    const o = await sent();
    await view(o.hash);
    expect((await row(o.id)).status).toBe("viewed");
    await send(o.id, generateLinkToken().hash);
    expect((await row(o.id)).status).toBe("sent");
    const acc = await sent();
    await accept(acc.hash, CLIENT);
    await expect(send(acc.id, generateLinkToken().hash)).rejects.toThrow(/offer_not_sendable/);
    const exp = await sent({ validity_days: 1 }, "2020-01-01T00:00:00Z");
    await svc(`select public.offers_expire_due()`);
    await expect(send(exp.id, generateLinkToken().hash)).rejects.toThrow(/offer_not_sendable/);
    const can = await create();
    await svc(`select public.admin_offer_cancel($1, 'a@b.test', $2, 'x')`, [ADMIN, can.id]);
    await expect(send(can.id, generateLinkToken().hash)).rejects.toThrow(/offer_not_sendable/);
  });

  it("el hash del token es único: el mismo enlace no puede apuntar a dos ofertas", async () => {
    const a = await sent();
    const b = await create();
    await expect(send(b.id, a.hash)).rejects.toThrow(/unique|duplicate/i);
  });
});

describe("máquina de estados", () => {
  const states = ["draft", "sent", "viewed", "accepted", "paid", "expired", "cancelled"];
  const allowed: Record<string, string[]> = {
    draft: ["sent", "cancelled"],
    sent: ["viewed", "accepted", "expired", "cancelled"],
    viewed: ["sent", "accepted", "expired", "cancelled"],
    accepted: ["paid", "cancelled"],
    paid: [],
    expired: [],
    cancelled: [],
  };

  /** Lleva una oferta nueva a `state` por el camino legítimo. */
  async function reach(state: string): Promise<{ id: string; hash: string; session?: string }> {
    if (state === "draft") return { ...(await create()), hash: "" };
    if (state === "cancelled") {
      const o = await create();
      await svc(`select public.admin_offer_cancel($1, 'a@b.test', $2, 'x')`, [ADMIN, o.id]);
      return { ...o, hash: "" };
    }
    if (state === "expired") {
      const o = await sent({ validity_days: 1 }, "2020-01-01T00:00:00Z");
      await svc(`select public.offers_expire_due()`);
      return o;
    }
    if (state === "paid") {
      const o = await acceptedWithSession();
      await svc(`select public.offer_mark_paid($1, $2, null, 'pi_' || md5(random()::text))`, [o.id, o.session]);
      return { id: o.id, hash: o.hash, session: o.session };
    }
    if (state === "accepted") {
      const o = await sent();
      await accept(o.hash, CLIENT);
      return o;
    }
    const o = await sent();
    if (state === "viewed") await view(o.hash);
    return o;
  }

  // Matriz completa por SQL directo (el disparador guarda cualquier camino). Los campos exigidos por las restricciones se aportan.
  const extra: Record<string, string> = {
    sent: `token_hash = md5(random()::text) || md5(random()::text), send_count = send_count + 1, sent_at = coalesce(sent_at, now()), last_sent_at = now(), expires_at = now() + interval '1 day', terms_version = coalesce(terms_version, 'v1'), content_sha256 = coalesce(content_sha256, repeat('e', 64))`,
    viewed: `first_viewed_at = now()`,
    accepted: `accepted_at = now(), accepted_by = '${CLIENT}'`,
    paid: `paid_at = now(), stripe_checkout_session_id = 'cs_matrix_' || id::text`,
    expired: `expires_at = expires_at`,
    cancelled: `cancelled_at = now()`,
  };
  for (const from of states) {
    for (const to of states) {
      if (from === to) continue;
      const ok = allowed[from]!.includes(to);
      it(`${from} → ${to}: ${ok ? "permitida" : "rechazada"}`, async () => {
        const o = await reach(from);
        if (from === "paid" && (await row(o.id)).status !== "paid") return; // preparación no disponible: lo cubre «cobro»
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
  });

  it("no hay pagada sin sesión de Checkout ni enviada sin enlace (restricciones de fila)", async () => {
    const a = await acceptedWithSession();
    await expect(t.db.query(`update public.offers set status = 'paid', paid_at = now(), stripe_checkout_session_id = null where id = $1`, [a.id])).rejects.toThrow();
  });
});

describe("cancelar", () => {
  it("cancela borradores, enviadas, vistas y aceptadas; es idempotente; audita sin el texto del motivo", async () => {
    for (const make of [() => create(), () => sent(), async () => { const o = await sent(); await view(o.hash); return o; }, async () => { const o = await sent(); await accept(o.hash, CLIENT); return o; }]) {
      const o = await make();
      const [{ r }] = await svc<{ r: boolean }>(`select public.admin_offer_cancel($1, 'admin@ecc.test', $2, 'Motivo interno confidencial') as r`, [ADMIN, o.id]);
      expect(r).toBe(true);
      expect(await row(o.id)).toMatchObject({ status: "cancelled", cancelled_by: ADMIN, cancel_reason: "Motivo interno confidencial" });
      const [{ r: again }] = await svc<{ r: boolean }>(`select public.admin_offer_cancel($1, 'admin@ecc.test', $2, 'otra vez') as r`, [ADMIN, o.id]);
      expect(again).toBe(false);
      const a = await audit("offer.cancel", o.id);
      expect(a).toHaveLength(1);
      expect(JSON.stringify(a[0]!.meta)).not.toContain("confidencial");
    }
  });

  it("una oferta pagada no se cancela; un enlace cancelado se ve como cancelado y ya no se acepta", async () => {
    const paid = await acceptedWithSession();
    await svc(`select public.offer_mark_paid($1, $2, null, 'pi_' || md5(random()::text))`, [paid.id, paid.session]);
    await expect(svc(`select public.admin_offer_cancel($1, 'a@b.test', $2, 'x')`, [ADMIN, paid.id])).rejects.toThrow(/offer_not_cancellable/);
    const o = await sent();
    await svc(`select public.admin_offer_cancel($1, 'a@b.test', $2, 'x')`, [ADMIN, o.id]);
    expect(await lookup(o.hash)).toMatchObject({ status: "cancelled" });
    await expect(accept(o.hash, CLIENT)).rejects.toThrow(/offer_not_available/);
  });
});

describe("búsqueda por token (destinatario)", () => {
  it("devuelve solo los campos mínimos: nada de token_hash, creador, huella, ni ids de Stripe", async () => {
    const o = await sent({ conditions: "Pago a 30 días", grants_plan: "empresa", plan_limits: { seats: 7 } });
    const r = (await lookup(o.hash))!;
    expect(Object.keys(r).sort()).toEqual(
      ["accepted_at", "amount_cents", "billing_interval", "conditions", "currency", "entity_id", "expires_at", "grants_plan", "id", "items", "paid_at", "plan_limits", "recipient_email", "recipient_name", "reference", "sent_at", "status", "terms_version", "title"],
    );
    expect(r).toMatchObject({ id: o.id, status: "sent", amount_cents: EUR(900) + 4 * EUR(150), grants_plan: "empresa", conditions: "Pago a 30 días" });
    expect(JSON.stringify(r)).not.toContain(o.hash);
  });

  it("no revela nada con un hash desconocido, mal formado o de un borrador (siempre null, sin error)", async () => {
    const draft = await create();
    expect(await lookup(generateLinkToken().hash)).toBeNull();
    expect(await lookup("zzz")).toBeNull();
    expect(await lookup("A".repeat(64))).toBeNull();
    expect(await lookup(null as never)).toBeNull();
    expect((await row(draft.id)).token_hash).toBeNull();
    // El token en claro no sirve como hash.
    const o = await sent();
    expect(await lookup(o.token)).toBeNull();
  });

  it("el GET (lookup) no marca la oferta como vista", async () => {
    const o = await sent();
    await lookup(o.hash);
    await lookup(o.hash);
    expect(await row(o.id)).toMatchObject({ status: "sent", first_viewed_at: null });
  });

  it("muestra «expired» cuando el enlace venció aunque el barrido aún no haya pasado", async () => {
    const o = await sent({ validity_days: 3 }, "2026-12-01T00:00:00Z");
    expect(await lookup(o.hash, "2026-12-03T23:59:59Z")).toMatchObject({ status: "sent" });
    expect(await lookup(o.hash, "2026-12-04T00:00:00Z")).toMatchObject({ status: "expired" });
    expect((await row(o.id)).status).toBe("sent");
  });
});

describe("«vista» (POST)", () => {
  it("marca sent → viewed una sola vez y conserva la primera hora", async () => {
    const o = await sent();
    expect(await view(o.hash, "2026-12-06T08:00:00Z")).toMatchObject({ status: "viewed" });
    const first = (await row(o.id)).first_viewed_at as string;
    expect(new Date(first).toISOString()).toBe("2026-12-06T08:00:00.000Z");
    expect(await view(o.hash, "2026-12-06T09:00:00Z")).toMatchObject({ status: "viewed" });
    expect(new Date((await row(o.id)).first_viewed_at as string).toISOString()).toBe("2026-12-06T08:00:00.000Z");
  });

  it("no marca una oferta vencida, cancelada o desconocida", async () => {
    const o = await sent({ validity_days: 1 }, "2026-12-01T00:00:00Z");
    expect(await view(o.hash, "2026-12-09T00:00:00Z")).toMatchObject({ status: "expired" });
    expect((await row(o.id)).status).toBe("sent");
    expect(await view(generateLinkToken().hash)).toBeNull();
    expect(await view("mal")).toBeNull();
  });
});

describe("aceptación (un solo uso, ligada al correo verificado o a la empresa)", () => {
  it("acepta con el correo verificado del destinatario, de una sola vez (idempotente para la misma cuenta)", async () => {
    const o = await sent();
    const r = await accept(o.hash, CLIENT, null, "2026-12-06T10:00:00Z");
    expect(r).toMatchObject({ status: "accepted" });
    expect(await row(o.id)).toMatchObject({ status: "accepted", accepted_by: CLIENT });
    expect(new Date((await row(o.id)).first_viewed_at as string).toISOString()).toBe("2026-12-06T10:00:00.000Z");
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

  it("la compara con el correo en minúsculas (mayúsculas en el alta no impiden aceptar)", async () => {
    const o = await sent({ recipient_email: emailOf(CLIENT).toUpperCase() });
    expect(await accept(o.hash, CLIENT)).toMatchObject({ status: "accepted" });
  });

  it("ligada a la empresa: un administrador de la empresa vinculada acepta con otro correo; un ajeno, no", async () => {
    const o = await sent({ entity_id: entity, recipient_email: "tercero@example.test" });
    await expect(accept(o.hash, CLIENT)).rejects.toThrow(/offer_email_mismatch/);
    const r = await accept(o.hash, COWORKER);
    expect(r).toMatchObject({ status: "accepted", entity_id: entity });
    expect(await row(o.id)).toMatchObject({ accepted_by: COWORKER, entity_id: entity });
  });

  it("p_entity: solo una empresa de la que quien acepta es propietario o administrador, y no otra distinta de la vinculada", async () => {
    const free = await sent();
    await expect(accept(free.hash, CLIENT, entity)).rejects.toThrow(/offer_entity_forbidden/); // CLIENT no es miembro de entity
    expect(await accept(free.hash, CLIENT, otherEntity)).toMatchObject({ status: "accepted", entity_id: otherEntity });
    const linked = await sent({ entity_id: entity, recipient_email: emailOf(COWORKER) });
    await expect(accept(linked.hash, COWORKER, otherEntity)).rejects.toThrow(/offer_entity_forbidden/);
    expect(await accept(linked.hash, COWORKER, entity)).toMatchObject({ entity_id: entity });
  });

  it("no acepta con el enlace vencido, cancelado o rotado", async () => {
    const o = await sent({ validity_days: 1 }, "2026-12-01T00:00:00Z");
    await expect(accept(o.hash, CLIENT, null, "2026-12-02T00:00:00Z")).rejects.toThrow(/offer_not_available/);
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
    expect(["accepted"]).toContain((await row(o.id)).status);
  });
});

describe("caducidad", () => {
  it("el barrido caduca solo enviadas y vistas con el enlace vencido; no toca aceptadas, pagadas ni borradores", async () => {
    const stale = await sent({ validity_days: 1 }, "2020-01-01T00:00:00Z");
    const staleViewed = await sent({ validity_days: 1 }, "2020-01-01T00:00:00Z");
    await view(staleViewed.hash, "2020-01-01T01:00:00Z");
    const acceptedOld = await sent({ validity_days: 1 }, "2020-01-01T00:00:00Z");
    await accept(acceptedOld.hash, CLIENT, null, "2020-01-01T02:00:00Z");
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
    expect(await lookup(stale.hash)).toMatchObject({ status: "expired" });
    await expect(accept(stale.hash, CLIENT)).rejects.toThrow(/offer_not_available/);
    // Idempotente: una segunda pasada no cambia nada ni audita.
    const before = (await audit("offer.expire_sweep")).length;
    const [{ n: n2 }] = await svc<{ n: number }>(`select public.offers_expire_due() as n`);
    expect(n2).toBe(0);
    expect((await audit("offer.expire_sweep")).length).toBe(before);
  });

  it("el reloj es inyectable: con p_now en el futuro caduca lo que hoy sigue vigente", async () => {
    const o = await sent({ validity_days: 30 });
    const [{ n }] = await svc<{ n: number }>(`select public.offers_expire_due(now() + interval '31 days') as n`);
    expect(n).toBeGreaterThanOrEqual(1);
    expect((await row(o.id)).status).toBe("expired");
  });
});

describe("cobro: sesión de Checkout y pago", () => {
  it("offer_checkout_data solo devuelve ofertas ACEPTADAS por ese usuario", async () => {
    const o = await sent();
    const get = async (id: string, user: string) => (await svc<{ r: Record<string, unknown> | null }>(`select public.offer_checkout_data($1, $2) as r`, [id, user]))[0]!.r;
    expect(await get(o.id, CLIENT)).toBeNull(); // aún no aceptada
    await accept(o.hash, CLIENT);
    expect(await get(o.id, CLIENT)).toMatchObject({ id: o.id, status: "accepted", amount_cents: EUR(1500), terms_version: "2026-12-06", billing_interval: "one_off", currency: "eur" });
    expect(await get(o.id, OTHER)).toBeNull();
    expect(await get(ZERO, CLIENT)).toBeNull();
  });

  it("guarda la sesión comparando y cambiando (solo si sigue aceptada y apunta a la que leímos)", async () => {
    const o = await sent();
    const set = async (id: string, s: string, prev: string | null) => (await svc<{ r: boolean }>(`select public.offer_set_checkout_session($1, $2, $3) as r`, [id, s, prev]))[0]!.r;
    expect(await set(o.id, "cs_test_a1", null)).toBe(false); // sin aceptar
    await accept(o.hash, CLIENT);
    expect(await set(o.id, "cs_test_a1", null)).toBe(true);
    expect(await set(o.id, "cs_test_a2", null)).toBe(false); // otra petición se adelantó
    expect(await set(o.id, "cs_test_a2", "cs_test_a1")).toBe(true);
    await expect(set(o.id, "no-es-sesion", "cs_test_a2")).rejects.toThrow(/offer_invalid_data/);
  });

  it("el webhook marca pagada: solo con la sesión guardada, una vez, y nunca una cancelada o sin aceptar", async () => {
    const a = await acceptedWithSession();
    const pay = async (id: string, s: string) => (await svc<{ r: string }>(`select public.offer_mark_paid($1, $2, 'sub_1', 'pi_one', $3) as r`, [id, s, "2026-12-06T12:00:00Z"]))[0]!.r;
    await expect(pay(a.id, "cs_test_otra")).rejects.toThrow(/offer_session_mismatch/);
    expect(await pay(a.id, a.session)).toBe("paid");
    expect(await pay(a.id, a.session)).toBe("already_paid");
    expect(await row(a.id)).toMatchObject({ status: "paid", stripe_subscription_id: "sub_1", stripe_payment_intent_id: "pi_one" });
    expect(new Date((await row(a.id)).paid_at as string).toISOString()).toBe("2026-12-06T12:00:00.000Z");
    // No se puede reescribir el pago por SQL.
    await expect(t.db.query(`update public.offers set paid_at = now() where id = $1`, [a.id])).rejects.toThrow(/offer_immutable/);

    const c = await acceptedWithSession();
    await svc(`select public.admin_offer_cancel($1, 'a@b.test', $2, 'x')`, [ADMIN, c.id]);
    await expect(pay(c.id, c.session)).rejects.toThrow(/offer_not_payable/);
    const d = await sent();
    await expect(pay(d.id, "cs_test_zz")).rejects.toThrow(/offer_session_mismatch/);
  });

  it("los vínculos offer_id de service_payments y user_plan_overrides existen y son nulos por defecto", async () => {
    const cols = await t.db.query<{ table_name: string; is_nullable: string }>(
      `select table_name, is_nullable from information_schema.columns where column_name = 'offer_id' and table_schema = 'public' order by table_name`);
    expect(cols.rows).toEqual([{ table_name: "service_payments", is_nullable: "YES" }, { table_name: "user_plan_overrides", is_nullable: "YES" }]);
  });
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

  it("la tabla de contadores tampoco es accesible", async () => {
    for (const who of [null, CLIENT]) await expect(t.as(who, "aal1", `select * from app_private.offer_counters`)).rejects.toThrow(/permission denied/);
  });

  const calls: Record<string, string> = {
    admin_offer_create: `select public.admin_offer_create('${ADMIN}', 'a@b.test', '{}'::jsonb)`,
    admin_offer_update: `select public.admin_offer_update('${ADMIN}', 'a@b.test', '${ZERO}', '{}'::jsonb)`,
    admin_offer_send: `select public.admin_offer_send('${ADMIN}', 'a@b.test', '${ZERO}', repeat('a', 64), 'v1')`,
    admin_offer_cancel: `select public.admin_offer_cancel('${ADMIN}', 'a@b.test', '${ZERO}', 'x')`,
    admin_offer_list: `select * from public.admin_offer_list()`,
    admin_offer_detail: `select public.admin_offer_detail('${ADMIN}', 'a@b.test', '${ZERO}')`,
    offers_expire_due: `select public.offers_expire_due()`,
    offer_lookup: `select public.offer_lookup(repeat('a', 64))`,
    offer_mark_viewed: `select public.offer_mark_viewed(repeat('a', 64))`,
    offer_accept: `select public.offer_accept(repeat('a', 64), '${CLIENT}')`,
    offer_checkout_data: `select public.offer_checkout_data('${ZERO}', '${CLIENT}')`,
    offer_set_checkout_session: `select public.offer_set_checkout_session('${ZERO}', 'cs_test_1', null)`,
    offer_mark_paid: `select public.offer_mark_paid('${ZERO}', 'cs_test_1')`,
  };
  it("ninguna función de ofertas la ejecuta anon ni un usuario autenticado (ni el administrador desde el navegador)", async () => {
    for (const [name, sql] of Object.entries(calls)) {
      for (const who of [null, CLIENT, ADMIN]) await expect(t.as(who, "aal2", sql), `${name} ${who}`).rejects.toThrow(/permission denied/);
    }
  });

  it("las funciones comprueban además el rol del JWT (un JWT no service_role con EXECUTE no pasa)", async () => {
    // Se simula una concesión errónea: aun así, require_service_role / require_admin_user rechazan.
    await t.db.exec(`grant execute on function public.offer_lookup(text, timestamptz), public.admin_offer_create(uuid, text, jsonb) to authenticated`);
    try {
      await expect(t.as(CLIENT, "aal1", `select public.offer_lookup(repeat('a', 64))`)).rejects.toThrow(/permission denied/);
      await expect(t.as(ADMIN, "aal2", `select public.admin_offer_create('${ADMIN}', 'a@b.test', '{}'::jsonb)`)).rejects.toThrow(/permission denied/);
    } finally {
      await t.db.exec(`revoke execute on function public.offer_lookup(text, timestamptz), public.admin_offer_create(uuid, text, jsonb) from authenticated`);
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
  it("lista con filtro por estado y búsqueda, paginada por clave, con estado efectivo", async () => {
    const stale = await sent({ validity_days: 1, title: "Oferta antigua zebra" }, "2020-01-01T00:00:00Z");
    const list = (a: unknown[] = []) => svc<{ id: string; status: string; effective_status: string; reference: string }>(`select * from public.admin_offer_list($1, $2, $3, $4, $5)`, [a[0] ?? null, a[1] ?? null, a[2] ?? null, a[3] ?? null, a[4] ?? 50]);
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

  it("la ficha no incluye el token_hash, indica si hay enlace y audita la lectura (sin datos personales)", async () => {
    const o = await sent();
    await accept(o.hash, CLIENT);
    const [{ r }] = await svc<{ r: Record<string, unknown> }>(`select public.admin_offer_detail($1, 'admin@ecc.test', $2) as r`, [ADMIN, o.id]);
    expect(r).toMatchObject({ id: o.id, stored_status: "accepted", has_link: true, accepted_by: CLIENT, accepted_by_email: emailOf(CLIENT), created_by: ADMIN });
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
    await svc(`select public.admin_offer_cancel($1, 'admin@ecc.test', $2, 'x')`, [ADMIN, o.id]);
    const rows = (await t.db.query<{ action: string; admin_id: string; admin_email: string }>(`select action, admin_id, admin_email from public.admin_audit_log where target_id = $1 order by id`, [o.id])).rows;
    expect(rows.map((r) => r.action)).toEqual(["offer.create", "offer.update", "offer.send", "offer.resend", "offer.cancel"]);
    for (const r of rows) expect(r).toMatchObject({ admin_id: ADMIN, admin_email: "admin@ecc.test" });
  });

  it("una acción rechazada no deja auditoría (misma transacción)", async () => {
    const o = await sent();
    const before = (await audit("offer.update", o.id)).length;
    await expect(svc(`select public.admin_offer_update($1, 'a@b.test', $2, '{"title":"x"}'::jsonb)`, [ADMIN, o.id])).rejects.toThrow();
    expect((await audit("offer.update", o.id)).length).toBe(before);
  });
});
