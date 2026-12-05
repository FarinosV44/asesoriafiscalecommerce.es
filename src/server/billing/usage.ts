import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Uso de la cuenta para «Plan y facturas» (PLANUI): empresas, usuarios, almacenamiento e importaciones del mes del PROPIETARIO de
 * facturación (la persona que ve la pantalla). Se lee con su sesión (RLS: solo lo suyo). Cada medidor falla por separado: si una
 * lectura no se puede hacer, ese medidor es `null` y la pantalla lo omite (no se muestra un 0 que sería mentira).
 */
export interface Usage {
  entities: number | null;
  seats: number | null;
  storageMb: number | null;
  imports: number | null;
}

const MAX_ROWS = 5000;

/** Mes de Madrid (AAAA-MM), el que usa `usage_counters` para la cuota mensual de importaciones. */
export function madridPeriod(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}`;
}

export async function loadUsage(supabase: SupabaseClient, userId: string, now: Date = new Date()): Promise<Usage> {
  const out: Usage = { entities: null, seats: null, storageMb: null, imports: null };
  const owned = await supabase.from("entities").select("id").eq("billing_owner_id", userId).limit(MAX_ROWS);
  const ids = owned.error ? null : ((owned.data ?? []) as { id: string }[]).map((e) => e.id);
  if (ids) out.entities = ids.length;

  const [members, docs, imports] = await Promise.all([
    ids && ids.length > 0 ? supabase.from("entity_members").select("user_id").in("entity_id", ids).limit(MAX_ROWS) : null,
    ids && ids.length > 0 ? supabase.from("documents").select("size_bytes").in("entity_id", ids).limit(MAX_ROWS) : null,
    supabase.from("usage_counters").select("value").eq("user_id", userId).eq("period", madridPeriod(now)).eq("metric", "sales_imports").maybeSingle(),
  ]);
  if (ids?.length === 0) {
    out.seats = 0;
    out.storageMb = 0;
  } else {
    if (members && !members.error) out.seats = new Set(((members.data ?? []) as { user_id: string }[]).map((m) => m.user_id)).size;
    if (docs && !docs.error) out.storageMb = ((docs.data ?? []) as { size_bytes: number }[]).reduce((n, d) => n + d.size_bytes, 0) / (1024 * 1024);
  }
  if (!imports.error) out.imports = (imports.data as { value: number } | null)?.value ?? 0;
  return out;
}
