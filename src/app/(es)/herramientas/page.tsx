import Link from "next/link";
import { Breadcrumbs, CtaBand, Eyebrow } from "@/components/sections/blocks";
import { Icon } from "@/components/ui/icon";
import { tools } from "@/content/tools";
import { meta } from "@/lib/seo";
import { esHubToolsAlternates } from "@/lib/tools-en-seo";

export const metadata = meta({
  title: "Herramientas gratuitas para vendedores online | ECC",
  description: "Evaluadores gratuitos de obligaciones ecommerce, OSS/IOSS, EPR y envases, GPSR y auditoría jurídica de tienda online. Resultado inmediato, sin registro.",
  path: "/herramientas/",
  languages: esHubToolsAlternates(),
});

export default function ToolsHub() {
  return (
    <>
      <section className="container-page pt-8 pb-12 lg:pt-12">
        <Breadcrumbs items={[{ name: "Inicio", path: "/" }, { name: "Herramientas", path: "/herramientas/" }]} />
        <div className="mt-8 max-w-3xl">
          <Eyebrow>Gratis y sin registro</Eyebrow>
          <h1 className="text-display-lg font-bold">Herramientas para saber qué obligaciones tienes</h1>
          <p className="text-ink-700 mt-5 text-lg leading-relaxed">
            Resultado inmediato, separado en obligaciones identificadas, posibles y puntos que requieren revisión profesional. No pedimos tu correo para verlo.
          </p>
        </div>
      </section>
      <section className="container-page">
        <ul className="grid gap-4 md:grid-cols-2">
          {tools.map((t) => (
            <li key={t.slug}>
              <Link href={`/herramientas/${t.slug}/`} className="group border-sand-300 bg-cream-50 hover:border-ink-900 flex h-full flex-col rounded-[var(--radius-card)] border p-7 transition-colors">
                <span className="text-coral-700 text-xs font-semibold tracking-[0.12em] uppercase">{t.minutes} {t.minutes === 1 ? "minuto" : "minutos"}</span>
                <span className="font-display mt-3 text-2xl font-semibold">{t.name}</span>
                <span className="text-ink-700 mt-3 leading-relaxed">{t.intro}</span>
                <span className="text-ink-900 mt-6 inline-flex items-center gap-2 font-semibold">
                  Empezar <Icon name="arrowRight" className="size-4.5 transition-transform group-hover:translate-x-1" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <section className="container-page pt-10">
        <Link href="/herramientas/integrar/" className="group border-sand-300 hover:border-ink-900 flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-card)] border border-dashed p-7 transition-colors">
          <span>
            <span className="font-display block text-xl font-semibold">¿Tienes una gestoría, una agencia o un blog?</span>
            <span className="text-ink-700 mt-1 block">Inserta estas herramientas en tu web, gratis. Copias el código y listo.</span>
          </span>
          <span className="text-ink-900 inline-flex items-center gap-2 font-semibold">
            Ver el código <Icon name="arrowRight" className="size-4.5 transition-transform group-hover:translate-x-1" />
          </span>
        </Link>
      </section>
      <CtaBand title="¿Tu caso no encaja en una herramienta?" text="Cuéntanoslo directamente y te contestamos con un presupuesto." />
    </>
  );
}
