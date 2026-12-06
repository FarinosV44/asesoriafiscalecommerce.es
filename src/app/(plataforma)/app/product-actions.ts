"use server";

import { revalidatePath } from "next/cache";
import { platformLang } from "@/lib/platform-i18n";
import { listMyEntities, type MembershipClient } from "@/server/app/entity";
import { verifiedAcceptedSession } from "@/server/app/guard";
import { allowProductWrite } from "@/server/auth/limiters";
import { assertSameOrigin } from "@/server/request-origin";
import { featureAccess, loadEntityEntitlements } from "@/server/billing/entitlements";
import { removeProductCore, saveProductCore, type ProductActionDeps, type ProductRemoveResult, type ProductSaveResult } from "@/server/products/actions-core";
import { supabaseProductsRepo } from "@/server/products/supabase-repo";

/**
 * Efectos de las acciones de `/app/productos/`, con la sesión de la persona (cliente de sesión, nunca la clave de servicio): la RLS de
 * `products`, sus claves foráneas y disparadores y el derecho `productos` del plan en la base de datos son la autorización. La empresa
 * llega como `entityId` explícito y se comprueba contra la pertenencia y el rol (escritura: owner y admin); la cookie de empresa
 * activa no interviene. El derecho del plan se lee en el servidor antes de llamar a los servicios (APP-DESIGN §2.12, F6).
 */
async function depsFor(): Promise<ProductActionDeps> {
  const lang = await platformLang();
  const s = await verifiedAcceptedSession();
  if (!s) {
    // Sin sesión el núcleo contesta «sign_in» antes de usar nada de lo demás.
    const noSession = (): never => {
      throw new Error("no_session");
    };
    return { lang, signedIn: false, allow: () => true, roleOf: async () => noSession(), planAllowsProducts: async () => noSession(), products: () => noSession() };
  }
  return {
    lang,
    signedIn: true,
    allow: () => allowProductWrite(s.user.id),
    // Las pertenencias se leen después del limitador: solo cuando el núcleo pide el rol.
    roleOf: async (id) => (await listMyEntities(s.supabase as unknown as MembershipClient, s.user.id)).find((e) => e.id === id)?.role ?? null,
    planAllowsProducts: async (id) => featureAccess(await loadEntityEntitlements(s.supabase, id), "productos").allowed,
    products: () => ({ repo: supabaseProductsRepo(s.supabase) }),
  };
}

/** Crea (sin `id`) o reemplaza (con `id`) un producto de la empresa `entityId`. `values` lleva los campos de la ficha. */
export async function saveProduct(input: { entityId: string; id?: string; values: Record<string, unknown> }): Promise<ProductSaveResult> {
  await assertSameOrigin();
  const result = await saveProductCore(await depsFor(), input);
  if (result.ok) revalidatePath("/app/productos", "layout");
  return result;
}

/** Quita un producto de la empresa `entityId`. */
export async function removeProduct(input: { entityId: string; id: string }): Promise<ProductRemoveResult> {
  await assertSameOrigin();
  const result = await removeProductCore(await depsFor(), input);
  if (result.ok) revalidatePath("/app/productos", "layout");
  return result;
}
