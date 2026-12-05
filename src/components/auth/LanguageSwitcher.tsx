"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { setLanguage } from "@/app/(plataforma)/actions";
import { authCopy } from "@/content/platform/auth-copy";
import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Selector de idioma (inglés y español). Formulario con una acción de servidor: funciona sin JavaScript. Vuelve a la
 * página de origen (ruta y consulta, validadas con safeNext en el servidor). `lang` en cada botón: el nombre del idioma
 * se lee en su propio idioma; `aria-pressed` marca el activo.
 */
export function LanguageSwitcher({ lang }: { lang: PlatformLang }) {
  const copy = authCopy(lang).common;
  const path = usePathname();
  const query = useSearchParams().toString();
  const next = `${path}${query ? `?${query}` : ""}`;
  const items: Array<{ code: PlatformLang; label: string }> = [
    { code: "en", label: copy.languageEn },
    { code: "es", label: copy.languageEs },
  ];
  return (
    <form action={setLanguage} data-testid="lang-switch" className="shrink-0">
      <input type="hidden" name="next" value={next} />
      <div role="group" aria-label={copy.languageLabel} className="border-sand-500 inline-flex rounded-full border text-sm">
        {items.map((i) => (
          <button
            key={i.code}
            type="submit"
            name="lang"
            value={i.code}
            lang={i.code}
            aria-pressed={i.code === lang}
            className={`min-h-11 min-w-11 px-2 font-medium first:rounded-l-full last:rounded-r-full min-[360px]:px-3 sm:px-3.5 ${i.code === lang ? "bg-ink-900 text-cream-50" : "text-ink-900 hover:bg-cream-200"}`}
          >
            {i.label}
          </button>
        ))}
      </div>
    </form>
  );
}
