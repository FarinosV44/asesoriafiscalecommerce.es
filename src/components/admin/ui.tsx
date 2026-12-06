import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { cn } from "@/lib/cn";

/** The back-office kit (docs/design/admin-panel.md, D-071). New screens use these, not local styles. */

export function PageHeader({
  title,
  description,
  eyebrow = "Superadministración",
  back,
  actions,
  badges,
}: {
  title: ReactNode;
  description?: ReactNode;
  eyebrow?: ReactNode;
  back?: { href: string; label: string };
  actions?: ReactNode;
  badges?: ReactNode;
}) {
  return (
    <header className="border-ink-900 mb-5 flex flex-wrap items-start justify-between gap-3 border-b-2 pb-3">
      <div className="min-w-0">
        {back ? (
          <Link
            href={back.href}
            className="text-coral-700 mb-1.5 inline-flex items-center gap-1 text-sm hover:underline"
          >
            <Icon name="arrowLeft" className="size-3.5" />
            {back.label}
          </Link>
        ) : (
          <p className="adm-overline mb-1.5 flex items-center gap-2 tracking-[0.14em]">
            <span aria-hidden="true" className="bg-coral-700 h-[3px] w-6" />
            {eyebrow}
          </p>
        )}
        <h1 className="text-ink-900 text-[1.25rem] leading-tight font-bold">{title}</h1>
        {description ? <p className="text-ink-500 mt-1 max-w-3xl text-sm">{description}</p> : null}
        {badges ? <div className="mt-2 flex flex-wrap items-center gap-1.5">{badges}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function Panel({
  id,
  title,
  description,
  actions,
  children,
  className,
  flush,
}: {
  id?: string;
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Content goes edge to edge (tables, lists with their own padding). */
  flush?: boolean;
}) {
  const headingId = id ? `${id}-h` : undefined;
  return (
    <section
      id={id}
      aria-labelledby={title ? headingId : undefined}
      className={cn("border-sand-300 min-w-0 rounded-md border bg-white", className)}
    >
      {title ? (
        <div className="border-sand-300 flex flex-wrap items-start justify-between gap-2 border-b px-3.5 py-2.5">
          <div className="min-w-0">
            <h2 id={headingId} className="adm-overline text-ink-900 font-bold">
              {title}
            </h2>
            {description ? <p className="text-ink-500 mt-0.5 text-xs">{description}</p> : null}
          </div>
          {actions}
        </div>
      ) : null}
      <div className={flush ? undefined : "p-3.5"}>{children}</div>
    </section>
  );
}

export type Tone = "neutral" | "coral" | "danger" | "warning" | "success" | "info";

const toneMark: Record<Tone, string> = {
  neutral: "",
  coral: "",
  danger: "before:bg-danger-700",
  warning: "before:bg-warning-700",
  success: "",
  info: "",
};

/**
 * The only KPI card: every instance in the panel has the same box, label, value and hint positions.
 * `icon` is accepted for call sites that carry one and is not drawn, as in DECA.
 */
export function StatCard({
  label,
  value,
  tone = "neutral",
  href,
  hint,
  active,
}: {
  label: string;
  value: number | string;
  icon?: IconName;
  tone?: Tone;
  href?: string;
  hint?: ReactNode;
  active?: boolean;
}) {
  const body = (
    <>
      <span className="text-ink-500 line-clamp-2 block text-xs">{label}</span>
      <span className="text-ink-900 mt-1 block truncate text-lg leading-6 font-bold tabular-nums">
        {value}
      </span>
      {hint ? <span className="text-ink-500 mt-0.5 line-clamp-1 block text-xs">{hint}</span> : null}
    </>
  );
  const box = cn(
    "relative block h-full min-h-24 rounded-md border bg-white p-3 transition-colors",
    active ? "border-coral-700 ring-coral-700 ring-1" : "border-sand-300",
    tone === "danger" || tone === "warning"
      ? cn(
          "overflow-hidden before:absolute before:inset-y-0 before:left-0 before:w-[3px]",
          toneMark[tone],
        )
      : "",
  );
  return href ? (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={cn(box, !active && "hover:border-coral-700")}
    >
      {body}
    </Link>
  ) : (
    <div className={box}>{body}</div>
  );
}

const statColumns = {
  3: "lg:grid-cols-3",
  4: "lg:grid-cols-4",
  5: "lg:grid-cols-5",
  6: "lg:grid-cols-3 xl:grid-cols-6",
  7: "lg:grid-cols-4 xl:grid-cols-7",
} as const;

export function StatGrid({
  children,
  columns = 4,
  label,
}: {
  children: ReactNode;
  columns?: keyof typeof statColumns;
  label?: string;
}) {
  return (
    <div
      role={label ? "group" : undefined}
      aria-label={label}
      className={cn("grid auto-rows-fr grid-cols-2 gap-3 md:grid-cols-3", statColumns[columns])}
    >
      {children}
    </div>
  );
}

export function EmptyState({
  icon = "inbox",
  title,
  children,
  action,
}: {
  icon?: IconName;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="adm-empty grid place-items-center">
      <Icon name={icon} className="text-ink-500 size-8" />
      <p className="text-ink-900 mt-2 text-base font-bold">{title}</p>
      {children ? <div className="text-ink-500 mt-1 max-w-md text-sm">{children}</div> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}

const pill: Record<Tone, string> = {
  neutral: "bg-cream-200 text-ink-700 border-sand-300",
  coral: "bg-coral-50 text-coral-700 border-coral-100",
  danger: "bg-[#f5e1df] text-danger-700 border-[#e6bdb9]",
  warning: "bg-[#f5ebd8] text-warning-700 border-[#e4d0a8]",
  success: "bg-[#e4f0e8] text-success-700 border-[#bcd9c6]",
  info: "bg-[#e6eef7] text-[#1d4569] border-[#bdd0e4]",
};

export function Pill({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 text-xs font-semibold whitespace-nowrap",
        pill[tone],
      )}
    >
      {children}
    </span>
  );
}

/** URL-driven tabs: back, reload and sharing a link land on the same tab. Server component. */
export function Tabs({
  label,
  active,
  tabs,
}: {
  label: string;
  active: string;
  tabs: { id: string; label: string; href: string; count?: number | null }[];
}) {
  return (
    <nav aria-label={label} className="mb-4 overflow-x-auto">
      <ul className="border-sand-300 flex min-w-max gap-1 border-b">
        {tabs.map((t) => {
          const on = t.id === active;
          return (
            <li key={t.id}>
              <Link
                href={t.href}
                scroll={false}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "-mb-px inline-flex min-h-10 items-center gap-1.5 border-b-2 px-3 text-sm",
                  on
                    ? "border-coral-700 text-ink-900 font-semibold"
                    : "text-ink-500 hover:text-ink-900 border-transparent",
                )}
              >
                {t.label}
                {t.count ? (
                  <span className="bg-cream-200 text-ink-700 rounded-full px-1.5 text-[0.6875rem] tabular-nums">
                    {t.count}
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** A form or a secondary block, folded until it is needed. Native <details>: works without JS. */
export function Disclosure({
  title,
  children,
  open,
  className,
}: {
  title: ReactNode;
  children: ReactNode;
  open?: boolean;
  className?: string;
}) {
  return (
    <details open={open} className={cn("adm-disclosure", className)}>
      <summary>{title}</summary>
      <div className="adm-disclosure-body">{children}</div>
    </details>
  );
}

/** Label over value, hairline under each pair, two columns from 360 px up. Empty values are left out. */
export function DefinitionList({
  items,
  columns = 2,
}: {
  items: { label: string; value: ReactNode }[];
  columns?: 1 | 2;
}) {
  const shown = items.filter((i) => i.value !== null && i.value !== undefined && i.value !== "");
  return (
    <dl className={cn("grid grid-cols-1 gap-x-5", columns === 2 && "sm:grid-cols-2")}>
      {shown.map((it) => (
        <div key={it.label} className="border-sand-300 flex min-w-0 flex-col border-b py-1.5">
          <dt className="text-ink-500 text-xs">{it.label}</dt>
          <dd className="mt-0.5 text-sm break-words">{it.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Placeholder while a screen loads. It says nothing about the page, as it renders before the auth check. */
export function PageSkeleton() {
  const bar = "bg-cream-200 animate-pulse rounded-sm motion-reduce:animate-none";
  return (
    <div className="flex min-h-dvh flex-1" role="status" aria-busy="true">
      <span className="sr-only">Cargando…</span>
      <div className="adm-sidebar hidden w-60 shrink-0 md:block" />
      <div className="min-w-0 flex-1">
        <div className="adm-header hidden h-16 md:block" />
        <div className="p-4 md:p-6">
          <div className={cn(bar, "h-3 w-32")} />
          <div className={cn(bar, "mt-2 h-6 w-56")} />
          <div className={cn(bar, "mt-2 h-3.5 w-80 max-w-full")} />
          <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className={cn(bar, "h-24")} />
            ))}
          </div>
          <div className="mt-6 grid gap-2">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className={cn(bar, "h-9")} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export const buttonPrimary = "adm-btn adm-btn-primary";
export const buttonSecondary = "adm-btn adm-btn-outline";
export const buttonNeutral = "adm-btn";
export const tableLink = "text-coral-700 font-semibold hover:underline";
