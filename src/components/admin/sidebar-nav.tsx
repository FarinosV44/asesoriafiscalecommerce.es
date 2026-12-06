"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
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
    <div className="flex flex-col gap-1">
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
              onClick={() => toggle(group.id)}
              className={cn(
                "hover:bg-cream-100 flex w-full items-center justify-between gap-2 rounded-sm px-3 py-1.5 text-left text-[0.6875rem] font-semibold tracking-[0.12em] uppercase",
                holds ? "text-coral-700" : "text-ink-500",
              )}
            >
              <span>{group.label}</span>
              <Icon
                name="chevronRight"
                className={cn(
                  "size-3 shrink-0 transition-transform motion-reduce:transition-none",
                  open && "rotate-90",
                )}
              />
            </button>
            {open ? (
              <ul id={panelId} className="mt-0.5 flex flex-col gap-0.5 pb-1">
                {group.items.map((item) => {
                  const active = item.id === current;
                  return (
                    <li key={item.id}>
                      <Link
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "relative flex min-h-8 items-center gap-2 rounded-sm py-1.5 pr-3 pl-4 text-sm",
                          active
                            ? "bg-coral-50 text-coral-700 before:bg-coral-700 font-semibold before:absolute before:inset-y-1 before:left-1 before:w-[3px] before:rounded-full"
                            : "text-ink-900 hover:bg-cream-100",
                        )}
                      >
                        <Icon name={item.icon} className="size-4 shrink-0 opacity-70" />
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
 * Back-office navigation (docs/design/admin-panel.md): 240 px sidebar with folding groups that
 * collapses into a rail on desktop (remembered per browser), and a top bar with a drawer on phones.
 * The group holding the current page always opens.
 */
export function SidebarNav({
  groups,
  current,
  sectionLabel,
  footer,
}: {
  groups: NavGroup[];
  current: string;
  sectionLabel: string;
  footer: React.ReactNode;
}) {
  const holding = groups.find((g) => g.items.some((i) => i.id === current))?.id;
  const [drawer, setDrawer] = useState(false);
  const collapsed = useStored(COLLAPSED_KEY) === "1";
  const saved = useStored(OPEN_KEY);
  const openGroups = new Set([
    ...(saved !== null ? saved.split(",").filter(Boolean) : []),
    ...(holding ? [holding] : []),
    ...(saved === null && !holding && groups[0] ? [groups[0].id] : []),
  ]);

  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawer(false);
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
    <Link href="/admin/" className="flex min-w-0 items-center gap-2">
      <span
        aria-hidden="true"
        className="bg-coral-500 text-ink-900 grid size-6 shrink-0 place-items-center rounded-sm text-sm font-bold"
      >
        E
      </span>
      <span className="text-ink-900 truncate text-sm font-bold">ECC · Superadmin</span>
    </Link>
  );

  return (
    <>
      {/* Phone bar */}
      <header className="adm-topbar sticky top-0 z-30 flex items-center justify-between gap-3 px-4 py-2 md:hidden">
        <div className="flex min-w-0 items-center gap-2">
          {brand}
          <span className="text-ink-500 truncate text-xs">· {sectionLabel}</span>
        </div>
        <button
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
            onClick={() => setDrawer(false)}
            className="fixed inset-0 z-30 bg-black/40 md:hidden"
          />
          <nav
            id="admin-nav-drawer"
            aria-label="Secciones del panel"
            onClick={(e) => {
              if ((e.target as HTMLElement).closest("a")) setDrawer(false);
            }}
            className="adm-sidebar fixed inset-y-0 left-0 z-40 flex w-[min(20rem,85vw)] flex-col overflow-y-auto p-3 shadow-xl md:hidden"
          >
            <div className="mb-3 px-3">{brand}</div>
            <Links
              groups={groups}
              current={current}
              openGroups={openGroups}
              toggle={toggle}
              prefix="m"
            />
            <div className="mt-auto pt-4">{footer}</div>
          </nav>
        </>
      ) : null}

      {/* Desktop sidebar, or its folded rail */}
      {collapsed ? (
        <div className="adm-sidebar sticky top-0 hidden h-dvh w-12 shrink-0 flex-col items-center py-3 md:flex">
          <button
            type="button"
            title="Mostrar menú"
            onClick={() => setCollapsedSaved(false)}
            className="adm-icon-button"
          >
            <Icon name="chevronRight" className="size-4" />
            <span className="sr-only">Mostrar menú</span>
          </button>
        </div>
      ) : (
        <nav
          aria-label="Secciones del panel"
          className="adm-sidebar sticky top-0 hidden h-dvh w-60 shrink-0 flex-col overflow-y-auto p-3 md:flex"
        >
          <div className="mb-3 flex items-center justify-between gap-2 px-3">
            {brand}
            <button
              type="button"
              title="Ocultar menú"
              onClick={() => setCollapsedSaved(true)}
              className="adm-icon-button border-transparent"
            >
              <Icon name="arrowLeft" className="size-4" />
              <span className="sr-only">Ocultar menú</span>
            </button>
          </div>
          <Links
            groups={groups}
            current={current}
            openGroups={openGroups}
            toggle={toggle}
            prefix="d"
          />
          <div className="mt-auto pt-4">{footer}</div>
        </nav>
      )}
    </>
  );
}
