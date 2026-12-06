import { notFound } from "next/navigation";
import { connection } from "next/server";
import { assignCaseAction, markEmailedAction, replyCaseAction, setCaseStatusAction } from "@/app/admin/(panel)/expedientes/actions";
import { AdminShell } from "@/components/admin/shell";
import { FilterField, inputClass, ResultNotice } from "@/components/admin/list";
import { buttonPrimary, buttonSecondary, DefinitionList, PageHeader, Panel, Pill } from "@/components/admin/ui";
import { logAdmin } from "@/server/admin/audit";
import { type CaseMessage, getCaseDetail, listStaff } from "@/server/admin/cases";
import { CASE_REPLY_MAX, CASE_STATUS_LABEL, isOpenCase, REPLY_BODY_TEXT, REPLY_STATUSES, SET_STATUSES } from "@/server/admin/cases-query";
import { fmtDateTime } from "@/server/admin/format";
import { adminMetadata, requireAdmin } from "@/server/admin/guard";
import { isUuid } from "@/server/admin/query";

export const generateMetadata = adminMetadata("Expediente");

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ r?: string }> };

const MESSAGES = {
  ok: { tone: "ok", text: "Respuesta guardada. Está pendiente de enviar por correo: el cliente ya la ve en su área privada." },
  "estado-ok": { tone: "ok", text: "Estado actualizado." },
  asignado: { tone: "ok", text: "Expediente asignado." },
  desasignado: { tone: "ok", text: "Expediente sin asignar." },
  enviado: { tone: "ok", text: "Respuesta marcada como enviada por correo." },
  vacio: { tone: "error", text: REPLY_BODY_TEXT.vacio },
  caracteres: { tone: "error", text: REPLY_BODY_TEXT.caracteres },
  largo: { tone: "error", text: REPLY_BODY_TEXT.largo },
  estado: { tone: "error", text: "Estado no válido." },
  personal: { tone: "error", text: "Selecciona a una persona del personal." },
  "sin-cambio": { tone: "ok", text: "Sin cambios: el expediente ya estaba así (mismo estado o misma asignación)." },
  cerrado: { tone: "error", text: "El expediente está cerrado o cancelado: ya no admite cambios." },
  "no-existe": { tone: "error", text: "El expediente ya no existe." },
  "personal-invalido": { tone: "error", text: "Esa persona no puede recibir expedientes: solo personal profesional o de soporte activo." },
  error: { tone: "error", text: "No se ha podido completar la acción. Vuelve a intentarlo; si persiste, mira el registro del servidor." },
} as const;

/** El aviso del sistema (p. ej. el traspaso al owner), discontinuo y sin fondo como en la conversación del cliente (verificación visual D9, m-D). */
function messageTone(m: CaseMessage): string {
  if (m.author_kind === "system") return "border-ink-700/25 border-dashed bg-transparent text-ink-700";
  return m.from_staff ? "border-coral-100 bg-coral-50" : "border-sand-300 bg-white";
}

/**
 * Quién escribió el mensaje. Un mensaje de cliente cuyo autor ya no es el cliente del expediente es de quien lo abrió antes del
 * traspaso al owner (re-auditoría D9, B4): no se confunde con el cliente actual de la ficha.
 */
function messageAuthor(m: CaseMessage, clientId: string): string {
  if (m.author_kind === "system") return "Aviso";
  if (m.from_staff) return "Despacho";
  if (m.author_kind === "client" && m.author_id !== clientId) return "Cliente anterior (quien abrió la solicitud)";
  return "Cliente";
}

export default async function AdminCase({ params, searchParams }: Props) {
  await connection();
  const admin = await requireAdmin();
  const { id } = await params;
  const { r } = await searchParams;
  if (!isUuid(id)) notFound();
  const c = await getCaseDetail(admin, id);
  if (!c) notFound();
  await logAdmin(admin, "case.view", `/admin/expedientes/${c.id}/`, { targetId: c.id });
  const open = isOpenCase(c.status);
  // Solo profesional y soporte: un administrador no se asigna expedientes (la función SQL lo rechaza).
  const staff = open ? (await listStaff(admin)).filter((s) => s.active && s.role !== "admin") : [];

  return (
    <AdminShell current="cases">
      <PageHeader
        back={{ href: "/admin/expedientes/", label: "Expedientes" }}
        title={c.title}
        description={<span className="font-mono text-xs">{c.id}</span>}
        badges={
          <>
            <Pill tone={c.status === "requested" ? "coral" : open ? "neutral" : "success"}>{CASE_STATUS_LABEL[c.status as keyof typeof CASE_STATUS_LABEL] ?? c.status}</Pill>
            <Pill>{c.service_id}</Pill>
          </>
        }
      />
      <ResultNotice result={r} messages={MESSAGES} />

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="grid content-start gap-5 xl:col-span-2">
          <Panel title="Conversación" description={`${c.messages.length} ${c.messages.length === 1 ? "mensaje" : "mensajes"}${c.messages.length >= 500 ? " (se muestran los 500 últimos)" : ""}`}>
            <ol className="grid gap-3">
              {c.messages.map((m) => (
                <li key={m.id} className={`border p-3 text-sm ${messageTone(m)}`}>
                  <p className="text-ink-500 mb-1 flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold">{messageAuthor(m, c.client_id)}</span>
                    <time dateTime={m.created_at}>{fmtDateTime(m.created_at)}</time>
                    {m.from_staff && m.email_status === "pending" ? <Pill tone="danger">correo pendiente</Pill> : null}
                    {m.from_staff && m.email_status === "sent" ? <Pill tone="success">enviado {fmtDateTime(m.emailed_at)}</Pill> : null}
                  </p>
                  <p className="max-w-[75ch] whitespace-pre-wrap [overflow-wrap:anywhere]">{m.body}</p>
                  {m.from_staff && m.email_status === "pending" ? (
                    <form action={markEmailedAction} className="mt-2">
                      <input type="hidden" name="case_id" value={c.id} />
                      <input type="hidden" name="message_id" value={m.id} />
                      <button type="submit" className={buttonSecondary}>Marcar como enviada por correo</button>
                    </form>
                  ) : null}
                </li>
              ))}
            </ol>
          </Panel>

          {open ? (
            <Panel id="acciones" title="Responder" description="El correo al cliente no se envía desde aquí todavía: la respuesta queda pendiente y se marca cuando se envíe a mano.">
              <form action={replyCaseAction} className="grid gap-3">
                <input type="hidden" name="case_id" value={c.id} />
                <label className="grid gap-1 text-xs">
                  <span className="text-ink-500">Respuesta (máximo {CASE_REPLY_MAX.toLocaleString("es-ES")} caracteres)</span>
                  <textarea name="body" required maxLength={CASE_REPLY_MAX} rows={6} className="border-sand-500 w-full border bg-white p-2 text-sm" />
                </label>
                <FilterField label="Estado tras responder" className="max-w-xs">
                  <select name="status" defaultValue="" className={inputClass}>
                    <option value="">Esperando al cliente</option>
                    {REPLY_STATUSES.filter((s) => s !== "waiting_client").map((s) => (
                      <option key={s} value={s}>{CASE_STATUS_LABEL[s]}</option>
                    ))}
                  </select>
                </FilterField>
                <div><button type="submit" className={buttonPrimary}>Guardar respuesta</button></div>
              </form>
            </Panel>
          ) : (
            <Panel id="acciones" title="Expediente cerrado">
              <p className="text-ink-500 text-sm">Un expediente cerrado o cancelado ya no admite respuestas, cambios de estado ni asignaciones.</p>
            </Panel>
          )}
        </div>

        <div className="grid content-start gap-5">
          <Panel title="Cliente">
            <DefinitionList
              columns={1}
              items={[
                { label: "Empresa", value: c.company_name ?? "—" },
                { label: "Nombre", value: c.client_name ?? "—" },
                { label: "Correo", value: c.client_email ?? "—" },
                { label: "Ficha", value: <a className="text-coral-700 font-semibold hover:underline" href={`/admin/usuarios/${c.client_id}/`}>Ver la cuenta</a> },
                { label: "Abierto", value: fmtDateTime(c.created_at) },
                { label: "Última actividad", value: fmtDateTime(c.updated_at) },
              ]}
            />
          </Panel>

          {open ? (
            <>
              <Panel title="Asignación" description="Quien esté asignado ve el expediente y sus mensajes por RLS (con segundo factor). El profesional ve además la ficha de empresa del cliente.">
                <p className="mb-2 text-sm">Ahora: <span className="font-semibold">{c.assigned_name ?? "sin asignar"}</span></p>
                <form action={assignCaseAction} className="grid gap-2">
                  <input type="hidden" name="case_id" value={c.id} />
                  <FilterField label="Asignar a">
                    <select name="assignee" defaultValue={c.assigned_to ?? ""} className={inputClass}>
                      <option value="">Sin asignar</option>
                      {staff.map((s) => (
                        <option key={s.user_id} value={s.user_id}>{s.display_name} ({s.role === "professional" ? "profesional" : "soporte"})</option>
                      ))}
                    </select>
                  </FilterField>
                  <div><button type="submit" className={buttonSecondary}>Guardar asignación</button></div>
                </form>
              </Panel>
              <Panel title="Cambiar estado" description="Sin enviar mensaje. Cerrado y cancelado son definitivos.">
                <form action={setCaseStatusAction} className="grid gap-2">
                  <input type="hidden" name="case_id" value={c.id} />
                  <FilterField label="Nuevo estado">
                    <select name="status" defaultValue={c.status === "requested" ? "quoted" : c.status} className={inputClass}>
                      {SET_STATUSES.map((s) => (
                        <option key={s} value={s}>{CASE_STATUS_LABEL[s]}</option>
                      ))}
                    </select>
                  </FilterField>
                  <div><button type="submit" className={buttonSecondary}>Cambiar estado</button></div>
                </form>
              </Panel>
            </>
          ) : null}
        </div>
      </div>
    </AdminShell>
  );
}
