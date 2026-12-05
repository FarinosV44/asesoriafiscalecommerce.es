import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Icon } from "@/components/ui/icon";
import { intlPagesOf, intlPath } from "@/content/intl";
import { intlLocales, privacySlug, type IntlLocale } from "@/content/intl/types";
import { legalPaths } from "@/content/legal/paths";
import { ui } from "@/content/intl/ui";
import { site } from "@/content/site";

/** Dirección partida en «@» para que pueda saltar de línea en pantallas estrechas. */
const [emailLocal, emailDomain] = site.email.split("@");

export function IntlFooter({ locale }: { locale: IntlLocale }) {
  const t = ui[locale];
  const pages = intlPagesOf(locale);
  return (
    <footer className="bg-ink-900 text-cream-200" lang={locale}>
      <div className="container-page py-16">
        <div className="grid gap-12 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <Logo tone="negative" className="h-10" />
            <p className="mt-6 max-w-sm leading-relaxed">{t.footerTagline}</p>
            <p className="text-cream-200/80 mt-4 text-sm">{t.footerBacking}</p>
            <p className="text-cream-200/80 mt-2 text-sm">{t.served}</p>
            <ul className="mt-6 grid gap-2">
              <li>
                <a href={site.phoneHref} className="text-cream-50 inline-flex items-center gap-2 font-semibold hover:underline">
                  <Icon name="phone" className="text-coral-500 size-4.5" />
                  {site.phone}
                </a>
              </li>
              <li>
                <a href={`mailto:${site.email}`} className="text-cream-50 inline-flex items-center gap-2 font-semibold [overflow-wrap:anywhere] hover:underline">
                  <Icon name="mail" className="text-coral-500 size-4.5 shrink-0" />
                  <span>
                    {emailLocal}@<wbr />{emailDomain}
                  </span>
                </a>
              </li>
            </ul>
          </div>
          <div className="grid gap-10 sm:grid-cols-2 lg:col-span-7">
            <div>
              <p className="text-cream-50 font-display mb-4 font-semibold">{t.servicesMenu}</p>
              <ul className="grid gap-2 text-[0.93rem]">
                {pages.map((p) => (
                  <li key={p.slug}>
                    <Link href={intlPath(p)} className="hover:text-cream-50 hover:underline">
                      {p.navLabel}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="text-cream-50 font-display mb-4 font-semibold">{t.languages}</p>
              <ul className="grid gap-2 text-[0.93rem]">
                {intlLocales.map((l) => (
                  <li key={l}>
                    <a href={`/${l}/`} hrefLang={l} lang={l} className="hover:text-cream-50 hover:underline">
                      {ui[l].langName}
                    </a>
                  </li>
                ))}
                <li>
                  <a href="/" hrefLang="es" lang="es" className="hover:text-cream-50 hover:underline">
                    {t.spanishSite}
                  </a>
                </li>
              </ul>
            </div>
          </div>
        </div>
        <div className="border-cream-50/15 text-cream-200/80 mt-14 flex flex-col gap-4 border-t pt-8 text-sm md:flex-row md:items-center md:justify-between">
          <p>
            © {new Date().getFullYear()} European Commerce Compliance · {site.provider.legalName} · {site.provider.taxId}
          </p>
          <ul className="flex flex-wrap gap-x-6 gap-y-2">
            <li>
              <a href={`/${locale}/${privacySlug[locale]}/`} className="hover:underline">
                {t.privacy}
              </a>
            </li>
            <li>
              <a href="/aviso-legal/" hrefLang="es" className="hover:underline">
                {t.legalNotice}
              </a>
            </li>
            {/* Condiciones y encargo de tratamiento: solo existen en inglés y en español. */}
            {locale === "en" ? (
              <>
                <li>
                  <a href={legalPaths.terms.en} className="hover:underline">
                    Terms of use
                  </a>
                </li>
                <li>
                  <a href={legalPaths.dpa.en} className="hover:underline">
                    Data processing agreement
                  </a>
                </li>
              </>
            ) : null}
          </ul>
        </div>
      </div>
    </footer>
  );
}
