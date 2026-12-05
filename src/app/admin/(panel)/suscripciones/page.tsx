import Link from "next/link";
import { connection } from "next/server";
import { AdminShell } from "@/components/admin/shell";
import { FilterField, inputClass, Pager } from "@/components/admin/list";
import { buttonPrimary, buttonSecondary, EmptyState, PageHeader, Panel, Pill, tableLink } from "@/components/admin/ui";
import { logAdmin } from "@/server/admin/audit";
import { listSubscriptions } from "@/server/admin/data";
import { fmtDate, fmtDateTime } from "@/server/admin/format";
import { adminMetadata, requireAdmin } from "@/server/admin/guard";
import { encodeCursor, listHref, parseCursor, parsePlan, parseStatus, PLAN_IDS, PLAN_LABEL, STATUS_LABEL, SUBSCRIPTION_STATUSES } from "@/server/admin/query";

export const generateMetadata = adminMetadata("Suscripciones");

const PAGE_SIZE = 50;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function AdminSubscriptions({ searchParams }: Props) {
  await connection();
  const admin = await requireAdmin();
  const sp = await searchParams;
  const status = parseStatus(sp.estado);
  const plan = parsePlan(sp.plan);
  const after = parseCursor(sp.after);
  await logAdmin(admin, "subscriptions.list", "/admin/suscripciones/", { meta: { status, plan, paged: after !== null } });

  const page = await listSubscriptions(admin, { status, plan, after, limit: PAGE_SIZE });
  const filters = { estado: status, plan };

  return (
    <AdminShell current="subscriptions">
      <PageHeader
        title="Suscripciones"
        description="Suscripciones de los planes de pago, las actualizadas más recientemente primero. Solo lectura: las escribe el webhook de Stripe y la conciliación; los servicios de precio cerrado y las cuotas de Gestión no son suscripciones."
      />

      <form method="get" action="/admin/suscripciones/" role="search" aria-label="Filtrar suscripciones" className="mb-5 flex flex-wrap items-end gap-2">
        <FilterField label="Estado">
          <select name="estado" defaultValue={status ?? ""} className={inputClass}>
            <option value="">Todos</option>
            {SUBSCRIPTION_STATUSES.map((s) => (
              <option key={s} value={s}>{STATUS_LABEL[s]}</option>
            ))}
          </select>
        </FilterField>
        <FilterField label="Plan">
          <select name="plan" defaultValue={plan ?? ""} className={inputClass}>
            <option value="">Todos</option>
            {PLAN_IDS.map((p) => (
              <option key={p} value={p}>{PLAN_LABEL[p]}</option>
            ))}
          </select>
        </FilterField>
        <button type="submit" className={buttonPrimary}>Filtrar</button>
        {status || plan ? <Link href="/admin/suscripciones/" className={buttonSecondary}>Limpiar</Link> : null}
      </form>

      <Panel flush title={`${page.rows.length}${page.next ? "+" : ""} suscripciones`}>
        {page.rows.length === 0 ? (
          <EmptyState title="Ninguna suscripción con este filtro">Las cuentas gratuitas sin suscripción no aparecen aquí: están en Usuarios.</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table>
              <thead>
                <tr>
                  <th scope="col">Cuenta</th>
                  <th scope="col">Plan</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Periodicidad</th>
                  <th scope="col">Fin del periodo</th>
                  <th scope="col">Cambio programado</th>
                  <th scope="col">Stripe</th>
                  <th scope="col">Actualizada</th>
                </tr>
              </thead>
              <tbody>
                {page.rows.map((s) => (
                  <tr key={s.user_id}>
                    <td><Link href={`/admin/usuarios/${s.user_id}/`} className={`${tableLink} [overflow-wrap:anywhere]`}>{s.email ?? s.user_id}</Link></td>
                    <td><Pill tone={s.plan === "free" ? "neutral" : "success"}>{PLAN_LABEL[s.plan] ?? s.plan}</Pill></td>
                    <td>
                      <Pill tone={s.status === "active" || s.status === "trialing" ? "success" : s.status === "past_due" || s.status === "unpaid" ? "danger" : "neutral"}>{STATUS_LABEL[s.status as keyof typeof STATUS_LABEL] ?? s.status}</Pill>
                      {s.cancel_at_period_end ? <> <Pill tone="warning">cancela al terminar</Pill></> : null}
                    </td>
                    <td>{s.billing_interval === "year" ? "anual" : s.billing_interval === "month" ? "mensual" : "—"}</td>
                    <td className="tabular-nums">{fmtDate(s.current_period_end)}</td>
                    <td>{s.pending_plan ? (PLAN_LABEL[s.pending_plan] ?? s.pending_plan) : "—"}</td>
                    <td>{s.has_stripe ? "con cliente" : "sin cliente"}</td>
                    <td className="tabular-nums">{fmtDateTime(s.updated_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <Pager shown={page.rows.length} isFirst={after === null} firstHref={listHref("/admin/suscripciones/", filters)} nextHref={page.next ? listHref("/admin/suscripciones/", { ...filters, after: encodeCursor(page.next) }) : null} />
    </AdminShell>
  );
}
