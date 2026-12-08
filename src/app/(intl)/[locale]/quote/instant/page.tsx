import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { InstantQuotePage } from "@/components/instant-quote/instant-quote-page";
import { INSTANT_QUOTE_COPY } from "@/content/instant-quote";
import { enStaticAlternates, enStaticByKey } from "@/content/intl/en-static";
import { ogLocale } from "@/content/intl/types";
import { indexUnreviewed } from "@/content/site";
import { meta } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

/** Solo existe /en/quote/instant/ (D-083, D-096): los demás idiomas dan 404. La selección se lee de la URL en el navegador, así que la página es estática. */
export const dynamicParams = false;
export const generateStaticParams = () => [{ locale: "en" }];

const page = enStaticByKey("quote-instant");
const copy = INSTANT_QUOTE_COPY.en;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  if ((await params).locale !== "en") return {};
  return meta({ title: copy.meta.title, description: copy.meta.description, path: page.en, languages: enStaticAlternates(page), ogLocale: ogLocale.en, index: indexUnreviewed });
}

export default async function InstantQuoteEn({ params }: Props) {
  if ((await params).locale !== "en") notFound();
  return <InstantQuotePage lang="en" />;
}
