import type { Viewport } from "next";
import { connection } from "next/server";
import { Archivo, IBM_Plex_Mono } from "next/font/google";
import "../globals.css";
import "./admin.css";

const archivo = Archivo({ subsets: ["latin"], variable: "--font-archivo", display: "swap" });
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex-mono", display: "swap", preload: false });

// Sin título ni descripción propios: lo que viaja en los metadatos lo decide el layout (panel) solo para admins, para que la
// 404 de quien no lo es sea idéntica a la de cualquier ruta (ver src/server/admin/guard.ts). Solo el icono es común.
export const metadata = { icons: { icon: "/brand/favicon.svg?v=2" } };

export const viewport: Viewport = { themeColor: "#fbfaf7" };

/**
 * Panel de superadmin (D-028, D-054): layout raíz propio, separado de la web pública y nunca indexado. Estilo de Mobility.
 * La comprobación de acceso NO está aquí sino en (panel)/layout.tsx, en cada página, acción y handler: un notFound() de un
 * layout raíz no lo recoge ningún not-found.tsx de este mismo segmento.
 */
// CSP estricta con nonce en /admin (src/proxy.ts): todo el panel se renderiza por petición para que Next marque sus scripts.
export default async function AdminRootLayout({ children }: { children: React.ReactNode }) {
  await connection();
  return (
    <html lang="es" className={`${archivo.variable} ${plexMono.variable} h-full antialiased`}>
      <body className="adm flex min-h-full flex-col">{children}</body>
    </html>
  );
}
