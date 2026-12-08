import Link from "next/link";
import { connection } from "next/server";
import { AdminShell } from "@/components/admin/shell";
import { FilterField, inputClass, Pager } from "@/components/admin/list";
import { PremiumSelect } from "@/components/app/ui";
import { buttonPrimary, buttonSecondary, EmptyState, PageHeader, Panel, Pill, tableLink } from "@/components/admin/ui";
import { logAdmin } from "@/server/admin/audit";
import { listUsers } from "@/server/admin/data";
import { fmtDate, fmtDateTime } from "@/server/admin/format";
import { adminMetadata, requireAdmin } from "@/server/admin/guard";
import { EXPORT_MAX_ROWS } from "@/server/admin/users-csv";
import { encodeCursor, listHref, parseCursor, parsePlan, parseSearch, PLAN_IDS, PLAN_LABEL, STATUS_LABEL } from "@/server/admin/query";

export const generateMetadata = adminMetadata("Usuarios");

const PAGE_SIZE = 50;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function AdminUsers({ searchParams }: Props) {
  await connection();
  const admin = await requireAdmin();
  const sp = await searchParams;
  const q = parseSearch(sp.q);
  const plan = parsePlan(sp.plan);
  const after = parseCursor(sp.after);
  // El texto buscado puede ser un correo: al registro solo va su longitud.
  await logAdmin(admin, "users.list", "/admin/usuarios/", { meta: { q_len: q.length, plan, paged: after !== null } });

  const page = await listUsers(admin, { q, plan, after, limit: PAGE_SIZE });
  const filters = { q: q || null, plan };

  return (
    <AdminShell current="users">
      <PageHeader
        title="Usuarios"
        description={`Cuentas registradas, las más recientes primero. Solo lectura: no se editan datos de nadie desde aquí. El NIF-IVA no se muestra (lo declara el cliente y no está verificado). La exportación CSV se limita a ${EXPORT_MAX_ROWS} filas; si se queda corta, el propio archivo lo avisa en su última fila.`}
        actions={<a href={listHref("/admin/usuarios/export/", filters)} download className={buttonSecondary}>Exportar CSV</a>}
      />

      <form method="get" action="/admin/usuarios/" role="search" aria-label="Filtrar usuarios" className="mb-5 flex flex-wrap items-end gap-2">
        <FilterField label="Correo, nombre, empresa o identificador" className="w-full sm:w-80">
          <input name="q" type="search" defaultValue={q} maxLength={100} autoComplete="off" className={inputClass} />
        </FilterField>
        <PremiumSelect
          name="plan"
          label="Plan"
          defaultValue={plan ?? ""}
          className="w-full sm:w-48"
          options={[{ value: "", label: "Todos" }, ...PLAN_IDS.map((p) => ({ value: p, label: PLAN_LABEL[p] }))]}
        />
        <button type="submit" className={buttonPrimary}>Filtrar</button>
        {q || plan ? <Link href="/admin/usuarios/" className={buttonSecondary}>Limpiar</Link> : null}
      </form>

      <Panel flush title={`${page.rows.length}${page.next ? "+" : ""} usuarios`}>
        {page.rows.length === 0 ? (
          <EmptyState title="Ningún usuario con este filtro">{q || plan ? "Prueba con otro texto u otro plan." : "Todavía no hay cuentas registradas."}</EmptyState>
        ) : (
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Usuarios, desplazable">
            <table>
              <thead>
                <tr>
                  <th scope="col">Correo</th>
                  <th scope="col">Nombre y empresa</th>
                  <th scope="col">País</th>
                  <th scope="col">Alta</th>
                  <th scope="col">Último acceso</th>
                  <th scope="col">Plan</th>
                  <th scope="col">Suscripción</th>
                  <th scope="col" className="text-right">Expedientes</th>
                </tr>
              </thead>
              <tbody>
                {page.rows.map((u) => (
                  <tr key={u.id}>
                    <td><Link href={`/admin/usuarios/${u.id}/`} className={`${tableLink} [overflow-wrap:anywhere]`}>{u.email ?? "sin correo"}</Link></td>
                    <td>{[u.full_name, u.company_name].filter(Boolean).join(" · ") || "—"}</td>
                    <td>{u.country_of_establishment ?? "—"}</td>
                    <td className="tabular-nums">{fmtDate(u.created_at)}</td>
                    <td className="tabular-nums">{fmtDateTime(u.last_sign_in_at)}</td>
                    <td><Pill tone={u.plan === "free" ? "neutral" : "success"}>{PLAN_LABEL[u.plan] ?? u.plan}</Pill></td>
                    <td>{STATUS_LABEL[u.status as keyof typeof STATUS_LABEL] ?? u.status}</td>
                    <td className="text-right tabular-nums">{u.cases}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <Pager shown={page.rows.length} isFirst={after === null} firstHref={listHref("/admin/usuarios/", filters)} nextHref={page.next ? listHref("/admin/usuarios/", { ...filters, after: encodeCursor(page.next) }) : null} />
    </AdminShell>
  );
}
