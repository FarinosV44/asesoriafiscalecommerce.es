import { randomBytes } from "node:crypto";
import type { Metadata } from "next";
import { Alert, AppLink, Card, PageHeader, Pill } from "@/components/app/ui";
import { CancelSubscriptionFlow } from "@/components/app/plan/CancelSubscriptionFlow";
import { agreedResult, eur, longDate, yearlySaving } from "@/components/app/plan/format";
import { UsageMeters, type Meter } from "@/components/app/plan/PlanParts";
import { buttonClasses } from "@/components/ui/button";
import { CONTROL_PRICE, plans as planTiers, planPriceText, planText, type PlanId } from "@/content/plans";
import { pick, planCopy } from "@/content/platform/plan-copy";
import { plansHref } from "@/lib/platform";
import { platformLang } from "@/lib/platform-i18n";
import { site } from "@/content/site";
import { requireAppUser } from "@/server/app/guard";
import { cancelSubscription, openPortal, reactivateSubscription, startCheckout } from "@/server/billing/actions";
import { loadMyEntitlements } from "@/server/billing/entitlements";
import { billingEnabled } from "@/server/billing/stripe";
import { FREE_VIEW, loadPlanView, type PlanView } from "@/server/billing/subscription";
import { loadUsage, type Usage } from "@/server/billing/usage";

export async function generateMetadata(): Promise<Metadata> {
  return { title: planCopy(await platformLang()).title };
}

export const dynamic = "force-dynamic";

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const btn = (variant: "primary" | "ghost") => buttonClasses({ variant, className: "w-full sm:w-auto sm:min-w-[17rem]" });

/**
 * Plan y facturas (PLANUI, portado de Asesoría Fiscal Digital): plan actual y estado, próxima renovación, uso, cambio de periodo,
 * método de pago y facturas (portal de Stripe), y la baja, que es un enlace discreto siempre disponible (nunca el botón principal).
 *
 * Con la puerta de lanzamiento cerrada (`billingEnabled()` falso: D-069/D-070) no hay nada que comprar: se enseña el plan real de la
 * cuenta (Gratis) y su uso sin topes, SIN botones de compra y sin ningún «próximamente». Quien ya tenga una suscripción viva puede
 * siempre cancelarla o reactivarla, con la puerta como esté. Esta página solo lee; las acciones (src/server/billing/actions.ts) escriben.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const lang = await platformLang();
  const c = planCopy(lang);
  const { accessUntil: _composeInServer, ...cancelText } = c.cancel;
  const sp = await searchParams;
  const { supabase, user } = await requireAppUser("/app/plan/");
  const open = billingEnabled();

  let view: PlanView = FREE_VIEW;
  let viewFailed = false;
  try {
    view = await loadPlanView(supabase, user.id);
  } catch (e) {
    console.error("[plan:page]", e instanceof Error ? e.message : e);
    viewFailed = true;
  }
  const [ent, usage] = await Promise.all([open ? loadMyEntitlements(supabase) : Promise.resolve(null), loadUsage(supabase, user.id).catch((): Usage => ({ entities: null, seats: null, storageMb: null, imports: null }))]);

  // Plan efectivo. Abierto el cobro, el de los derechos (incluye cortesías del admin y Control por encargo); cerrado, el de la suscripción.
  const plan: PlanId = open && ent ? ent.plan : view.plan;
  const source = open && ent ? ent.source : view.plan === "free" ? "free" : "subscription";
  // «Suscrita»: hay una suscripción de plan viva en Stripe (también impagada: se puede dar de baja y reactivar con la puerta como esté).
  const subscribed = view.live;
  const displayPlan: PlanId = view.live ? view.subscriptionPlan : plan;
  const cancelling = view.cancelAtPeriodEnd;
  const periodEnd = view.periodEnd ? longDate(view.periodEnd, lang) : null;
  // Fin programado más allá del periodo pagado (fijado por el equipo): la fecha real en la que acaba el plan (R3).
  const scheduledEnd = view.cancelAt ? longDate(view.cancelAt, lang) : null;
  const tier = planTiers.find((p) => p.id === displayPlan);
  const limits = open && ent ? ent.limits : null;

  const meters: Meter[] = [];
  const add = (id: Meter["id"], used: number | null, limit: number | null | undefined, unit: Meter["unit"]) => {
    if (used !== null) meters.push({ id, label: c.usage.meters[id], used, limit: limit ?? null, unit });
  };
  add("entities", usage.entities, limits?.entities, "count");
  add("seats", usage.seats, limits?.seats, "count");
  add("storage", usage.storageMb, limits?.storageMb, "mb");
  add("imports", usage.imports, limits?.importsPerMonth, "count");

  // ?error= viene de la URL: solo claves propias (F9). Los avisos de éxito (?r=) solo si el estado guardado los respalda (F1, F9).
  const errorKey = first(sp.error);
  const error = errorKey ? (pick(c.errors, errorKey) ?? c.errors["1"]) : null;
  const result = agreedResult(first(sp.r), view);
  // Cambio de periodo aceptado pero aún sin reflejar: texto neutro (no afirma que esté hecho ni cobrado), y solo con suscripción viva.
  const changePending = view.live && first(sp.r) === "changed" && first(sp.sync) === "late" && result === null;
  // Un valor nuevo por pintado: va en el formulario y entra en la clave de idempotencia de Stripe (un doble envío es una sola operación).
  const nonce = randomBytes(16).toString("hex");
  const planName = c.yourPlan[displayPlan];
  const statusPill = view.live ? (cancelling ? { tone: "warn" as const, text: c.yourPlan.statusEnding } : view.status === "past_due" ? { tone: "stop" as const, text: c.yourPlan.statusPastDue } : view.status === "unpaid" ? { tone: "stop" as const, text: c.yourPlan.statusUnpaid } : view.status === "trialing" ? { tone: "info" as const, text: c.yourPlan.statusTrialing } : { tone: "ok" as const, text: c.yourPlan.statusActive }) : null;
  const monthlyCents = CONTROL_PRICE.monthly * 100;
  const yearlyCents = CONTROL_PRICE.yearly * 100;
  const canChangeToYearly = open && subscribed && view.subscriptionPlan === "control" && view.interval === "month" && !cancelling && (view.status === "active" || view.status === "trialing");
  const canSubscribe = open && plan === "free" && !view.live;
  const helpHref = `mailto:${site.email}?subject=${encodeURIComponent(c.cancel.helpSubject)}`;

  return (
    <div className="space-y-6">
      <PageHeader title={c.title} description={c.lead} />

      {error && <Alert tone="error">{error}</Alert>}
      {viewFailed && <Alert tone="error">{c.errors["1"]}</Alert>}
      {result === "cancelled" && (
        <Alert tone="success" title={c.results.cancelledTitle} testId="plan-result-cancelled">
          {periodEnd ? c.results.cancelled(periodEnd) : c.results.cancelledNoDate}
        </Alert>
      )}
      {result === "reactivated" && (
        <Alert tone="success" title={c.results.reactivatedTitle} testId="plan-result-reactivated">
          {c.results.reactivated}
        </Alert>
      )}
      {result === "changed" && (
        <Alert tone="success" title={c.results.changedTitle} testId="plan-result-changed">
          {c.results.changed}
        </Alert>
      )}
      {changePending && (
        <Alert tone="info" title={c.results.pendingTitle} testId="plan-result-pending">
          {c.results.pending}
        </Alert>
      )}
      {view.status === "past_due" && view.live && <Alert tone="error" title={c.yourPlan.statusPastDue}>{c.yourPlan.pastDue}</Alert>}
      {view.status === "unpaid" && view.live && <Alert tone="error" title={c.yourPlan.statusUnpaid}>{c.yourPlan.unpaid}</Alert>}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card id="tu-plan" title={c.yourPlan.title} testId="plan-card" fill>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <strong className="text-2xl font-semibold" data-testid="plan-name">
              {planName}
            </strong>
            {statusPill && <Pill tone={statusPill.tone}>{statusPill.text}</Pill>}
          </p>
          {subscribed && view.interval && (
            <p className="mt-3 tabular-nums" data-testid="plan-price">
              <strong>{view.interval === "year" ? c.yourPlan.priceYear(eur(yearlyCents, lang)) : c.yourPlan.priceMonth(eur(monthlyCents, lang))}</strong>
              <span className="text-ink-700"> · {c.yourPlan.vatNote}</span>
            </p>
          )}
          {source === "override" && <p className="text-ink-700 mt-3">{c.yourPlan.sourceOverride}</p>}
          {source === "engagement" && <p className="text-ink-700 mt-3">{c.yourPlan.sourceEngagement}</p>}
          {subscribed && periodEnd && (
            <div className="mt-3" data-testid="plan-period">
              {cancelling ? (
                <>
                  <p className="font-medium">{c.yourPlan.endsOn(periodEnd)}</p>
                  <p className="text-ink-700">{c.yourPlan.endsHelp}</p>
                </>
              ) : (
                <>
                  <p>{c.yourPlan.renews(periodEnd)}</p>
                  {scheduledEnd && <p className="font-medium mt-1" data-testid="plan-scheduled-end">{c.yourPlan.scheduledEnd(scheduledEnd)}</p>}
                </>
              )}
            </div>
          )}
          {!subscribed && plan === "free" && source === "free" && <p className="text-ink-700 mt-3">{c.yourPlan.freeLead}</p>}
          {tier && (
            <div className="mt-4">
              <p className="text-ink-700 text-sm font-semibold">{c.yourPlan.includes}</p>
              <ul className="mt-1.5 space-y-1.5" data-testid="plan-features">
                {tier.features.map((f) => (
                  <li key={f.id} className="flex gap-2">
                    <span aria-hidden className="text-success-700 shrink-0">
                      ✓
                    </span>
                    <span className="min-w-0">{lang === "es" ? f.label : f.en}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="mt-auto flex flex-col gap-3 pt-5 sm:flex-row sm:flex-wrap" data-testid="plan-actions">
            {cancelling && (
              <form action={reactivateSubscription} className="contents">
                <input type="hidden" name="nonce" value={nonce} />
                <button className={btn("primary")} data-testid="reactivate">
                  {c.yourPlan.reactivate}
                </button>
              </form>
            )}
            {canChangeToYearly && (
              <AppLink href="/app/plan/cambiar/" className={btn("ghost")} data-testid="change-to-yearly">
                {c.yourPlan.changeToYearly}
              </AppLink>
            )}
            {open && view.hasCustomer && (
              <form action={openPortal} className="contents">
                <input type="hidden" name="locale" value={lang} />
                <button className={btn("ghost")} data-testid="open-portal">
                  {c.yourPlan.portal}
                </button>
              </form>
            )}
            {!open && (
              <a href={plansHref(lang)} className="text-ink-700 hover:text-ink-900 inline-flex min-h-11 items-center font-medium underline underline-offset-4" data-testid="compare-plans">
                {c.plans.comparePlans}
              </a>
            )}
          </div>
        </Card>

        <Card id="uso" title={c.usage.title} description={open ? c.usage.lead : c.usage.leadOpen} fill>
          <UsageMeters meters={meters} copy={c.usage} lang={lang} closed={!open} planName={c.yourPlan[plan]} />
        </Card>
      </div>

      {open && (
        <Card id="planes" title={c.plans.title} description={c.plans.lead}>
          <ul className="grid gap-4 sm:grid-cols-2" data-testid="available-plans">
            {/* Gratis y Control se contratan aquí; Gestión y Empresa se presupuestan: su tarjeta lleva al formulario público. */}
            {planTiers
              .map((p) => {
                const isControl = p.id === "control";
                const quoted = p.id === "gestion" || p.id === "empresa";
                const current = p.id === displayPlan;
                const quotedPrice = quoted ? planPriceText(p, lang) : null;
                return (
                  <li key={p.id} data-testid={`available-plan-${p.id}`} className={`flex min-w-0 flex-col rounded-card border p-5 ${current ? "border-coral-600 bg-coral-50/70" : "border-sand-300 bg-cream-50"}`}>
                    <h3 className="text-lg font-semibold">{quoted ? planText(p, lang).name : isControl ? c.plans.controlName : c.plans.freeName}</h3>
                    <p className="text-ink-700">{quoted ? planText(p, lang).audience : isControl ? c.plans.controlLead : c.plans.freeLead}</p>
                    <p className="mt-3 text-xl font-semibold tabular-nums">
                      {quotedPrice ? (
                        <>
                          {quotedPrice.amount} <span className="text-ink-700 block text-sm font-normal">{quotedPrice.detail}</span>
                        </>
                      ) : isControl ? (
                        <>
                          {c.yourPlan.priceMonth(eur(monthlyCents, lang))} <span className="text-ink-700 text-sm font-normal">{c.plans.plusVat}</span>
                        </>
                      ) : (
                        eur(0, lang)
                      )}
                    </p>
                    <ul className="mt-3 space-y-1.5">
                      {p.features.map((f) => (
                        <li key={f.id} className="flex gap-2">
                          <span aria-hidden className="text-success-700 shrink-0">
                            ✓
                          </span>
                          <span className="min-w-0">{lang === "es" ? f.label : f.en}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-auto pt-5">
                      {current ? (
                        <p className="font-semibold" data-testid={`current-${p.id}`}>
                          {source === "subscription" || source === "free" ? c.plans.current : source === "engagement" ? c.plans.includedEngagement : c.plans.included}
                        </p>
                      ) : quoted ? (
                        <>
                          <a href={lang === "en" ? "/en/quote/" : "/presupuesto/"} className={buttonClasses({ variant: "secondary", className: "w-full" })} data-testid={`quote-${p.id}`}>
                            {c.plans.requestQuote}
                          </a>
                          <p className="text-ink-700 mt-2 text-sm">{c.plans.quoteHelp}</p>
                        </>
                      ) : isControl && canSubscribe ? (
                        <form action={startCheckout}>
                          <input type="hidden" name="locale" value={lang} />
                          <fieldset className="grid gap-2">
                            <legend className="sr-only">{c.plans.periodLegend}</legend>
                            <label className="border-sand-300 has-[:checked]:border-coral-600 has-[:checked]:bg-coral-50 flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2">
                              <input type="radio" name="interval" value="month" defaultChecked className="accent-coral-600 size-5 shrink-0" />
                              <span className="min-w-0 text-sm tabular-nums">{c.plans.monthly(eur(monthlyCents, lang))}</span>
                            </label>
                            <label className="border-sand-300 has-[:checked]:border-coral-600 has-[:checked]:bg-coral-50 flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2">
                              <input type="radio" name="interval" value="year" className="accent-coral-600 size-5 shrink-0" />
                              <span className="min-w-0 text-sm tabular-nums">
                                {c.plans.yearly(eur(yearlyCents, lang))}
                                <span className="text-ink-700 block text-xs first-letter:uppercase">{c.plans.saves(eur(yearlySaving(CONTROL_PRICE.monthly, CONTROL_PRICE.yearly), lang))}</span>
                              </span>
                            </label>
                          </fieldset>
                          <button className={`${buttonClasses({ variant: "primary", className: "mt-3 w-full" })}`} data-testid="checkout-control">
                            {c.plans.subscribe}
                          </button>
                          <p className="text-ink-700 mt-2 text-sm">{c.plans.subscribeHelp}</p>
                        </form>
                      ) : isControl ? null : subscribed ? (
                        <p className="text-ink-700 text-sm">{c.plans.cancelToFree}</p>
                      ) : null}
                    </div>
                  </li>
                );
              })}
          </ul>
          <p className="mt-4">
            <a href={plansHref(lang)} className="text-ink-700 hover:text-ink-900 inline-flex min-h-11 items-center font-medium underline underline-offset-4">
              {c.plans.comparePlans}
            </a>
          </p>
        </Card>
      )}

      {subscribed && !cancelling && (
        <div className="pt-2">
          <CancelSubscriptionFlow action={cancelSubscription} copy={cancelText} accessUntil={periodEnd ? c.cancel.accessUntil(periodEnd) : null} nonce={nonce} freeHref="/app/plan/" helpHref={helpHref} />
        </div>
      )}
    </div>
  );
}

