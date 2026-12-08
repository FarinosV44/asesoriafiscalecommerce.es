/**
 * Plantillas de presupuesto del superadmin (D-092): cada id de catálogo existe, los importes salen SIEMPRE de la fuente única (fees.ts,
 * prices.ts), lo que no tiene precio publicado sale vacío con «{{precio}}» y no se puede guardar así, los dos idiomas son paralelos,
 * no hay nombres de clientes y el texto solo lo importa código de servidor.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { feesByEsSlug, feesByIntent } from "@/content/fees";
import { pricesByEsSlug } from "@/content/prices";
import { feeOf, SERVICE_CATALOG } from "@/content/service-catalog";
import { emptyOfferForm, type OfferFormValues } from "@/lib/offers/form-values";
import { centsToInput } from "@/lib/offers/money";
import { hasUnfilledPlaceholder } from "@/lib/offers/placeholders";
import { parseOfferForm } from "@/server/admin/offers-form";
import { buildOfferCatalog, OFFER_EXTRA_PRICE_REFS } from "@/server/offers/catalog-data";

vi.mock("server-only", () => ({}));

const T = await import("@/server/offers/templates");
const { OFFER_TEMPLATE_DEFS, OFFER_TEMPLATE_ID_RE, PRICE_PLACEHOLDER, FNMT_REPRESENTATIVE_CERTIFICATE_CENTS, buildOfferTemplate, listOfferTemplates, isOfferTemplateId } = T;

const LANGS = ["es", "en"] as const;
const catalog = buildOfferCatalog();
const builtAll = OFFER_TEMPLATE_DEFS.flatMap((d) => LANGS.map((lang) => ({ id: d.id, lang, built: buildOfferTemplate(d.id, lang)! })));

describe("el conjunto de plantillas", () => {
  it("incluye los paquetes pedidos, con ids únicos y válidos para la URL", () => {
    const ids = OFFER_TEMPLATE_DEFS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(OFFER_TEMPLATE_ID_RE);
    expect(ids).toEqual([
      "alta-iva-extracomunitaria",
      "roi-vies-nif-espanol",
      "alta-iva-ue-stock-espana",
      "gestion-iva-espana",
      "oss-alta-declaraciones",
      "envases-epr-espana-establecida",
      "envases-epr-espana-no-establecida",
      "envases-lucid-alemania",
    ]);
  });

  it("cada id de catálogo existe y se resuelve en los dos idiomas", () => {
    const known = new Set(catalog.map((c) => c.id));
    for (const d of OFFER_TEMPLATE_DEFS) {
      for (const it of d.items) if (it.catalogId !== undefined) expect(known.has(it.catalogId), `${d.id}: ${it.catalogId}`).toBe(true);
      for (const lang of LANGS) expect(() => buildOfferTemplate(d.id, lang)).not.toThrow();
    }
  });

  it("un id desconocido o hostil da null (nunca lanza ni toca nada)", () => {
    for (const id of ["", "nada", "../../etc", undefined, null, 7, ["alta-iva-extracomunitaria"], "ALTA-IVA-EXTRACOMUNITARIA", "__proto__"]) {
      expect(buildOfferTemplate(id, "es"), String(id)).toBeNull();
      expect(isOfferTemplateId(id), String(id)).toBe(false);
    }
    expect(isOfferTemplateId("gestion-iva-espana")).toBe(true);
  });

  it("la plantilla pone título, periodicidad, vigencia, condiciones y el idioma en el formulario", () => {
    for (const { built, lang, id } of builtAll) {
      const v = built.values;
      expect(v.title.length, id).toBeGreaterThan(5);
      expect(v.title.length).toBeLessThanOrEqual(200);
      expect(v.conditions.length).toBeGreaterThan(20);
      expect(v.conditions.length).toBeLessThanOrEqual(8000);
      expect(v.lang).toBe(lang);
      expect(["one_off", "month", "quarter", "year"]).toContain(v.billing_interval);
      expect(Number(v.validity_days)).toBeGreaterThanOrEqual(1);
      expect(Number(v.validity_days)).toBeLessThanOrEqual(90);
      expect(v.recipient_email).toBe("");
      expect(v.items.length).toBeGreaterThan(0);
      expect(v.items.some((i) => (i.kind ?? "fee") === "fee")).toBe(true);
      for (const i of v.items) expect(i.description.length, `${id}: ${i.description}`).toBeLessThanOrEqual(200);
      // Los textos que ve el destinatario no llevan huecos: solo las partidas sin precio publicado.
      expect(hasUnfilledPlaceholder(v.title, v.conditions), id).toBe(false);
    }
  });
});

describe("los importes salen de la fuente única", () => {
  const sourceCents = (catalogId: string): number | null => {
    const s = SERVICE_CATALOG.find((x) => x.id === catalogId);
    const ref = s ? s.price : OFFER_EXTRA_PRICE_REFS.find((x) => x.id === catalogId)!.price;
    const fee = feeOf(ref);
    return fee ? fee.from * 100 : null;
  };

  it("cada partida con id de catálogo lleva exactamente el importe publicado (desde × 100) y nada más", () => {
    for (const d of OFFER_TEMPLATE_DEFS) {
      const built = buildOfferTemplate(d.id, "es")!;
      d.items.forEach((it, i) => {
        const row = built.values.items[i]!;
        if (it.catalogId !== undefined) {
          const cents = sourceCents(it.catalogId);
          expect(row.price, `${d.id}: ${it.catalogId}`).toBe(cents === null ? "" : centsToInput(cents));
        } else if (it.fixedCents !== undefined) {
          expect(row.price).toBe(centsToInput(it.fixedCents));
        } else {
          expect(row.price, `${d.id}: sin precio publicado`).toBe("");
        }
      });
    }
  });

  it("la única cifra propia es el certificado de la FNMT (suplido de 24 €) y va como suplido", () => {
    expect(FNMT_REPRESENTATIVE_CERTIFICATE_CENTS).toBe(2400);
    const own = OFFER_TEMPLATE_DEFS.flatMap((d) => d.items.filter((i) => i.fixedCents !== undefined).map((i) => ({ d: d.id, i })));
    expect(own).toHaveLength(1);
    expect(own[0]!.d).toBe("alta-iva-extracomunitaria");
    expect(own[0]!.i.kind).toBe("suplido");
    const built = buildOfferTemplate("alta-iva-extracomunitaria", "es")!;
    const row = built.values.items.find((i) => i.price === "24,00")!;
    expect(row.kind).toBe("suplido");
    expect(row.description).toMatch(/FNMT/);
    expect(row.description).toContain("24,00 €");
    expect(buildOfferTemplate("alta-iva-extracomunitaria", "en")!.values.items.find((i) => i.price === "24,00")!.description).toContain("€24.00");
  });

  describe("un cambio de precio en fees.ts o prices.ts llega a la plantilla", () => {
    const repAnnual = feesByEsSlug["representacion-fiscal"]![1]!.from;
    const nifAlta = feesByEsSlug["representacion-fiscal"]![0]!.from;
    const eprRepAnnual = feesByIntent["epr-rep"]![1]!.from;
    const ossRet = pricesByEsSlug["oss-ioss"]![1]!.fee!.from;
    afterEach(() => {
      feesByEsSlug["representacion-fiscal"]![1]!.from = repAnnual;
      feesByEsSlug["representacion-fiscal"]![0]!.from = nifAlta;
      feesByIntent["epr-rep"]![1]!.from = eprRepAnnual;
      pricesByEsSlug["oss-ioss"]![1]!.fee!.from = ossRet;
    });

    it("fees.ts: la representación fiscal del primer año", () => {
      feesByEsSlug["representacion-fiscal"]![1]!.from = 777;
      const row = buildOfferTemplate("alta-iva-extracomunitaria", "es")!.values.items.find((i) => i.description.startsWith("Representación fiscal"))!;
      expect(row.price).toBe("777,00");
    });

    it("fees.ts: el NIF y alta de la representación fiscal y la representación anual de envases", () => {
      feesByEsSlug["representacion-fiscal"]![0]!.from = 321;
      expect(buildOfferTemplate("alta-iva-extracomunitaria", "es")!.values.items[0]!.price).toBe("321,00");
      feesByIntent["epr-rep"]![1]!.from = 555;
      expect(buildOfferTemplate("envases-epr-espana-no-establecida", "es")!.values.items[1]!.price).toBe("555,00");
    });

    it("prices.ts: las declaraciones OSS y el texto de las condiciones con la tarifa publicada", () => {
      pricesByEsSlug["oss-ioss"]![1]!.fee!.from = 99;
      const oss = buildOfferTemplate("oss-alta-declaraciones", "es")!.values;
      expect(oss.items.find((i) => i.quantity === "4")!.price).toBe("99,00");
      expect(oss.conditions).toMatch(/99\s€/);
      expect(buildOfferTemplate("oss-alta-declaraciones", "en")!.values.conditions).toContain("€99");
    });
  });

  it("los precios «desde» o en rango se avisan como importe de partida a confirmar", () => {
    const built = buildOfferTemplate("alta-iva-extracomunitaria", "es")!;
    const labels = built.approximate.map((a) => a.label);
    expect(labels).toContain("Representación fiscal en España, primer año");
    expect(built.approximate.find((a) => a.label.startsWith("Representación fiscal"))!.priceText).toMatch(/590–900/);
    // Un precio cerrado no se avisa.
    expect(labels.some((l) => l.includes("ROI"))).toBe(false);
  });
});

describe("lo que no tiene precio publicado sale vacío con «{{precio}}» y no se guarda hasta completarlo", () => {
  it("importe vacío si y solo si la descripción lleva el marcador (honorarios y suplidos)", () => {
    for (const { built, id, lang } of builtAll) {
      for (const it of built.values.items) {
        expect(it.price === "", `${id}/${lang}: ${it.description}`).toBe(it.description.includes(PRICE_PLACEHOLDER));
      }
      expect(built.pending, id).toEqual(built.values.items.filter((i) => i.price === "").map((i) => i.description));
    }
  });

  it("las partidas que la petición señala llevan marcador y sin importe", () => {
    const pendingOf = (id: string) => buildOfferTemplate(id, "es")!.pending.join(" | ");
    expect(pendingOf("alta-iva-extracomunitaria")).toMatch(/NIF-M/);
    expect(pendingOf("alta-iva-extracomunitaria")).toMatch(/FNMT/);
    expect(pendingOf("alta-iva-extracomunitaria")).toMatch(/Traducciones juradas/);
    expect(pendingOf("alta-iva-extracomunitaria")).toMatch(/Notaría/);
    expect(pendingOf("alta-iva-extracomunitaria")).toMatch(/Apostilla/);
    expect(pendingOf("roi-vies-nif-espanol")).toMatch(/situación censal/);
    expect(pendingOf("alta-iva-ue-stock-espana")).toMatch(/NIF-N/);
    expect(pendingOf("alta-iva-ue-stock-espana")).toMatch(/Traducciones juradas/);
    expect(pendingOf("alta-iva-ue-stock-espana")).toMatch(/Notaría/);
    expect(pendingOf("gestion-iva-espana")).toMatch(/a cero/);
    // Con el precio publicado, nada que completar.
    expect(pendingOf("envases-lucid-alemania")).toBe("");
    expect(pendingOf("oss-alta-declaraciones")).toBe("");
    expect(pendingOf("envases-epr-espana-establecida")).toBe("");
    expect(pendingOf("envases-epr-espana-no-establecida")).toBe("");
  });

  it("la lista del panel cuenta las partidas por completar", () => {
    const list = listOfferTemplates();
    for (const e of list) expect(e.pendingCount, e.id).toBe(buildOfferTemplate(e.id, "es")!.pending.length);
    expect(list.find((e) => e.id === "alta-iva-extracomunitaria")!.pendingCount).toBe(5);
  });

  const withRecipient = (v: OfferFormValues, extra: Partial<OfferFormValues> = {}): OfferFormValues => ({ ...v, recipient_email: "cliente@example.com", ...extra });

  it("el servidor rechaza cada plantilla tal cual: primero el importe vacío de la primera partida pendiente", () => {
    for (const { built, id, lang } of builtAll) {
      if (built.pending.length === 0) continue;
      const r = parseOfferForm(withRecipient(built.values), { recurringOpen: true });
      const firstPending = built.values.items.findIndex((i) => i.price === "");
      expect(r, `${id}/${lang}`).toEqual({ ok: false, error: "importe", row: firstPending });
    }
  });

  it("con el importe puesto pero el marcador sin borrar, sigue sin guardarse («huecos»); con ambos, se guarda", () => {
    for (const { built, id, lang } of builtAll) {
      const priced = { ...built.values, items: built.values.items.map((i) => (i.price === "" ? { ...i, price: "100,00" } : i)) };
      const r1 = parseOfferForm(withRecipient(priced), { recurringOpen: true });
      if (built.pending.length > 0) expect(r1, `${id}/${lang}`).toEqual({ ok: false, error: "huecos" });
      const clean = { ...priced, items: priced.items.map((i) => ({ ...i, description: i.description.replaceAll(PRICE_PLACEHOLDER, "").trim() })) };
      const r2 = parseOfferForm(withRecipient(clean), { recurringOpen: true });
      expect(r2.ok, `${id}/${lang}: ${JSON.stringify(r2)}`).toBe(true);
    }
  });

  it("las plantillas de pago único con todo el precio publicado se guardan tal cual", () => {
    for (const id of ["oss-alta-declaraciones", "envases-epr-espana-establecida", "envases-epr-espana-no-establecida", "envases-lucid-alemania"]) {
      for (const lang of LANGS) {
        const r = parseOfferForm(withRecipient(buildOfferTemplate(id, lang)!.values), { recurringOpen: false });
        expect(r.ok, `${id}/${lang}: ${JSON.stringify(r)}`).toBe(true);
      }
    }
  });

  it("la cuota recurrente sigue cerrada: la plantilla mensual lo avisa y no se guarda con la puerta cerrada", () => {
    const built = buildOfferTemplate("gestion-iva-espana", "es")!;
    expect(built.recurring).toBe(true);
    expect(built.values.billing_interval).toBe("month");
    const filled = { ...built.values, items: built.values.items.map((i) => ({ ...i, price: i.price || "50,00", description: i.description.replaceAll(PRICE_PLACEHOLDER, "").trim() })) };
    expect(parseOfferForm(withRecipient(filled), { recurringOpen: false })).toEqual({ ok: false, error: "recurrente-bloqueado" });
    expect(parseOfferForm(withRecipient(filled), { recurringOpen: true }).ok).toBe(true);
    for (const id of ["oss-alta-declaraciones", "alta-iva-extracomunitaria"]) expect(buildOfferTemplate(id, "es")!.recurring).toBe(false);
  });
});

describe("revisión independiente de D-092", () => {
  const descs = (id: string, lang: "es" | "en" = "es") => buildOfferTemplate(id, lang)!.values.items.map((i) => i.description);

  it("M1: LUCID es preparación del registro, que presenta la propia empresa (catálogo, plantilla y condiciones)", () => {
    const es = catalog.find((c) => c.id === "x-lucid-registration")!;
    expect(es.label.es).toBe("Preparación del registro en LUCID (lo presenta la propia empresa) y coordinación del sistema dual");
    expect(es.label.en).toBe("Preparation of the LUCID registration (filed by the company itself) and dual system coordination");
    for (const lang of LANGS) {
      const v = buildOfferTemplate("envases-lucid-alemania", lang)!.values;
      expect(v.items[0]!.description).toBe(es.label[lang]);
      expect(v.title + v.conditions).not.toMatch(/Registro en LUCID y|LUCID registration and/);
    }
    expect(buildOfferTemplate("envases-lucid-alemania", "es")!.values.conditions).toMatch(/lo presenta la propia empresa/);
  });

  it("M2: el EPR de España no cobra dos veces el registro (variantes establecida y no establecida)", () => {
    const est = OFFER_TEMPLATE_DEFS.find((d) => d.id === "envases-epr-espana-establecida")!;
    const non = OFFER_TEMPLATE_DEFS.find((d) => d.id === "envases-epr-espana-no-establecida")!;
    expect(est.items.map((i) => i.catalogId)).toEqual(["epr-packaging-registration"]);
    expect(non.items.map((i) => i.catalogId)).toEqual(["epr-authorised-rep", "x-epr-rep-annual"]);
    expect(non.items.map((i) => i.catalogId)).not.toContain("epr-packaging-registration");
    // La representación anual sale de fees.ts (epr-rep, índice 1): rango publicado, importe base a confirmar.
    expect(catalog.find((c) => c.id === "x-epr-rep-annual")!.cents).toBe(feesByIntent["epr-rep"]![1]!.from * 100);
    expect(buildOfferTemplate("envases-epr-espana-no-establecida", "es")!.approximate.map((a) => a.priceText).join(" ")).toMatch(/420–590/);
    expect(buildOfferTemplate("envases-epr-espana-no-establecida", "es")!.values.conditions).toMatch(/representación anual/);
    expect(buildOfferTemplate("envases-epr-espana-no-establecida", "en")!.values.conditions).toMatch(/annual representation/);
  });

  it("M3: el alta de la empresa de fuera de la UE usa el honorario publicado de «NIF y alta»; la de la UE sale sin precio", () => {
    const non = OFFER_TEMPLATE_DEFS.find((d) => d.id === "alta-iva-extracomunitaria")!;
    expect(non.items.map((i) => i.catalogId)).toContain("fiscal-representation");
    expect(non.items.map((i) => i.catalogId)).not.toContain("x-census-registration");
    expect(buildOfferTemplate("alta-iva-extracomunitaria", "es")!.values.items[0]!.price).toBe(centsToInput(feesByEsSlug["representacion-fiscal"]![0]!.from * 100));
    const eu = buildOfferTemplate("alta-iva-ue-stock-espana", "es")!;
    expect(eu.values.items[0]!.price).toBe("");
    expect(eu.values.items[0]!.description).toContain("{{precio}}");
    expect(eu.staffNotes.join(" ")).toMatch(/Precio a decidir por el propietario/);
  });

  it("M4: el OSS lo dice en las condiciones y en las notas del personal", () => {
    expect(buildOfferTemplate("oss-alta-declaraciones", "es")!.values.conditions).toContain("empresas establecidas en España o de fuera de la UE que expiden desde España");
    expect(buildOfferTemplate("oss-alta-declaraciones", "en")!.values.conditions).toMatch(/established in Spain, or outside the EU and shipping from Spain/);
    expect(buildOfferTemplate("oss-alta-declaraciones", "es")!.staffNotes.join(" ")).toContain("expiden desde España");
  });

  it("L1, L2, L3, L6: certificado de la FNMT en inglés, UE con apoderamiento y suplidos, y notas del personal", () => {
    expect(descs("alta-iva-extracomunitaria", "en").join(" ")).toContain("sole director or joint and several director");
    expect(descs("alta-iva-extracomunitaria", "en").join(" ")).toContain("at FNMT's published rate");
    const notes = buildOfferTemplate("alta-iva-extracomunitaria", "es")!.staffNotes.join(" ");
    expect(notes).toMatch(/no incluye el IVA del certificado de la FNMT/);
    expect(notes).toMatch(/164\.Uno\.7/);
    expect(notes).toMatch(/Noruega/);
    expect(notes).toMatch(/notario o la apostilla, borra esas líneas/);
    const eu = buildOfferTemplate("alta-iva-ue-stock-espana", "es")!;
    expect(eu.values.conditions).toContain("no está obligada a nombrar representante fiscal a efectos del IVA; presentamos el alta en su nombre con su apoderamiento");
    expect(eu.values.items.filter((i) => i.kind === "suplido").map((i) => i.description).join(" ")).toMatch(/Traducciones juradas[\s\S]*Notaría/);
    expect(eu.values.items.filter((i) => i.kind === "suplido").every((i) => i.price === "")).toBe(true);
  });

  it("L4: los avisos de cuota cerrada solo salen mientras las cuotas sigan cerradas", () => {
    const closed = buildOfferTemplate("gestion-iva-espana", "es", catalog, { recurringOpen: false })!;
    const open = buildOfferTemplate("gestion-iva-espana", "es", catalog, { recurringOpen: true })!;
    expect(closed.recurring && closed.recurringClosed).toBe(true);
    expect(closed.staffNotes.join(" ")).toMatch(/siguen cerradas/);
    expect(open.recurring).toBe(true);
    expect(open.recurringClosed).toBe(false);
    expect(open.staffNotes.join(" ")).not.toMatch(/siguen cerradas/);
    expect(buildOfferTemplate("oss-alta-declaraciones", "es", catalog, { recurringOpen: false })!.recurringClosed).toBe(false);
  });

  it("nits: inglés «they have no NIE», «tax registration status», «fiscal representation»; glosa del NIF-N; condiciones neutras de la gestión", () => {
    expect(descs("alta-iva-extracomunitaria", "en").join(" ")).toContain("if they have no NIE");
    expect(descs("alta-iva-extracomunitaria", "en").join(" ")).toContain("Fiscal representation in Spain, first year");
    expect(descs("roi-vies-nif-espanol", "en").join(" ")).toContain("tax registration status");
    expect(descs("alta-iva-ue-stock-espana", "es")[0]).toContain("para entidades extranjeras");
    expect(buildOfferTemplate("gestion-iva-espana", "es")!.values.conditions).not.toMatch(/cuota|trimestral|mensual/i);
    for (const { built } of builtAll) expect(built.values.title + built.values.conditions + built.values.items.map((i) => i.description).join(" ")).not.toMatch(/\bTax representation\b/);
  });
});

describe("español e inglés en paralelo", () => {
  it("misma estructura, importes, cantidades y tipos; textos distintos y sin idioma cruzado", () => {
    for (const d of OFFER_TEMPLATE_DEFS) {
      const es = buildOfferTemplate(d.id, "es")!;
      const en = buildOfferTemplate(d.id, "en")!;
      expect(en.values.items.length).toBe(es.values.items.length);
      expect(en.values.billing_interval).toBe(es.values.billing_interval);
      expect(en.values.validity_days).toBe(es.values.validity_days);
      expect(en.pending.length).toBe(es.pending.length);
      expect(en.approximate.length).toBe(es.approximate.length);
      es.values.items.forEach((row, i) => {
        const other = en.values.items[i]!;
        expect(other.kind, d.id).toBe(row.kind);
        expect(other.quantity).toBe(row.quantity);
        expect(other.price).toBe(row.price);
        expect(other.description, `${d.id} #${i}`).not.toBe(row.description);
      });
      expect(en.values.title).not.toBe(es.values.title);
      expect(en.values.conditions).not.toBe(es.values.conditions);
      expect(d.name.en).not.toBe(d.name.es);
      // El inglés no arrastra palabras españolas típicas ni el español, inglesas.
      const enText = [en.values.title, en.values.conditions, ...en.values.items.map((i) => i.description)].join(" ");
      expect(enText, d.id).not.toMatch(/\b(Alta|Representación|Declaración|Declaraciones|Comprobación|Certificado|empresa|sociedad|incluido|presupuesta)\b/);
      const esText = [es.values.title, es.values.conditions, ...es.values.items.map((i) => i.description)].join(" ");
      expect(esText, d.id).not.toMatch(/\b(registration|returns?|company|quoted|included|Quarterly|Tax)\b/);
    }
  });

  it("el inglés usa el formato de importes en inglés y el español, el español", () => {
    expect(buildOfferTemplate("envases-lucid-alemania", "en")!.values.items[0]!.price).toBe(buildOfferTemplate("envases-lucid-alemania", "es")!.values.items[0]!.price);
    expect(buildOfferTemplate("oss-alta-declaraciones", "en")!.values.conditions).toMatch(/from €\d+ per return \+ VAT/);
    expect(buildOfferTemplate("oss-alta-declaraciones", "es")!.values.conditions).toMatch(/desde \d+\s€ por declaración \+ IVA/);
  });
});

describe("sin nombres de clientes ni datos personales", () => {
  const texts = (): string[] =>
    OFFER_TEMPLATE_DEFS.flatMap((d) => [d.name.es, d.name.en, d.summary, d.title.es, d.title.en, ...d.staffNotes, ...d.items.flatMap((i) => (i.text ? [i.text.es, i.text.en] : []))]).concat(builtAll.flatMap(({ built }) => [built.values.conditions, ...built.values.items.map((i) => i.description)]));

  it("ni correos, ni teléfonos, ni NIF/NIE/CIF, ni formas societarias, ni referencias de solicitud", () => {
    for (const t of texts()) {
      expect(t, t).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
      expect(t, t).not.toMatch(/\b[XYZ]?\d{7,8}[A-Z]\b|\b[A-HJ-NP-SUVW]\d{7}[0-9A-J]\b/);
      expect(t, t).not.toMatch(/\+?\d[\d ]{8,}\d/);
      expect(t, t).not.toMatch(/\b(S\.?L\.?U?|S\.?A\.?|GmbH|Ltd|LLC|Inc|B\.?V\.?|S\.?r\.?l)\b\.?(?=\s|$|[,.)])/);
      expect(t, t).not.toMatch(/ECC-\d{8}-[0-9A-F]{6}|ECC-O-\d{4}-\d{4}/);
    }
  });
});

describe("el texto de las plantillas solo lo lee código de servidor tras requireAdmin() (D-084)", () => {
  const SRC = path.resolve(import.meta.dirname, "../../src");
  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  const files = walk(SRC).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => path.relative(SRC, f).replace(/\\/g, "/"));
  const importsTemplates = (f: string) => {
    const src = readFileSync(path.join(SRC, f), "utf8");
    return /from\s+["']@\/server\/offers\/templates["']/.test(src) || (f.startsWith("server/offers/") && /from\s+["']\.\/templates["']/.test(src));
  };

  it("lista cerrada de importadores; ninguno es un componente del navegador", () => {
    const importers = files.filter((f) => f !== "server/offers/templates.ts" && importsTemplates(f)).sort();
    expect(importers).toEqual(["app/admin/(panel)/ofertas/nueva/page.tsx", "app/admin/(panel)/ofertas/page.tsx", "components/admin/offer-template-picker.tsx"]);
    for (const f of importers) {
      const src = readFileSync(path.join(SRC, f), "utf8");
      expect(src.trimStart().startsWith('"use client"'), `${f} no puede ser del navegador`).toBe(false);
    }
  });

  it("el módulo es solo de servidor y las páginas llaman a requireAdmin() antes de leerlas", () => {
    expect(readFileSync(path.join(SRC, "server/offers/templates.ts"), "utf8").startsWith('import "server-only"')).toBe(true);
    for (const f of ["app/admin/(panel)/ofertas/nueva/page.tsx", "app/admin/(panel)/ofertas/page.tsx"]) {
      const src = readFileSync(path.join(SRC, f), "utf8");
      expect(src.indexOf("await requireAdmin()")).toBeGreaterThan(-1);
      expect(src.indexOf("await requireAdmin()")).toBeLessThan(src.indexOf("<OfferTemplate"));
    }
  });

  it("el formulario del navegador no recibe el módulo: solo valores ya resueltos por la página", () => {
    const form = readFileSync(path.join(SRC, "components/admin/offer-form.tsx"), "utf8");
    expect(form).not.toMatch(/offers\/templates/);
  });
});
