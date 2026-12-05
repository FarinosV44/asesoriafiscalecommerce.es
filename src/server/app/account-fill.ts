import "server-only";
import { PROFILE_COLUMNS, type ProfileRow } from "./profile";
import type { AccountFillPlan } from "./entity-core";

/** Lectura del perfil de la cuenta que NO oculta los errores (a diferencia de `loadProfile`): un fallo no es una cuenta vacía. */
export interface ProfileCheckedReadClient {
  from(table: "profiles"): {
    select(cols: string): { eq(col: string, v: string): { maybeSingle(): PromiseLike<{ data: unknown; error?: unknown }> } };
  };
}

export type CheckedProfile = { ok: true; profile: ProfileRow | null } | { ok: false };

export async function loadProfileChecked(supabase: ProfileCheckedReadClient, userId: string): Promise<CheckedProfile> {
  try {
    const { data, error } = await supabase.from("profiles").select(PROFILE_COLUMNS).eq("id", userId).maybeSingle();
    return error ? { ok: false } : { ok: true, profile: (data as ProfileRow | null) ?? null };
  } catch {
    return { ok: false };
  }
}

interface FillFilter extends PromiseLike<{ data?: unknown[] | null; error?: unknown }> {
  is(col: string, v: null): FillFilter;
  select(cols: string): FillFilter;
}
export interface AccountFillClient {
  from(table: "profiles"): { update(patch: Record<string, string>): { eq(col: string, v: string): FillFilter } };
}

/**
 * Escribe el plan en `profiles` con la condición «sigue vacío» en la propia escritura (`.is(col, null)` por cada campo rellenado).
 * Devuelve true solo si se actualizó una fila: sin fila (otra pestaña la rellenó, o RLS) no hay éxito, y quien llama decide.
 */
export async function applyAccountFill(supabase: AccountFillClient, userId: string, plan: AccountFillPlan): Promise<boolean> {
  try {
    let q = supabase.from("profiles").update(plan.patch).eq("id", userId);
    for (const col of plan.onlyIfNull) q = q.is(col, null);
    const { data, error } = await q.select("id");
    return !error && Array.isArray(data) && data.length > 0;
  } catch {
    return false;
  }
}
