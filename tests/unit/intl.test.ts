import { describe, expect, it } from "vitest";
import { hubCopy, intlAlternates, intlPages, intlPagesOf, intlPath, isIntlIndexable, alternatesForEsPath } from "@/content/intl";
import { intentKeys, intlLocales } from "@/content/intl/types";
import { ui } from "@/content/intl/ui";
import { leadSchema } from "@/lib/leads/schema";
import { clientEmail } from "@/lib/leads/format";

describe("captación internacional (#40–#47)", () => {
  it("hay una página por intención e idioma, con slug único", () => {
    for (const l of intlLocales) expect(intlPagesOf(l).map((p) => p.key).sort()).toEqual([...intentKeys].sort());
    const paths = intlPages.map(intlPath);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it("títulos, descripciones y H1 no se repiten entre páginas", () => {
    for (const f of ["metaTitle", "metaDescription", "h1"] as const) {
      const v = intlPages.map((p) => p[f]);
      expect(new Set(v).size, f).toBe(v.length);
    }
  });

  it("los slugs pactados en los issues existen", () => {
    const want = [
      "/en/epr-authorised-representative-spain/", "/fr/mandataire-rep-espagne/", "/de/epr-bevollmaechtigter-spanien/",
      "/en/packaging-registration-spain/", "/fr/enregistrement-emballages-espagne/", "/de/verpackungsregistrierung-spanien/",
      "/en/vat-registration-spain/", "/fr/immatriculation-tva-espagne/", "/de/umsatzsteuerregistrierung-spanien/",
      "/en/fiscal-representative-spain/", "/fr/representant-fiscal-espagne/", "/de/fiskalvertreter-spanien/",
      "/en/ecommerce-lawyer-spain/", "/fr/avocat-ecommerce-espagne/", "/de/e-commerce-anwalt-spanien/",
      "/en/gpsr-compliance-spain/", "/fr/conformite-rsgp-espagne/", "/de/gpsr-konformitaet-spanien/",
      "/en/selling-on-amazon-spain/", "/fr/vendre-sur-amazon-espagne/", "/de/auf-amazon-spanien-verkaufen/",
    ];
    expect(intlPages.map(intlPath).sort()).toEqual(want.sort());
  });

  it("hreflang recíproco: cada versión apunta a las mismas, y a sí misma", () => {
    for (const p of intlPages) {
      const alt = intlAlternates(p.key);
      expect(alt[p.locale]).toContain(intlPath(p));
      expect(alt["x-default"]).toBe(alt.en);
      for (const l of intlLocales) expect(intlAlternates(intlPagesOf(l).find((q) => q.key === p.key)!.key)).toEqual(alt);
    }
  });

  it("solo representación fiscal tiene equivalente español", () => {
    expect(intlPages.filter((p) => p.esPath).map((p) => p.key)).toEqual(["fiscal-rep", "fiscal-rep", "fiscal-rep"]);
  });

  it("sin revisión nada es indexable ni la página española enlaza a versiones sin revisar", () => {
    expect(intlPages.some(isIntlIndexable)).toBe(false);
    expect(alternatesForEsPath("/servicios/representacion-fiscal/")).toBeUndefined();
    for (const p of intlPages) expect(p.review.capacity).toBe("pending");
  });

  it("textos de interfaz y hub completos en los tres idiomas", () => {
    for (const l of intlLocales) {
      expect(ui[l].form.needs).toHaveLength(8);
      expect(hubCopy[l].trust.length).toBeGreaterThanOrEqual(3);
    }
  });

  it("el esquema de leads acepta el embudo internacional y rechaza códigos inventados", () => {
    const base = { funnel: "intl", locale: "fr", name: "Test", email: "a@b.fr", privacy: true };
    expect(leadSchema.safeParse({ ...base, intl: { country: "FR", needs: ["vat"] } }).success).toBe(true);
    expect(leadSchema.safeParse({ ...base, intl: { country: "XX", needs: ["vat"] } }).success).toBe(false);
    expect(leadSchema.safeParse({ ...base, locale: "it" }).success).toBe(false);
  });

  it("la confirmación al cliente sale en su idioma", () => {
    const lead = leadSchema.parse({ funnel: "intl", locale: "de", name: "Test", email: "a@b.de", privacy: true });
    const mail = clientEmail({ ...lead, reference: "ECC-20261128-ABCDEF", receivedAt: "2026-11-28T10:00:00Z", status: "nuevo", notification: { team: "pendiente", client: "pendiente" } } as never);
    expect(JSON.stringify(mail)).toMatch(/Anfrage|Referenz/);
  });
});
