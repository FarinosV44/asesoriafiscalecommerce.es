/**
 * Contrato de los enlaces de presupuesto prellenados (architecture.md 1.6). Los usa el servidor MCP (U1) para
 * construirlos y los formularios (U3) para leerlos. Puro: sin React ni Next, válido en servidor y en navegador.
 *
 * Privacidad por construcción: el constructor solo escribe códigos de catálogo (enums) y la campaña; no existe
 * parámetro para nombre, correo, teléfono, empresa ni texto libre. El lector descarta en silencio cualquier valor
 * que no esté en el catálogo. Un enlace nunca lleva hallazgos: el diagnóstico viaja como respuestas codificadas y
 * se recalcula en el servidor con las reglas vigentes.
 */
import { channels, establishments, markets, serviceOptions, situations, volumes, type EstablishmentCode, type MarketCode } from "@/content/catalog";
import { needsForServices, type NeedCode, type ServiceCode } from "@/content/intl/needs";
import { countryCodes, needCodes } from "@/content/intl/ui";
import { getTool } from "@/content/tools";
import type { Answers } from "@/rules/engine";
import { answersFromInput, answersInputFor, pickAnswers } from "@/rules/inputs";

export type ChannelCode = (typeof channels)[number]["code"];
export type VolumeCode = (typeof volumes)[number]["code"];
export type SituationCode = (typeof situations)[number]["code"];
export type IntlCountryCode = (typeof countryCodes)[number];

/** Códigos del embudo EPR del formulario internacional (los mismos que acepta src/lib/leads/schema.ts, `intl`). */
export const eprFunnelCodes = {
  materials: ["paper", "plastic", "glass", "metal", "wood", "composite"],
  tonnes: ["lt1", "1-15", "15-50", "gt50", "unknown"],
  flow: ["household", "commercial", "both"],
  scheme: ["yes", "no", "unknown"],
} as const;
export type EprFunnel = { materials?: string[]; tonnes?: string; flow?: string; scheme?: string };

export type QuotePrefill = {
  lang: "es" | "en";
  services: ServiceCode[];
  markets?: MarketCode[];
  establishment?: EstablishmentCode;
  channels?: ChannelCode[];
  volume?: VolumeCode;
  situation?: SituationCode;
  /** Solo EN. */
  country?: IntlCountryCode;
  /** Solo EN. Si faltan, se derivan de `services`. */
  needs?: NeedCode[];
  /** Solo EN. */
  eprFunnel?: EprFunnel;
  /** Herramienta y respuestas: se valida con `answersInputFor` y se recalcula en el servidor; no viaja ningún hallazgo. */
  diagnosis?: { tool: string; answers: Answers };
  /** Nombre de la herramienta MCP (o del origen) que construye el enlace; va a utm_campaign. */
  campaign: string;
  /** Ruta del sitio de destino. Por defecto, `/presupuesto/` (es) o la página inglesa de la primera necesidad (en). */
  path?: string;
};

export type ParsedPrefill = {
  services: ServiceCode[];
  markets: MarketCode[];
  establishment?: EstablishmentCode;
  channels: ChannelCode[];
  volume?: VolumeCode;
  situation?: SituationCode;
  country?: IntlCountryCode;
  needs: NeedCode[];
  eprFunnel?: EprFunnel;
  diagnosis?: { tool: string; answers: Answers };
  campaign?: string;
};

export type SearchParams = Record<string, string | string[] | undefined> | URLSearchParams;

export const PREFILL_UTM = { source: "mcp", medium: "ai-agent" } as const;
export const QUOTE_PATH_ES = "/presupuesto/";
/** Página inglesa con formulario (`#quote`) de cada necesidad. Una prueba comprueba que existen en src/content/intl/pages-en.ts. */
export const QUOTE_PATH_EN: Record<Exclude<NeedCode, "unsure">, string> = {
  "epr-rep": "/en/epr-authorised-representative-spain/",
  packaging: "/en/packaging-registration-spain/",
  vat: "/en/vat-registration-spain/",
  "fiscal-rep": "/en/fiscal-representative-spain/",
  gpsr: "/en/gpsr-compliance-spain/",
  lawyer: "/en/ecommerce-lawyer-spain/",
  amazon: "/en/selling-on-amazon-spain/",
};
export const QUOTE_PATH_EN_DEFAULT = QUOTE_PATH_EN.vat;

/** Nombres de parámetro que escribe el constructor. Cualquier otro (contacto, texto libre) es imposible por diseño. */
export const PREFILL_PARAMS = {
  es: ["servicios", "mercados", "establecimiento", "canales", "volumen", "situacion", "diagnostico", "respuestas"],
  en: ["need", "country", "materials", "tonnes", "flow", "scheme"],
  utm: ["utm_source", "utm_medium", "utm_campaign"],
} as const;

const MAX_LIST_CHARS = 200;
const MAX_ANSWERS_CHARS = 1500;
const CAMPAIGN = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
const SAFE_PATH = /^\/(?:[a-z0-9_-]+\/)*$/i;

const codeSet = (list: readonly { code: string }[]) => new Set(list.map((i) => i.code));
const sets = {
  services: codeSet(serviceOptions),
  markets: codeSet(markets),
  establishment: codeSet(establishments),
  channels: codeSet(channels),
  volume: codeSet(volumes),
  situation: codeSet(situations),
  country: new Set<string>(countryCodes),
  need: new Set<string>(needCodes),
};

/* ---------- base64url (servidor y navegador) ---------- */

export function encodeAnswers(a: Partial<Answers>): string {
  const bytes = new TextEncoder().encode(JSON.stringify(a));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeAnswers(s: string): unknown {
  if (!s || s.length > MAX_ANSWERS_CHARS || !/^[A-Za-z0-9_-]+$/.test(s)) return undefined;
  try {
    const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return undefined;
  }
}

/* ---------- lectura ---------- */

const raw = (sp: SearchParams, k: string): string | undefined => {
  if (sp instanceof URLSearchParams) return sp.get(k) ?? undefined;
  const v = sp[k];
  return Array.isArray(v) ? v[0] : v;
};

function list<T extends string>(value: string | undefined, allowed: Set<string>, max: number): T[] {
  if (!value || value.length > MAX_LIST_CHARS) return [];
  const out: T[] = [];
  for (const part of value.split(",")) {
    const v = part.trim();
    if (allowed.has(v) && !out.includes(v as T)) out.push(v as T);
    if (out.length >= max) break;
  }
  return out;
}

const one = <T extends string>(value: string | undefined, allowed: Set<string>): T | undefined => (value && allowed.has(value) ? (value as T) : undefined);

function parseEprFunnel(sp: SearchParams): EprFunnel | undefined {
  const materials = list<string>(raw(sp, "materials"), new Set(eprFunnelCodes.materials), eprFunnelCodes.materials.length);
  const tonnes = one<string>(raw(sp, "tonnes"), new Set(eprFunnelCodes.tonnes));
  const flow = one<string>(raw(sp, "flow"), new Set(eprFunnelCodes.flow));
  const scheme = one<string>(raw(sp, "scheme"), new Set(eprFunnelCodes.scheme));
  if (!materials.length && !tonnes && !flow && !scheme) return undefined;
  return { ...(materials.length ? { materials } : {}), ...(tonnes ? { tonnes } : {}), ...(flow ? { flow } : {}), ...(scheme ? { scheme } : {}) };
}

function parseDiagnosis(sp: SearchParams): ParsedPrefill["diagnosis"] {
  const tool = raw(sp, "diagnostico");
  const encoded = raw(sp, "respuestas");
  if (!tool || !encoded || !getTool(tool)?.steps.length) return undefined;
  const decoded = decodeAnswers(encoded);
  if (decoded === undefined) return undefined;
  const parsed = answersInputFor(tool).safeParse(decoded);
  return parsed.success ? { tool, answers: answersFromInput(parsed.data as Partial<Answers>) } : undefined;
}

/** Lee los parámetros de un enlace prellenado. Descarta en silencio códigos desconocidos; nunca lanza. */
export function parseQuotePrefill(sp: SearchParams): ParsedPrefill {
  const services = list<ServiceCode>(raw(sp, "servicios"), sets.services, serviceOptions.length);
  // `servicio` (singular) es el parámetro de las herramientas rápidas (D-041): se sigue aceptando.
  const legacy = one<ServiceCode>(raw(sp, "servicio"), sets.services);
  if (legacy && !services.includes(legacy)) services.unshift(legacy);
  const campaign = raw(sp, "utm_campaign");
  const eprFunnel = parseEprFunnel(sp);
  const diagnosis = parseDiagnosis(sp);
  return {
    services,
    markets: list<MarketCode>(raw(sp, "mercados"), sets.markets, markets.length),
    establishment: one<EstablishmentCode>(raw(sp, "establecimiento"), sets.establishment),
    channels: list<ChannelCode>(raw(sp, "canales"), sets.channels, channels.length),
    volume: one<VolumeCode>(raw(sp, "volumen"), sets.volume),
    situation: one<SituationCode>(raw(sp, "situacion"), sets.situation),
    country: one<IntlCountryCode>(raw(sp, "country"), sets.country),
    needs: list<NeedCode>(raw(sp, "need"), sets.need, needCodes.length),
    ...(eprFunnel ? { eprFunnel } : {}),
    ...(diagnosis ? { diagnosis } : {}),
    ...(campaign && CAMPAIGN.test(campaign) ? { campaign } : {}),
  };
}

/* ---------- construcción ---------- */

const csv = (v: readonly string[] | undefined, allowed: Set<string>, max: number) => list<string>(v?.join(","), allowed, max).join(",");

/** URL absoluta del formulario con los códigos de `p`. `origin` es el del sitio (https://asesoriafiscalecommerce.es). Lanza si la campaña o la ruta no son seguras. */
export function buildQuoteUrl(origin: string, p: QuotePrefill): string {
  if (!CAMPAIGN.test(p.campaign)) throw new Error("campaign inválida");
  if (p.path !== undefined && !SAFE_PATH.test(p.path)) throw new Error("path inválido");

  const q = new URLSearchParams();
  const put = (k: string, v: string | undefined) => {
    if (v) q.set(k, v);
  };

  let path: string;
  if (p.lang === "es") {
    path = p.path ?? QUOTE_PATH_ES;
    put("servicios", csv(p.services, sets.services, serviceOptions.length));
    put("mercados", csv(p.markets, sets.markets, markets.length));
    put("establecimiento", one<string>(p.establishment, sets.establishment));
    put("canales", csv(p.channels, sets.channels, channels.length));
    put("volumen", one<string>(p.volume, sets.volume));
    put("situacion", one<string>(p.situation, sets.situation));
    const d = p.diagnosis;
    if (d && getTool(d.tool)?.steps.length) {
      const picked = pickAnswers(d.tool, d.answers);
      if (answersInputFor(d.tool).safeParse(picked).success) {
        q.set("diagnostico", d.tool);
        q.set("respuestas", encodeAnswers(picked));
      }
    }
  } else {
    const needs = p.needs?.length ? p.needs : needsForServices(p.services);
    const validNeeds = list<NeedCode>(needs.join(","), sets.need, needCodes.length);
    const first = validNeeds.find((n): n is Exclude<NeedCode, "unsure"> => n !== "unsure");
    path = p.path ?? (first ? QUOTE_PATH_EN[first] : QUOTE_PATH_EN_DEFAULT);
    put("need", validNeeds.join(","));
    put("country", one<string>(p.country, sets.country));
    const f = p.eprFunnel;
    if (f) {
      put("materials", csv(f.materials, new Set(eprFunnelCodes.materials), eprFunnelCodes.materials.length));
      put("tonnes", one<string>(f.tonnes, new Set(eprFunnelCodes.tonnes)));
      put("flow", one<string>(f.flow, new Set(eprFunnelCodes.flow)));
      put("scheme", one<string>(f.scheme, new Set(eprFunnelCodes.scheme)));
    }
  }
  q.set("utm_source", PREFILL_UTM.source);
  q.set("utm_medium", PREFILL_UTM.medium);
  q.set("utm_campaign", p.campaign);

  const url = new URL(path, origin);
  url.search = q.toString().replace(/%2C/gi, ","); // las comas de las listas se dejan legibles; el lector las acepta de las dos formas
  return p.lang === "es" ? url.toString() : `${url.toString()}#quote`;
}
