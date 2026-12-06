/**
 * Acciones de /admin/planes/ (U8b) con una sesión de administrador simulada y la base de datos y Stripe de mentira. Cada caso sale
 * de un requisito: la entrada se valida ANTES de llegar a la base de datos; cada operación pasa la identidad del administrador
 * a la función SQL (que audita en su transacción); la comprobación en seco no corrige nada; los avisos viajan como clave, nunca
 * como el mensaje de la base de datos; y lo que no escribe en las tablas de planes deja su fila de auditoría ANTES de actuar.
 * (El rechazo de quien no es administrador, sin tocar el servicio, lo prueba admin-guard.test.ts con las mismas acciones.)
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUDIT_ACTIONS } from "@/server/admin/audit-meta";
import { ADMIN_OK, harness, type Harness } from "./helpers/admin-session";
import { fakeStripe, subscriptionObj } from "./helpers/fake-stripe";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });
vi.mock("server-only", () => ({}));

let h: Harness;
const st = vi.hoisted(() => ({ client: null as unknown, billing: false }));
vi.mock("@/lib/supabase/server", () => ({ createSessionClient: () => h.createSessionClient(), createServiceClient: () => h.createServiceClient() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ origin: "https://ecc.test", host: "ecc.test" }), cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {} }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/server/billing/stripe", async (orig) => ({ ...(await orig<typeof import("@/server/billing/stripe")>()), stripe: () => st.client, billingEnabled: () => st.billing }));

const actions = await import("@/app/admin/(panel)/planes/actions");

const ADMIN = "00000000-0000-4000-8000-0000000000aa";
const ID = "11111111-1111-4111-8111-111111111111";
const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const digestOf = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return String((e as { digest?: string }).digest ?? e);
  }
  return "ok";
};
const isNotFound = (d: string) => d.startsWith("NEXT_HTTP_ERROR_FALLBACK;404");

beforeEach(() => {
  h = harness(ADMIN_OK);
  st.client = null;
  st.billing = false;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe("límites por plan", () => {
  it("guarda los límites rellenados con la identidad del administrador y vuelve a la tarjeta del plan", async () => {
    h.db.on("admin_set_plan_config", () => null);
    const d = await digestOf(actions.savePlanLimitsAction(form({ plan: "control", limit_entities: "5", limit_seats: "sin", apiPrivate: "on" })));
    expect(d).toContain("/admin/planes/?r=guardado#plan-control");
    expect(h.db.calls).toEqual([{ rpc: "admin_set_plan_config", args: { p_admin: ADMIN, p_admin_email: "admin@example.test", p_plan: "control", p_limits: { entities: 5, seats: null, apiPrivate: true } } }]);
  });

  it("todos los campos vacíos restablece el plan en lugar de guardar una fila vacía", async () => {
    h.db.on("admin_reset_plan_config", () => true);
    expect(await digestOf(actions.savePlanLimitsAction(form({ plan: "empresa" })))).toContain("r=restablecido#plan-empresa");
    expect(h.db.calls.map((c) => c.rpc)).toEqual(["admin_reset_plan_config"]);
  });

  it("un límite inválido o fuera de rango no llega a la base de datos", async () => {
    const invalid: Record<string, string>[] = [{ limit_storageMb: "-1" }, { limit_storageMb: "10000001" }, { limit_storageMb: "sin" }, { limit_importsPerMonth: "1.5" }, { apiPrivate: "quizá" }];
    for (const bad of invalid) {
      expect(await digestOf(actions.savePlanLimitsAction(form({ plan: "control", ...bad }))), JSON.stringify(bad)).toContain("r=limite#plan-control");
    }
    expect(h.db.calls).toEqual([]);
  });

  it("un plan que no existe (incluido «gestion», que no tiene fila) es la 404 y no toca la base de datos", async () => {
    for (const plan of ["gestion", "superadmin", "", "CONTROL"]) {
      expect(isNotFound(await digestOf(actions.savePlanLimitsAction(form({ plan, limit_seats: "3" })))), plan).toBe(true);
      expect(isNotFound(await digestOf(actions.resetPlanLimitsAction(form({ plan })))), plan).toBe(true);
    }
    expect(h.db.calls).toEqual([]);
  });

  it("un error de la base de datos sale como clave «error», sin su mensaje", async () => {
    h.db.on("admin_set_plan_config", () => {
      throw new Error("connection refused: password=hunter2");
    });
    const d = await digestOf(actions.savePlanLimitsAction(form({ plan: "free", limit_storageMb: "50" })));
    expect(d).toContain("r=error#plan-free");
    expect(d).not.toContain("hunter2");
  });

  it("restablecer llama a la función de reinicio con el plan", async () => {
    h.db.on("admin_reset_plan_config", () => true);
    expect(await digestOf(actions.resetPlanLimitsAction(form({ plan: "control" })))).toContain("r=restablecido#plan-control");
    expect(h.db.calls[0]).toEqual({ rpc: "admin_reset_plan_config", args: { p_admin: ADMIN, p_admin_email: "admin@example.test", p_plan: "control" } });
  });
});

describe("cortesías", () => {
  const ok = { email: "  Ana@Example.ORG ", plan_override: "control", note: " Piloto de tres meses ", expires: "2999-03-05", limit_entities: "4" };

  it("concede la cortesía: correo normalizado, motivo recortado, caducidad al fin del día de Madrid y límites propios", async () => {
    h.db.on("admin_set_user_override", () => ID);
    expect(await digestOf(actions.saveOverrideAction(form(ok)))).toContain("/admin/planes/?r=cortesia#cortesias");
    expect(h.db.calls).toEqual([
      { rpc: "admin_set_user_override", args: { p_admin: ADMIN, p_admin_email: "admin@example.test", p_user_email: "ana@example.org", p_plan_override: "control", p_limits: { entities: 4 }, p_note: "Piloto de tres meses", p_expires: "2999-03-05T22:59:59.000Z" } },
    ]);
  });

  it("sin motivo, con correo inválido, plan inexistente, fecha pasada o sin efecto: aviso y ninguna llamada", async () => {
    const cases: [Record<string, string>, string][] = [
      [{ ...ok, note: "  " }, "r=motivo"],
      [{ ...ok, note: "x".repeat(501) }, "r=motivo"],
      [{ ...ok, email: "no-es-correo" }, "r=correo"],
      [{ ...ok, plan_override: "gestion" }, "r=plan"],
      [{ ...ok, expires: "2020-01-01" }, "r=fecha"],
      [{ ...ok, expires: "2026-02-30" }, "r=fecha"],
      [{ ...ok, limit_seats: "-4" }, "r=limite"],
      [{ email: "a@b.es", plan_override: "", note: "x" }, "r=sin-efecto"],
    ];
    for (const [input, expected] of cases) expect(await digestOf(actions.saveOverrideAction(form(input))), JSON.stringify(input)).toContain(expected);
    expect(h.db.calls).toEqual([]);
  });

  it("una cuenta que no existe da «usuario»; cualquier otro error, «error» sin filtrar el mensaje", async () => {
    h.db.on("admin_set_user_override", () => {
      throw new Error("usuario no encontrado");
    });
    expect(await digestOf(actions.saveOverrideAction(form(ok)))).toContain("r=usuario#cortesias");
    h.db.on("admin_set_user_override", () => {
      throw new Error('relation "secret_table" does not exist');
    });
    const d = await digestOf(actions.saveOverrideAction(form(ok)));
    expect(d).toContain("r=error#cortesias");
    expect(d).not.toContain("secret_table");
  });

  it("retirar: uuid válido llama a la función; otro valor es la 404", async () => {
    h.db.on("admin_delete_user_override", () => true);
    expect(await digestOf(actions.deleteOverrideAction(form({ user_id: ID })))).toContain("r=cortesia-retirada#cortesias");
    expect(h.db.calls[0]).toEqual({ rpc: "admin_delete_user_override", args: { p_admin: ADMIN, p_admin_email: "admin@example.test", p_user: ID } });
    for (const bad of ["", "no-uuid", `${ID}; drop table profiles`]) expect(isNotFound(await digestOf(actions.deleteOverrideAction(form({ user_id: bad })))), bad).toBe(true);
    expect(h.db.calls).toHaveLength(1);
  });
});

describe("interruptor de límites", () => {
  beforeEach(() => h.db.on("admin_set_billing_enforcement", () => null));

  it("con el cobro apagado, encender exige la confirmación expresa (sin ella no se llama a la base de datos)", async () => {
    expect(await digestOf(actions.enforcementAction(form({ enabled: "on" })))).toContain("r=limites-sin-cobro#limites");
    expect(await digestOf(actions.enforcementAction(form({ enabled: "on", confirm: "yes" })))).toContain("r=limites-sin-cobro");
    expect(h.db.calls).toEqual([]);
    expect(await digestOf(actions.enforcementAction(form({ enabled: "on", confirm: "on" })))).toContain("r=limites-on#limites");
    expect(h.db.calls).toEqual([{ rpc: "admin_set_billing_enforcement", args: { p_admin: ADMIN, p_admin_email: "admin@example.test", p_enabled: true } }]);
  });

  it("con el cobro abierto se enciende sin confirmar, y apagar nunca la pide", async () => {
    st.billing = true;
    expect(await digestOf(actions.enforcementAction(form({ enabled: "on" })))).toContain("r=limites-on");
    st.billing = false;
    expect(await digestOf(actions.enforcementAction(form({ enabled: "off" })))).toContain("r=limites-off");
    expect(h.db.calls.map((c) => c.args.p_enabled)).toEqual([true, false]);
  });

  it("un valor distinto de on y off es la 404", async () => {
    for (const v of ["", "true", "1", "ON"]) expect(isNotFound(await digestOf(actions.enforcementAction(form({ enabled: v })))), v).toBe(true);
    expect(h.db.calls).toEqual([]);
  });
});

describe("desajustes con Stripe", () => {
  const PERIOD_END = new Date(1_800_000_000 * 1000).toISOString();
  const sub = { user_id: ID, plan: "control", status: "active", stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1", current_period_end: PERIOD_END, cancel_at_period_end: false, billing_interval: "month" };

  it("la comprobación en seco audita ANTES, informa de los desajustes y NO corrige ninguna suscripción ni reprocesa eventos", async () => {
    h.db.seed("subscriptions", [sub]);
    const f = fakeStripe({ subscriptions: { sub_1: subscriptionObj({ status: "canceled" }) } });
    st.client = f.stripe;
    const d = await digestOf(actions.reconcileDryRunAction());
    expect(d).toContain("r=comprobado&n=1&d=1&e=0#desajustes");
    expect(h.db.table("admin_audit_log")).toHaveLength(1);
    expect(h.db.table("admin_audit_log")[0]).toMatchObject({ action: "billing.reconcile", path: "/admin/planes/", admin_id: ADMIN, meta: { repair: false } });
    expect(h.db.table("subscriptions")[0]).toMatchObject({ plan: "control", status: "active", stripe_subscription_id: "sub_1" });
    expect(h.db.table("billing_discrepancies")[0]).toMatchObject({ kind: "state_mismatch", status: "open" });
    expect(h.db.table("billing_reconciliation_runs")[0]).toMatchObject({ trigger: "admin", repair: false, admin_id: ADMIN });
    expect(f.mock.events.retrieve).not.toHaveBeenCalled();
  });

  it("sin Stripe configurado: aviso «sin-stripe» (la fila de auditoría ya consta) y nada más", async () => {
    expect(await digestOf(actions.reconcileDryRunAction())).toContain("r=sin-stripe#desajustes");
    expect(h.db.table("admin_audit_log")).toHaveLength(1);
    expect(h.db.table("billing_reconciliation_runs")).toHaveLength(0);
  });

  it("una conciliación ya en curso se avisa como «en-curso»", async () => {
    h.db.seed("billing_reconciliation_runs", [{ id: "run-1", status: "running", started_at: new Date().toISOString() }]);
    st.client = fakeStripe().stripe;
    expect(await digestOf(actions.reconcileDryRunAction())).toContain("r=en-curso#desajustes");
  });

  it("si no se puede escribir la auditoría, no se llama a Stripe", async () => {
    h.db.failing.add("admin_audit_log");
    const f = fakeStripe();
    st.client = f.stripe;
    await expect(actions.reconcileDryRunAction()).rejects.toThrow(/auditor/);
    expect(f.mock.subscriptions.list).not.toHaveBeenCalled();
    expect(h.db.table("billing_reconciliation_runs")).toHaveLength(0);
  });

  describe("reprocesar eventos", () => {
    const EVT = "evt_1Pabcdefghij";
    const failed = { event_id: EVT, type: "customer.subscription.updated", status: "failed", attempts: 8, last_error: "boom", stripe_created_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-01T10:00:00Z", received_at: "2026-12-01T10:00:00Z" };

    it("un id que no es de evento de Stripe es la 404, antes de auditar y de tocar nada", async () => {
      st.client = fakeStripe().stripe;
      for (const bad of ["cus_1Pabcdefghij", "evt_corto", "evt_1Pabc defgh", "x"]) expect(isNotFound(await digestOf(actions.retryEventsAction(form({ event_id: bad })))), bad).toBe(true);
      expect(h.db.table("admin_audit_log")).toHaveLength(0);
      expect(h.db.calls).toEqual([]);
    });

    it("reprocesa UN evento aunque haya agotado los intentos automáticos, y lo audita con su id", async () => {
      h.db.seed("stripe_webhook_events", [failed, { ...failed, event_id: "evt_otroeventoxx", status: "failed" }]);
      const f = fakeStripe();
      st.client = f.stripe;
      const d = await digestOf(actions.retryEventsAction(form({ event_id: EVT })));
      // Stripe ya no conserva el evento (30 días) y es de suscripción: lo cubre la conciliación → caducado, no fallido.
      expect(d).toContain("r=reprocesado&n=1&ok=0&ko=0&x=1#desajustes");
      expect(f.mock.events.retrieve).toHaveBeenCalledTimes(1);
      expect(f.mock.events.retrieve).toHaveBeenCalledWith(EVT);
      expect(h.db.table("admin_audit_log")[0]).toMatchObject({ action: "billing.events_retry", target_id: EVT, admin_id: ADMIN, meta: { all: false } });
      expect(h.db.table("stripe_webhook_events").find((e) => e.event_id === EVT)).toMatchObject({ status: "processed" });
      expect(h.db.table("stripe_webhook_events").find((e) => e.event_id === "evt_otroeventoxx")).toMatchObject({ status: "failed" });
    });

    it("sin id reprocesa los pendientes y lo audita como «todos»; sin Stripe, aviso", async () => {
      h.db.seed("stripe_webhook_events", [failed]);
      st.client = null;
      expect(await digestOf(actions.retryEventsAction(form({})))).toContain("r=sin-stripe#desajustes");
      expect(h.db.table("admin_audit_log")[0]).toMatchObject({ action: "billing.events_retry", target_id: null, meta: { all: true } });
      expect(h.db.table("stripe_webhook_events")[0]).toMatchObject({ status: "failed" });
      st.client = fakeStripe().stripe;
      expect(await digestOf(actions.retryEventsAction(form({})))).toContain("r=reprocesado&n=1");
    });

    it("si no se puede escribir la auditoría, no se reprocesa nada", async () => {
      h.db.seed("stripe_webhook_events", [failed]);
      h.db.failing.add("admin_audit_log");
      const f = fakeStripe();
      st.client = f.stripe;
      await expect(actions.retryEventsAction(form({ event_id: EVT }))).rejects.toThrow(/auditor/);
      expect(f.mock.events.retrieve).not.toHaveBeenCalled();
    });
  });
});

describe("cortesías: cuentas que la base de datos rechaza (auditoría U8b)", () => {
  const ok = { email: "ana@example.org", plan_override: "empresa", note: "Piloto", expires: "2999-03-05" };
  const failWith = (message: string) =>
    h.db.on("admin_set_user_override", () => {
      throw new Error(message);
    });

  it("la propia cuenta, una cuenta de personal y un correo sin confirmar tienen su aviso, sin filtrar el mensaje de la base de datos", async () => {
    failWith("no se puede conceder una cortesía a tu propia cuenta");
    expect(await digestOf(actions.saveOverrideAction(form(ok)))).toContain("r=cortesia-propia#cortesias");
    failWith("no se puede conceder una cortesía a una cuenta de personal");
    expect(await digestOf(actions.saveOverrideAction(form(ok)))).toContain("r=cortesia-personal#cortesias");
    failWith("la cuenta no ha confirmado su correo");
    expect(await digestOf(actions.saveOverrideAction(form(ok)))).toContain("r=cortesia-sin-confirmar#cortesias");
  });

  it("un motivo hecho solo de caracteres invisibles se rechaza antes de llamar a la base de datos", async () => {
    expect(await digestOf(actions.saveOverrideAction(form({ ...ok, note: "​‍ ﻿" })))).toContain("r=motivo#cortesias");
    expect(await digestOf(actions.saveOverrideAction(form({ ...ok, plan_override: "free" })))).toContain("r=sin-efecto#cortesias");
    expect(h.db.calls).toEqual([]);
  });

  it("D3: importaciones al mes para Gratis sin nada más no tienen efecto (importar es de Control): aviso y ninguna llamada", async () => {
    expect(await digestOf(actions.saveOverrideAction(form({ ...ok, plan_override: "free", limit_importsPerMonth: "5" })))).toContain("r=importaciones-sin-efecto#cortesias");
    expect(await digestOf(actions.savePlanLimitsAction(form({ plan: "free", limit_importsPerMonth: "5" })))).toContain("r=importaciones-sin-efecto#plan-free");
    expect(h.db.calls).toEqual([]);
  });
});

describe("desajustes: resolver y descartar (auditoría U8b)", () => {
  const D = "33333333-3333-4333-8333-333333333333";
  const EVT = "evt_1Pabcdefghij";
  const ME = { p_admin: ADMIN, p_admin_email: "admin@example.test" };

  describe("resolveDiscrepancyAction", () => {
    it("llama a la función SQL con la identidad del administrador, el estado y el motivo limpio", async () => {
      h.db.on("admin_resolve_discrepancy", () => true);
      expect(await digestOf(actions.resolveDiscrepancyAction(form({ id: D, resolution: "ignored", reason: " ​ Reembolsado a mano " })))).toContain("r=desajuste-ignorado#desajustes");
      expect(await digestOf(actions.resolveDiscrepancyAction(form({ id: D, resolution: "repaired", reason: "Cancelada la segunda" })))).toContain("r=desajuste-resuelto#desajustes");
      expect(h.db.calls).toEqual([
        { rpc: "admin_resolve_discrepancy", args: { ...ME, p_id: D, p_status: "ignored", p_reason: "Reembolsado a mano" } },
        { rpc: "admin_resolve_discrepancy", args: { ...ME, p_id: D, p_status: "repaired", p_reason: "Cancelada la segunda" } },
      ]);
    });
    it("sin cambio (ya estaba resuelto) lo dice; un error de la base de datos sale como clave sin su mensaje", async () => {
      h.db.on("admin_resolve_discrepancy", () => false);
      expect(await digestOf(actions.resolveDiscrepancyAction(form({ id: D, resolution: "ignored", reason: "x" })))).toContain("r=desajuste-sin-cambio#desajustes");
      h.db.on("admin_resolve_discrepancy", () => {
        throw new Error("secret_table exploded");
      });
      const d = await digestOf(actions.resolveDiscrepancyAction(form({ id: D, resolution: "ignored", reason: "x" })));
      expect(d).toContain("r=error#desajustes");
      expect(d).not.toContain("secret_table");
    });
    it("id que no es uuid o estado fuera de la lista: 404; motivo vacío o invisible: aviso; nada llega a la base de datos", async () => {
      for (const bad of [{ id: "no-uuid", resolution: "ignored" }, { id: D, resolution: "open" }, { id: D, resolution: "deleted" }, { id: D, resolution: "" }, { id: "", resolution: "ignored" }]) {
        expect(isNotFound(await digestOf(actions.resolveDiscrepancyAction(form({ ...bad, reason: "x" })))), JSON.stringify(bad)).toBe(true);
      }
      for (const reason of ["", "   ", "​‍", "x".repeat(501)]) {
        expect(await digestOf(actions.resolveDiscrepancyAction(form({ id: D, resolution: "ignored", reason }))), JSON.stringify(reason)).toContain("r=motivo#desajustes");
      }
      expect(h.db.calls).toEqual([]);
    });
  });

  describe("discardEventAction", () => {
    it("descarta con la identidad del administrador y el motivo, sin tocar Stripe", async () => {
      h.db.on("admin_discard_event", () => true);
      const f = fakeStripe();
      st.client = f.stripe;
      expect(await digestOf(actions.discardEventAction(form({ event_id: EVT, reason: " Pago devuelto " })))).toContain("r=evento-descartado#desajustes");
      expect(h.db.calls).toEqual([{ rpc: "admin_discard_event", args: { ...ME, p_event_id: EVT, p_reason: "Pago devuelto" } }]);
      expect(f.mock.events.retrieve).not.toHaveBeenCalled();
    });
    it("un evento que ya no se puede descartar da «sin cambio»; un error, la clave «error»", async () => {
      h.db.on("admin_discard_event", () => false);
      expect(await digestOf(actions.discardEventAction(form({ event_id: EVT, reason: "x" })))).toContain("r=evento-sin-cambio#desajustes");
      h.db.on("admin_discard_event", () => {
        throw new Error("boom con datos");
      });
      const d = await digestOf(actions.discardEventAction(form({ event_id: EVT, reason: "x" })));
      expect(d).toContain("r=error#desajustes");
      expect(d).not.toContain("boom");
    });
    it("un id que no es de evento es la 404; motivo vacío o invisible, aviso; nada llega a la base de datos", async () => {
      for (const bad of ["", "cus_1Pabcdefghij", "evt_corto", "evt_1Pabc;drop"]) expect(isNotFound(await digestOf(actions.discardEventAction(form({ event_id: bad, reason: "x" })))), bad).toBe(true);
      for (const reason of ["", "​", "x".repeat(501)]) expect(await digestOf(actions.discardEventAction(form({ event_id: EVT, reason }))), JSON.stringify(reason)).toContain("r=motivo#desajustes");
      expect(h.db.calls).toEqual([]);
    });
  });
});

describe("reprocesar todos: no se queda en los antiguos (auditoría U8b)", () => {
  it("con 50 eventos antiguos imposibles de arreglar, el botón llega a un evento fallido nuevo", async () => {
    const old = Array.from({ length: 50 }, (_, i) => ({
      event_id: `evt_old${String(i).padStart(8, "0")}`, type: "checkout.session.completed", status: "failed", attempts: 8, last_error: "service_payment_amount_mismatch",
      stripe_created_at: `2026-11-01T00:${String(i).padStart(2, "0")}:00Z`, updated_at: "2026-11-01T00:00:00Z", received_at: "2026-11-01T00:00:00Z",
    }));
    const fresh = { event_id: "evt_newone12345678", type: "invoice.paid", status: "failed", attempts: 1, last_error: "x", stripe_created_at: "2026-12-05T10:00:00Z", updated_at: "2026-12-05T10:00:00Z", received_at: "2026-12-05T10:00:00Z" };
    h.db.seed("stripe_webhook_events", [...old, fresh]);
    const f = fakeStripe();
    st.client = f.stripe;
    await digestOf(actions.retryEventsAction(new FormData()));
    expect(f.mock.events.retrieve.mock.calls.map((c: unknown[]) => c[0])).toContain("evt_newone12345678");
  });
});

describe("comprobación en seco: lo que escribe de verdad (auditoría U8b)", () => {
  it("con una fila que cuadra: anota la última comprobación, cierra el desajuste que ya no difiere y toma el bloqueo; no corrige nada", async () => {
    const PERIOD_END = new Date(1_800_000_000 * 1000).toISOString();
    h.db.seed("subscriptions", [{ user_id: ID, plan: "control", status: "active", stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1", current_period_end: PERIOD_END, cancel_at_period_end: false, billing_interval: "month", reconciled_at: null }]);
    h.db.seed("billing_discrepancies", [{ id: "d-old", user_id: ID, stripe_customer_id: "cus_1", kind: "state_mismatch", detail: {}, status: "open", detected_at: "2026-12-01T00:00:00Z" }]);
    h.db.seed("billing_reconciliation_runs", [{ id: "run-old", status: "running", started_at: "2026-12-01T00:00:00Z" }]);
    st.client = fakeStripe({ subscriptions: { sub_1: subscriptionObj() } }).stripe;
    const d = await digestOf(actions.reconcileDryRunAction());
    expect(d).toContain("r=comprobado&n=1&d=0&e=0#desajustes");
    // Lo que escribe: marca de comprobación, desajuste resuelto, ejecución abandonada marcada y una ejecución nueva (el bloqueo).
    expect(h.db.table("subscriptions")[0].reconciled_at).not.toBeNull();
    expect(h.db.table("billing_discrepancies")[0].status).toBe("repaired");
    expect(h.db.table("billing_reconciliation_runs").find((r) => r.id === "run-old")).toMatchObject({ status: "error", error: "abandonada" });
    expect(h.db.table("billing_reconciliation_runs").some((r) => r.trigger === "admin" && r.repair === false)).toBe(true);
    // Lo que NO escribe: ni plan ni estado ni suscripción de Stripe.
    expect(h.db.table("subscriptions")[0]).toMatchObject({ plan: "control", status: "active", stripe_subscription_id: "sub_1" });
  });
});

describe("auditoría y datos personales", () => {
  const actionsSrc = readFileSync(path.resolve(import.meta.dirname, "../../src/app/admin/(panel)/planes/actions.ts"), "utf8");
  const pageSrc = readFileSync(path.resolve(import.meta.dirname, "../../src/app/admin/(panel)/planes/page.tsx"), "utf8");

  it("toda acción que registran las acciones y la página está en el catálogo de /admin/auditoria/", () => {
    const used = [...(actionsSrc + pageSrc).matchAll(/logAdmin\(admin, "([a-z][a-z0-9_.]*)"/g)].map((m) => m[1]);
    expect(used.sort()).toEqual(["billing.events_retry", "billing.reconcile", "plans.view"]);
    for (const a of used) expect(AUDIT_ACTIONS as readonly string[], a).toContain(a);
  });

  it("la nota de una cortesía no va a ningún registro de la aplicación ni a la auditoría de TypeScript", () => {
    expect(actionsSrc).not.toMatch(/console\.(log|error|warn)/);
    expect(actionsSrc).not.toMatch(/logAdmin\([^)]*note/);
  });
});
