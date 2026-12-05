import { channels, markets } from "@/content/catalog";
import { toolLabelsEn } from "@/content/intl/tool-labels-en";
import { toolLabelsEs } from "@/content/intl/tool-labels";
import type { ProfileInput } from "@/lib/app/profile-input";
import type { PlatformLang } from "@/lib/platform-lang";
import { productTypes } from "@/rules/engine";
import { answersFieldsFor, answersInputFor } from "@/rules/inputs";
import { localiseOption } from "@/rules/i18n";
import { crossBorderOptions } from "@/rules/quick-tools";

/**
 * Perfil de cumplimiento de una empresa (`entities.compliance_profile`, docs/APP-DESIGN.md §4.1). Reutiliza los pasos y el
 * esquema del evaluador integral: lo que se guarda son las respuestas de `markets`, `stock`, `channels`, `volume`, `products` y
 * `brand` SIN `establishment`, que se deriva del país (`establishmentFor` en `src/rules/status.ts`). `answersForEntity` exige que
 * estén TODAS las claves y que el esquema las valide; por eso aquí se guardan las ocho, con valores explícitos, nunca los que
 * el esquema rellena por defecto.
 *
 * Mínimo y documentado (D4): seis preguntas, todas opcionales a la vez (se puede saltar el perfil y la empresa queda con `{}`,
 * que Inicio trata como «sin perfil») y obligatorias como conjunto (con perfil, al menos un país y un tipo de producto). El
 * servidor valida de nuevo con el mismo esquema, tanto al guardar como (D5) al leer. Sin texto libre.
 */
export const PROFILE_TOOL = "evaluador-obligaciones-ecommerce";

export { EMPTY_PROFILE_INPUT, type ProfileInput } from "@/lib/app/profile-input";

let schema: ReturnType<typeof answersInputFor> | undefined;
const profileSchema = () => (schema ??= answersInputFor(PROFILE_TOOL).omit({ establishment: true }));
/** Campos que debe llevar el perfil guardado (los del evaluador menos `establishment`). */
export const profileFields = (): string[] => answersFieldsFor(PROFILE_TOOL).filter((f) => f !== "establishment");

export type ProfileParse = { ok: true; value: Record<string, unknown> } | { ok: false };

/** Valida lo que llega del navegador y devuelve el objeto a guardar, con las ocho claves. */
export function parseProfileInput(raw: unknown): ProfileParse {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false };
  const r = raw as Record<string, unknown>;
  const parsed = profileSchema().safeParse({
    markets: r.markets,
    stockMarkets: r.stockMarkets,
    channels: r.channels,
    crossBorderB2C: r.crossBorderB2C,
    importsLowValue: r.importsLowValue,
    products: r.products,
    ownBrand: r.ownBrand,
    manufacturerOutsideEU: r.manufacturerOutsideEU,
  });
  if (!parsed.success) return { ok: false };
  const value = parsed.data as Record<string, unknown>;
  return profileFields().every((f) => Object.prototype.hasOwnProperty.call(value, f)) ? { ok: true, value } : { ok: false };
}

/** El perfil guardado como entrada del formulario (para editarlo); null si está vacío o no valida (perfil sin contestar). */
export function profileInputFromStored(stored: unknown): ProfileInput | null {
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return null;
  const s = stored as Record<string, unknown>;
  if (!profileFields().every((f) => Object.prototype.hasOwnProperty.call(s, f))) return null;
  const parsed = parseProfileInput(s);
  return parsed.ok ? (parsed.value as unknown as ProfileInput) : null;
}

export interface Option {
  value: string;
  label: string;
}

export interface ProfileLabels {
  marketsLegend: string;
  stockLegend: string;
  channelsLegend: string;
  volumeLegend: string;
  importsLegend: string;
  productsLegend: string;
  ownBrandLegend: string;
  outsideLegend: string;
  yes: string;
  no: string;
  markets: Option[];
  channels: Option[];
  products: Option[];
  crossBorder: Option[];
}

/**
 * Preguntas y opciones del perfil en el idioma de la plataforma, de las mismas fuentes que el evaluador (`toolLabels*` y
 * `localiseOption`). Se calculan en el servidor y llegan al formulario como datos: el cliente no arrastra el catálogo inglés.
 */
export function profileLabels(lang: PlatformLang): ProfileLabels {
  const runner = (lang === "es" ? toolLabelsEs : toolLabelsEn).runner;
  const legend = runner.legend;
  const list = <T extends readonly { code: string; label: string }[]>(name: Parameters<typeof localiseOption>[0], items: T): Option[] =>
    items.map((i) => ({ value: i.code, label: localiseOption(name, i.code, lang, i.label) }));
  return {
    marketsLegend: legend.markets,
    stockLegend: legend.stock,
    channelsLegend: legend.channels,
    volumeLegend: legend.volume,
    importsLegend: legend.imports,
    productsLegend: legend.products,
    ownBrandLegend: legend.ownBrand,
    outsideLegend: legend.outside,
    yes: runner.yesNo.find((o) => o.code === "yes")?.label ?? "Yes",
    no: runner.yesNo.find((o) => o.code === "no")?.label ?? "No",
    markets: list("markets", markets),
    channels: list("channels", channels),
    products: list("products", productTypes),
    crossBorder: list("crossBorder", crossBorderOptions),
  };
}
