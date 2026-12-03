import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { AdminShell } from "@/components/admin/shell";
import { buttonSecondary, PageHeader, Panel, Pill, StatCard, StatGrid, tableLink } from "@/components/admin/ui";
import { configChecks, contentReview, funnelLabel, leadStats, seoState } from "@/lib/admin/overview";
import { listLeads } from "@/lib/leads/store";

export const metadata: Metadata = { title: "Resumen" };

const fmt = new Intl.DateTimeFormat("es-ES", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Madrid" });

export default async function AdminOverview() {
  await connection();
  const leads = await listLeads();
  const s = leadStats(leads);
  const c = contentReview();
  const seo = seoState();
  const checks = configChecks();
  const failing = checks.filter((k) => !k.ok);

  return (
    <AdminShell current="overview">
      <PageHeader title="Resumen" description="Solicitudes, estado del contenido, visibilidad y configuración de un vistazo." />

      <StatGrid columns={6} label="Solicitudes">
        <StatCard label="Solicitudes nuevas" value={s.open} href="/admin/solicitudes/?estado=nuevo" tone={s.open ? "warning" : "neutral"} hint={`${s.urgent} ${s.urgent === 1 ? "urgente" : "urgentes"}`} />
        <StatCard label="Últimos 7 días" value={s.last7} hint={`${s.last30} en 30 días`} />
        <StatCard label="Total recibidas" value={s.total} href="/admin/solicitudes/" />
        <StatCard label="Ganadas" value={s.won} />
        <StatCard label="Correo pendiente" value={s.emailPending} tone={s.emailPending ? "danger" : "neutral"} href="/admin/solicitudes/" hint="aviso al equipo sin enviar" />
        <StatCard label="Páginas indexables" value={seo.catalog.length} href="/admin/seo/" hint={`${seo.hidden} en noindex`} />
      </StatGrid>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <Panel title="Últimas solicitudes" className="xl:col-span-2" actions={<Link href="/admin/solicitudes/" className={buttonSecondary}>Ver todas</Link>} flush>
          {leads.length ? (
            <div className="overflow-x-auto">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Referencia</th>
                    <th scope="col">Cliente</th>
                    <th scope="col">Origen</th>
                    <th scope="col">Recibida</th>
                    <th scope="col">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {leads.slice(0, 8).map((l) => (
                    <tr key={l.reference}>
                      <td>
                        <Link href={`/admin/solicitudes/${l.reference}/`} className={`${tableLink} font-mono`}>{l.reference}</Link>
                      </td>
                      <td>{l.company || l.name}{l.urgent ? <> <Pill tone="danger">urgente</Pill></> : null}</td>
                      <td>{funnelLabel[l.funnel] ?? l.funnel}</td>
                      <td className="tabular-nums">{fmt.format(new Date(l.receivedAt))}</td>
                      <td><Pill tone={l.status === "nuevo" ? "accent" : l.status === "ganado" ? "success" : "neutral"}>{l.status}</Pill></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-ink-500 p-4 text-sm">Todavía no ha llegado ninguna solicitud.</p>
          )}
        </Panel>

        <div className="grid content-start gap-5">
          <Panel title="Configuración" description={failing.length ? `${failing.length} puntos pendientes` : "Todo configurado"} actions={<Link href="/admin/ajustes/" className={buttonSecondary}>Detalle</Link>}>
            <ul className="grid gap-1.5 text-sm">
              {checks.map((k) => (
                <li key={k.id} className="flex items-center justify-between gap-3">
                  <span>{k.label}</span>
                  <Pill tone={k.ok ? "success" : "warning"}>{k.ok ? "OK" : "pendiente"}</Pill>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Revisión jurídica" actions={<Link href="/admin/contenido/" className={buttonSecondary}>Contenido</Link>}>
            <StatGrid columns={3}>
              <StatCard label="Aprobadas" value={c.approved} />
              <StatCard label="Pendientes" value={c.pending} tone={c.pending ? "warning" : "neutral"} />
              <StatCard label="Revisión en 30 días" value={c.dueSoon} />
            </StatGrid>
          </Panel>
          <Panel title="Origen de las solicitudes">
            {s.byFunnel.length ? (
              <ul className="grid gap-1.5 text-sm">
                {s.byFunnel.map(([f, n]) => (
                  <li key={f} className="flex justify-between"><span>{funnelLabel[f] ?? f}</span><span className="font-semibold tabular-nums">{n}</span></li>
                ))}
              </ul>
            ) : (
              <p className="text-ink-500 text-sm">Sin datos todavía.</p>
            )}
          </Panel>
        </div>
      </div>
    </AdminShell>
  );
}
