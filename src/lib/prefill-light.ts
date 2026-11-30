/**
 * Parte ligera del contrato de enlaces prellenados: tipos, códigos y lector de códigos de catálogo, apta para el
 * navegador (formularios, U3). No importa reglas, herramientas ni textos de interfaz internacional: solo el catálogo
 * y las listas de códigos. El constructor de URL y la lectura del diagnóstico (que sí necesitan las reglas) están en
 * src/lib/prefill.ts, que solo debe importarse desde el servidor. Una prueba vigila las importaciones de este archivo.
 *
 * Privacidad: el lector descarta en silencio todo lo que no sea un código de catálogo; no existe parámetro para
 * nombre, correo, teléfono, empresa ni texto libre.
 */
import { channels, establishments, markets, serviceOptions, situations, volumes, type EstablishmentCode, type MarketCode } from "@/content/catalog";
import { countryCodes, needCodes } from "@/content/intl/codes";
import type { NeedCode, ServiceCode } from "@/content/intl/needs";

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

export type ParsedPrefillLight = {
  services: ServiceCode[];
  /** `servicio` (singular, D-041) cuando NO estaba ya en `servicios`: se suma a lo marcado; solo `servicios` sustituye. */
  legacyService?: ServiceCode;
  markets: MarketCode[];
  establishment?: EstablishmentCode;
  channels: ChannelCode[];
  volume?: VolumeCode;
  situation?: SituationCode;
  country?: IntlCountryCode;
  needs: NeedCode[];
  eprFunnel?: EprFunnel;
  campaign?: string;
};

export type SearchParams = Record<string, string | string[] | undefined> | URLSearchParams;

export const PREFILL_UTM = { source: "mcp", medium: "ai-agent" } as const;

/** Nombres de parámetro que escribe el constructor. Cualquier otro (contacto, texto libre) es imposible por diseño. */
export const PREFILL_PARAMS = {
  es: ["servicios", "mercados", "establecimiento", "canales", "volumen", "situacion", "diagnostico", "respuestas"],
  en: ["need", "country", "materials", "tonnes", "flow", "scheme"],
  utm: ["utm_source", "utm_medium", "utm_campaign"],
} as const;

export const CAMPAIGN = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
const MAX_LIST_CHARS = 200;

const codeSet = (list: readonly { code: string }[]): ReadonlySet<string> => new Set(list.map((i) => i.code));
export const sets: Record<"services" | "markets" | "establishment" | "channels" | "volume" | "situation" | "country" | "need", ReadonlySet<string>> = {
  services: codeSet(serviceOptions),
  markets: codeSet(markets),
  establishment: codeSet(establishments),
  channels: codeSet(channels),
  volume: codeSet(volumes),
  situation: codeSet(situations),
  country: new Set<string>(countryCodes),
  need: new Set<string>(needCodes),
};
export const needCount = needCodes.length;

export const raw = (sp: SearchParams, k: string): string | undefined => {
  if (sp instanceof URLSearchParams) return sp.get(k) ?? undefined;
  const v = sp[k];
  return Array.isArray(v) ? v[0] : v;
};

/** Lista separada por comas: solo códigos permitidos, sin repetidos, con máximo. */
export function list<T extends string>(value: string | undefined, allowed: ReadonlySet<string>, max: number): T[] {
  if (!value || value.length > MAX_LIST_CHARS) return [];
  const out: T[] = [];
  for (const part of value.split(",")) {
    const v = part.trim();
    if (allowed.has(v) && !out.includes(v as T)) out.push(v as T);
    if (out.length >= max) break;
  }
  return out;
}

export const one = <T extends string>(value: string | undefined, allowed: ReadonlySet<string>): T | undefined => (value && allowed.has(value) ? (value as T) : undefined);

function parseEprFunnel(sp: SearchParams): EprFunnel | undefined {
  const materials = list<string>(raw(sp, "materials"), new Set(eprFunnelCodes.materials), eprFunnelCodes.materials.length);
  const tonnes = one<string>(raw(sp, "tonnes"), new Set(eprFunnelCodes.tonnes));
  const flow = one<string>(raw(sp, "flow"), new Set(eprFunnelCodes.flow));
  const scheme = one<string>(raw(sp, "scheme"), new Set(eprFunnelCodes.scheme));
  if (!materials.length && !tonnes && !flow && !scheme) return undefined;
  return { ...(materials.length ? { materials } : {}), ...(tonnes ? { tonnes } : {}), ...(flow ? { flow } : {}), ...(scheme ? { scheme } : {}) };
}

/** Lee los parámetros de un enlace prellenado, salvo el diagnóstico. Descarta en silencio códigos desconocidos; nunca lanza. */
export function parseQuotePrefillLight(sp: SearchParams): ParsedPrefillLight {
  const services = list<ServiceCode>(raw(sp, "servicios"), sets.services, serviceOptions.length);
  // `servicio` (singular) es el parámetro de las herramientas rápidas (D-041): se sigue aceptando.
  const legacy = one<ServiceCode>(raw(sp, "servicio"), sets.services);
  const legacyOnly = legacy && !services.includes(legacy) ? legacy : undefined;
  if (legacyOnly) services.unshift(legacyOnly);
  const campaign = raw(sp, "utm_campaign");
  const eprFunnel = parseEprFunnel(sp);
  return {
    services,
    ...(legacyOnly ? { legacyService: legacyOnly } : {}),
    markets: list<MarketCode>(raw(sp, "mercados"), sets.markets, markets.length),
    establishment: one<EstablishmentCode>(raw(sp, "establecimiento"), sets.establishment),
    channels: list<ChannelCode>(raw(sp, "canales"), sets.channels, channels.length),
    volume: one<VolumeCode>(raw(sp, "volumen"), sets.volume),
    situation: one<SituationCode>(raw(sp, "situacion"), sets.situation),
    country: one<IntlCountryCode>(raw(sp, "country"), sets.country),
    needs: list<NeedCode>(raw(sp, "need"), sets.need, needCount),
    ...(eprFunnel ? { eprFunnel } : {}),
    ...(campaign && CAMPAIGN.test(campaign) ? { campaign } : {}),
  };
}
