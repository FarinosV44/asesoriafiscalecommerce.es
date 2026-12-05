import { describe, expect, it } from "vitest";
import { hubCopy, intlAlternates, intlPages, intlPagesOf, intlPath, isIntlIndexable, alternatesForEsPath } from "@/content/intl";
import { intentKeys, intlLocales } from "@/content/intl/types";
import { ui } from "@/content/intl/ui";
import { leadSchema } from "@/lib/leads/schema";
import { clientEmail } from "@/lib/leads/format";

describe("captación internacional (#40–#47, #64)", () => {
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
      // #64: italiano y neerlandés
      "/it/rappresentante-autorizzato-epr-spagna/", "/it/registrazione-imballaggi-spagna/", "/it/partita-iva-spagnola/",
      "/it/rappresentante-fiscale-spagna/", "/it/avvocato-e-commerce-spagna/", "/it/conformita-gpsr-spagna/", "/it/vendere-su-amazon-spagna/",
      "/nl/epr-vertegenwoordiger-spanje/", "/nl/registratie-verpakkingen-spanje/", "/nl/spaans-btw-nummer/",
      "/nl/fiscaal-vertegenwoordiger-spanje/", "/nl/advocaat-e-commerce-spanje/", "/nl/gpsr-conformiteit-spanje/", "/nl/verkopen-op-amazon-spanje/",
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

  it("solo EPR, representación fiscal y GPSR tienen equivalente español, en los cinco idiomas", () => {
    const keys = new Set(intlPages.filter((p) => p.esPath).map((p) => p.key));
    expect([...keys].sort()).toEqual(["epr-rep", "fiscal-rep", "gpsr"]);
    expect(intlPages.filter((p) => p.esPath)).toHaveLength(15);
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
    expect(leadSchema.safeParse({ ...base, locale: "pt" }).success).toBe(false);
    expect(leadSchema.safeParse({ ...base, intl: { country: "IT", needs: ["epr-rep"], materials: ["glass"], tonnes: "1-15", flow: "household" } }).success).toBe(true);
    expect(leadSchema.safeParse({ ...base, intl: { country: "IT", needs: ["epr-rep"], materials: ["uranium"] } }).success).toBe(false);
  });

  it("la confirmación al cliente sale en su idioma", () => {
    const lead = leadSchema.parse({ funnel: "intl", locale: "de", name: "Test", email: "a@b.de", privacy: true });
    const mail = clientEmail({ ...lead, reference: "ECC-20261128-ABCDEF", receivedAt: "2026-11-28T10:00:00Z", status: "nuevo", notification: { team: "pendiente", client: "pendiente" } } as never);
    expect(JSON.stringify(mail)).toMatch(/Anfrage|Referenz/);
  });
});

describe("seis idiomas y oferta comercial (#61–#64)", () => {
  it("cada idioma extranjero tiene sus siete páginas y la confirmación al cliente en su idioma", async () => {
    const { clientEmail } = await import("@/lib/leads/format");
    for (const l of ["it", "nl"] as const) {
      expect(intlPagesOf(l)).toHaveLength(7);
      const lead = leadSchema.parse({ funnel: "intl", locale: l, name: "Test", email: "a@b.it", privacy: true });
      const mail = clientEmail({ ...lead, reference: "ECC-20261130-ABCDEF", receivedAt: "2026-11-30T10:00:00Z", status: "nuevo", notification: { team: "pendiente", client: "pendiente" } } as never);
      expect(mail.subject).toContain("ECC-20261130-ABCDEF");
      expect(mail.subject).not.toMatch(/Hemos recibido/);
    }
  });

  it("EPR, envases, IVA, fiscal y GPSR llevan modalidades y resultados en los cinco idiomas, sin precios", () => {
    for (const p of intlPages.filter((x) => ["epr-rep", "packaging", "vat", "fiscal-rep", "gpsr"].includes(x.key))) {
      expect(p.modalities?.length, `${p.locale} ${p.key}`).toBeGreaterThanOrEqual(3);
      expect(p.outcomes?.length).toBeGreaterThanOrEqual(3);
      expect(JSON.stringify(p)).not.toMatch(/\d+\s?€|€\s?\d+|EUR\s?\d+/);
    }
  });

  it("ninguna página atribuye nivel nativo ni promete aceptación automática de la representación", () => {
    for (const p of intlPages) {
      expect(JSON.stringify(p).toLowerCase()).not.toMatch(/native speaker|muttersprachl|madrelingua|moedertaal|langue maternelle|guaranteed|garantiert|garantito|gegarandeerd/);
    }
  });
});

describe("honorarios orientativos (D-037)", () => {
  it("se formatean por idioma, sin IVA, y lo no tarifado queda como presupuesto a medida", async () => {
    const { formatFee, feesByIntent, feesByEsSlug } = await import("@/content/fees");
    expect(formatFee({ from: 350, to: 490, unit: "year" }, "es")).toMatch(/^350\s?–490\s?€\/año \+ IVA$/);
    expect(formatFee({ from: 90, unit: "each", startingAt: true }, "en")).toBe("from €90 per return + VAT");
    // El espacio entre la cifra y «€» es duro (U+00A0): la cifra y el símbolo no se separan en dos líneas.
    expect(formatFee({ from: 119, unit: "month", startingAt: true }, "es")).toBe("desde 119 €/mes + IVA");
    expect(formatFee(null, "de")).toBe("Individuelles Angebot");
    // Cada lista de honorarios tiene tantas entradas como modalidades en todas las lenguas.
    for (const p of intlPages) {
      const f = feesByIntent[p.key];
      if (f && p.modalities) expect(f.length, `${p.locale} ${p.key}`).toBe(p.modalities.length);
    }
    expect(Object.keys(feesByEsSlug).sort()).toEqual(["gpsr-seguridad-productos", "representacion-fiscal", "representante-autorizado-epr"]);
  });
});
