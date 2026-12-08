import { AdminShell } from "@/components/admin/shell";
import { DefinitionList, PageHeader, Panel, Pill, StatCard, StatGrid, tableLink } from "@/components/admin/ui";
import { site } from "@/content/site";
import { seoState } from "@/lib/admin/overview";
import { logAdmin } from "@/server/admin/audit";
import { adminMetadata, requireAdmin } from "@/server/admin/guard";

export const generateMetadata = adminMetadata("SEO e IA");

const ext = "text-coral-700 font-semibold hover:underline";

export default async function SeoPage() {
  const admin = await requireAdmin();
  await logAdmin(admin, "seo.view", "/admin/seo/");
  const s = seoState();
  const gsc = `https://search.google.com/search-console?resource_id=${encodeURIComponent(`${site.url}/`)}`;
  return (
    <AdminShell current="seo">
      <PageHeader
        title="SEO e IA"
        description="Lo que ven Google, Bing y los asistentes de IA. Sitemap, llms.txt, Markdown y MCP salen del mismo catálogo: solo lo indexable."
        badges={<Pill tone={s.isProduction ? "success" : "warning"}>{s.isProduction ? "producción: indexable" : "staging: noindex en todo"}</Pill>}
      />
      <StatGrid columns={4}>
        <StatCard label="URL en el sitemap" value={s.catalog.length} />
        <StatCard label="Páginas en noindex" value={s.hidden} hint="pendientes de revisión" tone={s.hidden ? "warning" : "neutral"} />
        <StatCard label="Herramientas" value={s.tools} hint={s.toolsIndexable ? "indexables" : "en noindex hasta revisión"} />
        <StatCard label="Contenido sin revisar abierto" value={s.indexUnreviewed ? "sí" : "no"} hint="HOLD_UNREVIEWED (D-039)" />
      </StatGrid>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <Panel title="Enlaces" className="xl:col-span-1">
          <DefinitionList
            columns={1}
            items={[
              { label: "Google Search Console", value: <a className={ext} href={gsc} target="_blank" rel="noopener">Abrir la propiedad</a> },
              { label: "Bing Webmaster Tools", value: <a className={ext} href="https://www.bing.com/webmasters/" target="_blank" rel="noopener">Abrir (alimenta a ChatGPT y Copilot)</a> },
              { label: "Sitemap", value: <a className={ext} href="/sitemap.xml" target="_blank" rel="noopener">/sitemap.xml</a> },
              { label: "robots.txt", value: <a className={ext} href="/robots.txt" target="_blank" rel="noopener">/robots.txt</a> },
              { label: "Índice para IA", value: <a className={ext} href="/llms.txt" target="_blank" rel="noopener">/llms.txt</a> },
              { label: "Servidor MCP (solo lectura)", value: <a className={ext} href="/.well-known/mcp/server-card.json" target="_blank" rel="noopener">Ficha del servidor</a> },
            ]}
          />
        </Panel>
        <Panel title="Lo que se ofrece a buscadores e IA" className="xl:col-span-2" flush>
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Lo que se ofrece a buscadores e IA, desplazable">
            <table>
              <thead><tr><th scope="col">Página</th><th scope="col">Tipo</th><th scope="col">Markdown</th></tr></thead>
              <tbody>
                {s.catalog.map((p) => (
                  <tr key={p.path}>
                    <td><a href={p.path} target="_blank" rel="noopener" className={tableLink}>{p.title}</a><div className="text-ink-500 text-xs">{p.path}</div></td>
                    <td>{p.kind}</td>
                    <td><a href={`/api/md${p.path === "/" ? "/index/" : p.path}`} target="_blank" rel="noopener" className={tableLink}>.md</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </AdminShell>
  );
}
