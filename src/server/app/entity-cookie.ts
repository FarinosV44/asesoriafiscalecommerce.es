import "server-only";
import { cookies } from "next/headers";
import { site } from "@/content/site";
import { ENTITY_COOKIE } from "./entity-core";

const ONE_YEAR_S = 60 * 60 * 24 * 365;

/**
 * Deja la empresa indicada como activa (cookie `ecc_entity`: httpOnly, mismo sitio, solo bajo /app/). Es una preferencia, no una
 * autorización: `pickActiveEntity` la ignora si la persona no es miembro. Misma cookie que fija `entity-actions.ts` (allí es privada de
 * un módulo «use server»); la usa quien acaba de aceptar una invitación para entrar directamente en la empresa nueva.
 */
export async function rememberActiveEntity(id: string): Promise<void> {
  (await cookies()).set(ENTITY_COOKIE, id, { path: "/app", maxAge: ONE_YEAR_S, sameSite: "lax", httpOnly: true, secure: site.url.startsWith("https://") });
}
