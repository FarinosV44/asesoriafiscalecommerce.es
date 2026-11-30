import { QuickQuote } from "@/components/forms/quick-quote";
import { Breadcrumbs, Eyebrow } from "@/components/sections/blocks";
import { Icon } from "@/components/ui/icon";
import { serviceOptions } from "@/content/catalog";
import { site } from "@/content/site";
import { meta } from "@/lib/seo";

export const metadata = meta({
  title: "Pedir presupuesto de asesoría ecommerce | ECC",
  description: "Solicita presupuesto para IVA internacional, OSS, EPR, GPSR o servicios jurídicos para tu tienda online. Tres pasos, sin registro y con respuesta en horario laboral.",
  path: "/presupuesto/",
});

export default async function QuotePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  // Las herramientas rápidas (D-041) precargan el servicio; solo se aceptan códigos del catálogo.
  const svc = typeof sp.servicio === "string" && serviceOptions.some((o) => o.code === sp.servicio) ? sp.servicio : undefined;
  return (
    <section className="container-page grid gap-12 pt-8 pb-20 lg:grid-cols-12 lg:pt-12">
      <div className="lg:col-span-5">
        <Breadcrumbs items={[{ name: "Inicio", path: "/" }, { name: "Presupuesto", path: "/presupuesto/" }]} />
        <div className="mt-8">
          <Eyebrow>Presupuesto sin compromiso</Eyebrow>
        </div>
        <h1 className="text-display-lg font-bold">Cuéntanos tu caso</h1>
        <p className="text-ink-700 mt-5 text-lg leading-relaxed">
          Tres pasos. Con lo que nos digas preparamos un presupuesto cerrado: alcance, entregables, plazos y quién presta cada parte.
        </p>
        <ul className="text-ink-700 mt-8 grid gap-3">
          {["No hace falta registrarse", "Puedes volver atrás sin perder lo marcado", "Te contesta un profesional, no un robot"].map((p) => (
            <li key={p} className="flex gap-2.5">
              <Icon name="check" className="text-coral-600 mt-0.5 size-5 shrink-0" /> {p}
            </li>
          ))}
        </ul>
        <div className="border-sand-300 mt-10 rounded-[var(--radius-card)] border p-6">
          <p className="font-display font-semibold">¿Prefieres hablar?</p>
          <a href={site.phoneHref} className="text-ink-900 mt-2 block text-2xl font-semibold">{site.phone}</a>
          <a href={`mailto:${site.email}`} className="text-coral-700 mt-1 block underline">{site.email}</a>
        </div>
      </div>
      <div className="lg:col-span-7">
        <QuickQuote variant="page" fromTool={sp.desde === "herramienta"} preset={svc ? { services: [svc] } : undefined} />
      </div>
    </section>
  );
}
