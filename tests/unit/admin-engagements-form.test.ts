/**
 * Formularios de /admin/gestion/ (CONTROL-INCLUDED, D-081): módulo puro. Cada caso sale de un requisito: lo que llega del
 * navegador no cuela un alcance fuera de la lista, un país mal escrito, una fecha imposible ni un cambio de estado sin motivo, y
 * `includes_app` es siempre un booleano explícito (una casilla sin marcar es «no», nunca «sin decir»).
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  ENGAGEMENT_SCOPES,
  ENGAGEMENT_STATUSES,
  NEXT_STATUSES,
  RESULT_MESSAGES,
  escapeLike,
  parseCompanyQuery,
  parseCountries,
  parseCreateForm,
  parseDate,
  parseEditForm,
  parseNames,
  parseTransitionForm,
} from "@/server/admin/engagements-form";
import { engagementReason } from "@/server/admin/engagements";

const ENTITY = "11111111-1111-4111-8111-111111111111";
const form = (entries: [string, string][]) => {
  const f = new FormData();
  for (const [k, v] of entries) f.append(k, v);
  return f;
};

describe("parseCreateForm", () => {
  const base: [string, string][] = [["entity_id", ENTITY], ["scopes", "oss-returns"], ["mode", "direct"], ["countries", "de, fr"], ["collaborator_names", ""]];

  it("una casilla sin marcar es includes_app = false; marcada, true", () => {
    const off = parseCreateForm(form(base));
    expect(off).toMatchObject({ ok: true, value: { includesApp: false, countries: ["DE", "FR"], scopes: ["oss-returns"] } });
    const on = parseCreateForm(form([...base, ["includes_app", "on"]]));
    expect(on).toMatchObject({ ok: true, value: { includesApp: true } });
  });

  it("rechaza empresa que no es uuid, alcance fuera de la lista o repetido, modo desconocido y sin alcance", () => {
    expect(parseCreateForm(form(base.map(([k, v]) => (k === "entity_id" ? [k, "no-uuid"] : [k, v]))))).toEqual({ ok: false, error: "empresa" });
    expect(parseCreateForm(form([...base.filter(([k]) => k !== "scopes"), ["scopes", "hackear"]]))).toEqual({ ok: false, error: "alcance" });
    expect(parseCreateForm(form([...base, ["scopes", "oss-returns"]]))).toEqual({ ok: false, error: "alcance" });
    expect(parseCreateForm(form(base.filter(([k]) => k !== "scopes")))).toEqual({ ok: false, error: "alcance" });
    expect(parseCreateForm(form(base.map(([k, v]) => (k === "mode" ? [k, "otro"] : [k, v]))))).toEqual({ ok: false, error: "modo" });
  });

  it("con colaborador o mixto exige al menos un nombre; un nombre por línea", () => {
    const collab = base.map(([k, v]) => (k === "mode" ? [k, "collaborator"] : [k, v])) as [string, string][];
    expect(parseCreateForm(form(collab))).toEqual({ ok: false, error: "colaboradores" });
    const named = collab.map(([k, v]) => (k === "collaborator_names" ? [k, "Fiscalis Partners SL\n\n  Otra SL "] : [k, v])) as [string, string][];
    expect(parseCreateForm(form(named))).toMatchObject({ ok: true, value: { collaboratorNames: ["Fiscalis Partners SL", "Otra SL"] } });
  });

  it("los alcances permitidos son los de la base de datos (26 y sin duplicados)", () => {
    expect(new Set(ENGAGEMENT_SCOPES).size).toBe(ENGAGEMENT_SCOPES.length);
    expect(ENGAGEMENT_SCOPES).toHaveLength(26);
    for (const s of ["fiscal-representation", "gpsr-responsible-person", "epr-authorised-rep", "legal", "other"]) expect(ENGAGEMENT_SCOPES).toContain(s);
  });
});

describe("países, nombres y fechas", () => {
  it("países ISO en mayúsculas, sin repetir, máximo 30", () => {
    expect(parseCountries("")).toEqual({ ok: true, value: [] });
    expect(parseCountries("de;fr it")).toEqual({ ok: true, value: ["DE", "FR", "IT"] });
    expect(parseCountries("DE, de")).toEqual({ ok: false, error: "paises" });
    expect(parseCountries("DEU")).toEqual({ ok: false, error: "paises" });
    expect(parseCountries("D1")).toEqual({ ok: false, error: "paises" });
    expect(parseCountries(Array.from({ length: 31 }, (_, i) => `${String.fromCharCode(65 + Math.floor(i / 26))}${String.fromCharCode(65 + (i % 26))}`).join(","))).toEqual({ ok: false, error: "paises" });
  });
  it("nombres: máximo 10 y 160 caracteres", () => {
    expect(parseNames(Array.from({ length: 11 }, (_, i) => `N${i}`).join("\n"))).toEqual({ ok: false, error: "colaboradores" });
    expect(parseNames("x".repeat(161))).toEqual({ ok: false, error: "colaboradores" });
    expect(parseNames("x".repeat(160))).toEqual({ ok: true, value: ["x".repeat(160)] });
  });
  it("fechas AAAA-MM-DD reales; vacío = sin fecha", () => {
    expect(parseDate("")).toEqual({ ok: true, value: null });
    expect(parseDate(" 2026-12-01 ")).toEqual({ ok: true, value: "2026-12-01" });
    for (const bad of ["2026-02-30", "2026-13-01", "01/12/2026", "2026-1-1", "hoy"]) expect(parseDate(bad), bad).toEqual({ ok: false, error: "fecha" });
  });
});

describe("parseEditForm", () => {
  const NOW = new Date("2026-12-06T10:00:00Z");
  it("sin campos `*_was` (otro cliente del formulario) includes_app y las fechas van siempre, como valor explícito, aunque la casilla no llegue", () => {
    expect(parseEditForm(form([["starts_on", ""], ["ends_on", ""]]), NOW)).toEqual({ ok: true, value: { includes_app: false, starts_on: null, ends_on: null } });
    expect(parseEditForm(form([["includes_app", "on"], ["starts_on", "2026-12-01"], ["ends_on", "2027-12-01"]]), NOW)).toEqual({ ok: true, value: { includes_app: true, starts_on: "2026-12-01", ends_on: "2027-12-01" } });
  });
  it("con los campos `*_was` (la ficha real): includes_app y las fechas solo van si cambian; sin cambios el parche queda vacío", () => {
    const was: [string, string][] = [["includes_app_was", "0"], ["starts_on_was", "2026-12-01"], ["ends_on_was", ""]];
    expect(parseEditForm(form([...was, ["starts_on", "2026-12-01"], ["ends_on", ""]]), NOW)).toEqual({ ok: true, value: {} });
    expect(parseEditForm(form([...was, ["includes_app", "on"], ["starts_on", "2026-12-01"], ["ends_on", ""]]), NOW)).toEqual({ ok: true, value: { includes_app: true } });
    expect(parseEditForm(form([["includes_app_was", "1"], ["starts_on_was", ""], ["ends_on_was", ""], ["starts_on", ""], ["ends_on", ""]]), NOW)).toEqual({ ok: true, value: { includes_app: false } });
    expect(parseEditForm(form([...was, ["starts_on", "2026-12-02"], ["ends_on", "2027-01-01"]]), NOW)).toEqual({ ok: true, value: { starts_on: "2026-12-02", ends_on: "2027-01-01" } });
    // Una fecha anterior ilegible no oculta un cambio: se envía.
    expect(parseEditForm(form([["includes_app_was", "0"], ["starts_on_was", "basura"], ["ends_on_was", ""], ["starts_on", "2026-12-01"], ["ends_on", ""]]), NOW)).toEqual({ ok: true, value: { starts_on: "2026-12-01" } });
  });
  it("el fin no puede ser anterior al inicio", () => {
    expect(parseEditForm(form([["starts_on", "2026-12-05"], ["ends_on", "2026-12-01"]]), NOW)).toEqual({ ok: false, error: "fecha" });
  });
  it("un hito solo se envía si cambia: marcar fija la hora, desmarcar la borra, sin cambio no toca nada", () => {
    const r = parseEditForm(form([["conflict", "on"], ["conflict_was", "0"], ["kyc", "on"], ["kyc_was", "1"], ["letter_was", "1"], ["mandate_was", "0"]]), NOW);
    expect(r).toMatchObject({ ok: true, value: { conflict_checked_at: NOW.toISOString(), engagement_letter_signed_at: null } });
    if (r.ok) {
      expect(r.value).not.toHaveProperty("kyc_completed_at");
      expect(r.value).not.toHaveProperty("mandate_signed_at");
    }
  });
});

describe("parseTransitionForm y ciclo", () => {
  it("terminar exige motivo; el resto no", () => {
    expect(parseTransitionForm(form([["id", ENTITY], ["to", "ended"]]))).toEqual({ ok: false, error: "motivo" });
    expect(parseTransitionForm(form([["id", ENTITY], ["to", "ended"], ["end_reason", "completed"]]))).toEqual({ ok: true, value: { id: ENTITY, to: "ended", endReason: "completed" } });
    expect(parseTransitionForm(form([["id", ENTITY], ["to", "suspended"], ["end_reason", "completed"]]))).toEqual({ ok: true, value: { id: ENTITY, to: "suspended", endReason: null } });
    expect(parseTransitionForm(form([["id", ENTITY], ["to", "borrado"]]))).toEqual({ ok: false, error: "estado" });
    expect(parseTransitionForm(form([["id", "x"], ["to", "active"]]))).toEqual({ ok: false, error: "id" });
  });
  it("las transiciones espejo de la función SQL: de un estado cerrado no se sale", () => {
    expect(NEXT_STATUSES.active).toEqual(["suspended", "ended"]);
    for (const s of ["ended", "declined", "cancelled"] as const) expect(NEXT_STATUSES[s]).toEqual([]);
    expect(Object.keys(NEXT_STATUSES).sort()).toEqual([...ENGAGEMENT_STATUSES].sort());
  });
});

describe("búsqueda de empresa", () => {
  it("de 3 a 100 caracteres, sin controles ni espacios repetidos", () => {
    expect(parseCompanyQuery("  Nord   licht ")).toBe("Nord licht");
    expect(parseCompanyQuery("ab")).toBeNull();
    expect(parseCompanyQuery("x".repeat(101))).toBeNull();
    expect(parseCompanyQuery(undefined)).toBeNull();
    expect(parseCompanyQuery(["Nordlicht", "otro"])).toBe("Nordlicht");
    expect(parseCompanyQuery("a\u0000\nb c")).toBe("a b c");
  });
  it("quita `*` (comodín de PostgREST en ilike): «***» no es una búsqueda y «Nord*licht» se busca como «Nord licht»", () => {
    expect(parseCompanyQuery("***")).toBeNull();
    expect(parseCompanyQuery("*a*")).toBeNull();
    expect(parseCompanyQuery("Nord*licht")).toBe("Nord licht");
    expect(parseCompanyQuery("*Nordlicht*")).toBe("Nordlicht");
  });
  it("escapa los comodines de LIKE", () => {
    expect(escapeLike("100%_a\\b")).toBe("100\\%\\_a\\\\b");
  });
});

describe("engagementReason", () => {
  it("traduce las excepciones SQL a claves cerradas con aviso propio y deja las desconocidas en «error»", () => {
    for (const [msg, key] of [
      ["engagement_closed", "cerrado"],
      ["engagement_transition_invalid", "transicion"],
      ["engagement_end_reason_required", "motivo"],
      ['violates check constraint "eng_acceptance"', "aceptacion"],
      ["engagement_mandate_required", "mandato"],
      ["engagement_capability_not_confirmed", "capacidad"],
      ["engagement_has_ecc_registrations", "registros"],
      ["algo raro con datos personales ana@example.com", "error"],
    ] as const) {
      expect(engagementReason(msg), msg).toBe(key);
      expect(Object.hasOwn(RESULT_MESSAGES, key), key).toBe(true);
    }
  });
});
