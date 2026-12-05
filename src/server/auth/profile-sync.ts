import { authCopy } from "@/content/platform/auth-copy";
import { parseCompany } from "@/lib/auth/company";

/**
 * Copia los datos de empresa del alta (company_name, country_of_establishment, vat_number) de los metadatos del usuario al
 * perfil, con el cliente de sesión del propio titular (RLS: solo su fila, solo esas columnas; supabase/migrations/
 * 20261203220000_foundations.sql). Al registrarse aún no hay sesión (hay que confirmar el correo), por eso los datos viajan
 * en `user_metadata` y se aplican la primera vez que hay sesión. Los metadatos los puede escribir el propio usuario, así que
 * se vuelven a validar y normalizar aquí; solo se rellenan columnas que siguen vacías (nunca se pisa lo que ya hay).
 * Sin Next: se prueba con un doble.
 */
export interface ProfileSyncClient {
  from(table: "profiles"): {
    select(cols: string): { eq(col: string, v: string): { maybeSingle(): PromiseLike<{ data: Record<string, unknown> | null; error?: unknown }> } };
    update(patch: Record<string, unknown>): { eq(col: string, v: string): PromiseLike<{ error: unknown }> };
  };
}

export const SIGNUP_META_KEYS = { company: "company_name", country: "country_of_establishment", vat: "vat_number" } as const;

export async function syncProfileFromSignup(supabase: ProfileSyncClient, user: { id: string; user_metadata?: Record<string, unknown> | null }): Promise<"updated" | "skipped"> {
  const meta = user.user_metadata;
  if (!meta || typeof meta !== "object") return "skipped";
  // Las mismas reglas que el formulario (mensajes en inglés: aquí no se muestran).
  const m = authCopy("en").validation;
  const raw = { companyName: meta[SIGNUP_META_KEYS.company], country: meta[SIGNUP_META_KEYS.country], vatNumber: meta[SIGNUP_META_KEYS.vat] };
  let parsed = parseCompany(raw, m);
  // Un NIF-IVA mal formado no impide copiar la empresa: se descarta solo el NIF-IVA.
  if (!parsed.ok && parsed.field === "vat") parsed = parseCompany({ ...raw, vatNumber: null }, m);
  // Metadatos incompletos (p. ej. alta con Google): nada que copiar.
  const company = parsed.ok ? parsed.value : null;
  if (!company) return "skipped";

  const { data: profile } = await supabase.from("profiles").select("company_name,country_of_establishment,vat_number").eq("id", user.id).maybeSingle();
  if (!profile) return "skipped";
  const patch: Record<string, unknown> = {};
  if (profile.company_name == null) patch.company_name = company.companyName;
  if (profile.country_of_establishment == null) patch.country_of_establishment = company.country;
  if (profile.vat_number == null && company.vatNumber) patch.vat_number = company.vatNumber;
  if (Object.keys(patch).length === 0) return "skipped";
  const { error } = await supabase.from("profiles").update(patch).eq("id", user.id);
  return error ? "skipped" : "updated";
}
