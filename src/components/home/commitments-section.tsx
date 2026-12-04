import { SectionHeading } from "@/components/sections/blocks";
import { commitments } from "@/content/commitments";

const heading = {
  es: { eyebrow: "Compromisos", title: "Lo que nunca hacemos" },
  en: { eyebrow: "Our commitments", title: "What we never do" },
} as const;

/** «Lo que nunca hacemos» (src/content/commitments.ts), con el mismo estilo que las tarjetas de modalidades. */
export function CommitmentsSection({ locale = "es" }: { locale?: "es" | "en" }) {
  const h = heading[locale];
  return (
    <section className="container-page py-16 lg:py-24">
      <SectionHeading eyebrow={h.eyebrow} title={h.title} />
      <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {commitments[locale].map((c) => (
          <li key={c.title} className="border-sand-300 bg-cream-50 rounded-[var(--radius-card)] border p-6">
            <h3 className="font-display text-lg font-semibold">{c.title}</h3>
            <p className="text-ink-700 mt-2 text-[0.95rem]">{c.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
