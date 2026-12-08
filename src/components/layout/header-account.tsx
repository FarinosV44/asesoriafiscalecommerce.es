"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { signOut } from "@/app/(plataforma)/actions";
import { ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import type { AccountCopy } from "./account-copy";

type Me = { plan: string | null; initials: string; avatarUrl: string | null };
type State = { status: "out" } | { status: "checking" } | { status: "in"; me: Me | null };

/** Una sola petición aunque haya dos entradas (escritorio y menú móvil) o React monte dos veces: se comparte mientras está en curso. */
const inflight = new Map<string, Promise<Me | null>>();
function fetchMe(lang: "es" | "en"): Promise<Me | null> {
  let p = inflight.get(lang);
  if (!p) {
    p = fetch(`/api/account/header/?lang=${lang}`, { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("header"))))
      .then((d): Me | null => (d?.signedIn === true ? { plan: typeof d.plan === "string" ? d.plan : null, initials: String(d.initials ?? "?").slice(0, 2), avatarUrl: typeof d.avatarUrl === "string" ? d.avatarUrl : null } : null))
      .finally(() => inflight.delete(lang));
    inflight.set(lang, p);
  }
  return p;
}

/**
 * Sesión en la cabecera pública. La página es estática (se cachea), así que el servidor no sabe quién mira: tras montar se mira
 * si existe la cookie de sesión de Supabase (`sb-…-auth-token`, sin leer su contenido) y solo entonces se pide a
 * /api/account/header/ el plan, las iniciales y la foto. Sin cookie, no hay petición y el visitante ve lo de siempre. Es un atajo
 * visual: /app/ sigue exigiendo sesión válida en el servidor y, si caducó, redirige al acceso (enfoque de Asesoría Fiscal Digital).
 */
export function useHeaderAccount(lang: "es" | "en"): State {
  const [state, setState] = useState<State>({ status: "out" });
  useEffect(() => {
    const has = document.cookie.split(";").some((c) => /^s*sb-[^=]*-auth-token(.d+)?=/.test(c));
    if (!has) return;
    let live = true;
    setState({ status: "checking" });
    fetchMe(lang).then(
      (me) => live && setState(me ? { status: "in", me } : { status: "out" }),
      // Sin respuesta (red caída, error del servidor): se ofrece igualmente ir al panel, que decide en el servidor.
      () => live && setState({ status: "in", me: null }),
    );
    return () => {
      live = false;
    };
  }, [lang]);
  return state;
}

/** Píldora del plan: Gratis en neutro, los de pago en verde. */
export function PlanPill({ plan, free, className }: { plan: string; free: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex max-w-[9rem] items-center truncate rounded-pill px-2.5 py-1 text-xs font-semibold whitespace-nowrap", free ? "bg-cream-200 text-ink-700" : "bg-success-50 text-success-700", className)}>
      {plan}
    </span>
  );
}

const isFree = (plan: string) => /^(free|gratis)$/i.test(plan);

/** Círculo con la foto de Google o, si no hay o no carga, las iniciales. */
export function Avatar({ me, className }: { me: Me; className?: string }) {
  const [broken, setBroken] = useState(false);
  return (
    <span aria-hidden className={cn("bg-ink-900 text-cream-50 relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-full text-sm font-bold", className)}>
      {me.initials}
      {me.avatarUrl && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element -- foto de Google (CSP la permite); next/image no aporta nada aquí
        <img src={me.avatarUrl} alt="" referrerPolicy="no-referrer" width={40} height={40} className="absolute inset-0 size-full object-cover" onError={() => setBroken(true)} />
      ) : null}
    </span>
  );
}

const menuItem = "text-ink-900 hover:bg-cream-200 focus-visible:outline-ink-900 flex min-h-11 w-full items-center rounded-lg px-3 text-left text-[0.95rem] font-medium focus-visible:outline-2 focus-visible:-outline-offset-2";

function AccountMenu({ me, copy }: { me: Me; copy: AccountCopy }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    const onPointer = (e: MouseEvent) => wrap.current && !wrap.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
    };
  }, [open]);
  return (
    <div
      ref={wrap}
      className="relative"
      // Al tabular fuera del menú, se cierra.
      onBlur={(e) => open && !e.currentTarget.contains(e.relatedTarget as Node | null) && setOpen(false)}
    >
      <button
        ref={trigger}
        type="button"
        data-testid="header-avatar"
        aria-label={me.plan ? `${copy.menuLabel}, ${copy.planPrefix} ${me.plan}` : copy.menuLabel}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(!open)}
        className="focus-visible:outline-ink-900 hover:ring-sand-500 inline-flex size-11 items-center justify-center rounded-full ring-2 ring-transparent transition-shadow focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <Avatar me={me} />
      </button>
      {open ? (
        <div id={panelId} data-testid="header-account-menu" className="bg-cream-50 border-sand-300 absolute top-full right-0 z-10 mt-2 w-64 rounded-xl border p-2 shadow-[0_24px_48px_-24px_rgb(27_21_18/0.35)]">
          {me.plan ? (
            <p className="text-ink-500 flex items-center gap-2 px-3 py-2 text-xs font-semibold tracking-[0.1em] uppercase">
              {copy.planPrefix}
              <PlanPill plan={me.plan} free={isFree(me.plan)} className="tracking-normal normal-case" />
            </p>
          ) : null}
          <Link href={copy.dashboardHref} className={menuItem} onClick={() => setOpen(false)}>
            {copy.dashboard}
          </Link>
          {copy.links.map((l) => (
            <Link key={l.href} href={l.href} className={menuItem} onClick={() => setOpen(false)}>
              {l.label}
            </Link>
          ))}
          <form action={signOut} className="border-sand-300 mt-1 border-t pt-1">
            <button type="submit" data-testid="header-sign-out" className={menuItem}>
              {copy.signOut}
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}

/** Marcador del tamaño de lo que llegará mientras se pide el plan (sin saltos de maquetación). */
function Placeholder() {
  return (
    <>
      <span aria-hidden className="bg-cream-200 hidden h-6 w-16 rounded-pill md:block" />
      <span aria-hidden className="hidden size-11 place-items-center sm:grid">
        <span className="bg-cream-200 size-10 rounded-full" />
      </span>
    </>
  );
}

/**
 * Parte derecha de la cabecera pública: sin sesión, `signedOut` (Acceder / Crear cuenta gratis, tal como estaban); con sesión,
 * píldora del plan, avatar con menú de cuenta y «Ir a mi panel». `children` se pinta tal cual cuando no hay sesión.
 */
export function HeaderAccount({ copy, signedOut }: { copy: AccountCopy; signedOut: ReactNode }) {
  const state = useHeaderAccount(copy.lang);
  if (state.status === "out") return <>{signedOut}</>;
  const me = state.status === "in" ? state.me : null;
  return (
    <div data-testid="header-account" className="flex items-center gap-2">
      {state.status === "checking" ? (
        <Placeholder />
      ) : me ? (
        <>
          {me.plan ? (
            <div className="hidden md:block">
              <PlanPill plan={me.plan} free={isFree(me.plan)} />
            </div>
          ) : null}
          <div className="hidden sm:block">
            <AccountMenu me={me} copy={copy} />
          </div>
        </>
      ) : null}
      <div className="hidden sm:block">
        <ButtonLink href={copy.dashboardHref} className="whitespace-nowrap" data-testid="header-panel">
          {copy.dashboard}
        </ButtonLink>
      </div>
    </div>
  );
}

/** Entrada de cuenta del menú móvil: el mismo estado, con «Ir a mi panel», el plan y «Cerrar sesión». */
export function MobileHeaderAccount({ copy, signedOut }: { copy: AccountCopy; signedOut: ReactNode }) {
  const state = useHeaderAccount(copy.lang);
  if (state.status === "out") return <>{signedOut}</>;
  const me = state.status === "in" ? state.me : null;
  return (
    <div data-testid="mobile-header-account" className="grid gap-3">
      {me ? (
        <div className="bg-cream-50 border-sand-300 flex items-center gap-3 rounded-xl border p-3">
          <Avatar me={me} />
          <div className="min-w-0">
            <p className="text-ink-500 text-xs font-semibold tracking-[0.1em] uppercase">{copy.menuLabel}</p>
            {me.plan ? <PlanPill plan={me.plan} free={isFree(me.plan)} className="mt-1" /> : null}
          </div>
        </div>
      ) : null}
      <ButtonLink href={copy.dashboardHref} size="lg">
        {copy.dashboard}
      </ButtonLink>
      {copy.links.map((l) => (
        <ButtonLink key={l.href} href={l.href} size="lg" variant="ghost">
          {l.label}
        </ButtonLink>
      ))}
      <form action={signOut}>
        <button type="submit" className="text-ink-900 ring-sand-500 hover:bg-cream-200 inline-flex min-h-13 w-full items-center justify-center rounded-pill px-6 text-base font-semibold ring-1 ring-inset">
          {copy.signOut}
        </button>
      </form>
    </div>
  );
}
