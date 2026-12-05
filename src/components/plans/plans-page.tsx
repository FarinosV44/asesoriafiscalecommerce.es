import Link from "next/link";
import { PlanCards } from "@/components/home/plan-cards";
import { Breadcrumbs, Eyebrow, FaqList } from "@/components/sections/blocks";
import { ButtonLink } from "@/components/ui/button";
import { JsonLd } from "@/components/seo/json-ld";
import { featureStatus, featureStatusLabel, featureStatusLabelEn, getPlan, limitPhase, type LimitRowId, type PlanLocale, type PlanTier } from "@/content/plans";
import { PLAN_LIMITS, type PlanLimits } from "@/content/plan-limits";
import { faqLd } from "@/lib/seo";
import { platformCta, platformLive } from "@/lib/platform";

/**
 * Página pública de planes (/planes/ y /en/plans/). Importes y funciones salen de src/content/plans.ts (D-063); los límites,
 * de src/content/plan-limits.ts, que es lo que aplica la base de datos. Precios sin IVA (D-065). Honestidad: lo que no existe
 * sale «En preparación» o «Próximamente», nunca con tic ni con cifra (tabla de límites: `limitPhase`) (src/components/home/plan-cards.tsx). Sin botón de pago: contratar
 * Control exige cuenta (D-065) y se hace desde /app/plan/.
 */
export const plansPageCopy = {
  es: {
    breadcrumbHome: "Inicio",
    breadcrumbLabel: "Migas de pan",
    eyebrow: "Planes",
    h1: "Planes de la plataforma y servicios con asesor",
    intro: "Empieza gratis, pasa a Control cuando lo necesites y, si prefieres que lo llevemos nosotros, contrata un servicio con asesor. Todos los precios son sin IVA.",
    notice: "La plataforma todavía está en preparación: Gratis, Control y Empresa no se pueden contratar aún. Los servicios con asesor sí, con hoja de encargo.",
    plansTitle: "Compara los planes",
    limitsTitle: "Límites de cada plan",
    limitsCaption: "Límites por cuenta. Con un encargo de Gestión que incluya la app, tu cuenta usa los límites de Control mientras dure. Las filas de funciones que aún no existen no llevan cifra.",
    limits: { entities: "Empresas", seats: "Usuarios", storageMb: "Almacenamiento de documentos", importsPerMonth: "Importaciones de ventas por mes" } as Record<keyof Omit<PlanLimits, "apiPrivate">, string>,
    unlimited: "Sin límite fijo",
    none: "No incluido",
    gb: (mb: number) => (mb >= 1024 ? `${mb / 1024} GB` : `${mb} MB`),
    planCol: "Plan",
    faqTitle: "Preguntas sobre planes y pagos",
    feesLink: { href: "/tarifas/", label: "Ver las tarifas de cada servicio" },
    ctaControlLive: "Crea tu cuenta y elige Control",
    ctaQuote: { href: "/presupuesto/", label: "Pedir presupuesto" },
    ctaContact: { href: "/contacto/", label: "Hablar con nosotros" },
    ctaNote: "Contratar Control exige una cuenta: se hace desde tu área privada.",
    faqs: [
      { q: "¿Los precios llevan IVA?", a: "No, todos los importes son sin IVA. Al cobrar, el IVA se calcula con tu país de facturación y tu NIF-IVA, y si te corresponde se suma al importe. Una empresa de la UE con NIF-IVA válido en otro país normalmente no paga IVA español; en ese caso la factura indica la inversión del sujeto pasivo." },
      { q: "¿Cómo se paga Control?", a: "Con tarjeta u otros métodos que ofrece Stripe, desde tu cuenta, de forma mensual o anual. Puedes cancelar cuando quieras: el plan sigue activo hasta el final del periodo ya pagado." },
      { q: "¿Qué significa «Próximamente»?", a: "Que la función está prevista pero todavía no existe. Solo marcamos como incluido lo que ya funciona; no pagas hoy por lo que aún no está." },
      { q: "¿Gestión es una suscripción?", a: "No. Gestión es trabajar con un asesor de ECC: altas, declaraciones y representación, con hoja de encargo firmada y los honorarios de las tarifas. Si el encargo incluye la app, tu cuenta usa el plan Control mientras dure." },
      { q: "¿Pagar un servicio lo activa?", a: "No. El servicio queda sujeto a que aceptemos el encargo tras revisarlo; si no lo aceptamos, te devolvemos el importe íntegro." },
    ],
  },
  en: {
    breadcrumbHome: "Home",
    breadcrumbLabel: "Breadcrumb",
    eyebrow: "Plans",
    h1: "Platform plans and adviser-led services",
    intro: "Start free, move to Control when you need it and, if you would rather we run it for you, take an adviser-led service. All prices exclude VAT.",
    notice: "The platform is still in preparation: Free, Control and Enterprise cannot be purchased yet. Our adviser services are available now, under a signed engagement letter.",
    plansTitle: "Compare the plans",
    limitsTitle: "Limits by plan",
    limitsCaption: "Limits per account. With a Managed engagement that includes the app, your account uses the Control limits for as long as it lasts. Rows for features that do not exist yet show no figure.",
    limits: { entities: "Companies", seats: "Users", storageMb: "Document storage", importsPerMonth: "Sales imports per month" } as Record<keyof Omit<PlanLimits, "apiPrivate">, string>,
    unlimited: "No fixed limit",
    none: "Not included",
    gb: (mb: number) => (mb >= 1024 ? `${mb / 1024} GB` : `${mb} MB`),
    planCol: "Plan",
    faqTitle: "Questions about plans and payments",
    feesLink: null,
    ctaControlLive: "Create an account and choose Control",
    ctaQuote: { href: "/en/#quote", label: "Request a quote" },
    ctaContact: { href: "/en/#quote", label: "Talk to us" },
    ctaNote: "Subscribing to Control needs an account: you do it from your client area.",
    faqs: [
      { q: "Do the prices include VAT?", a: "No, every amount excludes VAT. At checkout, VAT is worked out from your billing country and VAT number and, where it applies, added to the price. An EU business with a valid VAT number in another country normally pays no Spanish VAT; the invoice then shows the reverse charge." },
      { q: "How do I pay for Control?", a: "By card or other methods offered by Stripe, from your account, monthly or yearly. You can cancel at any time: the plan stays active until the end of the period you have already paid." },
      { q: "What does “Coming soon” mean?", a: "That the feature is planned but does not exist yet. We only mark as included what already works; you do not pay today for what is not there." },
      { q: "Is Managed a subscription?", a: "No. Managed means working with an ECC adviser: registrations, returns and representation under a signed engagement letter and the published fees. If the engagement includes the app, your account uses the Control plan for as long as it lasts." },
      { q: "Does paying for a service start it?", a: "No. The service is subject to us accepting the engagement after reviewing it; if we do not accept it, we refund the full amount." },
    ],
  },
} as const;

const PAGE_PATH: Record<PlanLocale, string> = { es: "/planes/", en: "/en/plans/" };

export function PlansPage({ locale }: { locale: PlanLocale }) {
  const t = plansPageCopy[locale];
  const cta = platformCta(undefined, undefined, locale);
  const homePath = locale === "en" ? "/en/" : "/";
  const footer = (p: PlanTier) => {
    switch (p.id) {
      case "free":
        return <ButtonLink href={cta.href} variant="ghost" className="w-full">{cta.label}</ButtonLink>;
      case "control":
        return (
          <div>
            <ButtonLink href={cta.href} variant="secondary" icon="arrowRight" className="w-full">
              {platformLive ? t.ctaControlLive : cta.label}
            </ButtonLink>
            <p className="text-ink-500 mt-2 text-sm">{t.ctaNote}</p>
          </div>
        );
      case "gestion":
        return <ButtonLink href={t.ctaQuote.href} variant="primary" icon="arrowRight" className="w-full">{t.ctaQuote.label}</ButtonLink>;
      default:
        return <ButtonLink href={t.ctaContact.href} variant="ghost" className="w-full">{t.ctaContact.label}</ButtonLink>;
    }
  };
  const columns = [
    { id: "free", plan: getPlan("free") },
    { id: "control", plan: getPlan("control") },
    { id: "gestion", plan: getPlan("gestion") },
    { id: "empresa", plan: getPlan("empresa") },
  ] as const;
  // «Gestión» enseña los límites de Control: es lo que usa la cuenta si el encargo incluye la app (engagements.includes_app).
  const limitFor = (col: (typeof columns)[number]["id"]): PlanLimits => PLAN_LIMITS[col === "gestion" ? "control" : col];
  const cell = (key: keyof typeof t.limits, l: PlanLimits): string => {
    // Una función que aún no existe no enseña cifra, ni la de «Gestión» ni la de ningún plan (APP-DESIGN §3.5).
    if (featureStatus({ phase: limitPhase(key as LimitRowId) }, platformLive) === "soon") return (locale === "en" ? featureStatusLabelEn : featureStatusLabel).soon;
    const v = l[key];
    if (v === null) return t.unlimited;
    if (key === "storageMb") return t.gb(v);
    if (key === "importsPerMonth" && v === 0) return t.none;
    return String(v);
  };
  const names = (id: (typeof columns)[number]["id"]) => (locale === "en" ? getPlan(id).en.name : getPlan(id).name);
  return (
    <>
      <JsonLd data={faqLd(t.faqs.map((f) => ({ q: f.q, a: f.a })))} />
      <section className="container-page pt-8 pb-10 lg:pt-12">
        <Breadcrumbs label={t.breadcrumbLabel} items={[{ name: t.breadcrumbHome, path: homePath }, { name: t.eyebrow, path: PAGE_PATH[locale] }]} />
        <div className="mt-8 max-w-3xl">
          <Eyebrow>{t.eyebrow}</Eyebrow>
          <h1 className="text-display-lg font-bold">{t.h1}</h1>
          <p className="text-ink-700 mt-6 text-lg leading-relaxed">{t.intro}</p>
          {!platformLive ? <p className="border-sand-300 bg-cream-100 text-ink-700 mt-6 rounded-2xl border px-4 py-3 text-[0.95rem]">{t.notice}</p> : null}
        </div>
      </section>
      <section aria-labelledby="h-compare" className="container-page pb-14">
        <h2 id="h-compare" className="text-display-md font-bold">{t.plansTitle}</h2>
        <div className="mt-8">
          <PlanCards open={platformLive} locale={locale} footer={footer} />
        </div>
        {t.feesLink ? (
          <p className="mt-6 text-[0.95rem]">
            <Link href={t.feesLink.href} className="text-ink-900 decoration-coral-500 font-semibold underline underline-offset-4">{t.feesLink.label}</Link>
          </p>
        ) : null}
      </section>
      <section aria-labelledby="h-limits" className="container-page pb-14">
        <h2 id="h-limits" className="text-display-md font-bold">{t.limitsTitle}</h2>
        <div className="mt-6 overflow-x-auto">
          <table className="border-sand-300 w-full min-w-[34rem] border-collapse text-left text-[0.95rem]">
            <caption className="text-ink-500 pb-3 text-left text-sm">{t.limitsCaption}</caption>
            <thead>
              <tr className="border-sand-300 border-b">
                <th scope="col" className="py-3 pr-4 font-semibold">{t.planCol}</th>
                {(Object.keys(t.limits) as (keyof typeof t.limits)[]).map((k) => (
                  <th key={k} scope="col" className="px-3 py-3 font-semibold">{t.limits[k]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {columns.map((c) => (
                <tr key={c.id} data-testid={`limits-${c.id}`} className="border-sand-300 border-b">
                  <th scope="row" className="py-3 pr-4 font-semibold">{names(c.id)}</th>
                  {(Object.keys(t.limits) as (keyof typeof t.limits)[]).map((k) => (
                    <td key={k} className="text-ink-700 px-3 py-3 tabular-nums">{cell(k, limitFor(c.id))}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section aria-labelledby="h-faq" className="container-page grid gap-10 pb-16 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <h2 id="h-faq" className="text-display-md font-bold">{t.faqTitle}</h2>
        </div>
        <div className="lg:col-span-8">
          <FaqList faqs={t.faqs.map((f) => ({ q: f.q, a: f.a }))} />
        </div>
      </section>
    </>
  );
}
