import { createHash, randomBytes } from "node:crypto";
import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Secreto del enlace .ics (unidad D6). 256 bits de `crypto.randomBytes` en base64url (43 caracteres). El servidor lo enseña UNA vez
 * al crearlo o sustituirlo y guarda solo su resumen SHA-256 en hexadecimal (`calendar_feed_tokens.token_hash`): quien lea la base de
 * datos no puede reconstruir el enlace. Con 256 bits aleatorios un resumen sin sal basta (no hay contraseña que adivinar).
 */
export const FEED_TOKEN_LENGTH = 43;

export function generateFeedToken(bytes: (n: number) => Buffer = randomBytes): string {
  return bytes(32).toString("base64url");
}

export const hashFeedToken = (token: string): string => createHash("sha256").update(token, "utf8").digest("hex");

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

/** Secreto del segmento de la ruta (`<secreto>` o `<secreto>.ics`), o null si no tiene exactamente esa forma. */
export function parseFeedPathToken(segment: string): string | null {
  const t = segment.replace(/\.ics$/i, "");
  return TOKEN_RE.test(t) ? t : null;
}

/** Dirección completa del enlace (el idioma de los textos del archivo va en la consulta). */
export function feedUrl(baseUrl: string, token: string, lang: PlatformLang): string {
  return `${baseUrl.replace(/\/+$/, "")}/api/calendar/${token}.ics?lang=${lang}`;
}
