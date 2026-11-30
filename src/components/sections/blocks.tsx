import Link from "next/link";
import { longestWord } from "@/lib/fit-words";
import type { ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { ButtonLink } from "@/components/ui/button";
import { site } from "@/content/site";

export function Eyebrow({ children, tone = "light" }: { children: ReactNode; tone?: "light" | "dark" }) {
  return (
    <p className={`eyebrow mb-5 flex items-start gap-2 text-[0.8rem] leading-snug font-semibold tracking-[0.14em] uppercase ${typeof children === "string" && longestWord(children) > 22 ? "max-sm:text-[0.7rem] max-sm:tracking-[0.08em] max-[360px]:tracking-[0.02em]" : ""} ${tone === "dark" ? "text-coral-500" : "text-coral-700"}`}>
      <span aria-hidden="true" className="bg-coral-500 mt-[0.6em] h-px w-6 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

export function SectionHeading({ eyebrow, title, intro, tone }: { eyebrow?: string; title: ReactNode; intro?: ReactNode; tone?: "light" | "dark" }) {
  return (
    <div className="max-w-3xl">
      {eyebrow ? <Eyebrow tone={tone}>{eyebrow}</Eyebrow> : null}
      <h2 className="text-display-lg font-bold">{title}</h2>
      {intro ? <p className={`mt-5 text-lg leading-relaxed ${tone === "dark" ? "text-cream-200" : "text-ink-700"}`}>{intro}</p> : null}
    </div>
  );
}

export function Breadcrumbs({ items, label = "Migas de pan" }: { items: { name: string; path: string }[]; label?: string }) {
  return (
    <nav aria-label={label} className="text-ink-500 text-sm">
      <ol className="flex flex-wrap items-center gap-1.5">
        {items.map((it, i) => (
          <li key={it.path} className="inline-flex items-center gap-1.5">
            {i > 0 ? <Icon name="chevronRight" className="size-3.5" /> : null}
            {i === items.length - 1 ? (
              <span aria-current="page" className="text-ink-700">{it.name}</span>
            ) : (
              <Link href={it.path} className="hover:text-ink-900 underline-offset-4 hover:underline">{it.name}</Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function FaqList({ faqs }: { faqs: { q: string; a: string }[] }) {
  return (
    <div className="divide-sand-300 border-sand-300 divide-y border-y">
      {faqs.map((f) => (
        <details key={f.q} className="group py-5">
          <summary className="font-display flex cursor-pointer list-none items-start justify-between gap-6 text-lg font-semibold">
            {f.q}
            <span className="bg-cream-200 group-open:bg-coral-500 mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full transition-colors">
              <Icon name="chevronDown" className="size-4 transition-transform group-open:rotate-180" />
            </span>
          </summary>
          <p className="text-ink-700 mt-3 max-w-3xl leading-relaxed">{f.a}</p>
        </details>
      ))}
    </div>
  );
}

export function SourceList({
  sources,
  updatedAt,
  title = "Fuentes oficiales",
  updatedLabel = "Actualizado el",
  locale = "es-ES",
}: {
  sources: { label: string; url: string }[];
  updatedAt?: string;
  title?: string;
  updatedLabel?: string;
  locale?: string;
}) {
  return (
    <aside className="border-sand-300 rounded-[var(--radius-card)] border p-6">
      <p className="font-display font-semibold">{title}</p>
      <ul className="mt-3 grid gap-2 text-[0.93rem]">
        {sources.map((s) => (
          <li key={s.url}>
            <a href={s.url} rel="noopener noreferrer" target="_blank" className="text-ink-700 hover:text-coral-700 inline-flex items-start gap-1.5 underline-offset-4 hover:underline">
              {s.label}
              <Icon name="external" className="mt-1 size-3.5 shrink-0" />
            </a>
          </li>
        ))}
      </ul>
      {updatedAt ? (
        <p className="text-ink-500 mt-4 text-sm">
          {updatedLabel}{" "}
          <time dateTime={updatedAt}>{new Date(updatedAt).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" })}</time>
        </p>
      ) : null}
    </aside>
  );
}

export function CtaBand({
  title,
  text,
  href = "/presupuesto/",
  cta = "Pedir presupuesto",
  orCall = "o llama al",
}: {
  title: string;
  text: string;
  href?: string;
  cta?: string;
  orCall?: string;
}) {
  return (
    <section className="container-page py-16 lg:py-20">
      <div className="bg-ink-900 text-cream-50 relative overflow-hidden rounded-[2rem] px-6 py-12 sm:px-12 lg:px-16 lg:py-16">
        <div aria-hidden="true" className="bg-coral-500 absolute top-0 left-6 h-1.5 w-24 rounded-b-full sm:left-12 lg:left-16" />
        <div className="grid items-end gap-8 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <h2 className="text-display-md font-bold">{title}</h2>
            <p className="text-cream-200 mt-4 max-w-2xl text-lg">{text}</p>
          </div>
          <div className="flex flex-col gap-3 lg:col-span-4 lg:items-end">
            <ButtonLink href={href} size="lg" icon="arrowRight">{cta}</ButtonLink>
            <a href={site.phoneHref} className="text-cream-50 inline-flex items-center gap-2 font-semibold hover:underline">
              <Icon name="phone" className="text-coral-500 size-4.5" />
              {orCall} {site.phone}
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
