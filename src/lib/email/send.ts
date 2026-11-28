export type EmailMessage = { subject: string; html?: string; text: string };

/**
 * Sends one transactional email through Resend's REST API (reutilizado de Work European Mobility). Nothing is sent without
 * an API key AND a sender on a verified domain (`EMAIL_FROM`) — never a made-up sender. The
 * `Idempotency-Key` makes a retry or a redrive deliver once. 3 attempts with backoff on 5xx, 408
 * and 429. The result records the outcome and HTTP status only: never addresses or bodies.
 */
export type EmailOutcome = {
  status: "sent" | "skipped" | "failed";
  attempts: number;
  at: string;
  lastError?: string;
  /**
   * Resend's own explanation of a rejection, with any e-mail address removed. Returned to the
   * caller (the settings test) but never stored or logged by the lead flow.
   */
  detail?: string;
};

/** Removes addresses from provider messages so they can be shown without personal data. */
export const stripAddresses = (s: string) =>
  s.replace(/[^\s@<>()"']+@[^\s@<>()"']+/g, "[dirección]").slice(0, 300);

const ATTEMPTS = 3;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function sendEmail(
  to: string,
  message: EmailMessage,
  idempotencyKey: string,
  env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env,
  backoffMs = 400,
  replyTo?: string,
): Promise<EmailOutcome> {
  const at = () => new Date().toISOString();
  const key = env.RESEND_API_KEY;
  const from = env.EMAIL_FROM;
  if (!key || !from) return { status: "skipped", attempts: 0, at: at() };
  let lastError = "";
  let detail: string | undefined;
  let attempts = 0;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    attempts = attempt;
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({
          from,
          to: [to],
          subject: message.subject,
          html: message.html,
          text: message.text,
          ...(replyTo ?? env.EMAIL_REPLY_TO ? { reply_to: replyTo ?? env.EMAIL_REPLY_TO } : {}),
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) return { status: "sent", attempts: attempt, at: at() };
      lastError = `http_${res.status}`;
      try {
        const body = (await res.json()) as { name?: string; message?: string };
        if (body.name) lastError += `:${String(body.name).slice(0, 40)}`;
        if (body.message) detail = stripAddresses(String(body.message));
      } catch {
        // No JSON body: the HTTP status is all there is.
      }
      if (res.status < 500 && res.status !== 408 && res.status !== 429) break;
    } catch (error) {
      lastError = (error as Error).name;
    }
    if (attempt < ATTEMPTS) await wait(backoffMs * 2 ** (attempt - 1));
  }
  return { status: "failed", attempts, at: at(), lastError, ...(detail ? { detail } : {}) };
}
