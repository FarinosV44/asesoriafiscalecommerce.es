"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Logo } from "@/components/brand/logo";
import { ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { site } from "@/content/site";
import { cn } from "@/lib/cn";
import { LangSwitch, type LangLink } from "./lang-switch";

type Item = { label: string; href: string; priority: "P0" | "P1" };

export function IntlHeader({
  locale,
  items,
  menuLabel,
  quoteLabel,
  homeLabel,
  langLabel,
  langMap,
  langLinks,
}: {
  locale: string;
  items: Item[];
  menuLabel: string;
  quoteLabel: string;
  homeLabel: string;
  langLabel: string;
  langMap: Record<string, Record<string, string>>;
  langLinks: LangLink[];
}) {
  const [open, setOpen] = useState(false);
  const [mobile, setMobile] = useState(false);
  const ref = useRef<HTMLElement>(null);
  const path = usePathname();
  useEffect(() => {
    setOpen(false);
    setMobile(false);
  }, [path]);
  useEffect(() => {
    const onClick = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && (setOpen(false), setMobile(false));
    document.addEventListener("click", onClick);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onClick);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <header ref={ref} className="bg-cream-100/95 border-sand-300 sticky top-0 z-50 border-b backdrop-blur">
      <div className="container-page flex h-16 items-center justify-between gap-2 sm:gap-4 lg:h-[4.75rem]">
        <Link href={`/${locale}/`} className="shrink-0 rounded-md" aria-label={`European Commerce Compliance, ${homeLabel}`}>
          <Logo className="h-7 min-[360px]:h-8 lg:h-10" />
        </Link>
        <nav aria-label={menuLabel} className="hidden lg:block">
          <button
            type="button"
            aria-expanded={open}
            aria-controls="intl-menu"
            onClick={() => setOpen(!open)}
            className={cn("text-ink-900 hover:bg-cream-200 inline-flex min-h-11 items-center gap-1 rounded-pill px-3 text-[0.95rem] font-medium whitespace-nowrap", open && "bg-cream-200")}
          >
            {menuLabel}
            <Icon name="chevronDown" className={cn("size-4 transition-transform", open && "rotate-180")} />
          </button>
        </nav>
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <a href={site.phoneHref} className="text-ink-900 hidden items-center gap-2 px-2 text-[0.95rem] font-semibold whitespace-nowrap xl:inline-flex">
            <Icon name="phone" className="text-coral-600 size-4.5" />
            {site.phone}
          </a>
          <LangSwitch current={locale.toUpperCase()} label={langLabel} map={langMap} fallback={langLinks} />
          <div className="hidden sm:block">
            <ButtonLink href="#quote" variant="secondary" icon="arrowRight" className="whitespace-nowrap">
              {quoteLabel}
            </ButtonLink>
          </div>
          <button
            type="button"
            className="ring-sand-500 inline-flex size-11 items-center justify-center rounded-full ring-1 ring-inset lg:hidden"
            aria-expanded={mobile}
            aria-controls="intl-mobile"
            aria-label={menuLabel}
            onClick={() => setMobile(!mobile)}
          >
            <Icon name={mobile ? "close" : "menu"} />
          </button>
        </div>
      </div>
      {open ? (
        <div id="intl-menu" className="border-sand-300 bg-cream-50 absolute inset-x-0 top-full hidden border-b shadow-[0_24px_48px_-24px_rgb(12_27_51/0.25)] lg:block">
          <ul className="container-page grid grid-cols-2 gap-x-10 gap-y-1 py-8 xl:grid-cols-3">
            {items.map((it) => (
              <li key={it.href}>
                <Link href={it.href} className="group text-ink-900 hover:text-coral-700 flex items-center justify-between gap-2 rounded-lg py-2.5 text-[0.98rem] font-medium">
                  {it.label}
                  <Icon name="arrowRight" className="size-4 opacity-0 transition-opacity group-hover:opacity-100" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div id="intl-mobile" hidden={!mobile} className="bg-cream-100 fixed inset-x-0 top-16 bottom-0 overflow-y-auto lg:hidden">
        <nav aria-label={menuLabel} className="container-page py-6">
          <ul>
            {items.map((it) => (
              <li key={it.href}>
                <Link href={it.href} className="border-sand-300 font-display flex min-h-14 items-center border-b text-lg font-semibold">
                  {it.label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-8 grid gap-3">
            <ButtonLink href="#quote" size="lg" icon="arrowRight" onClick={() => setMobile(false)}>
              {quoteLabel}
            </ButtonLink>
            <ButtonLink href={site.phoneHref} size="lg" variant="ghost">
              {site.phone}
            </ButtonLink>
          </div>
        </nav>
      </div>
    </header>
  );
}
