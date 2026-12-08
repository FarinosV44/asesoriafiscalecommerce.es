import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { IntlQuote } from "@/components/intl/intl-quote";
import { Breadcrumbs, Eyebrow } from "@/components/sections/blocks";
import { Icon } from "@/components/ui/icon";
import { enStaticAlternates, enStaticByKey } from "@/content/intl/en-static";
import { ogLocale } from "@/content/intl/types";
import { ui } from "@/content/intl/ui";
import { site } from "@/content/site";
import { meta } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

/** Solo existe /en/quote/ (D-083): los demás idiomas dan 404. IntlQuote lee el prellenado de la URL en el navegador, así que la página es estática. */
export const dynamicParams = false;
export const generateStaticParams = () => [{ locale: "en" }];

const page = enStaticByKey("quote");

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  if ((await params).locale !== "en") return {};
  return meta({
    title: "Request a quote for e-commerce tax and legal support | ECC",
    description: "Request a quote for international VAT, OSS, EPR, GPSR or legal services for your online shop. Three steps, no sign-up, reply during office hours.",
    path: page.en,
    languages: enStaticAlternates(page),
    ogLocale: ogLocale.en,
  });
}

export default async function QuoteEn({ params }: Props) {
  if ((await params).locale !== "en") notFound();
  return (
    <section className="container-page grid gap-12 pt-8 pb-20 lg:grid-cols-12 lg:pt-12">
      <div className="lg:col-span-5">
        <Breadcrumbs label="Breadcrumb" items={[{ name: ui.en.home, path: "/en/" }, { name: page.label, path: page.en }]} />
        <div className="mt-8">
          <Eyebrow>No-obligation quote</Eyebrow>
        </div>
        <h1 className="text-display-lg font-bold">Tell us your case</h1>
        <p className="text-ink-700 mt-5 text-lg leading-relaxed">
          Three steps. With what you tell us we prepare a fixed quote: scope, deliverables, timing and who provides each part.
        </p>
        <ul className="text-ink-700 mt-8 grid gap-3">
          {["No need to sign up", "You can go back without losing what you ticked", "A professional replies, not a robot"].map((p) => (
            <li key={p} className="flex gap-2.5">
              <Icon name="check" className="text-coral-600 mt-0.5 size-5 shrink-0" /> {p}
            </li>
          ))}
        </ul>
        <p className="text-ink-700 mt-8">
          Want to see the figures before you write to us?{" "}
          <Link href="/en/quote/instant/" className="text-coral-700 font-semibold underline underline-offset-2">
            Build your instant quote
          </Link>
          .
        </p>
        <div className="border-sand-300 mt-10 rounded-[var(--radius-card)] border p-6">
          <p className="font-display font-semibold">Prefer to talk?</p>
          <a href={site.phoneHref} className="text-ink-900 mt-2 block text-2xl font-semibold">{site.phone}</a>
          <a href={`mailto:${site.email}`} className="text-coral-700 mt-1 block underline">{site.email}</a>
        </div>
      </div>
      <div className="lg:col-span-7">
        <IntlQuote locale="en" />
      </div>
    </section>
  );
}
