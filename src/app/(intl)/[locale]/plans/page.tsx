import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { PlansPage } from "@/components/plans/plans-page";
import { ogLocale } from "@/content/intl/types";
import { CONTROL_PRICE } from "@/content/plans";
import { site } from "@/content/site";
import { meta } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

/** Solo existe /en/plans/. Los demás idiomas dan 404. */
export const dynamicParams = false;
export const generateStaticParams = () => [{ locale: "en" }];

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (locale !== "en") return {};
  return meta({
    title: "Plans: Free, Control and adviser-led services | ECC",
    description: `Compliance platform plans for ecommerce sellers: Free, Control (€${CONTROL_PRICE.monthly}/month or €${CONTROL_PRICE.yearly}/year excl. VAT), Managed with an adviser, and tailored Enterprise.`,
    path: "/en/plans/",
    index: true,
    languages: { "es-ES": `${site.url}/planes/`, en: `${site.url}/en/plans/`, "x-default": `${site.url}/planes/` },
    ogLocale: ogLocale.en,
  });
}

/** Bajo la CSP estricta con nonce (private-paths.ts): se renderiza por petición. Ver (es)/planes/page.tsx. */
export default async function PlansEn({ params }: Props) {
  const { locale } = await params;
  if (locale !== "en") notFound();
  await connection();
  return <PlansPage locale="en" />;
}
