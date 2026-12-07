import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Breadcrumbs, CtaBand, Eyebrow, SectionHeading } from "@/components/sections/blocks";
import { JsonLd } from "@/components/seo/json-ld";
import { enStaticAlternates, enStaticByKey } from "@/content/intl/en-static";
import { enQuoteHref } from "@/content/intl/en-nav";
import { ogLocale } from "@/content/intl/types";
import { ui } from "@/content/intl/ui";
import { site } from "@/content/site";
import { meta } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

/** Solo existe /en/about/ (D-083): los demás idiomas dan 404. */
export const dynamicParams = false;
export const generateStaticParams = () => [{ locale: "en" }];

const page = enStaticByKey("about");

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  if ((await params).locale !== "en") return {};
  return meta({
    title: "About us | European Commerce Compliance and Praetoria",
    description: "European Commerce Compliance is Praetoria's service line for e-commerce companies: tax, EPR, product compliance and legal services.",
    path: page.en,
    languages: enStaticAlternates(page),
    ogLocale: ogLocale.en,
  });
}

export default async function AboutEn({ params }: Props) {
  if ((await params).locale !== "en") notFound();
  const p = site.provider;
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Person",
          name: p.lawyer,
          jobTitle: `Lawyer, member no. ${p.barNumber} of the ${p.bar}`,
          worksFor: { "@type": "LegalService", name: p.tradeName, legalName: p.legalName, taxID: p.taxId },
          alumniOf: { "@type": "CollegeOrUniversity", name: "Universitat de València" },
          url: `${site.url}${page.en}`,
        }}
      />
      <section className="container-page pt-8 pb-16 lg:pt-12">
        <Breadcrumbs label="Breadcrumb" items={[{ name: ui.en.home, path: "/en/" }, { name: page.label, path: page.en }]} />
        <div className="mt-8 max-w-3xl">
          <Eyebrow>About us</Eyebrow>
          <h1 className="text-display-lg font-bold">A Praetoria service line dedicated to e-commerce</h1>
          <p className="text-ink-700 mt-6 text-lg leading-relaxed">
            We saw online sellers ending up with three or four different advisers: one for Spanish VAT, another for Germany, nobody for packaging, and yet another lawyer when Amazon blocked the account. European Commerce Compliance brings all of that together in one team.
          </p>
        </div>
      </section>
      <section className="bg-cream-50 border-sand-300 border-y">
        <div className="container-page grid gap-10 py-16 lg:grid-cols-2 lg:py-20">
          <div>
            <SectionHeading eyebrow="Legal backing" title={site.legalBacking} />
            <p className="text-ink-700 mt-5 leading-relaxed">
              The law firm that provides and signs the legal and tax services. When a procedure requires a professional in the destination country, we coordinate it and tell you who is involved before we start.
            </p>
            <p className="text-ink-700 mt-3 leading-relaxed">
              You can learn about the firm and its other practice areas on the website of{" "}
              <a href={site.legalBackingUrl} className="text-coral-700 font-semibold underline underline-offset-4">
                Praetoria Abogados in Valencia
              </a>{" "}
              (in Spanish).
            </p>
          </div>
          <div>
            <SectionHeading eyebrow="Technology" title={site.techPartner} />
            <p className="text-ink-700 mt-5 leading-relaxed">
              It develops the platform, the free tools and, in due course, the private area from which our clients will follow their cases and deadlines.
            </p>
          </div>
        </div>
      </section>
      <section className="container-page grid gap-10 py-16 lg:grid-cols-12 lg:py-20" aria-labelledby="lawyer">
        <div className="lg:col-span-4">
          <Eyebrow>Who signs</Eyebrow>
          <h2 id="lawyer" className="text-display-md font-bold">{p.lawyer}</h2>
          <p className="text-ink-700 mt-3 font-medium">Lawyer, member no. {p.barNumber} of the {p.bar}</p>
        </div>
        <div className="text-ink-700 grid gap-4 leading-relaxed lg:col-span-8">
          <p>
            He is the lawyer responsible for the legal and tax services of European Commerce Compliance and the director of {p.legalName}, the company that provides them under the trade name {p.tradeName}.
          </p>
          <p>
            He holds a law degree from the Universitat de València and has been a member of the Valencia Bar Association since 2008. Every case is reviewed and signed by a lawyer; when a procedure requires a professional from another country, we tell you who it is before we start.
          </p>
          <aside aria-labelledby="verify-bar" className="border-sand-300 bg-cream-50 mt-2 rounded-xl border p-6">
            <h3 id="verify-bar" className="text-ink-900 font-semibold">Check for yourself</h3>
            <p className="mt-2">Bar membership is public. Search for &ldquo;Farinós Ibáñez&rdquo; in either of these two official registers:</p>
            <ul className="mt-4 grid gap-3">
              <li>
                <a href="https://www.abogacia.es/servicios-abogacia/censo-de-letrados/" rel="noopener noreferrer" target="_blank" className="text-coral-700 font-semibold underline underline-offset-4">
                  Register of lawyers of the Spanish General Council of the Bar (in Spanish)
                </a>
              </li>
              <li>
                <a href="https://e-justice.europa.eu/topics/find-legal-professional/lawyers_es" rel="noopener noreferrer" target="_blank" className="text-coral-700 font-semibold underline underline-offset-4">
                  European e-Justice Portal lawyer search (European Commission)
                </a>
                <span className="text-ink-500 block text-sm">Choose Spain as the country; useful if you are hiring from another EU member state.</span>
              </li>
            </ul>
          </aside>
        </div>
      </section>
      <CtaBand title="Shall we talk about your case?" text="We reply with a diagnosis and a fixed quote." href={enQuoteHref()} cta={ui.en.quoteCta} orCall={ui.en.orCall} />
    </>
  );
}
