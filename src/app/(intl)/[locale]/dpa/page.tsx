import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LegalDocument } from "@/components/layout/legal-document";
import { legalAlternates, legalPaths } from "@/content/legal/paths";
import { legalDocsPublished } from "@/content/legal/visibility";
import { ogLocale } from "@/content/intl/types";
import { meta } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

/** Solo existe /en/dpa/ (el español está en /encargo-tratamiento/). Los demás idiomas dan 404. */
export const dynamicParams = false;
export const generateStaticParams = () => [{ locale: "en" }];

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (locale !== "en") return {};
  return meta({
    title: "Data processing agreement | European Commerce Compliance",
    description: "Data processing agreement (Article 28 GDPR) for business customers of the ECC platform: data covered, duties, sub-processors and the end of the engagement.",
    path: legalPaths.dpa.en,
    index: legalDocsPublished(),
    languages: legalAlternates("dpa"),
    ogLocale: ogLocale.en,
  });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  if (locale !== "en") notFound();
  return <LegalDocument docKey="dpa" locale="en" />;
}
