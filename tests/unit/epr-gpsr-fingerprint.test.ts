import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EPR_PERIODS, EPR_SUMMARY_VERSION, eprSummaryTexts, summariseEpr, type EprPeriodicity, type EprQuantityInput, type EprRegistrationInput } from "@/rules/epr-summary";
import { GPSR_CHECKLIST_VERSION, gpsrChecklist, gpsrChecklistTexts, PRODUCT_CATEGORIES, type ProductInput } from "@/rules/gpsr-checklist";
import { EPR_STREAMS, REGISTRATION_STATUSES } from "@/rules/registrations";

/**
 * Huella del criterio y de los textos de `epr-summary.ts` y `gpsr-checklist.ts`. Si cambia cualquier resultado o texto y la
 * versión (EPR_SUMMARY_VERSION, GPSR_CHECKLIST_VERSION) sigue igual, esta prueba falla: hay que subir la versión, anotar el
 * cambio en docs/LEGAL-REVIEW.md y regenerar:
 *
 *   UPDATE_EPR_GPSR_FINGERPRINT=1 npx vitest run tests/unit/epr-gpsr-fingerprint.test.ts
 *
 * La regeneración se niega a escribir si la versión no ha cambiado.
 */
const FIXTURE = path.join(import.meta.dirname, "fixtures", "epr-gpsr.fingerprint.json");
const h = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex").slice(0, 16);
type Saved = { epr: { version: string; hash: string }; gpsr: { version: string; hash: string } };

function eprScenarios() {
  const out: unknown[] = [];
  const regs = (status: (typeof REGISTRATION_STATUSES)[number], valid_until: string | null): EprRegistrationInput[] =>
    EPR_STREAMS.map((stream) => ({ id: `r-${stream}`, country: "ES", kind: "epr", stream, status, valid_until }));
  const q = (period: (typeof EPR_PERIODS)[number], over: Partial<EprQuantityInput> = {}): EprQuantityInput => ({ country: "ES", stream: "packaging", category: "paper", year: 2026, period, unit: "kg", quantity: 12.5, ...over });
  for (const lang of ["en", "es"] as const)
    for (const status of REGISTRATION_STATUSES)
      for (const valid_until of [null, "2026-12-04", "2026-12-05"])
        out.push(summariseEpr({ registrations: regs(status, valid_until), quantities: [q("Q1"), q("Q3"), q("M05", { stream: "weee", unit: "units", quantity: 3 })], today: "2026-12-05", lang }));
  for (const periodicity of ["annual", "quarterly", "monthly"] as EprPeriodicity[])
    for (const today of ["2026-01-15", "2026-06-30", "2026-07-01", "2026-12-31", "2027-01-01"])
      out.push(summariseEpr({ registrations: regs("granted", null), quantities: [q("M02")], periodicity: { "ES|packaging": periodicity }, today, years: [2025, 2026] }));
  out.push(summariseEpr({ registrations: [], quantities: [q("Y"), q("Q1"), q("Y", { stream: "batteries", unit: "units" }), q("Q2", { stream: "batteries", unit: "kg" })], expectations: [{ country: "DE", stream: "weee" }, { country: "EU", stream: "textiles" }, { country: "OTHER_EU", stream: "batteries" }], today: "2026-12-05" }));
  return out;
}

function gpsrScenarios() {
  const out: unknown[] = [];
  const tri = [true, false, null] as const;
  for (const lang of ["en", "es"] as const) {
    for (const category of PRODUCT_CATEGORIES)
      for (const countries of [[], ["US"], ["ES"], ["DE", "GB"]])
        for (const own_brand of tri)
          out.push(gpsrChecklist({ lang, product: { id: "p", name: "n", category, countries_sold: countries, own_brand } as ProductInput }));
    for (const manufacturer_in_eu of tri)
      for (const has_eu_responsible_person of tri)
        for (const v of tri)
          out.push(
            gpsrChecklist({
              lang,
              product: { id: "p", name: "n", category: "general", countries_sold: ["ES"], manufacturer_in_eu, has_eu_responsible_person, manufacturer_identified: v, safety_information: v, traceability: v, technical_documentation: v, listing_information: v, responsible_person_registration_id: has_eu_responsible_person ? "r" : null },
              registrations: [{ id: "r", country: "DE", status: "planned" }],
            }),
          );
  }
  return out;
}

const current = (): Saved => ({
  epr: { version: EPR_SUMMARY_VERSION, hash: h({ s: eprScenarios(), t: eprSummaryTexts() }) },
  gpsr: { version: GPSR_CHECKLIST_VERSION, hash: h({ s: gpsrScenarios(), t: gpsrChecklistTexts() }) },
});

describe("huella del criterio EPR y GPSR", () => {
  it("si cambia el criterio o un texto, la versión del módulo tiene que cambiar", () => {
    const now = current();
    const saved: Saved | undefined = fs.existsSync(FIXTURE) ? JSON.parse(fs.readFileSync(FIXTURE, "utf8")) : undefined;
    const changed = (["epr", "gpsr"] as const).filter((k) => saved && saved[k].hash !== now[k].hash);

    if (process.env.UPDATE_EPR_GPSR_FINGERPRINT === "1") {
      for (const k of changed) if (saved![k].version === now[k].version) throw new Error(`Cambia ${k} con la misma versión (${now[k].version}): súbela y anota el cambio en docs/LEGAL-REVIEW.md antes de regenerar.`);
      fs.mkdirSync(path.dirname(FIXTURE), { recursive: true });
      fs.writeFileSync(FIXTURE, JSON.stringify(now, null, 2) + "\n");
      return;
    }

    expect(saved, "falta tests/unit/fixtures/epr-gpsr.fingerprint.json (UPDATE_EPR_GPSR_FINGERPRINT=1)").toBeDefined();
    for (const k of ["epr", "gpsr"] as const) expect(saved![k].version, `la versión de ${k} ha cambiado: regenera la huella con UPDATE_EPR_GPSR_FINGERPRINT=1`).toBe(now[k].version);
    expect(changed, "Ha cambiado el criterio o un texto sin subir la versión del módulo").toEqual([]);
  });

  it("la huella es determinista", () => {
    expect(current()).toEqual(current());
  });
});
