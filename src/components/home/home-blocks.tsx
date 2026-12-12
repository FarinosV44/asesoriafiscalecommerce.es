import Link from "next/link";
import type { ReactNode } from "react";
import { Eyebrow, FaqList, SectionHeading } from "@/components/sections/blocks";
import { EuropeMap } from "@/components/sections/europe-map";
import { ButtonLink } from "@/components/ui/button";
import { Icon, type IconName } from "@/components/ui/icon";

/**
 * Secciones de la portada que comparten la portada española (/) y la inglesa (/en/): el marcado es único y cada idioma
 * pasa sus textos y enlaces (D-083). Un elemento sin `href` se pinta como texto, sin flecha ni enlace: así la versión inglesa
 * no enlaza a páginas que todavía no existen en inglés.
 */

export type HomeArea = { icon: IconName; title: string; text: string; href: string; items: string[] };
export type HomeLink = { label: string; href?: string };

export function TrustBand({
  ariaLabel,
  facts,
  chipsTitle,
  chips,
}: {
  ariaLabel: string;
  facts: { k: string; v: string; href?: string }[];
  chipsTitle: string;
  chips: [string, string][];
}) {
  return (
    <section aria-label={ariaLabel} className="bg-ink-900 text-cream-50">
      <div className="container-page grid gap-10 py-12 lg:grid-cols-12 lg:items-center lg:py-14">
        <dl className="grid gap-6 sm:grid-cols-2 lg:col-span-7">
          {facts.map(({ k, v, href }) => (
            <div key={k} className="border-coral-500 border-l-2 pl-4">
              <dt className="font-display text-lg font-semibold">
                {href ? (
                  <Link href={href} className="decoration-coral-500 hover:decoration-cream-50 underline underline-offset-4">
                    {k}
                  </Link>
                ) : (
                  k
                )}
              </dt>
              <dd className="text-cream-200 mt-1 text-[0.95rem]">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="lg:col-span-5">
          <p className="text-coral-500 text-xs font-semibold tracking-[0.14em] uppercase">{chipsTitle}</p>
          <ul className="mt-4 flex flex-wrap gap-2">
            {chips.map(([l, h]) => (
              <li key={h}>
                <Link href={h} className="border-cream-50/20 hover:border-coral-500 inline-flex min-h-11 items-center gap-1.5 rounded-pill border px-4 text-[0.93rem] font-medium transition-colors">
                  {l}
                  <Icon name="arrowRight" className="text-coral-500 size-4" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

export function AreasSection({ eyebrow, title, intro, areas }: { eyebrow: string; title: string; intro: string; areas: HomeArea[] }) {
  return (
    <section className="border-sand-300 bg-cream-50 border-y">
      <div className="container-page py-16 lg:py-24">
        <SectionHeading eyebrow={eyebrow} title={title} intro={intro} />
        <ul className="mt-12 grid gap-5 md:grid-cols-2">
          {areas.map((a) => (
            <li key={a.title}>
              <Link href={a.href} className="group border-sand-300 bg-cream-100 hover:border-ink-900 flex h-full flex-col rounded-[var(--radius-card)] border p-7 transition-colors sm:p-8">
                <div className="flex items-center justify-between">
                  <span className="bg-ink-900 text-cream-50 inline-flex size-12 items-center justify-center rounded-2xl">
                    <Icon name={a.icon} className="size-6" />
                  </span>
                  <Icon name="arrowUpRight" className="text-ink-500 group-hover:text-coral-600 size-6 transition-colors" />
                </div>
                <h3 className="font-display mt-6 text-2xl font-semibold">{a.title}</h3>
                <p className="text-ink-700 mt-2">{a.text}</p>
                <ul className="mt-5 grid gap-1.5 sm:grid-cols-2">
                  {a.items.map((it) => (
                    <li key={it} className="text-ink-700 flex gap-2 text-[0.93rem]">
                      <span aria-hidden="true" className="bg-coral-500 mt-2 h-1.5 w-1.5 shrink-0 rounded-full" />
                      {it}
                    </li>
                  ))}
                </ul>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function MarketsSection({ eyebrow, title, intro, items }: { eyebrow: string; title: string; intro: string; items: HomeLink[] }) {
  return (
    <section className="bg-ink-900 text-cream-50">
      <div className="container-page grid items-center gap-12 py-16 lg:grid-cols-12 lg:py-24">
        <div className="lg:col-span-6">
          <SectionHeading tone="dark" eyebrow={eyebrow} title={title} intro={intro} />
          <ul className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {items.map((c) => (
              <li key={c.label}>
                {c.href ? (
                  <Link href={c.href} className="border-cream-50/15 hover:border-coral-500 hover:bg-cream-50/5 flex items-center justify-between rounded-2xl border px-4 py-3.5 font-semibold transition-colors">
                    {c.label}
                    <Icon name="arrowRight" className="text-coral-500 size-4" />
                  </Link>
                ) : (
                  <span className="border-cream-50/15 flex items-center rounded-2xl border px-4 py-3.5 font-semibold">{c.label}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
        <div className="lg:col-span-6">
          <div className="bg-cream-100 rounded-[2rem] p-6 sm:p-8">
            <EuropeMap />
          </div>
        </div>
      </div>
    </section>
  );
}

export function ModalitiesSection({ eyebrow, title, intro, items }: { eyebrow: string; title: string; intro: string; items: [string, string][] }) {
  return (
    <section className="container-page py-16 lg:py-24">
      <SectionHeading eyebrow={eyebrow} title={title} intro={intro} />
      <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {items.map(([t, d]) => (
          <li key={t} className="border-sand-300 bg-cream-50 rounded-[var(--radius-card)] border p-6">
            <p className="font-display text-lg font-semibold">{t}</p>
            <p className="text-ink-700 mt-2 text-[0.95rem]">{d}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ToolsSection({
  eyebrow,
  title,
  intro,
  cta,
  tools,
}: {
  eyebrow: string;
  title: string;
  intro: string;
  cta: { label: string; href: string };
  tools: { slug: string; href: string; name: string; meta: string; intro: string }[];
}) {
  return (
    <section className="container-page py-16 lg:py-24">
      <div className="grid gap-12 lg:grid-cols-12">
        <div className="lg:sticky lg:top-28 lg:col-span-5 lg:self-start">
          <SectionHeading eyebrow={eyebrow} title={title} intro={intro} />
          <ButtonLink href={cta.href} variant="ghost" className="mt-8" icon="arrowRight">
            {cta.label}
          </ButtonLink>
        </div>
        <ul className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
          {tools.map((t, i) => (
            <li key={t.slug} className={i === 0 ? "sm:col-span-2" : undefined}>
              <Link
                href={t.href}
                className={`group flex h-full flex-col rounded-[var(--radius-card)] border p-6 transition-colors ${i === 0 ? "bg-coral-500 border-coral-500 text-ink-900" : "border-sand-300 bg-cream-50 hover:border-ink-900"}`}
              >
                <span className={`text-xs font-semibold tracking-[0.12em] uppercase ${i === 0 ? "" : "text-ink-700"}`}>{t.meta}</span>
                <span className="font-display mt-2 text-xl font-semibold">{t.name}</span>
                {i === 0 ? <span className="mt-2 max-w-lg">{t.intro}</span> : null}
                <Icon name="arrowRight" className="mt-4 size-5 transition-transform group-hover:translate-x-1" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function ChannelsSection({ eyebrow, title, items }: { eyebrow: string; title: string; items: (HomeLink & { text: string })[] }) {
  const inner = (m: HomeLink & { text: string }) => (
    <>
      <Icon name="store" className="text-coral-600 size-6" />
      <span className="font-display mt-4 text-lg font-semibold">{m.label}</span>
      <span className="text-ink-700 mt-2 text-[0.93rem]">{m.text}</span>
    </>
  );
  return (
    <section className="border-sand-300 bg-cream-50 border-y">
      <div className="container-page py-16 lg:py-24">
        <SectionHeading eyebrow={eyebrow} title={title} />
        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((m) => (
            <li key={m.label}>
              {m.href ? (
                <Link href={m.href} className="group border-sand-300 bg-cream-100 hover:border-ink-900 flex h-full flex-col rounded-[var(--radius-card)] border p-6 transition-colors">
                  {inner(m)}
                </Link>
              ) : (
                <div className="border-sand-300 bg-cream-100 flex h-full flex-col rounded-[var(--radius-card)] border p-6">{inner(m)}</div>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function ProcessSection({ eyebrow, title, steps }: { eyebrow: string; title: string; steps: { n: string; title: string; text: string }[] }) {
  return (
    <section className="bg-cream-200">
      <div className="container-page py-16 lg:py-24">
        <SectionHeading eyebrow={eyebrow} title={title} />
        <ol className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s) => (
            <li key={s.n} className="border-ink-900 border-t-2 pt-5">
              <span className="text-coral-700 font-display text-sm font-bold tracking-widest">{s.n}</span>
              <p className="font-display mt-2 text-xl font-semibold">{s.title}</p>
              <p className="text-ink-700 mt-2">{s.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function IncidentsSection({
  id,
  eyebrow,
  title,
  intro,
  items,
  formTitle,
  form,
  after,
}: {
  id: string;
  eyebrow: string;
  title: string;
  intro: string;
  items: HomeLink[];
  formTitle: string;
  form: ReactNode;
  /** Contenido opcional bajo la lista (p. ej. el teléfono en la portada inglesa). */
  after?: ReactNode;
}) {
  return (
    <section id={id} className="container-page scroll-mt-24 py-16 lg:py-24">
      <div className="grid gap-12 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <SectionHeading eyebrow={eyebrow} title={title} intro={intro} />
          <ul className="mt-8 grid gap-2">
            {items.map((s) => (
              <li key={s.label}>
                {s.href ? (
                  <Link href={s.href} className="group border-sand-300 hover:border-ink-900 flex items-center justify-between gap-4 border-b py-4 text-lg font-medium">
                    {s.label}
                    <Icon name="arrowRight" className="text-coral-600 size-5 shrink-0 transition-transform group-hover:translate-x-1" />
                  </Link>
                ) : (
                  <span className="border-sand-300 flex items-center gap-3 border-b py-4 text-lg font-medium">
                    <span aria-hidden="true" className="bg-coral-500 h-1.5 w-1.5 shrink-0 rounded-full" />
                    {s.label}
                  </span>
                )}
              </li>
            ))}
          </ul>
          {after}
        </div>
        <div className="lg:col-span-6">
          <p className="font-display mb-4 text-2xl font-semibold">{formTitle}</p>
          {form}
        </div>
      </div>
    </section>
  );
}

export function BackingSection({
  eyebrow,
  title,
  intro,
  cta,
  facts,
}: {
  eyebrow: string;
  title: string;
  intro: string;
  cta?: { label: string; href: string };
  facts: { k: string; v: string; wide?: boolean; href?: string; logo?: { src: string; width: number; height: number } }[];
}) {
  return (
    <section className="container-page py-16 lg:py-24">
      <div className="grid items-center gap-12 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <SectionHeading eyebrow={eyebrow} title={title} intro={intro} />
          {cta ? (
            <ButtonLink href={cta.href} variant="ghost" className="mt-8" icon="arrowRight">
              {cta.label}
            </ButtonLink>
          ) : null}
        </div>
        <div className="lg:col-span-6">
          <dl className="grid gap-4 sm:grid-cols-2">
            {facts.map(({ k, v, wide, href, logo }) => (
              <div key={k} className={`border-sand-300 bg-cream-50 rounded-[var(--radius-card)] border p-6 ${wide ? "sm:col-span-2" : ""}`}>
                <dt className="text-ink-500 text-sm">{k}</dt>
                {logo ? (
                  <dd className="mt-3">
                    {/* Logotipo de la empresa del grupo, enlazado a su web; el nombre va en el alt y debajo, como texto. */}
                    <a href={href} rel="noopener" className="inline-block" aria-label={v}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={logo.src} width={logo.width} height={logo.height} alt={v} loading="lazy" decoding="async" className="h-9 w-auto" />
                    </a>
                  </dd>
                ) : null}
                <dd className={`font-display ${logo ? "mt-2 text-[0.95rem]" : "mt-1 text-[1.05rem]"} font-semibold [overflow-wrap:anywhere]`}>
                  {/* Teléfono, correo y web del despacho se pueden pulsar: quien escribe al despacho llega desde aquí. */}
                  {href ? (
                    <a href={href} className="decoration-sand-500 hover:decoration-ink-900 underline underline-offset-4" {...(href.startsWith("http") ? { rel: "noopener" } : {})}>
                      {v}
                    </a>
                  ) : (
                    v
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}

export function FaqSection({ eyebrow, title, faqs }: { eyebrow: string; title: string; faqs: { q: string; a: string }[] }) {
  return (
    <section className="container-page grid gap-10 pb-8 lg:grid-cols-12">
      <div className="lg:col-span-4">
        <Eyebrow>{eyebrow}</Eyebrow>
        <h2 className="text-display-md font-bold">{title}</h2>
      </div>
      <div className="lg:col-span-8">
        <FaqList faqs={faqs} />
      </div>
    </section>
  );
}
