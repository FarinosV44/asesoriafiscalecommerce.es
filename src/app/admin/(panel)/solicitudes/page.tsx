import Link from "next/link";
import { connection } from "next/server";
import { retryEmails } from "@/app/admin/(panel)/actions";
import { AdminShell } from "@/components/admin/shell";
import { buttonPrimary, EmptyState, PageHeader, Panel, Pill, StatCard, StatGrid, tableLink } from "@/components/admin/ui";
import { funnelLabel, leadStats } from "@/lib/admin/overview";
import { leadStatuses, listLeads } from "@/lib/leads/store";
import { logAdmin } from "@/server/admin/audit";
import { adminMetadata, requireAdmin } from "@/server/admin/guard";

export const generateMetadata = adminMetadata("Solicitudes web");

const fmt = new Intl.DateTimeFormat("es-ES", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Madrid" });

type Props = { searchParams: Promise<{ estado?: string; q?: string; reintentadas?: string; borrada?: string }> };

export default async function LeadsPage({ searchParams }: Props) {
  await connection();
  const admin = await requireAdmin();
  const { estado, q, reintentadas, borrada } = await searchParams;
  // El texto buscado puede ser un correo o un teléfono: al registro solo va su longitud.
  await logAdmin(admin, "leads.list", "/admin/solicitudes/", { meta: { status: estado ?? null, q_len: (q ?? "").length } });
  const all = await listLeads();
  const s = leadStats(all);
  const needle = (q ?? "").trim().toLowerCase();
  const leads = all.filter(
    (l) =>
      (!estado || l.status === estado) &&
      (!needle || [l.reference, l.name, l.company, l.email, l.phone].some((v) => v?.toLowerCase().includes(needle))),
  );

  return (
    <AdminShell current="leads">
      <PageHeader
        title="Solicitudes"
        description="Presupuestos, contactos exprés y diagnósticos enviados desde la web. Se guardan antes de enviar el correo."
        actions={
          s.emailPending ? (
            <form action={retryEmails}>
              <button type="submit" className={buttonPrimary}>Reintentar {s.emailPending} correos pendientes</button>
            </form>
          ) : null
        }
      />
      {reintentadas ? <p role="status" className="border-sand-300 mb-4 border bg-white p-3 text-sm">Se han reintentado {reintentadas} correos.</p> : null}
      {borrada ? <p role="status" className="border-sand-300 mb-4 border bg-white p-3 text-sm">Solicitud borrada.</p> : null}

      <StatGrid columns={6} label="Por estado">
        <StatCard label="Todas" value={s.total} href="/admin/solicitudes/" active={!estado} />
        {leadStatuses.map((st) => (
          <StatCard key={st} label={st[0].toUpperCase() + st.slice(1)} value={s.byStatus.get(st) ?? 0} href={`/admin/solicitudes/?estado=${st}`} active={estado === st} />
        ))}
      </StatGrid>

      <form className="mt-5 flex flex-wrap items-end gap-2" role="search">
        {estado ? <input type="hidden" name="estado" value={estado} /> : null}
        <label className="grid w-full gap-1 text-xs sm:w-auto">
          <span className="text-ink-500">Buscar por referencia, nombre, empresa, correo o teléfono</span>
          <input name="q" defaultValue={q} className="border-sand-500 min-h-9 w-full border sm:w-80 bg-white px-2 text-sm" />
        </label>
        <button type="submit" className={buttonPrimary}>Buscar</button>
      </form>

      <Panel className="mt-5" flush title={`${leads.length} solicitudes`}>
        {leads.length ? (
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Solicitudes web, desplazable">
            <table>
              <thead>
                <tr>
                  <th scope="col">Referencia</th>
                  <th scope="col">Cliente</th>
                  <th scope="col">Contacto</th>
                  <th scope="col">Origen</th>
                  <th scope="col">Recibida</th>
                  <th scope="col">Correo equipo</th>
                  <th scope="col">Estado</th>
                </tr>
              </thead>
              <tbody>
                {leads.map((l) => (
                  <tr key={l.reference}>
                    <td><Link href={`/admin/solicitudes/${l.reference}/`} className={`${tableLink} font-mono`}>{l.reference}</Link></td>
                    <td>
                      {l.company || l.name}
                      {l.urgent ? <> <Pill tone="danger">urgente</Pill></> : null}
                    </td>
                    <td className="text-ink-700">{[l.email, l.phone].filter(Boolean).join(" · ")}</td>
                    <td>{funnelLabel[l.funnel] ?? l.funnel}{l.locale !== "es" ? ` (${l.locale})` : ""}</td>
                    <td className="tabular-nums">{fmt.format(new Date(l.receivedAt))}</td>
                    <td><Pill tone={l.notification.team === "enviado" ? "success" : "warning"}>{l.notification.team}</Pill></td>
                    <td><Pill tone={l.status === "nuevo" ? "coral" : l.status === "ganado" ? "success" : "neutral"}>{l.status}</Pill></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No hay solicitudes con este filtro">Cuando alguien pida presupuesto o use el contacto exprés, aparecerá aquí.</EmptyState>
        )}
      </Panel>
    </AdminShell>
  );
}
