import { connection } from "next/server";
import { AdminShell } from "@/components/admin/shell";
import { DefinitionList, PageHeader, Panel, Pill } from "@/components/admin/ui";
import { logAdmin } from "@/server/admin/audit";
import { fmtDateTime } from "@/server/admin/format";
import { adminMetadata, requireAdmin } from "@/server/admin/guard";
import { systemInfo } from "@/server/admin/system";

export const generateMetadata = adminMetadata("Sistema");

export default async function AdminSystem() {
  await connection();
  const admin = await requireAdmin();
  await logAdmin(admin, "system.view", "/admin/sistema/");
  const s = systemInfo();

  return (
    <AdminShell current="system">
      <PageHeader title="Sistema" description="Versiones, entorno y configuración. De las variables solo se indica si están definidas, nunca su valor." />

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="Servicios">
          <DefinitionList
            columns={1}
            items={[
              { label: "Supabase (URL y clave pública)", value: <Pill tone={s.supabaseConfigured ? "success" : "danger"}>{s.supabaseConfigured ? "configurado" : "sin configurar"}</Pill> },
              { label: "Clave de servicio (necesaria para este panel)", value: <Pill tone={s.serviceRoleConfigured ? "success" : "danger"}>{s.serviceRoleConfigured ? "definida" : "falta"}</Pill> },
              { label: "Cobro con Stripe", value: <Pill tone={s.billingEnabled ? "success" : "warning"}>{s.billingEnabled ? "activado" : "desactivado"}</Pill> },
              { label: "Segundo factor exigido en /admin", value: <Pill tone={s.mfaRequired ? "success" : "warning"}>{s.mfaRequired ? "sí" : "no (solo desarrollo local)"}</Pill> },
              { label: "Lista adicional de correos de /admin", value: s.adminAllowlist === null ? "sin restricción adicional" : `${s.adminAllowlist} ${s.adminAllowlist === 1 ? "correo" : "correos"}` },
            ]}
          />
        </Panel>
        <Panel title="Aplicación">
          <DefinitionList
            columns={1}
            items={[
              { label: "Paquete", value: `${s.app.name} ${s.app.version}` },
              { label: "Next.js (versión declarada)", value: s.app.next },
              { label: "Node", value: s.app.node },
              { label: "NODE_ENV", value: s.app.nodeEnv },
              { label: "Entorno (SITE_ENV)", value: s.app.siteEnv },
              { label: "Entorno indexable (producción)", value: <Pill tone={s.app.production ? "success" : "warning"}>{s.app.production ? "sí" : "no"}</Pill> },
              { label: "Contenido sin revisar abierto al índice", value: s.app.indexUnreviewed ? "sí" : "no" },
              { label: "Proceso iniciado", value: fmtDateTime(s.app.startedAt) },
            ]}
          />
        </Panel>
      </div>

      <Panel className="mt-5" title="Reglas de las herramientas" description="Cualquier cambio de criterio sube RULES_VERSION.">
        <DefinitionList
          items={[
            { label: "RULES_VERSION", value: <span className="font-mono">{s.versions.rules}</span> },
            { label: "Estado de revisión de las reglas", value: s.versions.rulesReview },
            { label: "CALENDAR_VERSION", value: <span className="font-mono">{s.versions.calendar}</span> },
          ]}
        />
      </Panel>

      <Panel className="mt-5" flush title="Variables de entorno" description="Solo si están definidas. Nunca se muestra el valor.">
        <div className="overflow-x-auto">
          <table>
            <thead>
              <tr>
                <th scope="col">Variable</th>
                <th scope="col">Para qué sirve</th>
                <th scope="col">Estado</th>
              </tr>
            </thead>
            <tbody>
              {s.flags.map((f) => (
                <tr key={f.name}>
                  <td className="font-mono text-xs">{f.name}{f.secret ? <> <Pill>secreto</Pill></> : null}</td>
                  <td>{f.meaning}</td>
                  <td><Pill tone={f.set ? "success" : "neutral"}>{f.set ? "definida" : "no definida"}</Pill></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </AdminShell>
  );
}
