/**
 * Ronda de correcciones de PLANUI tras la auditoría de seguridad (F1-F9 e informativos). Cada prueba nace de un requisito (o de la
 * sonda de la auditoría) y falla sin la corrección:
 *  F1 la clave de idempotencia no depende del recuento (best-effort) de la tabla de auditoría; tras actualizar se relee la suscripción,
 *     se comprueba que Stripe hizo lo pedido y, si no, se reintenta una vez con clave nueva; se sincroniza el objeto releído.
 *  F2 reactivar solo deshace una baja pedida en la app (la programada por el equipo se queda).
 *  F3 el cambio de periodo es solo de Control mensual (Price de la variable de entorno); la baja de Empresa sí se permite.
 *  F4 «ya se está dando de baja» solo si el fin programado no pasa del fin del periodo.
 *  F5 la vista previa del cambio tiene tope por usuario.
 *  F6 el comentario se recorta por puntos de código y queda bien formado.
 *  F7 la baja exige una sola línea de suscripción.
 *  F8 el portal se niega a abrirse si su configuración permite dar de baja, cambiar o pausar.
 *  F9 las búsquedas por ?error= no leen el prototipo; los avisos de éxito solo si el estado guardado coincide.
 *  Info: a Stripe solo va el código del motivo (no el texto libre).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";
import { agreedResult } from "@/components/app/plan/format";
import { parseCancelInput } from "@/content/cancel-reasons";
import { pick, planCopy } from "@/content/platform/plan-copy";
import { createPortal, resetPortalConfigCheck } from "@/server/billing/checkout";
import { applyPeriodChange, previewPeriodChange } from "@/server/billing/plan-change";
import { BILLING_LIMITS, billingLimited } from "@/server/billing/rate-limits";
import { cancelAtPeriodEnd, reactivate, SubscriptionError } from "@/server/billing/subscription";
import { FakeDb } from "./helpers/fake-supabase";
import { fakeStripe, priceObj, PRICE_MONTH, PRICE_YEAR, subscriptionObj } from "./helpers/fake-stripe";

const ROOT = path.resolve(import.meta.dirname, "../..");
const U = "11111111-1111-4111-8111-111111111111";
const NOW = new Date("2026-12-10T10:00:00Z");
const PERIOD_END = 1_800_000_000;
const NONCE_A = "a".repeat(32);
const NONCE_B = "b".repeat(32);

function setup(over: Record<string, unknown> = {}, price: Record<string, unknown> = {}, plan = "control") {
  const sub = subscriptionObj({ id: "sub_1", customer: "cus_1", ...over }, price);
  const f = fakeStripe({ subscriptions: { sub_1: sub } });
  const db = new FakeDb().seed("subscriptions", [{ user_id: U, plan, status: "active", stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1", cancel_at_period_end: false }]);
  return { f, db, sub, deps: { stripe: f.stripe, db: db as never, now: () => NOW } };
}
const keys = (f: ReturnType<typeof fakeStripe>) => f.mock.subscriptions.update.mock.calls.map((c) => (c[2] as { idempotencyKey: string }).idempotencyKey);
const stripeSide = (f: ReturnType<typeof fakeStripe>) => f.subscriptions.sub_1 as unknown as { cancel_at_period_end: boolean; cancel_at: number | null };
/** Lo que haría el Dashboard («No cancelar») y el webhook que sincroniza la fila. */
function dashboardReactivate(f: ReturnType<typeof fakeStripe>, db: FakeDb) {
  Object.assign(f.subscriptions.sub_1 as object, { cancel_at_period_end: false, cancel_at: null });
  db.table("subscriptions")[0]!.cancel_at_period_end = false;
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.stubEnv("STRIPE_PRICE_CONTROL_YEARLY", PRICE_YEAR);
  vi.stubEnv("STRIPE_PRICE_CONTROL_MONTHLY", PRICE_MONTH);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("F1 idempotencia y comprobación del resultado", () => {
  it("una reactivación hecha fuera de la app + la misma baja otra vez: Stripe acaba dando de baja (no repite la respuesta vieja)", async () => {
    const { f, db, deps } = setup();
    await cancelAtPeriodEnd(deps, U, { reason: "too_expensive", comment: null });
    expect(stripeSide(f).cancel_at_period_end).toBe(true);
    dashboardReactivate(f, db);
    const r = await cancelAtPeriodEnd(deps, U, { reason: "too_expensive", comment: null });
    expect(r.alreadyCancelling).toBe(false);
    expect(stripeSide(f).cancel_at_period_end).toBe(true);
    expect(db.table("subscriptions")[0]!.cancel_at_period_end).toBe(true);
    // El reintento usó una clave nueva (la primera ya tenía respondido un estado viejo).
    const k = keys(f);
    expect(k).toHaveLength(3);
    expect(k[1]).toBe(k[0]); // la segunda baja reutilizó la clave (repetición de la respuesta vieja)...
    expect(k[2]).not.toBe(k[0]); // ...y por eso se reintentó con una nueva.
  });

  it("con otro motivo la misma clave daría idempotency_error: se reintenta con clave nueva y la baja se aplica", async () => {
    const { f, db, deps } = setup();
    await cancelAtPeriodEnd(deps, U, { reason: "too_expensive", comment: null });
    dashboardReactivate(f, db);
    await expect(cancelAtPeriodEnd(deps, U, { reason: "other", comment: "me voy" })).resolves.toMatchObject({ alreadyCancelling: false });
    expect(stripeSide(f).cancel_at_period_end).toBe(true);
  });

  it("si el registro de la reactivación falló, la siguiente baja idéntica sigue funcionando (no depende de la auditoría)", async () => {
    const { f, db, deps } = setup();
    await cancelAtPeriodEnd(deps, U, { reason: "temporary", comment: null }, NONCE_A);
    db.failingWrites.add("subscription_events");
    await expect(reactivate(deps, U, NONCE_A)).resolves.toEqual({ reactivated: true });
    db.failingWrites.delete("subscription_events");
    expect(stripeSide(f).cancel_at_period_end).toBe(false);
    const r = await cancelAtPeriodEnd(deps, U, { reason: "temporary", comment: null }, NONCE_A);
    expect(r.alreadyCancelling).toBe(false);
    expect(stripeSide(f).cancel_at_period_end).toBe(true);
    expect(db.table("subscriptions")[0]!.cancel_at_period_end).toBe(true);
  });

  it("la clave lleva el nonce del formulario: el mismo nonce (doble clic) es una sola operación; otro nonce, otra clave; sin recuento de auditoría", async () => {
    const { f, deps } = setup();
    await cancelAtPeriodEnd(deps, U, { reason: "other", comment: null }, NONCE_A);
    expect(keys(f)[0]).toBe(`ecc-cancel-sub_1-${PERIOD_END}-${NONCE_A}`);
    // Doble envío del mismo formulario (la baja ya figura, así que no vuelve a Stripe) y envío desde otra pantalla.
    await cancelAtPeriodEnd(deps, U, { reason: "other", comment: null }, NONCE_A);
    expect(f.mock.subscriptions.update).toHaveBeenCalledTimes(1);
    await reactivate(deps, U, NONCE_B);
    expect(keys(f)[1]).toBe(`ecc-reactivate-sub_1-${PERIOD_END}-${NONCE_B}`);
  });

  it("un nonce que no es hexadecimal acotado no se usa en la clave", async () => {
    const { f, deps } = setup();
    await cancelAtPeriodEnd(deps, U, { reason: "other", comment: null }, "../../x; drop table".repeat(10));
    expect(keys(f)[0]).toMatch(/^ecc-cancel-sub_1-1800000000-[a-z0-9]{1,8}$/);
  });

  it("se sincroniza el objeto releído de Stripe, nunca la respuesta de la actualización", async () => {
    const { f, db, deps } = setup();
    await cancelAtPeriodEnd(deps, U, { reason: "too_expensive", comment: null });
    dashboardReactivate(f, db);
    // La primera respuesta repetida diría «baja programada» aunque ya no lo esté; la fila acaba como Stripe.
    await cancelAtPeriodEnd(deps, U, { reason: "too_expensive", comment: null });
    expect(f.mock.subscriptions.retrieve.mock.calls.length).toBeGreaterThanOrEqual(4);
    expect(db.table("subscriptions")[0]!.cancel_at_period_end).toBe(stripeSide(f).cancel_at_period_end);
  });

  it("si Stripe no aplica la baja ni con clave nueva, falla (no promete una baja que no existe)", async () => {
    const { f, deps } = setup();
    f.mock.subscriptions.update.mockImplementation(async () => subscriptionObj({ id: "sub_1", cancel_at_period_end: true, cancel_at: PERIOD_END }));
    await expect(cancelAtPeriodEnd(deps, U, { reason: "other", comment: null })).rejects.toMatchObject({ code: "unavailable" });
    expect(f.mock.subscriptions.update).toHaveBeenCalledTimes(2);
  });

  it("a Stripe solo va el código del motivo, no el texto libre (que queda en nuestra tabla)", async () => {
    const { f, db, deps } = setup();
    await cancelAtPeriodEnd(deps, U, { reason: "other", comment: "datos personales: Ana Pérez, ana@acme.example" });
    const params = f.mock.subscriptions.update.mock.calls[0]![1] as { cancellation_details: Record<string, unknown> };
    expect(params.cancellation_details).toEqual({ feedback: "other" });
    expect(JSON.stringify(f.mock.subscriptions.update.mock.calls)).not.toContain("Ana");
    expect(db.table("subscription_events")[0]).toMatchObject({ comment: "datos personales: Ana Pérez, ana@acme.example" });
  });
});

describe("F2 reactivar solo lo pedido en la app", () => {
  it("una baja programada por el equipo (sin cancel_requested en la app) no se deshace", async () => {
    const { f, deps } = setup({ cancel_at_period_end: true, cancel_at: PERIOD_END });
    await expect(reactivate(deps, U)).rejects.toMatchObject({ code: "staff_scheduled" });
    expect(f.mock.subscriptions.update).not.toHaveBeenCalled();
    expect(stripeSide(f).cancel_at_period_end).toBe(true);
  });
  it("una baja con la marca de la app en Stripe sí se reactiva; sin marca (aunque haya una fila antigua en la base) no", async () => {
    const { f, db, deps } = setup({ cancel_at_period_end: true, cancel_at: PERIOD_END });
    db.seed("subscription_events", [{ id: 2, user_id: U, kind: "cancel_requested", stripe_subscription_id: "sub_1", period_end: new Date(PERIOD_END * 1000).toISOString(), reason: "other" }]);
    await expect(reactivate(deps, U)).rejects.toBeInstanceOf(SubscriptionError); // la fila de la base ya no es prueba (R1)
    (f.subscriptions.sub_1 as unknown as { metadata: Record<string, string> }).metadata = { ecc_cancel: "app", ecc_prior_cancel_at: "" };
    await expect(reactivate(deps, U)).resolves.toEqual({ reactivated: true });
    expect(stripeSide(f).cancel_at_period_end).toBe(false);
  });
});

describe("F3 el cambio de periodo es solo de Control mensual", () => {
  const empresa = { id: "price_empresa_m01", unit_amount: 9900, metadata: { ecc_plan: "empresa" } };
  function empresaSetup() {
    const s = setup({}, empresa, "empresa");
    (s.sub.items.data[0] as unknown as { id: string }).id = "si_1";
    return s;
  }
  it("una suscripción de Empresa no se pasa al Price anual de Control: ni vista previa ni cambio", async () => {
    const { f, deps } = empresaSetup();
    await expect(previewPeriodChange(deps, U)).rejects.toMatchObject({ code: "unavailable" });
    await expect(applyPeriodChange(deps, { userId: U, prorationDate: Math.floor(NOW.getTime() / 1000), expectedCents: 28000 })).rejects.toMatchObject({ code: "unavailable" });
    expect(f.mock.subscriptions.update).not.toHaveBeenCalled();
    expect(f.mock.invoices.createPreview).not.toHaveBeenCalled();
  });
  it("un Price de Control que no es el mensual configurado tampoco", async () => {
    const { f, deps } = setup({}, { id: "price_otro_control" });
    await expect(previewPeriodChange(deps, U)).rejects.toMatchObject({ code: "unavailable" });
    expect(f.mock.invoices.createPreview).not.toHaveBeenCalled();
  });
  it("la baja en la app de Empresa SÍ está permitida (las suscripciones de plan se cancelan en la app)", async () => {
    const { f, deps } = empresaSetup();
    await expect(cancelAtPeriodEnd(deps, U, { reason: "other", comment: null })).resolves.toMatchObject({ alreadyCancelling: false });
    expect(stripeSide(f).cancel_at_period_end).toBe(true);
  });
  it("el enlace «cambiar a anual» de la pantalla exige Control y mensual", () => {
    const src = readFileSync(path.join(ROOT, "src/app/(plataforma)/app/(shell)/plan/page.tsx"), "utf8");
    expect(src).toMatch(/view\.subscriptionPlan === "control"[\s\S]{0,80}view\.interval === "month"|canChangePeriod/);
  });
});

describe("F4 fin programado más allá del periodo", () => {
  it("con cancel_at posterior al fin del periodo se pide cancel_at_period_end (no se da por hecha la baja)", async () => {
    const LATER = PERIOD_END + 90 * 86400;
    const { f, deps } = setup({ cancel_at_period_end: false, cancel_at: LATER });
    const r = await cancelAtPeriodEnd(deps, U, { reason: "too_expensive", comment: null });
    expect(r).toEqual({ periodEnd: new Date(PERIOD_END * 1000).toISOString(), alreadyCancelling: false });
    expect(f.mock.subscriptions.update).toHaveBeenCalledTimes(1);
    expect(f.mock.subscriptions.update.mock.calls[0]![1]).toMatchObject({ cancel_at_period_end: true });
    expect(stripeSide(f).cancel_at).toBe(PERIOD_END);
  });
  it("con cancel_at igual al fin del periodo ya se está dando de baja", async () => {
    const { f, deps } = setup({ cancel_at_period_end: true, cancel_at: PERIOD_END });
    await expect(cancelAtPeriodEnd(deps, U, { reason: "other", comment: null })).resolves.toMatchObject({ alreadyCancelling: true });
    expect(f.mock.subscriptions.update).not.toHaveBeenCalled();
  });
});

describe("F5 tope de la vista previa", () => {
  it("hay un tope propio para la vista previa y se agota por usuario", () => {
    expect(BILLING_LIMITS.preview).toBeGreaterThan(0);
    const user = "preview-user-1";
    let denied = 0;
    for (let i = 0; i < BILLING_LIMITS.preview + 3; i++) if (billingLimited("preview", user)) denied++;
    expect(denied).toBe(3);
    expect(billingLimited("preview", "preview-user-2")).toBe(false);
  });
  it("la página llama al tope ANTES de calcular la vista previa", () => {
    const src = readFileSync(path.join(ROOT, "src/app/(plataforma)/app/(shell)/plan/cambiar/page.tsx"), "utf8");
    expect(src.indexOf('billingLimited("preview"')).toBeGreaterThan(-1);
    expect(src.indexOf('billingLimited("preview"')).toBeLessThan(src.indexOf("previewPeriodChange(deps"));
  });
});

describe("F6 comentario por puntos de código", () => {
  it("501 unidades acabando en emoji: ni pareja partida ni más de 500 puntos de código", () => {
    const input = parseCancelInput({ reason: "other", comment: "a".repeat(499) + "\u{1F600}" })!;
    expect(input.comment!.isWellFormed()).toBe(true);
    expect(Array.from(input.comment!).length).toBeLessThanOrEqual(500);
    expect(encodeURIComponent(input.comment!)).toBeTruthy();
  });
  it("500 emojis caben enteros; el 501 se recorta; una mitad suelta se sustituye", () => {
    const five = "\u{1F600}".repeat(500);
    expect(Array.from(parseCancelInput({ reason: "other", comment: five })!.comment!)).toHaveLength(500);
    expect(Array.from(parseCancelInput({ reason: "other", comment: five + "\u{1F600}" })!.comment!)).toHaveLength(500);
    const lone = parseCancelInput({ reason: "other", comment: "hola \uD83D mundo" })!.comment!;
    expect(lone.isWellFormed()).toBe(true);
    expect(() => encodeURIComponent(lone)).not.toThrow();
  });
});

describe("F7 una sola línea de suscripción", () => {
  it("con una segunda línea (p. ej. una cuota añadida) no se da de baja desde la app", async () => {
    const { f, sub, deps } = setup();
    sub.items.data.push({ current_period_end: PERIOD_END, price: priceObj({ id: "price_gestion_fee1", unit_amount: 15000, metadata: {} }) } as never);
    await expect(cancelAtPeriodEnd(deps, U, { reason: "other", comment: null })).rejects.toMatchObject({ code: "not_cancellable" });
    expect(f.mock.subscriptions.update).not.toHaveBeenCalled();
  });
});

describe("F8 el portal no puede dar de baja, cambiar ni pausar", () => {
  const ok = { features: { subscription_cancel: { enabled: false }, subscription_update: { enabled: false }, subscription_pause: { enabled: false } } };
  const withLinked = () => new FakeDb().seed("subscriptions", [{ user_id: U, stripe_customer_id: "cus_1" }]);
  beforeEach(() => {
    resetPortalConfigCheck();
    vi.stubEnv("STRIPE_PORTAL_CONFIGURATION", "bpc_test_1");
  });
  for (const feature of ["subscription_cancel", "subscription_update", "subscription_pause"]) {
    it(`se niega con ${feature} activado, lo registra para el operador y no abre sesión`, async () => {
      const f = fakeStripe();
      (f.mock.billingPortal as unknown as { configurations: unknown }).configurations = { retrieve: vi.fn(async () => ({ id: "bpc_test_1", features: { ...ok.features, [feature]: { enabled: true } } })) };
      await expect(createPortal({ stripe: f.stripe, db: withLinked() as never }, U, "en")).rejects.toThrow(/portal configuration/i);
      expect(f.mock.billingPortal.sessions.create).not.toHaveBeenCalled();
      expect(console.error).toHaveBeenCalled();
    });
  }
  it("con la configuración correcta abre el portal y no vuelve a consultarla (caché por proceso)", async () => {
    const f = fakeStripe();
    const retrieve = vi.fn(async () => ({ id: "bpc_test_1", ...ok }));
    (f.mock.billingPortal as unknown as { configurations: unknown }).configurations = { retrieve };
    await expect(createPortal({ stripe: f.stripe, db: withLinked() as never }, U, "en")).resolves.toMatch(/^https:/);
    await expect(createPortal({ stripe: f.stripe, db: withLinked() as never }, U, "en")).resolves.toMatch(/^https:/);
    expect(retrieve).toHaveBeenCalledTimes(1);
  });
  it("si no puede leer la configuración, no abre el portal", async () => {
    const f = fakeStripe();
    (f.mock.billingPortal as unknown as { configurations: unknown }).configurations = { retrieve: vi.fn(async () => { throw new Error("boom"); }) };
    await expect(createPortal({ stripe: f.stripe, db: withLinked() as never }, U, "en")).rejects.toThrow();
    expect(f.mock.billingPortal.sessions.create).not.toHaveBeenCalled();
  });
});

describe("F9 búsquedas sin prototipo y avisos que coinciden con el estado", () => {
  it("pick() ignora __proto__, constructor y toString", () => {
    const c = planCopy("en");
    for (const k of ["__proto__", "constructor", "toString", "hasOwnProperty"]) {
      expect(pick(c.errors, k), k).toBeUndefined();
      expect(pick(c.change.errors, k), k).toBeUndefined();
      expect(pick(c.change.problems, k), k).toBeUndefined();
    }
    expect(pick(c.errors, "rate")).toBeTruthy();
    expect(pick(c.errors, undefined)).toBeUndefined();
  });
  it("las páginas no leen ?error= con corchetes directos sobre los textos", () => {
    for (const f of ["plan/page.tsx", "plan/cambiar/page.tsx"]) {
      const src = readFileSync(path.join(ROOT, "src/app/(plataforma)/app/(shell)", f), "utf8");
      expect(src, f).not.toMatch(/\.errors\[(first|sp|error)/);
      expect(src, f).toMatch(/pick\(/);
    }
  });
  it("agreedResult: cada aviso solo si el estado guardado lo respalda", () => {
    const base = { cancelAtPeriodEnd: false, interval: "month" as const, live: true };
    expect(agreedResult("cancelled", { ...base, cancelAtPeriodEnd: true })).toBe("cancelled");
    expect(agreedResult("cancelled", base)).toBeNull();
    expect(agreedResult("reactivated", base)).toBe("reactivated");
    expect(agreedResult("reactivated", { ...base, cancelAtPeriodEnd: true })).toBeNull();
    expect(agreedResult("changed", { ...base, interval: "year" })).toBe("changed");
    expect(agreedResult("changed", base)).toBeNull();
    expect(agreedResult("__proto__", base)).toBeNull();
    expect(agreedResult(undefined, base)).toBeNull();
  });
});
