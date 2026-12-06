import type { SupabaseClient } from "@supabase/supabase-js";
import { onEmpresaPlan } from "@/content/plan-limits";
import type { PlatformLang } from "@/lib/platform-lang";
import { loadEntityEntitlements } from "@/server/billing/entitlements";
import { loadAccountManager, type ContactView } from "@/server/services/data";
import { AccountManagerCard } from "./AccountManagerCard";

/**
 * Tarjeta de Inicio «Tu gestor de cuenta»: solo si la empresa está en el plan Empresa (derechos del propietario de facturación, no los de
 * quien mira). Con el plan, SIEMPRE se enseña: el gestor asignado o el aviso neutro de que se asignará en un día laborable. Si no se puede
 * leer el plan o el gestor, no se pinta nada (no se adivina un estado) y el error queda en el registro del servidor, sin datos personales.
 */
export async function HomeAccountManager({ lang, supabase, entityId, canRequest }: { lang: PlatformLang; supabase: SupabaseClient; entityId: string; canRequest: boolean }) {
  let manager: ContactView | null = null;
  try {
    if (!onEmpresaPlan(await loadEntityEntitlements(supabase, entityId))) return null;
    manager = await loadAccountManager(supabase, entityId);
  } catch (e) {
    console.error("[home:account-manager]", e instanceof Error ? e.message : "error");
    return null;
  }
  return <AccountManagerCard lang={lang} manager={manager} canRequest={canRequest} id="gestor-inicio" />;
}
