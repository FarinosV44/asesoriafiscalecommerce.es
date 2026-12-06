import { describe, expect, it } from "vitest";
import { getPage } from "@/content/registry";
import { feesByIntent, feesByEsSlug, formatFee } from "@/content/fees";
import { pricesByEsSlug } from "@/content/prices";
import { AREA_ORDER, SERVICE_CATALOG, SERVICE_IDS, eligibleFor, feeOf, firstServiceForCode, isClosedPrice, perUnitWords, priceView, resolveServiceParam, serviceById } from "@/content/service-catalog";
import { serviceOptions } from "@/content/catalog";

const PROVIDER = { directo: "direct", colaborador: "collaborator", mixto: "mixed" } as const;

describe("catálogo de servicios de /app/servicios/ (D9)", () => {
  it("ids únicos y con la forma del contrato (cases.service_id y futuro item_id del cobro)", () => {
    expect(new Set(SERVICE_IDS).size).toBe(SERVICE_IDS.length);
    for (const id of SERVICE_IDS) expect(id).toMatch(/^[a-z0-9-]{1,40}$/);
  });

  it("cada precio apunta a una entrada que existe en fees.ts o prices.ts y el importe sale de ahí", () => {
    for (const s of SERVICE_CATALOG) {
      const fee = feeOf(s.price);
      expect(fee, s.id).toBeTruthy();
      // Mismo importe que la fuente única; la periodicidad, con palabras como la cuota de los encargos («al año», «per year»).
      expect(priceView(s, "es").text, s.id).toBe(perUnitWords(formatFee(fee!, "es"), "es"));
      expect(priceView(s, "en").text, s.id).toBe(perUnitWords(formatFee(fee!, "en"), "en"));
      expect(priceView(s, "es").text, s.id).not.toMatch(/\/(año|mes)/);
      expect(priceView(s, "en").text, s.id).not.toMatch(/\/(year|month)/);
      expect(priceView(s, "es").text, s.id).toMatch(/IVA/);
      expect(priceView(s, "en").text, s.id).toMatch(/VAT/);
    }
  });

  it("precio cerrado = una cifra sin «desde» ni rango (D-045); el resto es presupuesto", () => {
    const fixed = SERVICE_CATALOG.filter((s) => priceView(s, "es").kind === "fixed").map((s) => s.id);
    expect(fixed).toEqual(expect.arrayContaining(["oss-registration", "ioss-registration", "roi-registration", "eori-registration", "legal-consultation", "epr-packaging-registration", "epr-authorised-rep"]));
    for (const id of ["vat-registration", "fiscal-representation", "oss-returns", "gpsr-responsible-person", "legal-texts"]) expect(priceView(serviceById(id)!, "es").kind, id).toBe("quote");
    expect(priceView(serviceById("gpsr-responsible-person")!, "es").text).toMatch(/ al año \+ IVA$/);
    expect(priceView(serviceById("gpsr-responsible-person")!, "en").text).toMatch(/ per year \+ VAT$/);
    expect(isClosedPrice({ from: 10, unit: "once" })).toBe(true);
    expect(isClosedPrice({ from: 10, unit: "once", startingAt: true })).toBe(false);
    expect(isClosedPrice({ from: 10, to: 20, unit: "year" })).toBe(false);
    expect(isClosedPrice(null)).toBe(false);
  });

  it("el modo coincide con el `provider` de la página pública que lo respalda", () => {
    for (const s of SERVICE_CATALOG) {
      const page = getPage("servicio", s.pageSlug) ?? getPage("solucion", s.pageSlug);
      expect(page, `${s.id}: página ${s.pageSlug}`).toBeTruthy();
      expect(s.mode, s.id).toBe(PROVIDER[page!.provider]);
    }
  });

  it("las claves de precio existen en las fuentes (sin índices huérfanos)", () => {
    for (const s of SERVICE_CATALOG) {
      if (s.price.source === "prices") expect(pricesByEsSlug[s.price.key], s.id).toBeTruthy();
      if (s.price.source === "fees-intent") expect(feesByIntent[s.price.key], s.id).toBeTruthy();
      if (s.price.source === "fees-es") expect(feesByEsSlug[s.price.key], s.id).toBeTruthy();
    }
  });

  it("no hay servicios que la matriz jurídica descarta (intermediario IOSS, representante RAEE o de pilas) ni líneas de AFD", () => {
    const text = SERVICE_CATALOG.map((s) => `${s.id} ${s.title.en} ${s.title.es}`).join("\n").toLowerCase();
    expect(text).not.toMatch(/intermediar|intermediary/);
    expect(text).not.toMatch(/irpf|autónomo|payroll|nómina|renta/);
    for (const s of SERVICE_CATALOG.filter((x) => /weee|batter/.test(x.id))) {
      expect(s.id).toMatch(/registration/);
      expect(s.title.en).not.toMatch(/representative/i);
      expect(s.eligibility?.establishedIn).toBe("ES");
    }
  });

  it("las representaciones y el GPSR están sujetos a aceptación previa del encargo", () => {
    for (const id of ["fiscal-representation", "epr-authorised-rep", "gpsr-responsible-person"]) expect(serviceById(id)!.prior, id).toBe(true);
  });

  it("elegibilidad por país de establecimiento", () => {
    const ioss = serviceById("ioss-registration")!;
    expect(eligibleFor(ioss, "DE", true)).toBe(true);
    expect(eligibleFor(ioss, "ES", true)).toBe(true);
    expect(eligibleFor(ioss, "CN", false)).toBe(false);
    const weee = serviceById("weee-registration")!;
    expect(eligibleFor(weee, "ES", true)).toBe(true);
    expect(eligibleFor(weee, "DE", true)).toBe(false);
    expect(eligibleFor(serviceById("oss-registration")!, "CN", false)).toBe(true);
  });

  it("?servicio= acepta un id del catálogo o un código del catálogo común (D-051) y rechaza el resto", () => {
    expect(resolveServiceParam("oss-registration")).toBe("oss-registration");
    expect(resolveServiceParam("general")).toBe("general");
    expect(resolveServiceParam("oss")).toBe("oss-registration");
    expect(resolveServiceParam(["legal", "x"])).toBe("legal-consultation");
    expect(resolveServiceParam("<script>")).toBeUndefined();
    expect(resolveServiceParam(undefined)).toBeUndefined();
    expect(firstServiceForCode("nope")).toBeUndefined();
    for (const o of serviceOptions) expect(resolveServiceParam(o.code), o.code).toSatisfy((v: string | undefined) => v === undefined || SERVICE_IDS.includes(v));
  });

  it("las áreas del orden de pantalla cubren todos los servicios", () => {
    for (const s of SERVICE_CATALOG) expect(AREA_ORDER).toContain(s.area);
  });
});
