import "@fontsource-variable/outfit";
import "@fontsource-variable/inter";
import "../../globals.css";
import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { AnalyticsLoader } from "@/components/layout/analytics-loader";
import { ConsentBanner } from "@/components/layout/consent-banner";
import { IntlFooter } from "@/components/intl/intl-footer";
import { IntlHeader } from "@/components/intl/intl-header";
import { buildLangMap, langFallback } from "@/components/intl/lang-map";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { JsonLd } from "@/components/seo/json-ld";
import { intlPagesOf, intlPath } from "@/content/intl";
import { buildEnNav, enHeaderCopy } from "@/content/intl/en-nav";
import { TOOLS_EN_HUB } from "@/content/intl/tools-en";
import { htmlLang, intlLocales, isIntlLocale, privacySlug } from "@/content/intl/types";
import { ui } from "@/content/intl/ui";
import { isProduction, site } from "@/content/site";
import { platformLive } from "@/lib/platform";
import { organizationLd } from "@/lib/seo";

export const dynamicParams = false;
export const generateStaticParams = () => intlLocales.map((locale) => ({ locale }));

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: "European Commerce Compliance", template: "%s | ECC" },
  applicationName: site.name,
  robots: isProduction ? undefined : { index: false, follow: false },
  icons: { icon: "/brand/favicon.svg?v=2", apple: "/brand/apple-touch-icon.png?v=2" },
};

export const viewport: Viewport = { themeColor: "#FBF5EC" };

const cookieLabel = { en: "Cookie preferences", fr: "Préférences de cookies", de: "Cookie-Einstellungen", it: "Preferenze cookie", nl: "Cookievoorkeuren" };

/** Raíz de las versiones en inglés, francés y alemán (#40): `<html lang>` propio, sin redirección por IP ni por navegador. */
export default async function IntlLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isIntlLocale(locale)) notFound();
  const t = ui[locale];
  const items = intlPagesOf(locale).map((p) => ({ label: p.navLabel, href: intlPath(p), priority: p.key === "gpsr" || p.key === "lawyer" || p.key === "amazon" ? ("P1" as const) : ("P0" as const) }));
  // Las herramientas gratuitas del inglés van en su menú (buildEnNav); este listado plano es solo de los demás idiomas.
  if (locale === "en") items.push({ label: "Free compliance tools", href: TOOLS_EN_HUB, priority: "P1" });
  // El inglés lleva la misma estructura que el español (D-083): menús, plataforma y pie. Los demás idiomas conservan su cabecera sencilla.
  const en = locale === "en" ? buildEnNav() : null;
  return (
    <html lang={htmlLang[locale]} data-scroll-behavior="smooth">
      <body className="min-h-dvh antialiased">
        <a href="#content" className="bg-ink-900 text-cream-50 sr-only z-[60] rounded-md px-4 py-2 focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
          {t.skip}
        </a>
        {en ? (
          <SiteHeader menus={en.menus} links={en.links} langMap={buildLangMap()} langLinks={langFallback} platformLive={platformLive} copy={enHeaderCopy} />
        ) : (
          <IntlHeader
            locale={locale}
            items={items}
            menuLabel={t.servicesMenu}
            quoteLabel={t.quoteCta}
            homeLabel={t.home}
            langLabel={t.languages}
            langMap={buildLangMap()}
            langLinks={langFallback}
          />
        )}
        <main id="content">{children}</main>
        {en ? <SiteFooter locale="en" /> : <IntlFooter locale={locale} />}
        <ConsentBanner
          copy={{ text: t.cookieText, more: t.cookieMore, moreHref: `/${locale}/${privacySlug[locale]}/`, accept: t.cookieAccept, reject: t.cookieReject, label: cookieLabel[locale] }}
        />
        <AnalyticsLoader />
        <JsonLd data={organizationLd} />
      </body>
    </html>
  );
}
