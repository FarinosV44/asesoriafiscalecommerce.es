import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { roadmapEn } from "@/content/intl/roadmap-en";
import { roadmapEs } from "@/content/roadmap-es";
import {
  DISTANCE_SALES_THRESHOLD,
  evaluateRoadmap,
  FORM_349_QUARTERLY_LIMIT,
  INTRASTAT_ES,
  laterIds,
  ROADMAP_CHECKED_AT,
  ROADMAP_FLAGS,
  ROADMAP_RULES_VERSION,
  ROADMAP_SERVICES,
  ROADMAP_SOURCES,
  roadmapContext,
  stepIds,
  type RoadmapInput,
  type RoadmapText,
} from "@/rules/roadmap";

/**
 * Huella del criterio de `roadmap.ts` y de sus textos. Si cambia cualquier paso, nivel, fuente, servicio, plazo, bandera, umbral o texto
 * visible (español o inglés) y ROADMAP_RULES_VERSION sigue igual, esta prueba falla: hay que subir ROADMAP_RULES_VERSION, anotar el
 * cambio en docs/LEGAL-REVIEW.md y regenerar:
 *
 *   UPDATE_ROADMAP_FINGERPRINT=1 npx vitest run tests/unit/roadmap-fingerprint.test.ts
 *
 * La regeneración se niega a escribir si la versión no ha cambiado. Mismo mecanismo que status-fingerprint.test.ts y
 * vat-estimate-fingerprint.test.ts.
 */
const FIXTURE = path.join(import.meta.dirname, "fixtures", "roadmap.fingerprint.json");
const TODAY = "2026-12-08";
const h = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex").slice(0, 16);

const base: RoadmapInput = { establishment: "ES", homeCountry: "DE", product: "general", supply: "own-eu", eudr: false, channels: ["own_b2c"], targets: ["DE"], distance: "unknown", stock: ["ES"] };
const o = (over: Partial<RoadmapInput>): RoadmapInput => ({ ...base, ...over });

const NAMED: RoadmapInput[] = [
  base,
  o({ channels: ["own_b2c", "b2b_eu"] }),
  o({ distance: "gt10k", targets: ["ES", "DE", "FR"] }),
  o({ distance: "lt10k", stock: ["ES", "DE"] }),
  o({ channels: ["amazon_paneu"], targets: ["DE", "FR", "IT"] }),
  o({ product: "electronics", eudr: true, targets: ["ES", "DE", "NL"] }),
  o({ product: "batteries", supply: "import" }),
  o({ product: "textiles", supply: "resell" }),
  o({ product: "specialist" }),
  o({ stock: ["OUTSIDE_EU"], distance: "lt10k" }),
  o({ stock: ["ES", "OUTSIDE_EU"], distance: "gt10k" }),
  o({ establishment: "EU", homeCountry: "DE", targets: ["ES"], distance: "lt10k", stock: ["DE"] }),
  o({ establishment: "EU", homeCountry: "DE", targets: ["ES", "DE"], stock: ["DE", "ES"] }),
  o({ establishment: "EU", homeCountry: "OTHER_EU", targets: ["DE", "FR"], channels: ["own_b2c", "b2b_eu"] }),
  o({ establishment: "EU", homeCountry: "FR", stock: ["OUTSIDE_EU"], targets: ["ES"], distance: "lt10k" }),
  o({ establishment: "NON_EU", channels: ["marketplace"], targets: ["ES"], stock: ["ES"], distance: "none", supply: "import" }),
  o({ establishment: "NON_EU", channels: ["own_b2c"], targets: ["DE", "FR"], stock: ["DE"], distance: "none", supply: "import" }),
  o({ establishment: "NON_EU", channels: ["marketplace", "own_b2c"], targets: ["ES", "FR"], stock: ["ES", "DE"], supply: "import" }),
  o({ establishment: "NON_EU", channels: ["own_b2c"], targets: ["ES"], stock: ["OUTSIDE_EU"], supply: "import" }),
  o({ establishment: "NON_EU", channels: ["amazon_paneu"], targets: ["DE"], stock: ["FR", "PL"], supply: "import", eudr: true }),
  o({ channels: [], targets: [], stock: [] }),
];
const GRID: RoadmapInput[] = [];
for (const establishment of ["ES", "EU", "NON_EU"] as const)
  for (const distance of ["none", "lt10k", "gt10k", "unknown"] as const)
    for (const channels of [["own_b2c"], ["b2b_eu"], ["marketplace", "b2b_eu"]] as RoadmapInput["channels"][])
      for (const stock of [["ES"], ["DE", "FR"], ["OUTSIDE_EU"]] as RoadmapInput["stock"][]) GRID.push(o({ establishment, homeCountry: "DE", distance, channels, stock, targets: ["ES", "DE", "FR"] }));
const INPUTS = [...NAMED, ...GRID];

const stepsOf = (i: RoadmapInput) => {
  const r = evaluateRoadmap(i, TODAY);
  return { steps: r.steps, later: r.later, deadlines: r.deadlines, referral: r.domesticReferral, regime: r.ctx.regime, vatStock: r.ctx.vatStock, homeCode: r.ctx.homeCode };
};
const textsOf = (T: RoadmapText) =>
  INPUTS.map((i) => {
    const r = evaluateRoadmap(i, TODAY);
    return {
      steps: r.steps.map((s) => T.steps[s.id](r.ctx)),
      later: r.later.map((id) => T.later[id](r.ctx)),
      deadlines: r.deadlines.map((d) => (d.key.startsWith("rm-") ? T.deadline(d.key) : null)),
    };
  });

function current(): Record<string, string> {
  const sections: Record<string, unknown> = {
    constants: { ROADMAP_FLAGS, INTRASTAT_ES, DISTANCE_SALES_THRESHOLD, FORM_349_QUARTERLY_LIMIT, ROADMAP_SOURCES, ROADMAP_SERVICES, ROADMAP_CHECKED_AT, stepIds, laterIds },
    scenarios: INPUTS.map(stepsOf),
    textsEs: textsOf(roadmapEs),
    textsEn: textsOf(roadmapEn),
    labelsEs: { options: roadmapEs.options, ui: { ...roadmapEs.ui, resultTitle: roadmapEs.ui.resultTitle(2), sourcesIntro: roadmapEs.ui.sourcesIntro("x"), disclaimer: roadmapEs.ui.disclaimer("v"), smeFlagNote: roadmapEs.ui.smeFlagNote("2027-01-01") }, sources: roadmapEs.sources, services: roadmapEs.services, phases: roadmapEs.phases, flags: roadmapEs.flags },
    labelsEn: { options: roadmapEn.options, ui: { ...roadmapEn.ui, resultTitle: roadmapEn.ui.resultTitle(2), sourcesIntro: roadmapEn.ui.sourcesIntro("x"), disclaimer: roadmapEn.ui.disclaimer("v"), smeFlagNote: roadmapEn.ui.smeFlagNote("2027-01-01") }, sources: roadmapEn.sources, services: roadmapEn.services, phases: roadmapEn.phases, flags: roadmapEn.flags },
  };
  return Object.fromEntries(Object.entries(sections).map(([k, v]) => [k, h(v)]));
}

type Saved = { version: string; sections: Record<string, string> };

describe("huella del criterio de la hoja de ruta (ROADMAP_RULES_VERSION)", () => {
  it("si cambia un paso, un nivel, una fuente, un plazo, una bandera o un texto, ROADMAP_RULES_VERSION tiene que cambiar", () => {
    const now = current();
    const saved: Saved | undefined = fs.existsSync(FIXTURE) ? JSON.parse(fs.readFileSync(FIXTURE, "utf8")) : undefined;
    const changed = saved ? Object.keys({ ...now, ...saved.sections }).filter((k) => saved.sections[k] !== now[k]).sort() : Object.keys(now);

    if (process.env.UPDATE_ROADMAP_FINGERPRINT === "1") {
      if (saved && saved.version === ROADMAP_RULES_VERSION && changed.length)
        throw new Error(`Cambian ${changed.join(", ")} con la misma ROADMAP_RULES_VERSION (${ROADMAP_RULES_VERSION}): súbela y anota el cambio en docs/LEGAL-REVIEW.md antes de regenerar.`);
      fs.mkdirSync(path.dirname(FIXTURE), { recursive: true });
      fs.writeFileSync(FIXTURE, JSON.stringify({ version: ROADMAP_RULES_VERSION, sections: now } satisfies Saved, null, 2) + "\n");
      return;
    }

    expect(saved, "falta tests/unit/fixtures/roadmap.fingerprint.json (UPDATE_ROADMAP_FINGERPRINT=1)").toBeDefined();
    expect(saved!.version, "ROADMAP_RULES_VERSION ha cambiado: regenera la huella con UPDATE_ROADMAP_FINGERPRINT=1").toBe(ROADMAP_RULES_VERSION);
    expect(changed, `Ha cambiado el criterio o un texto de roadmap.ts sin subir ROADMAP_RULES_VERSION (${ROADMAP_RULES_VERSION})`).toEqual([]);
  });

  it("la huella es determinista y cubre más de cien escenarios", () => {
    expect(INPUTS.length).toBeGreaterThan(100);
    expect(current()).toEqual(current());
  });

  it("sensibilidad: una bandera, un umbral o un texto distinto cambian la huella", () => {
    const ctx = roadmapContext(base);
    const flagOn = { ...ctx, flags: { ...ROADMAP_FLAGS, spainSmeCrossBorder: { ...ROADMAP_FLAGS.spainSmeCrossBorder, available: true as never } } };
    expect(h(roadmapEs.steps["sme-scheme"](flagOn))).not.toBe(h(roadmapEs.steps["sme-scheme"](ctx)));
    expect(h(stepsOf(o({ stock: ["ES", "DE"] })))).not.toBe(h(stepsOf(base)));
    expect(h(stepsOf(o({ establishment: "EU", homeCountry: "DE" })))).not.toBe(h(stepsOf(o({ establishment: "EU", homeCountry: "FR" }))));
  });
});
