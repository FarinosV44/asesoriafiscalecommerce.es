/**
 * Fases del alta (D-093), parte pura: el orden de las siete fases, qué transiciones admite cada una, la fase actual (aria-current), la nota y la
 * fecha. La base de datos impone lo mismo (tests/unit/registration-tracker-migration.test.ts); aquí se prueba la copia en TypeScript que usa el panel.
 */
import { describe, expect, it } from "vitest";
import { trackerCopy, PHASE_LABEL_ES } from "@/content/platform/registration-tracker-copy";
import { checkTransition, currentPhase, fullMap, isIsoDay, NA_PHASES, NOTE_MAX, parseNote, PHASES, type PhaseMap } from "@/lib/registration/phases";

const TODAY = "2026-12-08";
const done = (on = "2026-12-01") => ({ status: "done" as const, on, note: null });
const na = { status: "not_applicable" as const, on: null, note: null };

describe("lista y orden", () => {
  it("son las siete fases del encargo, en el orden pedido", () => {
    expect([...PHASES]).toEqual(["documents_received", "nif_provisional", "nif_definitive", "vat_registration", "roi_requested", "vies_active", "ready_for_stock"]);
  });

  it("cada fase tiene nombre y ayuda en inglés y en español, y el panel usa los mismos nombres", () => {
    for (const lang of ["en", "es"] as const) {
      const c = trackerCopy(lang);
      for (const p of PHASES) {
        expect(c.phases[p].label.length, `${lang}/${p}`).toBeGreaterThan(3);
        expect(c.phases[p].hint.length, `${lang}/${p}`).toBeGreaterThan(10);
      }
    }
    for (const p of PHASES) expect(PHASE_LABEL_ES[p]).toBe(trackerCopy("es").phases[p].label);
  });

  it("solo el ROI lleva plazo legal, con su artículo, y en los dos idiomas", () => {
    for (const lang of ["en", "es"] as const) {
      const notes = trackerCopy(lang).legalNotes;
      expect(Object.keys(notes)).toEqual(["roi_requested"]);
      expect(notes.roi_requested?.cite).toMatch(/25\.1/);
      expect(notes.roi_requested?.cite).toMatch(/1065\/2007/);
      expect(notes.roi_requested?.text).toMatch(/three months|tres meses/);
    }
  });
});

describe("transiciones", () => {
  it("la primera fase se completa sin nada antes; las demás exigen todas las anteriores hechas o «no aplica»", () => {
    expect(checkTransition({}, "documents_received", "done", "2026-12-01", TODAY)).toBeNull();
    expect(checkTransition({}, "nif_provisional", "done", "2026-12-01", TODAY)).toBe("order");
    expect(checkTransition({ documents_received: done() }, "nif_provisional", "done", "2026-12-02", TODAY)).toBeNull();
    // «No aplica» de las del medio deja pasar a la siguiente (empresa de la UE con NIF español).
    const eu: PhaseMap = { documents_received: done(), nif_provisional: na, nif_definitive: na, vat_registration: na };
    expect(checkTransition(eu, "roi_requested", "done", TODAY, TODAY)).toBeNull();
    expect(checkTransition(eu, "vies_active", "done", TODAY, TODAY)).toBe("order");
    expect(checkTransition({ ...eu, roi_requested: done(), vies_active: done() }, "ready_for_stock", "done", TODAY, TODAY)).toBeNull();
  });

  it("recorre las siete fases una a una, en orden, y ninguna se salta", () => {
    const state: PhaseMap = {};
    PHASES.forEach((p, i) => {
      for (const later of PHASES.slice(i + 1)) expect(checkTransition(state, later, "done", TODAY, TODAY), `${later} antes de ${p}`).toBe("order");
      expect(currentPhase(state)).toBe(p);
      expect(checkTransition(state, p, "done", TODAY, TODAY)).toBeNull();
      state[p] = done(TODAY);
    });
    expect(currentPhase(state)).toBeNull();
  });

  it("«hecha» exige fecha real, no futura y posterior a 2000", () => {
    for (const bad of [null, "", "2026-13-01", "2026-02-30", "08/12/2026", "2026-12-09", "1999-12-31"]) expect(checkTransition({}, "documents_received", "done", bad, TODAY), String(bad)).toBe("date");
    expect(checkTransition({}, "documents_received", "done", TODAY, TODAY)).toBeNull();
  });

  it("«no aplica» solo en NIF provisional, NIF definitivo, alta en IVA y ROI", () => {
    expect([...NA_PHASES]).toEqual(["nif_provisional", "nif_definitive", "vat_registration", "roi_requested"]);
    for (const p of PHASES) {
      const state: PhaseMap = Object.fromEntries(PHASES.slice(0, PHASES.indexOf(p)).map((q) => [q, done()]));
      expect(checkTransition(state, p, "not_applicable", null, TODAY), p).toBe(NA_PHASES.includes(p) ? null : "na");
    }
  });

  it("una fase solo se reabre si ninguna posterior está hecha ni «no aplica»", () => {
    const state: PhaseMap = { documents_received: done(), nif_provisional: done(), nif_definitive: na };
    expect(checkTransition(state, "documents_received", "pending", null, TODAY)).toBe("reopen");
    expect(checkTransition(state, "nif_provisional", "pending", null, TODAY)).toBe("reopen");
    expect(checkTransition(state, "nif_definitive", "pending", null, TODAY)).toBeNull();
    expect(checkTransition({ documents_received: done() }, "documents_received", "pending", null, TODAY)).toBeNull();
  });

  it("fase o estado desconocidos son «invalid»", () => {
    // @ts-expect-error entrada no válida a propósito
    expect(checkTransition({}, "nada", "done", TODAY, TODAY)).toBe("invalid");
    // @ts-expect-error entrada no válida a propósito
    expect(checkTransition({}, "documents_received", "en_curso", null, TODAY)).toBe("invalid");
  });
});

describe("fase actual (aria-current) y mapa completo", () => {
  it("es la primera que no está hecha ni «no aplica»", () => {
    expect(currentPhase({})).toBe("documents_received");
    expect(currentPhase({ documents_received: done() })).toBe("nif_provisional");
    expect(currentPhase({ documents_received: done(), nif_provisional: na, nif_definitive: na })).toBe("vat_registration");
  });

  it("lo que falta es «pendiente», sin fecha ni nota", () => {
    const m = fullMap({ documents_received: done("2026-12-01") });
    expect(m.documents_received.on).toBe("2026-12-01");
    expect(m.ready_for_stock).toEqual({ status: "pending", on: null, note: null });
    expect(Object.keys(m)).toEqual([...PHASES]);
  });
});

describe("nota y fecha", () => {
  it("la nota se recorta; vacía es null; una línea; hasta el tope; sin controles ni marcas de dirección", () => {
    expect(parseNote("  hola ")).toBe("hola");
    expect(parseNote("   ")).toBeNull();
    expect(parseNote(null)).toBeNull();
    expect(parseNote("a".repeat(NOTE_MAX))).toHaveLength(NOTE_MAX);
    expect(parseNote("a".repeat(NOTE_MAX + 1))).toBeUndefined();
    expect(parseNote("uno\ndos")).toBeUndefined();
    expect(parseNote(`a${String.fromCharCode(0x202e)}b`)).toBeUndefined();
    expect(parseNote(`a${String.fromCharCode(0x2028)}b`)).toBeUndefined();
    expect(parseNote(42)).toBeUndefined();
  });

  it("isIsoDay rechaza fechas imposibles", () => {
    expect(isIsoDay("2026-12-08")).toBe(true);
    expect(isIsoDay("2024-02-29")).toBe(true);
    expect(isIsoDay("2026-02-29")).toBe(false);
    expect(isIsoDay("2026-12-8")).toBe(false);
    expect(isIsoDay(20261208)).toBe(false);
  });
});
