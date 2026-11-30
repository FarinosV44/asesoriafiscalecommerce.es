import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CalendarTool } from "@/components/tools/calendar-tool";
import { EmbedFrame } from "@/components/tools/embed-context";
import { Dac7Tool, FiscalRepTool, LabellingTool, MarginTool } from "@/components/tools/quick-tools";
import { ToolRunner } from "@/components/tools/tool-runner";
import { VatTool } from "@/components/tools/vat-tool";
import { getTool, tools } from "@/content/tools";
import { site } from "@/content/site";

type Params = { params: Promise<{ slug: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => tools.map((t) => ({ slug: t.slug }));

/** /embed/<herramienta>/: la misma herramienta para un iframe en otra web (portado de Mobility). Nunca se indexa. */
export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const t = getTool((await params).slug);
  if (!t) return {};
  return {
    title: { absolute: `${t.name} · ${site.name}` },
    alternates: { canonical: `${site.url}/herramientas/${t.slug}/` },
    robots: { index: false, follow: true },
  };
}

export default async function EmbedPage({ params }: Params) {
  const t = getTool((await params).slug);
  if (!t) notFound();
  const ref = `utm_source=widget&utm_medium=embed&utm_content=${t.slug}`;
  return (
    <EmbedFrame>
      <div className="mx-auto grid max-w-4xl gap-6 p-4 sm:p-6">
        <h1 className="font-display text-xl font-semibold">{t.name}</h1>
        {t.kind === "calendar" ? <CalendarTool /> : t.kind === "vat" ? <VatTool /> : t.kind === "dac7" ? <Dac7Tool /> : t.kind === "fiscal-rep" ? <FiscalRepTool /> : t.kind === "margin" ? <MarginTool /> : t.kind === "labelling" ? <LabellingTool /> : <ToolRunner tool={t} />}
        <p className="border-sand-300 text-ink-700 flex flex-wrap items-center justify-between gap-2 border-t pt-4 text-sm">
          <span>
            Herramienta de{" "}
            <a href={`${site.url}/herramientas/${t.slug}/?${ref}`} target="_blank" rel="noopener" className="text-ink-900 font-semibold underline underline-offset-4">
              {site.name}
            </a>
          </span>
          <span>Resultado orientativo, no es asesoramiento.</span>
        </p>
      </div>
    </EmbedFrame>
  );
}
