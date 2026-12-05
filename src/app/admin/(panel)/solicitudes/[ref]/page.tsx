import { notFound } from "next/navigation";
import { connection } from "next/server";
import { setLeadStatus } from "@/app/admin/(panel)/actions";
import { AdminShell } from "@/components/admin/shell";
import { buttonPrimary, DefinitionList, PageHeader, Panel, Pill } from "@/components/admin/ui";
import { leadRows } from "@/lib/leads/format";
import { getLead, leadStatuses } from "@/lib/leads/store";
import { logAdmin } from "@/server/admin/audit";
import { mailtoHref } from "@/server/admin/format";
import { adminMetadata, requireAdmin } from "@/server/admin/guard";

export const generateMetadata = adminMetadata("Solicitud web");

type Props = { params: Promise<{ ref: string }>; searchParams: Promise<{ guardado?: string }> };

export default async function LeadDetail({ params, searchParams }: Props) {
  await connection();
  const admin = await requireAdmin();
  const { ref } = await params;
  const { guardado } = await searchParams;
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

      <div className="grid gap-5 xl:grid-cols-3">
        <Panel title="Datos de la solicitud" className="xl:col-span-2">
          <DefinitionList items={leadRows(l).map(([label, value]) => ({ label, value: <span className="whitespace-pre-wrap">{value}</span> }))} />
        </Panel>
        <div className="grid content-start gap-5">
          <Panel title="Estado comercial">
            <form action={setLeadStatus} className="grid gap-3">
              <input type="hidden" name="reference" value={l.reference} />
              <label className="grid gap-1 text-xs">
                <span className="text-ink-500">Estado</span>
                <select name="status" defaultValue={l.status} className="border-sand-500 min-h-9 border bg-white px-2 text-sm">
                  {leadStatuses.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <button type="submit" className={buttonPrimary}>Guardar estado</button>
            </form>
          </Panel>
          <Panel title="Contactar">
            <ul className="grid gap-2 text-sm">
              {l.email ? <li><a className="text-coral-700 font-semibold hover:underline" href={mailtoHref(l.email, `Tu solicitud ${l.reference}`)}>{l.email}</a></li> : null}
              {l.phone ? <li><a className="text-coral-700 font-semibold hover:underline" href={`tel:${l.phone.replace(/\s/g, "")}`}>{l.phone}</a></li> : null}
            </ul>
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
