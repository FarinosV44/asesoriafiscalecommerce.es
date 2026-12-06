import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DbErrorLike, ServicesRepo } from "./core";
import { pageParam, parseCase, parseEngagement, parseMessage, type CaseView, type EngagementView, type MessageView } from "./views";

/**
 * Acceso a datos de `/app/servicios/` con la SESIÓN de la persona (RLS, GRANT por columna, `terms_required` y `mfa_required`): nunca el
 * rol de servicio. Toda consulta filtra por empresa Y por id además de lo que ya impone la RLS. Un error de lectura se propaga (la
 * pantalla muestra `error.tsx`): no se pinta «sin encargos» cuando en realidad la lectura falló.
 */
export const CASES_PAGE_SIZE = 20;
export const THREAD_LIMIT = 200;
const ENGAGEMENT_COLUMNS = "id,reference,status,scopes,countries,mode,collaborator_names,includes_app,engagement_letter_signed_at,starts_on,ends_on,recurring_fee_cents,recurring_unit,payment_link";
const CASE_COLUMNS = "id,service_id,title,status,client_id,created_at,updated_at";

const fail = (op: string): never => {
  throw new Error(`services_${op}_unavailable`);
};

export function servicesRepo(supabase: SupabaseClient): ServicesRepo {
  return {
    async openCase(i) {
      const r = await supabase.rpc("open_client_case", { p_entity: i.entityId, p_service_id: i.serviceId, p_title: i.title, p_body: i.body });
      return { id: typeof r.data === "string" ? r.data : null, error: (r.error as DbErrorLike) ?? null };
    },
    async findOwnCase(i) {
      const r = await supabase.from("cases").select("id,status").eq("id", i.caseId).eq("entity_id", i.entityId).eq("client_id", i.userId).maybeSingle();
      if (r.error) throw new Error("services_case_unavailable");
      return r.data && typeof r.data.id === "string" && typeof r.data.status === "string" ? { id: r.data.id, status: r.data.status } : null;
    },
    async insertMessage(i) {
      const r = await supabase.from("case_messages").insert({ case_id: i.caseId, author_id: i.userId, body: i.body });
      return { error: (r.error as DbErrorLike) ?? null };
    },
  };
}

/** Encargos de la empresa (la RLS solo los deja ver a owner y admin, y nunca un borrador). Los más recientes primero. */
export async function loadEngagements(supabase: SupabaseClient, entityId: string): Promise<EngagementView[]> {
  const r = await supabase.from("engagements").select(ENGAGEMENT_COLUMNS).eq("entity_id", entityId).neq("status", "draft").order("created_at", { ascending: false }).limit(50);
  if (r.error) return fail("engagements");
  return (r.data ?? []).map(parseEngagement).filter((e): e is EngagementView => e !== null);
}

/** Una página de solicitudes de la empresa. Las abiertas por la persona y, para owner y admin, las de sus compañeros (sin mensajes). */
export async function loadCasesPage(supabase: SupabaseClient, entityId: string, userId: string, pageRaw: unknown): Promise<{ cases: CaseView[]; page: number; pages: number; total: number }> {
  const count = await supabase.from("cases").select("id", { count: "exact", head: true }).eq("entity_id", entityId);
  if (count.error) return fail("cases");
  const total = count.count ?? 0;
  const page = pageParam(pageRaw, total, CASES_PAGE_SIZE);
  const from = (page - 1) * CASES_PAGE_SIZE;
  const r = await supabase.from("cases").select(CASE_COLUMNS).eq("entity_id", entityId).order("updated_at", { ascending: false }).order("id", { ascending: false }).range(from, from + CASES_PAGE_SIZE - 1);
  if (r.error) return fail("cases");
  return { cases: (r.data ?? []).map((row) => parseCase(row, userId)).filter((c): c is CaseView => c !== null), page, pages: Math.max(1, Math.ceil(total / CASES_PAGE_SIZE)), total };
}

/** Solicitudes que esperan a la persona (para las tareas de Inicio): las suyas, en estado «esperando al cliente». */
export async function loadWaitingCases(supabase: SupabaseClient, entityId: string, userId: string): Promise<CaseView[]> {
  const r = await supabase.from("cases").select(CASE_COLUMNS).eq("entity_id", entityId).eq("client_id", userId).eq("status", "waiting_client").order("updated_at", { ascending: false }).limit(5);
  if (r.error) return fail("waiting");
  return (r.data ?? []).map((row) => parseCase(row, userId)).filter((c): c is CaseView => c !== null);
}

/** Una solicitud propia de la empresa con sus mensajes (los últimos `THREAD_LIMIT`, del más antiguo al más reciente). Null si no es suya. */
export async function loadThread(supabase: SupabaseClient, entityId: string, userId: string, caseId: string): Promise<{ case: CaseView; messages: MessageView[]; hidden: number } | null> {
  const c = await supabase.from("cases").select(CASE_COLUMNS).eq("id", caseId).eq("entity_id", entityId).eq("client_id", userId).maybeSingle();
  if (c.error) return fail("thread");
  const view = c.data ? parseCase(c.data, userId) : null;
  if (!view) return null;
  const m = await supabase.from("case_messages").select("id,author_id,author_kind,body,created_at", { count: "exact" }).eq("case_id", view.id).order("created_at", { ascending: false }).limit(THREAD_LIMIT);
  if (m.error) return fail("messages");
  const messages = (m.data ?? []).map((row) => parseMessage(row, userId)).filter((x): x is MessageView => x !== null).reverse();
  return { case: view, messages, hidden: Math.max(0, (m.count ?? messages.length) - messages.length) };
}

export interface ContactView {
  name: string;
  credential: string | null;
}

/**
 * «Tu gestor de cuenta» (plan Empresa, D-081): el personal que el equipo asignó a la empresa (`entity_account_manager`, solo nombre y
 * credencial verificada; sin teléfono ni correo). Null si aún no hay ninguno. Quien lo pinta decide si la cuenta es Empresa.
 */
export async function loadAccountManager(supabase: SupabaseClient, entityId: string): Promise<ContactView | null> {
  const r = await supabase.rpc("entity_account_manager", { p_entity: entityId });
  if (r.error) return fail("account manager");
  const row = Array.isArray(r.data) ? (r.data as Array<Record<string, unknown>>)[0] : undefined;
  const name = row && typeof row.display_name === "string" ? row.display_name.slice(0, 120) : "";
  if (!name) return null;
  return { name, credential: typeof row?.verified_credentials === "string" && row.verified_credentials ? row.verified_credentials.slice(0, 200) : null };
}

/** «Tu contacto»: el personal asignado a solicitudes abiertas de la empresa (`entity_contacts`, solo nombre y credencial verificada). */
export async function loadContacts(supabase: SupabaseClient, entityId: string): Promise<ContactView[]> {
  const r = await supabase.rpc("entity_contacts", { p_entity: entityId });
  if (r.error) return fail("contacts");
  const rows = Array.isArray(r.data) ? (r.data as Array<Record<string, unknown>>) : [];
  return rows
    .map((x) => ({ name: typeof x.display_name === "string" ? x.display_name.slice(0, 120) : "", credential: typeof x.verified_credentials === "string" && x.verified_credentials ? x.verified_credentials.slice(0, 200) : null }))
    .filter((x) => x.name.length > 0)
    .slice(0, 10);
}
