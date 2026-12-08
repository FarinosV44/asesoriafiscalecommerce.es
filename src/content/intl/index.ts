import { indexUnreviewed, site } from "@/content/site";
import { enBlogAlternatesForEsPath } from "./en-blog";
import { enAlternatesForEsPath } from "./en-content";
import { enStaticAlternatesForEsPath } from "./en-static";
import { pagesDe } from "./pages-de";
import { pagesEn } from "./pages-en";
import { pagesFr } from "./pages-fr";
import { pagesIt } from "./pages-it";
import { pagesNl } from "./pages-nl";
import { intentKeys, intentPriority, intlLocales, intlPageSchema, type IntentKey, type IntlLocale, type IntlPage } from "./types";

export const intlPages: IntlPage[] = [...pagesEn, ...pagesFr, ...pagesDe, ...pagesIt, ...pagesNl].map((p) => intlPageSchema.parse(p));

export const intlPath = (p: Pick<IntlPage, "locale" | "slug">) => `/${p.locale}/${p.slug}/`;
export const hubPath = (l: IntlLocale) => `/${l}/`;

export function intlPagesOf(locale: IntlLocale): IntlPage[] {
  const order = [...intentKeys].sort((a, b) => (intentPriority[a] === intentPriority[b] ? 0 : intentPriority[a] === "P0" ? -1 : 1));
  return order.map((k) => intlPages.find((p) => p.locale === locale && p.key === k)).filter((p): p is IntlPage => Boolean(p));
}

export function getIntlPage(locale: IntlLocale, slug: string): IntlPage | undefined {
  return intlPages.find((p) => p.locale === locale && p.slug === slug);
}

export function intlByKey(locale: IntlLocale, key: IntentKey): IntlPage | undefined {
  return intlPages.find((p) => p.locale === locale && p.key === key);
}

/** Indexable solo con revisión jurídica, lingüística y capacidad confirmadas (#40), o con INDEX_UNREVIEWED. */
export function isIntlIndexable(p: IntlPage): boolean {
  const r = p.review;
  return (r.status === "approved" && r.legal === "approved" && r.linguistic === "approved" && r.capacity === "confirmed") || indexUnreviewed;
}

/** hreflang recíproco del grupo: solo versiones que existen. x-default = inglés. */
export function intlAlternates(key: IntentKey): Record<string, string> {
  const out: Record<string, string> = {};
  for (const l of intlLocales) {
    const p = intlByKey(l, key);
    if (p) out[l] = `${site.url}${intlPath(p)}`;
  }
  const es = intlPages.find((p) => p.key === key && p.esPath)?.esPath;
  if (es) out["es-ES"] = `${site.url}${es}`;
  if (out.en) out["x-default"] = out.en;
  return out;
}

/** Para una página española con equivalentes en otros idiomas (p. ej. representación fiscal). */
export function alternatesForEsPath(esPath: string): Record<string, string> | undefined {
  const group = intlPages.filter((p) => p.esPath === esPath);
  // Países, marketplaces y soluciones con versión inglesa propia (D-083): su ficha es la de src/content/intl/en-content.ts.
  if (!group.length) return enAlternatesForEsPath(esPath) ?? enStaticAlternatesForEsPath(esPath) ?? enBlogAlternatesForEsPath(esPath);
  // Mientras las versiones extranjeras no sean indexables, la página española no apunta a ellas.
  if (!group.every(isIntlIndexable)) return undefined;
  return intlAlternates(group[0].key);
}

export const hubAlternates = (): Record<string, string> => ({
  ...Object.fromEntries(intlLocales.map((l) => [l, `${site.url}/${l}/`])),
  "x-default": `${site.url}/en/`,
});

export { privacySlug } from "./types";

export const hubCopy: Record<IntlLocale, { metaTitle: string; metaDescription: string; eyebrow: string; h1: string; intro: string; p0: string; p1: string; trust: [string, string][] }> = {
  en: {
    metaTitle: "Selling in Spain from abroad: EPR, VAT and legal support",
    metaDescription:
      "Your local partner for selling in Spain: EPR representative, packaging registration, Spanish VAT, fiscal representative, GPSR and e-commerce lawyers.",
    eyebrow: "For companies selling into Spain",
    h1: "Your tax, EPR and legal contact in Spain",
    intro:
      "Foreign brands and online sellers come to us when they need someone in Spain: to register packaging, obtain a Spanish VAT number, act as a representative or handle a legal problem. One team covers all of it, backed by a Spanish law firm.",
    p0: "Most requested",
    p1: "Also for your Spanish launch",
    trust: [
      ["Spanish law firm", "Praetoria Abogados, lawyer no. 13981 of the Valencia Bar (ICAV)"],
      ["One contact", "EPR, VAT, product safety and legal, coordinated"],
      ["Written quote", "Scope and who does what, agreed before we start"],
      ["Six languages", "Spanish, English, French, Italian, German and Dutch"],
      ["No account needed", "Request a quote in three steps"],
    ],
  },
  fr: {
    metaTitle: "Vendre en Espagne depuis l'étranger : REP, TVA et juridique",
    metaDescription:
      "Un interlocuteur en Espagne pour les entreprises étrangères : mandataire REP, emballages, TVA espagnole, représentant fiscal, RSGP et avocats e-commerce.",
    eyebrow: "Pour les entreprises qui vendent en Espagne",
    h1: "Votre interlocuteur fiscal, REP et juridique en Espagne",
    intro:
      "Marques et e-commerçants étrangers font appel à nous lorsqu'ils ont besoin de quelqu'un en Espagne : enregistrer leurs emballages, obtenir un numéro de TVA espagnol, désigner un représentant ou régler un problème juridique. Une seule équipe, adossée à un cabinet d'avocats espagnol.",
    p0: "Les plus demandés",
    p1: "Aussi pour votre lancement en Espagne",
    trust: [
      ["Cabinet d'avocats espagnol", "Praetoria Abogados, avocat inscrit au barreau de Valence"],
      ["Un seul interlocuteur", "REP, TVA, sécurité des produits et juridique, coordonnés"],
      ["Devis écrit", "Périmètre et répartition des tâches convenus avant de commencer"],
      ["Six langues", "Espagnol, anglais, français, italien, allemand et néerlandais"],
      ["Sans compte", "Demande de devis en trois étapes"],
    ],
  },
  de: {
    metaTitle: "In Spanien verkaufen aus dem Ausland: EPR, Steuern, Recht",
    metaDescription:
      "Ihr Ansprechpartner in Spanien für ausländische Firmen: EPR-Bevollmächtigter, Verpackungsregistrierung, Umsatzsteuer-ID, Fiskalvertreter, GPSR und Anwälte.",
    eyebrow: "Für Unternehmen, die nach Spanien verkaufen",
    h1: "Ihr Ansprechpartner für Steuern, EPR und Recht in Spanien",
    intro:
      "Ausländische Marken und Onlinehändler kommen zu uns, wenn sie jemanden in Spanien brauchen: für die Verpackungsregistrierung, die spanische Umsatzsteuer-ID, eine Vertretung oder ein rechtliches Problem. Ein Team für alles, mit einer spanischen Anwaltskanzlei im Rücken.",
    p0: "Am häufigsten angefragt",
    p1: "Ebenfalls für Ihren Start in Spanien",
    trust: [
      ["Spanische Kanzlei", "Praetoria Abogados, Rechtsanwalt bei der Kammer Valencia zugelassen"],
      ["Ein Ansprechpartner", "EPR, Umsatzsteuer, Produktsicherheit und Recht, abgestimmt"],
      ["Schriftliches Angebot", "Umfang und Zuständigkeiten vor Beginn vereinbart"],
      ["Sechs Sprachen", "Spanisch, Englisch, Französisch, Italienisch, Deutsch, Niederländisch"],
      ["Ohne Konto", "Angebot in drei Schritten anfordern"],
    ],
  },
  it: {
    metaTitle: "Vendere in Spagna dall'estero: EPR, IVA e assistenza legale",
    metaDescription:
      "Un interlocutore in Spagna per aziende estere: rappresentante EPR, imballaggi, partita IVA spagnola, rappresentante fiscale, GPSR e avvocati e-commerce.",
    eyebrow: "Per aziende che vendono in Spagna",
    h1: "Il suo interlocutore fiscale, EPR e legale in Spagna",
    intro:
      "Marchi e venditori online esteri si rivolgono a noi quando serve qualcuno in Spagna: registrare gli imballaggi, ottenere la partita IVA spagnola, nominare un rappresentante o risolvere un problema legale. Un solo interlocutore, con uno studio legale spagnolo alle spalle.",
    p0: "I più richiesti",
    p1: "Anche per il suo lancio in Spagna",
    trust: [
      ["Studio legale spagnolo", "Praetoria Abogados, avvocato iscritto all'Ordine di Valencia"],
      ["Un solo interlocutore", "EPR, IVA, sicurezza dei prodotti e legale, coordinati"],
      ["Preventivo scritto", "Perimetro e ruoli concordati prima di iniziare"],
      ["Sei lingue", "Spagnolo, inglese, francese, italiano, tedesco e olandese"],
      ["Senza registrazione", "Preventivo in tre passaggi"],
    ],
  },
  nl: {
    metaTitle: "Vanuit het buitenland verkopen in Spanje: EPR, btw en juridisch",
    metaDescription:
      "Eén aanspreekpunt in Spanje voor buitenlandse bedrijven: EPR-vertegenwoordiger, verpakkingen, btw-nummer, fiscaal vertegenwoordiger, GPSR en advocaten.",
    eyebrow: "Voor bedrijven die in Spanje verkopen",
    h1: "Uw aanspreekpunt voor btw, EPR en juridische zaken in Spanje",
    intro:
      "Buitenlandse merken en webwinkels komen bij ons als ze iemand in Spanje nodig hebben: verpakkingen registreren, een Spaans btw-nummer aanvragen, een vertegenwoordiger aanstellen of een juridisch probleem oplossen. Eén aanspreekpunt, met een Spaans advocatenkantoor erachter.",
    p0: "Meest gevraagd",
    p1: "Ook voor uw start in Spanje",
    trust: [
      ["Spaans advocatenkantoor", "Praetoria Abogados, advocaat ingeschreven bij de Orde van Valencia"],
      ["Eén aanspreekpunt", "EPR, btw, productveiligheid en juridisch, op elkaar afgestemd"],
      ["Schriftelijke offerte", "Omvang en taakverdeling vooraf vastgelegd"],
      ["Zes talen", "Spaans, Engels, Frans, Italiaans, Duits en Nederlands"],
      ["Zonder account", "Offerte in drie stappen"],
    ],
  },
};
