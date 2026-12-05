import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { OSS_NEAR_PERCENT, OSS_THRESHOLD_CENTS, OSS_THRESHOLD_SOURCE_URLS } from "@/rules/status";
import { estimateVat, REDUCED_RATES, VAT_ESTIMATE_TEXT_EN, VAT_ESTIMATE_VERSION, type SalesAggregate } from "@/rules/vat-estimate";
import { vatRates } from "@/rules/vat-rates";

/**
 * Huella del criterio de `vat-estimate.ts`. Si cambia cualquier resultado, texto, tipo general de `vat-rates.ts`, tabla de
 * tipos reducidos o constante del umbral de `status.ts` (OSS_THRESHOLD_CENTS, OSS_NEAR_PERCENT, fuentes) y
 * VAT_ESTIMATE_VERSION sigue igual, esta prueba falla: hay que subir VAT_ESTIMATE_VERSION, anotar el cambio en
 * docs/LEGAL-REVIEW.md y regenerar:
 *
 *   UPDATE_VAT_ESTIMATE_FINGERPRINT=1 npx vitest run tests/unit/vat-estimate-fingerprint.test.ts
 *
 * La regeneración se niega a escribir si la versión no ha cambiado. Mismo mecanismo que status-fingerprint.test.ts.
 */
const FIXTURE = path.join(import.meta.dirname, "fixtures", "vat-estimate.fingerprint.json");
const h = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex").slice(0, 16);

const a = (over: Partial<SalesAggregate> & Pick<SalesAggregate, "period" | "arrivalCountry" | "netCents">): SalesAggregate => ({ source: "csv_generic", customer: "b2c", ...over });

const SETS: SalesAggregate[][] = [
  [],
  [a({ period: "2026-01", arrivalCountry: "FR", netCents: 300_000 }), a({ period: "2026-02", arrivalCountry: "FR", netCents: 300_000 }), a({ period: "2026-03", arrivalCountry: "DE", netCents: 300_000 }), a({ period: "2026-04", arrivalCountry: "DE", netCents: 300_000 })],
  [a({ period: "2026-03", arrivalCountry: "IT", netCents: 1_000_000 }), a({ period: "2026-04", arrivalCountry: "IT", netCents: 1 })],
  [a({ period: "2026-05", arrivalCountry: "FR", netCents: 2_000_000 })],
  [a({ period: "2026-01", arrivalCountry: "ES", netCents: 250 }), a({ period: "2026-01", arrivalCountry: "FI", netCents: 10_001 }), a({ period: "2026-02", arrivalCountry: "ES", netCents: -250 })],
  [a({ period: "2026-01", arrivalCountry: "FR", netCents: 100_000, customer: "b2b" }), a({ period: "2026-01", arrivalCountry: "ES", netCents: 100_000, customer: "b2b" }), a({ period: "2026-01", arrivalCountry: "US", netCents: 100_000 })],
  [a({ period: "2026-01", arrivalCountry: "FR", netCents: 1, currency: "GBP" }), a({ period: "2026-01", arrivalCountry: "ZZ1", netCents: 1 }), a({ period: "2099-01", arrivalCountry: "FR", netCents: 1 })],
  [a({ period: "2026-01", departureCountry: "DE", arrivalCountry: "DE", scheme: "domestic", source: "amazon_vtr", collectedBy: "seller", netCents: 2_000_000 }), a({ period: "2026-02", departureCountry: "DE", arrivalCountry: "FR", scheme: "intra_eu_b2c_distance", source: "amazon_vtr", collectedBy: "seller", netCents: 500_000 })],
  [a({ period: "2026-02", arrivalCountry: "FR", supply: "tbe_services", netCents: 1_100_000 }), a({ period: "2026-03", arrivalCountry: "DE", netCents: 10_000 }), a({ period: "2026-03", arrivalCountry: "FR", supply: "services", netCents: 10_000 })],
  [a({ period: "2026-01", arrivalCountry: "MC", netCents: 1_200_000 }), a({ period: "2026-01", arrivalCountry: "XI", netCents: 5_000 }), a({ period: "2026-01", arrivalCountry: "EL", netCents: 5_000 })],
  [a({ period: "2026-01", arrivalCountry: "FR", source: "amazon_vtr", collectedBy: "marketplace", netCents: 100 }), a({ period: "2026-01", arrivalCountry: "FR", source: "amazon_vtr", netCents: 100_000, vatCents: 19_990 }), a({ period: "2026-01", arrivalCountry: "FR", scheme: "import", netCents: 100 }), a({ period: "2026-01", arrivalCountry: "FR", scheme: "stock_transfer", netCents: 100 })],
  [a({ period: "2026-03", departureCountry: "DE", arrivalCountry: "FR", netCents: 5_000_000 }), a({ period: "2027-02", departureCountry: "ES", arrivalCountry: "FR", netCents: 1_000 })],
  [a({ period: "2026-01", departureCountry: "FR", arrivalCountry: "FR", customer: "b2b", netCents: 100_000 }), a({ period: "2026-01", arrivalCountry: "XI", supply: "tbe_services", netCents: 1_100_000 }), a({ period: "2026-01", departureCountry: "DE", arrivalCountry: "ES", netCents: 10_000 })],
  [a({ period: "2026-01", departureCountry: "DE", arrivalCountry: "FR", source: "amazon_vtr", netCents: 100_000 }), a({ period: "2026-01", arrivalCountry: "FR", supply: "tbe_services", netCents: 600_000 })],
  [a({ period: "2026-01", arrivalCountry: "FR", goodsCategory: "books", netCents: 100_000 }), a({ period: "2026-01", arrivalCountry: "FR", goodsCategory: "standard", netCents: 100_000 })],
];

const SCENARIOS: { establishmentCountry: string; today: string; ossRegistered?: boolean; stockCountries?: string[] }[] = [
  { establishmentCountry: "ES", today: "2026-12-05" },
  { establishmentCountry: "ES", today: "2027-02-01" },
  { establishmentCountry: "DE", today: "2026-12-05", ossRegistered: true },
  { establishmentCountry: "ES", today: "2026-12-05", stockCountries: ["PL", "pl", "DE"] },
  { establishmentCountry: "US", today: "2026-12-05" },
  { establishmentCountry: "XI", today: "2026-12-05" },
];

function current(): Record<string, string> {
  const sections: Record<string, unknown> = {
    constants: { OSS_THRESHOLD_CENTS, OSS_NEAR_PERCENT, OSS_THRESHOLD_SOURCE_URLS, vatRates, REDUCED_RATES },
    texts: VAT_ESTIMATE_TEXT_EN,
    scenarios: SCENARIOS.flatMap((sc) => SETS.map((aggregates) => estimateVat({ ...sc, aggregates }))),
    reduced: SETS.map((aggregates) => estimateVat({ today: "2026-12-05", establishmentCountry: "ES", ossRegistered: true, reducedRates: { FR: { books: 5.5 } }, aggregates })),
  };
  return Object.fromEntries(Object.entries(sections).map(([k, v]) => [k, h(v)]));
}

type Saved = { version: string; sections: Record<string, string> };

describe("huella del criterio de la estimación de IVA (VAT_ESTIMATE_VERSION)", () => {
  it("si cambia el criterio, un texto, un tipo o el umbral, VAT_ESTIMATE_VERSION tiene que cambiar", () => {
    const now = current();
    const saved: Saved | undefined = fs.existsSync(FIXTURE) ? JSON.parse(fs.readFileSync(FIXTURE, "utf8")) : undefined;
    const changed = saved ? Object.keys({ ...now, ...saved.sections }).filter((k) => saved.sections[k] !== now[k]).sort() : Object.keys(now);

    if (process.env.UPDATE_VAT_ESTIMATE_FINGERPRINT === "1") {
      if (saved && saved.version === VAT_ESTIMATE_VERSION && changed.length)
        throw new Error(`Cambian ${changed.join(", ")} con la misma VAT_ESTIMATE_VERSION (${VAT_ESTIMATE_VERSION}): súbela y anota el cambio en docs/LEGAL-REVIEW.md antes de regenerar.`);
      fs.mkdirSync(path.dirname(FIXTURE), { recursive: true });
      fs.writeFileSync(FIXTURE, JSON.stringify({ version: VAT_ESTIMATE_VERSION, sections: now } satisfies Saved, null, 2) + "\n");
      return;
    }

    expect(saved, "falta tests/unit/fixtures/vat-estimate.fingerprint.json (UPDATE_VAT_ESTIMATE_FINGERPRINT=1)").toBeDefined();
    expect(saved!.version, "VAT_ESTIMATE_VERSION ha cambiado: regenera la huella con UPDATE_VAT_ESTIMATE_FINGERPRINT=1").toBe(VAT_ESTIMATE_VERSION);
    expect(changed, `Ha cambiado el criterio de vat-estimate.ts sin subir VAT_ESTIMATE_VERSION (${VAT_ESTIMATE_VERSION})`).toEqual([]);
  });

  it("la huella es determinista", () => {
    expect(current()).toEqual(current());
  });

  it("sensibilidad: un cambio en un tipo general o en el umbral cambia el resultado del módulo y, con él, la huella", async () => {
    const sale = [a({ period: "2026-01", arrivalCountry: "FR", netCents: 1_000_000 })];
    const run = async (mocks: { rate?: boolean; threshold?: boolean }) => {
      vi.resetModules();
      if (mocks.rate) {
        vi.doMock("@/rules/vat-rates", async () => {
          const actual = await vi.importActual<typeof import("@/rules/vat-rates")>("@/rules/vat-rates");
          return { ...actual, vatRates: actual.vatRates.map((r) => (r.code === "FR" ? { ...r, rate: 20.1 } : r)) };
        });
      }
      if (mocks.threshold) {
        vi.doMock("@/rules/status", async () => {
          const actual = await vi.importActual<typeof import("@/rules/status")>("@/rules/status");
          return { ...actual, OSS_THRESHOLD_CENTS: actual.OSS_THRESHOLD_CENTS - 1 };
        });
      }
      const mod = await import("@/rules/vat-estimate");
      const out = h(mod.estimateVat({ today: "2026-12-05", establishmentCountry: "ES", ossRegistered: true, aggregates: sale }));
      vi.doUnmock("@/rules/vat-rates");
      vi.doUnmock("@/rules/status");
      vi.resetModules();
      return out;
    };
    const base = await run({});
    expect(await run({ rate: true })).not.toBe(base);
    expect(await run({ threshold: true })).not.toBe(base); // el umbral figura en el resultado y fija el cruce
    expect(await run({})).toBe(base);
  });
});
