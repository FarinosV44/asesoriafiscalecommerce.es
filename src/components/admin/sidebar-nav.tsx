"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Mark } from "@/components/brand/logo";
import { Icon, type IconName } from "@/components/ui/icon";
import { cn } from "@/lib/cn";

export type NavGroup = {
  id: string;
  label: string;
  items: { id: string; label: string; href: string; icon: IconName }[];
};

const COLLAPSED_KEY = "ecc:admin-nav-collapsed";
const OPEN_KEY = "ecc:admin-nav-open";

/** Per-browser conveniences. Memory is the fallback, so toggles work with storage blocked. */
const memory = new Map<string, string>();
const listeners = new Set<() => void>();

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}
function writeStorage(key: string, value: string) {
  memory.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage unavailable: memory keeps it for this page view.
  }
  for (const notify of listeners) notify();
}
function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}
/** The server and the first client render see null, so the sidebar renders expanded without it. */
function useStored(key: string): string | null {
  return useSyncExternalStore(
    subscribe,
    () => readStorage(key),
    () => null,
  );
}

/**
 * Arrow keys, Home and End walk the links and group buttons of a menu, in addition to Tab. The roving is on the DOM order,
 * so folded groups (their links are not rendered) are skipped by construction.
 */
function onMenuKeyDown(e: React.KeyboardEvent<HTMLElement>) {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
  const focusable = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("a[href], button:not(:disabled)")).filter(
    (el) => el.tabIndex >= 0 && el.offsetParent !== null,
  );
  if (!focusable.length) return;
  const at = focusable.indexOf(document.activeElement as HTMLElement);
  let next = at;
  if (e.key === "ArrowDown") next = at < 0 ? 0 : Math.min(focusable.length - 1, at + 1);
  else if (e.key === "ArrowUp") next = at < 0 ? focusable.length - 1 : Math.max(0, at - 1);
  else if (e.key === "Home") next = 0;
  else next = focusable.length - 1;
  e.preventDefault();
  focusable[next]?.focus();
}

/** The approved monogram on the panel's paper. The knockout colour of the mark is the sidebar background, not the site's cream. */
function BrandMark() {
  return (
    <svg viewBox="0 0 760 325" aria-hidden="true" focusable="false" className="h-6 w-auto shrink-0">
      <Mark ink="#1B1512" coral="#F2462E" bg="#FBFAF7" />
    </svg>
  );
}

function Links({
  groups,
  current,
  openGroups,
  toggle,
  prefix,
}: {
  groups: NavGroup[];
  current: string;
  openGroups: Set<string>;
  toggle: (id: string) => void;
  prefix: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      {groups.map((group) => {
        const open = openGroups.has(group.id);
        const holds = group.items.some((i) => i.id === current);
        const panelId = `${prefix}-group-${group.id}`;
        return (
          <div key={group.id}>
            <button
              type="button"
              aria-expanded={open}
              aria-controls={panelId}
              data-holds={holds}
              onClick={() => toggle(group.id)}
              className="adm-nav-group"
            >
              <span>{group.label}</span>
              <Icon
                name="chevronRight"
                className={cn("size-3 shrink-0 transition-transform motion-reduce:transition-none", open && "rotate-90")}
              />
            </button>
            {open ? (
              <ul id={panelId} className="mt-0.5 flex flex-col gap-0.5 pb-1">
                {group.items.map((item) => {
                  const active = item.id === current;
                  return (
                    <li key={item.id}>
                      <Link href={item.href} aria-current={active ? "page" : undefined} className="adm-nav-link">
                        <Icon name={item.icon} className={cn("size-4 shrink-0", active ? "opacity-100" : "opacity-65")} />
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Back-office navigation (docs/design/admin-panel.md): 256 px sidebar with the approved monogram, groups that fold, an
 * active entry marked by a coral rule and `aria-current`, and a footer with the signed-in account. It collapses into an
 * icon rail on desktop (remembered per browser) and into a top bar with a drawer on phones. The group holding the current
 * page always opens; with nothing saved, every group is open. Arrow keys, Home and End move through the menu.
 */
export function SidebarNav({
  groups,
  current,
  sectionLabel,
  footer,
  drawerFooter,
}: {
  groups: NavGroup[];
  current: string;
  sectionLabel: string;
  /** Account block: shown at the foot of the desktop sidebar and of the phone drawer. */
  footer: React.ReactNode;
  /** Actions that live in the top bar on desktop (client view, public site, sign out) and in the drawer on phones. */
  drawerFooter?: React.ReactNode;
}) {
  const holding = groups.find((g) => g.items.some((i) => i.id === current))?.id;
  const [drawer, setDrawer] = useState(false);
  const drawerRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const collapsed = useStored(COLLAPSED_KEY) === "1";
  const saved = useStored(OPEN_KEY);
  const openGroups = new Set([
    ...(saved !== null ? saved.split(",").filter(Boolean) : groups.map((g) => g.id)),
    ...(holding ? [holding] : []),
  ]);

  useEffect(() => {
    if (!drawer) return;
    const toggleButton = toggleRef.current;
    drawerRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDrawer(false);
        toggleButton?.focus();
        return;
      }
      if (e.key !== "Tab") return;
      // Focus trap: the drawer is modal (the page behind is covered), so Tab and Shift+Tab wrap inside it.
      const panel = drawerRef.current;
      const items = panel
        ? Array.from(panel.querySelectorAll<HTMLElement>("a[href], button:not(:disabled)")).filter((el) => el.tabIndex >= 0)
        : [];
      if (!panel || items.length === 0) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const outside = !panel.contains(document.activeElement) || document.activeElement === panel;
      if (e.shiftKey && (document.activeElement === first || outside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || outside)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [drawer]);

  const toggle = (id: string) => {
    const next = new Set(openGroups);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    writeStorage(OPEN_KEY, [...next].join(","));
  };
  const setCollapsedSaved = (value: boolean) => writeStorage(COLLAPSED_KEY, value ? "1" : "0");

  const brand = (
    <Link href="/admin/" className="flex min-w-0 items-center gap-2.5 rounded-md">
      <BrandMark />
      <span className="min-w-0 leading-tight">
        <span className="text-ink-900 block truncate text-sm font-bold">Superadmin</span>
        <span className="adm-brand-sub block truncate">Panel de gestión</span>
      </span>
    </Link>
  );

  return (
    <>
      {/* Phone bar */}
      <header className="adm-topbar sticky top-0 z-30 flex items-center justify-between gap-3 px-4 py-2 md:hidden">
        <div className="flex min-w-0 items-center gap-2">
          {brand}
          <span className="text-ink-500 truncate text-xs">/ {sectionLabel}</span>
        </div>
        <button
          ref={toggleRef}
          type="button"
          aria-expanded={drawer}
          aria-controls="admin-nav-drawer"
          onClick={() => setDrawer((v) => !v)}
          className="adm-icon-button min-h-11 min-w-11"
        >
          <Icon name={drawer ? "close" : "menu"} className="size-5" />
          <span className="sr-only">{drawer ? "Cerrar menú" : "Abrir menú"}</span>
        </button>
      </header>
      {drawer ? (
        <>
          <button
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            onClick={() => {
              setDrawer(false);
              toggleRef.current?.focus();
            }}
            className="fixed inset-0 z-30 bg-black/40 md:hidden"
          />
          <nav
            id="admin-nav-drawer"
            ref={drawerRef}
            tabIndex={-1}
            aria-label="Secciones del panel"
            onKeyDown={onMenuKeyDown}
            onClick={(e) => {
              if ((e.target as HTMLElement).closest("a")) setDrawer(false);
            }}
            className="adm-sidebar fixed inset-y-0 left-0 z-40 flex w-[min(20rem,85vw)] flex-col overflow-y-auto p-3 shadow-xl outline-none md:hidden"
          >
            <div className="mb-4 px-3 pt-1">{brand}</div>
            <Links groups={groups} current={current} openGroups={openGroups} toggle={toggle} prefix="m" />
            <div className="border-sand-300 mt-auto grid gap-3 border-t pt-4">
              {drawerFooter}
              {footer}
            </div>
          </nav>
        </>
      ) : null}

      {/* Desktop sidebar, or its folded icon rail */}
      {collapsed ? (
        <nav
          aria-label="Secciones del panel"
          onKeyDown={onMenuKeyDown}
          className="adm-sidebar sticky top-0 hidden h-dvh w-14 shrink-0 flex-col items-center gap-1 overflow-y-auto py-3 md:flex"
        >
          <button type="button" title="Mostrar menú" onClick={() => setCollapsedSaved(false)} className="adm-icon-button mb-2">
            <Icon name="chevronRight" className="size-4" />
            <span className="sr-only">Mostrar menú</span>
          </button>
          {groups.flatMap((g) => g.items).map((item) => (
            <Link
              key={item.id}
              href={item.href}
              title={item.label}
              aria-current={item.id === current ? "page" : undefined}
              className="adm-nav-link adm-nav-link-rail"
            >
              <Icon name={item.icon} className="size-4.5 shrink-0" />
              <span className="sr-only">{item.label}</span>
            </Link>
          ))}
        </nav>
      ) : (
        <nav
          aria-label="Secciones del panel"
          onKeyDown={onMenuKeyDown}
          className="adm-sidebar sticky top-0 hidden h-dvh w-64 shrink-0 flex-col md:flex"
        >
          <div className="border-sand-300 flex h-14 shrink-0 items-center justify-between gap-2 border-b px-4">
            {brand}
            <button type="button" title="Ocultar menú" onClick={() => setCollapsedSaved(true)} className="adm-icon-button border-transparent">
              <Icon name="arrowLeft" className="size-4" />
              <span className="sr-only">Ocultar menú</span>
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            <Links groups={groups} current={current} openGroups={openGroups} toggle={toggle} prefix="d" />
          </div>
          <div className="border-sand-300 border-t p-3">{footer}</div>
        </nav>
      )}
    </>
  );
}
