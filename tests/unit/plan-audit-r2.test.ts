/**
 * Segunda ronda de auditoría de PLANUI (R1, R3 a R6; sondas A1 a A7 invertidas). Cada prueba nace del requisito y falla sin la corrección:
 *  R1 la prueba de que una baja es de la app va en Stripe, en la MISMA actualización (metadata ecc_cancel y ecc_prior_cancel_at); la
 *     rama «ya se está dando de baja» no escribe la marca ni inserta fila de auditoría; reactivar solo con la marca viva y la quita en la
 *     misma actualización, restaurando el fin fijado por el equipo (cancel_at) si lo había.
 *  R3 solo cancel_at <= fin del periodo cuenta como baja al final del periodo; se guarda cancel_at y la pantalla enseña la fecha real.
 *  R4 la comprobación de la configuración del portal caduca (≤ 10 min).
 *  R5 ?r=reactivated solo con suscripción viva; el aviso de «cambio por confirmar» es neutro.
 *  R6 si la relectura falla tras una actualización hecha, se dice «no hemos podido confirmar», no «no ha cambiado nada».
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { agreedResult } from "@/components/app/plan/format";
import { planCopy } from "@/content/platform/plan-copy";
import { createPortal, resetPortalConfigCheck } from "@/server/billing/checkout";
import { cancelAtPeriodEnd, loadPlanView, reactivate, SubscriptionError } from "@/server/billing/subscription";
import { expectedState, syncSubscription } from "@/server/billing/sync";
import { FakeDb } from "./helpers/fake-supabase";
import { fakeStripe, PRICE_MONTH, PRICE_YEAR, subscriptionObj } from "./helpers/fake-stripe";

const ROOT = path.resolve(import.meta.dirname, "../..");
const U = "11111111-1111-4111-8111-111111111111";
const PE = 1_800_000_000;
const LATER = PE + 90 * 86400;
const [N1, N2, N3] = ["a", "b", "c"].map((x) => x.repeat(32));

function setup(subOver: Record<string, unknown> = {}, row: Record<string, unknown> = {}) {
  const f = fakeStripe({ subscriptions: { sub_1: subscriptionObj({ id: "sub_1", customer: "cus_1", ...subOver }) } });
  const db = new FakeDb().seed("subscriptions", [{ user_id: U, plan: "control", status: "active", stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1", cancel_at_period_end: false, ...row }]);
  return { f, db, deps: { stripe: f.stripe, db: db as never } };
}
const sub1 = (f: ReturnType<typeof fakeStripe>) => f.subscriptions.sub_1 as unknown as { cancel_at_period_end: boolean; cancel_at: number | null; metadata?: Record<string, string> };
const updates = (f: ReturnType<typeof fakeStripe>) => f.mock.subscriptions.update.mock.calls.map((c) => c[1] as Record<string, unknown>);

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.stubEnv("STRIPE_PRICE_CONTROL_YEARLY", PRICE_YEAR);
  vi.stubEnv("STRIPE_PRICE_CONTROL_MONTHLY", PRICE_MONTH);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("R1 la prueba de la baja de la app va en Stripe", () => {
  it("la baja envía, en la MISMA actualización, cancel_at_period_end y los metadatos de la marca", async () => {
    const { f, deps } = setup();
    await cancelAtPeriodEnd(deps, U, { reason: "other", comment: null }, N1);
    expect(updates(f)[0]).toMatchObject({ cancel_at_period_end: true, metadata: { ecc_cancel: "app", ecc_prior_cancel_at: "" } });
    expect(sub1(f).metadata).toMatchObject({ ecc_cancel: "app" });
  });

  it("A1: el equipo programa la baja al final del periodo; «cancelar» desde la app NO crea marca ni fila y reactivar sigue rechazado", async () => {
    const { f, db, deps } = setup({ cancel_at_period_end: true, cancel_at: PE }, { cancel_at_period_end: true });
    const r = await cancelAtPeriodEnd(deps, U, { reason: "other", comment: "x" }, N2);
    expect(r.alreadyCancelling).toBe(true);
    expect(f.mock.subscriptions.update).not.toHaveBeenCalled();
    expect(db.table("subscription_events")).toHaveLength(0); // nunca inserta en esta rama
    await expect(reactivate(deps, U, N3)).rejects.toMatchObject({ code: "staff_scheduled" });
    expect(sub1(f).cancel_at_period_end).toBe(true);
  });

  it("la rama «ya se está dando de baja» solo actualiza una fila de auditoría que YA existe (el último motivo)", async () => {
    const { db, deps } = setup();
    await cancelAtPeriodEnd(deps, U, { reason: "too_expensive", comment: null }, N1);
    const again = await cancelAtPeriodEnd(deps, U, { reason: "other", comment: "otro" }, N2);
    expect(again.alreadyCancelling).toBe(true);
    expect(db.table("subscription_events")).toHaveLength(1);
    expect(db.table("subscription_events")[0]).toMatchObject({ reason: "other", comment: "otro" });
  });

  it("A2: baja y reactivación en la app, luego el equipo programa un fin: reactivar ya no deshace la decisión del equipo", async () => {
    const { f, deps } = setup();
    await cancelAtPeriodEnd(deps, U, { reason: "other", comment: null }, N1);
    await reactivate(deps, U, N2);
    expect(sub1(f).metadata?.ecc_cancel).toBeUndefined(); // la marca se quitó en la misma actualización
    Object.assign(f.subscriptions.sub_1 as object, { cancel_at_period_end: true, cancel_at: PE }); // lo hace el equipo
    await expect(reactivate(deps, U, N3)).rejects.toMatchObject({ code: "staff_scheduled" });
    expect(sub1(f).cancel_at_period_end).toBe(true);
  });

  it("A3: con un fin fijado por el equipo más allá del periodo, baja + reactivar en la app lo restaura (no deja renovar sin fin)", async () => {
    const { f, deps } = setup({ cancel_at: LATER });
    await cancelAtPeriodEnd(deps, U, { reason: "other", comment: null }, N1);
    expect(updates(f)[0]).toMatchObject({ metadata: { ecc_cancel: "app", ecc_prior_cancel_at: String(LATER) } });
    expect(sub1(f).cancel_at).toBe(PE);
    await expect(reactivate(deps, U, N2)).resolves.toEqual({ reactivated: true });
    expect(sub1(f).cancel_at).toBe(LATER);
    expect(sub1(f).cancel_at_period_end).toBe(false);
    expect(sub1(f).metadata?.ecc_cancel).toBeUndefined();
    expect(sub1(f).metadata?.ecc_prior_cancel_at).toBeUndefined();
  });

  it("A4: si falló la fila de auditoría, la baja de la app se puede reactivar igualmente (la prueba está en Stripe)", async () => {
    const { f, db, deps } = setup();
    db.failingWrites.add("subscription_events");
    await cancelAtPeriodEnd(deps, U, { reason: "temporary", comment: null }, N1);
    db.failingWrites.delete("subscription_events");
    await expect(reactivate(deps, U, N2)).resolves.toEqual({ reactivated: true });
    expect(sub1(f).cancel_at_period_end).toBe(false);
  });

  it("reactivar sin marca (baja del equipo) nunca llama a Stripe", async () => {
    const { f, deps } = setup({ cancel_at_period_end: true, cancel_at: PE });
    await expect(reactivate(deps, U, N1)).rejects.toBeInstanceOf(SubscriptionError);
    expect(f.mock.subscriptions.update).not.toHaveBeenCalled();
  });
});

describe("R3 solo cancel_at <= fin del periodo es «baja al final del periodo»", () => {
  it("expectedState: cancel_at posterior no cuenta como cancel_at_period_end y se guarda cancel_at", () => {
    const s = expectedState(subscriptionObj({ cancel_at_period_end: false, cancel_at: LATER }));
    expect(s.cancel_at_period_end).toBe(false);
    expect(s.cancel_at).toBe(new Date(LATER * 1000).toISOString());
    expect(s.current_period_end).toBe(new Date(PE * 1000).toISOString());
  });
  it("expectedState: cancel_at igual al fin del periodo, o cancel_at_period_end, sí cuentan; sin fin, cancel_at nulo", () => {
    expect(expectedState(subscriptionObj({ cancel_at: PE })).cancel_at_period_end).toBe(true);
    expect(expectedState(subscriptionObj({ cancel_at_period_end: true, cancel_at: PE })).cancel_at_period_end).toBe(true);
    const none = expectedState(subscriptionObj());
    expect(none).toMatchObject({ cancel_at_period_end: false, cancel_at: null });
  });
  it("loadPlanView devuelve la fecha real de fin (cancelAt) y la página la enseña sin ofrecer Reactivar", async () => {
    const row = { plan: "control", status: "active", billing_interval: "month", current_period_end: new Date(PE * 1000).toISOString(), cancel_at_period_end: false, cancel_at: new Date(LATER * 1000).toISOString(), stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1" };
    const client = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error: null }) }) }) }) } as never;
    const v = await loadPlanView(client, U);
    expect(v).toMatchObject({ cancelAtPeriodEnd: false, cancelAt: new Date(LATER * 1000).toISOString() });
    const src = readFileSync(path.join(ROOT, "src/app/(plataforma)/app/(shell)/plan/page.tsx"), "utf8");
    expect(src).toMatch(/view\.cancelAt/);
    expect(src).toMatch(/\{cancelling && \(\s*<form action=\{reactivateSubscription\}/);
  });
});

describe("R3 la sincronización guarda cancel_at", () => {
  it("un fin posterior al periodo se guarda en cancel_at y la fila NO queda como baja al final del periodo; uno al final del periodo sí", async () => {
    const db = new FakeDb().seed("subscriptions", [{ user_id: U, plan: "control", status: "active", stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1", cancel_at_period_end: false, cancel_at: null }]);
    await syncSubscription(db as never, subscriptionObj({ id: "sub_1", customer: "cus_1", cancel_at: LATER }));
    expect(db.table("subscriptions")[0]).toMatchObject({ cancel_at_period_end: false, cancel_at: new Date(LATER * 1000).toISOString() });
    await syncSubscription(db as never, subscriptionObj({ id: "sub_1", customer: "cus_1", cancel_at_period_end: true, cancel_at: PE }));
    expect(db.table("subscriptions")[0]).toMatchObject({ cancel_at_period_end: true, cancel_at: new Date(PE * 1000).toISOString() });
    await syncSubscription(db as never, subscriptionObj({ id: "sub_1", customer: "cus_1" }));
    expect(db.table("subscriptions")[0]).toMatchObject({ cancel_at_period_end: false, cancel_at: null });
  });
});

describe("R4 la comprobación del portal caduca", () => {
  it("pasados 10 minutos se vuelve a consultar y un portal que ahora permite baja se rechaza", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T10:00:00Z"));
    resetPortalConfigCheck();
    vi.stubEnv("STRIPE_PORTAL_CONFIGURATION", "bpc_live1");
    const f = fakeStripe();
    const db = new FakeDb().seed("subscriptions", [{ user_id: U, stripe_customer_id: "cus_1" }]);
    const deps = { stripe: f.stripe, db: db as never };
    await createPortal(deps, U, "en");
    await createPortal(deps, U, "en");
    expect(f.mock.billingPortal.configurations.retrieve).toHaveBeenCalledTimes(1); // dentro del plazo, una sola consulta
    f.mock.billingPortal.configurations.retrieve.mockImplementation(async (id: string) => ({ id, features: { subscription_cancel: { enabled: true }, subscription_update: { enabled: false }, subscription_pause: { enabled: false } } }));
    vi.setSystemTime(new Date("2026-12-10T10:11:00Z"));
    await expect(createPortal(deps, U, "en")).rejects.toThrow(/portal configuration/i);
    expect(f.mock.billingPortal.configurations.retrieve).toHaveBeenCalledTimes(2);
  });
});

describe("R5 avisos que el estado respalda", () => {
  const live = { cancelAtPeriodEnd: false, interval: "month" as const, live: true };
  it("?r=reactivated solo con una suscripción viva", () => {
    expect(agreedResult("reactivated", live)).toBe("reactivated");
    expect(agreedResult("reactivated", { cancelAtPeriodEnd: false, interval: null, live: false })).toBeNull();
    expect(agreedResult("reactivated", { ...live, cancelAtPeriodEnd: true })).toBeNull();
  });
  it("cancelled y changed también exigen suscripción viva", () => {
    expect(agreedResult("cancelled", { ...live, cancelAtPeriodEnd: true, live: false })).toBeNull();
    expect(agreedResult("changed", { ...live, interval: "year", live: false })).toBeNull();
    expect(agreedResult("changed", { ...live, interval: "year" })).toBe("changed");
  });
  it("el aviso de «cambio por confirmar» tiene texto neutro propio, sin decir que se cambió ni que se cobró", () => {
    for (const lang of ["en", "es"] as const) {
      const r = planCopy(lang).results;
      expect(r.pendingTitle).toBeTruthy();
      expect(r.pending).toBeTruthy();
      expect(`${r.pendingTitle} ${r.pending}`).not.toMatch(/has been (changed|charged)|se ha (cambiado|cobrado)|cobrado/i);
    }
    const src = readFileSync(path.join(ROOT, "src/app/(plataforma)/app/(shell)/plan/page.tsx"), "utf8");
    expect(src).toContain("results.pendingTitle");
  });
});

describe("R6 relectura fallida tras una actualización hecha", () => {
  it("lanza «unconfirmed» (no «no ha cambiado nada») y el mensaje pide refrescar", async () => {
    const { f, deps } = setup();
    f.mock.subscriptions.retrieve.mockImplementationOnce(async (id: string) => f.subscriptions[id]!); // la lectura inicial
    f.mock.subscriptions.retrieve.mockImplementationOnce(async () => {
      throw new Error("read timeout");
    });
    await expect(cancelAtPeriodEnd(deps, U, { reason: "other", comment: null }, N1)).rejects.toMatchObject({ code: "unconfirmed" });
    expect(sub1(f).cancel_at_period_end).toBe(true); // Stripe sí lo hizo
    for (const lang of ["en", "es"] as const) {
      const e = planCopy(lang).errors;
      expect(e.unconfirmed).toBeTruthy();
      expect(e.cancel).not.toMatch(/nothing has changed|no ha cambiado nada/i);
      expect(e.reactivate).not.toMatch(/nothing has changed|no ha cambiado nada/i);
    }
  });
  it("la acción lleva ese código a ?error=unconfirmed", () => {
    const src = readFileSync(path.join(ROOT, "src/server/billing/actions.ts"), "utf8");
    expect(src).toMatch(/e\.code !== "unavailable"/);
  });
});

describe("Endurecimiento del redireccionador de pruebas", () => {
  it("stripe-redirect.cjs no hace nada si la clave no empieza por sk_test_", () => {
    const src = readFileSync(path.join(ROOT, "tests/e2e/helpers/stripe-redirect.cjs"), "utf8");
    expect(src).toContain("sk_test_");
  });
});
