import { AdminShell } from "@/components/admin/shell";
import { PageHeader, Panel, Pill, StatCard, StatGrid, tableLink } from "@/components/admin/ui";
import { contentReview } from "@/lib/admin/overview";
import { logAdmin } from "@/server/admin/audit";
import { adminMetadata, requireAdmin } from "@/server/admin/guard";

export const generateMetadata = adminMetadata("Contenido y revisión");

const date = (iso?: string) => (iso ? iso.split("-").reverse().join("/") : "—");

/**
 * Estado de revisión jurídica de cada página. Solo lectura: una página pasa a «approved» en su ficha
 * del código (src/content/pages/*), con el nombre del revisor, nunca desde aquí (docs/LEGAL-REVIEW.md).
 */
export default async function ContentPage() {
  const admin = await requireAdmin();
  await logAdmin(admin, "content.view", "/admin/contenido/");
  const c = contentReview();
  return (
    <AdminShell current="content">
      <PageHeader
        title="Contenido y revisión"
        description="Qué páginas ha aprobado un profesional y cuáles siguen en noindex. Las aprobaciones se registran en el código con el nombre del revisor."
      />
      <StatGrid columns={4}>
        <StatCard label="Páginas aprobadas" value={c.approved} />
        <StatCard label="Pendientes de revisión" value={c.pending} tone={c.pending ? "warning" : "neutral"} />
        <StatCard label="Revisión prevista en 30 días" value={c.dueSoon} />
        <StatCard label="Novedades sin verificar" value={c.unverifiedWatch} tone={c.unverifiedWatch ? "warning" : "neutral"} />
      </StatGrid>

      <Panel className="mt-5" title="Herramientas y datos" flush>
        <div className="overflow-x-auto">
          <table>
            <thead><tr><th scope="col">Elemento</th><th scope="col">Versión</th><th scope="col">Estado</th></tr></thead>
            <tbody>
              {c.extra.map((e) => (
                <tr key={e.label}>
                  <td>{e.label}</td>
                  <td className="font-mono">{e.version}</td>
                  <td><Pill tone={e.status === "approved" ? "success" : "warning"}>{e.status === "approved" ? "aprobado" : "pendiente"}</Pill></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel className="mt-5" title={`${c.rows.length} páginas de contenido`} flush>
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Páginas de contenido, desplazable">
          <table>
            <thead>
              <tr>
                <th scope="col">Página</th>
                <th scope="col">Tipo</th>
                <th scope="col">Revisión</th>
                <th scope="col">Revisor</th>
                <th scope="col">Actualizada</th>
                <th scope="col">Próxima revisión</th>
                <th scope="col">Google</th>
              </tr>
            </thead>
            <tbody>
              {c.rows.map((r) => (
                <tr key={r.path}>
                  <td><a href={r.path} target="_blank" rel="noopener" className={tableLink}>{r.title}</a></td>
                  <td>{r.kind}</td>
                  <td><Pill tone={r.status === "approved" ? "success" : "warning"}>{r.status === "approved" ? "aprobada" : "pendiente"}</Pill></td>
                  <td>{r.reviewer ?? "—"}</td>
                  <td className="tabular-nums">{date(r.updatedAt)}</td>
                  <td className="tabular-nums">{date(r.nextReview)}</td>
                  <td>{r.indexable ? <Pill tone="success">indexable</Pill> : <Pill>noindex</Pill>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </AdminShell>
  );
}
