/**
 * Etiqueta cerrada de los errores de eventos de Stripe (U8b, auditoría): ni se guarda ni se pinta un mensaje libre, que puede
 * llevar texto de Stripe o de Postgres con valores.
 */
import type Stripe from "stripe";
import { describe, expect, it, vi } from "vitest";
import { closedErrorCode, errorLabel } from "@/server/billing/error-code";
import { processStripeEvent } from "@/server/billing/events";
import { claimStripeEventHandler, FakeDb } from "./helpers/fake-supabase";
import { eventObj, fakeStripe, sessionObj } from "./helpers/fake-stripe";

vi.mock("server-only", () => ({}));

describe("closedErrorCode", () => {
  it("conserva las claves propias del código y el prefijo antes de «:»", () => {
    expect(closedErrorCode(new Error("service_payment_amount_mismatch"))).toBe("service_payment_amount_mismatch");
    expect(closedErrorCode(new Error("service_payment_not_pending:paid"))).toBe("service_payment_not_pending");
    expect(closedErrorCode(new Error('subscriptions update: duplicate key value violates unique constraint "x" (a@b.es)'))).toBe("subscriptions update");
  });
  it("añade el código de la excepción solo si tiene forma de código (Stripe o SQLSTATE)", () => {
    expect(closedErrorCode(Object.assign(new Error("subscriptions update: boom"), { code: "23505" }))).toBe("subscriptions update: 23505");
    expect(closedErrorCode(Object.assign(new Error("x"), { code: "resource_missing" }))).toBe("x: resource_missing");
    expect(closedErrorCode(Object.assign(new Error("x"), { code: "con espacios y datos: a@b.es" }))).toBe("x");
    expect(closedErrorCode(Object.assign(new Error("x"), { code: 42 }))).toBe("x");
  });
  it("un mensaje libre con datos (correo, comillas, texto largo) o algo que no es un Error es «error»", () => {
    expect(closedErrorCode(new Error("No such customer 'ana@example.org'"))).toBe("error");
    expect(closedErrorCode(new Error('"quoted" text'))).toBe("error");
    expect(closedErrorCode(new Error("a".repeat(61)))).toBe("error");
    expect(closedErrorCode(new Error(""))).toBe("error");
    expect(closedErrorCode("texto")).toBe("error");
    expect(closedErrorCode(null)).toBe("error");
  });
});

describe("errorLabel (lo que se pinta)", () => {
  it("vacío para nada; etiqueta (y código) para un valor cerrado", () => {
    expect(errorLabel(null)).toBe("");
    expect(errorLabel("")).toBe("");
    expect(errorLabel("service_payment_amount_mismatch")).toBe("service_payment_amount_mismatch");
    expect(errorLabel("subscriptions update: 23505")).toBe("subscriptions update · 23505");
    expect(errorLabel("discarded_by_admin")).toBe("discarded_by_admin");
    expect(errorLabel("expired in Stripe and not covered by the reconciliation: review by hand")).toBe("expired in Stripe and not covered by the reconciliation");
  });
  it("una fila antigua con un mensaje libre nunca se enseña tal cual", () => {
    for (const raw of ["connection refused: password=hunter2", "No such customer 'ana@example.org'", "<script>alert(1)</script>", "x".repeat(500), 'duplicate key "abc"']) {
      const out = errorLabel(raw);
      expect(out, raw).not.toContain("hunter2");
      expect(out, raw).not.toContain("@");
      expect(out, raw).not.toContain("<");
      expect(out.length, raw).toBeLessThanOrEqual(70);
    }
    expect(errorLabel("<script>alert(1)</script>")).toBe("error");
  });
});

describe("processStripeEvent guarda un código cerrado", () => {
  it("un fallo con un mensaje que lleva datos queda como etiqueta, sin el texto", async () => {
    const db = new FakeDb().on("claim_stripe_event", claimStripeEventHandler());
    const f = fakeStripe();
    // Falla la lectura de la tabla: el mensaje de la base de datos (con datos) se envuelve en «service_payments lookup: …».
    db.failing.add("service_payments");
    const session = sessionObj({ metadata: { ecc_service_payment_id: "11111111-1111-4111-8111-111111111111" } });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const r = await processStripeEvent({ stripe: f.stripe, db: db as never }, eventObj("checkout.session.completed", session) as Stripe.Event);
    expect(r.outcome).toBe("failed");
    const row = db.table("stripe_webhook_events")[0];
    expect(row.status).toBe("failed");
    expect(row.last_error).toBe("service_payments lookup");
    expect(String(row.last_error)).not.toContain("tabla no disponible");
  });
});
