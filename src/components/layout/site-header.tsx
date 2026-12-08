"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Logo } from "@/components/brand/logo";
import { ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { site } from "@/content/site";
import { cn } from "@/lib/cn";
import type { NavItem, NavMenu } from "./nav-model";
import { LangSwitch, type LangLink } from "@/components/intl/lang-switch";
import { esAccountCopy, type AccountCopy } from "./account-copy";
import { HeaderAccount, MobileHeaderAccount } from "./header-account";

const linkClass =
  "inline-flex min-h-11 shrink-0 items-center gap-1 whitespace-nowrap rounded-pill px-2 text-[0.93rem] font-medium text-ink-900 transition-colors hover:bg-cream-200";

/** Textos y destinos de la cabecera. Por defecto, los españoles; la versión inglesa pasa los suyos (D-083). */
export type HeaderCopy = {
  homeHref: string;
  homeLabel: string;
  navLabel: string;
  mobileNavLabel: string;
  openMenu: string;
  closeMenu: string;
  langLabel: string;
  langCurrent: string;
  login: string;
  loginHref: string;
  signup: string;
  signupHref: string;
  quote: string;
  quoteHref: string;
  call: string;
  /** Cabecera con sesión: «Ir a mi panel», plan y menú de cuenta (sustituyen a Acceder y Crear cuenta). */
  account: AccountCopy;
};

export const esHeaderCopy: HeaderCopy = {
  homeHref: "/",
  homeLabel: "European Commerce Compliance, inicio",
  navLabel: "Principal",
  mobileNavLabel: "Menú móvil",
  openMenu: "Abrir menú",
  closeMenu: "Cerrar menú",
  langLabel: "Idioma",
  langCurrent: "ES",
  login: "Acceder",
  loginHref: "/acceso/",
  signup: "Crear cuenta gratis",
  signupHref: "/registro/",
  quote: "Pedir presupuesto",
  quoteHref: "/presupuesto/",
  call: "Llamar al",
  account: esAccountCopy,
};

export function SiteHeader({
  menus,
  links,
  langMap,
  langLinks,
  platformLive = false,
  copy = esHeaderCopy,
}: {
  menus: NavMenu[];
  links: NavItem[];
  /** Selector de idioma (#40): enlaza a la versión equivalente si existe; si no, a la portada de ese idioma. */
  langMap?: Record<string, Record<string, string>>;
  langLinks?: LangLink[];
  /** Plataforma abierta y con alta (src/lib/platform.ts): muestra «Acceder» y «Crear cuenta gratis». Llega del layout (servidor). */
  platformLive?: boolean;
  copy?: HeaderCopy;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const [mobile, setMobile] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const ref = useRef<HTMLElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    setOpen(null);
    setMobile(false);
  }, [pathname]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && (setOpen(null), setMobile(false));
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(null);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
    };
  }, []);

  useEffect(() => {
    document.body.style.overflow = mobile ? "hidden" : "";
  }, [mobile]);

  return (
    <header
      ref={ref}
      className={cn(
        "sticky top-0 z-50 border-b transition-[background-color,border-color] duration-300",
        // Con el menú móvil abierto, sin backdrop-blur: el filtro convierte la cabecera en el bloque contenedor del
        // panel `fixed` y lo dejaba con altura 0 (pantalla bloqueada en móvil, 05/12/2026).
        mobile
          ? "bg-cream-100 border-sand-300"
          : scrolled || open !== null
            ? "bg-cream-100/95 border-sand-300 backdrop-blur"
            : "border-transparent bg-cream-100",
      )}
    >
      {/* Cabecera algo más ancha que el contenido para que menú, idioma y presupuesto quepan en una línea (D-036). */}
      <div className="container-page flex h-16 items-center justify-between gap-2 sm:gap-4 lg:h-[4.75rem] xl:max-w-[84rem]">
        <Link href={copy.homeHref} className="shrink-0 rounded-md" aria-label={copy.homeLabel}>
          <Logo className="h-7 min-[360px]:h-8 lg:h-10" />
        </Link>

        <nav aria-label={copy.navLabel} className="hidden xl:block">
          <ul className="flex items-center gap-0.5">
            {menus.map((m, i) => (
              <li key={m.label} className="shrink-0">
                <button
                  type="button"
                  className={cn(linkClass, open === i && "bg-cream-200")}
                  aria-expanded={open === i}
                  aria-controls={`mega-${i}`}
                  onClick={() => setOpen(open === i ? null : i)}
                >
                  {m.label}
                  <Icon name="chevronDown" className={cn("size-4 transition-transform", open === i && "rotate-180")} />
                </button>
              </li>
            ))}
            {links.map((l, i) => (
              // El contenedor no pasa de 84rem, así que caben dos enlaces: «Tarifas» siempre y «Blog» desde 1360 px.
              // «Quiénes somos» queda en el menú móvil y en el pie. Con la plataforma abierta, el hueco de «Blog» es para «Acceder».
              <li key={l.href} className={cn("shrink-0", i === 1 && (platformLive ? "hidden" : "hidden min-[1360px]:block"), i > 1 && "hidden")}>
                <Link href={l.href} className={linkClass}>
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          {langMap && langLinks ? <LangSwitch current={copy.langCurrent} label={copy.langLabel} map={langMap} fallback={langLinks} /> : null}
          {platformLive ? (
            // Con sesión (se detecta tras cargar: la página es estática), «Ir a mi panel», el plan y el avatar sustituyen a Acceder y Crear cuenta.
            <HeaderAccount
              copy={copy.account}
              signedOut={
                <>
                  {/* Con la plataforma abierta, «Acceder» ocupa el hueco de «Blog» (desde 1360 px); por debajo, en el menú móvil. */}
                  <span className="hidden min-[1360px]:block">
                    <Link href={copy.loginHref} className={linkClass}>
                      {copy.login}
                    </Link>
                  </span>
                  <div className="hidden sm:block">
                    <ButtonLink href={copy.signupHref} className="whitespace-nowrap">
                      {copy.signup}
                    </ButtonLink>
                  </div>
                </>
              }
            />
          ) : null}
          {/* Abierta: con la barra de menús completa (xl; el contenedor no pasa de 84rem) solo cabe «Crear cuenta gratis»; el presupuesto sigue en tableta, en el menú móvil y en cada página. */}
          <div className={cn("hidden", platformLive ? "lg:max-xl:block" : "sm:block")}>
            <ButtonLink href={copy.quoteHref} variant="secondary" icon="arrowRight" className="whitespace-nowrap">
              {copy.quote}
            </ButtonLink>
          </div>
          <button
            type="button"
            className="ring-sand-500 inline-flex size-11 items-center justify-center rounded-full ring-1 ring-inset xl:hidden"
            aria-expanded={mobile}
            aria-controls="mobile-menu"
            aria-label={mobile ? copy.closeMenu : copy.openMenu}
            onClick={() => setMobile(!mobile)}
          >
            <Icon name={mobile ? "close" : "menu"} />
          </button>
        </div>
      </div>

      {menus.map((m, i) =>
        open !== i ? null : (
        <div
          key={m.label}
          id={`mega-${i}`}
          className="border-sand-300 bg-cream-50 absolute inset-x-0 top-full hidden border-b shadow-[0_24px_48px_-24px_rgb(27_21_18/0.25)] xl:block"
        >
          <div className="container-page grid grid-cols-12 gap-8 py-9">
            <div className={cn("grid gap-8", m.feature ? "col-span-8 grid-cols-3" : "col-span-12 grid-cols-4")}>
              {m.groups.map((g) => (
                <div key={g.title} className={!m.feature ? "col-span-4" : undefined}>
                  <p className="text-ink-500 mb-3 text-xs font-semibold tracking-[0.14em] uppercase">{g.title}</p>
                  <ul className={cn("grid gap-1", !m.feature && g.items.length > 4 && "grid-cols-3 gap-x-8")}>
                    {g.items.map((it) => (
                      <li key={it.href}>
                        <Link
                          href={it.href}
                          className="group text-ink-900 hover:text-coral-700 flex items-center justify-between gap-2 rounded-lg py-2 text-[0.98rem] font-medium"
                        >
                          {it.label}
                          <Icon name="arrowRight" className="size-4 opacity-0 transition-opacity group-hover:opacity-100" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            {m.feature ? (
              <div className="bg-ink-900 text-cream-50 col-span-4 rounded-[var(--radius-card)] p-7">
                <p className="font-display text-2xl leading-tight font-semibold">{m.feature.title}</p>
                <p className="text-cream-200 mt-3">{m.feature.text}</p>
                <ButtonLink href={m.feature.href} className="mt-6" icon="arrowRight">
                  {m.feature.cta}
                </ButtonLink>
              </div>
            ) : null}
          </div>
        </div>
        ),
      )}

      <div id="mobile-menu" hidden={!mobile} className="bg-cream-100 fixed inset-x-0 top-16 bottom-0 overflow-y-auto xl:hidden">
        <nav aria-label={copy.mobileNavLabel} className="container-page py-6">
          {menus.map((m) => (
            <details key={m.label} className="border-sand-300 group border-b">
              <summary className="font-display flex min-h-14 cursor-pointer list-none items-center justify-between text-xl font-semibold">
                {m.label}
                <Icon name="chevronDown" className="size-5 transition-transform group-open:rotate-180" />
              </summary>
              <ul className="pb-4">
                {m.groups.flatMap((g) => g.items).map((it) => (
                  <li key={it.href}>
                    <Link href={it.href} className="text-ink-700 block py-2.5">
                      {it.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          ))}
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="border-sand-300 font-display flex min-h-14 items-center border-b text-xl font-semibold">
              {l.label}
            </Link>
          ))}
          <div className="mt-8 grid gap-3">
            {platformLive ? (
              <MobileHeaderAccount
                copy={copy.account}
                signedOut={
                  <div className="grid gap-3">
                    <ButtonLink href={copy.signupHref} size="lg">
                      {copy.signup}
                    </ButtonLink>
                    <ButtonLink href={copy.loginHref} size="lg" variant="ghost">
                      {copy.login}
                    </ButtonLink>
                  </div>
                }
              />
            ) : null}
            <ButtonLink href={copy.quoteHref} size="lg" variant={platformLive ? "secondary" : "primary"} icon="arrowRight">
              {copy.quote}
            </ButtonLink>
            <ButtonLink href={site.phoneHref} size="lg" variant="ghost">
              {copy.call} {site.phone}
            </ButtonLink>
          </div>
        </nav>
      </div>
    </header>
  );
}
