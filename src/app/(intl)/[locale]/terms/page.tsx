import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LegalDocument } from "@/components/layout/legal-document";
import { legalAlternates, legalPaths } from "@/content/legal/paths";
import { legalDocsPublished } from "@/content/legal/visibility";
import { ogLocale } from "@/content/intl/types";
import { meta } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

/** Solo existe /en/terms/ (el español está en /condiciones/). Los demás idiomas dan 404. */
export const dynamicParams = false;
export const generateStaticParams = () => [{ locale: "en" }];

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (locale !== "en") return {};
  return meta({
    title: "Terms of use and contracting | European Commerce Compliance",
    description: "Terms of the ECC platform: account, plans, Control subscription and cancellation, personalised offers, and what the software estimates and does not cover.",
    path: legalPaths.terms.en,
    index: legalDocsPublished(),
    languages: legalAlternates("terms"),
    ogLocale: ogLocale.en,
  });
}

export default async function Page({ params }: Props) {
  const { locale } = await params;
  if (locale !== "en") notFound();
  return <LegalDocument docKey="terms" locale="en" />;
}
