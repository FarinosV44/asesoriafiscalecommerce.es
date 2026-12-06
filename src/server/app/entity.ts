import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { canManageRole, ENTITY_COOKIE, ENTITY_LIST_COLUMNS, entitiesFromRows, pickActiveEntity, roleAtLeast, UUID_RE, type EntityRef, type EntityRole } from "./entity-core";
import { isAcceptedSession, requireAppUser, verifiedAcceptedSession, type AcceptedSession, type AppUser } from "./guard";
import { onboardingUrl } from "./profile";

/**
 * Empresa activa del área privada (unidad D4). CONTRATO para D5 a D9 y las demás unidades:
 *
 *   const { supabase, user, entity, role, canManage, canEdit, entities } = await requireEntity("/app/paises/");
 *
 *  - `requireEntity(next, { minRole })`: lo de `requireAppUser` (sesión, 2FA, condiciones, datos de la cuenta) y una empresa
 *    activa. Sin ninguna empresa, redirige al alta (`/app/bienvenida/?next=…`). Con `minRole` y un rol inferior en la empresa
 *    activa, 404. El id de la empresa activa sale de la cookie `ecc_entity` SOLO si es una de las empresas de las que la persona es
 *    miembro (`entity_members`, leídas con su propia sesión); una cookie ausente, mal formada o de otra cuenta se ignora y se
 *    usa la primera empresa. La cookie es una preferencia, nunca una autorización.
 *  - Toda consulta de datos de la empresa filtra por `entity.id` (y RLS lo exige igualmente).
 *  - Una acción de servidor NO usa la cookie: recibe `entityId` en la entrada y llama a `requireEntityAccess(entityId, minRole)`
 *    (más abajo), que lo vuelve a comprobar contra la pertenencia. Dos pestañas con empresas distintas no se pisan.
 */
export interface EntityContext extends AppUser {
  entity: EntityRef;
  role: EntityRole;
  /** Todas las empresas de la persona, por antigüedad. */
  entities: EntityRef[];
  /** owner o admin: puede editar los datos de la empresa. */
  canManage: boolean;
  /** owner, admin o member: puede crear y cambiar datos de la empresa (no viewer). */
  canEdit: boolean;
}

export interface MembershipClient {
  from(table: "entity_members"): {
    select(columns: string): { eq(column: string, value: string): PromiseLike<{ data: unknown; error?: unknown }> };
  };
}

/**
 * Empresas de las que la persona es miembro, con su rol. Se lee `entity_members` (no `entities` a secas: la política de
 * lectura de `entities` también deja ver las de un expediente abierto asignado al personal) y con la sesión de la persona, bajo
 * RLS. Un error de lectura NO es «sin empresas»: llevaría a crear una duplicada; se propaga a `error.tsx`.
 */
export async function listMyEntities(supabase: MembershipClient, userId: string): Promise<EntityRef[]> {
  const { data, error } = await supabase.from("entity_members").select(`role,entities(${ENTITY_LIST_COLUMNS})`).eq("user_id", userId);
  if (error) throw new Error("entities_unavailable");
  return entitiesFromRows(data);
}

/** Una sola lectura por petición (el layout y la página la piden a la vez). */
const entitiesOf = cache(async (supabase: MembershipClient, userId: string) => listMyEntities(supabase, userId));

/** Empresas y empresa activa de la persona, sin redirigir (el layout pinta el selector con esto). */
export async function loadEntityState(supabase: SupabaseClient, userId: string): Promise<{ entities: EntityRef[]; active: EntityRef | null }> {
  const entities = await entitiesOf(supabase as unknown as MembershipClient, userId);
  const active = pickActiveEntity(entities, (await cookies()).get(ENTITY_COOKIE)?.value);
  return { entities, active };
}

export interface EntityDetail {
  complianceProfile: unknown;
  intraEuOperations: boolean | null;
  intrastatObliged: boolean | null;
  profileUpdatedAt: string | null;
}

/** Datos de la empresa que no lleva la lista (perfil de cumplimiento y datos intracomunitarios), con la sesión de la persona (RLS). */
export async function loadEntityDetail(supabase: SupabaseClient, entityId: string): Promise<EntityDetail | null> {
  const { data, error } = await supabase.from("entities").select("compliance_profile,intra_eu_operations,intrastat_obliged,profile_updated_at").eq("id", entityId).maybeSingle();
  if (error) throw new Error("entities_unavailable");
  if (!data) return null;
  return {
    complianceProfile: data.compliance_profile ?? null,
    intraEuOperations: typeof data.intra_eu_operations === "boolean" ? data.intra_eu_operations : null,
    intrastatObliged: typeof data.intrastat_obliged === "boolean" ? data.intrastat_obliged : null,
    profileUpdatedAt: typeof data.profile_updated_at === "string" ? data.profile_updated_at : null,
  };
}

export async function requireEntity(next: string, opts: { minRole?: EntityRole } = {}): Promise<EntityContext> {
  const s = await requireAppUser(next);
  const { entities, active } = await loadEntityState(s.supabase, s.user.id);
  if (!active) redirect(onboardingUrl(next));
  if (opts.minRole && !roleAtLeast(active.role, opts.minRole)) notFound();
  return { ...s, entity: active, role: active.role, entities, canManage: canManageRole(active.role), canEdit: roleAtLeast(active.role, "member") };
}

/**
 * Guarda de toda acción de servidor que toca datos de una empresa: sesión verificada con condiciones aceptadas (no redirige:
 * la acción devuelve un mensaje), pertenencia a `entityId` (explícito, NUNCA la cookie) y rol mínimo. Null si no se cumple algo;
 * quien llama no distingue «no existe» de «no es tuya».
 */
export async function requireEntityAccess(entityId: unknown, minRole: EntityRole = "viewer"): Promise<{ supabase: SupabaseClient; user: User; entity: EntityRef; role: EntityRole } | null> {
  const r = await requireEntityAccessLimited(entityId, minRole);
  return r.ok ? r.access : null;
}

export type EntityAccess = { supabase: SupabaseClient; user: User; entity: EntityRef; role: EntityRole };

/**
 * Lo mismo que `requireEntityAccess`, con un limitador por persona que se consulta DESPUÉS de verificar la sesión (hace falta su id) y
 * ANTES de leer las pertenencias: quien repite la acción no gasta lecturas de la base. `reason: "rate"` es el límite; `"denied"` agrupa
 * sin sesión, empresa ajena o inexistente y rol insuficiente (quien llama no los distingue). Una acción que escribe datos de una empresa
 * (unidad D9) usa esta variante; el contrato de `requireEntityAccess` no cambia.
 */
export async function requireEntityAccessLimited(
  entityId: unknown,
  minRole: EntityRole = "viewer",
  allow: (userId: string) => boolean = () => true,
): Promise<{ ok: true; access: EntityAccess } | { ok: false; reason: "rate" | "denied" }> {
  if (typeof entityId !== "string" || !UUID_RE.test(entityId)) return { ok: false, reason: "denied" };
  const s = await verifiedAcceptedSession();
  if (!s) return { ok: false, reason: "denied" };
  if (!allow(s.user.id)) return { ok: false, reason: "rate" };
  const entities = await listMyEntities(s.supabase as unknown as MembershipClient, s.user.id).catch(() => null);
  const entity = entities?.find((e) => e.id === entityId.toLowerCase());
  return entity && roleAtLeast(entity.role, minRole) ? { ok: true, access: { supabase: s.supabase, user: s.user, entity, role: entity.role } } : { ok: false, reason: "denied" };
}

/**
 * Lo mismo que `requireEntityAccess` para quien ya tiene la sesión verificada Y con las condiciones vigentes (`verifiedAcceptedSession`):
 * así una acción puede usar la identidad de esa sesión (p. ej. la clave de un limitador) ANTES de leer las pertenencias, sin pedir la
 * sesión dos veces. Nunca recibe una sesión sin comprobar la aceptación: `s` es un tipo MARCADO (`AcceptedSession`) que solo produce esa guarda (I1)
 * y, como un cast esquiva el tipo, se comprueba también en ejecución que la emitió `verifiedAcceptedSession` (si no, lanza).
 */
export async function requireEntityAccessFor(
  s: AcceptedSession,
  entityId: unknown,
  minRole: EntityRole = "viewer",
): Promise<{ supabase: SupabaseClient; user: User; entity: EntityRef; role: EntityRole } | null> {
  if (!isAcceptedSession(s)) throw new Error("accepted_session_required");
  if (typeof entityId !== "string" || !UUID_RE.test(entityId)) return null;
  const entities = await listMyEntities(s.supabase as unknown as MembershipClient, s.user.id).catch(() => null);
  const entity = entities?.find((e) => e.id === entityId.toLowerCase());
  return entity && roleAtLeast(entity.role, minRole) ? { supabase: s.supabase, user: s.user, entity, role: entity.role } : null;
}
