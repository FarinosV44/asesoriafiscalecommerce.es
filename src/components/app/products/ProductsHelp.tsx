import { productsCopy } from "@/content/platform/products-copy";
import { PRODUCTS_SERVICE_LINKS, RESPONSIBLE_PERSON_REQUEST } from "@/lib/app/product-input";
import type { PlatformLang } from "@/lib/platform-lang";
import { buttonClasses } from "@/components/ui/button";
import { AppLink } from "../ui/app-link";
import { Card } from "../ui/card";

/**
 * «Qué hace esta página y qué hace ECC» (docs/LEGAL-MATRIX.md filas 7 y 8 y D-029): la página guarda lo que dice la empresa; ECC asesora
 * en GPSR y revisa etiquetas como asesor; actuar como persona responsable se estudia producto a producto, con mandato escrito y, si
 * procede, con colaborador técnico. Sin importes, sin colaboradores nombrados y sin ofrecer la persona responsable como botón de alta.
 */
export function ProductsHelp({ lang }: { lang: PlatformLang }) {
  const c = productsCopy(lang).help;
  const items = [c.page, c.advice, c.person];
  return (
    <Card title={c.title} testId="products-help">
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
          <AppLink href={PRODUCTS_SERVICE_LINKS[lang].advice} className={buttonClasses({ variant: "secondary", className: "w-full sm:w-auto" })}>
            {c.linkAdvice}
          </AppLink>
          <AppLink href={RESPONSIBLE_PERSON_REQUEST} className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })}>
            {c.linkPerson}
          </AppLink>
        </div>
      </div>
    </Card>
  );
}
