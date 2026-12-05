import type { Metadata } from "next";
import { NotFoundContent, notFoundTitle } from "@/components/layout/not-found-content";

// La 404 de /admin para quien no es admin (requireAdmin) o pide una ruta que no existe: la misma que la del resto del sitio,
// con su título, sin «Superadmin» ni nada propio del panel.
export const metadata: Metadata = {
  title: notFoundTitle,
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminNotFound() {
  return <NotFoundContent />;
}
