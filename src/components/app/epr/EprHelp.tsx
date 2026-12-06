import { eprCopy } from "@/content/platform/epr-copy";
import { EPR_SERVICE_LINKS } from "@/lib/app/epr-input";
import type { PlatformLang } from "@/lib/platform-lang";
import { buttonClasses } from "@/components/ui/button";
import { AppLink } from "../ui/app-link";
import { Card } from "../ui/card";

/**
 * «Qué hace ECC y qué no» (docs/LEGAL-MATRIX.md filas 4 a 6 y D-029): envases en España, con comprobación previa y mandato escrito;
 * RAEE y pilas, solo con colaborador o tras estudiar el caso (no como servicio directo); y qué es y qué no es esta página.
 */
export function EprHelp({ lang }: { lang: PlatformLang }) {
  const c = eprCopy(lang).help;
  const links = EPR_SERVICE_LINKS[lang];
  const items = [c.packaging, c.other, c.page];
  return (
    <Card title={c.title} testId="epr-help">
      <div className="space-y-5">
        <ul className="grid gap-4 lg:grid-cols-3">
          {items.map((i) => (
            <li key={i.title} className="border-sand-300 bg-cream-100 rounded-card min-w-0 border p-4">
              <h3 className="font-semibold">{i.title}</h3>
              <p className="text-ink-700 mt-1 text-[0.95rem]">{i.text}</p>
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-3 sm:flex-row">
          <AppLink href={links.packaging} className={buttonClasses({ variant: "secondary", className: "w-full sm:w-auto" })}>
            {c.linkPackaging}
          </AppLink>
          <AppLink href={links.representative} className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })}>
            {c.linkRepresentative}
          </AppLink>
        </div>
      </div>
    </Card>
  );
}
