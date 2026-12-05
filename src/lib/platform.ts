/**
 * Interruptor de apertura de la plataforma (área privada /app/, D-062). Apagado por defecto: mientras la plataforma no
 * esté abierta, las portadas (/ y /en/) la presentan «En preparación» y la llamada a la acción es «Avísame cuando abra»
 * (formulario propio, `funnel: "notify"`, sin urgencia ni promesa de llamada), no /registro/.
 * Se enciende con NEXT_PUBLIC_PLATFORM_OPEN=true en el entorno de compilación, sin tocar código.
 *
 * NO encenderlo antes de que exista el área privada (/app/, unidad U6): abierto, las portadas enlazan a /registro/ y /acceso/,
 * y quien se registra o entra acaba en /app/bienvenida/ o /app/, que daría 404. Hasta U6, apagado.
 */
import { FEATURE_BUILT } from "@/content/feature-build";
import { LEGAL_DOCS_REVIEW_STATUS } from "@/content/legal/types";
import { legalBlockers, releaseGate } from "@/lib/release-gate";

export function parsePlatformOpen(value: string | undefined): boolean {
  return value === "true";
}

/**
 * Interruptor efectivo (D-069/D-070): pedir la apertura no basta, además todas las funciones anunciadas deben estar construidas
 * (src/content/feature-build.ts) y los textos legales aprobados (`LEGAL_DOCS_REVIEW_STATUS`). Con alguna sin construir, la plataforma sigue cerrada aunque el entorno diga «true».
 */
export function resolvePlatformOpen(value: string | undefined, built: Readonly<Record<string, boolean>> = FEATURE_BUILT, blockers: readonly string[] = legalBlockers(LEGAL_DOCS_REVIEW_STATUS)): boolean {
  return parsePlatformOpen(value) && releaseGate("true", built, blockers).ok;
}

export const platformOpen = resolvePlatformOpen(process.env.NEXT_PUBLIC_PLATFORM_OPEN);

/**
 * Rutas de la plataforma que todavía no existen. Quien las cree (U4 para /registro/, U7 para /planes/) pone aquí `true`
 * o la ruta: tests/unit/home.test.ts comprueba que cada valor coincide con lo que hay en src/app y falla si no.
 */
export const REGISTER_ROUTE_READY = true;
export const PLANS_PAGE: string | null = "/planes/";
/** Página de planes en inglés (grupo (intl), solo /en/plans/). */
export const PLANS_PAGE_EN: string | null = "/en/plans/";

/** Ancla del adelanto de planes en cada portada (id del h2 de esa sección). */
export const PLANS_ANCHOR = "h-planes";
/** Ancla del formulario «Avísame cuando abra» en cada portada. */
export const NOTIFY_ANCHOR = "avisame";

type HomeLocale = "es" | "en";
const home = (l: HomeLocale) => (l === "en" ? "/en/" : "/");

/** Destino de «Ver planes»: la página de planes de cada idioma (/planes/, /en/plans/); si no existiera, el adelanto de la portada. */
export const plansHref = (l: HomeLocale = "es") => (l === "en" ? PLANS_PAGE_EN : PLANS_PAGE) ?? `${home(l)}#${PLANS_ANCHOR}`;
export const PLANS_HREF = plansHref("es");

/** Formulario «Avísame cuando abra» de la portada. */
export const platformNotifyHref = (l: HomeLocale = "es") => `${home(l)}#${NOTIFY_ANCHOR}`;
export const PLATFORM_NOTIFY_HREF = platformNotifyHref("es");
/** Asunto fijo de esas solicitudes (lo ve el equipo en el correo y en /admin). */
export const PLATFORM_NOTIFY_SUBJECT = "Aviso de apertura de la plataforma";

export type PlatformCta = { href: string; label: string };

/**
 * Llamada principal hacia la plataforma. Abierta y con /registro/ construida, «Crear cuenta gratis»; en cualquier otro
 * caso, el aviso de apertura (si el interruptor se enciende antes de tiempo, no se enlaza una ruta que daría 404).
 */
export function platformCta(open: boolean = platformOpen, registerReady: boolean = REGISTER_ROUTE_READY, l: HomeLocale = "es"): PlatformCta {
  if (open && registerReady) return { href: "/registro/", label: l === "en" ? "Create a free account" : "Crear cuenta gratis" };
  return { href: platformNotifyHref(l), label: l === "en" ? "Notify me when it opens" : "Avísame cuando abra" };
}

/** La plataforma solo se presenta como abierta si el interruptor está encendido y el alta existe. */
export const platformLive = platformOpen && REGISTER_ROUTE_READY;
