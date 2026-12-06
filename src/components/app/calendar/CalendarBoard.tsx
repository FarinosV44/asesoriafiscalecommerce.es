"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { deleteOwnDeadline, markDeadline, setOwnDeadlineDone, type CalendarActionResult } from "@/app/(plataforma)/app/(shell)/calendario/actions";
import { AppIcon, Card, EmptyState, Pill, type PillTone } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { calendarCopy, type CalendarCopy } from "@/content/platform/calendar-copy";
import { countryName } from "@/lib/auth/company";
import type { PlatformLang } from "@/lib/platform-lang";
import type { CalendarItem, ItemState } from "@/server/calendar/items";
import { cap, daysInMonth, firstWeekdayOffset, formatDay, formatMonth, pad2, relativeLabel } from "./format";

type View = "list" | "month";

/** Marca de «hoy» en el mes: anillo interior de tinta, igual con o sin plazos (el día elegido va relleno de tinta). */
const TODAY_RING = "ring-ink-900 ring-2 ring-inset";

const OPEN: readonly ItemState[] = ["open", "due_soon", "overdue"];
const isOpenState = (s: ItemState) => OPEN.includes(s);
const TONE: Record<ItemState, PillTone> = { open: "neutral", due_soon: "warn", overdue: "stop", filed: "ok", not_applicable: "neutral", done: "ok" };

/**
 * Con dos columnas (xl), la última tarjeta de un grupo con número impar ocuparía media fila y dejaría el otro lado vacío: ocupa la fila entera y
 * pone las acciones en línea tras el contenido (al pie, a la derecha del texto).
 */
const ORPHAN = "xl:[&:last-child:nth-child(odd)]:col-span-2 xl:[&:last-child:nth-child(odd)]:flex-row xl:[&:last-child:nth-child(odd)]:items-end xl:[&:last-child:nth-child(odd)]:gap-8";

/** Acciones por plazo: botones de 44 px, a todo el ancho en móvil y del ancho de su texto desde sm, en línea tras el contenido. */
const ACT = "w-full sm:w-auto sm:whitespace-nowrap";

interface Status {
  ok: boolean;
  text: string;
}

/**
 * Tablero del calendario (unidad D6): vista de lista agrupada por mes y vista de mes, filtro de país, «mostrar cerrados» y las
 * acciones de cada plazo (presentado, no aplica, hecho, borrar un plazo propio). Los plazos llegan ya calculados del servidor
 * (`buildItems`); aquí solo se filtran y se pintan. Cada acción es una acción de servidor con `entityId` explícito: el servidor
 * vuelve a comprobar sesión, pertenencia y rol, así que ocultar los botones a quien no puede editar es solo comodidad.
 * Tras guardar se refresca la página (los datos vuelven del servidor, nada se da por bueno en el navegador).
 */
export function CalendarBoard({ lang, entityId, userId, today, items, canEdit }: { lang: PlatformLang; entityId: string; userId: string; today: string; items: CalendarItem[]; canEdit: boolean }) {
  const c = calendarCopy(lang);
  const router = useRouter();
  const uid = useId();
  const [view, setView] = useState<View>("list");
  const [country, setCountry] = useState("");
  const [showClosed, setShowClosed] = useState(false);
  const [cursor, setCursor] = useState(() => ({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 }));
  const [day, setDay] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [status, setStatus] = useState<Status | null>(null);

  const countries = useMemo(() => [...new Set(items.map((i) => i.country).filter((x): x is string => Boolean(x)))].map((v) => ({ value: v, label: countryName(v, lang) })).sort((a, b) => a.label.localeCompare(b.label, lang)), [items, lang]);
  const visible = useMemo(() => items.filter((i) => (showClosed || isOpenState(i.state)) && (!country || i.country === country)), [items, showClosed, country]);

  const todayY = Number(today.slice(0, 4));
  const minMonth = (todayY - 1) * 12;
  const maxMonth = (todayY + 1) * 12 + 11;
  const cursorIndex = cursor.y * 12 + cursor.m;
  const goMonth = (delta: number) => {
    const n = Math.min(maxMonth, Math.max(minMonth, cursorIndex + delta));
    setCursor({ y: Math.floor(n / 12), m: n % 12 });
    setDay(null);
  };

  async function run(id: string, call: () => Promise<CalendarActionResult>, ok: string) {
    setBusy(id);
    setStatus(null);
    const r = await call().catch(() => null);
    setBusy(null);
    setConfirm(null);
    if (r?.ok) {
      setStatus({ ok: true, text: ok });
      router.refresh();
    } else {
      setStatus({ ok: false, text: r?.message ?? c.actions.failed });
    }
  }

  const act = {
    filed: (i: CalendarItem) => run(i.id, () => markDeadline({ entityId, key: i.key, state: "filed" }), c.actions.markedFiled),
    notApplicable: (i: CalendarItem) => run(i.id, () => markDeadline({ entityId, key: i.key, state: "not_applicable" }), c.actions.markedNotApplicable),
    undo: (i: CalendarItem) => run(i.id, () => markDeadline({ entityId, key: i.key, state: "open" }), c.actions.markedOpen),
    done: (i: CalendarItem) => run(i.id, () => setOwnDeadlineDone({ entityId, id: i.key, done: true }), c.actions.markedDone),
    reopen: (i: CalendarItem) => run(i.id, () => setOwnDeadlineDone({ entityId, id: i.key, done: false }), c.actions.markedOpen),
    remove: (i: CalendarItem) => run(i.id, () => deleteOwnDeadline({ entityId, id: i.key }), c.actions.deleted),
  };

  const rows = (list: CalendarItem[]) => (
    <ul className="grid gap-3 xl:grid-cols-2" data-testid="deadline-list">
      {list.map((i) => (
        <ItemRow key={i.id} item={i} lang={lang} c={c} userId={userId} canEdit={canEdit} busy={busy === i.id} anyBusy={busy !== null} confirming={confirm === i.id} onConfirm={(on) => setConfirm(on ? i.id : null)} act={act} />
      ))}
    </ul>
  );

  const monthItems = visible.filter((i) => i.date.startsWith(`${cursor.y}-${pad2(cursor.m + 1)}-`));
  const dayItems = day ? monthItems.filter((i) => i.date === day) : monthItems;
  const monthLabel = formatMonth(cursor.y, cursor.m, lang);

  // Lista agrupada por mes (los plazos ya vienen ordenados por fecha).
  const groups = useMemo(() => {
    const out: Array<{ key: string; y: number; m: number; list: CalendarItem[] }> = [];
    for (const i of visible) {
      const key = i.date.slice(0, 7);
      const last = out[out.length - 1];
      if (last && last.key === key) last.list.push(i);
      else out.push({ key, y: Number(key.slice(0, 4)), m: Number(key.slice(5, 7)) - 1, list: [i] });
    }
    return out;
  }, [visible]);

  const viewBtn = (v: View, label: string) => (
    <button type="button" aria-pressed={view === v} onClick={() => setView(v)} data-testid={`view-${v}`} className={buttonClasses({ variant: view === v ? "secondary" : "ghost", className: "min-w-24 flex-1 sm:flex-none" })}>
      {label}
    </button>
  );

  return (
    <Card id="calendario" testId="calendar-board">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between" data-testid="calendar-toolbar">
        <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end">
          <div role="group" aria-label={c.toolbar.viewLabel} className="flex gap-2">
            {viewBtn("list", c.toolbar.list)}
            {viewBtn("month", c.toolbar.month)}
          </div>
          <div className="sm:w-56">
            <label htmlFor={`${uid}-country`} className="form-label">
              {c.toolbar.countryLabel}
            </label>
            <select id={`${uid}-country`} className="form-input" value={country} onChange={(e) => setCountry(e.target.value)} data-testid="country-filter">
              <option value="">{c.toolbar.allCountries}</option>
              {countries.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <label htmlFor={`${uid}-closed`} className="flex min-h-11 cursor-pointer items-center gap-3 text-[0.95rem]">
          <input id={`${uid}-closed`} type="checkbox" className="size-5 shrink-0 accent-ink-900" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} data-testid="show-closed" />
          <span>{c.toolbar.showClosed}</span>
        </label>
      </div>

      <p className="text-ink-700 mt-4 text-sm" data-testid="result-count">
        {view === "month" ? c.month.countIn(monthItems.length, monthLabel) : c.toolbar.resultsLabel(visible.length)}
      </p>

      {/* 9: sin mensaje no ocupa espacio. */}
      <div role="status" aria-live="polite" className="has-[p]:mt-4" data-testid="calendar-status">
        {status && (
          <p className={status.ok ? "text-success-700 font-semibold" : "text-danger-700 font-semibold"} data-ok={status.ok ? "true" : "false"}>
            {status.text}
          </p>
        )}
      </div>

      <div className="mt-4">
        {view === "list" ? (
          visible.length === 0 ? (
            <EmptyState icon="calendar" title={c.empty.title}>
              {items.length === 0 ? `${c.empty.text}${canEdit ? "" : ` ${c.empty.viewerAdd}`}` : c.empty.filtered}
            </EmptyState>
          ) : (
            <div className="space-y-8">
              {groups.map((g) => (
                <section key={g.key} aria-labelledby={`${uid}-${g.key}`}>
                  <h2 id={`${uid}-${g.key}`} className="mb-3 text-lg font-semibold">
                    {cap(formatMonth(g.y, g.m, lang))}
                  </h2>
                  {rows(g.list)}
                </section>
              ))}
            </div>
          )
        ) : (
          <div className="space-y-6" data-testid="month-view">
            <div className="flex items-center justify-between gap-2 sm:gap-3">
              <button type="button" onClick={() => goMonth(-1)} disabled={cursorIndex <= minMonth} aria-label={c.month.prev} className={buttonClasses({ variant: "ghost", className: "size-11 shrink-0 !px-0" })} data-testid="month-prev">
                <AppIcon name="arrowLeft" className="size-5" />
              </button>
              <h2 className="min-w-0 text-center text-[0.9375rem] font-semibold whitespace-nowrap sm:text-lg" data-testid="month-title">
                {cap(monthLabel)}
              </h2>
              <button type="button" onClick={() => goMonth(1)} disabled={cursorIndex >= maxMonth} aria-label={c.month.next} className={buttonClasses({ variant: "ghost", className: "size-11 shrink-0 !px-0" })} data-testid="month-next">
                <AppIcon name="arrowRight" className="size-5" />
              </button>
            </div>
            <MonthGrid y={cursor.y} m={cursor.m} items={monthItems} today={today} selected={day} onSelect={(d) => setDay(d === day ? null : d)} c={c} label={c.month.gridLabel(monthLabel)} />
            <MonthLegend c={c} />
            <p className="text-ink-700 text-sm">{c.month.rangeNote}</p>
            <section aria-labelledby={`${uid}-month-list`}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 id={`${uid}-month-list`} className="text-base font-semibold">
                  {day ? formatDay(day, lang) : c.month.listFor(monthLabel)}
                </h3>
                {day && (
                  <button type="button" className="text-coral-700 min-h-11 text-[0.95rem] font-semibold underline underline-offset-4" onClick={() => setDay(null)}>
                    {c.month.clearDay}
                  </button>
                )}
              </div>
              {dayItems.length === 0 ? <p className="text-ink-700">{c.month.none}</p> : rows(dayItems)}
            </section>
          </div>
        )}
      </div>
    </Card>
  );
}

function MonthGrid({ y, m, items, today, selected, onSelect, c, label }: { y: number; m: number; items: CalendarItem[]; today: string; selected: string | null; onSelect: (d: string) => void; c: CalendarCopy; label: string }) {
  const lead = firstWeekdayOffset(y, m);
  const total = daysInMonth(y, m);
  const counts = new Map<string, { n: number; worst: ItemState }>();
  const rank: Record<ItemState, number> = { overdue: 3, due_soon: 2, open: 1, filed: 0, not_applicable: 0, done: 0 };
  for (const i of items) {
    const cur = counts.get(i.date);
    counts.set(i.date, { n: (cur?.n ?? 0) + 1, worst: !cur || rank[i.state] > rank[cur.worst] ? i.state : cur.worst });
  }
  const cells: Array<number | null> = [...Array<null>(lead).fill(null), ...Array.from({ length: total }, (_, k) => k + 1)];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
  return (
    <table className="w-full table-fixed border-separate border-spacing-px sm:border-spacing-1" aria-label={label} data-testid="month-grid">
      <thead>
        <tr>
          {c.month.weekdays.map((d) => (
            <th key={d} scope="col" className="text-ink-700 pb-1 text-center text-xs font-semibold">
              {d}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {weeks.map((week, w) => (
          <tr key={w}>
            {week.map((d, k) => {
              if (d === null) return <td key={k} />;
              const iso = `${y}-${pad2(m + 1)}-${pad2(d)}`;
              const info = counts.get(iso);
              const isToday = iso === today;
              const base = "relative grid h-11 w-full place-items-center rounded-lg text-sm";
              if (!info) {
                return (
                  <td key={k} className="p-0">
                    <span className={`${base} text-ink-700 ${isToday ? TODAY_RING + " font-semibold" : ""}`} aria-current={isToday ? "date" : undefined}>
                      {d}
                    </span>
                  </td>
                );
              }
              const tone = info.worst === "overdue" ? "bg-danger-50 border-danger-700/40" : info.worst === "due_soon" ? "bg-warning-50 border-warning-700/40" : "bg-cream-200 border-sand-500";
              return (
                <td key={k} className="p-0">
                  <button type="button" aria-pressed={selected === iso} aria-label={`${c.month.dayLabel(d, info.n)} · ${c.state[info.worst]}`} aria-current={isToday ? "date" : undefined} onClick={() => onSelect(iso)} data-testid="month-day" className={`${base} border font-semibold ${selected === iso ? "border-ink-900 bg-ink-900 text-cream-50" : tone} ${isToday ? TODAY_RING : ""}`}>
                    {d}
                    <span aria-hidden className={`absolute -top-1 -right-1 grid min-w-4 place-items-center rounded-full px-1 text-[0.65rem] leading-4 ${selected === iso ? "bg-cream-50 text-ink-900 ring-ink-900 ring-1" : "bg-ink-900 text-cream-50"}`}>
                      {info.n}
                    </span>
                  </button>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Leyenda del mes: el color de un día nunca es la única señal (cada estado lleva su glifo y su texto, igual que en la lista). */
function MonthLegend({ c }: { c: CalendarCopy }) {
  return (
    <div className="text-ink-700 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm" data-testid="month-legend">
      <span className="font-semibold">{c.month.legend}</span>
      <ul className="flex flex-wrap items-center gap-2">
        {(["overdue", "due_soon", "open"] as const).map((st) => (
          <li key={st}>
            <Pill tone={TONE[st]}>{c.state[st]}</Pill>
          </li>
        ))}
        <li>
          <span className="border-sand-300 bg-cream-50 inline-flex items-center gap-1.5 rounded-pill border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap">
            <span aria-hidden className={`${TODAY_RING} inline-block size-3 rounded`} />
            {c.month.legendToday}
          </span>
        </li>
      </ul>
    </div>
  );
}

interface Acts {
  filed: (i: CalendarItem) => void;
  notApplicable: (i: CalendarItem) => void;
  undo: (i: CalendarItem) => void;
  done: (i: CalendarItem) => void;
  reopen: (i: CalendarItem) => void;
  remove: (i: CalendarItem) => void;
}

function ItemRow({ item, lang, c, userId, canEdit, busy, anyBusy, confirming, onConfirm, act }: { item: CalendarItem; lang: PlatformLang; c: CalendarCopy; userId: string; canEdit: boolean; busy: boolean; anyBusy: boolean; confirming: boolean; onConfirm: (on: boolean) => void; act: Acts }) {
  const open = isOpenState(item.state);
  const keepRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (confirming) keepRef.current?.focus();
  }, [confirming]);
  // Un plazo propio es de la empresa: dice quién lo añadió (tú, otra persona o, si no se sabe, «un miembro»), no «tuyo» a secas.
  const by = item.addedBy;
  const own = !by || by.userId === null ? c.item.own : by.userId === userId ? c.item.ownByYou : by.name ? c.item.ownBy(by.name) : c.item.ownByMember;
  const meta = item.kind === "model" && item.model && item.period ? c.item.modelLine(item.model, item.period) : own;
  const btn = (label: string, onClick: () => void, variant: "ghost" | "secondary" = "ghost", testId?: string, aria?: string) => (
    <button type="button" className={buttonClasses({ variant, className: ACT })} onClick={onClick} disabled={anyBusy} aria-label={aria} data-testid={testId}>
      {busy ? c.actions.busy : label}
    </button>
  );
  let actions: React.ReactNode = null;
  if (canEdit) {
    if (item.kind === "model") {
      actions = open ? (
        <>
          {btn(c.actions.markFiled, () => act.filed(item), "secondary", "act-filed", `${c.actions.markFiled}: ${item.title}`)}
          {btn(c.actions.markNotApplicable, () => act.notApplicable(item), "ghost", "act-na", `${c.actions.markNotApplicable}: ${item.title}`)}
        </>
      ) : (
        btn(c.actions.undo, () => act.undo(item), "ghost", "act-undo", `${c.actions.undo}: ${item.title}`)
      );
    } else if (confirming) {
      actions = (
        <>
          <button type="button" className={buttonClasses({ variant: "secondary", className: ACT })} onClick={() => act.remove(item)} disabled={anyBusy} aria-label={c.actions.deleteLabel(item.title)} data-testid="act-delete-yes">
            {busy ? c.actions.busy : c.actions.deleteConfirm}
          </button>
          <button ref={keepRef} type="button" className={buttonClasses({ variant: "ghost", className: ACT })} onClick={() => onConfirm(false)} disabled={anyBusy} data-testid="act-delete-no">
            {c.actions.deleteCancel}
          </button>
        </>
      );
    } else {
      actions = (
        <>
          {open ? btn(c.actions.markDone, () => act.done(item), "secondary", "act-done", `${c.actions.markDone}: ${item.title}`) : btn(c.actions.reopen, () => act.reopen(item), "ghost", "act-reopen", `${c.actions.reopen}: ${item.title}`)}
          {btn(c.actions.delete, () => onConfirm(true), "ghost", "act-delete", c.actions.deleteLabel(item.title))}
        </>
      );
    }
  }
  return (
    <li className={`border-sand-300 bg-cream-50 flex min-w-0 flex-col rounded-card border p-4 sm:p-5 ${ORPHAN}`} data-testid="deadline-item" data-state={item.state} data-kind={item.kind}>
      <div className="min-w-0">
        <p className="text-ink-700 text-sm font-semibold">
          <time dateTime={item.date}>{formatDay(item.date, lang)}</time>
        </p>
        <p className="wrap-anywhere mt-0.5 text-base leading-snug font-semibold text-pretty sm:text-lg">{item.title}</p>
        <p className="text-ink-700 wrap-anywhere mt-1 text-sm text-pretty">
          {meta}
          {" · "}
          {item.country ? countryName(item.country, lang) : c.item.noCountry}
        </p>
        <p className="mt-2.5 flex flex-wrap items-center gap-2">
          <Pill tone={TONE[item.state]}>{c.state[item.state]}</Pill>
          {open && <span className="text-ink-700 text-sm">{relativeLabel(item.daysLeft, c.rel)}</span>}
        </p>
      </div>
      {/* Las acciones van tras el contenido, en línea y al pie de la tarjeta (con dos columnas las tarjetas de una fila miden lo mismo). */}
      {actions && <div className="mt-auto flex flex-col gap-2 pt-4 sm:flex-row sm:flex-wrap xl:[li:last-child:nth-child(odd)_&]:pt-0">{actions}</div>}
    </li>
  );
}
