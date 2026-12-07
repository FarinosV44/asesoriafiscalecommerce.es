"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { sameOriginRequest } from "@/lib/security/same-origin";
import { sessionMfaState } from "@/lib/supabase/mfa-session";
import { createServiceClient, createSessionClient } from "@/lib/supabase/server";
import { pendingStrongAuth } from "@/server/admin/access";
import { BACKUP_COOKIE, BACKUP_COOKIE_TTL_S, backupPasswordConfigured, checkBackupPassword, signBackupCookie } from "@/server/admin/backup";
import { loadAdminFacts } from "@/server/admin/facts";

/** Códigos cerrados: el texto lo pone el cliente según el idioma. «generic» no dice por qué falla nada que no sea la contraseña. */
export interface BackupState {
  error?: "generic" | "locked";
}

const GENERIC: BackupState = { error: "generic" };

/**
 * Contraseña de emergencia para el paso del segundo factor de /admin (D-085; ver src/server/admin/backup.ts).
 * Exige, por este orden: origen propio, opción configurada, contraseña presente y de longitud razonable, sesión de un administrador al que solo le falta el segundo factor
 * (la misma decisión pura que la guarda y el proxy: pendingStrongAuth) y no estar bloqueado (5 intentos / 15 min por usuario,
 * reservados en la base ANTES de comparar para que peticiones en paralelo no pasen del límite). Todo intento (acierto, fallo,
 * bloqueo) queda en admin_audit_log por `admin_backup_record`, que en el acierto además borra los intentos en la misma
 * transacción; si ese registro falla, no hay cookie. La contraseña no se registra ni se devuelve. Es una acción de acceso, no del
 * panel: no usa la guarda (a quien no es administrador le contesta lo mismo que a quien se equivoca).
 *
 * Cliente de servicio: solo `admin_backup_reserve` y `admin_backup_record`, funciones que solo ejecuta service_role y que
 * reciben el id de la SESIÓN verificada, nunca uno del formulario. La cookie va ligada además al `session_id` de las claims verificadas.
 */
export async function submitBackupPassword(_prev: { error?: string }, form: FormData): Promise<BackupState> {
  const h = await headers();
  if (!sameOriginRequest(h.get("origin"), h.get("host"), h.get("x-forwarded-host"))) return GENERIC;
  if (!backupPasswordConfigured(process.env)) return GENERIC;
  // El campo se valida ANTES de reservar un intento: un envío vacío, ausente o enorme no gasta ninguno de los 5.
  const given = form.get("password");
  if (typeof given !== "string" || given.length === 0 || given.length > 512) return GENERIC;
  const session = await createSessionClient();
  if (!session) return GENERIC;
  const state = await sessionMfaState(session);
  if (!state) return GENERIC;
  if (!pendingStrongAuth(await loadAdminFacts(session, state))) return GENERIC;
  const db = createServiceClient();
  if (!db) return GENERIC;
  const userId = state.user.id;

  const { data: allowed, error } = await db.rpc("admin_backup_reserve", { p_user: userId });
  if (error) return GENERIC;
  if (allowed !== true) {
    // Bloqueado: ni se compara la contraseña (aunque fuera la correcta). El rastro es de mejor esfuerzo: no concede nada.
    await db.rpc("admin_backup_record", { p_user: userId, p_outcome: "locked" });
    return { error: "locked" };
  }
  if (!checkBackupPassword(given, process.env)) {
    await db.rpc("admin_backup_record", { p_user: userId, p_outcome: "fail" });
    return GENERIC;
  }
  const value = signBackupCookie(userId, state.sessionId, process.env, Math.floor(Date.now() / 1000));
  if (!value) return GENERIC;
  // Registro obligatorio antes de conceder nada: si no se puede escribir, no hay cookie. En el acierto también limpia los intentos.
  const { error: recordError } = await db.rpc("admin_backup_record", { p_user: userId, p_outcome: "ok" });
  if (recordError) return GENERIC;
  (await cookies()).set(BACKUP_COOKIE, value, { httpOnly: true, secure: true, sameSite: "strict", path: "/admin", maxAge: BACKUP_COOKIE_TTL_S });
  redirect("/admin/");
}
