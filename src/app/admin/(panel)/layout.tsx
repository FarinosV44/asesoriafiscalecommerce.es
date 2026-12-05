import { Archivo, IBM_Plex_Mono } from "next/font/google";
import { connection } from "next/server";
import { adminLayoutMetadata, requireAdmin } from "@/server/admin/guard";
import "../admin.css";

const archivo = Archivo({ subsets: ["latin"], variable: "--font-archivo", display: "swap" });
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex-mono", display: "swap", preload: false });

// Los metadatos se resuelven aunque la guarda acabe en 404: ver adminLayoutMetadata (vacíos para un no-admin).
export const generateMetadata = adminLayoutMetadata;

/**
 * Guarda del panel. `requireAdmin()` responde 404 a quien no sea admin con segundo factor reciente, así que ni el menú ni
 * el layout se pintan para nadie más. La comprobación se repite en cada página, acción de servidor y route handler (layout
 * y página se renderizan en paralelo, y las acciones no pasan por el layout): lo verifica tests/unit/admin-coverage.test.ts.
 *
 * Tipografías, admin.css y la clase del tema `.adm` se cargan aquí, después de la guarda: el layout raíz de /admin es
 * neutro para que la 404 de un no-admin no se distinga de la global (ver admin/layout.tsx). Los menús del panel no usan
 * portales, así que el tema en este contenedor llega a todo.
 */
export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  await connection();
  await requireAdmin();
  return <div className={`adm ${archivo.variable} ${plexMono.variable} flex min-h-dvh flex-col`}>{children}</div>;
}
