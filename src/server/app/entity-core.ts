import { entityCopy } from "@/content/platform/entity-copy";
import { authCopy } from "@/content/platform/auth-copy";
import { normalizeVat, parseCompany, validateCompanyName, validateVat } from "@/lib/auth/company";
import { ONBOARDING_DONE } from "@/lib/auth/onboarding";
import type { PlatformLang } from "@/lib/platform-lang";
import { parseProfileInput } from "./compliance-profile";

/**
 * Empresas del área privada (unidad D4, docs/APP-DESIGN.md §2.2 y §6): pertenencia, empresa activa, alta y edición. Sin Next ni
 * Supabase: las funciones reciben el cliente o los efectos como parámetro y se prueban con dobles (como `profile.ts`).
 *
 * Reglas de seguridad que este módulo hace cumplir (la base de datos las repite con RLS y disparadores; esto es la primera capa):
 *  - la empresa activa NUNCA se toma de la cookie sin comprobarla: se busca entre las empresas de las que la persona es miembro
 *    (`entity_members`, leídas con su propia sesión) y un id que no esté ahí se ignora;
 *  - toda mutación recibe `entityId` explícito y vuelve a comprobar el rol del titular de la sesión sobre ESA empresa.
 */
export const ENTITY_COOKIE = "ecc_entity";

export const ENTITY_ROLES = ["viewer", "member", "admin", "owner"] as const;
export type EntityRole = (typeof ENTITY_ROLES)[number];

const isRole = (v: unknown): v is EntityRole => typeof v === "string" && (ENTITY_ROLES as readonly string[]).includes(v);

/** ¿Tiene el rol al menos el nivel `min`? (viewer < member < admin < owner, como `my_entity_ids` en SQL.) */
export function roleAtLeast(role: EntityRole | null | undefined, min: EntityRole): boolean {
  return role != null && ENTITY_ROLES.indexOf(role) >= ENTITY_ROLES.indexOf(min);
}

/** Quien puede editar los datos de la empresa: `can_manage_entity` (owner y admin), el mismo criterio que la política de UPDATE. */
export const canManageRole = (role: EntityRole | null | undefined) => roleAtLeast(role, "admin");

/** Empresa con el rol de la persona en ella. Lo mínimo que necesitan el selector y las pantallas. */
export interface EntityRef {
  id: string;
  legalName: string;
  /** ISO 3166-1 alfa-2, como en la base de datos. */
  country: string;
  vatNumber: string | null;
  createdAt: string;
  role: EntityRole;
}

/** Columnas de `entities` que se leen para la lista (sin el perfil de cumplimiento: pesa hasta 4 KB por empresa). */
export const ENTITY_LIST_COLUMNS = "id,legal_name,country_of_establishment,vat_number,created_at";

/** `entity_members` con la empresa incrustada: la consulta de pertenencia (PostgREST la devuelve como objeto, o lista de uno). */
export interface MembershipRow {
  role: unknown;
  entities: unknown;
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Filas de pertenencia → empresas, descartando las malformadas, ordenadas por alta (y por id si empatan): orden estable. */
export function entitiesFromRows(rows: unknown): EntityRef[] {
  if (!Array.isArray(rows)) return [];
  const out: EntityRef[] = [];
  for (const row of rows as MembershipRow[]) {
    const e = Array.isArray(row?.entities) ? row.entities[0] : row?.entities;
    if (!e || typeof e !== "object" || !isRole(row.role)) continue;
    const r = e as Record<string, unknown>;
    if (typeof r.id !== "string" || !UUID_RE.test(r.id) || typeof r.legal_name !== "string" || typeof r.country_of_establishment !== "string") continue;
    out.push({
      id: r.id.toLowerCase(),
      legalName: r.legal_name,
      country: r.country_of_establishment,
      vatNumber: typeof r.vat_number === "string" ? r.vat_number : null,
      createdAt: typeof r.created_at === "string" ? r.created_at : "",
      role: row.role,
    });
  }
  return out.sort((a, b) => (a.createdAt === b.createdAt ? a.id.localeCompare(b.id) : a.createdAt < b.createdAt ? -1 : 1));
}

/**
 * Empresa activa: la de la cookie SI es una de las del titular; si no (sin cookie, mal formada, o de otra cuenta), la primera.
 * La cookie solo expresa una preferencia: el id nunca se usa sin haberlo encontrado antes en `entities`.
 */
export function pickActiveEntity(entities: readonly EntityRef[], cookieValue: string | null | undefined): EntityRef | null {
  if (entities.length === 0) return null;
  const wanted = typeof cookieValue === "string" ? cookieValue.toLowerCase() : "";
  return (UUID_RE.test(wanted) ? entities.find((e) => e.id === wanted) : undefined) ?? entities[0]!;
}

/* ---------- Errores de la base de datos ---------- */

export type EntityDbError = "plan_limit" | "hard_limit" | "denied" | "other";

/** Traduce el error de `create_entity` o de un UPDATE. Los disparadores de D1 lanzan `plan_limit:entities` y `hard_limit:entities` (P0001). */
export function classifyEntityError(error: unknown): EntityDbError {
  const e = (error && typeof error === "object" ? error : {}) as { message?: unknown; code?: unknown };
  const msg = typeof e.message === "string" ? e.message : "";
  if (/plan_limit:entities/.test(msg)) return "plan_limit";
  if (/hard_limit:entities/.test(msg)) return "hard_limit";
  // terms_not_accepted: la base de datos exige la aceptación vigente de las condiciones (LEGAL-2); la guarda de /app ya la pide antes.
  if (e.code === "42501" || /permission denied|privacy_not_accepted|terms_not_accepted/.test(msg)) return "denied";
  return "other";
}

export type EntityFailureCode = "sign_in" | "too_many" | "forbidden" | "not_found" | "invalid" | "plan_limit" | "hard_limit" | "failed";
export type EntityFieldName = "legalName" | "country" | "vat" | "profile";
export type EntityFailure = { ok: false; code: EntityFailureCode; field?: EntityFieldName; message: string };

/* ---------- Alta ---------- */

export interface CreateEntityInput {
  legalName: string;
  country: string;
  vatNumber: string;
  /** Respuestas del perfil de cumplimiento, o null para saltarlo. */
  profile: unknown;
}

export interface CreateEntityDeps {
  lang: PlatformLang;
  /** Hay sesión verificada (con el segundo factor superado si lo tiene) y condiciones aceptadas. */
  signedIn: boolean;
  /** Límite por titular: true si se permite. */
  allow(): boolean;
  /** `create_entity`: fila de la empresa y de su owner en la misma transacción. Los límites de plan los aplica el disparador. */
  create(args: { name: string; country: string; vat: string }): Promise<{ id: unknown; error: unknown | null }>;
  /** Escribe el perfil de cumplimiento en la empresa recién creada (el cliente de sesión, bajo RLS: owner). */
  saveProfile(entityId: string, patch: { compliance_profile: Record<string, unknown>; profile_updated_at: string }): Promise<{ error: unknown | null; data?: unknown[] | null }>;
  now(): Date;
}

export type CreateEntityResult = { ok: true; entityId: string; profileSaved: boolean; profileMessage?: string } | EntityFailure;
/** Lo que devuelve el núcleo a la acción: además, la empresa ya validada y normalizada (para completar la cuenta; no sale al navegador). */
export type CreateEntityCoreResult = (Extract<CreateEntityResult, { ok: true }> & { account: AccountCompany }) | EntityFailure;

const fail = (code: EntityFailureCode, message: string, field?: EntityFieldName): EntityFailure => ({ ok: false, code, message, field });

/**
 * Valida de nuevo, en el servidor, lo que llega del navegador y da de alta la empresa con `create_entity`. Sin perfil
 * (`profile` nulo) la empresa queda con `{}`; con perfil inválido NO se crea nada (se avisa antes de gastar el cupo de empresas).
 * Si el perfil no se puede guardar tras crear, la empresa existe y se avisa: se puede completar en los ajustes.
 */
export async function createEntityCore(deps: CreateEntityDeps, raw: unknown): Promise<CreateEntityCoreResult> {
  const copy = authCopy(deps.lang);
  const ec = entityCopy(deps.lang);
  if (!deps.signedIn) return fail("sign_in", copy.server.signInAgain);
  if (!deps.allow()) return fail("too_many", copy.server.tooMany);
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const company = parseCompany({ companyName: input.legalName, country: input.country, vatNumber: input.vatNumber }, copy.validation);
  if (!company.ok) return fail("invalid", company.message, company.field === "company" ? "legalName" : company.field);
  let profile: Record<string, unknown> | null = null;
  if (input.profile != null) {
    const parsed = parseProfileInput(input.profile);
    if (!parsed.ok) return fail("invalid", ec.server.profileInvalid, "profile");
    profile = parsed.value;
  }
  let created: { id: unknown; error: unknown | null };
  try {
    created = await deps.create({ name: company.value.companyName, country: company.value.country, vat: company.value.vatNumber ?? "" });
  } catch {
    created = { id: null, error: true };
  }
  if (created.error || typeof created.id !== "string" || !UUID_RE.test(created.id)) {
    const kind = classifyEntityError(created.error);
    if (kind === "plan_limit") return fail("plan_limit", ec.server.limitReached);
    if (kind === "hard_limit") return fail("hard_limit", ec.server.hardLimit);
    if (kind === "denied") return fail("sign_in", copy.server.signInAgain);
    return fail("failed", copy.server.failed);
  }
  const entityId = created.id.toLowerCase();
  const account: AccountCompany = { name: company.value.companyName, country: company.value.country, vat: company.value.vatNumber ?? null };
  if (!profile) return { ok: true, entityId, profileSaved: false, account };
  let saved = false;
  try {
    const r = await deps.saveProfile(entityId, { compliance_profile: profile, profile_updated_at: deps.now().toISOString() });
    saved = !r.error && Array.isArray(r.data) && r.data.length > 0;
  } catch {
    saved = false;
  }
  return saved ? { ok: true, entityId, profileSaved: true, account } : { ok: true, entityId, profileSaved: false, profileMessage: ec.server.profileNotSaved, account };
}

/* ---------- Edición ---------- */

export type TriState = "yes" | "no" | "unknown";
const tri = (v: unknown): boolean | null | undefined => (v === "yes" ? true : v === "no" ? false : v === "unknown" ? null : undefined);

export interface UpdateEntityInput {
  entityId: string;
  legalName: string;
  vatNumber: string;
  intraEu: TriState;
  intrastat: TriState;
  /** Respuestas del perfil de cumplimiento, o null/ausente para no tocarlas. */
  profile?: unknown;
}

export interface UpdateEntityDeps {
  lang: PlatformLang;
  signedIn: boolean;
  allow(): boolean;
  /** Rol de la persona en ESA empresa, de `entity_members` con su propia sesión; null si no es miembro. */
  roleOf(entityId: string): Promise<EntityRole | null>;
  /** UPDATE de las columnas concedidas, con `.select()`: sin fila no hay éxito (RLS la oculta). */
  update(entityId: string, patch: Record<string, unknown>): Promise<{ error: unknown | null; data?: unknown[] | null }>;
  now(): Date;
}

export type UpdateEntityResult = { ok: true } | EntityFailure;

/**
 * Edita nombre, NIF-IVA, perfil de cumplimiento y los dos datos intracomunitarios. El país NO se edita (no está en el GRANT por
 * columna de `entities` y el disparador lo bloquea con un encargo vigente). Solo owner y admin; con rol inferior o sin pertenencia
 * se rechaza sin tocar nada, aunque la cookie diga otra cosa.
 */
export async function updateEntityCore(deps: UpdateEntityDeps, raw: unknown): Promise<UpdateEntityResult> {
  const copy = authCopy(deps.lang);
  const ec = entityCopy(deps.lang);
  if (!deps.signedIn) return fail("sign_in", copy.server.signInAgain);
  if (!deps.allow()) return fail("too_many", copy.server.tooMany);
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const id = typeof input.entityId === "string" ? input.entityId.toLowerCase() : "";
  if (!UUID_RE.test(id)) return fail("not_found", ec.server.notFound);
  let role: EntityRole | null = null;
  try {
    role = await deps.roleOf(id);
  } catch {
    return fail("failed", copy.server.failed);
  }
  if (!role) return fail("not_found", ec.server.notFound);
  if (!canManageRole(role)) return fail("forbidden", ec.server.forbidden);

  const name = typeof input.legalName === "string" ? input.legalName : "";
  const vat = typeof input.vatNumber === "string" ? input.vatNumber : "";
  const nameError = validateCompanyName(name, copy.validation);
  if (nameError) return fail("invalid", nameError, "legalName");
  const vatError = validateVat(vat, copy.validation);
  if (vatError) return fail("invalid", vatError, "vat");
  const intraEu = tri(input.intraEu);
  const intrastat = tri(input.intrastat);
  if (intraEu === undefined || intrastat === undefined) return fail("invalid", ec.server.invalid);

  const patch: Record<string, unknown> = {
    legal_name: name.trim(),
    vat_number: normalizeVat(vat) || null,
    intra_eu_operations: intraEu,
    intrastat_obliged: intrastat,
  };
  if (input.profile != null) {
    const parsed = parseProfileInput(input.profile);
    if (!parsed.ok) return fail("invalid", ec.server.profileInvalid, "profile");
    patch.compliance_profile = parsed.value;
    patch.profile_updated_at = deps.now().toISOString();
  }
  let error: unknown;
  let rows: unknown[] | null | undefined;
  try {
    ({ error, data: rows } = await deps.update(id, patch));
  } catch {
    error = true;
  }
  // Un UPDATE que no toca ninguna fila (RLS la oculta, o no existe) no es un guardado.
  return error || !Array.isArray(rows) || rows.length === 0 ? fail("failed", copy.server.failed) : { ok: true };
}

/** Empresa ya validada y normalizada (la salida de `parseCompany`), nunca la entrada cruda del formulario. */
export interface AccountCompany {
  name: string;
  country: string;
  vat: string | null;
}

export interface AccountProfileSnapshot {
  company_name: string | null;
  country_of_establishment: string | null;
  vat_number: string | null;
}

export interface AccountFillPlan {
  patch: Record<string, string>;
  /** Columnas que se escriben y deben seguir vacías en la base de datos en el momento de escribir (`.is(col, null)`). */
  onlyIfNull: string[];
}

/**
 * Datos de la cuenta (`profiles.company_*`) a partir de una empresa propia: quien entró con Google no los aportó y la guarda de
 * /app/ los exige. Después son independientes (D1: «la primera entidad se crea con ellos y desde entonces son independientes»).
 * Solo se rellena lo que falta y solo con un perfil leído sin error: una cuenta completa (o sin fila) no se toca, y un valor ya
 * escrito nunca se sobrescribe. Quien aplica el plan lo hace con la condición «sigue vacío» en la propia escritura, para que una
 * lectura vieja o dos pestañas a la vez no pisen datos. El NIF-IVA se escribe solo si la empresa lo tiene (nunca texto vacío).
 */
export function accountFillPlan(profile: AccountProfileSnapshot | null | undefined, c: AccountCompany): AccountFillPlan | null {
  if (!profile) return null;
  const blank = (v: string | null | undefined) => !v || !v.trim();
  if (!blank(profile.company_name) && profile.country_of_establishment) return null;
  const patch: Record<string, string> = {};
  const onlyIfNull: string[] = [];
  if (blank(profile.company_name)) {
    patch.company_name = c.name.trim();
    onlyIfNull.push("company_name");
  }
  if (!profile.country_of_establishment) {
    patch.country_of_establishment = c.country;
    onlyIfNull.push("country_of_establishment");
  }
  const vat = c.vat ? normalizeVat(c.vat) : "";
  if (blank(profile.vat_number) && vat) {
    patch.vat_number = vat;
    onlyIfNull.push("vat_number");
  }
  patch.onboarding_step = ONBOARDING_DONE;
  return { patch, onlyIfNull };
}

/* ---------- Selección ---------- */

/** Destinos a los que puede llevar «Datos de la empresa» tras elegir una empresa: lista cerrada, nunca una URL del formulario. */
export const SELECT_REDIRECTS = ["/app/", "/app/equipo/", "/app/ajustes/empresa/"] as const;
export type SelectRedirect = (typeof SELECT_REDIRECTS)[number];
export const isSelectRedirect = (v: unknown): v is SelectRedirect => typeof v === "string" && (SELECT_REDIRECTS as readonly string[]).includes(v);

