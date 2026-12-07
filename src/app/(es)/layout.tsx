import "@fontsource-variable/outfit";
import "@fontsource-variable/inter";
import "../globals.css";
import type { Metadata, Viewport } from "next";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { buildNav } from "@/components/layout/nav-model";
import { ConsentBanner } from "@/components/layout/consent-banner";
import { SiteChrome } from "@/components/layout/site-chrome";
import { buildLangMap, langFallback } from "@/components/intl/lang-map";
import { AnalyticsLoader } from "@/components/layout/analytics-loader";
import { JsonLd } from "@/components/seo/json-ld";
import { isProduction, site } from "@/content/site";
import { platformLive } from "@/lib/platform";
import { organizationLd } from "@/lib/seo";

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: "European Commerce Compliance", template: "%s | ECC" },
  applicationName: site.name,
  robots: isProduction ? undefined : { index: false, follow: false },
  icons: { icon: "/brand/favicon.svg?v=2", apple: "/brand/apple-touch-icon.png?v=2" },
};

export const viewport: Viewport = { themeColor: "#FBF5EC" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const nav = buildNav();
  return (
    <html lang="es-ES" data-scroll-behavior="smooth">
      <body className="min-h-dvh antialiased">
        <a href="#contenido" className="bg-ink-900 text-cream-50 sr-only z-[60] rounded-md px-4 py-2 focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
          Saltar al contenido
        </a>
        <SiteChrome>
          <SiteHeader menus={nav.menus} links={nav.links} langMap={buildLangMap()} langLinks={langFallback} platformLive={platformLive} />
        </SiteChrome>
        <main id="contenido">{children}</main>
        <SiteChrome>
          <SiteFooter />
          <ConsentBanner />
          <AnalyticsLoader />
        </SiteChrome>
        <JsonLd data={organizationLd} />
      </body>
    </html>
  );
}
