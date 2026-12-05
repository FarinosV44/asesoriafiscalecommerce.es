import { notFound } from "next/navigation";
import { connection } from "next/server";
import { updateAdvisoryRequestAction } from "@/app/admin/(panel)/encargos/actions";
import { AdminShell } from "@/components/admin/shell";
import { FilterField, inputClass, ResultNotice } from "@/components/admin/list";
import { buttonPrimary, DefinitionList, PageHeader, Panel, Pill } from "@/components/admin/ui";
import { getAdvisoryRequest } from "@/server/admin/advisory";
import { ADMIN_NOTE_MAX, REQUEST_STATUSES, REQUEST_STATUS_LABEL, REQUEST_STATUS_TONE, type RequestStatus } from "@/server/admin/advisory-query";
import { logAdmin } from "@/server/admin/audit";
import { fmtDateTime, mailtoHref } from "@/server/admin/format";
import { adminMetadata, requireAdmin } from "@/server/admin/guard";
import { isUuid } from "@/server/admin/query";

export const generateMetadata = adminMetadata("Encargo");

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ r?: string }> };

const MESSAGES = {
  ok: { tone: "ok", text: "Cambios guardados." },
  estado: { tone: "error", text: "Estado no válido." },
  enlace: { tone: "error", text: "El enlace de pago debe ser una URL de Stripe (buy.stripe.com o checkout.stripe.com) o quedar vacío." },
  nota: { tone: "error", text: `La nota no puede superar ${ADMIN_NOTE_MAX} caracteres.` },
  error: { tone: "error", text: "No se han podido guardar los cambios: la solicitud puede haberse purgado." },
} as const;

export default async function AdminRequest({ params, searchParams }: Props) {
  await connection();
  const admin = await requireAdmin();
  const { id } = await params;
  const { r } = await searchParams;
  if (!isUuid(id)) notFound();
  const d = await getAdvisoryRequest(admin, id);
  if (!d) notFound();
  await logAdmin(admin, "request.view", `/admin/encargos/${d.id}/`, { targetId: d.id });

  return (
    <AdminShell current="requests">
      <PageHeader
        back={{ href: "/admin/encargos/", label: "Encargos" }}
        title={d.name}
        description={<span className="font-mono text-xs">{d.id}</span>}
        badges={<Pill tone={REQUEST_STATUS_TONE[d.status as RequestStatus] ?? "neutral"}>{REQUEST_STATUS_LABEL[d.status as RequestStatus] ?? d.status}</Pill>}
      />
      <ResultNotice result={r} messages={MESSAGES} />
      <div className="grid gap-5 xl:grid-cols-3">
        <Panel title="Solicitud" className="xl:col-span-2">
          <DefinitionList
            items={[
              { label: "Correo", value: <a className="text-coral-700 font-semibold hover:underline" href={mailtoHref(d.email)}>{d.email}</a> },
              { label: "Teléfono", value: d.phone ?? "—" },
              { label: "Empresa", value: d.company_name ?? "—" },
              { label: "País", value: d.country ?? "—" },
              { label: "NIF-IVA declarado", value: d.vat_number ?? "—" },
              { label: "Servicio", value: d.service_id ?? "consulta general" },
              { label: "Idioma", value: d.locale },
              { label: "Recibida", value: fmtDateTime(d.created_at) },
              { label: "Consentimiento", value: `${fmtDateTime(d.consent_at)} (versión ${d.consent_version})` },
              { label: "Aviso al equipo", value: d.notified_at ? fmtDateTime(d.notified_at) : "sin enviar" },
              { label: "Acuse al solicitante", value: d.acknowledged_at ? fmtDateTime(d.acknowledged_at) : "sin enviar" },
            ]}
          />
          <p className="text-ink-500 mt-4 text-xs">Mensaje</p>
          <p className="mt-1 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{d.message}</p>
        </Panel>
        <Panel title="Gestión" description="El pago no sustituye la aceptación del encargo (D-045): el enlace se envía con la hoja de encargo.">
          <form action={updateAdvisoryRequestAction} className="grid gap-3">
            <input type="hidden" name="id" value={d.id} />
            <FilterField label="Estado">
              <select name="status" defaultValue={d.status} className={inputClass}>
                {REQUEST_STATUSES.map((s) => (
                  <option key={s} value={s}>{REQUEST_STATUS_LABEL[s]}</option>
                ))}
              </select>
            </FilterField>
            <FilterField label="Enlace de pago de Stripe (opcional)">
              <input name="payment_link" type="url" defaultValue={d.payment_link ?? ""} maxLength={260} autoComplete="off" className={inputClass} />
            </FilterField>
            <FilterField label={`Nota interna (máximo ${ADMIN_NOTE_MAX} caracteres)`}>
              <textarea name="admin_note" defaultValue={d.admin_note ?? ""} maxLength={ADMIN_NOTE_MAX} rows={5} className="border-sand-500 w-full border bg-white p-2 text-sm" />
            </FilterField>
            <div><button type="submit" className={buttonPrimary}>Guardar</button></div>
          </form>
        </Panel>
      </div>
    </AdminShell>
  );
}
