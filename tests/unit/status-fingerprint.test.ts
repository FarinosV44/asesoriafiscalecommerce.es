import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { Level } from "@/rules/engine";
import { countryLabel, EU27, OTHER_COUNTRIES } from "@/rules/countries";
import { EPR_STREAMS, kindLabel, REGISTRATION_KINDS, REGISTRATION_STATUSES, registrationLabel, registrationStatusLabel, streamLabel } from "@/rules/registrations";
import {
  answersForEntity,
  calendarInputFor,
  classifyFinding,
  DEADLINE_KEY_PATTERN,
  DEADLINE_SOON_DAYS,
  DOCUMENT_EXPIRING_DAYS,
  findingItems,
  OSS_NEAR_PERCENT,
  OSS_THRESHOLD_CENTS,
  OSS_THRESHOLD_SOURCE_URLS,
  ossThreshold,
  OVERDUE_LOOKBACK_DAYS,
  personalCalendar,
  requirementsFromFindings,
  STATUS_VERSION,
  statusesFromPlan,
  type CountryStatus,
  type StatusInput,
} from "@/rules/status";
import { STATUS_CATALOGS, type StatusCatalog, type ThresholdState, type ThresholdWarning } from "@/rules/status-text";
import { doc, entity, finding, profileOf, reg, req, sale } from "./status-fixtures";

/**
 * Huella del criterio de `status.ts` y de sus textos (inglés y español). Si cambia cualquier resultado o texto y STATUS_VERSION
 * sigue igual, esta prueba falla: hay que subir STATUS_VERSION, anotar el cambio en docs/LEGAL-REVIEW.md y regenerar:
 *
 *   UPDATE_STATUS_FINGERPRINT=1 npx vitest run tests/unit/status-fingerprint.test.ts
 *
 * La regeneración se niega a escribir si la versión no ha cambiado. La huella se calcula sobre entradas sintéticas (hallazgos,
 * requisitos y registros fijos), no sobre la salida del motor, así que un cambio de reglas en `engine.ts` no obliga por sí solo
 * a subir STATUS_VERSION. Sí entran, porque son parte del criterio del estado: las fechas de `calendar.ts` (secciones de
 * calendario y semáforo con plazos) y el esquema del perfil de `inputs.ts` (sección `answers`); si cambian, la prueba lo
 * señala y hay que decidir si el estado cambia de criterio. Los títulos traducidos de los plazos no entran (solo clave y fecha).
 */
const FIXTURE = path.join(import.meta.dirname, "fixtures", "status.fingerprint.json");
const h = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex").slice(0, 16);
const LEVELS: Level[] = ["identified", "possible", "review", "not_applicable"];

const FINDING_IDS = [
  "vat-es", "vat-ES", "vat-DE", "vat-FR", "vat-gb", "vat-other", "oss", "rep-es", "ioss", "eori",
  "pack-es", "pack-de", "pack-fr", "pack-it", "pack-nl", "pack-PT", "pack-OTHER_EU", "pack-gb", "ppwr-ar", "weee", "batt", "textile",
  "gpsr-operator", "non-eu-seller", "stock-transfers", "dac7", "paneu", "paneu-storage", "efn", "gpsr-listing", "gpsr-manufacturer",
  "ce-elec", "toys", "cosm", "food", "legal-shop", "epr-na", "gpsr-na", "audit-lssi", "nueva-regla",
];
const CONTEXTS = [
  { establishmentCountry: "ES", markets: ["ES", "DE", "FR", "OTHER_EU", "GB", "NON_EU"] },
  { establishmentCountry: "DE", markets: ["DE", "ES"] },
  { establishmentCountry: "GB", markets: ["GB", "FR"] },
  { establishmentCountry: "US", markets: ["ES", "IT", "OTHER_EU"] },
];

function texts(c: StatusCatalog) {
  const states: ThresholdState[] = ["below", "near", "exceeded_current_year", "exceeded_previous_year", "not_applicable"];
  const warnings: ThresholdWarning[] = ["stock_in_other_states", "previous_year_missing", "annual_and_monthly_mixed", "manual_and_csv_same_period", "future_rows_ignored", "invalid_rows_ignored"];
  const lang = c.lang;
  const codes = [...EU27, ...OTHER_COUNTRIES].map((x) => x.code);
  return {
    light: c.light,
    reason: c.reason,
    requirementNote: c.requirementNote,
    notRequired: c.notRequired,
    notes: c.notes,
    thresholdState: c.thresholdState,
    thresholdMessage: states.flatMap((s) => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, undefined].map((month) => c.thresholdMessage(s, { year: 2027, percent: 85, month }))),
    thresholdWarning: warnings.map((w) => c.thresholdWarning(w, { year: 2027 })),
    thresholdSources: c.thresholdSources,
    versions: [c.versions({ rules: "R", status: "S", calendar: "C" }), c.versions({ rules: "R", status: "S", calendar: "C", vatRates: "V" })],
    countries: [...codes, "EU", "OTHER_EU", "NON_EU", "US"].map((x) => countryLabel(x, lang)),
    registrations: [...codes, "OTHER_EU"].flatMap((country) =>
      REGISTRATION_KINDS.flatMap((kind) => (kind === "epr" ? EPR_STREAMS.map((s) => registrationLabel(country, kind, s, lang)) : [registrationLabel(country, kind, null, lang)])),
    ),
    kinds: kindLabel[lang],
    streams: streamLabel[lang],
    statuses: registrationStatusLabel[lang],
  };
}

/** Para la huella: el plazo siguiente solo por clave y fecha (los títulos traducidos salen de i18n/en.ts, no de este módulo). */
const strip = (rows: CountryStatus[]) => rows.map((r) => ({ ...r, nextDeadline: r.nextDeadline ? { key: r.nextDeadline.key, date: r.nextDeadline.date } : undefined }));

function statusScenarios(): Record<string, unknown> {
  const TODAY = "2027-06-15";
  const base = (over: Partial<StatusInput> = {}): StatusInput => ({ entity: entity("ES"), registrations: [], today: TODAY, ...over });
  const plan = (requirements: ReturnType<typeof req>[], markets: string[] = [], stock: string[] = []) => ({ requirements, markets, stockMarkets: stock });
  const reqs = [
    req("ES", "vat"),
    req("FR", "vat", "possible"),
    req("FR", "epr", "identified", { stream: "packaging" }),
    req("ES", "vat", "possible", { needsRepresentative: true }),
    req("EU", "gpsr_rp"),
    req("OTHER_EU", "vat", "review"),
    req("EU", "ioss", "identified", { notes: ["ioss_intermediary_not_offered"] }),
  ];
  const out: Record<string, unknown> = {};
  for (const status of REGISTRATION_STATUSES)
    for (const valid_until of [null, "2027-06-14", TODAY])
      for (const representative of ["none", "third_party"] as const) {
        const regs = [
          reg("ES", "vat", status, { valid_until, representative }),
          reg("FR", "epr", status, { stream: "packaging", valid_until }),
          reg("IE", "gpsr_rp", status),
          reg("CZ", "vat", status),
        ];
        out[`regs:${status}:${valid_until}:${representative}`] = strip(statusesFromPlan(base({ registrations: regs }), plan(reqs, ["FR", "OTHER_EU", "NON_EU"])));
      }
  out["incomplete"] = strip(statusesFromPlan(base({ registrations: [reg("FR", "vat", "granted", { valid_until: "2027-01-01" })] }), null));
  out["empty"] = strip(statusesFromPlan(base(), plan([])));
  out["documents"] = strip(statusesFromPlan(
    base({
      registrations: [reg("ES", "vat"), reg("IT", "vat")],
      documents: [
        doc("d1", "mandate", "2027-06-14"),
        doc("d2", "vat_certificate", "2027-06-14"),
        doc("d3", "power_of_attorney", "2027-07-15"),
        doc("d4", "mandate", "2027-07-16"),
        doc("d5", "registration_certificate", "2027-01-01", { country: null, registration_id: "reg-IT-vat" }),
        doc("d6", "registration_certificate", "2028-01-01", { country: null, registration_id: "reg-IT-vat" }),
      ],
    }),
    plan([req("ES", "vat")]),
  ));
  const de = entity("DE", profileOf({ markets: ["ES"] }), { intra_eu_operations: true, intrastat_obliged: true });
  for (const today of ["2027-01-20", "2027-02-02", "2026-12-31", "2028-02-15"])
    for (const lang of ["en", "es"] as const)
      out[`deadlines:${today}:${lang}`] = strip(statusesFromPlan(
        {
          entity: de,
          registrations: [reg("ES", "vat", "granted", { granted_on: "2026-09-01" }), reg("ES", "ioss")],
          deadlineMarks: [{ deadline_key: "303-2026-3", state: "filed" }],
          customDeadlines: [
            { id: "c1", due_on: "2027-01-25", country: "FR", done_at: null },
            { id: "c2", due_on: "2026-12-01", country: "FR", done_at: null },
          ],
          today,
          lang,
        },
        plan([req("ES", "vat")], ["ES", "FR", "OTHER_EU"]),
      ));
  for (const state of ["below", "near", "exceeded_current_year", "exceeded_previous_year", "not_applicable"] as const)
    for (const hasOssRegistration of [false, true])
      out[`threshold:${state}:${hasOssRegistration}`] = strip(statusesFromPlan(
        base({ threshold: { ...ossThreshold({ entity: entity("ES"), registrations: [], sales: [], today: TODAY }), state, hasOssRegistration } }),
        plan([req("ES", "oss_union", "possible"), req("ES", "oss_union", "identified", { findingId: "oss-id", needsRepresentative: false })]),
      ));

  // Varios registros candidatos para un mismo requisito (UE, «otros países»), con vencidos, solicitados y no necesarios.
  const candidates = [
    [reg("AT", "gpsr_rp", "granted", { valid_until: "2027-01-01" }), reg("IE", "gpsr_rp", "requested")],
    [reg("AT", "gpsr_rp", "granted", { valid_until: "2027-01-01" }), reg("IE", "gpsr_rp")],
    [reg("SK", "gpsr_rp", "planned"), reg("CZ", "gpsr_rp", "suspended"), reg("PL", "gpsr_rp", "not_required", { id: "nr" })],
    [reg("CZ", "vat", "granted", { valid_until: "2027-01-01" }), reg("RO", "vat", "in_progress"), reg("DE", "vat")],
    [reg("IE", "gpsr_rp", "granted", { valid_until: "2027-01-01" })],
  ];
  candidates.forEach((regs, i) => {
    out[`candidates:${i}`] = strip(statusesFromPlan(base({ registrations: regs }), plan([req("EU", "gpsr_rp"), req("OTHER_EU", "vat", "review")], ["OTHER_EU"])));
  });

  // OSS: estado del registro × resultado del umbral.
  for (const status of REGISTRATION_STATUSES)
    for (const euros of [1_000, 9_000, 11_000]) {
      const de2 = entity("DE", profileOf({ markets: ["FR"], stockMarkets: ["DE"] }));
      const regs = [reg("DE", "oss_union", status)];
      const threshold = ossThreshold({ entity: de2, registrations: regs, sales: [sale(2027, 1, "FR", euros), sale(2026, null, "FR", 100)], today: TODAY });
      out[`oss:${status}:${euros}`] = strip(statusesFromPlan(base({ entity: de2, registrations: regs, threshold }), plan([req("DE", "oss_union", "possible")], ["FR"])));
    }

  // Ficha con NIF-IVA, fecha de alta, Grecia como EL y país de establecimiento fuera de la UE.
  out["vat_number"] = strip(statusesFromPlan(base({ entity: entity("ES", profileOf(), { vat_number: "ESB12345678" }) }), plan([req("ES", "vat"), req("ES", "vat", "possible", { needsRepresentative: true })])));
  out["created_at_madrid"] = ["2027-01-12T23:30:00+00:00", "2027-01-12 10:00:00+00", "2027-01-12T22:59:59Z"].map((created_at) =>
    strip(statusesFromPlan({ entity: { ...entity("ES", profileOf(), { intrastat_obliged: true }), created_at }, registrations: [reg("ES", "vat")], today: "2027-01-13" }, plan([req("ES", "vat")], ["ES"]))),
  );
  out["created_at"] = strip(
    statusesFromPlan(
      { entity: { ...de, created_at: "2026-11-01T09:00:00Z" }, registrations: [reg("ES", "vat")], today: "2026-12-04" },
      plan([req("ES", "vat")], ["ES"]),
    ),
  );
  out["greece_el"] = strip(statusesFromPlan(base({ registrations: [reg("EL", "vat")] }), plan([req("GR", "vat")])));
  out["korea_incomplete_docs"] = strip(
    statusesFromPlan(
      base({
        entity: entity("KR", {}),
        registrations: [reg("CH", "vat", "granted", { valid_until: "2027-01-01" })],
        documents: [doc("m1", "mandate", "2027-05-01", { country: "KR" }), doc("d2", "other", "2027-06-20", { country: "US" })],
      }),
      null,
    ),
  );
  out["vat_number_forms"] = ["ESB12345678", "B12345678", "es 12345678-z", "X1234567L", "ES123", "DE123456789", "ESI2345678A"].map((vat_number) =>
    strip(statusesFromPlan(base({ entity: entity("ES", profileOf(), { vat_number }) }), plan([req("ES", "vat")]))),
  );
  out["vat_number_establishment"] = [["DE", "DE123456789"], ["DE", "FR12345678901"], ["DE", "123456789"], ["GR", "EL123456789"], ["GR", "GR123456789"], ["FR", " fr 12.345-678901 "]].map(([c, vat_number]) =>
    strip(statusesFromPlan(base({ entity: entity(c, profileOf(), { vat_number }) }), plan([req(c, "vat")]))),
  );
  out["korea"] = strip(statusesFromPlan(base({ entity: entity("KR", profileOf()), registrations: [reg("KR", "vat"), reg("US", "vat")] }), plan([req("ES", "vat")], ["ES", "NON_EU"])));
  return out;
}

function thresholdScenarios(): unknown[] {
  const de = entity("DE", profileOf({ markets: ["FR"], stockMarkets: ["DE"] }));
  const stock = entity("DE", profileOf({ markets: ["FR"], stockMarkets: ["PL"] }));
  const sets = [
    [],
    [sale(2027, 1, "FR", 5_000), sale(2026, null, "FR", 100)],
    [sale(2027, 1, "FR", 7_999.99)],
    [sale(2027, 1, "FR", 8_000)],
    [sale(2027, 1, "FR", 10_000)],
    [sale(2027, 1, "FR", 10_000.01)],
    [sale(2027, 1, "FR", 2_000), sale(2027, 4, "IT", 3_000), sale(2027, 5, "FR", 6_000)],
    [sale(2026, null, "FR", 12_000)],
    [sale(2026, null, "FR", 10_000), sale(2027, 1, "IT", 1_000)],
    [sale(2027, null, "FR", 11_000)],
    [sale(2027, 1, "DE", 50_000), sale(2027, 1, "GB", 20_000), sale(2027, 1, "FR", 1_000)],
    [sale(2027, null, "FR", 6_000), sale(2027, 2, "FR", 3_000)],
    [sale(2027, 2, "FR", 3_000, "manual"), sale(2027, 2, "FR", 3_000, "csv_generic")],
    [sale(2027, 1, "XI", 9_000), sale(2027, 2, "MC", 2_000)],
    [sale(2027, 1, "MC", 2_000)],
    [sale(2027, 7, "FR", 9_000), sale(2028, 1, "FR", 9_000), sale(2025, 1, "FR", 90_000), { ...sale(2027, 1, "FR", 1), net_amount_cents: -5 }],
  ];
  const out: unknown[] = [];
  for (const sales of sets)
    for (const e of [de, stock, entity("GB"), entity("DE", {})])
      for (const today of ["2027-06-15", "2027-01-01"])
        for (const lang of ["en", "es"] as const) {
          const { versions: _v, ...rest } = ossThreshold({ entity: e, registrations: [reg("DE", "oss_union", "planned")], sales, today, lang });
          out.push(rest);
        }
  return out;
}

function current(): Record<string, string> {
  const findings = FINDING_IDS.flatMap((id) => LEVELS.map((l) => finding(id, l, { service: "svc", link: "/l/" })));
  const sections: Record<string, unknown> = {
    constants: { OSS_THRESHOLD_CENTS, OSS_NEAR_PERCENT, DEADLINE_SOON_DAYS, DOCUMENT_EXPIRING_DAYS, OVERDUE_LOOKBACK_DAYS, OSS_THRESHOLD_SOURCE_URLS, key: DEADLINE_KEY_PATTERN.source },
    classify: FINDING_IDS.map((id) => [id, classifyFinding(id) ?? null]),
    requirements: CONTEXTS.map((ctx) => [requirementsFromFindings(findings, ctx), ...findings.map((f) => requirementsFromFindings([f], ctx))]),
    items: findingItems(findings),
    answers: [
      {},
      profileOf(),
      profileOf({ markets: [] }),
      profileOf({ establishment: "ES" }),
      { markets: ["FR", "DE"] },
    ].flatMap((p) => ["ES", "DE", "GB", "US", "es"].map((c) => answersForEntity(entity(c, p)))),
    calendarInput: ["ES", "DE", "US"].flatMap((c) =>
      [null, true].flatMap((flag) =>
        [[], [reg("ES", "vat")], [reg("ES", "vat", "requested")], [reg("ES", "oss_union"), reg("ES", "ioss")], [reg("ES", "oss_non_union")], [reg("DE", "oss_union")]].map((regs) =>
          calendarInputFor(entity(c, profileOf(), { intra_eu_operations: flag, intrastat_obliged: flag }), regs),
        ),
      ),
    ),
    personalCalendar: ["2027-01-20", "2027-04-20", "2027-04-21"].flatMap((today) =>
      ["2027-03-01", "2027-04-01", "2027-04-15", "2026-12-15", null].map((ossGranted) =>
        personalCalendar(
          2027,
          entity("DE", profileOf(), { intra_eu_operations: true }),
          [reg("ES", "vat", "granted", { granted_on: "2027-03-01" }), reg("ES", "oss_non_union", "granted", { granted_on: ossGranted }), reg("ES", "ioss", "granted", { granted_on: "2027-02-10" })],
          [{ deadline_key: "349-2027-1", state: "not_applicable" }],
          today,
        ).map((d) => [d.key, d.date, d.state, d.daysLeft]),
      ),
    ),
    statuses: statusScenarios(),
    threshold: thresholdScenarios(),
    "texts:en": texts(STATUS_CATALOGS.en),
    "texts:es": texts(STATUS_CATALOGS.es),
  };
  return Object.fromEntries(Object.entries(sections).map(([k, v]) => [k, h(v)]));
}

type Saved = { version: string; sections: Record<string, string> };

describe("huella del criterio de estado (STATUS_VERSION)", () => {
  it("si cambia el criterio o un texto, STATUS_VERSION tiene que cambiar", () => {
    const now = current();
    const saved: Saved | undefined = fs.existsSync(FIXTURE) ? JSON.parse(fs.readFileSync(FIXTURE, "utf8")) : undefined;
    const changed = saved ? Object.keys({ ...now, ...saved.sections }).filter((k) => saved.sections[k] !== now[k]).sort() : Object.keys(now);

    if (process.env.UPDATE_STATUS_FINGERPRINT === "1") {
      if (saved && saved.version === STATUS_VERSION && changed.length)
        throw new Error(`Cambian ${changed.join(", ")} con la misma STATUS_VERSION (${STATUS_VERSION}): súbela y anota el cambio en docs/LEGAL-REVIEW.md antes de regenerar.`);
      fs.mkdirSync(path.dirname(FIXTURE), { recursive: true });
      fs.writeFileSync(FIXTURE, JSON.stringify({ version: STATUS_VERSION, sections: now } satisfies Saved, null, 2) + "\n");
      return;
    }

    expect(saved, "falta tests/unit/fixtures/status.fingerprint.json (UPDATE_STATUS_FINGERPRINT=1)").toBeDefined();
    expect(saved!.version, "STATUS_VERSION ha cambiado: regenera la huella con UPDATE_STATUS_FINGERPRINT=1").toBe(STATUS_VERSION);
    expect(changed, `Ha cambiado el criterio o un texto de status.ts sin subir STATUS_VERSION (${STATUS_VERSION})`).toEqual([]);
  });

  it("la huella es determinista", () => {
    expect(current()).toEqual(current());
  });
});
