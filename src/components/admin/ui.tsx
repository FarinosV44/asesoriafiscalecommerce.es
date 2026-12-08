import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { cn } from "@/lib/cn";

/**
 * The back-office kit (docs/design/admin-panel.md, D-071; finish pass D-094). New screens use these, not local styles.
 * Look and sizes live in src/app/admin/admin.css: the primitives only carry structure and the tokens of the `.adm` theme.
 */

export function PageHeader({
  title,
  description,
  eyebrow,
  back,
  actions,
  badges,
}: {
  title: ReactNode;
  description?: ReactNode;
  /** Optional line over the title (a parent record, a state). The top bar already names the section, so there is no default. */
  eyebrow?: ReactNode;
  back?: { href: string; label: string };
  actions?: ReactNode;
  badges?: ReactNode;
}) {
  return (
    <header className="border-sand-300 mb-6 flex flex-wrap items-start justify-between gap-x-6 gap-y-3 border-b pb-5">
      <div className="min-w-0">
        {back ? (
          <Link
            href={back.href}
            className="text-coral-700 mb-2 inline-flex min-h-6 items-center gap-1 text-sm font-medium hover:underline"
          >
            <Icon name="arrowLeft" className="size-3.5" />
            {back.label}
          </Link>
        ) : eyebrow ? (
          <p className="text-ink-500 mb-1 text-xs font-medium">{eyebrow}</p>
        ) : null}
        <h1 className="text-ink-900 text-2xl leading-tight font-bold tracking-tight [overflow-wrap:anywhere]">{title}</h1>
        {description ? <p className="text-ink-500 mt-1.5 max-w-3xl text-[0.9375rem] leading-relaxed">{description}</p> : null}
        {badges ? <div className="mt-3 flex flex-wrap items-center gap-1.5">{badges}</div> : null}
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
    <section id={id} aria-labelledby={title ? headingId : undefined} className={cn("adm-card min-w-0", className)}>
      {title ? (
        <div className="border-sand-300 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b px-4 py-3">
          <div className="min-w-0">
            <h2 id={headingId} className="text-ink-900 text-base leading-snug font-semibold">
              {title}
            </h2>
            {description ? <p className="text-ink-500 mt-0.5 text-sm">{description}</p> : null}
          </div>
          {actions}
        </div>
      ) : null}
      <div className={flush ? "adm-panel-body" : "p-4"}>{children}</div>
    </section>
  );
}

/** A titled block of a screen (a group of figures, a table with its caption), outside any card. */
export function Section({
  title,
  description,
  actions,
  children,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("min-w-0", className)}>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h2 className="text-ink-900 text-lg leading-snug font-semibold">{title}</h2>
          {description ? <p className="text-ink-500 mt-0.5 text-sm">{description}</p> : null}
        </div>
        {actions}
      </div>
      {children}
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

const toneValue: Record<Tone, string> = {
  neutral: "text-ink-900",
  coral: "text-ink-900",
  danger: "text-danger-700",
  warning: "text-warning-700",
  success: "text-success-700",
  info: "text-ink-900",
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
      <span className="text-ink-500 line-clamp-2 block text-xs leading-snug font-medium">{label}</span>
      <span
        className={cn(
          "mt-1.5 block truncate text-[1.625rem] leading-8 font-bold tracking-tight tabular-nums",
          toneValue[tone],
        )}
      >
        {value}
      </span>
      {hint ? <span className="text-ink-500 mt-1 line-clamp-2 block text-xs leading-snug">{hint}</span> : null}
    </>
  );
  const box = cn(
    "adm-card relative block h-full min-h-[5.75rem] px-4 py-3.5 transition-[border-color,box-shadow] motion-reduce:transition-none",
    active && "border-coral-700 ring-coral-700 ring-1",
    tone === "danger" || tone === "warning"
      ? cn("overflow-hidden before:absolute before:inset-y-0 before:left-0 before:w-1", toneMark[tone])
      : "",
  );
  return href ? (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={cn(box, !active && "hover:border-coral-700 hover:shadow-[var(--adm-shadow-hover)]")}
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
      <span aria-hidden="true" className="adm-empty-icon">
        <Icon name={icon} className="size-5" />
      </span>
      <p className="text-ink-900 mt-3 text-base font-semibold">{title}</p>
      {children ? <div className="text-ink-500 mt-1 max-w-md text-sm">{children}</div> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function Pill({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cn("adm-pill", `adm-pill-${tone}`)}>{children}</span>;
}

const noticeIcon: Record<"info" | "success" | "warning" | "danger", IconName> = {
  info: "info",
  success: "check",
  warning: "alert",
  danger: "alert",
};

/** A highlighted message inside a screen (a missing setting, a result). Danger interrupts a screen reader; the rest do not. */
export function Notice({
  tone = "info",
  title,
  children,
  actions,
}: {
  tone?: "info" | "success" | "warning" | "danger";
  title: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={cn("adm-notice flex-wrap items-start sm:flex-nowrap", `adm-notice-${tone}`)}>
      <Icon name={noticeIcon[tone]} className="mt-0.5 size-4.5 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-ink-900 text-sm font-semibold">{title}</p>
        {children ? <div className="text-ink-700 mt-0.5 text-sm">{children}</div> : null}
      </div>
      {actions ? <div className="flex w-full flex-wrap items-center gap-2 pl-7 sm:w-auto sm:pl-0">{actions}</div> : null}
    </div>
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
    <nav aria-label={label} className="mb-5 overflow-x-auto">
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
                  "-mb-px inline-flex min-h-10 items-center gap-1.5 rounded-t-md border-b-2 px-3.5 text-sm",
                  on
                    ? "border-coral-700 text-ink-900 font-semibold"
                    : "text-ink-500 hover:text-ink-900 hover:bg-cream-200 border-transparent",
                )}
              >
                {t.label}
                {t.count ? (
                  <span className="bg-cream-200 text-ink-700 rounded-full px-1.5 text-[0.6875rem] font-semibold tabular-nums">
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
    <dl className={cn("grid grid-cols-1 gap-x-6", columns === 2 && "sm:grid-cols-2")}>
      {shown.map((it) => (
        <div key={it.label} className="border-sand-300 flex min-w-0 flex-col border-b py-2 last:border-b-0">
          <dt className="text-ink-500 text-xs font-medium">{it.label}</dt>
          <dd className="mt-0.5 text-sm break-words">{it.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Placeholder while a screen loads. It says nothing about the page, as it renders before the auth check. */
export function PageSkeleton() {
  const bar = "bg-cream-200 animate-pulse rounded-md motion-reduce:animate-none";
  return (
    <div className="flex min-h-dvh flex-1" role="status" aria-busy="true">
      <span className="sr-only">Cargando…</span>
      <div className="adm-sidebar hidden w-64 shrink-0 md:block" />
      <div className="min-w-0 flex-1">
        <div className="adm-header hidden h-14 md:block" />
        <div className="p-4 md:p-6">
          <div className={cn(bar, "h-7 w-56")} />
          <div className={cn(bar, "mt-2 h-4 w-80 max-w-full")} />
          <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className={cn(bar, "h-24")} />
            ))}
          </div>
          <div className="mt-6 grid gap-2">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className={cn(bar, "h-10")} />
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
