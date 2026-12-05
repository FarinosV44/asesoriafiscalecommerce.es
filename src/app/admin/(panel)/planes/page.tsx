import { connection } from "next/server";
import { AdminShell } from "@/components/admin/shell";
import { EmptyState, PageHeader, Panel } from "@/components/admin/ui";
import { logAdmin } from "@/server/admin/audit";
import { adminMetadata, requireAdmin } from "@/server/admin/guard";

export const generateMetadata = adminMetadata("Planes y cortesías");

/**
 * Marcador de sitio (U8). La edición de los límites por plan, las cortesías por usuario y el interruptor de límites dependen de
 * las tablas y funciones de la unidad de cobro (U7: plan_config, user_plan_overrides, billing_config y sus RPC admin_*), que
 * se integra por separado. Cuando U7 esté integrada, esta sección se construye sobre ellas (AFD: admin/(protected)/planes).
 */
export default async function AdminPlans() {
  await connection();
  const admin = await requireAdmin();
  await logAdmin(admin, "plans.view", "/admin/planes/");
  return (
    <AdminShell current="plans">
      <PageHeader title="Planes y cortesías" description="Límites por plan, cortesías por usuario e interruptor de límites." />
      <Panel>
        <EmptyState icon="sliders" title="Pendiente de la unidad de cobro">
          Esta sección se activa al integrar la unidad de cobro (U7), que crea las tablas de planes, excepciones por usuario y configuración de cobro. Mientras tanto, las suscripciones en curso se consultan en Suscripciones y en la ficha de cada usuario.
        </EmptyState>
      </Panel>
    </AdminShell>
  );
}
