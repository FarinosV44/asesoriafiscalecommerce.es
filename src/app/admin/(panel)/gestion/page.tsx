import Link from "next/link";
import { connection } from "next/server";
import { createEngagementAction } from "@/app/admin/(panel)/gestion/actions";
import { AdminShell } from "@/components/admin/shell";
import { FilterField, inputClass, ResultNotice } from "@/components/admin/list";
import { buttonPrimary, buttonSecondary, EmptyState, PageHeader, Panel, Pill, tableLink } from "@/components/admin/ui";
import { servicesCopy } from "@/content/platform/services-copy";
import { logAdmin } from "@/server/admin/audit";
import { listEngagements } from "@/server/admin/engagements";
import { ENGAGEMENT_MODES, ENGAGEMENT_MODE_LABEL, ENGAGEMENT_SCOPES, ENGAGEMENT_STATUSES, ENGAGEMENT_STATUS_LABEL, RESULT_MESSAGES, parseStatus } from "@/server/admin/engagements-form";
import { adminMetadata, requireAdmin } from "@/server/admin/guard";

export const generateMetadata = adminMetadata("Encargos de gestión");

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const TONE = { active: "success", suspended: "warning", ended: "neutral", declined: "neutral", cancelled: "neutral", draft: "neutral", sent: "info", accepted: "info" } as const;

export default async function AdminManagement({ searchParams }: Props) {
  await connection();
  const admin = await requireAdmin();
  const sp = await searchParams;
  const status = parseStatus(Array.isArray(sp.estado) ? sp.estado[0] : sp.estado);
  const r = Array.isArray(sp.r) ? sp.r[0] : sp.r;
  await logAdmin(admin, "engagements.list", "/admin/gestion/", { meta: { status } });
  const rows = await listEngagements(admin, { status });
  const scopes = servicesCopy("es").scopes;

  return (
    <AdminShell current="management">
      <PageHeader
        title="Encargos de gestión"
        description="Encargos firmados con una empresa de la plataforma. Un encargo ACTIVO que incluye la app da el plan Control a toda la cuenta del propietario mientras dure; al terminarlo o suspenderlo, la cuenta vuelve a su propio plan y sus datos se conservan."
      />
      <ResultNotice result={r} messages={RESULT_MESSAGES} />

      <form method="get" action="/admin/gestion/" role="search" aria-label="Filtrar encargos de gestión" className="mb-5 flex flex-wrap items-end gap-2">
        <FilterField label="Estado">
          <select name="estado" defaultValue={status ?? ""} className={inputClass}>
            <option value="">Todos</option>
            {ENGAGEMENT_STATUSES.map((s) => (
              <option key={s} value={s}>{ENGAGEMENT_STATUS_LABEL[s]}</option>
            ))}
          </select>
        </FilterField>
        <button type="submit" className={buttonPrimary}>Filtrar</button>
        {status ? <Link href="/admin/gestion/" className={buttonSecondary}>Limpiar</Link> : null}
      </form>

      <Panel flush title={`${rows.length} encargos`}>
        {rows.length === 0 ? (
          <EmptyState title="Ningún encargo de gestión con este filtro">Crea el primero con el formulario de abajo.</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table>
              <thead>
                <tr>
                  <th scope="col">Referencia</th>
                  <th scope="col">Empresa</th>
                  <th scope="col">Alcance</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Plan Control</th>
                  <th scope="col">Vigencia</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={e.id}>
                    <td><Link href={`/admin/gestion/${e.id}/`} className={`${tableLink} font-mono text-xs`}>{e.reference}</Link></td>
                    <td className="[overflow-wrap:anywhere]">{e.entities?.legal_name ?? "—"}</td>
                    <td className="text-xs [overflow-wrap:anywhere]">{e.scopes.map((s) => scopes[s] ?? s).join(", ")}</td>
                    <td><Pill tone={TONE[e.status]}>{ENGAGEMENT_STATUS_LABEL[e.status]}</Pill></td>
                    <td>{e.includes_app ? <Pill tone="coral">Incluido</Pill> : "—"}</td>
                    <td className="tabular-nums">{e.starts_on ?? "—"} → {e.ends_on ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel className="mt-5" title="Nuevo encargo" description="Se crea en borrador. El identificador de la empresa está en la ficha del usuario propietario.">
        <form action={createEngagementAction} className="grid gap-3 md:grid-cols-2">
          <FilterField label="Identificador de la empresa (uuid)" className="md:col-span-2">
            <input name="entity_id" required pattern="[0-9a-fA-F-]{36}" maxLength={36} autoComplete="off" className={`${inputClass} font-mono`} />
          </FilterField>
          <fieldset className="md:col-span-2">
            <legend className="text-ink-500 mb-1 text-xs">Alcance (1 a 20)</legend>
            <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
              {ENGAGEMENT_SCOPES.map((s) => (
                <label key={s} className="flex min-h-8 items-center gap-2 text-sm">
                  <input type="checkbox" name="scopes" value={s} className="size-4" />
                  <span>{scopes[s] ?? s}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <FilterField label="Modo">
            <select name="mode" defaultValue="direct" className={inputClass}>
              {ENGAGEMENT_MODES.map((m) => (
                <option key={m} value={m}>{ENGAGEMENT_MODE_LABEL[m]}</option>
              ))}
            </select>
          </FilterField>
          <FilterField label="Países (ISO, separados por comas)">
            <input name="countries" maxLength={120} autoComplete="off" placeholder="DE, FR, IT" className={inputClass} />
          </FilterField>
          <FilterField label="Colaboradores (uno por línea; obligatorio con colaborador o mixto)" className="md:col-span-2">
            <textarea name="collaborator_names" rows={2} maxLength={1700} className="border-sand-500 w-full border bg-white p-2 text-sm" />
          </FilterField>
          <label className="border-sand-300 flex items-start gap-3 border p-3 text-sm md:col-span-2">
            <input type="checkbox" name="includes_app" className="mt-0.5 size-4" />
            <span>
              <strong>Incluye la app (plan Control)</strong>
              <span className="text-ink-500 block text-xs">Marca solo si el encargo cubre el uso de la plataforma. Un encargo puntual (por ejemplo, jurídico) no debe darlo.</span>
            </span>
          </label>
          <div className="md:col-span-2"><button type="submit" className={buttonPrimary}>Crear en borrador</button></div>
        </form>
      </Panel>
    </AdminShell>
  );
}
