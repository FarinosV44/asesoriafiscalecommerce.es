/**
 * IMPORT-UI: la ruta de subida de ventas con fuente (CSV genérico, informe de Amazon, exportación de Shopify) y modo (vista previa o guardado).
 * Mismo patrón que `sales-upload.test.ts`: dependencias simuladas, sin red ni base de datos.
 */
import { describe, expect, it, vi } from "vitest";
import type { CommitPayload } from "@/lib/import/commit-rows";
import { MARKETPLACE_SALES_LIMITS } from "@/lib/import/limits";
import type { SalesCommitter } from "@/server/sales/commit";
import { MAX_REQUEST_BYTES, maxRequestBytes, handleSalesUpload, uploadsInFlight, type SalesAccess, type SalesUploadDeps } from "@/server/sales/upload";
import { amazonCsv, amazonRow, PII_MARK, shopifyCsv, shopifyOrder } from "./import-fixtures";

const ENTITY = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const USER = "00000000-0000-4000-8000-0000000000a1";
const IMPORT_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const GENERIC = "month,destination_country,net_amount\n2026-01,DE,100.50\n2026-02,FR,20\n";

type Calls = { commit: Array<{ entityId: string; userId: string; payload: CommitPayload }>; committerBuilt: number; csvAllowed: number; marketplacesAllowed: number };

function setup(over: Partial<SalesUploadDeps> & { commit?: SalesCommitter["commit"] } = {}) {
  const calls: Calls = { commit: [], committerBuilt: 0, csvAllowed: 0, marketplacesAllowed: 0 };
  const committer: SalesCommitter = {
    commit:
      over.commit ??
      (async (entityId, userId, payload) => {
        calls.commit.push({ entityId, userId, payload });
        return { ok: true, importId: IMPORT_ID, outcome: "created" };
      }),
  };
  const deps: SalesUploadDeps = {
    lang: async () => "en",
    sameOrigin: () => true,
    access: async (entityId, _min, allow) => (!allow(USER) ? "rate" : entityId === ENTITY ? ({ userId: USER, role: "member", country: "ES" } satisfies SalesAccess) : null),
    allow: () => true,
    csvAllowed: async () => (calls.csvAllowed++, true),
    marketplacesAllowed: async () => (calls.marketplacesAllowed++, true),
    committer: () => (calls.committerBuilt++, committer),
    ...over,
  };
  return { deps, calls };
}

function form(file: string, extra: Record<string, string> = {}, notice = "accepted"): FormData {
  const f = new FormData();
  f.set("file", new File([file], "informe.csv", { type: "text/csv" }));
  f.set("notice", notice);
  for (const [k, v] of Object.entries(extra)) f.set(k, v);
  return f;
}
const post = (body: FormData | ReadableStream, query: string, headers: Record<string, string> = {}) =>
  new Request(`http://localhost/api/app/upload/ventas/?entity=${ENTITY}${query}`, { method: "POST", body, headers, ...(body instanceof ReadableStream ? { duplex: "half" } : {}) } as RequestInit);
const json = async (r: Response) => (await r.json()) as Record<string, unknown>;

/** Un informe de Amazon con ventas enteras de un mes: ES → DE y ES → FR en euros, una venta a empresa y una exportación. */
const amazonFull = () =>
  amazonCsv([
    amazonRow({ TAX_CALCULATION_DATE: "01-01-2026" }),
    amazonRow({ TAX_CALCULATION_DATE: "31-01-2026", SALE_ARRIVAL_COUNTRY: "FR", TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "40.00", TOTAL_ACTIVITY_VALUE_VAT_AMT: "8.00" }),
    amazonRow({ SALE_ARRIVAL_COUNTRY: "IT", BUYER_VAT_NUMBER: `${PII_MARK}VAT` }),
    amazonRow({ SALE_ARRIVAL_COUNTRY: "US", TOTAL_ACTIVITY_VALUE_VAT_AMT: "0.00" }),
  ]);
const amazonPartial = () => amazonCsv([amazonRow()]); // solo el día 15: el mes está a medias

describe("fuente y modo de la subida", () => {
  it("sin fuente ni modo es el CSV genérico y guarda (el comportamiento de D7 no cambia)", async () => {
    const { deps, calls } = setup();
    const r = await handleSalesUpload(post(form(GENERIC), ""), deps);
    expect(r.status).toBe(201);
    expect(calls.commit).toHaveLength(1);
    expect(calls.commit[0]!.payload.source).toBe("csv_generic");
    expect(calls.csvAllowed).toBe(1);
    expect(calls.marketplacesAllowed).toBe(0);
  });

  it("una fuente o un modo que no existen: 422 bad_input, sin leer el cuerpo ni mirar el plan", async () => {
    for (const q of ["&source=ebay", "&source=", "&mode=delete", "&source=amazon_vtr&mode=PREVIEW"]) {
      let read = false;
      const { deps, calls } = setup();
      const body = new ReadableStream({ pull: (c) => ((read = true), c.close()) }, { highWaterMark: 0 });
      const r = await handleSalesUpload(post(body, q, { "content-type": "multipart/form-data; boundary=x" }), deps);
      expect(r.status, q).toBe(422);
      expect(await json(r), q).toMatchObject({ ok: false, code: "bad_input" });
      expect(read, q).toBe(false);
      expect(calls.csvAllowed + calls.marketplacesAllowed + calls.committerBuilt, q).toBe(0);
    }
  });
});

describe("vista previa de Amazon y Shopify", () => {
  it("Amazon: lee, resume por país y mes y NO escribe ni pide el escritor de servicio", async () => {
    const { deps, calls } = setup();
    const r = await handleSalesUpload(post(form(amazonFull()), "&source=amazon_vtr&mode=preview"), deps);
    expect(r.status).toBe(200);
    const body = await json(r);
    expect(body).toMatchObject({
      ok: true,
      outcome: "preview",
      source: "amazon_vtr",
      months: 1,
      rowsRead: 4,
      rowsUsed: 2,
      totalCents: 14_000,
      byCountry: [{ country: "DE", cents: 10_000 }, { country: "FR", cents: 4_000 }],
      byMonth: [{ period: "2026-01", cents: 14_000 }],
      skipped: { b2b_excluded: 1, not_distance_sale: 1 },
      partialPeriods: [],
    });
    expect(calls.commit).toEqual([]);
    expect(calls.committerBuilt).toBe(0);
    expect(calls.marketplacesAllowed).toBe(1);
    expect(calls.csvAllowed).toBe(0);
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    expect(JSON.stringify(body)).not.toContain(PII_MARK);
    expect(uploadsInFlight()).toBe(0);
  });

  it("funciona aunque el servidor no tenga escritor (la vista previa no lo necesita), pero guardar sí lo necesita: 503", async () => {
    const { deps } = setup({ committer: () => null });
    expect((await handleSalesUpload(post(form(amazonFull()), "&source=amazon_vtr&mode=preview"), deps)).status).toBe(200);
    const saved = await handleSalesUpload(post(form(amazonFull()), "&source=amazon_vtr&mode=save"), deps);
    expect(saved.status).toBe(503);
    expect(await json(saved)).toMatchObject({ code: "unavailable" });
  });

  it("un mes a medias no es un error en la vista previa: se enseña, y guardar sin confirmar sigue pidiéndolo (409)", async () => {
    const { deps, calls } = setup();
    const p = await json(await handleSalesUpload(post(form(amazonPartial()), "&source=amazon_vtr&mode=preview"), deps));
    expect(p).toMatchObject({ ok: true, outcome: "preview", partialPeriods: ["2026-01"] });
    const noConfirm = await handleSalesUpload(post(form(amazonPartial()), "&source=amazon_vtr&mode=save"), deps);
    expect(noConfirm.status).toBe(409);
    expect(await json(noConfirm)).toMatchObject({ code: "partial_period", periods: ["2026-01"] });
    expect(calls.commit).toEqual([]);
    const ok = await handleSalesUpload(post(form(amazonPartial(), { confirmPartial: "1" }), "&source=amazon_vtr&mode=save"), deps);
    expect(ok.status).toBe(201);
    expect(calls.commit).toHaveLength(1);
  });

  it("Shopify: precios con IVA incluido solo si se pide; el valor llega al lector", async () => {
    const csv = shopifyCsv([shopifyOrder({ "Paid at": "2026-02-10 10:30:00 +0100", Subtotal: "121.00", Shipping: "0.00", Taxes: "21.00", Total: "121.00" })]);
    const { deps } = setup();
    const excl = await json(await handleSalesUpload(post(form(csv), "&source=shopify_orders&mode=preview"), deps));
    const incl = await json(await handleSalesUpload(post(form(csv, { pricesIncludeVat: "1" }), "&source=shopify_orders&mode=preview"), deps));
    expect(excl).toMatchObject({ totalCents: 12_100 });
    expect(incl).toMatchObject({ totalCents: 10_000 });
  });

  it("nada que contar (todo exportación): 422 no_usable_rows", async () => {
    const { deps } = setup();
    const r = await handleSalesUpload(post(form(amazonCsv([amazonRow({ SALE_ARRIVAL_COUNTRY: "US", TOTAL_ACTIVITY_VALUE_VAT_AMT: "0.00" })])), "&source=amazon_vtr&mode=preview"), deps);
    expect(r.status).toBe(422);
    expect(await json(r)).toMatchObject({ ok: false, code: "no_usable_rows" });
  });
});

describe("guardado de Amazon y Shopify", () => {
  it("Amazon: llama a sales_import_commit con la fuente, las filas reducidas y la empresa y el usuario de la SESIÓN", async () => {
    const { deps, calls } = setup();
    const r = await handleSalesUpload(post(form(amazonFull()), "&source=amazon_vtr&mode=save"), deps);
    expect(r.status).toBe(201);
    expect(await json(r)).toMatchObject({ ok: true, outcome: "created", months: 1, rowsRead: 4, rowsUsed: 2, skipped: { b2b_excluded: 1, not_distance_sale: 1 } });
    expect(calls.commit).toHaveLength(1);
    const c = calls.commit[0]!;
    expect(c).toMatchObject({ entityId: ENTITY, userId: USER });
    expect(c.payload).toMatchObject({
      source: "amazon_vtr",
      periods: ["2026-01"],
      rows: [
        { year: 2026, month: 1, destination_country: "DE", net_amount_cents: 10_000 },
        { year: 2026, month: 1, destination_country: "FR", net_amount_cents: 4_000 },
      ],
      rowsRead: 4,
      rowsUsed: 2,
    });
    expect(c.payload.fileSha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("no se guarda ningún dato personal: ni en la carga útil de la base ni en la respuesta", async () => {
    const { deps, calls } = setup();
    const r = await handleSalesUpload(post(form(amazonFull()), "&source=amazon_vtr&mode=save"), deps);
    expect(JSON.stringify(calls.commit)).not.toContain(PII_MARK);
    expect(JSON.stringify(await json(r))).not.toContain(PII_MARK);
    const shop = setup();
    const s = await handleSalesUpload(post(form(shopifyCsv([shopifyOrder({ "Shipping Country": "DE" })]), { confirmPartial: "1" }), "&source=shopify_orders&mode=save"), shop.deps);
    expect(s.status).toBe(201);
    expect(JSON.stringify(shop.calls.commit)).not.toContain(PII_MARK);
    expect(shop.calls.commit[0]!.payload.source).toBe("shopify_orders");
  });

  it("la base responde plan_limit:csv_marketplaces: 402 con su propio código; importsPerMonth sigue siendo import_limit", async () => {
    for (const [detail, code] of [["csv_marketplaces", "plan_limit_marketplaces"], ["importsPerMonth", "import_limit"], ["csv_generico", "plan_limit"]] as const) {
      const { deps } = setup({ commit: async () => ({ ok: false, error: { code: "P0001", message: `plan_limit:${detail}` } }) });
      const r = await handleSalesUpload(post(form(amazonFull()), "&source=amazon_vtr&mode=save"), deps);
      expect(r.status, detail).toBe(402);
      expect(await json(r), detail).toMatchObject({ code });
    }
  });
});

describe("función del plan de cada fuente (D3: csv_generico y csv_marketplaces son claves distintas)", () => {
  it("sin csv_marketplaces: 402 ANTES de leer el cuerpo, en vista previa y al guardar, aunque el CSV genérico esté abierto", async () => {
    for (const mode of ["preview", "save"]) {
      for (const source of ["amazon_vtr", "shopify_orders"]) {
        let read = false;
        const { deps, calls } = setup({ marketplacesAllowed: async () => false });
        const body = new ReadableStream({ pull: (c) => ((read = true), c.close()) }, { highWaterMark: 0 });
        const r = await handleSalesUpload(post(body, `&source=${source}&mode=${mode}`, { "content-type": "multipart/form-data; boundary=x" }), deps);
        expect(r.status, `${source}/${mode}`).toBe(402);
        expect(await json(r)).toMatchObject({ ok: false, code: "plan_limit_marketplaces" });
        expect(read).toBe(false);
        expect(calls.committerBuilt).toBe(0);
        expect(calls.commit).toEqual([]);
      }
    }
  });

  it("si la ruta no aporta la comprobación de csv_marketplaces, esas fuentes se cierran (nunca se abren por omisión)", async () => {
    const { deps } = setup({ marketplacesAllowed: undefined });
    expect((await handleSalesUpload(post(form(amazonFull()), "&source=amazon_vtr&mode=preview"), deps)).status).toBe(402);
  });

  it("si no se pueden leer los derechos, falla sin abrir nada", async () => {
    const { deps, calls } = setup({ marketplacesAllowed: async () => { throw new Error("boom"); } });
    const r = await handleSalesUpload(post(form(amazonFull()), "&source=amazon_vtr&mode=save"), deps);
    expect(r.status).toBe(500);
    expect(calls.commit).toEqual([]);
  });

  it("las dos claves son independientes: sin csv_generico pero con csv_marketplaces se importa Amazon y no el CSV", async () => {
    const { deps } = setup({ csvAllowed: async () => false });
    expect((await handleSalesUpload(post(form(amazonFull()), "&source=amazon_vtr&mode=save"), deps)).status).toBe(201);
    const generic = await handleSalesUpload(post(form(GENERIC), "&source=csv_generic"), deps);
    expect(generic.status).toBe(402);
    expect(await json(generic)).toMatchObject({ code: "plan_limit" });
  });
});

describe("archivos que no son lo que se eligió", () => {
  it("el CSV genérico elegido como Amazon o como Shopify, y al revés: error por código, sin guardar ni citar el contenido", async () => {
    const cases: Array<[string, string]> = [
      ["&source=amazon_vtr&mode=preview", GENERIC],
      ["&source=shopify_orders&mode=preview", GENERIC],
      ["&source=shopify_orders&mode=save", amazonFull()],
      ["&source=amazon_vtr&mode=save", shopifyCsv([shopifyOrder()])],
      ["&source=csv_generic", amazonFull()],
    ];
    for (const [q, file] of cases) {
      const { deps, calls } = setup();
      const r = await handleSalesUpload(post(form(file), q), deps);
      expect(r.status, q).toBe(422);
      const body = await json(r);
      expect(["unknown_format", "missing_columns"], q).toContain(body.code);
      expect(JSON.stringify(body)).not.toContain(PII_MARK);
      expect(calls.commit, q).toEqual([]);
    }
  });

  it("un archivo mal formado (comillas sin cerrar, vacío, binario) falla con su código y no guarda", async () => {
    const header = amazonCsv([]).split("\r\n")[0]!;
    const cases: Array<[string, string[]]> = [
      [`${header}\r\n"sin cerrar\tx`, ["unclosed_quotes"]],
      ["\n\n", ["empty_file", "header_missing", "unknown_format"]],
      ["\u0000\u0001\u0002\u0003\u0000\u0000binary", ["not_text", "unknown_format", "header_missing", "missing_columns"]],
    ];
    for (const [file, codes] of cases) {
      const { deps, calls } = setup();
      const r = await handleSalesUpload(post(form(file), "&source=amazon_vtr&mode=preview"), deps);
      expect(r.status).toBe(422);
      expect(codes).toContain((await json(r)).code);
      expect(calls.commit).toEqual([]);
    }
  });
});

describe("topes de tamaño y de filas de Amazon y Shopify", () => {
  it("el tope de Amazon y Shopify (20 MB) es mayor que el del CSV genérico (5 MB) y menor que el duro del lector (30 MB)", () => {
    expect(MARKETPLACE_SALES_LIMITS.maxBytes).toBe(20 * 1024 * 1024);
    expect(maxRequestBytes("amazon_vtr")).toBe(maxRequestBytes("shopify_orders"));
    expect(maxRequestBytes("amazon_vtr")).toBeGreaterThan(MAX_REQUEST_BYTES);
    expect(maxRequestBytes("amazon_vtr")).toBeLessThan(30 * 1024 * 1024);
    expect(maxRequestBytes("csv_generic")).toBe(MAX_REQUEST_BYTES);
  });

  it("Content-Length: lo que pasa de 5 MB se rechaza en el CSV genérico y no en Amazon; pasado el tope de Amazon, 413 sin retener ranuras", async () => {
    const between = String(MAX_REQUEST_BYTES + 1024);
    const { deps } = setup();
    expect((await handleSalesUpload(post(form(GENERIC), "&source=csv_generic", { "content-length": between }), deps)).status).toBe(413);
    expect((await handleSalesUpload(post(form(amazonFull()), "&source=amazon_vtr&mode=preview", { "content-length": between }), deps)).status).toBe(200);
    const over = String(maxRequestBytes("amazon_vtr") + 1);
    for (const source of ["amazon_vtr", "shopify_orders"]) {
      const r = await handleSalesUpload(post(form(amazonFull()), `&source=${source}&mode=preview`, { "content-length": over }), deps);
      expect(r.status, source).toBe(413);
      expect(await json(r)).toMatchObject({ code: "too_large" });
    }
    expect(uploadsInFlight()).toBe(0);
  });

  it("el cuerpo real por encima del tope se corta aunque el Content-Length mienta", async () => {
    const { deps, calls } = setup();
    const chunk = new Uint8Array(1024 * 1024);
    let sent = 0;
    // 30 MB en porciones de 1 MB: pasado el tope de Amazon (20 MB) se corta sin leer el resto.
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        if (sent++ > 30) return c.close();
        c.enqueue(chunk);
      },
    });
    const r = await handleSalesUpload(post(body, "&source=amazon_vtr&mode=preview", { "content-type": "multipart/form-data; boundary=x" }), deps);
    expect(r.status).toBe(413);
    expect(sent).toBeLessThan(30);
    expect(sent).toBeGreaterThan(Math.floor(MAX_REQUEST_BYTES / (1024 * 1024)));
    expect(calls.commit).toEqual([]);
    expect(uploadsInFlight()).toBe(0);
  });

  it("más filas que el tope de lectura: error too_many_rows y nada guardado (los topes de prueba solo pueden bajar)", async () => {
    const { deps, calls } = setup({ readerHooks: { maxRows: 2 } });
    const rows = amazonCsv([amazonRow(), amazonRow(), amazonRow()]);
    const r = await handleSalesUpload(post(form(rows), "&source=amazon_vtr&mode=preview"), deps);
    expect(r.status).toBe(422);
    expect(await json(r)).toMatchObject({ code: "too_many_rows" });
    expect(calls.commit).toEqual([]);
    // Un tope de prueba más alto que el duro no sube nada: el de Amazon sigue en 100.000 filas (probado en el contrato).
    expect(MARKETPLACE_SALES_LIMITS.maxRows).toBe(100_000);
  });
});

describe("partes del multipart (revisión de seguridad H1)", () => {
  const rawPost = (raw: Uint8Array, contentType: string, query = "&source=amazon_vtr&mode=preview") =>
    new Request(`http://localhost/api/app/upload/ventas/?entity=${ENTITY}${query}`, { method: "POST", body: raw as BodyInit, headers: { "content-type": contentType, "content-length": String(raw.byteLength) } });

  it("un cuerpo de ~20 MB con cientos de miles de partes de un byte se rechaza rápido con 422 bad_input, SIN llamar a formData() ni al escritor", async () => {
    const boundary = "----manyparts";
    const part = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="f"; filename="a"\r\n\r\nx\r\n`, "latin1");
    const end = Buffer.from(`--${boundary}--\r\n`, "latin1");
    const n = Math.floor((maxRequestBytes("amazon_vtr") - end.length) / part.length);
    const raw = new Uint8Array(n * part.length + end.length);
    for (let i = 0; i < n; i++) raw.set(part, i * part.length);
    raw.set(end, n * part.length);
    expect(n).toBeGreaterThan(200_000);
    expect(raw.byteLength).toBeLessThanOrEqual(maxRequestBytes("amazon_vtr"));
    const formData = vi.spyOn(Response.prototype, "formData");
    try {
      const { deps, calls } = setup();
      const t0 = performance.now();
      const r = await handleSalesUpload(rawPost(raw, `multipart/form-data; boundary=${boundary}`), deps);
      expect(r.status).toBe(422);
      expect(await json(r)).toMatchObject({ ok: false, code: "bad_input" });
      expect(formData).not.toHaveBeenCalled();
      expect(calls.commit).toEqual([]);
      expect(performance.now() - t0).toBeLessThan(1_500);
      expect(uploadsInFlight()).toBe(0);
    } finally {
      formData.mockRestore();
    }
  });

  it("un Content-Type multipart sin boundary utilizable se rechaza sin analizar el cuerpo", async () => {
    const formData = vi.spyOn(Response.prototype, "formData");
    try {
      const { deps } = setup();
      for (const ct of ["multipart/form-data", "multipart/form-data; boundary=", `multipart/form-data; boundary=${"x".repeat(71)}`]) {
        const r = await handleSalesUpload(rawPost(new TextEncoder().encode("x"), ct), deps);
        expect(r.status, ct).toBe(422);
        expect(await json(r)).toMatchObject({ code: "bad_input" });
      }
      expect(formData).not.toHaveBeenCalled();
    } finally {
      formData.mockRestore();
    }
  });

  it("cinco partes ya se rechazan; las cuatro del formulario de Shopify (file, notice, confirmPartial, pricesIncludeVat) pasan", async () => {
    const { deps, calls } = setup();
    const orders = shopifyCsv([shopifyOrder()]);
    const five = form(orders, { confirmPartial: "1", pricesIncludeVat: "1", extra: "x" });
    const r5 = await handleSalesUpload(post(five, "&source=shopify_orders&mode=save"), deps);
    expect(r5.status).toBe(422);
    expect(calls.commit).toEqual([]);
    const four = form(orders, { confirmPartial: "1", pricesIncludeVat: "1" });
    const r4 = await handleSalesUpload(post(four, "&source=shopify_orders&mode=save"), deps);
    expect(r4.status).toBe(201);
    expect(calls.commit).toHaveLength(1);
  });
});
