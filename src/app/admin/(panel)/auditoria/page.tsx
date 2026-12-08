import Link from "next/link";
import { connection } from "next/server";
import { AdminShell } from "@/components/admin/shell";
import { Pager } from "@/components/admin/list";
import { PremiumSelect } from "@/components/app/ui";
import { buttonPrimary, buttonSecondary, EmptyState, PageHeader, Panel } from "@/components/admin/ui";
import { listAudit, logAdmin } from "@/server/admin/audit";
import { AUDIT_ACTIONS } from "@/server/admin/audit-meta";
import { fmtDateTime } from "@/server/admin/format";
import { adminMetadata, requireAdmin } from "@/server/admin/guard";
import { listHref } from "@/server/admin/query";

export const generateMetadata = adminMetadata("Auditoría");

const PAGE_SIZE = 50;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function AdminAudit({ searchParams }: Props) {
  await connection();
  const admin = await requireAdmin();
  const sp = await searchParams;
  const rawAction = Array.isArray(sp.accion) ? sp.accion[0] : sp.accion;
  const action = (AUDIT_ACTIONS as readonly string[]).includes(rawAction ?? "") ? (rawAction as string) : null;
  const rawAfter = Array.isArray(sp.after) ? sp.after[0] : sp.after;
  const after = rawAfter && /^\d{1,15}$/.test(rawAfter) ? Number(rawAfter) : null;
  await logAdmin(admin, "audit.view", "/admin/auditoria/", { meta: { action, paged: after !== null } });

  const page = await listAudit(admin, { after, action, limit: PAGE_SIZE });

  return (
    <AdminShell current="audit">
      <PageHeader title="Auditoría" description="Registro de accesos y acciones del panel, solo de inserción: ni los administradores pueden modificarlo ni borrarlo." />

      <form method="get" action="/admin/auditoria/" role="search" aria-label="Filtrar el registro" className="mb-5 flex flex-wrap items-end gap-2">
        <PremiumSelect
          name="accion"
          label="Acción"
          defaultValue={action ?? ""}
          className="w-full sm:w-64"
          options={[{ value: "", label: "Todas" }, ...AUDIT_ACTIONS.map((a) => ({ value: a, label: a }))]}
        />
        <button type="submit" className={buttonPrimary}>Filtrar</button>
        {action ? <Link href="/admin/auditoria/" className={buttonSecondary}>Limpiar</Link> : null}
      </form>

      <Panel flush title="Registro de auditoría">
        {page.rows.length === 0 ? (
          <EmptyState title="No hay entradas con este filtro" />
        ) : (
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Registro de auditoría, desplazable">
            <table>
              <thead>
                <tr>
                  <th scope="col">Fecha (Madrid)</th>
                  <th scope="col">Administrador</th>
                  <th scope="col">Acción</th>
                  <th scope="col">Ruta</th>
                  <th scope="col">Objetivo</th>
                  <th scope="col">Detalle</th>
                </tr>
              </thead>
              <tbody>
                {page.rows.map((r) => (
                  <tr key={r.id}>
                    <td className="tabular-nums whitespace-nowrap">{fmtDateTime(r.at)}</td>
                    <td className="[overflow-wrap:anywhere]">{r.admin_email ?? r.admin_id}</td>
                    <td className="font-mono text-xs">{r.action}</td>
                    <td className="font-mono text-xs [overflow-wrap:anywhere]">{r.path ?? "—"}</td>
                    <td className="font-mono text-xs [overflow-wrap:anywhere]">{r.target_id ?? "—"}</td>
                    <td className="font-mono text-xs [overflow-wrap:anywhere]">{r.meta && Object.keys(r.meta).length > 0 ? JSON.stringify(r.meta) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <Pager shown={page.rows.length} isFirst={after === null} firstHref={listHref("/admin/auditoria/", { accion: action })} nextHref={page.next ? listHref("/admin/auditoria/", { accion: action, after: String(page.next) }) : null} />
    </AdminShell>
  );
}
