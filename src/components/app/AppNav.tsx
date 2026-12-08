"use client";

import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Logo } from "@/components/brand/logo";
import { appCopy } from "@/content/platform/app-copy";
import type { PlatformLang } from "@/lib/platform-lang";
import { APP_NAV, currentNavLabel, isNavActive, navByGroup, visibleNav, type AppNavItem, type NavContext } from "./nav-config";
import { AppLink } from "./ui/app-link";
import { AppIcon } from "./ui/icons";

function NavList({ items, pathname, lang, labelledBy, ctx }: { items: readonly AppNavItem[]; pathname: string; lang: PlatformLang; labelledBy?: string; ctx?: NavContext }) {
  const all = visibleNav(APP_NAV, ctx);
  return (
    <ul className="space-y-0.5" aria-labelledby={labelledBy}>
      {items.map((n) => {
        const active = isNavActive(n, pathname, all);
        return (
          <li key={n.id}>
            <AppLink
              href={n.href}
              aria-current={active ? "page" : undefined}
              data-nav={n.id}
              className={`group focus-visible:outline-coral-600 relative flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${active ? "bg-coral-50 text-ink-900" : "text-ink-700 hover:bg-cream-100 hover:text-ink-900"}`}
            >
              {active && <span aria-hidden className="bg-coral-500 absolute top-2 bottom-2 -left-3 w-1 rounded-r-full" />}
              <AppIcon name={n.icon} className={`size-5 transition-colors ${active ? "text-coral-600" : "text-ink-500 group-hover:text-ink-700"}`} strokeWidth={active ? 2.1 : 1.8} />
              <span className="min-w-0">{n.label[lang]}</span>
            </AppLink>
          </li>
        );
      })}
    </ul>
  );
}

/** Menú del área privada con la entrada activa marcada (aria-current). Se alimenta de nav-config.ts. */
export function AppNav({ lang, ctx }: { lang: PlatformLang; ctx?: NavContext }) {
  const pathname = usePathname() ?? "/app/";
  const copy = appCopy(lang).shell;
  const groups = navByGroup(APP_NAV, ctx);
  // AppNav se pinta dos veces (barra lateral y panel móvil): los ids de los títulos de grupo no pueden repetirse.
  const uid = useId();
  // El menú de la barra lateral tiene su propio desplazamiento (la cuenta queda fija al pie): con poca altura, la entrada activa no
  // puede quedarse fuera de la vista. Se centra en su caja al montar y al cambiar de ruta; si ya se ve, no se mueve nada.
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const active = nav.current?.querySelector<HTMLElement>('[aria-current="page"]');
    const box = active?.closest<HTMLElement>(".overflow-y-auto");
    if (!active || !box) return;
    const a = active.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    if (b.height > 0 && (a.bottom > b.bottom - 32 || a.top < b.top)) box.scrollTop += a.top - b.top - (b.height - a.height) / 2;
  }, [pathname]);
  return (
    <nav ref={nav} aria-label={copy.mainNav} className="space-y-6">
      {groups.map(({ group, items }) => (
        <div key={group.id}>
          {group.label && (
            <p className="text-ink-500 mb-1.5 px-3 text-xs font-semibold tracking-[0.1em] uppercase" id={`${uid}-group-${group.id}`}>
              {group.label[lang]}
            </p>
          )}
          <NavList items={items} pathname={pathname} lang={lang} ctx={ctx} labelledBy={group.label ? `${uid}-group-${group.id}` : undefined} />
        </div>
      ))}
    </nav>
  );
}

const FOCUSABLE = "a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex='-1'])";

/**
 * Menú móvil: botón con la sección actual que abre un panel a pantalla completa. Esc lo cierra y devuelve el foco al botón; el
 * foco con Tab no sale del panel. El contenido (menú, cuenta, idioma) llega como `children`. El panel es `fixed` y ningún
 * ancestro tiene filtro, transformación ni `backdrop-filter` (con alguno, `fixed` se mediría contra él y el panel se abriría sin
 * altura, D-060).
 */
export function MobileMenu({ lang, children, ctx }: { lang: PlatformLang; children: ReactNode; ctx?: NavContext }) {
  const pathname = usePathname() ?? "/app/";
  const copy = appCopy(lang).shell;
  // El menú queda abierto solo en la ruta donde se abrió: al navegar (el layout no se vuelve a montar) se cierra solo.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === pathname;
  // Se navega desde el panel: al cerrarse, el foco no puede quedarse en un enlace que desaparece (iría al <body>).
  const focusMain = useRef(false);
  const button = useRef<HTMLButtonElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (open || !focusMain.current) return;
    focusMain.current = false;
    document.getElementById("contenido")?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenAt(null);
        button.current?.focus();
        return;
      }
      if (e.key !== "Tab") return;
      const panel = document.getElementById(panelId);
      const items = panel ? Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)) : [];
      if (items.length === 0) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const outside = !panel!.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === first || outside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || outside)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    const html = document.documentElement;
    const prev = { body: document.body.style.overflow, html: html.style.overflow, overscroll: html.style.overscrollBehavior };
    document.body.style.overflow = "hidden";
    html.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";
    closeBtn.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev.body;
      html.style.overflow = prev.html;
      html.style.overscrollBehavior = prev.overscroll;
    };
  }, [open, panelId]);

  // WCAG 2.5.3: el nombre accesible contiene el texto visible (la sección actual, o «Cerrar»).
  const label = currentNavLabel(pathname, lang, copy.menu, visibleNav(APP_NAV, ctx));
  const toggle = "border-sand-500 bg-cream-50 text-ink-900 hover:bg-cream-200 inline-flex min-h-11 items-center gap-2 rounded-full border px-3.5 font-semibold";
  return (
    <div className="min-w-0 lg:hidden">
      <button ref={button} type="button" aria-expanded={open} aria-controls={open ? panelId : undefined} aria-label={open ? copy.closeMenu : `${copy.openMenu}: ${label}`} onClick={() => setOpenAt(open ? null : pathname)} className={toggle} data-testid="mobile-menu-button">
        <AppIcon name={open ? "close" : "menu"} className="size-5" />
        <span className="max-w-[16rem] leading-snug max-sm:hidden sm:max-w-none">
          {open ? copy.closeMenu : label}
        </span>
      </button>
      {open && (
        <div id={panelId} role="dialog" aria-modal="true" aria-label={copy.menu} data-testid="mobile-menu" className="bg-cream-50 fixed inset-0 z-50 flex flex-col">
          <div className="border-sand-300 flex h-16 shrink-0 items-center justify-between gap-3 border-b px-4">
            <a href={lang === "en" ? "/en/" : "/"} aria-label={copy.homeLink} className="rounded-md">
              <Logo className="h-8" />
            </a>
            <button
              ref={closeBtn}
              type="button"
              onClick={() => {
                setOpenAt(null);
                button.current?.focus();
              }}
              className={toggle}
            >
              <AppIcon name="close" className="size-5" />
              <span>{copy.closeMenu}</span>
            </button>
          </div>
          <div
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 pb-8"
            onClick={(e) => {
              if (!(e.target instanceof Element) || !e.target.closest("a[href]")) return;
              focusMain.current = true;
              setOpenAt(null);
            }}
          >
            {children}
          </div>
        </div>
      )}
    </div>
  );
}
