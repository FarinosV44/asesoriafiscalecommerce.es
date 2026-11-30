import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { amazonPrograms, productTypes, RULES_VERSION } from "@/rules/engine";
import { buildCalendar, CALENDAR_VERSION } from "@/rules/calendar";
import { channels, establishments, markets, serviceOptions, situations, volumes } from "@/content/catalog";
import { runEvaluation, type EvalKind } from "@/rules/dispatch";
import { disclaimerEs } from "@/rules/i18n";
import { en } from "@/rules/i18n/en";
import {
  crossBorderOptions,
  evaluateFiscalRep,
  evaluateLabelling,
  fiscalRepEstablishments,
  fiscalRepTargets,
  labellingCategories,
  labellingRoles,
  QUICK_RULES_VERSION,
  type LabellingCategory,
  type Role,
} from "@/rules/quick-tools";
import { answerMatrix, wideMatrix } from "./answers-matrix";

/**
 * Huella de cada texto español que traduce `src/rules/i18n/en.ts`. Si cambia el español de una regla (aunque no suba la versión),
 * esta prueba falla y obliga a revisar la traducción inglesa antes de actualizar las huellas:
 *
 *   UPDATE_FINGERPRINTS=1 npx vitest run tests/unit/i18n-fingerprints.test.ts
 *
 * Lo que no esté aquí no tiene huella: el catálogo cubre las claves por (id, nivel), por id rápido o `rule-*`, por prefijo de plazo,
 * por opción y el aviso.
 */
const FIXTURE = path.join(import.meta.dirname, "fixtures", "rules-es.fingerprints.json");
const h = (...parts: unknown[]) => createHash("sha256").update(parts.map(String).join("\u0001")).digest("hex").slice(0, 12);

function current(): Record<string, string> {
  const out: Record<string, string> = {};
  const kinds: EvalKind[] = ["integral", "oss", "epr", "gpsr", "fiscal", "amazon", "expansion"];
  for (const a of [...answerMatrix(), ...wideMatrix()])
    for (const kind of kinds)
      for (const f of runEvaluation(kind, a)) out[`finding:${f.id}|${f.level}`] = h(f.title, f.detail);

  const quick = (list: ReturnType<typeof evaluateFiscalRep>) => {
    for (const f of list) out[`quick:${f.id}${f.params?.count ? `#${f.params.count}` : ""}|${f.level}`] = h(f.title.replace(/\(\d+\)/, "(N)"), f.text);
  };
  for (const establishment of ["ES", "EU", "AGREEMENT", "NON_EU"] as const)
    for (const targets of [[], ["ES"], ["DE"], ["ES", "DE", "FR"], ["GB", "CH", "NO"], ["DE", "GB"]]) quick(evaluateFiscalRep({ establishment, targets }));
  for (const role of ["manufacturer", "importer", "distributor"] as Role[])
    for (const cats of [[], ...labellingCategories.map((c) => [c.code]), labellingCategories.map((c) => c.code)] as LabellingCategory[][]) {
      const r = evaluateLabelling(role, cats);
      quick(r.findings);
      for (const rule of r.rules) out[`rule:${rule.id}`] = h(rule.title, rule.text, rule.ce, rule.source.url);
    }

  const all = { esVatNonResident: true, oss: true, ioss: true, intraEu: true, intrastat: true };
  for (const d of buildCalendar(2027, all)) out[`deadline:${d.key.split("-")[0]}`] = h(d.title, d.model, d.period.replace(/\d+/g, "N"));

  const lists = { markets, establishments, channels, products: productTypes, services: serviceOptions, situations, volumes, amazonPrograms, labellingCategories, fiscalRepEstablishments, fiscalRepTargets, labellingRoles, crossBorder: crossBorderOptions };
  for (const [name, list] of Object.entries(lists)) for (const o of list) out[`option:${name}:${o.code}`] = h(o.label);
  out["disclaimer"] = h(disclaimerEs("V"));
  out["versions"] = h(RULES_VERSION, QUICK_RULES_VERSION, CALENDAR_VERSION);
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
}

describe("catálogo inglés: huellas del español que traduce", () => {
  it("las huellas coinciden: si cambia el español, hay que revisar en.ts", () => {
    const now = current();
    if (process.env.UPDATE_FINGERPRINTS === "1") {
      fs.mkdirSync(path.dirname(FIXTURE), { recursive: true });
      fs.writeFileSync(FIXTURE, JSON.stringify(now, null, 2) + "\n");
    }
    expect(fs.existsSync(FIXTURE), "falta tests/unit/fixtures/rules-es.fingerprints.json (UPDATE_FINGERPRINTS=1)").toBe(true);
    const saved = JSON.parse(fs.readFileSync(FIXTURE, "utf8")) as Record<string, string>;
    const changed = Object.keys(now).filter((k) => saved[k] !== undefined && saved[k] !== now[k]);
    const added = Object.keys(now).filter((k) => saved[k] === undefined);
    const removed = Object.keys(saved).filter((k) => now[k] === undefined);
    expect({ changed, added, removed }, "Revisa src/rules/i18n/en.ts para estas claves y regenera las huellas").toEqual({ changed: [], added: [], removed: [] });
  }, 120_000);

  it("el catálogo declara a mano las versiones que traduce (no las toma de las constantes vivas)", () => {
    expect(en.forVersions).toEqual({ engine: "2026.11-r2", quick: "2026.11-q1", calendar: "2026.11-c3" });
    expect(en.forVersions).toEqual({ engine: RULES_VERSION, quick: QUICK_RULES_VERSION, calendar: CALENDAR_VERSION });
    const src = fs.readFileSync(path.join(import.meta.dirname, "../../src/rules/i18n/en.ts"), "utf8");
    expect(src).not.toMatch(/forVersions:\s*\{[^}]*(RULES_VERSION|QUICK_RULES_VERSION|CALENDAR_VERSION)/);
  });
});
