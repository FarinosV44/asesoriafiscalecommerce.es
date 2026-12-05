import { safeNext } from "@/lib/safe-next";
import { ONBOARDING_PATH } from "./onboarding";

/** Destino tras el alta cuando nadie pide otro: la bienvenida (el área privada la llevará U6). */
export const SIGNUP_DEFAULT_NEXT = ONBOARDING_PATH;

/**
 * Enlace entre /acceso/ y /registro/ que conserva el destino pedido (`?next=`), validado con safeNext: quien llega a /registro/
 * desde una página privada y salta a /acceso/ (o al revés) no pierde a dónde iba. Sin destino válido, el enlace va sin consulta.
 */
export function withNext(path: "/acceso/" | "/registro/", next: string | null | undefined): string {
  const dest = typeof next === "string" ? safeNext(next, "") : "";
  return dest ? `${path}?next=${encodeURIComponent(dest)}` : path;
}

/** Valor de `?next=` de una página (un solo valor; si se repite, el primero). */
export function firstNext(v: string | string[] | undefined): string | null {
  return (Array.isArray(v) ? v[0] : v) ?? null;
}
