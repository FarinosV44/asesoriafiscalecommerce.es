import { cache } from "react";
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FEATURE_MIN_PLAN, FREE_ENTITLEMENTS, OPEN_ENTITLEMENTS, parseEntitlements, planAllows, type Entitlements, type FeatureId } from "@/content/plan-limits";
import { billingEnabled } from "./stripe";

/**
 * DERECHOS del área privada: plan y límites del propietario de facturación de una entidad, resueltos en la base de datos
 * (`entity_entitlements`, `my_entitlements`: suscripción al corriente, excepción del admin, o Control por encargo con la app
 * incluida, D-065). Un miembro opera con el plan de la entidad, no con el suyo, y no puede leer la suscripción del propietario:
 * por eso van por RPC. La misma cuenta la hace `resolveEntitlements` (src/content/plan-limits.ts) y una prueba de paridad
 * comprueba que SQL y TypeScript coinciden.
 *
 * Con BILLING_ENABLED apagado todo está abierto (no se consulta nada). Ante un fallo de lectura se aplica Gratis: falla cerrado
 * respecto a lo de pago. Los límites numéricos los hace cumplir además la base de datos con los disparadores (`plan_limit`).
 */
async function load(supabase: SupabaseClient, rpc: "my_entitlements" | "entity_entitlements", args: Record<string, string>): Promise<Entitlements> {
  if (!billingEnabled()) return { ...OPEN_ENTITLEMENTS };
  const { data, error } = await supabase.rpc(rpc, args);
  if (error) {
    console.error("[entitlements]", rpc, error.code ?? "", error.message?.slice(0, 120) ?? "");
    return { ...FREE_ENTITLEMENTS };
  }
  return parseEntitlements(data);
}

/** Por petición (React cache): el layout y la página comparten el resultado en lugar de repetir la consulta. */
export const loadEntityEntitlements = cache((supabase: SupabaseClient, entityId: string): Promise<Entitlements> => load(supabase, "entity_entitlements", { p_entity: entityId }));
export const loadMyEntitlements = cache((supabase: SupabaseClient): Promise<Entitlements> => load(supabase, "my_entitlements", {}));

/**
 * Acceso a una función: `allowed` y, si no, el plan mínimo que la incluye. Con `enforced` falso (enforce_limits apagado en la
 * base) está abierta, igual que `app_private.plan_allows` (D3): la pantalla no bloquea lo que la base deja escribir.
 */
export function featureAccess(ent: Pick<Entitlements, "plan" | "enforced">, feature: FeatureId): { allowed: boolean; requiredPlan: string } {
  return { allowed: planAllows(ent.plan, feature, ent.enforced), requiredPlan: FEATURE_MIN_PLAN[feature] };
}

/** ¿Tiene la entidad un encargo activo con alguno de estos alcances? (funciones de servicio de Gestión: no dependen del plan) */
export function hasServiceScope(ent: Pick<Entitlements, "scopes">, scopes: readonly string[] | "any"): boolean {
  return scopes === "any" ? ent.scopes.length > 0 : scopes.some((s) => ent.scopes.includes(s));
}
