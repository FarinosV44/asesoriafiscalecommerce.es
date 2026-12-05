import { site } from "@/content/site";

/**
 * Único emisor de correo de ECC: API HTTP de Resend (POST https://api.resend.com/emails), sin SDK. `src/lib/email/send.ts` (avisos
 * del formulario de contacto, D-013) delega aquí el transporte, así que hay un solo sitio que habla con Resend.
 *
 * La clave (RESEND_API_KEY) debe ser de «solo envío» (Sending access). Sin clave, o sin remitente (EMAIL_FROM), no se envía nada y
 * se registra un aviso sin datos personales: falla cerrado y en silencio, nunca rompe el flujo del usuario. No hay remitente por
 * defecto: nunca se inventa una dirección que no esté verificada en Resend. Nunca registra destinatario, asunto, contenido ni la
 * clave.
 *
 * Referencia: https://resend.com/docs/api-reference/emails/send-email (campos from, to, subject, html, text, reply_to, tags;
 * cabecera Idempotency-Key de hasta 256 caracteres, válida 24 h; respuesta { id }).
 */
export const RESEND_ENDPOINT = "https://api.resend.com/emails";
/** Respuesta por defecto: el buzón de contacto único (site.email, D-067). Debe existir en Hostinger antes de publicar. */
export const DEFAULT_REPLY_TO: string = site.email;
export const SEND_TIMEOUT_MS = 8_000;

export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Tipo de correo (etiqueta en Resend y en los registros). */
  kind: string;
  idempotencyKey?: string;
  /** Sustituye a EMAIL_REPLY_TO / DEFAULT_REPLY_TO para este envío. */
  replyTo?: string;
}

export type SendResult =
  | { status: "sent"; id: string }
  | { status: "disabled" }
  | { status: "failed"; reason: "invalid" | "http" | "timeout" | "network" | "response"; httpStatus?: number };

export interface ResendEnv {
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  EMAIL_REPLY_TO?: string;
}

export interface SendDeps {
  fetch?: typeof fetch;
  env?: ResendEnv;
  timeoutMs?: number;
  log?: (event: string, data: Record<string, unknown>) => void;
}

const ADDRESS = /^[^\s@<>"',;:()\\[\]]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/;

/** Dirección de correo simple y razonable (sin nombre, sin saltos, ≤ 254). */
export function isValidAddress(s: string): boolean {
  // «{{»/«}}»: nunca una variable de plantilla sin sustituir (coincide con la comprobación de renderAccessEmail).
  return s.length <= 254 && !/{{|}}/.test(s) && ADDRESS.test(s);
}

/** «Nombre <dir@dominio>» o «dir@dominio», sin saltos de línea ni caracteres que permitan inyectar cabeceras. */
export function isValidSender(s: string): boolean {
  if (s.length > 320 || /[\r\n\u0000]/.test(s)) return false;
  const m = /^([^<>"\r\n]{1,100}?)\s*<([^<>\s]+)>$/.exec(s);
  return m ? isValidAddress(m[2]!) : isValidAddress(s);
}

export const defaultLog = (event: string, data: Record<string, unknown>) => console.info(JSON.stringify({ event, ...data }));

/**
 * Remitente y respuesta configurados. `from` es null si EMAIL_FROM falta o no es válido (no hay remitente por defecto);
 * `replyTo` cae en el buzón publicado del sitio.
 */
export function senderConfig(env: ResendEnv = process.env as ResendEnv): { from: string | null; replyTo: string } {
  const from = env.EMAIL_FROM?.trim();
  const replyTo = env.EMAIL_REPLY_TO?.trim();
  return {
    from: from && isValidSender(from) ? from : null,
    replyTo: replyTo && isValidAddress(replyTo) ? replyTo : DEFAULT_REPLY_TO,
  };
}

/** ¿Hay clave de Resend y remitente? (sin ellos no se intenta nada). */
export function isEmailConfigured(env: ResendEnv = process.env as ResendEnv): boolean {
  return Boolean(env.RESEND_API_KEY?.trim()) && senderConfig(env).from !== null;
}

const TAG = /[^A-Za-z0-9_-]/g;

/** Cuerpo de POST /emails. */
export interface ResendPayload {
  from: string;
  to: string[];
  subject: string;
  html?: string;
  text: string;
  reply_to?: string;
  tags?: { name: string; value: string }[];
}

export type RawResult =
  | { ok: true; id: string | null }
  | { ok: false; kind: "http"; httpStatus: number; errorName?: string; message?: string }
  | { ok: false; kind: "timeout" | "network"; errorName: string };

/**
 * Una sola llamada a Resend, sin reintentos ni validación: el transporte común de `sendEmail` (un intento, registro de envíos) y
 * de `src/lib/email/send.ts` (tres intentos con espera). Nunca lanza.
 */
export async function resendRequest(
  payload: ResendPayload,
  opts: { apiKey: string; idempotencyKey?: string; fetch?: typeof fetch; timeoutMs?: number },
): Promise<RawResult> {
  const headers: Record<string, string> = { authorization: `Bearer ${opts.apiKey}`, "content-type": "application/json" };
  if (opts.idempotencyKey) headers["idempotency-key"] = opts.idempotencyKey.slice(0, 256);
  const doFetch = opts.fetch ?? fetch;
  let res: Response;
  try {
    res = await doFetch(RESEND_ENDPOINT, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(opts.timeoutMs ?? SEND_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (e) {
    const errorName = e instanceof Error ? e.name : "unknown";
    return { ok: false, kind: errorName === "TimeoutError" || errorName === "AbortError" ? "timeout" : "network", errorName };
  }
  if (!res.ok) {
    let errorName: string | undefined;
    let message: string | undefined;
    try {
      const body = (await res.json()) as { name?: unknown; message?: unknown };
      if (typeof body.name === "string") errorName = body.name.slice(0, 40);
      if (typeof body.message === "string") message = body.message;
    } catch {
      // Sin cuerpo JSON: basta el estado HTTP.
    }
    return { ok: false, kind: "http", httpStatus: res.status, errorName, message };
  }
  let id: string | null = null;
  try {
    const v = ((await res.json()) as { id?: unknown })?.id;
    if (typeof v === "string" && v && v.length <= 200) id = v;
  } catch {
    // Sin cuerpo: el envío se aceptó (2xx) pero no hay id.
  }
  return { ok: true, id };
}

export async function sendEmail(msg: OutgoingEmail, deps: SendDeps = {}): Promise<SendResult> {
  const env = deps.env ?? (process.env as ResendEnv);
  const log = deps.log ?? defaultLog;
  const kind = msg.kind.replace(TAG, "_").slice(0, 64);
  const key = env.RESEND_API_KEY?.trim();
  if (!key) {
    log("email_disabled", { kind, reason: "RESEND_API_KEY ausente" });
    return { status: "disabled" };
  }
  const { from, replyTo } = senderConfig(env);
  if (!from) {
    log("email_disabled", { kind, reason: "EMAIL_FROM ausente o no válido" });
    return { status: "disabled" };
  }
  if (!isValidAddress(msg.to) || !msg.subject || /[\r\n]/.test(msg.subject)) {
    log("email_failed", { kind, reason: "invalid" });
    return { status: "failed", reason: "invalid" };
  }
  const reply = msg.replyTo && isValidAddress(msg.replyTo) ? msg.replyTo : replyTo;
  const r = await resendRequest(
    { from, to: [msg.to], reply_to: reply, subject: msg.subject, html: msg.html, text: msg.text, tags: [{ name: "kind", value: kind }] },
    { apiKey: key, idempotencyKey: msg.idempotencyKey, fetch: deps.fetch, timeoutMs: deps.timeoutMs },
  );
  if (!r.ok) {
    // El cuerpo de error de Resend puede repetir datos del envío: no se registra.
    log("email_failed", r.kind === "http" ? { kind, reason: "http", httpStatus: r.httpStatus } : { kind, reason: r.kind });
    return r.kind === "http" ? { status: "failed", reason: "http", httpStatus: r.httpStatus } : { status: "failed", reason: r.kind };
  }
  if (!r.id) {
    log("email_failed", { kind, reason: "response" });
    return { status: "failed", reason: "response" };
  }
  log("email_sent", { kind, providerId: r.id });
  return { status: "sent", id: r.id };
}
