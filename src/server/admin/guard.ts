import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { mfaChallengeUrl } from "@/lib/mfa-gate";
import { sessionMfaState } from "@/lib/supabase/mfa-session";
import { createServiceClient, createSessionClient } from "@/lib/supabase/server";
import { decideAdminAccess, type AdminAccessFacts, type AdminDenyReason } from "./access";
import { BACKUP_COOKIE } from "./backup";
import { loadAdminFacts } from "./facts";

/**
 * Puerta del backoffice (D-062). Toda página, layout, acción de servidor y route handler de /admin la llama en el
 * SERVIDOR: el layout y la página se renderizan en paralelo, y las acciones se invocan por POST a la URL de la página sin
 * pasar por el layout, así que cada una comprueba por su cuenta (lo verifica tests/unit/admin-coverage.test.ts).
 *
 * Quien no es admin —anónimo, cliente, personal sin rol admin, sin Supabase— recibe `notFound()`: la misma 404 que
 * cualquier ruta inexistente, sin pista de que /admin existe. Solo a quien YA es admin verificado (rol, correo, lista,
 * factor previo al rol) y le falta el segundo factor reciente se le redirige a /acceso/mfa/ (no revela nada a un no-admin).
 * El aal y el amr salen de getClaims() (JWT verificado), nunca de la cookie sin verificar.
 * El cliente de service_role solo se crea DESPUÉS de superar la comprobación y nunca sale del servidor.
 */
export interface AdminContext {
  user: { id: string; email: string | null };
  /** Cliente con service_role: lecturas transversales. Solo servidor, solo tras la comprobación. */
  db: SupabaseClient;
}

interface Gathered {
  facts: AdminAccessFacts;
  /** Solo si hay sesión. */
  user: { id: string; email: string | null } | null;
}

/** Reúne los hechos (sesión, staff, claims verificadas, factores) una vez por petición de render. */
const gather = cache(async function gather(): Promise<Gathered | null> {
  const session = await createSessionClient();
  if (!session) return null;
  const state = await sessionMfaState(session);
  // Cookie de la contraseña de emergencia (D-085): solo llega a /admin (path=/admin); loadAdminFacts la liga al usuario de la sesión.
  const backupCookie = (await cookies()).get(BACKUP_COOKIE)?.value ?? null;
  const facts = await loadAdminFacts(session, state, process.env, undefined, backupCookie);
  return { user: state ? { id: state.user.id, email: state.user.email ?? null } : null, facts };
});

/** Resultado de la comprobación, sin efectos: o el contexto de admin o el motivo de la denegación. */
type Resolution = { ok: true; ctx: AdminContext } | { ok: false; reason: AdminDenyReason };

const resolveAdmin = cache(async function resolveAdmin(): Promise<Resolution> {
  const refuse = (reason: AdminDenyReason): Resolution => {
    // Solo el motivo (sin datos personales) para poder diagnosticar un acceso legítimo denegado.
    if (reason !== "anonymous" && reason !== "no-config") console.warn(`[admin] acceso denegado: ${reason}`);
    return { ok: false, reason };
  };
  const g = await gather();
  if (!g) return refuse("no-config");
  const decision = decideAdminAccess(g.facts);
  if (!decision.ok) return refuse(decision.reason);
  const db = createServiceClient();
  if (!db || !g.user) return refuse("no-service-client");
  return { ok: true, ctx: { user: g.user, db } };
});

/**
 * Contexto de admin, o: 404 (no admin), o redirección al desafío del segundo factor (admin verificado al que le falta un
 * segundo factor reciente: sesión aal1 o TOTP de hace más de 12 h).
 *
 * `cache` de React solo memoriza dentro de un render: cada acción de servidor y cada route handler hacen su propia
 * comprobación completa (sesión, fila de staff y claims verificadas), no reutilizan la de otra petición.
 */
export async function requireAdmin(): Promise<AdminContext> {
  const r = await resolveAdmin();
  if (r.ok) return r.ctx;
  // mfa-bootstrap: admin verificado sin TOTP vinculado; en el desafío tiene la contraseña de emergencia (D-085). Igual que el proxy.
  if (r.reason === "mfa-required" || r.reason === "mfa-bootstrap") redirect(mfaChallengeUrl("/admin/"));
  notFound();
}

/**
 * Metadatos de una página del backoffice. Los metadatos se resuelven aunque la página acabe en 404 y viajan en su HTML y
 * su flujo RSC: a un no-admin se le devuelven vacíos para que la 404 sea la de cualquier ruta, sin «Backoffice» ni nada
 * propio. (Lanzar notFound() aquí quitaría el título de la 404 y la haría distinta.)
 */
export const adminMetadata = (title: string) => async (): Promise<Metadata> => {
  const r = await resolveAdmin();
  return r.ok ? { title } : {};
};

/** Metadatos del layout: título base, plantilla y noindex, solo para admins (ver adminMetadata). */
export async function adminLayoutMetadata(): Promise<Metadata> {
  const r = await resolveAdmin();
  return r.ok ? { title: { default: "Superadmin", template: "%s · Superadmin ECC" }, robots: { index: false, follow: false, nocache: true } } : {};
}
