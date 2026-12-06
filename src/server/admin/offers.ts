import "server-only";
import { z } from "zod";
import { listOffers, type Actor, type OfferDeps, type OfferListRow } from "@/server/offers/service";
import type { OfferStatus } from "@/server/offers/schema";
import type { AdminContext } from "./guard";
import type { KeyCursor } from "./query";

/**
 * Ofertas para el backoffice: adaptadores entre el AdminContext (ya superado requireAdmin()) y `src/server/offers/*`, que exige
 * `{id, email}` del administrador en cada llamada (la base lo vuelve a comprobar con `app_private.require_admin_user`). No hay otra
 * forma de leer ni de escribir ofertas desde /admin/. Las lecturas del listado y de la ficha las audita la propia función SQL.
 */
export const offerDeps = (admin: AdminContext): OfferDeps => ({ db: admin.db });
export const offerActor = (admin: AdminContext): Actor => ({ id: admin.user.id, email: admin.user.email ?? "" });

export interface OfferPage {
  rows: OfferListRow[];
  /** Cursor de la página siguiente (clave estable: fecha de alta e id), o null si no hay más. */
  next: KeyCursor | null;
}

/** Una página del listado (filtros ya validados por la pantalla). Pide una fila de más para saber si hay siguiente. */
export async function listAdminOffers(admin: AdminContext, f: { status: OfferStatus | null; q: string; after: KeyCursor | null; limit: number }): Promise<OfferPage> {
  const rows = await listOffers(offerDeps(admin), offerActor(admin), {
    status: f.status,
    search: f.q === "" ? null : f.q,
    afterCreated: f.after?.ts ?? null,
    afterId: f.after?.id ?? null,
    limit: f.limit + 1,
  });
  const more = rows.length > f.limit;
  const page = more ? rows.slice(0, f.limit) : rows;
  const last = page[page.length - 1];
  return { rows: page, next: more && last ? { ts: last.created_at, id: last.id } : null };
}

const TrailRow = z.object({
  id: z.coerce.number(),
  at: z.string(),
  admin_email: z.string().nullable(),
  action: z.string(),
  meta: z.record(z.string(), z.unknown()).nullable(),
});
export type OfferTrailEntry = z.infer<typeof TrailRow>;

/**
 * Traza de una oferta: las acciones del personal y del sistema sobre ella (`admin_audit_log`, solo metadatos: la base nunca guarda el
 * correo del destinatario ni el texto de condiciones o motivos). Excluye las lecturas de la ficha (`offer.detail`): cada vez que se
 * abre la pantalla se añadiría una y taparía lo que importa. De la más reciente a la más antigua.
 */
export async function offerAuditTrail(admin: AdminContext, offerId: string, limit = 60): Promise<OfferTrailEntry[]> {
  const { data, error } = await admin.db
    .from("admin_audit_log")
    .select("id, at, admin_email, action, meta")
    .eq("target_id", offerId)
    .like("action", "offer.%")
    .neq("action", "offer.detail")
    .order("id", { ascending: false })
    .limit(Math.min(Math.max(limit, 1), 200));
  if (error) throw new Error("No se pudo leer la traza de la oferta");
  return z.array(TrailRow).parse(data ?? []);
}

const ACTION_LABEL: Record<string, string> = {
  "offer.create": "Borrador creado",
  "offer.update": "Borrador editado",
  "offer.send": "Enviada",
  "offer.resend": "Reenviada (enlace nuevo)",
  "offer.cancel": "Cancelada",
  "offer.decline": "Encargo rechazado",
  "offer.sub_cancel": "Cuota marcada para cancelar",
  "offer.refund_requested": "Devolución pedida a Stripe",
  "offer.sub_cancel_stripe": "Baja de cuota pedida a Stripe",
  "offer.session_expired": "Sesiones de pago caducadas en Stripe",
  "offer.anonymise": "Anonimizada",
};
/** Resultado de una llamada a Stripe del personal (vocabulario cerrado de admin_offer_audit_stripe). */
const STRIPE_OUTCOME_LABEL: Record<string, string> = {
  ok: "hecho",
  already: "ya estaba hecho",
  completed: "la sesión ya estaba pagada",
  failed: "falló",
  unavailable: "Stripe no disponible",
};
export const trailActionLabel = (action: string): string => ACTION_LABEL[action] ?? action;

/** Resumen de los metadatos de una entrada, solo con claves conocidas y valores simples (nunca el JSON tal cual). */
export function trailDetail(e: Pick<OfferTrailEntry, "action" | "meta">): string {
  const m = e.meta ?? {};
  const bits: string[] = [];
  if (typeof m.from === "string") bits.push(`desde «${m.from.slice(0, 20)}»`);
  if (typeof m.send_count === "number") bits.push(`envío n.º ${m.send_count}`);
  if (typeof m.settling_payment === "boolean" && m.settling_payment) bits.push("con pago en curso");
  if (typeof m.open_sessions === "number" && m.open_sessions > 0) bits.push(`${m.open_sessions} sesión(es) de pago abiertas`);
  if (typeof m.reason_chars === "number" && m.reason_chars > 0) bits.push("con motivo");
  if (typeof m.outcome === "string" && Object.hasOwn(STRIPE_OUTCOME_LABEL, m.outcome)) {
    const n = typeof m.count === "number" && m.count > 1 ? ` (${m.count})` : "";
    bits.push(`resultado: ${STRIPE_OUTCOME_LABEL[m.outcome]}${n}`);
  }
  if (Array.isArray(m.fields)) bits.push(`campos: ${m.fields.filter((f): f is string => typeof f === "string").slice(0, 12).join(", ")}`);
  return bits.join(" · ");
}
