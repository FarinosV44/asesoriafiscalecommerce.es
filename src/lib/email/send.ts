import { resendRequest } from "@/server/email/resend";

export type EmailMessage = { subject: string; html?: string; text: string };

/**
 * Sends one transactional email through Resend's REST API. The HTTP call itself lives in src/server/email/resend.ts, the single
 * sender of ECC (D-054); this module keeps the contract of D-013 (lead notifications): nothing is sent without an API key AND a
 * sender on a verified domain (`EMAIL_FROM`) — never a made-up sender. The `Idempotency-Key` makes a retry or a redrive deliver
 * once. 3 attempts with backoff on 5xx, 408 and 429. The result records the outcome and HTTP status only: never addresses or
 * bodies.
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
  const reply = replyTo ?? env.EMAIL_REPLY_TO;
  let lastError = "";
  let detail: string | undefined;
  let attempts = 0;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    attempts = attempt;
    // Transport is shared with the account e-mails; only the retry policy lives here.
    const r = await resendRequest(
      {
        from,
        to: [to],
        subject: message.subject,
        html: message.html,
        text: message.text,
        ...(reply ? { reply_to: reply } : {}),
      },
      { apiKey: key, idempotencyKey },
    );
    if (r.ok) return { status: "sent", attempts: attempt, at: at() };
    if (r.kind === "http") {
      lastError = `http_${r.httpStatus}${r.errorName ? `:${r.errorName}` : ""}`;
      if (r.message) detail = stripAddresses(r.message);
      if (r.httpStatus < 500 && r.httpStatus !== 408 && r.httpStatus !== 429) break;
    } else {
      lastError = r.errorName;
    }
    if (attempt < ATTEMPTS) await wait(backoffMs * 2 ** (attempt - 1));
  }
  return { status: "failed", attempts, at: at(), lastError, ...(detail ? { detail } : {}) };
}
