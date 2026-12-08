import Link from "next/link";
import { connection } from "next/server";
import { AdminShell } from "@/components/admin/shell";
import { FilterField, inputClass, Pager } from "@/components/admin/list";
import { PremiumSelect } from "@/components/app/ui";
import { buttonPrimary, buttonSecondary, EmptyState, PageHeader, Panel, Pill, tableLink } from "@/components/admin/ui";
import { listAdvisoryRequests } from "@/server/admin/advisory";
import { parseRequestStatus, REQUEST_STATUSES, REQUEST_STATUS_LABEL, REQUEST_STATUS_TONE, type RequestStatus } from "@/server/admin/advisory-query";
import { logAdmin } from "@/server/admin/audit";
import { fmtDateTime } from "@/server/admin/format";
import { adminMetadata, requireAdmin } from "@/server/admin/guard";
import { encodeCursor, listHref, parseCursor, parseSearch } from "@/server/admin/query";

export const generateMetadata = adminMetadata("Encargos");

const PAGE_SIZE = 50;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function AdminRequests({ searchParams }: Props) {
  await connection();
  const admin = await requireAdmin();
  const sp = await searchParams;
  const status = parseRequestStatus(sp.estado);
  const q = parseSearch(sp.q);
  const after = parseCursor(sp.after);
  await logAdmin(admin, "requests.list", "/admin/encargos/", { meta: { status, q_len: q.length, paged: after !== null } });

  const page = await listAdvisoryRequests(admin, { status, q, after, limit: PAGE_SIZE });
  const filters = { estado: status, q: q || null };

  return (
    <AdminShell current="requests">
      <PageHeader
        title="Encargos"
        description="Solicitudes de encargo profesional que llegan de la web y de la plataforma (representación fiscal, OSS/IOSS, EPR, GPSR…). Distintas de las solicitudes web (presupuestos y contactos), que se guardan en disco."
      />

      <form method="get" action="/admin/encargos/" role="search" aria-label="Filtrar encargos" className="mb-5 flex flex-wrap items-end gap-2">
        <FilterField label="Nombre, correo, empresa o identificador" className="w-full sm:w-80">
          <input name="q" type="search" defaultValue={q} maxLength={100} autoComplete="off" className={inputClass} />
        </FilterField>
        <PremiumSelect
          name="estado"
          label="Estado"
          defaultValue={status ?? ""}
          className="w-full sm:w-56"
          options={[{ value: "", label: "Todos" }, ...REQUEST_STATUSES.map((s) => ({ value: s, label: REQUEST_STATUS_LABEL[s] }))]}
        />
        <button type="submit" className={buttonPrimary}>Filtrar</button>
        {status || q ? <Link href="/admin/encargos/" className={buttonSecondary}>Limpiar</Link> : null}
      </form>

      <Panel flush title={`${page.rows.length}${page.next ? "+" : ""} solicitudes de encargo`}>
        {page.rows.length === 0 ? (
          <EmptyState title="Ninguna solicitud de encargo con este filtro">Cuando alguien pida un encargo, aparecerá aquí.</EmptyState>
        ) : (
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Solicitudes de encargo, desplazable">
            <table>
              <thead>
                <tr>
                  <th scope="col">Solicitante</th>
                  <th scope="col">Empresa</th>
                  <th scope="col">Servicio</th>
                  <th scope="col">Recibida</th>
                  <th scope="col">Estado</th>
                </tr>
              </thead>
              <tbody>
                {page.rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/admin/encargos/${r.id}/`} className={`${tableLink} [overflow-wrap:anywhere]`}>{r.name}</Link>
                      <div className="text-ink-500 text-xs [overflow-wrap:anywhere]">{r.email}</div>
                    </td>
                    <td>{[r.company_name, r.country].filter(Boolean).join(" · ") || "—"}</td>
                    <td className="font-mono text-xs">{r.service_id ?? "general"}</td>
                    <td className="tabular-nums">{fmtDateTime(r.created_at)}</td>
                    <td>
                      <Pill tone={REQUEST_STATUS_TONE[r.status as RequestStatus] ?? "neutral"}>{REQUEST_STATUS_LABEL[r.status as RequestStatus] ?? r.status}</Pill>
                      {r.has_payment_link ? <> <Pill>enlace de pago</Pill></> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <Pager shown={page.rows.length} isFirst={after === null} firstHref={listHref("/admin/encargos/", filters)} nextHref={page.next ? listHref("/admin/encargos/", { ...filters, after: encodeCursor(page.next) }) : null} />
    </AdminShell>
  );
}
