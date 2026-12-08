import type { PlatformLang } from "@/lib/platform-lang";
import type { AppIconName } from "./ui/icons";

/** Texto en los dos idiomas de la plataforma (D-066). */
export type Localized = Record<PlatformLang, string>;

/** Grupos del menú (docs/APP-DESIGN.md §1.1). El orden de este array es el orden en pantalla; un grupo sin entradas no se pinta. */
export type AppNavGroup = "resumen" | "cumplimiento" | "gestion" | "cuenta";

export const APP_NAV_GROUPS: readonly { id: AppNavGroup; label: Localized | null }[] = [
  { id: "resumen", label: null },
  { id: "cumplimiento", label: { en: "Compliance", es: "Cumplimiento" } },
  { id: "gestion", label: { en: "With ECC", es: "Con ECC" } },
  { id: "cuenta", label: { en: "Account", es: "Cuenta" } },
];

/**
 * Alcance de un encargo con ECC (docs/APP-DESIGN.md §1.1). La Fase 1 no tiene encargos ni alcances: es una cadena abierta hasta que D8
 * los defina y la estreche. Ninguna entrada de la Fase 1 usa `requiresScope`.
 */
export type EngagementScope = string;

/** Contexto de la persona para decidir qué entradas ve. En la Fase 1 siempre `{ scopes: [] }`. */
export interface NavContext {
  scopes: readonly EngagementScope[];
  /** La persona es propietaria de al menos dos empresas o tiene el plan Empresa: ve la vista de grupo (/app/grupo/). */
  hasGroup?: boolean;
}

export const NO_NAV_CONTEXT: NavContext = { scopes: [] };

export interface AppNavItem {
  /** Identificador estable de la pestaña (pruebas, analítica futura). */
  id: string;
  href: string;
  label: Localized;
  icon: AppIconName;
  /** Otras rutas que mantienen esta entrada marcada como activa (pestañas y subpáginas). */
  also?: readonly string[];
  group: AppNavGroup;
  /** `false` oculta la entrada del menú aunque la ruta exista (pestaña aún no lista). Por defecto, visible. */
  enabled?: boolean;
  /** Solo visible si la entidad activa tiene un encargo activo con alguno de estos alcances (`"any"`: con cualquiera). Sin campo, siempre visible. */
  requiresScope?: readonly EngagementScope[] | "any";
  /** Solo visible con `NavContext.hasGroup` (vista de grupo: dos o más empresas propias o plan Empresa). */
  requiresGroup?: true;
}

/**
 * La pestaña «Plan y facturas» (unidad PLANUI: /app/plan/, /app/plan/cambiar/ y /app/suscripcion/) existe y está habilitada. La constante
 * se conserva como interruptor: una prueba exige que toda entrada habilitada tenga su `page.tsx`.
 */
export const PLAN_TAB_ENABLED = true;

/**
 * ÚNICA fuente del menú del área privada (barra lateral y menú móvil). Cada unidad posterior añade UNA línea:
 *   { id: "paises", href: "/app/paises/", label: { en: "Countries", es: "Países" }, icon: "globe", group: "cumplimiento" },
 * El orden del array es el orden en pantalla dentro de cada grupo. Una ruta que no aparece aquí sigue existiendo; solo queda
 * fuera del menú. En el menú solo entra una ruta que ya existe (prueba: cada `href` habilitado tiene `page.tsx`).
 */
export const APP_NAV: readonly AppNavItem[] = [
  { id: "inicio", href: "/app/", label: { en: "Home", es: "Inicio" }, icon: "dashboard", group: "resumen" },
  { id: "grupo", href: "/app/grupo/", label: { en: "Group overview", es: "Vista de grupo" }, icon: "building", group: "resumen", requiresGroup: true },
  { id: "paises", href: "/app/paises/", label: { en: "Countries", es: "Países y registros" }, icon: "globe", group: "cumplimiento" },
  { id: "iva", href: "/app/iva/", label: { en: "VAT by country", es: "IVA por país" }, icon: "euro", group: "cumplimiento" },
  { id: "epr", href: "/app/epr/", label: { en: "EPR", es: "EPR" }, icon: "box", group: "cumplimiento" },
  { id: "productos", href: "/app/productos/", label: { en: "Products (GPSR)", es: "Productos (GPSR)" }, icon: "tag", group: "cumplimiento" },
  { id: "vies", href: "/app/vies/", label: { en: "VIES monitoring", es: "Vigilancia VIES" }, icon: "eye", group: "cumplimiento" },
  { id: "calendario", href: "/app/calendario/", label: { en: "Calendar", es: "Calendario" }, icon: "calendar", group: "cumplimiento" },
  { id: "ventas", href: "/app/ventas/", label: { en: "Sales", es: "Ventas" }, icon: "chart", group: "cumplimiento" },
  { id: "informes", href: "/app/informes/", label: { en: "Reports", es: "Informes" }, icon: "document", group: "cumplimiento" },
  { id: "documentos", href: "/app/documentos/", label: { en: "Documents", es: "Documentos" }, icon: "folder", group: "cumplimiento" },
  { id: "servicios", href: "/app/servicios/", label: { en: "Services", es: "Servicios" }, icon: "briefcase", group: "gestion" },
  { id: "plan", href: "/app/plan/", label: { en: "Plan and invoices", es: "Plan y facturas" }, icon: "card", also: ["/app/suscripcion/"], group: "cuenta", enabled: PLAN_TAB_ENABLED },
  { id: "equipo", href: "/app/equipo/", label: { en: "Companies", es: "Empresas" }, icon: "building", group: "cuenta" },
  { id: "usuarios", href: "/app/ajustes/usuarios/", label: { en: "Users", es: "Usuarios" }, icon: "users", group: "cuenta" },
  { id: "ajustes", href: "/app/ajustes/", label: { en: "Settings", es: "Ajustes" }, icon: "sliders", group: "cuenta" },
  { id: "seguridad", href: "/app/seguridad/", label: { en: "Security", es: "Seguridad" }, icon: "shield", group: "cuenta" },
];

/** ¿Cumple la entrada su `requiresScope` (y `requiresGroup`) con el contexto dado? */
function scopeAllows(item: AppNavItem, ctx: NavContext): boolean {
  if (item.requiresGroup && !ctx.hasGroup) return false;
  const need = item.requiresScope;
  if (need === undefined) return true;
  if (need === "any") return ctx.scopes.length > 0;
  return need.some((scope) => ctx.scopes.includes(scope));
}

/** Entradas que se muestran: las habilitadas y cuyo alcance requerido tiene la persona, en el orden del array. */
export function visibleNav(nav: readonly AppNavItem[] = APP_NAV, ctx: NavContext = NO_NAV_CONTEXT): AppNavItem[] {
  return nav.filter((n) => n.enabled !== false && scopeAllows(n, ctx));
}

/** Entradas visibles por grupo, en el orden de `APP_NAV_GROUPS`, sin los grupos vacíos. */
export function navByGroup(nav: readonly AppNavItem[] = APP_NAV, ctx: NavContext = NO_NAV_CONTEXT): Array<{ group: (typeof APP_NAV_GROUPS)[number]; items: AppNavItem[] }> {
  const items = visibleNav(nav, ctx);
  return APP_NAV_GROUPS.map((group) => ({ group, items: items.filter((n) => n.group === group.id) })).filter((g) => g.items.length > 0);
}

const norm = (p: string) => (p.endsWith("/") ? p : `${p}/`);

/** Longitud del prefijo más largo de la entrada que coincide con la ruta (0 si ninguno). */
function matchLength(item: AppNavItem, here: string): number {
  if (item.href === "/app/") return here === "/app/" ? 1 : 0;
  return Math.max(0, ...[item.href, ...(item.also ?? [])].map(norm).filter((h) => here.startsWith(h)).map((h) => h.length));
}

/**
 * ¿Está esta entrada activa en la ruta actual? Inicio solo en /app/ exacto; el resto, por prefijo de segmento. Si dos entradas
 * coinciden, gana la más concreta: una sola entrada activa por ruta. La ruta se normaliza (sin consulta ni ancla, con barra final).
 */
export function isNavActive(item: AppNavItem, pathname: string, nav: readonly AppNavItem[] = visibleNav()): boolean {
  const here = norm(pathname.split(/[?#]/)[0] ?? "");
  const mine = matchLength(item, here);
  if (mine === 0) return false;
  return !nav.some((other) => other !== item && matchLength(other, here) > mine);
}

/** Etiqueta de la sección actual (botón del menú móvil). */
export function currentNavLabel(pathname: string, lang: PlatformLang, fallback: string, nav: readonly AppNavItem[] = visibleNav()): string {
  const item = nav.find((n) => isNavActive(n, pathname, nav));
  return item ? item.label[lang] : fallback;
}
