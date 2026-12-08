"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { setLanguage } from "@/app/(plataforma)/actions";
import { Icon } from "@/components/ui/icon";
import { authCopy } from "@/content/platform/auth-copy";
import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Selector de idioma (inglés y español). Formulario con una acción de servidor: funciona sin JavaScript. Vuelve a la
 * página de origen (ruta y consulta, validadas con safeNext en el servidor). `lang` en cada botón: el nombre del idioma
 * se lee en su propio idioma; `aria-pressed` marca el activo.
 */
export function LanguageSwitcher({ lang, variant = "segmented" }: { lang: PlatformLang; variant?: "segmented" | "compact" }) {
  const copy = authCopy(lang).common;
  const path = usePathname();
  const query = useSearchParams().toString();
  const next = `${path}${query ? `?${query}` : ""}`;
  const items: Array<{ code: PlatformLang; label: string }> = [
    { code: "en", label: copy.languageEn },
    { code: "es", label: copy.languageEs },
  ];
  if (variant === "compact") {
    // Un solo botón discreto (globo y nombre del OTRO idioma, en su propio idioma) para el pie del menú: con dos idiomas, un menú sobra.
    const other = items.find((i) => i.code !== lang)!;
    return (
      <form action={setLanguage} data-testid="lang-switch" className="shrink-0">
        <input type="hidden" name="next" value={next} />
        <button
          type="submit"
          name="lang"
          value={other.code}
          lang={other.code}
          className="text-ink-700 hover:bg-cream-200 hover:text-ink-900 focus-visible:outline-coral-600 inline-flex min-h-10 items-center gap-2 rounded-lg px-2.5 text-[0.9375rem] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:min-h-11"
        >
          <Icon name="globe" className="text-ink-500 size-[1.125rem] shrink-0" />
          {other.label}
        </button>
      </form>
    );
  }
  return (
    <form action={setLanguage} data-testid="lang-switch" className="shrink-0">
      <input type="hidden" name="next" value={next} />
      {/* Selector segmentado: carril claro y la opción activa como pastilla blanca elevada (07/12/2026, a petición del propietario). */}
      <div role="group" aria-label={copy.languageLabel} className="bg-cream-200 ring-sand-300 inline-flex gap-1 rounded-full p-1 text-sm ring-1 ring-inset">
        {items.map((i) => (
          <button
            key={i.code}
            type="submit"
            name="lang"
            value={i.code}
            lang={i.code}
            aria-pressed={i.code === lang}
            className={`inline-flex min-h-10 min-w-11 items-center justify-center rounded-full px-3 font-medium transition-colors sm:px-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral-600 ${i.code === lang ? "text-ink-900 bg-white shadow-[0_1px_3px_rgb(27_21_18/0.18)]" : "text-ink-700 hover:text-ink-900 hover:bg-cream-50/70"}`}
          >
            {i.label}
          </button>
        ))}
      </div>
    </form>
  );
}
