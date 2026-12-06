/**
 * Validación de los formularios de /admin/planes/ (U8b): módulo puro, sin Next ni Supabase. Cada caso derivado de un requisito:
 * lo que llega del navegador no puede colar un límite fuera de rango, un plan que no existe, una cortesía sin motivo ni una
 * caducidad pasada.
 */
import { describe, expect, it } from "vitest";
import { LIMIT_KEYS } from "@/content/plan-limits";
import { EVENT_ID, endOfDayMadrid, importsOnlyWithoutEffect, parseExpiry, parseLimitField, parseLimitsForm, parseOverrideForm, parseReason, PartialLimitsSchema, todayMadrid } from "@/server/admin/plans-form";

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const NOW = new Date("2026-12-05T10:00:00Z");

describe("parseLimitField", () => {
  it("vacío usa el valor del plan; «sin» solo donde la base admite null", () => {
    expect(parseLimitField("entities", "")).toEqual({ ok: true, value: undefined });
    expect(parseLimitField("entities", " Sin ")).toEqual({ ok: true, value: null });
    expect(parseLimitField("seats", "ilimitado")).toEqual({ ok: true, value: null });
    expect(parseLimitField("storageMb", "sin")).toEqual({ ok: false, error: "limite" });
    expect(parseLimitField("importsPerMonth", "∞")).toEqual({ ok: false, error: "limite" });
  });
  it("enteros de 0 a 10.000.000; nada de decimales, signos, notación científica ni texto", () => {
    expect(parseLimitField("storageMb", "0")).toEqual({ ok: true, value: 0 });
    expect(parseLimitField("storageMb", "10000000")).toEqual({ ok: true, value: 10_000_000 });
    for (const bad of ["10000001", "-1", "1.5", "1,5", "1e3", "0x10", "12 34", "abc", "123456789"]) expect(parseLimitField("storageMb", bad), bad).toEqual({ ok: false, error: "limite" });
  });
});

describe("parseLimitsForm", () => {
  it("solo incluye los campos rellenados y entiende la casilla de la API privada", () => {
    const r = parseLimitsForm(form({ limit_entities: "5", limit_seats: "sin", limit_storageMb: "", limit_importsPerMonth: "40", apiPrivate: "on" }));
    expect(r).toEqual({ ok: true, limits: { entities: 5, seats: null, importsPerMonth: 40, apiPrivate: true } });
    expect(parseLimitsForm(form({ apiPrivate: "off" }))).toEqual({ ok: true, limits: { apiPrivate: false } });
    expect(parseLimitsForm(form({}))).toEqual({ ok: true, limits: {} });
  });
  it("un valor inválido en cualquier campo lo rechaza todo", () => {
    expect(parseLimitsForm(form({ limit_entities: "3", limit_storageMb: "x" }))).toEqual({ ok: false, error: "limite" });
    expect(parseLimitsForm(form({ apiPrivate: "quizá" }))).toEqual({ ok: false, error: "limite" });
  });
  it("ignora campos desconocidos (no se cuelan claves que la base no admite)", () => {
    const r = parseLimitsForm(form({ limit_entities: "1", limit_mcpCalls: "9", isAdmin: "true" }));
    expect(r).toEqual({ ok: true, limits: { entities: 1 } });
  });
  it("el esquema coincide con las claves de PlanLimits y es estricto", () => {
    expect(Object.keys(PartialLimitsSchema.shape).sort()).toEqual([...LIMIT_KEYS].sort());
    expect(PartialLimitsSchema.safeParse({ entities: 1, extra: 2 }).success).toBe(false);
    expect(PartialLimitsSchema.safeParse({ storageMb: null }).success).toBe(false);
    expect(PartialLimitsSchema.safeParse({ seats: null }).success).toBe(true);
  });
});

describe("caducidad en hora de Madrid", () => {
  it("fin de día con el desfase de invierno y de verano", () => {
    expect(endOfDayMadrid("2026-12-31")).toBe("2026-12-31T22:59:59.000Z");
    expect(endOfDayMadrid("2027-07-15")).toBe("2027-07-15T21:59:59.000Z");
    // Días del cambio de hora (último domingo de marzo y de octubre).
    expect(endOfDayMadrid("2027-03-28")).toBe("2027-03-28T21:59:59.000Z");
    expect(endOfDayMadrid("2026-10-25")).toBe("2026-10-25T22:59:59.000Z");
  });
  it("fechas imposibles o mal formadas no son fecha", () => {
    for (const bad of ["2026-02-30", "2026-13-01", "2026-12-5", "05/12/2026", "", "2026-12-05T10:00", "x"]) expect(endOfDayMadrid(bad), bad).toBeNull();
  });
  it("vacío = sin caducidad; hoy vale, ayer no", () => {
    expect(parseExpiry("", NOW)).toEqual({ ok: true, iso: null });
    expect(parseExpiry("2026-12-05", NOW)).toEqual({ ok: true, iso: "2026-12-05T22:59:59.000Z" });
    expect(parseExpiry("2026-12-04", NOW)).toEqual({ ok: false, error: "fecha" });
    expect(parseExpiry("basura", NOW)).toEqual({ ok: false, error: "fecha" });
  });
});

describe("parseOverrideForm (cortesía por usuario)", () => {
  const ok = { email: "  Ana@Example.ORG ", plan_override: "control", note: "  Piloto de 3 meses  ", expires: "2027-03-05" };

  it("normaliza el correo, recorta el motivo y devuelve plan y caducidad", () => {
    const r = parseOverrideForm(form(ok), NOW);
    expect(r).toEqual({ ok: true, value: { email: "ana@example.org", planOverride: "control", limits: {}, expiresAt: "2027-03-05T22:59:59.000Z", note: "Piloto de 3 meses" } });
  });
  it("acepta solo límites sin plan, y una cortesía sin caducidad", () => {
    const r = parseOverrideForm(form({ email: "a@b.es", plan_override: "", note: "x", limit_entities: "4" }), NOW);
    expect(r).toEqual({ ok: true, value: { email: "a@b.es", planOverride: null, limits: { entities: 4 }, expiresAt: null, note: "x" } });
  });
  it("el motivo es obligatorio y acotado a 500 caracteres", () => {
    expect(parseOverrideForm(form({ ...ok, note: "   " }), NOW)).toEqual({ ok: false, error: "motivo" });
    expect(parseOverrideForm(form({ ...ok, note: "x".repeat(501) }), NOW)).toEqual({ ok: false, error: "motivo" });
    expect(parseOverrideForm(form({ ...ok, note: "x".repeat(500) }), NOW).ok).toBe(true);
  });
  it("correo inválido, plan inexistente, límite inválido y fecha pasada", () => {
    expect(parseOverrideForm(form({ ...ok, email: "no-es-correo" }), NOW)).toEqual({ ok: false, error: "correo" });
    expect(parseOverrideForm(form({ ...ok, email: `${"a".repeat(320)}@x.es` }), NOW)).toEqual({ ok: false, error: "correo" });
    expect(parseOverrideForm(form({ ...ok, plan_override: "gestion" }), NOW)).toEqual({ ok: false, error: "plan" });
    expect(parseOverrideForm(form({ ...ok, plan_override: "superadmin" }), NOW)).toEqual({ ok: false, error: "plan" });
    expect(parseOverrideForm(form({ ...ok, limit_seats: "-3" }), NOW)).toEqual({ ok: false, error: "limite" });
    expect(parseOverrideForm(form({ ...ok, expires: "2026-01-01" }), NOW)).toEqual({ ok: false, error: "fecha" });
  });
  it("una cortesía sin plan ni límites no hace nada y se rechaza", () => {
    expect(parseOverrideForm(form({ email: "a@b.es", plan_override: "", note: "x" }), NOW)).toEqual({ ok: false, error: "sin-efecto" });
  });
});

describe("auditoría U8b: motivo, cortesía sin efecto y fecha de Madrid", () => {
  const ok = { email: "ana@example.org", plan_override: "control", note: "x" };

  it("un motivo hecho solo de caracteres invisibles o de espacios especiales está vacío", () => {
    for (const invisible of ["​", "​‍⁠﻿", " ​  ", "‮", "­"]) {
      expect(parseOverrideForm(form({ ...ok, note: invisible }), NOW), JSON.stringify(invisible)).toEqual({ ok: false, error: "motivo" });
      expect(parseReason(invisible), JSON.stringify(invisible)).toEqual({ ok: false, error: "motivo" });
    }
  });
  it("el motivo se guarda sin invisibles ni espacios en los extremos y con tope de 500 caracteres ya limpios", () => {
    expect(parseReason("​  Piloto‍ de tres meses ﻿")).toEqual({ ok: true, reason: "Piloto de tres meses" });
    expect(parseReason("x".repeat(500)).ok).toBe(true);
    expect(parseReason("x".repeat(501))).toEqual({ ok: false, error: "motivo" });
    expect(parseReason(`${"​".repeat(300)}${"x".repeat(500)}`).ok).toBe(true);
    expect(parseReason(null)).toEqual({ ok: false, error: "motivo" });
  });
  it("conceder «Gratis» sin límites no hace nada (Gratis no sube a nadie): se rechaza; con límites propios sí vale", () => {
    expect(parseOverrideForm(form({ ...ok, plan_override: "free" }), NOW)).toEqual({ ok: false, error: "sin-efecto" });
    expect(parseOverrideForm(form({ ...ok, plan_override: "free", limit_entities: "3" }), NOW).ok).toBe(true);
    expect(parseOverrideForm(form({ ...ok, plan_override: "control" }), NOW).ok).toBe(true);
  });
  it("D3: dar a «Gratis» solo importaciones al mes no tiene efecto (importar es de Control): se rechaza con su aviso", () => {
    expect(parseOverrideForm(form({ ...ok, plan_override: "free", limit_importsPerMonth: "5" }), NOW)).toEqual({ ok: false, error: "importaciones-sin-efecto" });
    expect(parseOverrideForm(form({ ...ok, plan_override: "free", limit_importsPerMonth: "5", limit_storageMb: "500" }), NOW).ok).toBe(true);
    expect(parseOverrideForm(form({ ...ok, plan_override: "control", limit_importsPerMonth: "5" }), NOW).ok).toBe(true);
    // Sin plan concedido, el plan efectivo depende de la cuenta (puede pagar Control): no se puede decidir aquí.
    expect(parseOverrideForm(form({ ...ok, plan_override: "", limit_importsPerMonth: "5" }), NOW).ok).toBe(true);
    expect(importsOnlyWithoutEffect("free", { importsPerMonth: 5 })).toBe(true);
    expect(importsOnlyWithoutEffect("free", { importsPerMonth: 5, seats: 2 })).toBe(false);
    expect(importsOnlyWithoutEffect("control", { importsPerMonth: 5 })).toBe(false);
    expect(importsOnlyWithoutEffect(null, { importsPerMonth: 5 })).toBe(false);
  });
  it("el mínimo del selector de fecha es el día de HOY EN MADRID, no el de UTC", () => {
    expect(todayMadrid(new Date("2026-12-05T23:30:00Z"))).toBe("2026-12-06");
    expect(todayMadrid(new Date("2026-12-05T10:00:00Z"))).toBe("2026-12-05");
    expect(todayMadrid(new Date("2027-07-15T22:30:00Z"))).toBe("2027-07-16");
    // Coherente con parseExpiry: el día que ofrece el selector es aceptado.
    const now = new Date("2026-12-05T23:30:00Z");
    expect(parseExpiry(todayMadrid(now), now).ok).toBe(true);
    expect(parseExpiry("2026-12-05", now)).toEqual({ ok: false, error: "fecha" });
  });
});

describe("EVENT_ID", () => {
  it("solo identificadores de evento de Stripe", () => {
    expect(EVENT_ID.test("evt_1Pabcdefghij")).toBe(true);
    for (const bad of ["evt_", "evt_corto", "cus_1Pabcdefghij", "evt_1Pabc defgh", "evt_1Pabc;drop", "x".repeat(10)]) expect(EVENT_ID.test(bad), bad).toBe(false);
  });
});
