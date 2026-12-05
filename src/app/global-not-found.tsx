import "@fontsource-variable/outfit";
import "@fontsource-variable/inter";
import "./globals.css";
import type { Metadata } from "next";
import { NotFoundContent, notFoundTitle } from "@/components/layout/not-found-content";

export const metadata: Metadata = {
  title: notFoundTitle,
  robots: { index: false, follow: false },
};

/** 404 para rutas sin coincidencia: el sitio tiene varias raíces (español e internacional), ver experimental.globalNotFound. */
export default function GlobalNotFound() {
  return (
    <html lang="es-ES">
      <body className="min-h-dvh antialiased">
        <NotFoundContent />
      </body>
    </html>
  );
}
