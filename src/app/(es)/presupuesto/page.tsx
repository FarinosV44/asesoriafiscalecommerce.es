import Link from "next/link";
import { QuickQuote } from "@/components/forms/quick-quote";
import { Breadcrumbs, Eyebrow } from "@/components/sections/blocks";
import { Icon } from "@/components/ui/icon";
import { site } from "@/content/site";
import { diagnosisFromPrefill, parseQuotePrefill } from "@/lib/prefill";
import { quoteSelectionFromPrefill, servicesToAddFromPrefill } from "@/lib/prefill-state";
import { alternatesForEsPath } from "@/content/intl";
import { meta } from "@/lib/seo";

export const metadata = meta({
  title: "Pedir presupuesto de asesoría ecommerce | ECC",
  description: "Pide presupuesto para IVA internacional, OSS, EPR, GPSR o servicios jurídicos de tu tienda online. Tres pasos, sin registro y respuesta en horario laboral.",
  path: "/presupuesto/",
  languages: alternatesForEsPath("/presupuesto/"),
});

export default async function QuotePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  // Enlaces prellenados (MCP, herramientas rápidas D-041): solo códigos del catálogo, sin datos personales.
  // El diagnóstico se valida y se evalúa aquí, en servidor, con las reglas vigentes; al cliente llegan la selección y el diagnóstico con sus hallazgos.
  const parsed = parseQuotePrefill(sp);
  const selection = quoteSelectionFromPrefill(parsed);
  const addServices = servicesToAddFromPrefill(parsed); // `servicio` (singular) suma; solo `servicios` sustituye
  const diagnosis = parsed.diagnosis ? diagnosisFromPrefill(parsed.diagnosis) : undefined;
  const prefill = Object.keys(selection).length || addServices.length || diagnosis ? { selection, addServices, ...(diagnosis ? { diagnosis } : {}) } : undefined;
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
        <p className="text-ink-700 mt-8">
          ¿Quieres ver las cifras antes de escribirnos?{" "}
          <Link href="/presupuesto/instantaneo/" className="text-coral-700 font-semibold underline underline-offset-2">
            Calcula tu presupuesto al instante
          </Link>
          .
        </p>
        <div className="border-sand-300 mt-10 rounded-[var(--radius-card)] border p-6">
          <p className="font-display font-semibold">¿Prefieres hablar?</p>
          <a href={site.phoneHref} className="text-ink-900 mt-2 block text-2xl font-semibold">{site.phone}</a>
          <a href={`mailto:${site.email}`} className="text-coral-700 mt-1 block underline">{site.email}</a>
        </div>
      </div>
      <div className="lg:col-span-7">
        <QuickQuote variant="page" fromTool={sp.desde === "herramienta"} prefill={prefill} />
      </div>
    </section>
  );
}
