import type { ReactNode } from "react";
import { signOut } from "@/app/(plataforma)/actions";
import { Icon } from "@/components/ui/icon";
import { mfaRequired } from "@/server/admin/access";
import { requireAdmin } from "@/server/admin/guard";
import { SidebarNav, type NavGroup } from "./sidebar-nav";

/** Secciones del panel, agrupadas como en Mobility (Operación / Plataforma / Web / Gestión). */
const nav: NavGroup[] = [
  {
    id: "operacion",
    label: "Operación",
    items: [
      { id: "overview", label: "Resumen", href: "/admin/", icon: "dashboard" },
      { id: "leads", label: "Solicitudes web", href: "/admin/solicitudes/", icon: "inbox" },
      { id: "requests", label: "Encargos", href: "/admin/encargos/", icon: "inbox" },
      { id: "management", label: "Encargos de gestión", href: "/admin/gestion/", icon: "inbox" },
      { id: "offers", label: "Ofertas", href: "/admin/ofertas/", icon: "tag" },
      { id: "cases", label: "Expedientes", href: "/admin/expedientes/", icon: "inbox" },
      { id: "replies", label: "Respuestas tipo", href: "/admin/respuestas/", icon: "pen" },
    ],
  },
  {
    id: "plataforma",
    label: "Plataforma",
    items: [
      { id: "users", label: "Usuarios", href: "/admin/usuarios/", icon: "dashboard" },
      { id: "subscriptions", label: "Suscripciones", href: "/admin/suscripciones/", icon: "chart" },
      { id: "plans", label: "Planes y cortesías", href: "/admin/planes/", icon: "sliders" },
    ],
  },
  {
    id: "web",
    label: "Web",
    items: [
      { id: "content", label: "Contenido y revisión", href: "/admin/contenido/", icon: "pen" },
      { id: "seo", label: "SEO e IA", href: "/admin/seo/", icon: "chart" },
    ],
  },
  {
    id: "gestion",
    label: "Gestión",
    items: [
      { id: "audit", label: "Auditoría", href: "/admin/auditoria/", icon: "pen" },
      { id: "system", label: "Sistema", href: "/admin/sistema/", icon: "sliders" },
      { id: "settings", label: "Ajustes", href: "/admin/ajustes/", icon: "sliders" },
    ],
  },
];

export type Section = "overview" | "leads" | "requests" | "management" | "offers" | "cases" | "replies" | "users" | "subscriptions" | "plans" | "content" | "seo" | "audit" | "system" | "settings";

export async function AdminShell({ current, children }: { current: Section; children: ReactNode }) {
  // Una capa más de guarda (la memoriza React dentro del render): sin admin verificado no se pinta ni el menú.
  const admin = await requireAdmin();
  const currentLabel = nav.flatMap((g) => g.items).find((i) => i.id === current)?.label ?? "Panel";
  const footer = (
    <div className="border-sand-300 border-t px-3 pt-3">
      <p className="text-ink-900 text-xs font-medium">Superadministrador</p>
      <p className="text-ink-500 text-xs [overflow-wrap:anywhere]">{admin.user.email ?? "sin correo"}{mfaRequired(process.env) ? " · segundo factor activo" : ""}</p>
      <a href="/" className="text-ink-700 hover:bg-cream-100 -mx-1 mt-2 flex min-h-8 items-center gap-2 rounded-sm px-1 text-xs">
        <Icon name="external" className="size-3.5" />
        Ver la web pública
      </a>
      <form action={signOut}>
        <button type="submit" className="text-ink-700 hover:bg-cream-100 -mx-1 mt-1 flex min-h-8 w-full items-center gap-2 rounded-sm px-1 text-left text-xs">
          Cerrar sesión
        </button>
      </form>
    </div>
  );
  return (
    <div className="flex min-h-dvh flex-1 flex-col md:flex-row">
      <a href="#contenido" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 focus:rounded-sm focus:bg-white focus:p-2">
        Saltar al contenido
      </a>
      <SidebarNav groups={nav} current={current} sectionLabel={currentLabel} footer={footer} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="adm-header hidden min-h-12 items-center gap-4 px-6 py-2 md:flex">
          <span className="text-ink-500 text-xs">European Commerce Compliance · {currentLabel}</span>
        </header>
        <main id="contenido" tabIndex={-1} className="adm-main min-w-0 flex-1 p-4 focus:outline-none md:p-6">
          <div className="mx-auto w-full max-w-[100rem]">{children}</div>
        </main>
      </div>
    </div>
  );
}
