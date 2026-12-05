/**
 * Capa de servicio de ofertas (src/server/offers/service.ts) contra la base REAL de PGlite (todas las migraciones): validación en la
 * frontera, token en claro solo en la respuesta del envío (la base guarda su sha256), reloj inyectable, traducción de errores y
 * auditoría de cada acción del personal. No llama a Stripe.
 */
import { createHash } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { generateLinkToken, hashLinkToken } from "@/lib/security/link-token";
import { OfferError } from "@/server/offers/errors";
import {
  acceptOffer,
  cancelOffer,
  createOfferDraft,
  expireDueOffers,
  getOfferDetail,
  linkOfferCheckoutSession,
  listOffers,
  loadOfferForCheckout,
  lookupOfferByToken,
  markOfferPaid,
  markOfferViewed,
  offerUrl,
  sendOffer,
  updateOfferDraft,
  type OfferDb,
  type OfferDeps,
} from "@/server/offers/service";
import { createTestDb, type TestDb } from "./helpers/pglite";

const ADMIN = "e0000000-0000-4000-8000-000000000001";
const SUPPORT = "e0000000-0000-4000-8000-000000000002";
const CLIENT = "e0000000-0000-4000-8000-000000000003";
const OTHER = "e0000000-0000-4000-8000-000000000004";
const actor = { id: ADMIN, email: "admin@ecc.test" };

let t: TestDb;
let clockNow = new Date("2026-12-06T09:00:00Z");

/** Adaptador: las RPC del servicio (argumentos con nombre) contra PGlite como service_role. */
const db: OfferDb = {
  async rpc(fn, args = {}) {
    const keys = Object.keys(args);
    const named = keys.map((k, i) => `${k} => $${i + 1}`).join(", ");
    const values = keys.map((k) => {
      const v = args[k];
      return v !== null && typeof v === "object" ? JSON.stringify(v) : v;
    });
    try {
      const rows = await t.asService<Record<string, unknown>>(fn === "admin_offer_list" ? `select * from public.${fn}(${named})` : `select public.${fn}(${named}) as r`, values);
      return { data: fn === "admin_offer_list" ? rows : rows[0]?.r, error: null };
    } catch (e) {
      const err = e as { message?: string; code?: string; hint?: string };
      return { data: null, error: { message: err.message, code: err.code, hint: err.hint } };
    }
  },
};
const deps = (extra: Partial<OfferDeps> = {}): OfferDeps => ({ db, now: () => clockNow, ...extra });
const input = (extra: object = {}) => ({ recipient_email: `${CLIENT}@example.test`, title: "Gestión recurrente", items: [{ description: "Cuota por país", quantity: 2, unit_amount_cents: 25_000 }], ...extra });
const code = async (p: Promise<unknown>) => (await p.then(() => null).catch((e) => e)) as OfferError | null;
const row = (id: string) => t.one<Record<string, unknown>>(`select * from public.offers where id = $1`, [id]);

beforeAll(async () => {
  t = await createTestDb();
  await t.users(ADMIN, SUPPORT, CLIENT, OTHER);
  await t.db.query(`update auth.users set email_confirmed_at = now()`);
  await t.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'Admin'), ($2, 'support', 'Soporte')`, [ADMIN, SUPPORT]);
  await t.db.query(`update public.profiles set privacy_accepted_at = now()`);
}, 60_000);

describe("validación en la frontera (antes de tocar la base)", () => {
  it("rechaza datos no válidos con OfferError('invalid') y sin llamar a la base", async () => {
    const spy = vi.spyOn(db, "rpc");
    for (const bad of [
      null,
      "texto",
      {},
      input({ recipient_email: "no-es-correo" }),
      input({ items: [] }),
      input({ items: [{ description: "x", quantity: 1.5, unit_amount_cents: 100 }] }),
      input({ items: [{ description: "x", quantity: 1, unit_amount_cents: 0 }] }),
      input({ billing_interval: "week" }),
      input({ validity_days: 91 }),
      input({ importe: 1 }), // clave desconocida
      input({ plan_limits: { seats: 3 }, grants_plan: null }),
      input({ plan_limits: { desconocido: 1 }, grants_plan: "empresa" }),
      input({ currency: "usd" }),
    ]) {
      const e = await code(createOfferDraft(deps(), actor, bad));
      expect(e, JSON.stringify(bad)).toBeInstanceOf(OfferError);
      expect(e!.code).toBe("invalid");
    }
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("normaliza el correo y deja pasar un alta completa con plan Empresa, límites y vigencia", async () => {
    const r = await createOfferDraft(deps(), actor, input({ recipient_email: "  CLIENTE@Example.test ", billing_interval: "quarter", grants_plan: "empresa", plan_limits: { seats: 10, apiPrivate: true }, validity_days: 45, conditions: "Pago a 30 días" }));
    expect(r.reference).toMatch(/^ECC-O-2026-\d{4}$/);
    expect(await row(r.id)).toMatchObject({ recipient_email: "cliente@example.test", billing_interval: "quarter", validity_days: 45, grants_plan: "empresa" });
  });

  it("ids y actor no válidos no llegan a la base", async () => {
    expect((await code(sendOffer(deps(), actor, "no-uuid", { termsVersion: "v1" })))!.code).toBe("invalid");
    expect((await code(createOfferDraft(deps(), { id: "x", email: "a@b.test" }, input())))!.code).toBe("forbidden");
    expect((await code(updateOfferDraft(deps(), actor, "no-uuid", { title: "x" })))!.code).toBe("invalid");
    expect((await code(updateOfferDraft(deps(), actor, "e9999999-0000-4000-8000-000000000000", {})))!.code).toBe("invalid"); // cambio vacío
  });

  it("un usuario sin rol de administrador recibe 'forbidden' desde la base", async () => {
    expect((await code(createOfferDraft(deps(), { id: SUPPORT, email: "s@ecc.test" }, input())))!.code).toBe("forbidden");
    expect((await code(createOfferDraft(deps(), { id: CLIENT, email: "c@ecc.test" }, input())))!.code).toBe("forbidden");
  });
});

describe("ciclo completo por la capa de servicio", () => {
  it("borrador → envío (token en claro solo aquí) → ver (GET no marca) → vista (POST) → aceptar → cobro", async () => {
    const o = await createOfferDraft(deps(), actor, input());
    await updateOfferDraft(deps(), actor, o.id, { title: "Gestión recurrente por país", validity_days: 10 });

    const fixed = generateLinkToken(() => Buffer.alloc(32, 9));
    const sent = await sendOffer(deps({ newToken: () => fixed }), actor, o.id, { termsVersion: "2026-12-06" });
    expect(sent).toMatchObject({ id: o.id, reference: o.reference, resend: false, termsVersion: "2026-12-06", recipientEmail: `${CLIENT}@example.test`, token: fixed.token });
    expect(sent.url).toBe(offerUrl(fixed.token));
    expect(sent.url).toMatch(/\/oferta\/[A-Za-z0-9_-]{43}\/$/);
    expect(new Date(sent.expiresAt).toISOString()).toBe("2026-12-16T09:00:00.000Z"); // reloj inyectado + 10 días
    // En la base: solo el sha256.
    const saved = await row(o.id);
    expect(saved.token_hash).toBe(createHash("sha256").update(fixed.token).digest("hex"));
    expect(JSON.stringify(saved)).not.toContain(fixed.token);

    const seen = await lookupOfferByToken(deps(), fixed.token);
    expect(seen).toMatchObject({ id: o.id, status: "sent", title: "Gestión recurrente por país", amount_cents: 50_000 });
    expect((await row(o.id)).status).toBe("sent"); // el GET no marca vista

    expect(await markOfferViewed(deps(), fixed.token)).toMatchObject({ status: "viewed" });
    expect(await markOfferViewed(deps(), fixed.token)).toMatchObject({ status: "viewed" });

    expect((await code(acceptOffer(deps(), fixed.token, OTHER)))!.code).toBe("email_mismatch");
    const accepted = await acceptOffer(deps(), fixed.token, CLIENT);
    expect(accepted).toMatchObject({ status: "accepted" });
    expect((await code(acceptOffer(deps(), fixed.token, OTHER)))!.code).toBe("not_available");

    const data = await loadOfferForCheckout(deps(), o.id, CLIENT);
    expect(data).toMatchObject({ id: o.id, status: "accepted", amount_cents: 50_000, billing_interval: "one_off", terms_version: "2026-12-06" });
    expect(await loadOfferForCheckout(deps(), o.id, OTHER)).toBeNull();

    expect(await linkOfferCheckoutSession(deps(), o.id, "cs_test_svc1", null)).toBe(true);
    expect(await linkOfferCheckoutSession(deps(), o.id, "cs_test_svc2", null)).toBe(false);
    expect(await markOfferPaid(deps(), o.id, { sessionId: "cs_test_svc1", paymentIntentId: "pi_svc1" })).toBe("paid");
    expect(await markOfferPaid(deps(), o.id, { sessionId: "cs_test_svc1", paymentIntentId: "pi_svc1" })).toBe("already_paid");
    expect((await code(markOfferPaid(deps(), o.id, { sessionId: "cs_test_otra" })))!.code).toBe("session_mismatch");
    expect((await code(cancelOffer(deps(), actor, o.id, "tarde")))!.code).toBe("not_cancellable");
  });

  it("un token mal formado o desconocido: null/not_found, sin consultar la base con basura", async () => {
    const spy = vi.spyOn(db, "rpc");
    for (const bad of ["", "abc", "a".repeat(44), null, undefined, 42, `${"a".repeat(42)}=`]) {
      expect(await lookupOfferByToken(deps(), bad)).toBeNull();
      expect(await markOfferViewed(deps(), bad)).toBeNull();
      expect((await code(acceptOffer(deps(), bad, CLIENT)))!.code).toBe("not_found");
    }
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(await lookupOfferByToken(deps(), generateLinkToken().token)).toBeNull();
    expect((await code(acceptOffer(deps(), generateLinkToken().token, CLIENT)))!.code).toBe("not_found");
  });

  it("reenviar rota el enlace: el antiguo deja de valer y el nuevo muestra la misma oferta", async () => {
    const o = await createOfferDraft(deps(), actor, input());
    const first = await sendOffer(deps(), actor, o.id, { termsVersion: "v1" });
    clockNow = new Date("2026-12-08T09:00:00Z");
    const second = await sendOffer(deps(), actor, o.id, { termsVersion: "v-otra" });
    expect(second.resend).toBe(true);
    expect(second.token).not.toBe(first.token);
    expect(second.termsVersion).toBe("v1");
    expect(second.contentSha256).toBe(first.contentSha256);
    expect(await lookupOfferByToken(deps(), first.token)).toBeNull();
    expect(await lookupOfferByToken(deps(), second.token)).toMatchObject({ id: o.id });
    expect(hashLinkToken(second.token)).toBe((await row(o.id)).token_hash);
    clockNow = new Date("2026-12-06T09:00:00Z");
  });

  it("tras enviar ya no se edita (not_editable) ni se reenvía una cancelada (not_sendable)", async () => {
    const o = await createOfferDraft(deps(), actor, input());
    await sendOffer(deps(), actor, o.id, { termsVersion: "v1" });
    expect((await code(updateOfferDraft(deps(), actor, o.id, { title: "Otro" })))!.code).toBe("not_editable");
    expect(await cancelOffer(deps(), actor, o.id, "error de importe")).toBe(true);
    expect(await cancelOffer(deps(), actor, o.id, "otra vez")).toBe(false);
    expect((await code(sendOffer(deps(), actor, o.id, { termsVersion: "v1" })))!.code).toBe("not_sendable");
    expect((await code(cancelOffer(deps(), actor, "e9999999-0000-4000-8000-000000000000", null)))!.code).toBe("not_found");
  });

  it("caducidad con el reloj inyectado: el barrido la marca y la búsqueda ya la mostraba vencida", async () => {
    const o = await createOfferDraft(deps(), actor, input({ validity_days: 1 }));
    const s = await sendOffer(deps(), actor, o.id, { termsVersion: "v1" });
    clockNow = new Date("2026-12-07T09:00:01Z");
    expect(await lookupOfferByToken(deps(), s.token)).toMatchObject({ status: "expired" });
    expect(await expireDueOffers(deps())).toBeGreaterThanOrEqual(1);
    expect((await row(o.id)).status).toBe("expired");
    expect((await code(acceptOffer(deps(), s.token, CLIENT)))!.code).toBe("not_available");
    clockNow = new Date("2026-12-06T09:00:00Z");
  });
});

describe("listado, ficha y auditoría", () => {
  it("lista con filtros validados y la ficha del administrador audita la lectura", async () => {
    const o = await createOfferDraft(deps(), actor, input({ title: "Oferta cebra única" }));
    const found = await listOffers(deps(), { search: "cebra única", status: "draft" });
    expect(found.map((r) => r.id)).toEqual([o.id]);
    expect((await code(listOffers(deps(), { status: "otro" as never })))!.code).toBe("invalid");
    expect((await code(listOffers(deps(), { limit: 5000 })))!.code).toBe("invalid");
    const d = await getOfferDetail(deps(), actor, o.id);
    expect(d).toMatchObject({ id: o.id, stored_status: "draft", has_link: false });
    expect(d).not.toHaveProperty("token_hash");
    expect(await getOfferDetail(deps(), actor, "e9999999-0000-4000-8000-000000000000")).toBeNull();
    const audits = (await t.db.query<{ action: string }>(`select action from public.admin_audit_log where target_id = $1 order by id`, [o.id])).rows.map((r) => r.action);
    expect(audits).toEqual(["offer.create", "offer.detail"]);
  });

  it("un fallo de infraestructura sale como 'unavailable' y no filtra el texto de Postgres ni valores", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const broken: OfferDb = { rpc: async () => ({ data: null, error: { message: 'connection to "db.internal" failed for ana@acme.test', code: "08006" } }) };
    const e = await code(createOfferDraft({ db: broken }, actor, input()));
    expect(e).toBeInstanceOf(OfferError);
    expect(e!.code).toBe("unavailable");
    expect(e!.message).toBe("offer_unavailable");
    expect(JSON.stringify(log.mock.calls)).not.toContain("acme.test");
    expect(JSON.stringify(log.mock.calls)).not.toContain("db.internal");
    log.mockRestore();
  });
});
