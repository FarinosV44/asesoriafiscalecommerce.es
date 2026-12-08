import type { SupabaseClient } from "@supabase/supabase-js";
import { defaultLog, isValidAddress, type OutgoingEmail, type SendResult } from "./resend";
import type { EmailKind, RenderedEmail } from "./templates";

/**
 * Intentos que admite una reserva de `email_log_claim` antes de dar el envío por perdido (`p_max_attempts`). La lista `claimed` de
 * `deadline_reminder_sources` (supabase/migrations/20261207130000_calendar.sql) repite este número en SQL: la prueba
 * tests/unit/calendar-reminders-claimed.test.ts los ata.
 */
export const EMAIL_LOG_MAX_ATTEMPTS = 3;

/** Tipos de correo con plantilla propia fuera de templates.ts (los admite email_log.kind): cada unidad añade el suyo aquí. */
export type ExternalEmailKind = "entity_invite" | "offer_sent" | "case_opened" | "offer_accepted" | "offer_paid" | "registration_phase" | "vies_status";

/**
 * Orquestación de un envío con registro (email_log): reservar (idempotencia y límite, atómico en SQL) → enviar → anotar el
 * resultado. Sin Next ni Supabase concretos: recibe el almacén y el envío, así que se prueba con dobles.
 */
export type ClaimOutcome = "claimed" | "duplicate" | "suppressed";

export interface ClaimRequest {
  userId: string;
  kind: EmailKind | ExternalEmailKind;
  dedupeKey: string;
  /** Ventana del límite en segundos (null = sin límite). */
  windowSeconds?: number | null;
  /** Tipos cuya presencia reciente en la ventana suprime este envío (por defecto, el propio tipo). */
  quietKinds?: EmailKind[] | null;
  /** Tope en 24 h para este titular y tipo (por defecto 20 en SQL; nunca más de 50). */
  dailyMax?: number | null;
}

export interface EmailLogStore {
  /** createdAt: fecha de la reserva (el contenido usa esa fecha, igual en cada reintento). */
  claim(req: ClaimRequest): Promise<{ id: string; outcome: ClaimOutcome; attempts: number; createdAt: Date }>;
  finish(id: string, result: { status: "sent"; providerId: string } | { status: "failed" }): Promise<void>;
}

export type DeliverOutcome = "sent" | "disabled" | "skipped" | "duplicate" | "suppressed" | "failed";

export interface DeliverDeps {
  /** null si falta la clave de servicio de Supabase: sin registro no se envía (no se puede garantizar «una sola vez»). */
  store: EmailLogStore | null;
  send(msg: OutgoingEmail): Promise<SendResult>;
  isConfigured(): boolean;
  log?: (event: string, data: Record<string, unknown>) => void;
}

export interface DeliverRequest extends ClaimRequest {
  to: string | null | undefined;
  /** at: fecha de la reserva (estable entre reintentos). */
  render(ctx: { at: Date }): RenderedEmail;
}

export type EmailClaim = Awaited<ReturnType<EmailLogStore["claim"]>>;
export type ReserveResult = { ok: true; claim: EmailClaim } | { ok: false; outcome: Exclude<DeliverOutcome, "sent"> };

/**
 * Primera mitad de un envío: comprueba que se puede enviar y RESERVA el hueco en email_log (idempotencia y tope diario). Permite
 * reservar ANTES de dar un paso que no se puede deshacer (p. ej. generar un enlace que rota el token de la cuenta) y no darlo si el
 * presupuesto lo rechaza. La entrega con la reserva es `sendReservedEmail`. Nunca lanza.
 */
export async function reserveAccountEmail(deps: DeliverDeps, req: Omit<DeliverRequest, "render">): Promise<ReserveResult> {
  const log = deps.log ?? defaultLog;
  try {
    if (!deps.isConfigured()) {
      log("email_disabled", { kind: req.kind, reason: "RESEND_API_KEY ausente" });
      return { ok: false, outcome: "disabled" };
    }
    if (!deps.store) {
      log("email_disabled", { kind: req.kind, reason: "sin registro de envíos (SUPABASE_SERVICE_ROLE_KEY)" });
      return { ok: false, outcome: "disabled" };
    }
    if (!isValidAddress(req.to?.trim() ?? "")) {
      log("email_skipped", { kind: req.kind, reason: "sin destinatario válido" });
      return { ok: false, outcome: "skipped" };
    }
    const claim = await deps.store.claim(req);
    if (claim.outcome !== "claimed") {
      log(`email_${claim.outcome}`, { kind: req.kind });
      return { ok: false, outcome: claim.outcome };
    }
    return { ok: true, claim };
  } catch (e) {
    log("email_error", { kind: req.kind, error: e instanceof Error ? e.name : "unknown", stage: "claim" });
    return { ok: false, outcome: "failed" };
  }
}

/** Segunda mitad: genera el contenido con la fecha de la reserva, envía y anota el resultado. Nunca lanza. */
export async function sendReservedEmail(deps: DeliverDeps, req: Pick<DeliverRequest, "to" | "kind" | "render">, claim: EmailClaim): Promise<DeliverOutcome> {
  const log = deps.log ?? defaultLog;
  try {
    if (!deps.store) return "disabled";
    let email: RenderedEmail;
    try {
      email = req.render({ at: claim.createdAt });
    } catch (e) {
      // La reserva ya existe: se anota como fallida para que un reintento posterior pueda volver a intentarlo.
      log("email_error", { kind: req.kind, error: e instanceof Error ? e.name : "unknown", stage: "render" });
      await deps.store.finish(claim.id, { status: "failed" }).catch(() => {});
      return "failed";
    }
    // Una clave de idempotencia por reserva: si un reintento repite un envío que Resend ya aceptó, no sale dos veces.
    const r = await deps.send({ to: req.to?.trim() ?? "", subject: email.subject, html: email.html, text: email.text, kind: req.kind, idempotencyKey: `ecc-${claim.id}` });
    await deps.store.finish(claim.id, r.status === "sent" ? { status: "sent", providerId: r.id } : { status: "failed" });
    return r.status === "sent" ? "sent" : r.status === "disabled" ? "disabled" : "failed";
  } catch (e) {
    // Nunca se propaga: un correo no puede romper el flujo del usuario. Sin mensaje (podría llevar datos).
    log("email_error", { kind: req.kind, error: e instanceof Error ? e.name : "unknown" });
    return "failed";
  }
}

/** Anota como fallida una reserva que no se va a usar (el paso posterior falló): un reintento con la misma clave puede volver a intentarlo. */
export async function releaseReservedEmail(deps: DeliverDeps, claim: EmailClaim): Promise<void> {
  await deps.store?.finish(claim.id, { status: "failed" }).catch(() => {});
}

export async function deliverAccountEmail(deps: DeliverDeps, req: DeliverRequest): Promise<DeliverOutcome> {
  const reserved = await reserveAccountEmail(deps, req);
  return reserved.ok ? sendReservedEmail(deps, req, reserved.claim) : reserved.outcome;
}

/**
 * Para correos IMPRESCINDIBLES (los de acceso: confirmar el alta, crear contraseña nueva): si el registro no responde (base de
 * datos caída o migración sin aplicar), se envía igualmente en lugar de dejar a la persona sin enlace. Los límites en memoria
 * por IP y por correo siguen aplicándose antes. Un error al anotar el resultado tampoco impide nada.
 */
export function failOpenStore(store: EmailLogStore, newId: () => string, log: (event: string, data: Record<string, unknown>) => void = defaultLog): EmailLogStore {
  return {
    async claim(req) {
      try {
        return await store.claim(req);
      } catch (e) {
        log("email_log_unavailable", { kind: req.kind, error: e instanceof Error ? e.name : "unknown" });
        return { id: newId(), outcome: "claimed", attempts: 1, createdAt: new Date() };
      }
    },
    async finish(id, result) {
      try {
        await store.finish(id, result);
      } catch {
        // La fila no existe (reserva sin registro) o la base de datos no responde: nada más que hacer.
      }
    },
  };
}

type ClaimRow = { id: string | null; outcome: ClaimOutcome; attempts: number; created_at: string };

/** Almacén sobre Supabase con service_role (función email_log_claim y columnas de resultado). */
export function supabaseEmailLogStore(db: SupabaseClient): EmailLogStore {
  return {
    async claim(req) {
      const { data, error } = await db.rpc("email_log_claim", {
        p_user_id: req.userId,
        p_kind: req.kind,
        p_dedupe_key: req.dedupeKey,
        p_window_seconds: req.windowSeconds ?? null,
        p_quiet_kinds: req.quietKinds ?? null,
        p_max_attempts: EMAIL_LOG_MAX_ATTEMPTS,
        p_daily_max: req.dailyMax ?? null,
      });
      if (error) throw new Error("email_log_claim");
      const row = (Array.isArray(data) ? data[0] : data) as ClaimRow | undefined;
      if (!row || !["claimed", "duplicate", "suppressed"].includes(row.outcome)) throw new Error("email_log_claim: respuesta");
      // Por encima del tope la función devuelve «suppressed» sin fila (id nulo): es una respuesta válida, no un error,
      // para que failOpenStore no la convierta en un envío. Solo una reserva «claimed» exige id.
      if (row.outcome === "claimed" && !row.id) throw new Error("email_log_claim: respuesta");
      const createdAt = new Date(row.created_at);
      return { id: row.id ?? "", outcome: row.outcome, attempts: Number(row.attempts) || 0, createdAt: Number.isFinite(createdAt.getTime()) ? createdAt : new Date() };
    },
    async finish(id, result) {
      const now = new Date().toISOString();
      const patch = result.status === "sent" ? { status: "sent", provider_id: result.providerId, sent_at: now, updated_at: now } : { status: "failed", updated_at: now };
      const { error } = await db.from("email_log").update(patch).eq("id", id);
      if (error) throw new Error("email_log_finish");
    },
  };
}
