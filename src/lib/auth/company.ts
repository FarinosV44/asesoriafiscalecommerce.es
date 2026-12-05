/**
 * Datos de la empresa que se piden al registrarse y que guarda `profiles` (company_name, country_of_establishment, vat_number;
 * supabase/migrations/20261203220000_foundations.sql). Sin React ni Next: lo usan el formulario, la acción del servidor y la
 * sincronización del perfil, siempre con las mismas reglas. El servidor vuelve a validar todo lo que llega del navegador.
 */
import type { PlatformLang } from "@/lib/platform-lang";
import type { ValidationMessages } from "@/content/platform/auth-copy";

export const COMPANY_NAME_MAX = 160;

/** ISO 3166-1 alfa-2 (lista cerrada; la base de datos solo comprueba el formato de dos letras mayúsculas). */
export const COUNTRY_CODES: readonly string[] = (
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ " +
  "CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR " +
  "GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP " +
  "KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT " +
  "MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW " +
  "SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG " +
  "UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW"
).split(" ");

const COUNTRY_SET = new Set(COUNTRY_CODES);

export const isCountryCode = (v: unknown): v is string => typeof v === "string" && COUNTRY_SET.has(v);

/** Nombre del país en el idioma de la plataforma; si el motor no lo conoce, el código. */
export function countryName(code: string, lang: PlatformLang): string {
  try {
    return new Intl.DisplayNames([lang], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Países ordenados por nombre en el idioma de la plataforma (para el desplegable). */
export function countryOptions(lang: PlatformLang): Array<{ value: string; label: string }> {
  return COUNTRY_CODES.map((value) => ({ value, label: countryName(value, lang) })).sort((a, b) => a.label.localeCompare(b.label, lang));
}

/** NIF-IVA como lo guarda la base de datos: mayúsculas y sin espacios, puntos ni guiones. */
export function normalizeVat(raw: string): string {
  return raw.replace(/[\s.\-]/g, "").toUpperCase();
}

const VAT_RE = /^[A-Z0-9]{2,20}$/;

/** El NIF-IVA es opcional: vacío vale. Con valor, el formato que exige `profiles.vat_number` (dato declarado, no verificado). */
export function validateVat(raw: string, m: Pick<ValidationMessages, "vatFormat">): string | null {
  if (raw.length > 60) return m.vatFormat;
  const v = normalizeVat(raw);
  if (v === "") return null;
  return VAT_RE.test(v) ? null : m.vatFormat;
}

export function validateCompanyName(raw: string, m: Pick<ValidationMessages, "companyRequired" | "companyTooLong">): string | null {
  const v = raw.trim();
  if (!v) return m.companyRequired;
  if (v.length > COMPANY_NAME_MAX) return m.companyTooLong;
  return null;
}

export function validateCountry(raw: string, m: Pick<ValidationMessages, "countryRequired" | "countryInvalid">): string | null {
  if (!raw) return m.countryRequired;
  return isCountryCode(raw) ? null : m.countryInvalid;
}

export interface CompanyProfile {
  companyName: string;
  country: string;
  /** Normalizado; null si no lo indicó. */
  vatNumber: string | null;
}

/** Datos de empresa ya validados y normalizados, o el primer error con su campo. */
export function parseCompany(
  raw: { companyName?: unknown; country?: unknown; vatNumber?: unknown },
  m: ValidationMessages,
): { ok: true; value: CompanyProfile } | { ok: false; field: "company" | "country" | "vat"; message: string } {
  if (typeof raw.companyName !== "string") return { ok: false, field: "company", message: m.companyRequired };
  const nameErr = validateCompanyName(raw.companyName, m);
  if (nameErr) return { ok: false, field: "company", message: nameErr };
  if (typeof raw.country !== "string") return { ok: false, field: "country", message: m.countryRequired };
  const countryErr = validateCountry(raw.country, m);
  if (countryErr) return { ok: false, field: "country", message: countryErr };
  const vatRaw = raw.vatNumber == null ? "" : raw.vatNumber;
  if (typeof vatRaw !== "string") return { ok: false, field: "vat", message: m.vatFormat };
  const vatErr = validateVat(vatRaw, m);
  if (vatErr) return { ok: false, field: "vat", message: vatErr };
  const vat = normalizeVat(vatRaw);
  return { ok: true, value: { companyName: raw.companyName.trim(), country: raw.country, vatNumber: vat === "" ? null : vat } };
}
