"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";

export type LangLink = { code: string; label: string; href: string };

/**
 * Selector de idioma. Nunca redirige por IP ni por idioma del navegador (#40): solo enlaza.
 * `map` asocia cada ruta a sus equivalentes; si una ruta no tiene equivalente, se enlaza a la portada del idioma.
 */
export function LangSwitch({
  current,
  label,
  map,
  fallback,
  tone = "light",
}: {
  current: string;
  label: string;
  map: Record<string, Record<string, string>>;
  fallback: LangLink[];
  tone?: "light" | "dark";
}) {
  const path = usePathname() ?? "/";
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onClick = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("click", onClick);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onClick);
      window.removeEventListener("keydown", onKey);
    };
  }, []);
  const eq = map[path] ?? {};
  const links = fallback.map((l) => ({ ...l, href: eq[l.code] ?? l.href }));
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen(!open)}
        className={cn(
          "inline-flex min-h-11 items-center gap-1 rounded-pill px-2 text-[0.9rem] sm:gap-1.5 sm:px-3 font-semibold uppercase",
          tone === "dark" ? "text-cream-50 hover:bg-cream-50/10" : "text-ink-900 hover:bg-cream-200",
        )}
      >
        <Icon name="globe" className="size-4.5" />
        {current}
        <Icon name="chevronDown" className={cn("size-4 transition-transform", open && "rotate-180")} />
      </button>
      {open ? (
        <ul className="border-sand-300 bg-cream-50 absolute right-0 z-[60] mt-2 min-w-44 rounded-2xl border p-2 shadow-[var(--shadow-card)]">
          {links.map((l) => (
            <li key={l.code}>
              <a
                href={l.href}
                hrefLang={l.code}
                lang={l.code}
                aria-current={l.code === current.toLowerCase() ? "true" : undefined}
                className="text-ink-900 hover:bg-cream-200 flex items-center justify-between gap-4 rounded-xl px-3 py-2.5 text-[0.95rem]"
              >
                {l.label}
                <span className="text-ink-500 text-xs font-semibold uppercase">{l.code}</span>
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
