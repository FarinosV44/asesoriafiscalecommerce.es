import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { IntlExpress } from "@/components/intl/intl-express";
import { Breadcrumbs, Eyebrow } from "@/components/sections/blocks";
import { Icon } from "@/components/ui/icon";
import { enStaticAlternates, enStaticByKey } from "@/content/intl/en-static";
import { ogLocale } from "@/content/intl/types";
import { ui } from "@/content/intl/ui";
import { site } from "@/content/site";
import { meta } from "@/lib/seo";

type Props = { params: Promise<{ locale: string }> };

/** Solo existe /en/contact/ (D-083): los demás idiomas dan 404. */
export const dynamicParams = false;
export const generateStaticParams = () => [{ locale: "en" }];

const page = enStaticByKey("contact");

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  if ((await params).locale !== "en") return {};
  return meta({
    title: "Contact | European Commerce Compliance",
    description: `Speak to an e-commerce tax and legal specialist: phone ${site.phone}, email ${site.email} or the express contact form.`,
    path: page.en,
    languages: enStaticAlternates(page),
    ogLocale: ogLocale.en,
  });
}

export default async function ContactEn({ params }: Props) {
  if ((await params).locale !== "en") notFound();
  return (
    <section className="container-page grid gap-12 pt-8 pb-20 lg:grid-cols-12 lg:pt-12">
      <div className="lg:col-span-5">
        <Breadcrumbs label="Breadcrumb" items={[{ name: ui.en.home, path: "/en/" }, { name: page.label, path: page.en }]} />
        <div className="mt-8">
          <Eyebrow>Express contact</Eyebrow>
        </div>
        <h1 className="text-display-lg font-bold">Speak to a specialist</h1>
        <p className="text-ink-700 mt-5 text-lg leading-relaxed">For urgent matters, or if you would rather explain it by voice. If you leave us your phone number, we call you back.</p>
        <ul className="mt-10 grid gap-4">
          <li>
            <a href={site.phoneHref} className="border-sand-300 bg-cream-50 hover:border-ink-900 flex items-center gap-4 rounded-[var(--radius-card)] border p-5">
              <span className="bg-coral-500 inline-flex size-11 items-center justify-center rounded-full"><Icon name="phone" /></span>
              <span><span className="text-ink-500 block text-sm">Phone</span><span className="font-display text-xl font-semibold">{site.phone}</span></span>
            </a>
          </li>
          <li>
            <a href={`mailto:${site.email}`} className="border-sand-300 bg-cream-50 hover:border-ink-900 flex items-center gap-4 rounded-[var(--radius-card)] border p-5">
              <span className="bg-ink-900 text-cream-50 inline-flex size-11 items-center justify-center rounded-full"><Icon name="mail" /></span>
              <span><span className="text-ink-500 block text-sm">Email</span><span className="font-display text-[0.9rem] font-semibold [overflow-wrap:anywhere] min-[360px]:text-base min-[400px]:text-lg sm:text-xl">{site.email}</span></span>
            </a>
          </li>
        </ul>
      </div>
      <div className="lg:col-span-7">
        <IntlExpress locale="en" />
      </div>
    </section>
  );
}
