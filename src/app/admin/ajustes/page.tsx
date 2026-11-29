import type { Metadata } from "next";
import { connection } from "next/server";
import { AdminShell } from "@/components/admin/shell";
import { PageHeader, Panel, Pill } from "@/components/admin/ui";
import { configChecks } from "@/lib/admin/overview";

export const metadata: Metadata = { title: "Ajustes" };

/** Estado de la configuración del servidor. Nunca muestra valores de claves: solo si están puestas. */
export default async function SettingsPage() {
  await connection();
  const checks = configChecks();
  return (
    <AdminShell current="settings">
      <PageHeader
        title="Ajustes"
        description="Variables de entorno de la app en Hostinger (hPanel → la app Node.js → Variables de entorno). Tras cambiarlas, vuelve a desplegar."
      />
      <Panel flush title="Configuración del servidor">
        <div className="overflow-x-auto">
          <table>
            <thead><tr><th scope="col">Pieza</th><th scope="col">Estado</th><th scope="col">Valor</th><th scope="col">Cómo se arregla</th></tr></thead>
            <tbody>
              {checks.map((k) => (
                <tr key={k.id}>
                  <td className="font-semibold">{k.label}</td>
                  <td><Pill tone={k.ok ? "success" : "warning"}>{k.ok ? "OK" : "pendiente"}</Pill></td>
                  <td>{k.value}</td>
                  <td className="font-mono text-xs">{k.ok ? "—" : k.fix}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <p className="text-ink-500 mt-4 max-w-3xl text-sm">
        La guía completa está en docs/DEPLOY-HOSTINGER.md. La comprobación pública equivalente, sin datos, es /api/health/.
      </p>
    </AdminShell>
  );
}
