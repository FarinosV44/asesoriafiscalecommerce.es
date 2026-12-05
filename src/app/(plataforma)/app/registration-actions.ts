"use server";

import { revalidatePath } from "next/cache";
import { platformLang } from "@/lib/platform-i18n";
import { allowProfileUpdate } from "@/server/auth/limiters";
import { verifiedAcceptedSession } from "@/server/app/guard";
import { listMyEntities, type MembershipClient } from "@/server/app/entity";
import { deleteRegistrationCore, saveRegistrationCore, type RegistrationResult, type SaveRegistrationDeps } from "@/server/app/registrations-core";

/**
 * Efectos de las acciones sobre registros, con la sesión de la persona (cliente de sesión, nunca la clave de servicio): RLS, el
 * GRANT por columna de `country_registrations` y sus disparadores son la autorización. La empresa llega como `entityId` explícito y se
 * comprueba contra la pertenencia y el rol (escritura: member, admin u owner); la cookie de empresa activa no interviene.
 */
async function depsFor(): Promise<SaveRegistrationDeps> {
  const lang = await platformLang();
  const s = await verifiedAcceptedSession();
  const entities = s ? await listMyEntities(s.supabase as unknown as MembershipClient, s.user.id).catch(() => null) : null;
  return {
    lang,
    // Sin lista de empresas (error de lectura) no hay pertenencia que comprobar: se trata como sesión no válida.
    signedIn: Boolean(s && entities),
    allow: () => (s ? allowProfileUpdate(s.user.id) : true),
    roleOf: async (id) => entities?.find((e) => e.id === id)?.role ?? null,
    insert: async (entityId, row) => {
      const { error } = await s!.supabase.from("country_registrations").insert({ entity_id: entityId, ...row });
      return { error };
    },
    update: async (entityId, id, row) => await s!.supabase.from("country_registrations").update(row).eq("id", id).eq("entity_id", entityId).select("id"),
    remove: async (entityId, id) => await s!.supabase.from("country_registrations").delete().eq("id", id).eq("entity_id", entityId).select("id"),
  };
}

/** Alta (sin `id`) o edición (con `id`) de un registro de la empresa `entityId`. Un registro que lleva ECC no se puede editar. */
export async function saveRegistration(input: { entityId: string; id?: string; values: unknown }): Promise<RegistrationResult> {
  const result = await saveRegistrationCore(await depsFor(), input);
  if (result.ok) revalidatePath("/app", "layout");
  return result;
}

/** Borra un registro de la empresa `entityId`. Un registro que lleva ECC no se puede borrar. */
export async function deleteRegistration(input: { entityId: string; id: string }): Promise<RegistrationResult> {
  const result = await deleteRegistrationCore(await depsFor(), input);
  if (result.ok) revalidatePath("/app", "layout");
  return result;
}
