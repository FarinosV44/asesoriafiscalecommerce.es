import type { Metadata } from "next";
import { AUTH_LINK, AuthShell } from "@/components/auth/AuthShell";
import { TeamSignInForm } from "@/components/auth/TeamSignInForm";
import { teamSignInCopy } from "@/content/platform/team-signin-copy";
import { platformLang } from "@/lib/platform-i18n";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export async function generateMetadata(): Promise<Metadata> {
  const c = teamSignInCopy(await platformLang());
  // Ni versión canónica ni idiomas alternativos; fuera del sitemap y sin enlaces desde la web pública (se llega por la dirección).
  return { title: c.title, robots: { index: false, follow: false, nocache: true } };
}

// Dinámica: lleva nonce de CSP por petición (src/proxy.ts) y el idioma sale de la cookie.
export const dynamic = "force-dynamic";

/**
 * Acceso del equipo (D-084): correo, contraseña y código TOTP en un formulario, para llegar a /admin/ de un solo paso. Vive bajo
 * /acceso/ y NO bajo /admin/, que conserva su 404 fija para quien no es administrador. Quien no es del equipo ve la misma
 * pantalla y el mismo error que quien se equivoca de contraseña.
 */
export default async function Page() {
  const lang = await platformLang();
  const c = teamSignInCopy(lang);
  return (
    <AuthShell
      lang={lang}
      title={c.title}
      lead={c.lead}
      aside={c.shell}
      testId="team-signin"
      footer={
        <>
          {c.footer[0]}{" "}
          <a className={AUTH_LINK} href="/acceso/">
            {c.footer[1]}
          </a>
        </>
      }
    >
      {isSupabaseConfigured() ? <TeamSignInForm lang={lang} /> : <p className="border-sand-300 bg-cream-100 text-ink-700 rounded-lg border p-4">{c.unavailable}</p>}
    </AuthShell>
  );
}
