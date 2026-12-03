import "../globals.css";
import type { Metadata } from "next";
import { notFoundTitle } from "@/components/layout/not-found-content";

/**
 * Raíz propia de la 404 fija de /admin (/nf-404/): sin cabecera, pie, aviso de cookies ni analítica, y fuera de /admin
 * para que el flujo RSC no nombre las carpetas del panel. Mismo aspecto que la 404 global.
 */
export const metadata: Metadata = {
  title: notFoundTitle,
  robots: { index: false, follow: false, nocache: true },
};

export default function NotFoundRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-ES">
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
