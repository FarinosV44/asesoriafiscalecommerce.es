import { connection } from "next/server";
import { adminLayoutMetadata, requireAdmin } from "@/server/admin/guard";

// Los metadatos se resuelven aunque la guarda acabe en 404: ver adminLayoutMetadata (vacíos para un no-admin).
export const generateMetadata = adminLayoutMetadata;

/**
 * Guarda del panel. `requireAdmin()` responde 404 a quien no sea admin con segundo factor reciente, así que ni el menú ni
 * el layout se pintan para nadie más. La comprobación se repite en cada página, acción de servidor y route handler (layout
 * y página se renderizan en paralelo, y las acciones no pasan por el layout): lo verifica tests/unit/admin-coverage.test.ts.
 */
export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  await connection();
  await requireAdmin();
  return children;
}
