import { notFound } from "next/navigation";
import { connection } from "next/server";
import { eraseWebLead, setLeadStatus } from "@/app/admin/(panel)/actions";
import { AdminShell } from "@/components/admin/shell";
import { buttonPrimary, DefinitionList, PageHeader, Panel, Pill } from "@/components/admin/ui";
import { PremiumSelect } from "@/components/app/ui";
import { leadRows } from "@/lib/leads/format";
import { getLead, leadStatuses } from "@/lib/leads/store";
import { logAdmin } from "@/server/admin/audit";
import { mailtoHref } from "@/server/admin/format";
import { adminMetadata, requireAdmin } from "@/server/admin/guard";

export const generateMetadata = adminMetadata("Solicitud web");

type Props = { params: Promise<{ ref: string }>; searchParams: Promise<{ guardado?: string; sin_confirmar?: string; no_borrada?: string }> };

export default async function LeadDetail({ params, searchParams }: Props) {
  await connection();
  const admin = await requireAdmin();
  const { ref } = await params;
  const { guardado, sin_confirmar, no_borrada } = await searchParams;
  const l = await getLead(ref);
  if (!l) notFound();
  await logAdmin(admin, "lead.view", `/admin/solicitudes/${l.reference}/`, { targetId: l.reference });

  return (
    <AdminShell current="leads">
      <PageHeader
        back={{ href: "/admin/solicitudes/", label: "Solicitudes" }}
        title={l.company || l.name}
        description={<span className="font-mono">{l.reference}</span>}
        badges={
          <>
            <Pill tone={l.status === "nuevo" ? "coral" : "neutral"}>{l.status}</Pill>
            {l.urgent ? <Pill tone="danger">urgente</Pill> : null}
            <Pill tone={l.notification.team === "enviado" ? "success" : "warning"}>correo equipo: {l.notification.team}</Pill>
          </>
        }
      />
      {guardado ? <p role="status" className="border-sand-300 mb-4 border bg-white p-3 text-sm">Estado guardado.</p> : null}
      {sin_confirmar ? <p role="status" className="border-sand-300 mb-4 border bg-white p-3 text-sm">Marca la casilla para confirmar el borrado.</p> : null}
      {no_borrada ? <p role="alert" className="border-sand-300 mb-4 border bg-white p-3 text-sm">No se ha podido borrar de todos los almacenes. Vuelve a intentarlo.</p> : null}

      <div className="grid gap-5 xl:grid-cols-3">
        <Panel title="Datos de la solicitud" className="xl:col-span-2">
          <DefinitionList items={leadRows(l).map(([label, value]) => ({ label, value: <span className="whitespace-pre-wrap">{value}</span> }))} />
        </Panel>
        <div className="grid content-start gap-5">
          <Panel title="Estado comercial">
            <form action={setLeadStatus} className="grid gap-3">
              <input type="hidden" name="reference" value={l.reference} />
              <PremiumSelect name="status" label="Estado" defaultValue={l.status} options={leadStatuses.map((s) => ({ value: s, label: s }))} />
              <button type="submit" className={buttonPrimary}>Guardar estado</button>
            </form>
          </Panel>
          <Panel title="Contactar">
            <ul className="grid gap-2 text-sm">
              {l.email ? <li><a className="text-coral-700 font-semibold hover:underline" href={mailtoHref(l.email, `Tu solicitud ${l.reference}`)}>{l.email}</a></li> : null}
              {l.phone ? <li><a className="text-coral-700 font-semibold hover:underline" href={`tel:${l.phone.replace(/\s/g, "")}`}>{l.phone}</a></li> : null}
            </ul>
          </Panel>
          <Panel title="Borrar solicitud" description="Elimina la solicitud de la base de datos y de la copia de disco. No se puede deshacer.">
            <form action={eraseWebLead} className="grid gap-3">
              <input type="hidden" name="reference" value={l.reference} />
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="confirm" value="borrar" className="mt-0.5 size-4" />
                <span>Confirmo que quiero borrarla definitivamente</span>
              </label>
              <button type="submit" className="adm-btn adm-btn-danger">Borrar solicitud</button>
            </form>
          </Panel>
          {l.tool ? (
            <Panel title="Diagnóstico de la herramienta" description={`${l.tool.slug} · reglas ${l.tool.rulesVersion}`}>
              <ul className="grid gap-1.5 text-sm">
                {l.tool.findings.map((f) => (
                  <li key={f.title} className="flex gap-2"><Pill>{f.level}</Pill><span>{f.title}</span></li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
      </div>
    </AdminShell>
  );
}
