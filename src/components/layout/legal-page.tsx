import type { ReactNode } from "react";
import { Breadcrumbs } from "@/components/sections/blocks";

export function LegalPage({ title, path, children }: { title: string; path: string; children: ReactNode }) {
  return (
    <section className="container-page max-w-3xl pt-8 pb-20 lg:pt-12">
      <Breadcrumbs items={[{ name: "Inicio", path: "/" }, { name: title, path }]} />
      <h1 className="text-display-md mt-8 font-bold">{title}</h1>
      <div className="text-ink-700 mt-8 grid gap-5 leading-relaxed [&_h2]:font-display [&_h2]:text-ink-900 [&_h2]:mt-6 [&_h2]:text-xl [&_h2]:font-semibold [&_ul]:list-disc [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}
