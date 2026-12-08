import Link from "next/link";
import { connection } from "next/server";
import { AdminShell } from "@/components/admin/shell";
import { buttonSecondary, Notice, PageHeader, Panel, Pill, Section, StatCard, StatGrid, tableLink } from "@/components/admin/ui";
import { configChecks, contentReview, funnelLabel, leadStats, seoState } from "@/lib/admin/overview";
import { probeLeadsDb } from "@/lib/leads/db-probe";
import { listLeads } from "@/lib/leads/store";
import { logAdmin } from "@/server/admin/audit";
import { getOverview, type Overview } from "@/server/admin/data";
import { adminMetadata, requireAdmin } from "@/server/admin/guard";

export const generateMetadata = adminMetadata("Resumen");

const fmt = new Intl.DateTimeFormat("es-ES", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Madrid" });

export default async function AdminOverview() {
  await connection();
  const admin = await requireAdmin();
  await logAdmin(admin, "overview.view", "/admin/");
  // Las cifras de la plataforma salen de la base: si la migración aún no está aplicada, el resto del resumen sigue.
  const platform: Overview | null = await getOverview(admin).catch(() => null);
  const leads = await listLeads();
  const s = leadStats(leads);
  const c = contentReview();
  const seo = seoState();
  const checks = configChecks(await probeLeadsDb({ fresh: true }));
  const failing = checks.filter((k) => !k.ok);

  return (
    <AdminShell current="overview">
      <PageHeader title="Resumen" description="Solicitudes, estado del contenido, visibilidad y configuración de un vistazo." />

      <section className="grid gap-3" aria-label="Qué requiere atención">
        {s.emailPending ? (
          <Notice
            tone="danger"
            title={`${s.emailPending} ${s.emailPending === 1 ? "aviso al equipo sin enviar" : "avisos al equipo sin enviar"}`}
            actions={<Link href="/admin/solicitudes/" className={buttonSecondary}>Ir a Solicitudes</Link>}
          >
            La solicitud está guardada, pero el correo de aviso no ha salido. Reenvíalo desde Solicitudes, con el botón «Reintentar … correos pendientes».
          </Notice>
        ) : null}
        {s.open ? (
          <Notice
            tone="warning"
            title={`${s.open} ${s.open === 1 ? "solicitud nueva por atender" : "solicitudes nuevas por atender"}`}
            actions={<Link href="/admin/solicitudes/?estado=nuevo" className={buttonSecondary}>Ver solicitudes</Link>}
          >
            {s.urgent ? `${s.urgent} ${s.urgent === 1 ? "marcada como urgente" : "marcadas como urgentes"}.` : "Ninguna está marcada como urgente."}
          </Notice>
        ) : null}
        {failing.length ? (
          <Notice tone="warning" title={`Configuración incompleta: ${failing.length} ${failing.length === 1 ? "punto pendiente" : "puntos pendientes"}`} actions={<Link href="/admin/ajustes/" className={buttonSecondary}>Revisar ajustes</Link>}>
            {failing.map((k) => k.label).join(", ")}.
          </Notice>
        ) : null}
        {platform && !s.emailPending && !s.open && !failing.length ? <Notice tone="success" title="Todo al día">No hay solicitudes por atender, avisos sin enviar ni ajustes pendientes.</Notice> : null}
      </section>

      <Section title="Solicitudes" description="Lo que entra por la web." className="mt-8">
        <StatGrid columns={6} label="Solicitudes">
          <StatCard label="Solicitudes nuevas" value={s.open} href="/admin/solicitudes/?estado=nuevo" tone={s.open ? "warning" : "neutral"} hint={`${s.urgent} ${s.urgent === 1 ? "urgente" : "urgentes"}`} />
          <StatCard label="Últimos 7 días" value={s.last7} hint={`${s.last30} en 30 días`} />
          <StatCard label="Total recibidas" value={s.total} href="/admin/solicitudes/" />
          <StatCard label="Ganadas" value={s.won} />
          <StatCard label="Correo pendiente" value={s.emailPending} tone={s.emailPending ? "danger" : "neutral"} href="/admin/solicitudes/" hint="aviso al equipo sin enviar" />
          <StatCard label="Páginas indexables" value={seo.catalog.length} href="/admin/seo/" hint={`${seo.hidden} en noindex`} />
        </StatGrid>
      </Section>

      <Section title="Plataforma" description="Cuentas, planes y trabajo abierto en el área privada." className="mt-8">
        {platform ? (
          <StatGrid columns={6} label="Plataforma">
            <StatCard label="Cuentas" value={platform.users_total} href="/admin/usuarios/" hint={`${platform.signups_7d} en 7 días · ${platform.signups_30d} en 30`} />
            <StatCard label="Expedientes abiertos" value={platform.cases_open} href="/admin/expedientes/" tone={platform.cases_open ? "warning" : "neutral"} />
            <StatCard label="Encargos por atender" value={platform.advisory_requests_open} href="/admin/encargos/" tone={platform.advisory_requests_open ? "warning" : "neutral"} />
            <StatCard label="Plan Control" value={platform.users_by_plan.control ?? 0} href="/admin/suscripciones/" hint="al corriente de pago" />
            <StatCard label="Plan Empresa" value={platform.users_by_plan.empresa ?? 0} href="/admin/suscripciones/" hint="al corriente de pago" />
            <StatCard label="Plan Gratis" value={platform.users_by_plan.free ?? 0} />
          </StatGrid>
        ) : (
          <Notice tone="warning" title="Las cifras de la plataforma no están disponibles" actions={<Link href="/admin/sistema/" className={buttonSecondary}>Abrir Sistema</Link>}>
            Revisa Supabase, la clave de servicio y las migraciones.
          </Notice>
        )}
      </Section>

      <div className="mt-8 grid gap-5 xl:grid-cols-3">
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
                      <td><Pill tone={l.status === "nuevo" ? "coral" : l.status === "ganado" ? "success" : "neutral"}>{l.status}</Pill></td>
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
            <ul className="grid gap-1.5 text-sm">
              <li className="flex items-center justify-between gap-3"><span>Aprobadas</span><span className="font-semibold tabular-nums">{c.approved}</span></li>
              <li className="flex items-center justify-between gap-3"><span>Pendientes</span><span className={`font-semibold tabular-nums ${c.pending ? "text-warning-700" : ""}`}>{c.pending}</span></li>
              <li className="flex items-center justify-between gap-3"><span>Revisión en 30 días</span><span className="font-semibold tabular-nums">{c.dueSoon}</span></li>
            </ul>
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
