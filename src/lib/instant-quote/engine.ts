import { formatFee, type Fee } from "@/content/fees";
import {
  DEFAULT_NEEDS,
  INSTANT_QUOTE_COPY,
  LINE_DEFS,
  needAvailable,
  QUOTE_CHANNELS,
  QUOTE_COMPANIES,
  QUOTE_NEEDS,
  THIRD_PARTY_DEFS,
  type QuoteChannel,
  type QuoteCompany,
  type QuoteInput,
  type QuoteLang,
  type QuoteNeed,
  type Requirement,
} from "@/content/instant-quote";
import { feeOf } from "@/content/service-catalog";

/**
 * Motor del «Presupuesto al instante» (D-096). Puro: sin Next, sin E/S y sin importar nada de `src/server/`, de modo que corre igual en el
 * servidor (primer pintado) y en el navegador. Los importes se leen en cada llamada de la fuente única de honorarios (`feeOf` sobre
 * `fees.ts` y `prices.ts`) y se enseñan con `formatFee`, el mismo formateador de las páginas de tarifas: «desde» y los rangos salen tal
 * como están publicados. Una partida sin honorario publicado sale «a medida» y no suma: nunca se inventa una cifra.
 */

export interface QuoteRow {
  id: string;
  need: QuoteNeed;
  label: string;
  note?: string;
  /** Texto del honorario publicado («desde 110 € por declaración + IVA»), o `null` si es a medida. */
  price: string | null;
  /** Otra forma publicada de pagar lo mismo, ya formateada. */
  alt?: string;
  quantity: string;
  /** Importe de la fila (honorario × cantidad), formateado; `null` si es a medida. */
  amount: string | null;
  requirement: Requirement;
  why: string;
  prior: boolean;
}

export interface QuoteTotal {
  /** Importe formateado («desde 1428 € + IVA», «590–900 € + IVA»); `null` si ninguna partida tiene precio publicado. */
  text: string | null;
  /** Partidas a medida que no entran en la suma. */
  custom: number;
}

export interface QuoteSectionOut {
  id: "setup" | "year1" | "year2";
  rows: QuoteRow[];
  total: QuoteTotal;
}

export interface ThirdPartyRow {
  id: string;
  label: string;
  note?: string;
  /** «24 € + IVA» si hay tarifa pública; `null` = según presupuesto del tercero. */
  amount: string | null;
}

export interface InstantQuote {
  lang: QuoteLang;
  input: QuoteInput;
  sections: [QuoteSectionOut, QuoteSectionOut, QuoteSectionOut];
  firstYear: QuoteTotal;
  secondYear: QuoteTotal;
  /** Suplidos: gastos de terceros que pagamos por ti y facturamos al coste. */
  thirdParty: ThirdPartyRow[];
  /** Costes que la empresa contrata y paga directamente al tercero (SCRAP, sistema dual): no son suplidos. */
  direct: ThirdPartyRow[];
  /** Alguna partida necesita la aceptación previa del encargo. */
  hasPrior: boolean;
  empty: boolean;
}

const NEED_ORDER = new Map(QUOTE_NEEDS.map((n, i) => [n, i]));

/** Entrada válida: necesidades sin repetir, en el orden del formulario y solo las que valen para ese tipo de empresa. */
export function normalizeInput(input: QuoteInput): QuoteInput {
  const needs = Array.from(new Set(input.needs))
    .filter((n) => QUOTE_NEEDS.includes(n) && needAvailable(n, input.company))
    .sort((a, b) => (NEED_ORDER.get(a) ?? 0) - (NEED_ORDER.get(b) ?? 0));
  return { company: input.company, channel: input.channel, needs };
}

export const defaultInput = (company: QuoteCompany = "non-eu", channel: QuoteChannel = "amazon"): QuoteInput => ({ company, channel, needs: [...DEFAULT_NEEDS[company]] });

type Acc = { low: number; high: number; open: boolean; priced: number; custom: number };
const newAcc = (): Acc => ({ low: 0, high: 0, open: false, priced: 0, custom: 0 });

/** Honorario × cantidad. Conserva «desde» y el rango; la unidad pasa a «único» porque la cantidad ya la multiplica. */
function amountFee(fee: Fee, qty: number): Fee {
  return { from: fee.from * qty, ...(fee.to !== undefined ? { to: fee.to * qty } : {}), unit: "once", ...(fee.startingAt ? { startingAt: true } : {}) };
}

function add(acc: Acc, fee: Fee | null, qty: number) {
  if (!fee) {
    acc.custom += 1;
    return;
  }
  acc.priced += 1;
  acc.low += fee.from * qty;
  acc.high += (fee.to ?? fee.from) * qty;
  if (fee.startingAt) acc.open = true;
}

function totalOf(acc: Acc, lang: QuoteLang): QuoteTotal {
  if (!acc.priced) return { text: null, custom: acc.custom };
  // Con algún «desde» el máximo es desconocido: se enseña solo el mínimo.
  const fee: Fee = acc.open ? { from: acc.low, unit: "once", startingAt: true } : acc.high > acc.low ? { from: acc.low, to: acc.high, unit: "once" } : { from: acc.low, unit: "once" };
  return { text: formatFee(fee, lang), custom: acc.custom };
}

/** Calcula el presupuesto. Nunca lanza: una entrada rara se normaliza. */
export function buildInstantQuote(raw: QuoteInput, lang: QuoteLang): InstantQuote {
  const input = normalizeInput(raw);
  const lines = LINE_DEFS.filter((l) => input.needs.includes(l.need) && (l.when?.(input) ?? true));
  const setupAcc = newAcc();
  const recurringAcc = newAcc();
  const setup: QuoteRow[] = [];
  const recurring: QuoteRow[] = [];

  for (const l of lines) {
    // Un índice que ya no existe en la fuente única se trata como «a medida»: jamás se rellena con otra cifra.
    const fee = l.price ? (feeOf(l.price) ?? null) : null;
    const qty = l.phase === "recurring" ? (l.qty?.n ?? 1) : 1;
    const label = typeof l.label === "function" ? l.label(input) : l.label;
    const altFee = l.alt ? feeOf(l.alt.price) : null;
    const row: QuoteRow = {
      id: l.id,
      need: l.need,
      label: label[lang],
      ...(l.note ? { note: l.note[lang] } : {}),
      price: fee ? formatFee(fee, lang) : null,
      ...(l.alt && altFee ? { alt: `${l.alt.text[lang]} ${formatFee(altFee, lang)}` } : {}),
      quantity: l.phase === "recurring" && l.qty ? l.qty.text[lang] : "1",
      amount: fee ? formatFee(amountFee(fee, qty), lang) : null,
      requirement: l.requirement(input),
      why: l.why(input)[lang],
      prior: l.prior === true,
    };
    if (l.phase === "setup") {
      setup.push(row);
      add(setupAcc, fee, qty);
    } else {
      recurring.push(row);
      add(recurringAcc, fee, qty);
    }
  }

  const firstAcc: Acc = {
    low: setupAcc.low + recurringAcc.low,
    high: setupAcc.high + recurringAcc.high,
    open: setupAcc.open || recurringAcc.open,
    priced: setupAcc.priced + recurringAcc.priced,
    custom: setupAcc.custom + recurringAcc.custom,
  };

  const costs = THIRD_PARTY_DEFS.filter((t) => t.when(input));
  const toRow = (t: (typeof costs)[number]): ThirdPartyRow => ({
    id: t.id,
    label: t.label[lang],
    ...(t.note ? { note: t.note[lang] } : {}),
    amount: t.fee ? formatFee(t.fee, lang) : null,
  });
  const thirdParty = costs.filter((t) => t.kind === "disbursement").map(toRow);
  const direct = costs.filter((t) => t.kind === "direct").map(toRow);

  const recurringTotal = totalOf(recurringAcc, lang);
  return {
    lang,
    input,
    sections: [
      { id: "setup", rows: setup, total: totalOf(setupAcc, lang) },
      { id: "year1", rows: recurring, total: recurringTotal },
      { id: "year2", rows: recurring, total: recurringTotal },
    ],
    firstYear: totalOf(firstAcc, lang),
    secondYear: recurringTotal,
    thirdParty,
    direct,
    hasPrior: [...setup, ...recurring].some((r) => r.prior),
    empty: lines.length === 0,
  };
}

/* ---------- Enlace al formulario de presupuesto (prellenado con los códigos del catálogo común) ---------- */

export const INSTANT_QUOTE_UTM = { source: "ecc-web", medium: "instant-quote", campaign: "presupuesto-instantaneo" } as const;

const NEED_SERVICES: Record<QuoteNeed, string[]> = {
  "vat-registration": ["vat"],
  "roi-vies": ["tax"],
  "fiscal-rep": ["rep"],
  "vat-management": ["vat"],
  oss: ["oss"],
  "epr-packaging": ["epr", "rep"],
  lucid: ["epr"],
};

/** Necesidad de la página inglesa (`IntlQuote`): una por necesidad, la más cercana del formulario internacional. */
const NEED_INTL: Record<QuoteNeed, string> = {
  "vat-registration": "vat",
  "roi-vies": "vat",
  "fiscal-rep": "fiscal-rep",
  "vat-management": "vat",
  oss: "vat",
  "epr-packaging": "epr-rep",
  lucid: "packaging",
};

const ESTABLISHMENT: Record<QuoteCompany, string> = { "non-eu": "NON_EU", eu: "EU", "eu-nif": "EU" };
const CHANNEL_CODES: Record<QuoteChannel, string[]> = { amazon: ["amazon_fba", "amazon_paneu"], "own-shop": ["woocommerce"] };

const uniq = <T,>(xs: T[]): T[] => Array.from(new Set(xs));

/**
 * Parámetros del formulario de presupuesto con la selección. Solo códigos del catálogo (los mismos que lee `parseQuotePrefillLight`) y la
 * campaña: ningún dato personal ni texto libre. En español rellena servicios, establecimiento, canales y mercado (España); en inglés, las
 * necesidades (el país de la empresa lo elige la persona).
 */
export function quoteFormHref(raw: QuoteInput, lang: QuoteLang): string {
  const input = normalizeInput(raw);
  const q = new URLSearchParams();
  if (lang === "es") {
    const services = uniq(input.needs.flatMap((n) => NEED_SERVICES[n]));
    if (services.length) q.set("servicios", services.join(","));
    q.set("mercados", "ES");
    q.set("establecimiento", ESTABLISHMENT[input.company]);
    q.set("canales", CHANNEL_CODES[input.channel].join(","));
  } else {
    const needs = uniq(input.needs.map((n) => NEED_INTL[n]));
    if (input.channel === "amazon") needs.push("amazon");
    if (needs.length) q.set("need", uniq(needs).join(","));
  }
  q.set("utm_source", INSTANT_QUOTE_UTM.source);
  q.set("utm_medium", INSTANT_QUOTE_UTM.medium);
  q.set("utm_campaign", INSTANT_QUOTE_UTM.campaign);
  const base = lang === "es" ? "/presupuesto/" : "/en/quote/";
  return `${base}?${q.toString().replace(/%2C/gi, ",")}`;
}

/**
 * Resumen de la selección en una línea, para precargar el mensaje del formulario (el equipo ve qué configuración se miró). Sin datos
 * personales: solo etiquetas del catálogo y el total orientativo.
 */
export function quoteNote(quote: InstantQuote): string {
  const c = INSTANT_QUOTE_COPY[quote.lang];
  const needs = quote.input.needs.map((n) => c.form.needs.options[n]).join("; ");
  const head = `${c.hero.eyebrow}: ${c.form.company.options[quote.input.company]}, ${c.form.channel.options[quote.input.channel]}.`;
  const total = quote.firstYear.text ? (quote.lang === "es" ? ` Total orientativo del primer año: ${quote.firstYear.text}.` : ` Estimated first-year total: ${quote.firstYear.text}.`) : "";
  return `${head} ${needs}.${total}`.slice(0, 900);
}

/* ---------- Selección en la URL (compartir y volver a la misma tabla) ---------- */

export type QuoteParamNames = { company: string; channel: string; needs: string };
export const QUOTE_PARAMS: Record<QuoteLang, QuoteParamNames> = {
  es: { company: "empresa", channel: "canal", needs: "necesidades" },
  en: { company: "company", channel: "channel", needs: "needs" },
};

/** Lee la selección de la URL. Descarta en silencio lo desconocido; devuelve `null` si la URL no trae ninguna. */
export function parseInstantQuoteParams(sp: URLSearchParams, lang: QuoteLang): QuoteInput | null {
  const names = QUOTE_PARAMS[lang];
  const company = sp.get(names.company);
  const channel = sp.get(names.channel);
  const needsRaw = sp.get(names.needs);
  if (!company && !channel && needsRaw === null) return null;
  const co = (QUOTE_COMPANIES as readonly string[]).includes(company ?? "") ? (company as QuoteCompany) : "non-eu";
  const ch = (QUOTE_CHANNELS as readonly string[]).includes(channel ?? "") ? (channel as QuoteChannel) : "amazon";
  const needs =
    needsRaw === null
      ? [...DEFAULT_NEEDS[co]]
      : needsRaw
          .slice(0, 200)
          .split(",")
          .map((s) => s.trim())
          .filter((s): s is QuoteNeed => (QUOTE_NEEDS as readonly string[]).includes(s));
  return normalizeInput({ company: co, channel: ch, needs });
}

/** Cadena de consulta de la selección (sin «?»), para `history.replaceState`. */
export function instantQuoteSearch(input: QuoteInput, lang: QuoteLang): string {
  const names = QUOTE_PARAMS[lang];
  const q = new URLSearchParams();
  q.set(names.company, input.company);
  q.set(names.channel, input.channel);
  q.set(names.needs, input.needs.join(","));
  return q.toString().replace(/%2C/gi, ",");
}
