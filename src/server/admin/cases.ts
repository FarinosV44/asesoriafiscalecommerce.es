import "server-only";
import { z } from "zod";
import { fail, paginate, type PageOf } from "./data";
import type { AdminContext } from "./guard";
import type { KeyCursor } from "./query";

/**
 * Expedientes (cases / case_messages) para el backoffice. Cada operación llama a una función SQL que solo puede ejecutar
 * service_role (migración 20261205120000) y valida la respuesta con zod. Las que escriben dejan su fila de auditoría en la
 * misma transacción. Reciben el AdminContext: no se pueden usar sin haber superado requireAdmin().
 */
const num = z.coerce.number();

const CaseRow = z.object({
  id: z.string(),
  title: z.string(),
  status: z.string(),
  service_id: z.string(),
  client_id: z.string(),
  client_email: z.string().nullable(),
  client_name: z.string().nullable(),
  company_name: z.string().nullable(),
  assigned_to: z.string().nullable(),
  assigned_name: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
  messages: num,
  awaiting_reply: z.boolean(),
  email_pending: z.boolean(),
});
export type CaseRow = z.infer<typeof CaseRow>;

const CaseMessage = z.object({
  id: z.string(),
  from_staff: z.boolean(),
  /** Lo fija la base al insertar (migración de D9): client, staff o system (aviso sin autor, como el traspaso al owner). */
  author_kind: z.enum(["client", "staff", "system"]).optional(),
  author_id: z.string().nullable(),
  body: z.string(),
  created_at: z.string(),
  email_status: z.enum(["not_applicable", "pending", "sent"]),
  emailed_at: z.string().nullable(),
});
export type CaseMessage = z.infer<typeof CaseMessage>;

const CaseDetailSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    status: z.string(),
    service_id: z.string(),
    client_id: z.string(),
    client_email: z.string().nullable(),
    client_name: z.string().nullable(),
    company_name: z.string().nullable(),
    assigned_to: z.string().nullable(),
    assigned_name: z.string().nullable(),
    created_at: z.string(),
    updated_at: z.string(),
    messages: z.array(CaseMessage),
  })
  .nullable();
export type CaseDetail = NonNullable<z.infer<typeof CaseDetailSchema>>;

const StaffRow = z.object({ user_id: z.string(), display_name: z.string(), role: z.string(), active: z.boolean() });
export type StaffRow = z.infer<typeof StaffRow>;

export interface CasesFilter {
  status: string | null;
  q: string;
  after: KeyCursor | null;
  limit: number;
}

export async function listCases(admin: AdminContext, f: CasesFilter): Promise<PageOf<CaseRow>> {
  const { data, error } = await admin.db.rpc("admin_list_cases", {
    p_status: f.status,
    p_search: f.q || null,
    p_after_updated: f.after?.ts ?? null,
    p_after_id: f.after?.id ?? null,
    p_limit: f.limit + 1,
  });
  if (error) return fail("los expedientes");
  return paginate(z.array(CaseRow).parse(data ?? []), f.limit, (r) => ({ ts: r.updated_at, id: r.id }));
}

export async function getCaseDetail(admin: AdminContext, id: string): Promise<CaseDetail | null> {
  const { data, error } = await admin.db.rpc("admin_case_detail", { p_case: id });
  if (error) return fail("el expediente");
  return CaseDetailSchema.parse(data);
}

export async function listStaff(admin: AdminContext): Promise<StaffRow[]> {
  const { data, error } = await admin.db.rpc("admin_list_staff");
  if (error) return fail("el personal");
  return z.array(StaffRow).parse(data ?? []);
}

/** Claves de resultado de la ficha del expediente (?r=…): las pinta la página con su texto (ver MESSAGES de [id]/page.tsx). */
export type CaseFailure = "cerrado" | "no-existe" | "personal-invalido" | "error";
type Outcome<T = object> = ({ ok: true } & T) | { ok: false; reason: CaseFailure };

/** Del mensaje de la excepción SQL (texto propio de las funciones, nunca el del sistema) a la clave de resultado de la UI. */
export function reasonOf(message: string): CaseFailure {
  if (/cerrado/.test(message)) return "cerrado";
  if (/no encontrado/.test(message)) return "no-existe";
  if (/personal no válido/.test(message)) return "personal-invalido";
  return "error";
}

/** Guarda la respuesta del admin (correo pendiente). */
export async function replyToCase(admin: AdminContext, id: string, body: string, status: string | null): Promise<Outcome<{ messageId: string }>> {
  const { data, error } = await admin.db.rpc("admin_reply_case", { p_case: id, p_admin: admin.user.id, p_body: body, p_status: status, p_admin_email: admin.user.email });
  if (error) return { ok: false, reason: reasonOf(error.message) };
  return typeof data === "string" ? { ok: true, messageId: data } : { ok: false, reason: "error" };
}

export async function setCaseStatus(admin: AdminContext, id: string, status: string): Promise<Outcome<{ changed: boolean }>> {
  const { data, error } = await admin.db.rpc("admin_set_case_status", { p_case: id, p_admin: admin.user.id, p_admin_email: admin.user.email, p_status: status });
  if (error) return { ok: false, reason: reasonOf(error.message) };
  return { ok: true, changed: data === true };
}

/** `assignee` null desasigna. */
export async function assignCase(admin: AdminContext, id: string, assignee: string | null): Promise<Outcome<{ changed: boolean }>> {
  const { data, error } = await admin.db.rpc("admin_assign_case", { p_case: id, p_admin: admin.user.id, p_admin_email: admin.user.email, p_assignee: assignee });
  if (error) return { ok: false, reason: reasonOf(error.message) };
  return { ok: true, changed: data === true };
}

export async function markMessageEmailed(admin: AdminContext, messageId: string): Promise<boolean> {
  const { data, error } = await admin.db.rpc("admin_mark_message_emailed", { p_message: messageId, p_admin: admin.user.id, p_admin_email: admin.user.email });
  return !error && data === true;
}
