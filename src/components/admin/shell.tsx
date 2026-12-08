import type { ReactNode } from "react";
import { signOut } from "@/app/(plataforma)/actions";
import { isProduction } from "@/content/site";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import { mfaRequired } from "@/server/admin/access";
import { requireAdmin } from "@/server/admin/guard";
import { SidebarNav, type NavGroup } from "./sidebar-nav";

/** Secciones del panel, agrupadas como en Mobility (Operación / Plataforma / Web / Gestión). Un icono propio por entrada. */
const nav: NavGroup[] = [
  {
    id: "operacion",
    label: "Operación",
    items: [
      { id: "overview", label: "Resumen", href: "/admin/", icon: "dashboard" },
      { id: "leads", label: "Solicitudes web", href: "/admin/solicitudes/", icon: "inbox" },
      { id: "requests", label: "Encargos", href: "/admin/encargos/", icon: "briefcase" },
      { id: "management", label: "Encargos de gestión", href: "/admin/gestion/", icon: "checklist" },
      { id: "offers", label: "Ofertas", href: "/admin/ofertas/", icon: "tag" },
      { id: "cases", label: "Expedientes", href: "/admin/expedientes/", icon: "folder" },
      { id: "replies", label: "Respuestas tipo", href: "/admin/respuestas/", icon: "chat" },
    ],
  },
  {
    id: "plataforma",
    label: "Plataforma",
    items: [
      { id: "users", label: "Usuarios", href: "/admin/usuarios/", icon: "users" },
      { id: "subscriptions", label: "Suscripciones", href: "/admin/suscripciones/", icon: "card" },
      { id: "plans", label: "Planes y cortesías", href: "/admin/planes/", icon: "euro" },
    ],
  },
  {
    id: "web",
    label: "Web",
    items: [
      { id: "content", label: "Contenido y revisión", href: "/admin/contenido/", icon: "document" },
      { id: "seo", label: "SEO e IA", href: "/admin/seo/", icon: "chart" },
    ],
  },
  {
    id: "gestion",
    label: "Gestión",
    items: [
      { id: "audit", label: "Auditoría", href: "/admin/auditoria/", icon: "shield" },
      { id: "system", label: "Sistema", href: "/admin/sistema/", icon: "wrench" },
      { id: "settings", label: "Ajustes", href: "/admin/ajustes/", icon: "sliders" },
    ],
  },
];

export type Section = "overview" | "leads" | "requests" | "management" | "offers" | "cases" | "replies" | "users" | "subscriptions" | "plans" | "content" | "seo" | "audit" | "system" | "settings";

/** Entorno en el que corre el panel (misma regla que el indexado: SITE_ENV, D-027). Solo lo pinta el panel, tras la guarda. */
function EnvBadge() {
  return (
    <span className={cn("adm-env", isProduction ? "adm-env-live" : "adm-env-test")}>
      {isProduction ? "Producción" : "Pruebas"}
    </span>
  );
}

export async function AdminShell({ current, children }: { current: Section; children: ReactNode }) {
  // Una capa más de guarda (la memoriza React dentro del render): sin admin verificado no se pinta ni el menú.
  const admin = await requireAdmin();
  const currentLabel = nav.flatMap((g) => g.items).find((i) => i.id === current)?.label ?? "Panel";
  const email = admin.user.email ?? "sin correo";
  const initial = (admin.user.email ?? "?").trim().charAt(0).toUpperCase() || "?";

  // Las tres acciones de la sesión: arriba en escritorio, al pie del menú en el móvil. «Vista de cliente» sale del panel
  // hacia el área privada de la propia cuenta (/app/): enlace normal, otra raíz de la plataforma. La vuelta es AdminBackLink.
  const actions = (cls: string, compact: boolean) => (
    <>
      <a href="/app/" className={cn("adm-btn adm-btn-outline", cls)}>
        <Icon name="user" className="size-4 shrink-0" />
        Vista de cliente
      </a>
      <a href="/" className={cn("adm-btn", cls)}>
        <Icon name="external" className="size-4 shrink-0" />
        <span className={compact ? "max-xl:sr-only" : undefined}>Ver la web pública</span>
      </a>
      <form action={signOut} className="contents">
        <button type="submit" className={cn("adm-btn", cls)}>
          <Icon name="logout" className="size-4 shrink-0" />
          <span className={compact ? "max-lg:sr-only" : undefined}>Cerrar sesión</span>
        </button>
      </form>
    </>
  );

  const footer = (
    <div className="flex items-center gap-3">
      <span aria-hidden="true" className="adm-avatar">{initial}</span>
      <div className="min-w-0">
        <p className="text-ink-900 text-sm leading-tight font-semibold">Superadministrador</p>
        <p className="text-ink-500 mt-0.5 text-xs [overflow-wrap:anywhere]">{email.replace("@", "@\u200b")}{mfaRequired(process.env) ? " · segundo factor activo" : ""}</p>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-dvh flex-1 flex-col md:flex-row">
      <a href="#contenido" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 focus:rounded-md focus:bg-white focus:p-2">
        Saltar al contenido
      </a>
      <SidebarNav
        groups={nav}
        current={current}
        sectionLabel={currentLabel}
        footer={footer}
        drawerFooter={
          <div className="grid gap-2">
            <EnvBadge />
            {actions("w-full justify-start", false)}
          </div>
        }
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="adm-header hidden h-14 shrink-0 items-center justify-between gap-4 px-6 md:flex">
          <p className="text-ink-500 min-w-0 truncate text-sm">
            <span>Superadmin</span>
            <span aria-hidden="true" className="mx-2">/</span>
            <span className="text-ink-900 font-semibold">{currentLabel}</span>
          </p>
          <div className="flex items-center gap-2">
            <EnvBadge />
            {actions("adm-btn-sm", true)}
            <span className="border-sand-300 ml-1 hidden items-center gap-2 border-l pl-3 2xl:flex" title={email}>
              <span aria-hidden="true" className="adm-avatar">{initial}</span>
              <span className="text-ink-700 max-w-48 truncate text-xs">{email}</span>
            </span>
          </div>
        </header>
        <main id="contenido" tabIndex={-1} className="adm-main min-w-0 flex-1 p-4 focus:outline-none md:p-6 lg:p-8">
          <div className="mx-auto w-full max-w-[96rem]">{children}</div>
        </main>
      </div>
    </div>
  );
}
