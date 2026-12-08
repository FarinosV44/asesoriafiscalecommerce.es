import Link from "next/link";
import { connection } from "next/server";
import { AdminShell } from "@/components/admin/shell";
import { FilterField, inputClass, Pager } from "@/components/admin/list";
import { PremiumSelect } from "@/components/app/ui";
import { buttonPrimary, buttonSecondary, EmptyState, PageHeader, Panel, Pill, tableLink } from "@/components/admin/ui";
import { logAdmin } from "@/server/admin/audit";
import { listCases } from "@/server/admin/cases";
import { CASE_STATUSES, CASE_STATUS_LABEL, isOpenCase, parseCaseStatus } from "@/server/admin/cases-query";
import { fmtDateTime } from "@/server/admin/format";
import { adminMetadata, requireAdmin } from "@/server/admin/guard";
import { encodeCursor, listHref, parseCursor, parseSearch } from "@/server/admin/query";

export const generateMetadata = adminMetadata("Expedientes");

const PAGE_SIZE = 50;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function AdminCases({ searchParams }: Props) {
  await connection();
  const admin = await requireAdmin();
  const sp = await searchParams;
  const status = parseCaseStatus(sp.estado);
  const q = parseSearch(sp.q);
  const after = parseCursor(sp.after);
  // El texto buscado puede ser un correo: al registro solo va su longitud.
  await logAdmin(admin, "cases.list", "/admin/expedientes/", { meta: { status, q_len: q.length, paged: after !== null } });

  const page = await listCases(admin, { status, q, after, limit: PAGE_SIZE });
  const filters = { estado: status, q: q || null };

  return (
    <AdminShell current="cases">
      <PageHeader
        title="Expedientes"
        description="Servicios profesionales que abren los clientes desde la plataforma, con su conversación. Más recientes primero. Aquí se asignan, se responden y se cambia su estado; cada acción queda en la auditoría."
      />

      <form method="get" action="/admin/expedientes/" role="search" aria-label="Filtrar expedientes" className="mb-5 flex flex-wrap items-end gap-2">
        <FilterField label="Título, correo, empresa o identificador" className="w-full sm:w-80">
          <input name="q" type="search" defaultValue={q} maxLength={100} autoComplete="off" className={inputClass} />
        </FilterField>
        <PremiumSelect
          name="estado"
          label="Estado"
          defaultValue={status ?? ""}
          className="w-full sm:w-56"
          options={[{ value: "", label: "Todos" }, ...CASE_STATUSES.map((s) => ({ value: s, label: CASE_STATUS_LABEL[s] }))]}
        />
        <button type="submit" className={buttonPrimary}>Filtrar</button>
        {status || q ? <Link href="/admin/expedientes/" className={buttonSecondary}>Limpiar</Link> : null}
      </form>

      <Panel flush title={`${page.rows.length}${page.next ? "+" : ""} expedientes`}>
        {page.rows.length === 0 ? (
          <EmptyState title="Ningún expediente con este filtro">Cuando un cliente pida un servicio desde la plataforma, aparecerá aquí.</EmptyState>
        ) : (
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Expedientes, desplazable">
            <table>
              <thead>
                <tr>
                  <th scope="col">Expediente</th>
                  <th scope="col">Cliente</th>
                  <th scope="col">Servicio</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Asignado a</th>
                  <th scope="col" className="text-right">Mensajes</th>
                  <th scope="col">Actividad</th>
                </tr>
              </thead>
              <tbody>
                {page.rows.map((c) => (
                  <tr key={c.id}>
                    <td><Link href={`/admin/expedientes/${c.id}/`} className={`${tableLink} [overflow-wrap:anywhere]`}>{c.title}</Link></td>
                    <td className="[overflow-wrap:anywhere]">{c.company_name ?? c.client_name ?? c.client_email ?? c.client_id}</td>
                    <td className="font-mono text-xs">{c.service_id}</td>
                    <td>
                      <Pill tone={c.status === "requested" ? "coral" : isOpenCase(c.status) ? "neutral" : "success"}>{CASE_STATUS_LABEL[c.status as keyof typeof CASE_STATUS_LABEL] ?? c.status}</Pill>
                      {c.awaiting_reply ? <> <Pill tone="warning">espera respuesta</Pill></> : null}
                      {c.email_pending ? <> <Pill tone="danger">correo pendiente</Pill></> : null}
                    </td>
                    <td>{c.assigned_name ?? (isOpenCase(c.status) ? <span className="text-ink-500">sin asignar</span> : "—")}</td>
                    <td className="text-right tabular-nums">{c.messages}</td>
                    <td className="tabular-nums">{fmtDateTime(c.updated_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <Pager shown={page.rows.length} isFirst={after === null} firstHref={listHref("/admin/expedientes/", filters)} nextHref={page.next ? listHref("/admin/expedientes/", { ...filters, after: encodeCursor(page.next) }) : null} />
    </AdminShell>
  );
}
