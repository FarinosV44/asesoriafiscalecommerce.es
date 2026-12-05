import Link from "next/link";
import { PlatformNotify } from "@/components/forms/platform-notify";
import { Eyebrow } from "@/components/sections/blocks";
import { ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import type { PlanLocale } from "@/content/plans";
import { NOTIFY_ANCHOR, PLANS_ANCHOR, PLANS_PAGE, PLANS_PAGE_EN, plansHref, platformCta, platformLive } from "@/lib/platform";
import { PlanCards } from "./plan-cards";

const copy = {
  es: {
    eyebrow: "Plataforma y planes",
    title: "Por tu cuenta o con asesor",
    intro: (live: boolean) =>
      live
        ? "El área privada de ECC: tus países, registros, plazos y documentos en una sola cuenta. La usas tú solo o con nosotros como asesores."
        : "Estamos preparando el área privada de ECC: tus países, registros, plazos y documentos en una sola cuenta, para usarla tú solo o con nosotros como asesores.",
    notice: "Gratis, Control y Empresa todavía no se pueden contratar: la plataforma está en preparación. Los servicios con asesor sí se contratan ya, con hoja de encargo.",
    vat: "Todos los precios, sin IVA.",
    fees: { href: "/tarifas/", label: "Ver las tarifas de cada servicio" },
    compare: "Comparar los planes",
    plans: "Ver planes",
  },
  en: {
    eyebrow: "Platform and plans",
    title: "On your own or with an adviser",
    intro: (live: boolean) =>
      live
        ? "The ECC client area: your countries, registrations, deadlines and documents in one account. Use it on your own or with us as your advisers."
        : "We are building the ECC client area: your countries, registrations, deadlines and documents in one account, to use on your own or with us as your advisers.",
    notice: "Free, Control and Enterprise cannot be purchased yet: the platform is still in preparation. Our adviser services are available now, under a signed engagement letter.",
    vat: "All prices exclude VAT. Fees for each service are listed on its page.",
    fees: null,
    compare: "Compare the plans",
    plans: "See the plans",
  },
} as const;

/**
 * Adelanto de la plataforma y sus planes en las portadas. Con la plataforma cerrada, «En preparación» y el formulario
 * «Avísame cuando abra» (#avisame); abierta y con /registro/ construida, el botón de alta. Importes de src/content/plans.ts.
 */
export function PlansTeaser({ locale = "es" }: { locale?: PlanLocale }) {
  const t = copy[locale];
  const cta = platformCta(undefined, undefined, locale);
  return (
    <section aria-labelledby={PLANS_ANCHOR} className="border-sand-300 bg-cream-50 border-y">
      <div className="container-page grid gap-10 py-16 lg:grid-cols-12 lg:gap-12 lg:py-24">
        <div className="lg:col-span-5">
          <Eyebrow>{t.eyebrow}</Eyebrow>
          <h2 id={PLANS_ANCHOR} className="text-display-lg scroll-mt-28 font-bold">
            {t.title}
          </h2>
          <p className="text-ink-700 mt-5 text-lg leading-relaxed">{t.intro(platformLive)}</p>
          {platformLive ? (
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <ButtonLink href={cta.href} variant="secondary" icon="arrowRight">
                {cta.label}
              </ButtonLink>
              {(locale === "en" ? PLANS_PAGE_EN : PLANS_PAGE) ? (
                <ButtonLink href={plansHref(locale)} variant="ghost">
                  {t.plans}
                </ButtonLink>
              ) : null}
            </div>
          ) : (
            <>
              <p className="border-sand-300 bg-cream-100 text-ink-700 mt-6 rounded-2xl border px-4 py-3 text-[0.95rem]">{t.notice}</p>
              <div id={NOTIFY_ANCHOR} className="mt-6 scroll-mt-28">
                <PlatformNotify locale={locale} />
              </div>
            </>
          )}
        </div>
        <div className="lg:col-span-7">
          <PlanCards open={platformLive} locale={locale} />
          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-[0.95rem]">
            <span className="text-ink-500">{t.vat}</span>
            {t.fees ? (
              <Link href={t.fees.href} className="text-ink-900 decoration-coral-500 inline-flex items-center gap-1.5 font-semibold underline underline-offset-4">
                {t.fees.label}
                <Icon name="arrowRight" className="size-4" />
              </Link>
            ) : null}
            {t.compare && (locale === "en" ? PLANS_PAGE_EN : PLANS_PAGE) ? (
              <Link href={plansHref(locale)} className="text-ink-900 decoration-coral-500 inline-flex items-center gap-1.5 font-semibold underline underline-offset-4">
                {t.compare}
                <Icon name="arrowRight" className="size-4" />
              </Link>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
