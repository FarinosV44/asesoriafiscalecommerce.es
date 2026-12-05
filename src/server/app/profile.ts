import { authCopy } from "@/content/platform/auth-copy";
import { parseCompany } from "@/lib/auth/company";
import { ONBOARDING_DONE, ONBOARDING_PATH } from "@/lib/auth/onboarding";
import type { PlatformLang } from "@/lib/platform-lang";

export { ONBOARDING_DONE, ONBOARDING_PATH };

/**
 * Perfil de empresa del área privada (`profiles`: full_name, company_name, country_of_establishment, vat_number; migración de
 * cimientos de U2). Sin Next ni Supabase: las funciones reciben el cliente o los efectos como parámetro y se prueban con dobles.
 * El cliente de sesión escribe solo la fila del titular y solo estas columnas (RLS y GRANT por columna).
 */
export interface ProfileRow {
  full_name: string | null;
  company_name: string | null;
  country_of_establishment: string | null;
  vat_number: string | null;
  onboarding_step: string | null;
}

export const PROFILE_COLUMNS = "full_name,company_name,country_of_establishment,vat_number,onboarding_step";
export const FULL_NAME_MAX = 120;

/** El perfil está completo cuando hay empresa y país (el NIF-IVA y el nombre son opcionales). */
export function isProfileComplete(profile: Pick<ProfileRow, "company_name" | "country_of_establishment"> | null | undefined): boolean {
  return Boolean(profile?.company_name?.trim() && profile.country_of_establishment);
}

export function onboardingUrl(next: string): string {
  return next === "/app/" || next === ONBOARDING_PATH ? ONBOARDING_PATH : `${ONBOARDING_PATH}?next=${encodeURIComponent(next)}`;
}

export interface ProfileReadClient {
  from(table: "profiles"): {
    select(cols: string): { eq(col: string, v: string): { maybeSingle(): PromiseLike<{ data: unknown; error?: unknown }> } };
  };
}

export async function loadProfile(supabase: ProfileReadClient, userId: string): Promise<ProfileRow | null> {
  const { data } = await supabase.from("profiles").select(PROFILE_COLUMNS).eq("id", userId).maybeSingle();
  return (data as ProfileRow | null) ?? null;
}

export type SaveProfileResult = { ok: true } | { ok: false; field?: "company" | "country" | "vat" | "name"; message: string };

export interface SaveProfileDeps {
  lang: PlatformLang;
  /** Hay sesión verificada (con el segundo factor superado si lo tiene). */
  signedIn: boolean;
  /** Límite por titular: true si se permite. */
  allow(): boolean;
  /** Escribe las columnas en la fila del titular y devuelve la fila actualizada (`.select()`): sin fila no hay éxito (RLS la oculta o no existe). */
  update(patch: Record<string, string | null>): Promise<{ error: unknown | null; data?: unknown[] | null }>;
}

/**
 * Valida de nuevo, en el servidor, lo que llega del navegador y guarda empresa, país, NIF-IVA (normalizado, null si se vacía) y
 * nombre. El NIF-IVA es un dato declarado: no se verifica (docs/PLATFORM-PORT.md, U2).
 */
export async function saveCompanyProfileCore(deps: SaveProfileDeps, raw: unknown): Promise<SaveProfileResult> {
  const copy = authCopy(deps.lang);
  if (!deps.signedIn) return { ok: false, message: copy.server.signInAgain };
  if (!deps.allow()) return { ok: false, message: copy.server.tooMany };
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const parsed = parseCompany({ companyName: input.companyName, country: input.country, vatNumber: input.vatNumber }, copy.validation);
  if (!parsed.ok) return { ok: false, field: parsed.field, message: parsed.message };
  const nameRaw = input.fullName == null ? "" : input.fullName;
  if (typeof nameRaw !== "string" || nameRaw.trim().length > FULL_NAME_MAX) return { ok: false, field: "name", message: copy.server.failed };
  let error: unknown;
  let rows: unknown[] | null | undefined;
  try {
    ({ error, data: rows } = await deps.update({
      company_name: parsed.value.companyName,
      country_of_establishment: parsed.value.country,
      vat_number: parsed.value.vatNumber,
      full_name: nameRaw.trim() === "" ? null : nameRaw.trim(),
      onboarding_step: ONBOARDING_DONE,
    }));
  } catch {
    error = true;
  }
  // Una actualización que no toca ninguna fila (sin perfil, o RLS que la oculta) no es un guardado.
  return error || !Array.isArray(rows) || rows.length === 0 ? { ok: false, message: copy.server.failed } : { ok: true };
}

export interface ProfileWriteClient {
  from(table: "profiles"): { update(patch: Record<string, string>): { eq(col: string, v: string): PromiseLike<{ error: unknown }> } };
}

/**
 * Cierra la incorporación de quien ya tiene empresa y país (p. ej. el alta con correo, que los trae del formulario): evita que
 * cada inicio de sesión lo desvíe a la bienvenida. Cortesía: si falla, no pasa nada (se vuelve a intentar).
 */
export async function markOnboardingDone(supabase: ProfileWriteClient, userId: string): Promise<boolean> {
  try {
    const { error } = await supabase.from("profiles").update({ onboarding_step: ONBOARDING_DONE }).eq("id", userId);
    return !error;
  } catch {
    return false;
  }
}
