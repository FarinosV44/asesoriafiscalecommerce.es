/**
 * Contrato de los enlaces de presupuesto prellenados (architecture.md 1.6). Los usa el servidor MCP (U1) para
 * construirlos y las páginas de servidor (U3) para leerlos con diagnóstico. Puro: sin React ni Next.
 *
 * SOLO SERVIDOR: arrastra las reglas (engine, inputs) y las herramientas para validar el diagnóstico. Los formularios
 * del navegador usan `src/lib/prefill-light.ts` (necesidad, país, embudo EPR, códigos de catálogo), que no las importa.
 *
 * Privacidad por construcción: el constructor solo escribe códigos de catálogo (enums) y la campaña; no existe
 * parámetro para nombre, correo, teléfono, empresa ni texto libre. Un enlace nunca lleva hallazgos: el diagnóstico
 * viaja como respuestas codificadas y se recalcula en el servidor con las reglas vigentes.
 */
import { channels, markets, serviceOptions, type EstablishmentCode, type MarketCode } from "@/content/catalog";
import { needsForServices, type NeedCode, type ServiceCode } from "@/content/intl/needs";
import type { Diagnosis } from "@/components/forms/diagnosis";
import { getTool } from "@/content/tools";
import { evalKindForTool, runEvaluation } from "@/rules/dispatch";
import { RULES_VERSION, type Answers } from "@/rules/engine";
import { answersFieldsFor, answersFromInput, answersInputFor, pickAnswers } from "@/rules/inputs";
import {
  CAMPAIGN,
  PREFILL_UTM,
  eprFunnelCodes,
  list,
  needCount,
  one,
  parseQuotePrefillLight,
  raw,
  sets,
  type ChannelCode,
  type EprFunnel,
  type IntlCountryCode,
  type ParsedPrefillLight,
  type SearchParams,
  type SituationCode,
  type VolumeCode,
} from "./prefill-light";

export { PREFILL_PARAMS, PREFILL_UTM, eprFunnelCodes } from "./prefill-light";
export type { ChannelCode, EprFunnel, IntlCountryCode, SearchParams, SituationCode, VolumeCode } from "./prefill-light";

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
  /**
   * Solo EN. Si faltan, se deducen de `services` (una necesidad por servicio, la más específica: `rep` va a `fiscal-rep`
   * y `epr` a `packaging`). La representación de EPR (`epr-rep`) no se deduce: hay que pasarla aquí.
   */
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

export type ParsedPrefill = ParsedPrefillLight & { diagnosis?: { tool: string; answers: Answers } };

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

const MAX_ANSWERS_CHARS = 1500;
const SAFE_PATH = /^\/(?:[a-z0-9_-]+\/)*$/i;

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

function parseDiagnosis(sp: SearchParams): ParsedPrefill["diagnosis"] {
  const tool = raw(sp, "diagnostico");
  const encoded = raw(sp, "respuestas");
  if (!tool || !encoded || !getTool(tool)?.steps.length) return undefined;
  const decoded = decodeAnswers(encoded);
  if (decoded === undefined) return undefined;
  const parsed = answersInputFor(tool).safeParse(decoded);
  return parsed.success ? { tool, answers: answersFromInput(parsed.data as Partial<Answers>) } : undefined;
}

/** Como `parseQuotePrefillLight` más el diagnóstico (se valida con las reglas). Descarta en silencio lo desconocido; nunca lanza. */
export function parseQuotePrefill(sp: SearchParams): ParsedPrefill {
  const diagnosis = parseDiagnosis(sp);
  return { ...parseQuotePrefillLight(sp), ...(diagnosis ? { diagnosis } : {}) };
}

/**
 * Diagnóstico de un enlace como el que guarda una herramienta al pedir presupuesto (`toQuote` en tool-runner.tsx): los hallazgos se
 * calculan aquí, en servidor, con las reglas vigentes y las respuestas ya validadas (zod estricto), sin los no aplicables; los
 * servicios salen de esos hallazgos. Nada viaja en la URL salvo las respuestas. La selección toma solo los campos que pregunta
 * la herramienta, no los valores por defecto de `Answers`.
 */
export function diagnosisFromPrefill(d: NonNullable<ParsedPrefill["diagnosis"]>): Diagnosis {
  const tool = getTool(d.tool);
  if (!tool) throw new Error(`Herramienta desconocida: ${d.tool}`);
  const findings = runEvaluation(evalKindForTool(tool.kind), d.answers).filter((f) => f.level !== "not_applicable");
  const services = Array.from(new Set(findings.filter((f) => f.service).map((f) => f.service!)));
  const asked = new Set(answersFieldsFor(d.tool));
  const selection: Diagnosis["selection"] = {};
  if (asked.has("establishment")) selection.establishment = [d.answers.establishment];
  if (asked.has("markets") && d.answers.markets.length) selection.markets = [...d.answers.markets];
  if (asked.has("channels") && d.answers.channels.length) selection.channels = [...d.answers.channels];
  if (services.length) selection.services = services;
  return { slug: tool.slug, name: tool.name, rulesVersion: RULES_VERSION, findings, selection };
}

/* ---------- construcción ---------- */

const csv = (v: readonly string[] | undefined, allowed: ReadonlySet<string>, max: number) => list<string>(v?.join(","), allowed, max).join(",");

/**
 * URL absoluta del formulario con los códigos de `p`.
 *
 * `origin` debe ser la URL fija del sitio (`site.url`, https://asesoriafiscalecommerce.es), nunca un valor deducido de
 * cabeceras de la petición (`Host`, `Origin`, `X-Forwarded-*`) ni de datos del usuario: de lo contrario un cliente podría
 * hacer que el servidor devuelva enlaces a otro dominio. Se rechaza todo lo que no sea un origen http(s) limpio.
 * Lanza si `origin`, `campaign` o `path` no son seguros.
 */
export function buildQuoteUrl(origin: string, p: QuotePrefill): string {
  let base: URL;
  try {
    base = new URL(origin);
  } catch {
    throw new Error("origin inválido");
  }
  if ((base.protocol !== "https:" && base.protocol !== "http:") || base.pathname !== "/" || base.search || base.hash || base.username || base.password) throw new Error("origin inválido");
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
    const needs = p.needs?.length ? p.needs : needsForServices(p.services, { establishment: p.establishment });
    const validNeeds = list<NeedCode>(needs.join(","), sets.need, needCount);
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

  const url = new URL(path, base.origin);
  url.search = q.toString().replace(/%2C/gi, ","); // las comas de las listas se dejan legibles; el lector las acepta de las dos formas
  return p.lang === "es" ? url.toString() : `${url.toString()}#quote`;
}
