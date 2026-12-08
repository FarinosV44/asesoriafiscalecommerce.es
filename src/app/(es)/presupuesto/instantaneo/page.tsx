import { InstantQuotePage } from "@/components/instant-quote/instant-quote-page";
import { INSTANT_QUOTE_COPY } from "@/content/instant-quote";
import { alternatesForEsPath } from "@/content/intl";
import { indexUnreviewed } from "@/content/site";
import { meta } from "@/lib/seo";

const copy = INSTANT_QUOTE_COPY.es;

export const metadata = meta({
  title: copy.meta.title,
  description: copy.meta.description,
  path: "/presupuesto/instantaneo/",
  languages: alternatesForEsPath("/presupuesto/instantaneo/"),
  index: indexUnreviewed,
});

/** Presupuesto al instante (D-096). Estática: el navegador lee la selección de la URL, así que no depende de `searchParams`. */
export default function InstantQuoteEs() {
  return <InstantQuotePage lang="es" />;
}
