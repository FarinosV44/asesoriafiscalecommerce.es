import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { Alert } from "@/components/app/ui/alert";
import { OfferAcceptForm, OfferCookieClear, OfferPayForm, OfferPrintButton, OfferSignOut, OfferViewedBeacon } from "@/components/offers/OfferClient";
import { buttonClasses } from "@/components/ui/button";
import { offerPageCopy, type OfferPageCopy } from "@/content/platform/offer-copy";
import { withNext } from "@/lib/auth/next";
import { limitIp } from "@/lib/client-ip";
import { mfaChallengeUrl } from "@/lib/mfa-gate";
import { introLine, minusCents, perPeriod, SUPLIDOS_NOTE, VAT_NOTE, type OfferLang } from "@/lib/offers/copy";
import { formatCents } from "@/lib/offers/money";
import { itemKind, lineCents } from "@/lib/offers/totals";
import { platformLang } from "@/lib/platform-i18n";
import { sessionMfaState } from "@/lib/supabase/mfa-session";
import { createSessionClient } from "@/lib/supabase/server";
import { billingEnabled } from "@/server/billing/stripe";
import { buildOfferCatalog } from "@/server/offers/catalog-data";
import { OFFER_RECURRING_PORTAL_READY } from "@/server/offers/checkout-params";
import { offerPublicDeps } from "@/server/offers/deps";
import { OFFER_CONTINUE_PATH, offerCookieName, singleOfferCookie } from "@/server/offers/links";
import { loadOfferView, type OfferView } from "@/server/offers/public-flow";
import { allowOfferLookup, allowOfferLookupUser } from "@/server/offers/rate-limits";
import type { PublicOfferOpen } from "@/server/offers/schema";

export async function generateMetadata(): Promise<Metadata> {
  const c = offerPageCopy(await platformLang());
  // `referrer`: nada de esta página sale en el Referer hacia otro sitio (el proxy también pone la cabecera).
  return { title: c.metaTitle, robots: { index: false, follow: false }, referrer: "no-referrer", alternates: { canonical: OFFER_CONTINUE_PATH } };
}

// Dinámica: lee la cookie de la oferta y la sesión, y lleva el nonce de la CSP por petición (src/proxy.ts).
export const dynamic = "force-dynamic";

const CARD = "border-sand-300 rounded-card border bg-white p-5 sm:p-6 print:border-ink-300 print:p-4 print:shadow-none";
const H2 = "font-display text-ink-900 text-xl font-semibold text-balance";

function formatDate(iso: string | null, lang: OfferLang): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "es-ES", { dateStyle: "long", timeZone: "Europe/Madrid" }).format(d);
}

/** Fila del resumen: concepto a la izquierda e importe a la derecha, sin desbordar a 320 px. */
function Row({ label, value, strong = false, testId }: { label: ReactNode; value: string; strong?: boolean; testId?: string }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 py-2 ${strong ? "border-ink-900 border-t-2 font-semibold" : "border-sand-300 border-t"}`} data-testid={testId}>
      <dt className="wrap-anywhere min-w-0">{label}</dt>
      <dd className="shrink-0 text-right tabular-nums">{value}</dd>
    </div>
  );
}

/** Tabla de partidas (dos columnas: concepto y importe; la cantidad por el precio unitario va bajo el concepto, así cabe a 320 px). */
function ItemsTable({ caption, rows, c }: { caption: string; rows: { key: string; description: string; detail: string | null; amount: string; testId?: string }[]; c: OfferPageCopy }) {
  return (
    <table className="w-full table-fixed border-collapse text-left">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="text-ink-700 border-sand-300 border-b text-sm">
          <th scope="col" className="py-2 pr-3 font-semibold">
            {c.colItem}
          </th>
          <th scope="col" className="w-32 py-2 text-right font-semibold sm:w-40">
            {c.colAmount}
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.key} className="border-sand-300 border-b align-top last:border-b-0" data-testid={r.testId}>
            <td className="wrap-anywhere py-3 pr-3">
              <span className="text-ink-900">{r.description}</span>
              {r.detail && <span className="text-ink-700 mt-0.5 block text-sm tabular-nums">{r.detail}</span>}
            </td>
            <td className="py-3 text-right whitespace-nowrap tabular-nums">{r.amount}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Shell({ lang, children }: { lang: OfferLang; children: ReactNode }) {
  return (
    <div lang={lang} className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-12 print:max-w-none print:p-0" data-testid="offer-page">
      {children}
    </div>
  );
}

/** Pantalla corta (no encontrada, saturada, error, estado final): un aviso centrado y el contacto. */
function Notice({ lang, title, text, testId, children }: { lang: OfferLang; title: string; text: string; testId: string; children?: ReactNode }) {
  const c = offerPageCopy(lang);
  return (
    <Shell lang={lang}>
      <section className={`${CARD} mx-auto max-w-xl text-center`} data-testid={testId}>
        <h1 className="font-display text-ink-900 text-2xl font-semibold text-balance sm:text-3xl">{title}</h1>
        <p className="text-ink-700 mt-4 text-pretty">{text}</p>
        {children}
        <p className="text-ink-700 mt-6 text-sm text-pretty">{c.contact}</p>
      </section>
    </Shell>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const pago = sp.pago === "ok" ? "ok" : sp.pago === "cancelado" ? "cancel" : null;
  const platform = await platformLang();

  // Sesión (sin redirigir al acceso: aquí un anónimo es un caso normal). Con el segundo factor pendiente, primero el desafío.
  const supabase = await createSessionClient();
  const state = supabase ? await sessionMfaState(supabase).catch(() => null) : null;
  if (state?.blocked) redirect(mfaChallengeUrl(OFFER_CONTINUE_PATH));
  // Cookie única: con dos cookies de oferta (otra plantada desde un subdominio) no se sabe cuál es la nuestra → «no encontrada».
  const token = singleOfferCookie((await headers()).get("cookie"), (await cookies()).get(offerCookieName())?.value);
  const ip = limitIp(await headers());
  const labels = buildOfferCatalog().map((e) => e.label);
  const view: OfferView = await loadOfferView(offerPublicDeps(), token, () => (state ? allowOfferLookupUser(state.user.id) : allowOfferLookup(ip)), labels, state?.user.id ?? null);

  if (view.kind !== "open") {
    const c = offerPageCopy(platform);
    // Vuelta de Stripe con la cookie ya caducada: el pago lo confirma el webhook; aquí solo se dice que se ha recibido.
    // La cookie ya no sirve en estos casos: el navegador la borra (L2).
    if (pago === "ok" && view.kind === "not_found")
      return (
        <Notice lang={platform} title={c.paidOkTitle} text={c.paidOkText} testId="offer-paid-ok">
          <OfferCookieClear />
        </Notice>
      );
    if (view.kind === "final") {
      const f = c.final[view.status];
      return (
        <Notice lang={platform} title={f.title} text={f.text} testId="offer-final">
          <OfferCookieClear />
          <p className="text-ink-700 mt-4 text-sm">
            {c.reference}: <span className="text-ink-900 font-semibold tabular-nums">{view.reference}</span>
          </p>
        </Notice>
      );
    }
    if (view.kind === "busy") return <Notice lang={platform} title={c.busyTitle} text={c.busyText} testId="offer-busy" />;
    if (view.kind === "error") return <Notice lang={platform} title={c.errorTitle} text={c.errorText} testId="offer-error" />;
    return <Notice lang={platform} title={c.notFoundTitle} text={c.notFoundText} testId="offer-not-found" />;
  }

  const o: PublicOfferOpen = view.offer;
  const t = view.totals;
  const lang: OfferLang = view.lang ?? platform;
  const c = offerPageCopy(lang);
  const money = (cents: number) => formatCents(cents, lang);
  const oneOff = o.billing_interval === "one_off";
  const per = perPeriod(o.billing_interval, lang);

  const fees = o.items.filter((i) => itemKind(i) === "fee");
  const suplidos = o.items.filter((i) => itemKind(i) === "suplido");
  const discount = o.items.find((i) => itemKind(i) === "discount" && i.periods === undefined);
  const detail = (i: { quantity: number; unit_amount_cents: number }) => (i.quantity > 1 ? c.qtyTimes(i.quantity, money(i.unit_amount_cents)) : null);

  const feeRows = [
    ...fees.map((i, n) => ({ key: `f${n}`, description: i.description, detail: detail(i), amount: money(lineCents(i)) })),
    ...(discount ? [{ key: "d", description: discount.description, detail: null, amount: minusCents(lineCents(discount), lang), testId: "offer-discount-row" }] : []),
  ];
  const suplidoRows = suplidos.map((i, n) => ({ key: `s${n}`, description: i.description, detail: detail(i), amount: money(lineCents(i)) }));

  const recurringClosed = !oneOff && !OFFER_RECURRING_PORTAL_READY;
  const billingOpen = billingEnabled();
  const email = state?.user.email ?? "";

  let action: ReactNode;
  if (pago === "ok") {
    action = (
      <>
        <OfferCookieClear />
        <Alert tone="success" title={c.paidOkTitle} testId="offer-paid-ok">
          {c.paidOkText}
        </Alert>
      </>
    );
  } else if (!state) {
    action = (
      <div className="space-y-4">
        <p className="text-ink-700 text-pretty">{c.viewNoAccount}</p>
        <div className="flex flex-col gap-3">
          <a href={withNext("/registro/", OFFER_CONTINUE_PATH)} className={buttonClasses({ className: "w-full" })} data-testid="offer-signup">
            {c.createAccount}
          </a>
          <a href={withNext("/acceso/", OFFER_CONTINUE_PATH)} className={buttonClasses({ variant: "ghost", className: "w-full" })} data-testid="offer-signin">
            {c.signIn}
          </a>
        </div>
      </div>
    );
  } else if (o.status === "accepted" && view.acceptedByMe !== true) {
    // Aceptada por OTRA cuenta (L4, calculado en el servidor): ni botón de pago ni quién aceptó; un aviso neutro.
    action = (
      <div className="space-y-4">
        <p className="text-ink-700 wrap-anywhere text-sm">{c.signedInAs(email)}</p>
        <Alert tone="info" testId="offer-not-acceptor" live={false}>
          {c.notAcceptor}
        </Alert>
      </div>
    );
  } else if (o.status === "accepted") {
    action = (
      <div className="space-y-4">
        <Alert tone="success" title={c.acceptedTitle} live={false}>
          {c.acceptedText}
        </Alert>
        {pago === "cancel" && (
          <Alert tone="warn" title={c.paidCancelTitle} testId="offer-paid-cancel">
            {c.paidCancelText}
          </Alert>
        )}
        {recurringClosed || !billingOpen ? (
          <Alert tone="info" testId="offer-pay-closed" live={false}>
            {c.errors[recurringClosed ? "recurring_closed" : "billing_closed"]}
          </Alert>
        ) : (
          <OfferPayForm label={c.pay} loadingLabel={c.paying} notice={c.payNotice} locale={lang} errors={c.errors} />
        )}
      </div>
    );
  } else {
    action = (
      <div className="space-y-4">
        <p className="text-ink-700 wrap-anywhere text-sm">{c.signedInAs(email)}</p>
        <OfferAcceptForm label={c.accept} loadingLabel={c.accepting} hint={c.acceptHint} errors={c.errors} />
      </div>
    );
  }

  return (
    <Shell lang={lang}>
      {o.status === "sent" && <OfferViewedBeacon />}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-coral-700 text-sm font-semibold tracking-[0.12em] uppercase tabular-nums">{c.kicker(o.reference)}</p>
          <h1 className="font-display text-ink-900 wrap-anywhere mt-2 text-3xl leading-tight font-semibold text-balance sm:text-4xl" data-testid="offer-title">
            {o.title}
          </h1>
          {o.recipient_name && <p className="text-ink-700 wrap-anywhere mt-2">{c.preparedFor(o.recipient_name)}</p>}
          <p className="text-ink-700 wrap-anywhere mt-1 text-sm">
            {c.sentTo} <span data-testid="offer-masked-email">{o.recipient_email_masked}</span>
          </p>
        </div>
        <OfferPrintButton label={c.print} />
      </header>

      {/* Tres datos clave en tarjetas de la misma altura. */}
      <dl className="mt-6 grid gap-4 sm:grid-cols-3 print:grid-cols-3">
        <div className={`${CARD} flex h-full flex-col`}>
          <dt className="text-ink-700 text-sm font-semibold">{c.dueNow}</dt>
          <dd className="font-display text-ink-900 mt-1 text-2xl font-semibold tabular-nums" data-testid="offer-due-now">
            {money(t.dueNowCents)}
          </dd>
          <dd className="text-ink-700 mt-auto pt-1 text-sm">{c.dueNowHint}</dd>
        </div>
        <div className={`${CARD} flex h-full flex-col`}>
          <dt className="text-ink-700 text-sm font-semibold">{c.billing}</dt>
          <dd className="text-ink-900 mt-1 text-lg font-semibold">{c.interval[o.billing_interval] ?? o.billing_interval}</dd>
          {t.intro && <dd className="text-ink-700 mt-auto pt-1 text-sm text-pretty">{introLine(t.intro, o.billing_interval, lang)}</dd>}
        </div>
        <div className={`${CARD} flex h-full flex-col`}>
          <dt className="text-ink-700 text-sm font-semibold">{c.validUntil}</dt>
          <dd className="text-ink-900 mt-1 text-lg font-semibold">{formatDate(o.expires_at, lang)}</dd>
        </div>
      </dl>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] print:block">
        <div className="min-w-0 space-y-6">
          <section className={CARD} aria-labelledby="offer-fees">
            <h2 id="offer-fees" className={H2}>
              {c.feesTitle}
            </h2>
            <div className="mt-3">
              <ItemsTable caption={c.feesCaption} rows={feeRows} c={c} />
            </div>
            <dl className="mt-4" data-testid="offer-summary">
              {discount && <Row label={c.fees} value={money(t.feesCents)} />}
              <Row label={oneOff ? c.netFees : c.regularFee(per)} value={money(t.netFeesCents)} testId="offer-net" />
              <Row label={c.vat} value={money(t.vatCents)} testId="offer-vat" />
              <Row label={oneOff ? c.dueNow : c.firstPayment} value={money(t.dueNowCents)} strong />
            </dl>
            <p className="text-ink-700 mt-4 text-sm text-pretty">{VAT_NOTE[lang]}</p>
          </section>

          {suplidoRows.length > 0 && (
            <section className={CARD} aria-labelledby="offer-suplidos" data-testid="offer-suplidos">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
                <h2 id="offer-suplidos" className={H2}>
                  {c.suplidosTitle}
                </h2>
                <p className="bg-cream-200 text-ink-900 rounded-full px-3 py-1 text-sm">{c.suplidosBadge}</p>
              </div>
              <div className="mt-3">
                <ItemsTable caption={c.suplidosCaption} rows={suplidoRows} c={c} />
              </div>
              <dl className="mt-4">
                <Row label={c.suplidosTotal} value={money(t.suplidosCents)} />
                {oneOff && <Row label={c.grandTotal} value={money(t.grandTotalCents)} strong testId="offer-grand-total" />}
              </dl>
              <p className="text-ink-700 mt-4 text-sm text-pretty">{SUPLIDOS_NOTE[lang]}</p>
            </section>
          )}

          {(o.conditions || o.grants_plan) && (
            <section className={CARD} aria-labelledby="offer-conditions">
              <h2 id="offer-conditions" className={H2}>
                {c.conditions}
              </h2>
              {o.conditions && <p className="text-ink-900 wrap-anywhere mt-3 whitespace-pre-line text-pretty">{o.conditions}</p>}
              {o.grants_plan === "empresa" && <p className="text-ink-700 mt-3 text-pretty">{c.plan}</p>}
            </section>
          )}
        </div>

        <aside className={`${CARD} space-y-5 lg:sticky lg:top-6 print:hidden`} aria-labelledby="offer-action" data-testid="offer-action">
          <h2 id="offer-action" className={H2}>
            {c.actionTitle}
          </h2>
          {action}
          {state && <OfferSignOut question={c.otherAccount} label={c.signOut} />}
        </aside>
      </div>

      <p className="text-ink-700 mt-8 text-center text-sm text-pretty">{c.contact}</p>
      <p className="text-ink-700 mt-2 text-center text-xs print:hidden">{c.printHint}</p>
    </Shell>
  );
}
