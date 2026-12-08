import { notFound } from "next/navigation";
import { connection } from "next/server";
import { transitionEngagementAction, updateEngagementAction } from "@/app/admin/(panel)/gestion/actions";
import { AdminShell } from "@/components/admin/shell";
import { FilterField, inputClass, ResultNotice } from "@/components/admin/list";
import { PremiumSelect } from "@/components/app/ui";
import { buttonPrimary, DefinitionList, PageHeader, Panel, Pill } from "@/components/admin/ui";
import { servicesCopy } from "@/content/platform/services-copy";
import { logAdmin } from "@/server/admin/audit";
import { listManagerChoices, managersOf } from "@/server/admin/account-managers";
import { getCompany } from "@/server/admin/companies";
import { getEngagement } from "@/server/admin/engagements";
import { getTracker } from "@/server/admin/registration-tracker";
import { REGISTRATION_MESSAGES } from "@/server/admin/registration-form";
import { RegistrationPanel } from "@/components/admin/registration-panel";
import { END_REASONS, END_REASON_LABEL, ENGAGEMENT_MODE_LABEL, ENGAGEMENT_STATUS_LABEL, NEXT_STATUSES, RESULT_MESSAGES, type EngagementMode } from "@/server/admin/engagements-form";
import { fmtDateTime } from "@/server/admin/format";
import { adminMetadata, requireAdmin } from "@/server/admin/guard";
import { isUuid } from "@/server/admin/query";

export const generateMetadata = adminMetadata("Encargo de gestión");

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ r?: string }> };

const MILESTONES = [
  ["conflict", "Conflicto de intereses comprobado", "conflict_checked_at"],
  ["kyc", "KYC completado", "kyc_completed_at"],
  ["letter", "Hoja de encargo firmada", "engagement_letter_signed_at"],
  ["mandate", "Mandato de representación firmado", "mandate_signed_at"],
] as const;

export default async function AdminEngagement({ params, searchParams }: Props) {
  await connection();
  const admin = await requireAdmin();
  const { id } = await params;
  const { r } = await searchParams;
  if (!isUuid(id)) notFound();
  const e = await getEngagement(admin, id);
  if (!e) notFound();
  await logAdmin(admin, "engagement.view", `/admin/gestion/${e.id}/`, { targetId: e.id });
  const scopes = servicesCopy("es").scopes;
  const company = await getCompany(admin, e.entity_id);
  const managerId = (await managersOf(admin, [e.entity_id])).get(e.entity_id);
  const managerName = managerId ? ((await listManagerChoices(admin)).find((s) => s.userId === managerId)?.name ?? "personal inactivo") : null;
  const closed = e.status === "ended" || e.status === "declined" || e.status === "cancelled";
  const next = NEXT_STATUSES[e.status];
  const live = e.status === "active" && e.includes_app;
  const tracker = await getTracker(admin, e.id, { id: e.id, reference: e.reference, status: e.status });

  return (
    <AdminShell current="management">
      <PageHeader
        back={{ href: "/admin/gestion/", label: "Encargos de gestión" }}
        title={<span className="font-mono">{e.reference}</span>}
        description={e.entities?.legal_name ?? "Empresa sin nombre"}
        badges={
          <>
            <Pill tone={e.status === "active" ? "success" : "neutral"}>{ENGAGEMENT_STATUS_LABEL[e.status]}</Pill>
            {e.includes_app ? <Pill tone="coral">Incluye la app (Control)</Pill> : null}
          </>
        }
      />
      <ResultNotice result={r} messages={{ ...RESULT_MESSAGES, ...REGISTRATION_MESSAGES }} />
      {live ? (
        <p className="border-sand-300 mb-4 border bg-white p-3 text-sm" role="status">
          Este encargo está activo y incluye la app: la cuenta del propietario tiene el plan Control (si hay fechas, solo dentro de ellas). Al terminarlo o suspenderlo vuelve a su plan.
        </p>
      ) : null}
      <div className="grid gap-5 xl:grid-cols-3">
        <Panel title="Encargo" className="xl:col-span-2">
          <DefinitionList
            items={[
              { label: "Empresa (uuid)", value: <span className="font-mono text-xs">{e.entity_id}</span> },
              { label: "Cuenta propietaria (recibe el plan)", value: <span className="[overflow-wrap:anywhere]">{company?.ownerEmail ?? "sin correo"}{company ? <span className="text-ink-500 block font-mono text-xs">{company.ownerId}</span> : null}</span> },
              { label: "Gestor de cuenta", value: managerName ?? "Sin gestor asignado" },
              { label: "Alcance", value: e.scopes.map((s) => scopes[s] ?? s).join(", ") },
              { label: "Países", value: e.countries.join(", ") || "—" },
              { label: "Modo", value: ENGAGEMENT_MODE_LABEL[e.mode as EngagementMode] ?? e.mode },
              { label: "Colaboradores", value: e.collaborator_names.join(", ") || "—" },
              { label: "Alta", value: fmtDateTime(e.created_at) },
              ...(e.end_reason ? [{ label: "Motivo del cierre", value: END_REASON_LABEL[e.end_reason as keyof typeof END_REASON_LABEL] ?? e.end_reason }] : []),
            ]}
          />
        </Panel>
        <Panel title="Cambiar estado" description={closed ? "Encargo cerrado: no admite más cambios." : "Aceptar exige conflicto, KYC y hoja de encargo; activar una representación exige mandato y capacidad confirmada."}>
          {next.length === 0 ? (
            <p className="text-ink-500 text-sm">Sin cambios posibles.</p>
          ) : (
            <div className="grid gap-3">
              {next.map((to) => (
                <form key={to} action={transitionEngagementAction} className="grid gap-2">
                  <input type="hidden" name="id" value={e.id} />
                  <input type="hidden" name="to" value={to} />
                  {to === "ended" ? (
                    <PremiumSelect name="end_reason" label="Motivo del cierre" required defaultValue="" placeholder="Elige…" options={END_REASONS.map((m) => ({ value: m, label: END_REASON_LABEL[m] }))} />
                  ) : null}
                  <div><button type="submit" className={buttonPrimary}>Pasar a «{ENGAGEMENT_STATUS_LABEL[to]}»</button></div>
                </form>
              ))}
            </div>
          )}
        </Panel>
      </div>

      {tracker ? <RegistrationPanel engagementId={e.id} tracker={tracker} closed={closed} draft={e.status === "draft"} /> : null}

      {closed ? null : (
        <Panel className="mt-5" title="Datos y plan" description="La casilla del plan Control se aplica en cuanto el encargo está activo (y, si hay fechas, dentro de ellas).">
          <form action={updateEngagementAction} className="grid gap-3 md:grid-cols-2">
            <input type="hidden" name="id" value={e.id} />
            <input type="hidden" name="includes_app_was" value={e.includes_app ? "1" : "0"} />
            <input type="hidden" name="starts_on_was" value={e.starts_on ?? ""} />
            <input type="hidden" name="ends_on_was" value={e.ends_on ?? ""} />
            <label className="border-sand-300 flex items-start gap-3 border p-3 text-sm md:col-span-2">
              <input type="checkbox" name="includes_app" defaultChecked={e.includes_app} className="mt-0.5 size-4" />
              <span>
                <strong>Incluye la app (plan Control)</strong>
                <span className="text-ink-500 block text-xs">Mientras el encargo esté activo, toda la cuenta del propietario tiene Control. Al terminar o suspender, vuelve a su plan y los datos se conservan.</span>
              </span>
            </label>
            <FilterField label="Inicio (AAAA-MM-DD; vacío = al activarlo)">
              <input name="starts_on" defaultValue={e.starts_on ?? ""} maxLength={10} placeholder="2026-12-01" autoComplete="off" className={inputClass} />
            </FilterField>
            <FilterField label="Fin (AAAA-MM-DD; vacío = sin fecha)">
              <input name="ends_on" defaultValue={e.ends_on ?? ""} maxLength={10} placeholder="2027-12-01" autoComplete="off" className={inputClass} />
            </FilterField>
            <fieldset className="md:col-span-2">
              <legend className="text-ink-500 mb-1 text-xs">Hitos</legend>
              <div className="grid gap-1 sm:grid-cols-2">
                {MILESTONES.map(([key, label, column]) => (
                  <label key={key} className="flex min-h-8 items-center gap-2 text-sm">
                    <input type="checkbox" name={key} defaultChecked={e[column] !== null} className="size-4" />
                    <input type="hidden" name={`${key}_was`} value={e[column] !== null ? "1" : "0"} />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="md:col-span-2"><button type="submit" className={buttonPrimary}>Guardar</button></div>
          </form>
        </Panel>
      )}
    </AdminShell>
  );
}
