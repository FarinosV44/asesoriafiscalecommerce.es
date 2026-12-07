/**
 * IMPORT-UI, revisión de seguridad (M1, L4): los avisos de una importación que no descartan filas (salida desde otro Estado de la UE, cobro
 * del IVA sin determinar) se guardan con la importación, se leen sin mezclarse con los descartes, y llegan a /app/ventas/ y /app/iva/.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { salesCopy } from "@/content/platform/sales-copy";
import { vatCopy } from "@/content/platform/vat-copy";
import { importNotesOf, parseImportNotes } from "@/lib/app/import-notes";
import { parseSkipped } from "@/lib/app/sales-uncounted";
import { aggregatesFromOssSales } from "@/lib/app/vat-input";
import type { CommitPayload } from "@/lib/import/commit-rows";
import { importEntries } from "@/server/sales/view";
import { computeVat } from "@/server/vat/core";

const rpc = vi.fn(async () => ({ data: [{ import_id: "i1", outcome: "created" }], error: null }));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient: () => ({ rpc }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/app/iva/", useRouter: () => ({ replace: () => {}, refresh: () => {}, push: () => {} }), useSearchParams: () => new URLSearchParams() }));

const { createSalesCommitter } = await import("@/server/sales/commit");
const { VatDataNotes } = await import("@/components/app/vat/VatNotices");
const strip = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("parseImportNotes / importNotesOf", () => {
  it("lee solo claves conocidas con enteros seguros positivos y no se mezcla con los descartes", () => {
    const raw = { departure_other_eu: 4, collection_unknown: 2, b2b_excluded: 7, evil: 9 };
    expect(parseImportNotes(raw)).toEqual({ departure_other_eu: 4, collection_unknown: 2 });
    expect(parseSkipped(raw)).toEqual({ b2b_excluded: 7 });
    expect(parseImportNotes({ departure_other_eu: -1, collection_unknown: 1.5 })).toEqual({});
    for (const v of [null, undefined, "x", 5, ["departure_other_eu"]]) expect(parseImportNotes(v)).toEqual({});
  });

  it("suma solo las importaciones vigentes; el cobro sin determinar solo cuenta en Amazon", () => {
    const imp = (status: string, source: string, notes: object) => ({ status, source, notes });
    expect(importNotesOf([])).toEqual({ departureOtherEu: 0, amazonCollectionUnknown: false });
    expect(
      importNotesOf([
        imp("completed", "amazon_vtr", { departure_other_eu: 3, collection_unknown: 1 }),
        imp("completed", "shopify_orders", { departure_other_eu: 2, collection_unknown: 9 }),
        imp("superseded", "amazon_vtr", { departure_other_eu: 100, collection_unknown: 5 }),
      ]),
    ).toEqual({ departureOtherEu: 5, amazonCollectionUnknown: true });
    expect(importNotesOf([imp("superseded", "amazon_vtr", { collection_unknown: 5 }), imp("completed", "shopify_orders", { collection_unknown: 5 })]).amazonCollectionUnknown).toBe(false);
  });

  it("importEntries expone los avisos de cada importación", () => {
    const rows = [{ id: "a", source: "amazon_vtr", periods: ["2026-01"], rows_read: 5, rows_used: 4, status: "completed", skipped: { b2b_excluded: 1, departure_other_eu: 2 }, created_at: "2026-02-01T10:00:00Z" }];
    const [e] = importEntries(rows);
    expect(e?.skipped).toEqual({ b2b_excluded: 1 });
    expect(e?.notes).toEqual({ departure_other_eu: 2 });
  });
});

describe("el escritor guarda los avisos en el mismo jsonb que los descartes", () => {
  it("p_skipped lleva descartes y avisos juntos; los descartes por sí solos no cambian", async () => {
    const committer = createSalesCommitter();
    const base: CommitPayload = { source: "amazon_vtr", parserVersion: "p", fileSha256: "a".repeat(64), fileBytes: 1, periods: ["2026-01"], rowsRead: 3, rowsUsed: 2, skipped: { b2b_excluded: 1 }, notes: {}, rows: [] };
    await committer!.commit("e", "u", { ...base, notes: { departure_other_eu: 2 } });
    expect((rpc.mock.calls.at(-1) as unknown as [string, { p_skipped: unknown }])[1].p_skipped).toEqual({ b2b_excluded: 1, departure_other_eu: 2 });
    await committer!.commit("e", "u", base);
    expect((rpc.mock.calls.at(-1) as unknown as [string, { p_skipped: unknown }])[1].p_skipped).toEqual({ b2b_excluded: 1 });
  });
});

describe("L4: la estimación sabe quién cobra el IVA de Amazon", () => {
  const sale = (source: string) => ({ year: 2026, month: 1, destination_country: "FR", net_amount_cents: 100_000, source });
  const run = (amazonSellerCollected: boolean) => computeVat({ today: "2026-12-06", establishmentCountry: "DE", ossSales: [sale("amazon_vtr")], registrations: [], stockMarkets: null, oss: "auto", amazonSellerCollected });

  it("con importaciones que dejaron claro que cobra el vendedor, no avisa de «proveedor presunto sin determinar»; si no, avisa", () => {
    expect(run(true).estimate.caveats).not.toContain("marketplace_deemed_supplier_unknown");
    expect(run(false).estimate.caveats).toContain("marketplace_deemed_supplier_unknown");
  });

  it("solo toca las filas de Amazon", () => {
    const agg = aggregatesFromOssSales([sale("amazon_vtr"), sale("manual"), sale("shopify_orders")], { amazonSellerCollected: true }).aggregates;
    expect(agg.map((a) => [a.source, a.collectedBy])).toEqual([
      ["amazon_vtr", "seller"],
      ["manual", undefined],
      ["shopify_orders", undefined],
    ]);
  });
});

describe("avisos en pantalla (en y es)", () => {
  const data = (departureOtherEu: number) => ({
    ...computeVat({ today: "2026-12-06", establishmentCountry: "ES", ossSales: [{ year: 2026, month: 1, destination_country: "FR", net_amount_cents: 100_000, source: "amazon_vtr" }], registrations: [], stockMarkets: ["ES"], oss: "auto" }),
    importNotes: { departureOtherEu, amazonCollectionUnknown: false },
  });

  for (const lang of ["en", "es"] as const) {
    it(`/app/iva/ (${lang}): con filas que salen de otro Estado, el aviso lleva el matiz del art. 73; sin ellas no hay aviso`, () => {
      const html = renderToStaticMarkup(createElement(VatDataNotes, { data: data(3), lang, canManage: true }));
      expect(html).toContain('data-testid="vat-note-departure-other-eu"');
      expect(strip(html)).toContain(vatCopy(lang).data.departureImported(3));
      expect(strip(html)).toContain(vatCopy(lang).notes.stock_in_other_state_threshold_nuance);
      expect(renderToStaticMarkup(createElement(VatDataNotes, { data: data(0), lang, canManage: true }))).not.toContain("vat-note-departure-other-eu");
    });

    it(`/app/ventas/ (${lang}): el texto cita el art. 73 LIVA, el recuento y que las filas siguen contando`, () => {
      const c = salesCopy(lang).importCard;
      expect(c.departureText(1)).toContain("art. 73 LIVA");
      expect(c.departureText(5)).toContain("5");
      expect(c.departureText(5)).not.toBe(c.departureText(1));
      expect(c.departureTitle.length).toBeGreaterThan(5);
    });
  }
});
