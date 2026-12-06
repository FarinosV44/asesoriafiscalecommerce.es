"use server";

import { revalidatePath } from "next/cache";
import { platformLang } from "@/lib/platform-i18n";
import { todayInMadrid } from "@/rules/today";
import { listMyEntities, type MembershipClient } from "@/server/app/entity";
import { verifiedAcceptedSession } from "@/server/app/guard";
import { allowEprWrite } from "@/server/auth/limiters";
import { assertSameOrigin } from "@/server/request-origin";
import { featureAccess, loadEntityEntitlements } from "@/server/billing/entitlements";
import { removeQuantityCore, saveMaterialsCore, type EprActionDeps, type EprRemoveResult, type EprSaveResult } from "@/server/epr/actions-core";
import { supabaseEprRepo } from "@/server/epr/supabase-repo";

/**
 * Efectos de las acciones de `/app/epr/`, con la sesión de la persona (cliente de sesión, nunca la clave de servicio): la RLS de
 * `epr_quantities`, sus disparadores y el derecho `epr` del plan en la base de datos son la autorización. La empresa llega como
 * `entityId` explícito y se comprueba contra la pertenencia y el rol (escritura: owner y admin); la cookie de empresa activa no
 * interviene. El derecho del plan se lee en el servidor antes de llamar a los servicios (APP-DESIGN §2.12, F6).
 */
async function depsFor(): Promise<EprActionDeps> {
  const lang = await platformLang();
  const s = await verifiedAcceptedSession();
  if (!s) {
    // Sin sesión el núcleo contesta «sign_in» antes de usar nada de lo demás.
    const noSession = (): never => {
      throw new Error("no_session");
    };
    return { lang, signedIn: false, allow: () => true, roleOf: async () => noSession(), planAllowsEpr: async () => noSession(), epr: () => noSession() };
  }
  return {
    lang,
    signedIn: true,
    allow: () => allowEprWrite(s.user.id),
    // Las pertenencias se leen después del limitador: solo cuando el núcleo pide el rol.
    roleOf: async (id) => (await listMyEntities(s.supabase as unknown as MembershipClient, s.user.id)).find((e) => e.id === id)?.role ?? null,
    planAllowsEpr: async (id) => featureAccess(await loadEntityEntitlements(s.supabase, id), "epr").allowed,
    epr: () => ({ repo: supabaseEprRepo(s.supabase), today: () => todayInMadrid(new Date()) }),
  };
}

/** Guarda los kilos por material de España de un año y un periodo de la empresa `entityId`. */
export async function saveEprMaterials(input: { entityId: string; year: number; period: string; items: Array<{ category: string; quantity: string | number }> }): Promise<EprSaveResult> {
  await assertSameOrigin();
  const result = await saveMaterialsCore(await depsFor(), input);
  if (result.ok || result.saved > 0) revalidatePath("/app/epr", "page");
  return result;
}

/** Quita una cantidad de la empresa `entityId`. */
export async function removeEprQuantity(input: { entityId: string; id: string }): Promise<EprRemoveResult> {
  await assertSameOrigin();
  const result = await removeQuantityCore(await depsFor(), input);
  if (result.ok) revalidatePath("/app/epr", "page");
  return result;
}
