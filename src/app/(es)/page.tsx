import Link from "next/link";
import { ExpressContact } from "@/components/forms/express-contact";
import { QuickQuote } from "@/components/forms/quick-quote";
import { CommitmentsSection } from "@/components/home/commitments-section";
import { PlansTeaser } from "@/components/home/plans-teaser";
import { JsonLd } from "@/components/seo/json-ld";
import { CtaBand, Eyebrow, FaqList, SectionHeading } from "@/components/sections/blocks";
import { EuropeMap } from "@/components/sections/europe-map";
import { ButtonLink } from "@/components/ui/button";
import { Icon, type IconName } from "@/components/ui/icon";
import { intlLocales } from "@/content/intl/types";
import { CONTROL_PRICE } from "@/content/plans";
import { pagesOf, pathOf } from "@/content/registry";
import { site } from "@/content/site";
import { tools } from "@/content/tools";
import { platformLive } from "@/lib/platform";
import { faqLd, meta } from "@/lib/seo";

export const metadata = meta({
  title: "Asesoría fiscal para ecommerce y Amazon: IVA UE, EPR y GPSR | ECC",
  description:
    "IVA en la UE, OSS, registro de envases (EPR), GPSR y abogados para tiendas online y vendedores de Amazon, con el respaldo jurídico de Praetoria Abogados.",
  path: "/",
});

const areas: { icon: IconName; title: string; text: string; href: string; items: string[] }[] = [
  {
    icon: "euro",
    title: "Fiscalidad e IVA",
    text: "IVA en cada país donde tienes stock, ventanilla única y declaraciones al día.",
    href: "/servicios/iva-internacional/",
    items: ["Registros de IVA en la UE y Reino Unido", "OSS e IOSS", "Representación fiscal", "Recuperación de IVA extranjero"],
  },
  {
    icon: "box",
    title: "EPR y envases",
    text: "Registros de productor, sistemas colectivos y declaraciones país a país.",
    href: "/servicios/epr-registro-envases/",
    items: ["Registro de envases en España", "LUCID en Alemania", "IDU en Francia", "Aparatos eléctricos y pilas"],
  },
  {
    icon: "shield",
    title: "Cumplimiento de productos",
    text: "Que tus fichas y productos cumplan el GPSR y la normativa sectorial.",
    href: "/servicios/gpsr-seguridad-productos/",
    items: ["Operador económico responsable", "Información obligatoria", "Marcado CE cuando aplica", "Retiradas y avisos"],
  },
  {
    icon: "scale",
    title: "Servicios jurídicos",
    text: "Abogados para tu tienda, tus contratos y tus conflictos con plataformas.",
    href: "/servicios/abogados-ecommerce/",
    items: ["Textos legales y consumo", "Contratos con proveedores", "Cuentas suspendidas", "Fondos retenidos"],
  },
];

/** Idiomas de atención: español y los de las páginas internacionales («español, inglés, … y neerlandés»). */
const languages = (() => {
  const names = new Intl.DisplayNames("es", { type: "language" });
  const list = ["es", ...intlLocales].map((l) => names.of(l) ?? l);
  return { count: list.length, text: `${list.slice(0, -1).join(", ")} y ${list[list.length - 1]}` };
})();
const countWord: Record<number, string> = { 5: "Cinco", 6: "Seis", 7: "Siete" };

/** «ICAV» a partir de «Ilustre Colegio de Abogados de Valencia (ICAV)». */
const barShort = /\(([^)]+)\)/.exec(site.provider.bar)?.[1] ?? site.provider.bar;

const steps = [
  { n: "01", title: "Nos cuentas tu caso", text: "Con el formulario de tres pasos, una herramienta gratuita o por teléfono." },
  { n: "02", title: "Revisión del caso", text: "Vemos dónde estás, dónde vendes y qué te falta. Estudiarlo para presupuestar no tiene coste." },
  { n: "03", title: "Presupuesto cerrado", text: "Alcance, entregables, plazos y quién presta cada parte. Por escrito." },
  { n: "04", title: "Lo ponemos en marcha", text: "Altas, registros y declaraciones, con un calendario de vencimientos." },
];

// Un solo array para la lista visible y el JSON-LD (FAQPage): no pueden separarse.
const homeFaqs = [
  {
    q: "¿Qué diferencia hay con una gestoría?",
    a: "Una gestoría lleva bien la fiscalidad nacional. Nosotros nos centramos en lo que aparece al vender online fuera de España: IVA en otros países, envases, seguridad de productos y conflictos con plataformas, con abogados en el mismo equipo.",
  },
  {
    q: "¿Trabajáis con empresas de fuera de España?",
    a: `Sí. Atendemos a empresas de otros países de la UE y de fuera de ella que venden en España o en el resto de Europa. La información y el presupuesto, en ${languages.text}.`,
  },
  {
    q: "¿Trabajáis con vendedores pequeños?",
    a: "Sí. Muchos problemas aparecen precisamente al empezar a vender fuera, cuando todavía no hay volumen para un departamento propio.",
  },
  {
    q: "¿Necesito un representante fiscal en España?",
    a: "Si tu empresa está fuera de la UE y tiene obligaciones de IVA en España, en general sí: lo exige el artículo 164.Uno.7.º de la Ley del IVA, y la Agencia Tributaria indica que hoy la excepción solo alcanza a Noruega. Si tu empresa está en la UE, es voluntario.",
  },
  {
    q: "¿Quién presenta las declaraciones en otros países?",
    a: "Las declaraciones españolas las presentamos nosotros. En otros países presenta un colaborador local, que te identificamos en el presupuesto antes de empezar.",
  },
  {
    q: "¿Publicáis precios?",
    a: "Sí. En la página de tarifas están los honorarios orientativos de cada servicio, sin IVA. El importe final depende de los países, los canales y el volumen, y te lo damos cerrado y por escrito antes de empezar.",
  },
  {
    q: "¿Qué es la plataforma y cuánto cuesta?",
    a: platformLive
      ? `Es una cuenta para llevar los registros, los plazos y los documentos de cada país donde vendes. Tiene un plan gratuito y el plan Control, de ${CONTROL_PRICE.monthly} € al mes o ${CONTROL_PRICE.yearly} € al año sin IVA. Si nos contratas como asesores y el encargo incluye la app, Control va incluido mientras dure el encargo.`
      : `Es el área privada que estamos preparando: una cuenta para llevar los registros, los plazos y los documentos de cada país donde vendes. Tendrá un plan gratuito y el plan Control, de ${CONTROL_PRICE.monthly} € al mes o ${CONTROL_PRICE.yearly} € al año sin IVA. Si nos contratas como asesores y el encargo incluye la app, Control irá incluido mientras dure el encargo.`,
  },
  {
    q: "¿Quién está detrás?",
    a: `European Commerce Compliance es una línea de servicio de Praetoria. La parte jurídica y fiscal la respalda ${site.legalBacking} y la tecnología, ${site.techPartner}.`,
  },
];

export default function Home() {
  const countries = pagesOf("pais");
  const marketplaces = pagesOf("marketplace");
  const solutions = pagesOf("solucion");
  const featured = tools[0];

  return (
    <>
      <JsonLd data={faqLd(homeFaqs)} />
      <section className="relative overflow-x-clip">
        <div aria-hidden="true" className="bg-coral-500/8 pointer-events-none absolute -top-40 -right-40 size-[38rem] rounded-full blur-3xl" />
        <div className="container-page relative grid items-start gap-10 pt-10 pb-16 lg:grid-cols-12 lg:gap-12 lg:pt-16 lg:pb-24">
          <div className="lg:sticky lg:top-28 lg:col-span-7 lg:self-start lg:pt-6">
            <Eyebrow>Fiscalidad · EPR · Producto · Derecho</Eyebrow>
            <h1 className="text-display-xl animate-[settle-in_600ms_var(--ease-out-soft)_both] font-bold">
              Asesoría fiscal y jurídica para <span className="text-coral-600">ecommerce internacional</span>
            </h1>
            <p className="text-ink-700 mt-7 max-w-2xl animate-[rise-in_600ms_var(--ease-out-soft)_120ms_both] text-lg leading-relaxed sm:text-xl">
              IVA, EPR y seguridad de producto para vender en España y en el resto de Europa, también si tu empresa está fuera de la UE. Para tiendas online y vendedores de Amazon, Shopify y otros marketplaces, con el respaldo jurídico de {site.legalBacking} para cuando una plataforma te bloquee la cuenta.
            </p>
            <div className="mt-9 flex animate-[rise-in_600ms_var(--ease-out-soft)_220ms_both] flex-col gap-3 sm:flex-row sm:flex-wrap">
              {platformLive ? (
                <ButtonLink href="/registro/" size="lg" variant="primary">
                  Crear cuenta gratis
                </ButtonLink>
              ) : null}
              <ButtonLink href="#presupuesto" size="lg" variant="secondary" icon="arrowRight">
                Solicitar presupuesto
              </ButtonLink>
              <ButtonLink href="#contacto-expres" size="lg" variant="ghost">
                Hablar con un especialista
              </ButtonLink>
            </div>
            <Link
              href={`/herramientas/${featured.slug}/`}
              className="text-ink-900 decoration-sand-500 hover:decoration-ink-900 mt-5 inline-flex items-center gap-1.5 text-[0.95rem] font-semibold underline underline-offset-4"
            >
              Evalúa tus obligaciones gratis
              <Icon name="arrowRight" className="size-4" />
            </Link>
          </div>
          <div id="presupuesto" className="lg:col-span-5">
            <QuickQuote />
          </div>
        </div>
      </section>

      <section aria-label="Respaldo profesional y trámites frecuentes" className="bg-ink-900 text-cream-50">
        <div className="container-page grid gap-10 py-12 lg:grid-cols-12 lg:items-center lg:py-14">
          {/* Solo hechos comprobables: site.ts, tarifas publicadas, idiomas de las páginas y herramientas publicadas */}
          <dl className="grid gap-6 sm:grid-cols-2 lg:col-span-7">
            {[
              { k: "Respaldo jurídico", v: `${site.legalBacking}, letrado colegiado n.º ${site.provider.barNumber} del ${barShort}` },
              { k: "Presupuesto cerrado", v: "Alcance, plazos y quién presta cada parte, por escrito" },
              { k: "Tarifas publicadas", v: "Honorarios orientativos de cada servicio, sin IVA", href: "/tarifas/" },
              { k: `${countWord[languages.count] ?? languages.count} idiomas`, v: languages.text.charAt(0).toUpperCase() + languages.text.slice(1) },
              { k: `${tools.length} herramientas gratuitas`, v: "Sin registro y sin dejar el correo", href: "/herramientas/" },
              { k: "Un solo equipo", v: "IVA, envases, producto y derecho, coordinados" },
            ].map(({ k, v, href }) => (
              <div key={k} className="border-coral-500 border-l-2 pl-4">
                <dt className="font-display text-lg font-semibold">
                  {href ? (
                    <Link href={href} className="decoration-coral-500 hover:decoration-cream-50 underline underline-offset-4">
                      {k}
                    </Link>
                  ) : (
                    k
                  )}
                </dt>
                <dd className="text-cream-200 mt-1 text-[0.95rem]">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="lg:col-span-5">
            <p className="text-coral-500 text-xs font-semibold tracking-[0.14em] uppercase">Trámites más pedidos</p>
            <ul className="mt-4 flex flex-wrap gap-2">
              {[
                ["IVA en Alemania", "/paises/alemania/"],
                ["Alta en OSS", "/servicios/oss-ioss/"],
                ["Registro LUCID", "/soluciones/registro-lucid-alemania/"],
                ["GPSR", "/servicios/gpsr-seguridad-productos/"],
                ["Cuenta de Amazon suspendida", "/soluciones/cuenta-amazon-suspendida/"],
                ["Registro de envases", "/servicios/epr-registro-envases/"],
              ].map(([l, h]) => (
                <li key={h}>
                  <Link href={h} className="border-cream-50/20 hover:border-coral-500 inline-flex min-h-11 items-center gap-1.5 rounded-pill border px-4 text-[0.93rem] font-medium transition-colors">
                    {l}
                    <Icon name="arrowRight" className="text-coral-500 size-4" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>
      <section className="border-sand-300 bg-cream-50 border-y">
        <div className="container-page py-16 lg:py-24">
          <SectionHeading
            eyebrow="Qué hacemos"
            title="Cuatro áreas, un único interlocutor"
            intro="Vender fuera de España toca a la vez a Hacienda, a los registros medioambientales, a la seguridad de los productos y a tus contratos. Lo vemos todo junto para que nada se quede entre dos asesores."
          />
          <ul className="mt-12 grid gap-5 md:grid-cols-2">
            {areas.map((a) => (
              <li key={a.title}>
                <Link href={a.href} className="group border-sand-300 bg-cream-100 hover:border-ink-900 flex h-full flex-col rounded-[var(--radius-card)] border p-7 transition-colors sm:p-8">
                  <div className="flex items-center justify-between">
                    <span className="bg-ink-900 text-cream-50 inline-flex size-12 items-center justify-center rounded-2xl">
                      <Icon name={a.icon} className="size-6" />
                    </span>
                    <Icon name="arrowUpRight" className="text-ink-500 group-hover:text-coral-600 size-6 transition-colors" />
                  </div>
                  <h3 className="font-display mt-6 text-2xl font-semibold">{a.title}</h3>
                  <p className="text-ink-700 mt-2">{a.text}</p>
                  <ul className="mt-5 grid gap-1.5 sm:grid-cols-2">
                    {a.items.map((it) => (
                      <li key={it} className="text-ink-700 flex gap-2 text-[0.93rem]">
                        <span aria-hidden="true" className="bg-coral-500 mt-2 h-1.5 w-1.5 shrink-0 rounded-full" />
                        {it}
                      </li>
                    ))}
                  </ul>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="bg-ink-900 text-cream-50">
        <div className="container-page grid items-center gap-12 py-16 lg:grid-cols-12 lg:py-24">
          <div className="lg:col-span-6">
            <SectionHeading
              tone="dark"
              eyebrow="Mercados"
              title="Desde España, a cada país donde vendes"
              intro="Cada mercado tiene su registro de IVA, su sistema de envases y sus particularidades. Empezamos por los países donde más venden las empresas españolas."
            />
            <ul className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {countries.map((c) => (
                <li key={c.slug}>
                  <Link href={pathOf(c)} className="border-cream-50/15 hover:border-coral-500 hover:bg-cream-50/5 flex items-center justify-between rounded-2xl border px-4 py-3.5 font-semibold transition-colors">
                    {c.navLabel}
                    <Icon name="arrowRight" className="text-coral-500 size-4" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div className="lg:col-span-6">
            <div className="bg-cream-100 rounded-[2rem] p-6 sm:p-8">
              <EuropeMap />
            </div>
          </div>
        </div>
      </section>

      <section className="container-page py-16 lg:py-24">
        <SectionHeading eyebrow="Modalidades" title="Como mejor te encaje" intro="No hace falta cambiar de asesoría para trabajar con nosotros. Puedes encargarnos un trámite suelto o todo el cumplimiento internacional." />
        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Trámite puntual", "Un alta de IVA, un registro de envases o una reclamación concreta."],
            ["Consultoría cerrada", "Antes de abrir la tienda o de entrar en un país nuevo: informe y plan de acción."],
            ["Cumplimiento recurrente", "Declaraciones periódicas de IVA y envases en cada país, con calendario."],
            ["Defensa e incidencias", "Requerimientos, sanciones, cuentas bloqueadas y conflictos con plataformas."],
          ].map(([t, d]) => (
            <li key={t} className="border-sand-300 bg-cream-50 rounded-[var(--radius-card)] border p-6">
              <p className="font-display text-lg font-semibold">{t}</p>
              <p className="text-ink-700 mt-2 text-[0.95rem]">{d}</p>
            </li>
          ))}
        </ul>
      </section>

      <PlansTeaser />

      <section className="container-page py-16 lg:py-24">
        <div className="grid gap-12 lg:grid-cols-12">
          <div className="lg:sticky lg:top-28 lg:col-span-5 lg:self-start">
            <SectionHeading
              eyebrow="Herramientas gratuitas"
              title="Sabe qué te toca antes de hablar con nadie"
              intro="Evaluadores con reglas revisables y resultado inmediato, sin dejar el correo. Si quieres, conviertes el resultado en una solicitud de presupuesto sin repetir datos."
            />
            <ButtonLink href="/herramientas/" variant="ghost" className="mt-8" icon="arrowRight">
              Ver las {tools.length} herramientas
            </ButtonLink>
          </div>
          <ul className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
            {tools.slice(0, 7).map((t, i) => (
              <li key={t.slug} className={i === 0 ? "sm:col-span-2" : undefined}>
                <Link
                  href={`/herramientas/${t.slug}/`}
                  className={`group flex h-full flex-col rounded-[var(--radius-card)] border p-6 transition-colors ${i === 0 ? "bg-coral-500 border-coral-500 text-ink-900" : "border-sand-300 bg-cream-50 hover:border-ink-900"}`}
                >
                  <span className={`text-xs font-semibold tracking-[0.12em] uppercase ${i === 0 ? "" : "text-ink-700"}`}>{t.minutes} min · sin registro</span>
                  <span className="font-display mt-2 text-xl font-semibold">{t.name}</span>
                  {i === 0 ? <span className="mt-2 max-w-lg">{t.intro}</span> : null}
                  <Icon name="arrowRight" className="mt-4 size-5 transition-transform group-hover:translate-x-1" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="border-sand-300 bg-cream-50 border-y">
        <div className="container-page py-16 lg:py-24">
          <SectionHeading eyebrow="Canales de venta" title="Sabemos cómo funciona tu marketplace" />
          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {marketplaces.map((m) => (
              <li key={m.slug}>
                <Link href={pathOf(m)} className="group border-sand-300 bg-cream-100 hover:border-ink-900 flex h-full flex-col rounded-[var(--radius-card)] border p-6 transition-colors">
                  <Icon name="store" className="text-coral-600 size-6" />
                  <span className="font-display mt-4 text-lg font-semibold">{m.navLabel}</span>
                  <span className="text-ink-700 mt-2 text-[0.93rem]">{m.intro.split(". ")[0]}.</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="bg-cream-200">
        <div className="container-page py-16 lg:py-24">
          <SectionHeading eyebrow="Cómo trabajamos" title="Del primer mensaje al calendario de vencimientos" />
          <ol className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((s) => (
              <li key={s.n} className="border-ink-900 border-t-2 pt-5">
                <span className="text-coral-700 font-display text-sm font-bold tracking-widest">{s.n}</span>
                <p className="font-display mt-2 text-xl font-semibold">{s.title}</p>
                <p className="text-ink-700 mt-2">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="contacto-expres" className="container-page scroll-mt-24 py-16 lg:py-24">
        <div className="grid gap-12 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <SectionHeading eyebrow="Incidencias" title="¿Te ha pasado esto?" intro="Cuando hay un plazo corriendo o una cuenta bloqueada, lo primero es no empeorarlo. Escríbenos o llámanos y te decimos qué hacer hoy." />
            <ul className="mt-8 grid gap-2">
              {solutions.map((s) => (
                <li key={s.slug}>
                  <Link href={pathOf(s)} className="group border-sand-300 hover:border-ink-900 flex items-center justify-between gap-4 border-b py-4 text-lg font-medium">
                    {s.navLabel}
                    <Icon name="arrowRight" className="text-coral-600 size-5 shrink-0 transition-transform group-hover:translate-x-1" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div className="lg:col-span-6">
            <p className="font-display mb-4 text-2xl font-semibold">Contacto exprés</p>
            <ExpressContact />
          </div>
        </div>
      </section>

      <section className="container-page py-16 lg:py-24">
        <div className="grid items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <SectionHeading
              eyebrow="Respaldo jurídico"
              title="Detrás hay un despacho de abogados"
              intro="European Commerce Compliance es una línea de servicio de Praetoria. Los asuntos jurídicos y fiscales los firma Praetoria Abogados; la tecnología de la plataforma la desarrolla Praetoria Tecnológica."
            />
            <ButtonLink href="/quienes-somos/" variant="ghost" className="mt-8" icon="arrowRight">
              Conocer al equipo
            </ButtonLink>
          </div>
          <div className="lg:col-span-6">
            <dl className="grid gap-4 sm:grid-cols-2">
              {[
                ["Jurídico y fiscal", site.legalBacking],
                ["Tecnología", site.techPartner],
                ["Teléfono", site.phone],
                ["Correo", site.email],
              ].map(([k, v]) => (
                <div key={k} className={`border-sand-300 bg-cream-50 rounded-[var(--radius-card)] border p-6 ${k === "Correo" || k === "Teléfono" ? "sm:col-span-2" : ""}`}>
                  <dt className="text-ink-500 text-sm">{k}</dt>
                  <dd className="font-display mt-1 text-[1.05rem] font-semibold [overflow-wrap:anywhere]">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      <CommitmentsSection />

      <section className="container-page grid gap-10 pb-8 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <Eyebrow>Preguntas frecuentes</Eyebrow>
          <h2 className="text-display-md font-bold">Antes de pedir presupuesto</h2>
        </div>
        <div className="lg:col-span-8">
          <FaqList faqs={homeFaqs} />
        </div>
      </section>

      <CtaBand title="Tu presupuesto, en tres pasos" text="Dinos dónde vendes y qué necesitas. Te contestamos con un presupuesto cerrado." href="#presupuesto" />
    </>
  );
}
