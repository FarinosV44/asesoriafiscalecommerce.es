"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { buttonClasses } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { situations } from "@/content/situations";

/**
 * «¿Cuál es tu situación?»: radios nativos (se recorren con las flechas) y un panel por perfil. Todos los paneles van en
 * el HTML y los no elegidos quedan ocultos, así que el contenido se rastrea y funciona sin JavaScript (se ve el primero).
 * Los nombres de las herramientas llegan del servidor para no meter el catálogo entero en el paquete del navegador.
 */
export function SituationExplorer({ tools }: { tools: Record<string, string> }) {
  const group = useId();
  const [selected, setSelected] = useState<string>(situations[0].id);
  const current = situations.find((s) => s.id === selected) ?? situations[0];

  return (
    <div>
      <fieldset>
        <legend className="sr-only">Elige el perfil que más se parece al de tu empresa</legend>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {situations.map((s) => {
            const checked = selected === s.id;
            return (
              <label
                key={s.id}
                className={`relative flex cursor-pointer flex-col rounded-card border p-4 transition-colors has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink-900 sm:p-5 ${
                  checked ? "border-ink-900 bg-paper-50 shadow-[inset_0_3px_0_var(--color-copper-500)]" : "border-sand-300 bg-paper-100 hover:border-ink-500"
                }`}
              >
                <input
                  type="radio"
                  name={group}
                  value={s.id}
                  checked={checked}
                  onChange={() => setSelected(s.id)}
                  className="sr-only"
                  aria-describedby={`${group}-${s.id}-d`}
                />
                <span className="flex items-start justify-between gap-3">
                  <span className="font-display text-ink-900 text-lg leading-snug font-semibold">{s.label}</span>
                  <span
                    aria-hidden="true"
                    className={`mt-1 grid size-5 shrink-0 place-items-center rounded-full border ${checked ? "border-ink-900 bg-ink-900 text-paper-50" : "border-sand-500 bg-paper-50"}`}
                  >
                    {checked ? <Icon name="check" className="size-3.5" /> : null}
                  </span>
                </span>
                <span id={`${group}-${s.id}-d`} className="text-ink-700 mt-1.5 text-[0.93rem] leading-snug">
                  {s.summary}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <p role="status" className="sr-only">
        Mostrando: {current.label}
      </p>

      <div className="mt-6">
        {situations.map((s) => (
          <section
            key={s.id}
            hidden={selected !== s.id}
            aria-labelledby={`${group}-${s.id}-h`}
            data-testid={`situacion-${s.id}`}
            className="border-sand-300 bg-paper-50 overflow-hidden rounded-card border"
          >
            <div className="border-sand-300 border-b px-5 py-5 sm:px-8 sm:py-6">
              <h3 id={`${group}-${s.id}-h`} className="font-display text-ink-900 max-w-3xl text-2xl leading-snug font-semibold sm:text-[1.75rem]">
                {s.headline}
              </h3>
            </div>
            <div className="grid gap-8 p-5 sm:p-8 lg:grid-cols-[1.6fr_1fr] lg:gap-12">
              <div>
                <h4 className="text-ink-500 font-sans text-sm font-semibold">Lo que suele tocar</h4>
                <ul className="divide-sand-300 mt-2 divide-y">
                  {s.tasks.map((t) => (
                    <li key={t.title}>
                      <Link href={t.href} className="group grid grid-cols-[1fr_auto] items-start gap-4 py-4">
                        <span>
                          <span className="text-ink-900 group-hover:text-copper-700 block font-semibold underline-offset-4 group-hover:underline">{t.title}</span>
                          <span className="text-ink-700 mt-0.5 block text-[0.95rem]">{t.detail}</span>
                        </span>
                        <Icon name="arrowRight" className="text-copper-600 mt-1 size-4.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="flex flex-col">
                <h4 className="text-ink-500 font-sans text-sm font-semibold">Compruébalo gratis</h4>
                <ul className="mt-3 grid gap-2">
                  {s.toolSlugs.map((slug) =>
                    tools[slug] ? (
                      <li key={slug}>
                        <Link
                          href={`/herramientas/${slug}/`}
                          className="group border-sand-300 bg-paper-100 hover:border-ink-900 flex items-center justify-between gap-3 rounded-control border px-4 py-3 font-medium transition-colors"
                        >
                          {tools[slug]}
                          <Icon name="arrowRight" className="text-copper-600 size-4 shrink-0" />
                        </Link>
                      </li>
                    ) : null,
                  )}
                </ul>
                <p className="text-ink-500 mt-4 text-sm">Orientación general y sin registro. Cada caso lo revisamos antes de presupuestar.</p>
                <Link href={s.quoteHref} className={buttonClasses({ variant: "secondary", className: "mt-5 self-start" })}>
                  Pedir presupuesto para este caso
                </Link>
              </div>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
