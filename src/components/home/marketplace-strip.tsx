import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import { SectionHeading } from "@/components/sections/blocks";
import { keyFacts, marketplaceStrip, marketplaceStripCopy } from "@/content/marketplace-strip";

/**
 * Franja de marketplaces bajo el héroe (D-101). Los nombres van como texto tipográfico, no como logotipos: no hay
 * acuerdo con las plataformas y la nota de titularidad acompaña siempre a la lista.
 */
export function MarketplaceStrip({ locale = "es" }: { locale?: "es" | "en" }) {
  const copy = marketplaceStripCopy[locale];
  const items = marketplaceStrip(locale);
  return (
    <section aria-labelledby={`mp-strip-${locale}`} className="border-sand-300 bg-cream-50 border-y">
      <div className="container-page py-12 lg:py-16">
        <h2 id={`mp-strip-${locale}`} className="font-display text-ink-900 mx-auto max-w-3xl text-center text-2xl font-bold tracking-tight text-balance sm:text-3xl">
          {copy.label}
        </h2>
        <p className="text-ink-700 mx-auto mt-4 max-w-2xl text-center text-[1.02rem] leading-relaxed">{copy.subtitle}</p>
        <ul className="mt-10 flex flex-wrap items-center justify-center gap-x-8 gap-y-4 sm:gap-x-12">
          {items.map(({ name, href, logo }) => {
            const word = "font-display text-ink-500 text-xl font-bold tracking-tight whitespace-nowrap transition-colors sm:text-2xl";
            // Logotipo oficial aportado por el propietario (public/marketplaces/); si no hay, el nombre en texto.
            // eslint-disable-next-line @next/next/no-img-element
            const mark = logo ? <img src={logo} alt={locale === "es" ? `Logotipo de ${name}` : `${name} logo`} height={32} loading="lazy" decoding="async" className="h-8 w-auto" /> : name;
            return (
              <li key={name}>
                {href ? (
                  <Link href={href} className={logo ? "inline-flex" : `${word} hover:text-ink-900 focus-visible:text-ink-900`}>
                    {mark}
                  </Link>
                ) : (
                  <span className={logo ? "inline-flex" : word}>{mark}</span>
                )}
              </li>
            );
          })}
        </ul>
        <p className="text-ink-700 mx-auto mt-10 max-w-3xl text-center text-[0.95rem] leading-relaxed">
          {copy.servicesLead}{" "}
          {copy.services.map((s, i) => (
            <span key={s.href}>
              <Link href={s.href} className="text-ink-900 decoration-sand-500 hover:decoration-ink-900 font-semibold underline underline-offset-4">
                {s.label}
              </Link>
              {i < copy.services.length - 2 ? ", " : i === copy.services.length - 2 ? (locale === "es" ? " o " : " or ") : "."}
            </span>
          ))}
        </p>
        <p className="text-ink-700 mx-auto mt-4 max-w-3xl text-center text-xs leading-relaxed">{copy.note}</p>
      </div>
    </section>
  );
}

/** Cuatro cifras de la normativa del IVA con enlace a la página que las desarrolla (D-101). */
export function KeyFactsSection({ locale = "es" }: { locale?: "es" | "en" }) {
  const c = keyFacts[locale];
  return (
    <section className="bg-cream-100">
      <div className="container-page py-16 lg:py-24">
        <SectionHeading eyebrow={c.eyebrow} title={c.title} intro={c.intro} />
        <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {c.items.map(({ k, v, link }) => (
            <li key={k} className="border-sand-300 bg-cream-50 flex flex-col rounded-[var(--radius-card)] border p-6">
              <p className="font-display text-coral-600 text-3xl font-bold tracking-tight">{k}</p>
              <p className="text-ink-700 mt-3 flex-1 text-[0.95rem] leading-relaxed">{v}</p>
              {link ? (
                <Link href={link.href} className="text-ink-900 decoration-sand-500 hover:decoration-ink-900 mt-5 inline-flex items-center gap-1.5 text-[0.93rem] font-semibold underline underline-offset-4">
                  {link.label}
                  <Icon name="arrowRight" className="size-4" />
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
