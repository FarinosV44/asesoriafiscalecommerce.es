import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { Archivo, IBM_Plex_Mono } from "next/font/google";
import "../globals.css";
import "./admin.css";

const archivo = Archivo({ subsets: ["latin"], variable: "--font-archivo", display: "swap" });
const plexMono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex-mono", display: "swap", preload: false });

/** Panel de superadmin (D-028): layout raíz propio, separado de la web pública y nunca indexado. Estilo de Mobility. */
export const metadata: Metadata = {
  title: { default: "Superadmin", template: "%s · Superadmin ECC" },
  robots: { index: false, follow: false, nocache: true },
  icons: { icon: "/brand/favicon.svg?v=2" },
};

export const viewport: Viewport = { themeColor: "#fbfaf7" };

// CSP estricta con nonce en /admin (src/proxy.ts): todo el panel se renderiza por petición para que Next marque sus scripts.
export default async function AdminRootLayout({ children }: { children: React.ReactNode }) {
  await connection();
  return (
    <html lang="es" className={`${archivo.variable} ${plexMono.variable} h-full antialiased`}>
      <body className="adm flex min-h-full flex-col">{children}</body>
    </html>
  );
}
