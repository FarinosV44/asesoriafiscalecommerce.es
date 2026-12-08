import "server-only";
import { Icon } from "@/components/ui/icon";
import type { PlatformLang } from "@/lib/platform-lang";
import { isAdminViewer } from "@/server/admin/viewer";

/**
 * «Volver al superadmin» del área privada (D-094): la mitad de arriba del conmutador entre la vista de superadmin y la de
 * cliente (la otra mitad es «Vista de cliente» en la barra del panel).
 *
 * Componente de SERVIDOR (`server-only`: un import desde un componente de cliente rompe la compilación). Solo recibe el idioma
 * de la plataforma, que ya conoce el layout. La decisión se toma aquí con `isAdminViewer` (no redirige ni lanza) y a quien no es
 * admin no se le devuelve NADA: ni el enlace, ni la palabra «superadmin», ni «/admin», ni en el HTML ni en el flujo RSC ni en
 * ningún paquete de cliente (D-084: nadie debe poder saber que el panel existe). tests/unit/admin-back-link.test.ts lo vigila.
 */
export async function AdminBackLink({ lang }: { lang: PlatformLang }) {
  if (!(await isAdminViewer())) return null;
  return (
    <a
      href="/admin/"
      className="border-sand-300 text-ink-900 hover:bg-cream-100 bg-cream-50 flex min-h-11 items-center gap-2 rounded-md border px-3 text-sm font-medium"
    >
      <Icon name="arrowLeft" className="size-4 shrink-0" />
      {lang === "en" ? "Back to superadmin" : "Volver al superadmin"}
    </a>
  );
}
