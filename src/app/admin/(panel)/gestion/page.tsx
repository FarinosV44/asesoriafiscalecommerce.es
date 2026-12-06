import Link from "next/link";
import { connection } from "next/server";
import { createEngagementAction } from "@/app/admin/(panel)/gestion/actions";
import { AdminShell } from "@/components/admin/shell";
import { FilterField, inputClass, ResultNotice } from "@/components/admin/list";
import { buttonPrimary, buttonSecondary, EmptyState, PageHeader, Panel, Pill, tableLink } from "@/components/admin/ui";
import { servicesCopy } from "@/content/platform/services-copy";
import { logAdmin } from "@/server/admin/audit";
import { listUnmanagedEmpresa } from "@/server/admin/account-managers";
import { getCompany, searchCompanies } from "@/server/admin/companies";
import { listEngagements } from "@/server/admin/engagements";
import { ENGAGEMENT_MODES, ENGAGEMENT_MODE_LABEL, ENGAGEMENT_SCOPES, ENGAGEMENT_STATUSES, ENGAGEMENT_STATUS_LABEL, RESULT_MESSAGES, parseCompanyQuery, parseStatus } from "@/server/admin/engagements-form";
import { adminMetadata, requireAdmin } from "@/server/admin/guard";
import { isUuid } from "@/server/admin/query";

export const generateMetadata = adminMetadata("Encargos de gestión");

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const TONE = { active: "success", suspended: "warning", ended: "neutral", declined: "neutral", cancelled: "neutral", draft: "neutral", sent: "info", accepted: "info" } as const;

export default async function AdminManagement({ searchParams }: Props) {
  await connection();
  const admin = await requireAdmin();
  const sp = await searchParams;
  const status = parseStatus(Array.isArray(sp.estado) ? sp.estado[0] : sp.estado);
  const r = Array.isArray(sp.r) ? sp.r[0] : sp.r;
  await logAdmin(admin, "engagements.list", "/admin/gestion/", { meta: { status } });
  const [rows, unmanaged] = await Promise.all([listEngagements(admin, { status }), listUnmanagedEmpresa(admin)]);
  const scopes = servicesCopy("es").scopes;
  // Empresa preseleccionada (?entity=, desde la ficha del usuario o desde la búsqueda) y búsqueda de empresas (?q=).
  const entityParam = Array.isArray(sp.entity) ? sp.entity[0] : sp.entity;
  const chosen = entityParam && isUuid(entityParam) ? await getCompany(admin, entityParam) : null;
  const q = parseCompanyQuery(sp.q);
  const hits = q ? await searchCompanies(admin, q) : [];
  if (q) await logAdmin(admin, "companies.search", "/admin/gestion/", { meta: { q_len: q.length, hits: hits.length } });

  return (
    <AdminShell current="management">
      <PageHeader
        title="Encargos de gestión"
        description="Encargos firmados con una empresa de la plataforma. Un encargo ACTIVO que incluye la app da el plan Control a toda la cuenta del propietario mientras dure; al terminarlo o suspenderlo, la cuenta vuelve a su propio plan y sus datos se conservan."
      />
      <ResultNotice result={r} messages={RESULT_MESSAGES} />

      <form method="get" action="/admin/gestion/" role="search" aria-label="Filtrar encargos de gestión" className="mb-5 flex flex-wrap items-end gap-2">
        <FilterField label="Estado">
          <select name="estado" defaultValue={status ?? ""} className={inputClass}>
            <option value="">Todos</option>
            {ENGAGEMENT_STATUSES.map((s) => (
              <option key={s} value={s}>{ENGAGEMENT_STATUS_LABEL[s]}</option>
            ))}
          </select>
        </FilterField>
        <button type="submit" className={buttonPrimary}>Filtrar</button>
        {status ? <Link href="/admin/gestion/" className={buttonSecondary}>Limpiar</Link> : null}
      </form>

      <Panel flush title={`${rows.length} encargos`}>
        {rows.length === 0 ? (
          <EmptyState title="Ningún encargo de gestión con este filtro">Crea el primero con el formulario de abajo.</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table>
              <thead>
                <tr>
                  <th scope="col">Referencia</th>
                  <th scope="col">Empresa</th>
                  <th scope="col">Alcance</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Plan Control</th>
                  <th scope="col">Vigencia</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={e.id}>
                    <td><Link href={`/admin/gestion/${e.id}/`} className={`${tableLink} font-mono text-xs`}>{e.reference}</Link></td>
                    <td className="[overflow-wrap:anywhere]">{e.entities?.legal_name ?? "—"}</td>
                    <td className="text-xs [overflow-wrap:anywhere]">{e.scopes.map((s) => scopes[s] ?? s).join(", ")}</td>
                    <td><Pill tone={TONE[e.status]}>{ENGAGEMENT_STATUS_LABEL[e.status]}</Pill></td>
                    <td>{e.includes_app ? <Pill tone="coral">Incluido</Pill> : "—"}</td>
                    <td className="tabular-nums">{e.starts_on ?? "—"} → {e.ends_on ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {unmanaged.length > 0 ? (
        <Panel className="mt-5" id="sin-gestor" title={`${unmanaged.length}${unmanaged.length === 50 ? "+" : ""} empresas del plan Empresa sin gestor de cuenta`} description="Su cliente ve «Te asignaremos tu gestor de cuenta en un día laborable». Asígnalo en la ficha del usuario propietario.">
          <ul className="grid gap-2 text-sm" data-testid="unmanaged">
            {unmanaged.map((c) => (
              <li key={c.entityId} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <span className="min-w-0 [overflow-wrap:anywhere]">{c.legalName}</span>
                <Link href={`/admin/usuarios/${c.ownerId}/`} className={tableLink}>Asignar gestor</Link>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}

      <Panel id="buscar-empresa" className="mt-5" title="Buscar empresa" description="Por nombre legal, o por correo o nombre del propietario de la cuenta (mínimo 3 caracteres, hasta 10 resultados). También puedes llegar desde la ficha de un usuario.">
        <form method="get" action="/admin/gestion/#buscar-empresa" role="search" aria-label="Buscar empresa" className="flex flex-wrap items-end gap-2">
          <FilterField label="Nombre legal, correo o nombre del propietario" className="w-full sm:w-96">
            <input name="q" type="search" defaultValue={q ?? ""} minLength={3} maxLength={100} autoComplete="off" className={inputClass} />
          </FilterField>
          {status ? <input type="hidden" name="estado" value={status} /> : null}
          <button type="submit" className={buttonSecondary}>Buscar</button>
        </form>
        {q ? (
          hits.length === 0 ? (
            <p className="text-ink-500 mt-3 text-sm" role="status">Ninguna empresa coincide.</p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Empresa</th>
                    <th scope="col">País</th>
                    <th scope="col">Cuenta propietaria</th>
                    <th scope="col"><span className="sr-only">Acción</span></th>
                  </tr>
                </thead>
                <tbody>
                  {hits.map((c) => (
                    <tr key={c.id}>
                      <td className="[overflow-wrap:anywhere]">{c.legalName}</td>
                      <td>{c.country}</td>
                      <td className="text-xs [overflow-wrap:anywhere]">{c.ownerEmail ?? "sin correo"}</td>
                      <td><Link href={`/admin/gestion/?entity=${c.id}#nuevo`} className={tableLink}>Usar para un encargo</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : null}
      </Panel>

      <Panel id="nuevo" className="mt-5" title="Nuevo encargo" description="Se crea en borrador. Elige la empresa con la búsqueda de arriba o desde la ficha del usuario.">
        <form action={createEngagementAction} className="grid gap-3 md:grid-cols-2">
          {chosen ? (
            <p className="border-sand-300 border bg-cream-50 p-3 text-sm md:col-span-2" role="status">
              <strong>{chosen.legalName}</strong> ({chosen.country}). Cuenta propietaria: <strong>{chosen.ownerEmail ?? "sin correo"}</strong>. Si marcas «Incluye la app», el plan Control será para toda esa cuenta.
            </p>
          ) : null}
          <FilterField label="Identificador de la empresa (uuid)" className="md:col-span-2">
            <input name="entity_id" required pattern="[0-9a-fA-F-]{36}" maxLength={36} defaultValue={chosen?.id ?? ""} autoComplete="off" className={`${inputClass} font-mono`} />
          </FilterField>
          <fieldset className="md:col-span-2">
            <legend className="text-ink-500 mb-1 text-xs">Alcance (1 a 20)</legend>
            <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
              {ENGAGEMENT_SCOPES.map((s) => (
                <label key={s} className="flex min-h-8 items-center gap-2 text-sm">
                  <input type="checkbox" name="scopes" value={s} className="size-4" />
                  <span>{scopes[s] ?? s}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <FilterField label="Modo">
            <select name="mode" defaultValue="direct" className={inputClass}>
              {ENGAGEMENT_MODES.map((m) => (
                <option key={m} value={m}>{ENGAGEMENT_MODE_LABEL[m]}</option>
              ))}
            </select>
          </FilterField>
          <FilterField label="Países (ISO, separados por comas)">
            <input name="countries" maxLength={120} autoComplete="off" placeholder="DE, FR, IT" className={inputClass} />
          </FilterField>
          <FilterField label="Colaboradores (uno por línea; obligatorio con colaborador o mixto)" className="md:col-span-2">
            <textarea name="collaborator_names" rows={2} maxLength={1700} className="border-sand-500 w-full border bg-white p-2 text-sm" />
          </FilterField>
          <label className="border-sand-300 flex items-start gap-3 border p-3 text-sm md:col-span-2">
            <input type="checkbox" name="includes_app" className="mt-0.5 size-4" />
            <span>
              <strong>Incluye la app (plan Control)</strong>
              <span className="text-ink-500 block text-xs">Marca solo si el encargo cubre el uso de la plataforma. Un encargo puntual (por ejemplo, jurídico) no debe darlo.</span>
            </span>
          </label>
          <div className="md:col-span-2"><button type="submit" className={buttonPrimary}>Crear en borrador</button></div>
        </form>
      </Panel>
    </AdminShell>
  );
}
