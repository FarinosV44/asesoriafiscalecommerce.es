"use server";

import { revalidatePath } from "next/cache";
import { platformLang } from "@/lib/platform-i18n";
import { todayInMadrid } from "@/rules/today";
import { allowSalesWrite } from "@/server/auth/limiters";
import { verifiedAcceptedSession } from "@/server/app/guard";
import { listMyEntities, type MembershipClient } from "@/server/app/entity";
import { deleteImportCore, deleteSaleCore, saveSaleCore, type SaleResult, type SalesDeps } from "@/server/sales/core";

/**
 * Efectos de las acciones de ventas, con la sesión de la persona (cliente de sesión, nunca la clave de servicio): RLS, el GRANT por
 * columna de `oss_sales` y sus disparadores son la autorización. La empresa llega como `entityId` explícito y se comprueba contra la
 * pertenencia y el rol (escritura: member, admin u owner); la cookie de empresa activa no interviene. La importación de archivos va
 * por `/api/app/upload/ventas/` (necesita la clave de servicio para `sales_import_commit`); aquí solo se borra.
 */
async function depsFor(): Promise<SalesDeps> {
  const lang = await platformLang();
  const s = await verifiedAcceptedSession();
  return {
    lang,
    signedIn: Boolean(s),
    allow: () => (s ? allowSalesWrite(s.user.id) : true),
    // Las pertenencias se leen después del limitador (contrato de D4). Si la lectura falla, el núcleo contesta «failed».
    accessOf: async (id) => {
      const entities = await listMyEntities(s!.supabase as unknown as MembershipClient, s!.user.id);
      const e = entities.find((x) => x.id === id);
      return e ? { role: e.role, country: e.country ?? null } : null;
    },
    today: () => todayInMadrid(new Date()),
    insert: async (entityId, row) => {
      const { error } = await s!.supabase.from("oss_sales").insert({ entity_id: entityId, ...row });
      return { error };
    },
    update: async (entityId, id, row) => await s!.supabase.from("oss_sales").update(row).eq("id", id).eq("entity_id", entityId).select("id"),
    remove: async (entityId, id) => await s!.supabase.from("oss_sales").delete().eq("id", id).eq("entity_id", entityId).select("id"),
    removeImport: async (entityId, id) => await s!.supabase.from("sales_imports").delete().eq("id", id).eq("entity_id", entityId).select("id"),
  };
}

/** Alta (sin `id`) o edición (con `id`) de una entrada manual de ventas de la empresa `entityId`. */
export async function saveSale(input: { entityId: string; id?: string; values: unknown }): Promise<SaleResult> {
  const result = await saveSaleCore(await depsFor(), input);
  if (result.ok) revalidatePath("/app", "layout");
  return result;
}

/** Borra una entrada manual de la empresa `entityId`. Lo importado se borra con su importación. */
export async function deleteSale(input: { entityId: string; id: string }): Promise<SaleResult> {
  const result = await deleteSaleCore(await depsFor(), input);
  if (result.ok) revalidatePath("/app", "layout");
  return result;
}

/** Borra una importación de la empresa `entityId` y, con ella, las ventas que trajo. */
export async function deleteSalesImport(input: { entityId: string; id: string }): Promise<SaleResult> {
  const result = await deleteImportCore(await depsFor(), input);
  if (result.ok) revalidatePath("/app", "layout");
  return result;
}
