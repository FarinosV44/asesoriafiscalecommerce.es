import "@fontsource-variable/outfit";
import "@fontsource-variable/inter";
import "../globals.css";
import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import { FormLabelsProvider } from "@/components/ui/form";
import { authCopy } from "@/content/platform/auth-copy";
import { site } from "@/content/site";
import { platformLang } from "@/lib/platform-i18n";

/**
 * Raíz propia de la plataforma (auditoría F6 de docs/PLATFORM-PORT.md): `/acceso`, `/registro`, `/recuperar`,
 * `/aceptar-condiciones`, `/auth/*` y `/app/**`. Sin cabecera comercial, banner de cookies ni analítica, y distinta de la raíz
 * de `(es)`: al pasar de una a otra Next hace una carga completa, así que un gtag ya cargado en la web pública no sobrevive
 * al navegar con enlaces a estas rutas. Nunca se indexa (el proxy añade además `X-Robots-Tag: noindex` y `Cache-Control:
 * private, no-store`). Paleta, tipografías y botones de marca (D-066).
 */
export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: "European Commerce Compliance", template: "%s | ECC" },
  applicationName: site.name,
  robots: { index: false, follow: false, nocache: true },
  icons: { icon: "/brand/favicon.svg?v=2", apple: "/brand/apple-touch-icon.png?v=2" },
};

export const viewport: Viewport = { themeColor: "#FBF5EC" };

// CSP estricta con nonce (src/proxy.ts, prefijos de src/lib/security/private-paths.ts): toda la plataforma se renderiza por
// petición para que Next marque sus scripts. Una página estática no puede llevar el nonce y no hidrataría.
export default async function PlatformRootLayout({ children }: { children: React.ReactNode }) {
  await connection();
  const lang = await platformLang();
  const c = authCopy(lang).common;
  return (
    <html lang={lang} data-scroll-behavior="smooth">
      <body className="min-h-dvh antialiased">
        <FormLabelsProvider labels={{ optional: c.optional, showPassword: c.showPassword, hidePassword: c.hidePassword, loading: c.loading, choose: c.chooseOption, search: c.searchOptions, noResults: c.noOptionsFound, results: c.resultsAvailable }}>{children}</FormLabelsProvider>
      </body>
    </html>
  );
}
