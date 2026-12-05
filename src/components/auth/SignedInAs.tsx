import { authCopy } from "@/content/platform/auth-copy";
import type { PlatformLang } from "@/lib/platform-lang";

/**
 * «Has entrado como <correo>»: quien llega por un enlace del correo o por Google ve con qué cuenta ha quedado la sesión
 * (un enlace reenviado o abierto en un navegador compartido no debe cambiar una contraseña sin que se note de quién es).
 */
export function SignedInAs({ lang, email, note }: { lang: PlatformLang; email: string | null | undefined; note?: string }) {
  if (!email) return null;
  return (
    <p className="text-ink-700 mb-5 text-sm" data-testid="signed-in-as">
      {authCopy(lang).common.signedInAs} <strong className="text-ink-900 [overflow-wrap:anywhere]">{email}</strong>.
      {note && <span className="mt-1 block text-pretty">{note}</span>}
    </p>
  );
}
