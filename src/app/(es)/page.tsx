import Link from "next/link";
import type { ReactNode } from "react";
import { Pill } from "@/components/app/ui/pill";
import { QuickQuote } from "@/components/forms/quick-quote";
import { ComplianceSheet } from "@/components/home/compliance-sheet";
import { SituationExplorer } from "@/components/home/situation-explorer";
import { JsonLd } from "@/components/seo/json-ld";
import { FaqList } from "@/components/sections/blocks";
import { ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { intlLocales } from "@/content/intl/types";
import { featureStatus, featureStatusLabel, planPriceText, plans, platformModules, CONTROL_PRICE } from "@/content/plans";
import { pagesOf, pathOf } from "@/content/registry";
import { site } from "@/content/site";
import { situations } from "@/content/situations";
import { tools } from "@/content/tools";
import { platformCta, platformOpen } from "@/lib/platform";
import { faqLd, meta } from "@/lib/seo";

export const metadata = meta({
  title: "Asesoría fiscal y jurídica para ecommerce internacional | ECC",
  description:
    "IVA internacional, OSS, EPR y registro de envases, GPSR y abogados para tiendas online y vendedores de Amazon que venden en España y en Europa. Respaldo jurídico de Praetoria Abogados. Presupuesto en 3 pasos.",
  path: "/",
});

// Los próximos plazos de la ficha del hero dependen de la fecha.
export const revalidate = 86400;

/* ---------- textos ---------- */

const languages = (() => {
  const names = new Intl.DisplayNames("es", { type: "language" });
  const list = ["es", ...intlLocales].map((l) => names.of(l) ?? l);
  return { count: list.length, text: `${list.slice(0, -1).join(", ")} y ${list[list.length - 1]}` };
})();

/** «ICAV» a partir de «Ilustre Colegio de Abogados de Valencia (ICAV)». */
const barShort = /\(([^)]+)\)/.exec(site.provider.bar)?.[1] ?? site.provider.bar;

const countWord: Record<number, string> = { 5: "Cinco", 6: "Seis", 7: "Siete" };

const trust: { title: string; text: ReactNode }[] = [
  {
    title: "Respaldo de un despacho",
    text: `${site.legalBacking}. Letrado colegiado en el ${barShort} con el n.º ${site.provider.barNumber}.`,
  },
  {
    title: "Tarifas publicadas",
    text: (
      <>
        Los honorarios de cada servicio están en la{" "}
        <Link href="/tarifas/" className="text-ink-900 decoration-sand-500 hover:decoration-ink-900 font-medium underline underline-offset-4">
          página de tarifas
        </Link>
        , sin IVA ni tasas.
      </>
    ),
  },
  {
    title: `${countWord[languages.count] ?? languages.count} idiomas`,
    text: `Información y presupuesto en ${languages.text}.`,
  },
  {
    title: `${tools.length} herramientas gratuitas`,
    text: "Evaluadores y calculadoras que se usan sin registro y sin dejar el correo.",
  },
];

const steps = [
  { title: "Nos cuentas tu caso", text: "Con el formulario de tres pasos, con una herramienta gratuita o por teléfono." },
  {
    title: "Diagnóstico y presupuesto",
    text: "Vemos dónde está tu empresa, dónde vendes y qué te falta. El presupuesto es cerrado: alcance, plazos y quién presta cada parte, por escrito.",
  },
  {
    title: "Encargo y altas",
    text: "Firmamos la hoja de encargo y, si hace falta, el mandato de representación. Después tramitamos las altas y los registros de cada país.",
  },
  {
    title: "Plazos y declaraciones",
    text: platformOpen
      ? "Presentamos lo que nos encargas con un calendario de vencimientos, y lo ves todo en tu cuenta."
      : "Presentamos lo que nos encargas con un calendario de vencimientos. Cuando abra la plataforma, también lo verás en tu cuenta.",
  },
];

const never = [
  {
    title: "Empezar un servicio solo porque has pagado",
    text: "Cada encargo se acepta antes por escrito. Si pagas y no lo aceptamos, te devolvemos el importe íntegro.",
  },
  {
    title: "Cobrar o adelantar tus impuestos",
    text: "El IVA lo pagas tú directamente a cada Administración. Te damos importe, plazo e instrucciones de pago.",
  },
  {
    title: "Ocultarte quién presenta fuera de España",
    text: "Las declaraciones españolas las presentamos nosotros. Las de otros países, un colaborador local cuyo nombre conoces antes de empezar.",
  },
  {
    title: "Decir que tu producto «es conforme»",
    text: "Revisamos documentación, etiquetado y obligaciones del GPSR, pero no certificamos productos. Nuestro nombre solo figura como persona responsable después de firmar el mandato.",
  },
  {
    title: "Actuar como intermediario IOSS",
    text: "No lo hacemos. Si tu empresa está fuera de la UE y lo necesitas, te coordinamos con uno.",
  },
  {
    title: "Inventarnos clientes o cifras",
    text: "No verás testimonios ni logotipos de escaparate. Las estimaciones de las herramientas son orientativas y llevan la versión de las reglas que las calculan.",
  },
];

const homeFaqs = [
  {
    q: "¿Trabajáis con empresas de fuera de España?",
    a: `Sí. Atendemos a empresas establecidas en otros países de la UE y fuera de ella que venden en España o en el resto de Europa. La información y el presupuesto están en ${languages.text}.`,
  },
  {
    q: "¿Necesito un representante fiscal en España?",
    a: "Si tu empresa está fuera de la UE y tiene obligaciones de IVA en España, en general sí: lo exige el artículo 164.Uno.7.º de la Ley del IVA, y la Agencia Tributaria indica que hoy la excepción solo alcanza a Noruega. Si tu empresa está en la UE, es voluntario.",
  },
  {
    q: "¿Quién presenta las declaraciones en otros países?",
    a: "Las declaraciones españolas las presentamos nosotros. En otros países trabajamos con colaboradores locales cuando la normativa lo exige, y te decimos quién es en el presupuesto antes de empezar.",
  },
  {
    q: "¿Publicáis precios?",
    a: "Sí. En la página de tarifas están los honorarios orientativos de cada servicio, sin IVA. El importe final depende de los países, los canales y el volumen, y te lo damos cerrado y por escrito antes de empezar.",
  },
  {
    q: "¿Qué es la plataforma y cuánto cuesta?",
    a: `${
      platformOpen ? "Es" : "Es el área privada que estamos preparando:"
    } una cuenta para llevar los registros, los plazos y los documentos de cada país donde vendes. Tendrá un plan gratuito y el plan Control, de ${CONTROL_PRICE.monthly} € al mes o ${CONTROL_PRICE.yearly} € al año sin IVA. Si trabajas con nosotros como asesores, Control va incluido mientras dure el encargo.`,
  },
  {
    q: "¿Quién está detrás?",
    a: `European Commerce Compliance es una línea de servicio de Praetoria. La parte jurídica y fiscal la respalda ${site.legalBacking} y la tecnología, ${site.techPartner}.`,
  },
];

/* ---------- piezas ---------- */

function Heading({ id, title, intro, tone = "light", className = "" }: { id: string; title: ReactNode; intro?: ReactNode; tone?: "light" | "dark"; className?: string }) {
  return (
    <div className={`max-w-3xl ${className}`}>
      <h2 id={id} className="text-display-lg font-semibold text-balance">
        {title}
      </h2>
      {intro ? <p className={`mt-5 text-lg leading-relaxed ${tone === "dark" ? "text-paper-200" : "text-ink-700"}`}>{intro}</p> : null}
    </div>
  );
}

const statusTone = { now: "ok", available: "ok", preparing: "info", soon: "neutral" } as const;

export default function Home() {
  const featured = tools[0];
  const cta = platformCta();
  const toolNames = Object.fromEntries(tools.filter((t) => situations.some((s) => s.toolSlugs.includes(t.slug))).map((t) => [t.slug, t.name]));
  const directory = [
    { title: "Servicios", items: pagesOf("servicio") },
    { title: "Países", items: pagesOf("pais") },
    { title: "Canales de venta", items: pagesOf("marketplace") },
    { title: "Incidencias", items: pagesOf("solucion") },
  ];

  return (
    <>
      <JsonLd
        data={[
          { "@context": "https://schema.org", "@type": "WebSite", "@id": `${site.url}/#web`, name: site.name, url: `${site.url}/`, inLanguage: "es-ES", publisher: { "@id": `${site.url}/#org` } },
          faqLd(homeFaqs),
        ]}
      />

      {/* Hero */}
      <section aria-labelledby="h-hero" className="relative overflow-x-clip">
        <div className="container-page grid items-center gap-14 pt-10 pb-20 lg:grid-cols-12 lg:gap-12 lg:pt-16 lg:pb-28">
          <div className="lg:col-span-6 xl:col-span-6">
            <h1 id="h-hero">
              <span className="text-copper-600 block font-sans text-base font-semibold sm:text-lg">Asesoría fiscal y jurídica para ecommerce internacional</span>
              <span className="sr-only">: </span>
              <span className="text-display-xl mt-5 block animate-[settle-in_600ms_var(--ease-out-soft)_both] font-medium text-balance">Cada país donde vendes, en regla.</span>
            </h1>
            <p className="text-ink-700 mt-7 max-w-xl animate-[rise-in_600ms_var(--ease-out-soft)_120ms_both] text-lg leading-relaxed sm:text-xl">
              IVA, OSS, envases y seguridad de producto para empresas de ecommerce que venden en España y en el resto de Europa, también desde fuera de la UE. Y abogados de{" "}
              {site.legalBacking} para cuando una plataforma bloquea tu cuenta.
            </p>
            <div className="mt-9 flex animate-[rise-in_600ms_var(--ease-out-soft)_200ms_both] flex-col gap-3 sm:flex-row">
              <ButtonLink href="#presupuesto" size="lg" icon="arrowDown">
                Pedir presupuesto
              </ButtonLink>
              <ButtonLink href="/contacto/" size="lg" variant="ghost">
                Hablar con un especialista
              </ButtonLink>
            </div>
            <Link
              href={`/herramientas/${featured.slug}/`}
              className="text-ink-900 decoration-sand-500 hover:decoration-ink-900 mt-6 inline-flex items-center gap-1.5 font-medium underline underline-offset-4"
            >
              O evalúa tus obligaciones gratis, sin registro
            </Link>
          </div>
          <div className="animate-[rise-in_700ms_var(--ease-out-soft)_160ms_both] lg:col-span-6 lg:pl-4 xl:pl-10">
            <ComplianceSheet />
          </div>
        </div>
      </section>

      {/* Franja de confianza: solo hechos comprobables (site.ts, tarifas, idiomas y herramientas publicadas) */}
      <section aria-label="Hechos sobre European Commerce Compliance" className="border-sand-300 bg-paper-50 border-y">
        <dl className="container-page grid gap-x-10 gap-y-7 py-10 sm:grid-cols-2 lg:grid-cols-4 lg:py-12">
          {trust.map((t) => (
            <div key={t.title} className="border-copper-500 border-l-2 pl-4">
              <dt className="font-display text-ink-900 text-lg font-semibold">{t.title}</dt>
              <dd className="text-ink-700 mt-1 text-[0.95rem] leading-relaxed">{t.text}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Presupuesto: el formulario de tres pasos de siempre, justo después del hero */}
      <section aria-labelledby="h-presupuesto" className="container-page grid gap-10 py-20 lg:grid-cols-12 lg:gap-12 lg:py-28">
        <div className="lg:sticky lg:top-28 lg:col-span-5 lg:self-start">
          <Heading
            id="h-presupuesto"
            title="Tu presupuesto, en tres pasos"
            intro="Dinos dónde está tu empresa, dónde vendes y qué necesitas. Te contestamos con un presupuesto cerrado y por escrito."
          />
          <ul className="text-ink-700 mt-8 grid gap-3">
            {["El diagnóstico inicial no tiene coste", "Sin crear cuenta", "Te decimos quién presta cada parte, también fuera de España"].map((x) => (
              <li key={x} className="flex gap-3">
                <Icon name="check" className="text-copper-600 mt-0.5 size-5 shrink-0" />
                {x}
              </li>
            ))}
          </ul>
          <p className="text-ink-700 mt-8">
            ¿Prefieres hablar?{" "}
            <a href={site.phoneHref} className="text-ink-900 decoration-sand-500 hover:decoration-ink-900 font-semibold whitespace-nowrap underline underline-offset-4">
              {site.phone}
            </a>
          </p>
        </div>
        <div id="presupuesto" className="scroll-mt-24 lg:col-span-7">
          <QuickQuote />
        </div>
      </section>

      {/* ¿Cuál es tu situación? */}
      <section aria-labelledby="h-situacion" id="situacion" className="border-sand-300 bg-paper-200/60 scroll-mt-24 border-y">
        <div className="container-page py-20 lg:py-28">
          <Heading
            id="h-situacion"
            title="¿Cuál es tu situación?"
            intro="Elige el perfil que más se parece al de tu empresa. Te enseñamos lo que suele tocar en cada caso y dónde está explicado."
          />
          <div className="mt-10">
            <SituationExplorer tools={toolNames} />
          </div>
        </div>
      </section>

      {/* La plataforma */}
      <section aria-labelledby="h-plataforma" id="plataforma" className="container-page scroll-mt-24 py-20 lg:py-28">
        <div className="grid gap-12 lg:grid-cols-12 lg:gap-16">
          <div className="lg:sticky lg:top-28 lg:col-span-5 lg:self-start">
            {platformOpen ? null : (
              <Pill tone="info" className="mb-5">
                En preparación
              </Pill>
            )}
            <Heading
              id="h-plataforma"
              title="Tus países, registros y plazos en una sola cuenta"
              intro={
                platformOpen
                  ? "El área privada de ECC: los registros, los plazos y los documentos de cada país donde vendes. La usas por tu cuenta o con nosotros como asesores."
                  : "Estamos preparando el área privada de ECC: los registros, los plazos y los documentos de cada país donde vendes, en una cuenta que podrás usar por tu cuenta o con nosotros como asesores."
              }
            />
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <ButtonLink href={cta.href} variant="secondary" size="lg">
                {cta.label}
              </ButtonLink>
              <ButtonLink href="/planes/" variant="ghost" size="lg">
                Ver planes
              </ButtonLink>
            </div>
          </div>
          <ul className="divide-sand-300 border-sand-300 divide-y border-y lg:col-span-7">
            {platformModules.map((m) => {
              const st = featureStatus(m, platformOpen);
              return (
                <li key={m.id} className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-1 py-6">
                  <span className="bg-ink-900 text-paper-50 row-span-2 inline-flex size-11 items-center justify-center rounded-control">
                    <Icon name={m.icon} className="size-5" />
                  </span>
                  <h3 className="font-display text-ink-900 flex flex-wrap items-center gap-x-3 gap-y-1 text-xl font-semibold">
                    {m.name}
                    {st === "soon" ? <Pill tone="neutral">{featureStatusLabel[st]}</Pill> : null}
                  </h3>
                  <p className="text-ink-700 leading-relaxed">{m.text}</p>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* Cómo funciona: es una secuencia real */}
      <section aria-labelledby="h-como" className="bg-ink-900 text-paper-50">
        <div className="container-page py-20 lg:py-28">
          <Heading id="h-como" tone="dark" title="Del primer mensaje a los plazos al día" />
          <ol className="mt-14 grid gap-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
            {steps.map((s, i) => (
              <li key={s.title} className="border-paper-50/20 border-t pt-6">
                <span className="font-display text-copper-500 text-4xl leading-none font-medium tabular-nums" aria-hidden="true">
                  {i + 1}
                </span>
                <h3 className="font-display mt-4 text-xl font-semibold">
                  <span className="sr-only">Paso {i + 1}: </span>
                  {s.title}
                </h3>
                <p className="text-paper-200 mt-2 leading-relaxed">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Planes: adelanto. Importes de src/content/plans.ts (D-055) y de fees.ts para Gestión. */}
      <section aria-labelledby="h-planes" className="container-page py-20 lg:py-28">
        <Heading
          id="h-planes"
          title="Por tu cuenta o con asesor"
          intro="Gratis y Control son planes de autoservicio. Gestión es el servicio con asesor, con los honorarios de la página de tarifas. Empresa se presupuesta a medida. Todos los precios, sin IVA."
        />
        {platformOpen ? null : (
          <p className="border-ink-100 bg-ink-50 text-ink-700 mt-6 max-w-3xl rounded-control border px-4 py-3 text-[0.95rem]">
            Gratis y Control todavía no se pueden contratar: la plataforma está en preparación. Los servicios con asesor sí se contratan ya, con hoja de encargo.
          </p>
        )}
        <ul className="mt-12 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {plans.map((p) => {
            const price = planPriceText(p);
            const service = p.id === "gestion";
            return (
              <li
                key={p.id}
                data-testid={`plan-${p.id}`}
                className={`flex flex-col rounded-card border p-6 ${service ? "border-ink-900 bg-paper-50 shadow-[inset_0_3px_0_var(--color-copper-500)]" : "border-sand-300 bg-paper-50"}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <h3 className="font-display text-ink-900 text-2xl font-semibold">{p.name}</h3>
                  {p.mode === "self-service" && !platformOpen ? <Pill tone={statusTone.preparing}>{featureStatusLabel.preparing}</Pill> : null}
                </div>
                <p className="text-ink-700 mt-1 min-h-[3em] text-[0.93rem] leading-snug">{p.audience}</p>
                <p className="border-sand-300 mt-5 border-t pt-5">
                  <span className="font-display text-ink-900 block text-[1.75rem] leading-tight font-medium tabular-nums">{price.amount}</span>
                  <span className="text-ink-500 mt-1 block text-sm">{price.detail}</span>
                </p>
                <ul className="mt-5 grid gap-2.5 text-[0.93rem]">
                  {p.features.map((f) => {
                    const st = featureStatus(f, platformOpen);
                    // Los planes de autoservicio llevan «En preparación» en la tarjeta; en Gestión se marca función a función.
                    const note = st === "soon" || (st === "preparing" && p.mode === "service") ? featureStatusLabel[st].toLowerCase() : null;
                    return (
                      <li key={f.label} className="flex gap-2.5">
                        <Icon name={note ? "clock" : "check"} className={`mt-0.5 size-4 shrink-0 ${note ? "text-ink-500" : "text-copper-600"}`} />
                        <span className={note ? "text-ink-500" : "text-ink-700"}>
                          {f.label}
                          {note ? <span> ({note})</span> : null}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </li>
            );
          })}
        </ul>
        <div className="mt-10 flex flex-wrap gap-x-8 gap-y-3">
          <Link href="/planes/" className="text-copper-700 inline-flex items-center gap-2 font-semibold underline-offset-4 hover:underline">
            Comparar los planes
            <Icon name="arrowRight" className="size-4" />
          </Link>
          <Link href="/tarifas/" className="text-copper-700 inline-flex items-center gap-2 font-semibold underline-offset-4 hover:underline">
            Ver las tarifas de cada servicio
            <Icon name="arrowRight" className="size-4" />
          </Link>
        </div>
      </section>

      {/* Lo que nunca hacemos: límites legales de docs/COMPETITIVE-FEATURES.md §4.4, contados al cliente */}
      <section aria-labelledby="h-nunca" className="border-sand-300 bg-paper-50 border-y">
        <div className="container-page py-20 lg:py-28">
          <Heading id="h-nunca" title="Lo que nunca hacemos" intro="Límites que ponemos por escrito, porque afectan a tu dinero y a tu responsabilidad." />
          <ul className="mt-12 grid gap-x-12 gap-y-10 md:grid-cols-2 lg:grid-cols-3">
            {never.map((n) => (
              <li key={n.title} className="border-copper-500 border-l-2 pl-5">
                <h3 className="font-display text-ink-900 text-xl leading-snug font-semibold">{n.title}</h3>
                <p className="text-ink-700 mt-2 leading-relaxed">{n.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Índice: servicios, países, canales e incidencias (enlazado interno) */}
      <section aria-labelledby="h-indice" className="container-page py-20 lg:py-28">
        <Heading id="h-indice" title="Servicios, países y canales" />
        <div className="mt-12 grid gap-10 min-[480px]:grid-cols-2 lg:grid-cols-4 lg:gap-8">
          {directory.map((col) => (
            <nav key={col.title} aria-labelledby={`h-indice-${col.title}`}>
              <h3 id={`h-indice-${col.title}`} className="text-ink-500 border-ink-900 border-t-2 pt-4 font-sans text-sm font-semibold">
                {col.title}
              </h3>
              <ul className="mt-3 grid gap-0.5">
                {col.items.map((p) => (
                  <li key={p.slug}>
                    <Link href={pathOf(p)} className="text-ink-900 hover:text-copper-700 inline-block py-1.5 leading-snug underline-offset-4 hover:underline">
                      {p.navLabel}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
      </section>

      {/* Preguntas frecuentes (las mismas del JSON-LD) */}
      <section aria-labelledby="h-faq" className="border-sand-300 bg-paper-50 border-t">
        <div className="container-page grid gap-10 py-20 lg:grid-cols-12 lg:py-28">
          <div className="lg:col-span-4">
            <h2 id="h-faq" className="text-display-md font-semibold">
              Preguntas frecuentes
            </h2>
          </div>
          <div className="lg:col-span-8">
            <FaqList faqs={homeFaqs} />
          </div>
        </div>
      </section>

      {/* Llamada final */}
      <section aria-labelledby="h-final" className="container-page py-16 lg:py-20">
        <div className="bg-ink-900 text-paper-50 relative flex flex-col gap-8 overflow-hidden rounded-card px-6 py-12 sm:px-12 lg:flex-row lg:items-end lg:justify-between lg:px-16 lg:py-16">
          <span aria-hidden="true" className="bg-copper-500 absolute top-0 left-6 h-1 w-24 sm:left-12 lg:left-16" />
          <div className="max-w-2xl">
            <h2 id="h-final" className="text-display-md font-semibold text-balance">
              Cuéntanos dónde vendes y qué necesitas
            </h2>
            <p className="text-paper-200 mt-4 text-lg">Te contestamos con un presupuesto cerrado. Si hay un plazo corriendo o una cuenta bloqueada, llámanos.</p>
          </div>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center lg:flex-col lg:items-end">
            <ButtonLink href="#presupuesto" size="lg" icon="arrowRight">
              Pedir presupuesto
            </ButtonLink>
            <a href={site.phoneHref} className="text-paper-50 inline-flex items-center gap-2 font-semibold underline-offset-4 hover:underline">
              <Icon name="phone" className="text-copper-500 size-4.5" />
              {site.phone}
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
