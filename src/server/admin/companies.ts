import "server-only";
import { z } from "zod";
import { fail, getUserDetail, listUsers } from "./data";
import type { AdminContext } from "./guard";
import { escapeLike, parseCompanyQuery } from "./engagements-form";
import { isUuid } from "./query";

/**
 * Empresas para el backoffice (CONTROL-INCLUDED, D-081): lo que el personal necesita para dar de alta un encargo sobre la empresa
 * correcta sin pegar uuids a ciegas. Solo lectura con service_role y solo con el AdminContext (requireAdmin()); resultados acotados
 * (10) y búsqueda de 3 a 100 caracteres. Cada búsqueda la registra la página con logAdmin (solo la longitud del texto).
 * Un encargo con la app incluida da Control a TODA la cuenta del propietario de facturación: por eso se enseña siempre quién es.
 */
export const COMPANY_SEARCH_MAX = 10;

const CompanyRow = z.object({
  id: z.string(),
  legal_name: z.string(),
  country_of_establishment: z.string(),
  billing_owner_id: z.string(),
});
export interface Company {
  id: string;
  legalName: string;
  country: string;
  ownerId: string;
  /** Correo del propietario de facturación (la cuenta que recibe el plan). */
  ownerEmail: string | null;
}

const COLUMNS = "id, legal_name, country_of_establishment, billing_owner_id";

/**
 * Correo de cada propietario: una lectura `admin_user_detail` por propietario distinto. Son como mucho COMPANY_SEARCH_MAX en la búsqueda y,
 * en la ficha de un usuario (`listUserCompanies`, hasta 50 empresas), hasta 50 si todas tienen propietarios distintos.
 */
async function ownerEmails(admin: AdminContext, ids: string[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  await Promise.all([...new Set(ids)].map(async (id) => out.set(id, (await getUserDetail(admin, id))?.email ?? null)));
  return out;
}

async function withOwners(admin: AdminContext, rows: z.infer<typeof CompanyRow>[]): Promise<Company[]> {
  const emails = await ownerEmails(admin, rows.map((r) => r.billing_owner_id));
  return rows.map((r) => ({ id: r.id, legalName: r.legal_name, country: r.country_of_establishment, ownerId: r.billing_owner_id, ownerEmail: emails.get(r.billing_owner_id) ?? null }));
}

export async function getCompany(admin: AdminContext, id: string): Promise<Company | null> {
  if (!isUuid(id)) return null;
  const { data, error } = await admin.db.from("entities").select(COLUMNS).eq("id", id).maybeSingle();
  if (error) return fail("la empresa");
  return data ? (await withOwners(admin, [CompanyRow.parse(data)]))[0] : null;
}

/** Empresas a las que pertenece un usuario (con su rol), para su ficha. */
export async function listUserCompanies(admin: AdminContext, userId: string): Promise<(Company & { role: string })[]> {
  if (!isUuid(userId)) return [];
  const { data, error } = await admin.db.from("entity_members").select("role, entities(id, legal_name, country_of_establishment, billing_owner_id)").eq("user_id", userId).limit(50);
  if (error) return fail("las empresas del usuario");
  const rows = z.array(z.object({ role: z.string(), entities: CompanyRow.nullable() })).parse(data ?? []).flatMap((r) => (r.entities ? [{ role: r.role, entity: r.entities }] : []));
  const companies = await withOwners(admin, rows.map((r) => r.entity));
  return rows.map((r, i) => ({ ...companies[i], role: r.role }));
}

/** Busca por nombre legal o por correo o nombre del propietario de facturación. Texto no válido (corto o largo) = sin resultados. */
export async function searchCompanies(admin: AdminContext, raw: unknown): Promise<Company[]> {
  const q = parseCompanyQuery(raw);
  if (!q) return [];
  const byName = admin.db.from("entities").select(COLUMNS).ilike("legal_name", `%${escapeLike(q)}%`).order("legal_name").limit(COMPANY_SEARCH_MAX);
  const owners = await listUsers(admin, { q, plan: null, after: null, limit: 5 });
  const ownerIds = owners.rows.map((u) => u.id);
  const [nameRes, ownerRes] = await Promise.all([
    byName,
    ownerIds.length ? admin.db.from("entities").select(COLUMNS).in("billing_owner_id", ownerIds).order("legal_name").limit(COMPANY_SEARCH_MAX) : Promise.resolve({ data: [], error: null }),
  ]);
  if (nameRes.error || ownerRes.error) return fail("las empresas");
  const seen = new Set<string>();
  const rows = z.array(CompanyRow).parse([...(ownerRes.data ?? []), ...(nameRes.data ?? [])]).filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true))).slice(0, COMPANY_SEARCH_MAX);
  return withOwners(admin, rows);
}
