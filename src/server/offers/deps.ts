import "server-only";
import { createServiceClient } from "@/lib/supabase/server";
import type { OfferDb, OfferDeps } from "./service";

/**
 * Dependencias de la página pública de la oferta (`/oferta/continuar/`, docs/OFFERS.md, O3): el cliente de service_role, porque las
 * funciones `offer_*` solo las ejecuta service_role (la tabla no tiene acceso directo para nadie). Solo se usa DESPUÉS de leer el token
 * de la cookie httpOnly y del limitador, y solo para `offer_lookup`, `offer_recipient_email`, `offer_mark_viewed`, `offer_accept`,
 * `offer_checkout_data`, `offer_set_checkout_session` y `offer_record_session`; el usuario de las que lo piden sale SIEMPRE de la sesión
 * del servidor, nunca del formulario. Null si falta la clave de servicio. En la lista revisada de tests/unit/admin-surface.test.ts.
 */
export function offerPublicDeps(): OfferDeps | null {
  const db = createServiceClient();
  return db ? { db: db as unknown as OfferDb } : null;
}
