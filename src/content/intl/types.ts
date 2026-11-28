import { z } from "zod";

/** Idiomas de captación internacional (#40). El español sigue en la raíz del sitio. */
export const intlLocales = ["en", "fr", "de"] as const;
export type IntlLocale = (typeof intlLocales)[number];
export const isIntlLocale = (v: string): v is IntlLocale => (intlLocales as readonly string[]).includes(v);

export const htmlLang: Record<IntlLocale, string> = { en: "en", fr: "fr", de: "de" };
export const ogLocale: Record<IntlLocale, string> = { en: "en_GB", fr: "fr_FR", de: "de_DE" };

/** Las siete intenciones comerciales de #41–#47. La clave une las versiones de cada idioma (hreflang). */
export const intentKeys = ["epr-rep", "packaging", "vat", "fiscal-rep", "gpsr", "lawyer", "amazon"] as const;
export type IntentKey = (typeof intentKeys)[number];

/** Orden de publicación aprobado: primero EPR, envases, IVA y representación fiscal. */
export const intentPriority: Record<IntentKey, "P0" | "P1"> = {
  "epr-rep": "P0",
  packaging: "P0",
  vat: "P0",
  "fiscal-rep": "P0",
  gpsr: "P1",
  lawyer: "P1",
  amazon: "P1",
};

const source = z.object({ label: z.string(), url: z.url() });

export const intlPageSchema = z.object({
  key: z.enum(intentKeys),
  locale: z.enum(intlLocales),
  slug: z.string().regex(/^[a-z0-9-]+$/),
  navLabel: z.string(),
  /** Palabra clave principal (docs/SEO.md, matriz inbound). */
  keyword: z.string(),
  metaTitle: z.string().min(20).max(70),
  metaDescription: z.string().min(70).max(170),
  eyebrow: z.string(),
  h1: z.string(),
  intro: z.string(),
  highlights: z.array(z.string()).min(3).max(4),
  /** Para quién es: perfiles de empresa extranjera. */
  forWhom: z.array(z.string()).min(2),
  sections: z.array(z.object({ h2: z.string(), body: z.array(z.string()).min(1), bullets: z.array(z.string()).optional() })).min(2),
  /** Alcance y entregables. */
  scope: z.array(z.string()).min(3),
  /** Documentación que se suele pedir (nunca en el primer formulario). */
  documents: z.array(z.string()).min(2),
  /** Proceso en pasos. */
  process: z.array(z.object({ title: z.string(), text: z.string() })).min(3).max(5),
  /** Lo que el servicio no es: evita confundir representaciones. */
  notThis: z.string(),
  provider: z.string(),
  faqs: z.array(z.object({ q: z.string(), a: z.string() })).min(3),
  sources: z.array(source).min(2),
  /** Equivalente español real, si existe (hreflang es). */
  esPath: z.string().optional(),
  related: z.array(z.enum(intentKeys)),
  /** Herramienta española relacionada (se enlaza con aviso de idioma). */
  esTools: z.array(z.string()).default([]),
  quote: z.object({ service: z.string(), need: z.string() }),
  review: z.object({
    status: z.enum(["pending", "approved"]),
    legal: z.enum(["pending", "approved"]),
    linguistic: z.enum(["pending", "approved"]),
    capacity: z.enum(["pending", "confirmed"]),
    reviewer: z.string().optional(),
    updatedAt: z.string(),
    sourcesCheckedAt: z.string(),
    notes: z.string().optional(),
  }),
});

export type IntlPage = z.infer<typeof intlPageSchema>;
export type IntlPageInput = z.input<typeof intlPageSchema>;

export function pendingIntl(notes?: string): IntlPage["review"] {
  return {
    status: "pending",
    legal: "pending",
    linguistic: "pending",
    capacity: "pending",
    updatedAt: "2026-11-28",
    sourcesCheckedAt: "2026-11-28",
    notes,
  };
}

/** Fuentes oficiales comunes, con etiqueta por idioma donde el enlace es el mismo. */
export const SRC = {
  rd1055: "https://www.boe.es/buscar/act.php?id=BOE-A-2022-22690",
  ley7: "https://www.boe.es/buscar/act.php?id=BOE-A-2022-5809",
  miteco: "https://www.miteco.gob.es/es/calidad-y-evaluacion-ambiental/temas/prevencion-y-gestion-residuos/prevencion-y-gestion-residuos/registro-productores-producto-seccion-envases.html",
  ppwr: "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32025R0040",
  liva: "https://www.boe.es/buscar/act.php?id=BOE-A-1992-28740",
  lgt: "https://www.boe.es/buscar/act.php?id=BOE-A-2003-23186",
  aeatNonResident: "https://sede.agenciatributaria.gob.es/Sede/en_gb/no-residentes.html",
  vatDirective: "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32006L0112",
  oss: "https://vat-one-stop-shop.ec.europa.eu/index_en",
  gpsr: "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32023R0988",
  surveillance: "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32019R1020",
  safetyGate: "https://ec.europa.eu/safety-gate-alerts/screen/webReport",
  trlgdcu: "https://www.boe.es/buscar/act.php?id=BOE-A-2007-20555",
  lssi: "https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758",
  aepd: "https://www.aepd.es/",
  p2b: "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32019R1150",
  amazonEs: "https://sellercentral-europe.amazon.com/",
  raee: "https://www.boe.es/buscar/act.php?id=BOE-A-2015-2210",
} as const;

/** Avisos de privacidad localizados (aquí y no en index.ts para no arrastrar el contenido al cliente). */
export const privacySlug: Record<IntlLocale, string> = { en: "privacy-notice", fr: "protection-des-donnees", de: "datenschutz" };
