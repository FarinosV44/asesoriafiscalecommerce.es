/**
 * Interruptor de apertura de la plataforma (área privada /app/, D-054). Apagado por defecto: mientras la plataforma no
 * esté abierta, las páginas públicas la presentan como «en preparación» y sus llamadas a la acción llevan a «Avísame
 * cuando abra» (contacto exprés con el asunto ya escrito), no a /registro/.
 * Se enciende con NEXT_PUBLIC_PLATFORM_OPEN=true en el entorno de compilación, sin tocar código.
 */
export function parsePlatformOpen(value: string | undefined): boolean {
  return value === "true";
}

export const platformOpen = parsePlatformOpen(process.env.NEXT_PUBLIC_PLATFORM_OPEN);

/** Destino de «Avísame cuando abra»: el contacto exprés de siempre, con el mensaje ya escrito (ver ExpressContact). */
export const PLATFORM_NOTIFY_HREF = "/contacto/?asunto=plataforma";
export const PLATFORM_NOTIFY_MESSAGE = "Quiero que me aviséis cuando abra la plataforma de European Commerce Compliance.";

export type PlatformCta = { href: string; label: string };

/** Llamada principal hacia la plataforma según el interruptor. */
export function platformCta(open: boolean = platformOpen): PlatformCta {
  return open ? { href: "/registro/", label: "Crear cuenta gratis" } : { href: PLATFORM_NOTIFY_HREF, label: "Avísame cuando abra" };
}
