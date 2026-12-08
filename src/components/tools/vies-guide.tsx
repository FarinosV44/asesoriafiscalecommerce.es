import type { ViesText } from "@/lib/vies/text";

/**
 * «Cómo leer el resultado» bajo el formulario del comprobador de VIES: rellena la columna derecha de la página con los mismos
 * textos de estado que enseña el resultado (src/content/vies-es.ts y src/content/intl/vies-en.ts), sin afirmaciones nuevas.
 * Sin estado: se pinta dentro de ViesTool, que ya recibe los textos del idioma (el inglés no entra en las páginas españolas).
 */
export function ViesGuide({ t }: { t: ViesText }) {
  const items = [
    { key: "valid", tone: "bg-coral-600 text-cream-50", title: t.states.valid.title, text: t.states.valid.text },
    { key: "invalid", tone: "bg-ink-900 text-cream-50", title: t.states.invalid.title, text: t.states.invalid.text },
    { key: "unavailable", tone: "bg-sand-300 text-ink-900", title: t.states.unavailable.title, text: `${t.states.unavailable.text} ${t.states.unavailable.retry}` },
  ];
  return (
    <section className="mt-8 print:hidden" aria-labelledby="vies-guide-title">
      <h2 id="vies-guide-title" className="font-display text-xl font-semibold">
        {t.guideTitle}
      </h2>
      <ul className="mt-4 grid gap-4 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
        {items.map((i) => (
          <li key={i.key} className="border-sand-300 flex flex-col gap-3 rounded-[1.25rem] border bg-white/60 p-5">
            <span className={`rounded-pill inline-block self-start px-3 py-1 text-xs font-semibold ${i.tone}`}>{i.title}</span>
            <p className="text-ink-700 text-[0.95rem] leading-relaxed [overflow-wrap:anywhere]">{i.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
