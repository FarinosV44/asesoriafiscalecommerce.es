import type { Metadata } from "next";
import { connection } from "next/server";
import { leadRows } from "@/lib/leads/format";
import { buttonClasses } from "@/components/ui/button";
import { listLeads } from "@/lib/leads/store";

export const metadata: Metadata = { title: "Solicitudes (interno)", robots: { index: false, follow: false } };

/** Listado privado mínimo (protegido por src/proxy.ts). El CRM completo es Fase 2. */
export default async function Leads() {
  await connection();
  const leads = await listLeads();
  return (
    <section className="container-page py-12">
      <h1 className="text-display-md font-bold">Solicitudes recibidas ({leads.length})</h1>
      <p className="text-ink-500 mt-2 text-sm">Almacenamiento persistente de respaldo. El estado del correo al equipo aparece en cada solicitud.</p>
      {leads.some((l) => l.notification.team !== "enviado") ? (
        <form action="/interno/reenviar" method="post" className="mt-4">
          <button type="submit" className={buttonClasses({ variant: "secondary" })}>Reintentar correos pendientes</button>
        </form>
      ) : null}
      <div className="mt-8 grid gap-4">
        {leads.map((l) => (
          <details key={l.reference} className="border-sand-300 bg-cream-50 rounded-2xl border p-5">
            <summary className="flex cursor-pointer flex-wrap items-center gap-x-4 gap-y-1">
              <span className="font-mono text-sm">{l.reference}</span>
              <span className="font-semibold">{l.company || l.name}</span>
              <span className="text-ink-500 text-sm">{l.funnel}{l.urgent ? " · urgente" : ""}</span>
              <span className="text-ink-500 text-sm">correo equipo: {l.notification.team}</span>
            </summary>
            <dl className="mt-4 grid gap-1 text-sm sm:grid-cols-[12rem_1fr]">
              {leadRows(l).map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-ink-500">{k}</dt>
                  <dd className="whitespace-pre-wrap">{v}</dd>
                </div>
              ))}
            </dl>
            {l.tool ? (
              <ul className="mt-3 list-disc pl-5 text-sm">
                {l.tool.findings.map((f) => <li key={f.title}>[{f.level}] {f.title}</li>)}
              </ul>
            ) : null}
          </details>
        ))}
      </div>
    </section>
  );
}
