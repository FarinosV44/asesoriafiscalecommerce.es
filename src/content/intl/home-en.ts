/**
 * Textos de la portada inglesa (/en/), con las mismas secciones que la española (D-083). Inglés natural, adaptado a quien vende
 * en España desde fuera, sin cifras, clientes ni testimonios inventados. Los importes salen de src/content/plans.ts; los hechos
 * (respaldo, teléfono, número de colegiado) de src/content/site.ts. Los enlaces solo apuntan a páginas inglesas que existen:
 * lo que aún no tiene página inglesa se escribe como texto (src/components/home/home-blocks.tsx) y se enlaza solo cuando
 * `enRegistry` (en-nav.ts) registre su ruta.
 * Revisión jurídica y lingüística pendiente (docs/LEGAL-REVIEW.md); no se muestra al visitante (D-039).
 */
import type { HomeArea, HomeLink } from "@/components/home/home-blocks";
import { CONTROL_PRICE } from "@/content/plans";
import { site } from "@/content/site";
import { enRegistry } from "./en-nav";
import { intlByKey, intlPath } from "./index";
import { toolEnPath, toolsEn, TOOLS_EN_HUB } from "./tools-en";
import type { IntentKey } from "./types";

const page = (k: IntentKey) => {
  const p = intlByKey("en", k);
  if (!p) throw new Error(`Falta la página inglesa ${k}`);
  return { href: intlPath(p), label: p.navLabel };
};

const barShort = /\(([^)]+)\)/.exec(site.provider.bar)?.[1] ?? site.provider.bar;

export const homeEn = {
  hero: {
    quote: "Request a quote",
    express: "Talk to a specialist",
    toolsLink: "Assess your obligations for free",
    account: "Create a free account",
  },
  trust: {
    ariaLabel: "Professional backing and most requested filings",
    facts: (): { k: string; v: string; href?: string }[] => [
      { k: "Legal backing", v: `${site.legalBacking}, lawyer no. ${site.provider.barNumber} of the ${barShort}` },
      { k: "Written quote", v: "Scope, timing and who does what, in writing" },
      { k: "Published plans", v: "Platform plans and prices, excluding VAT", href: "/en/plans/" },
      { k: "Six languages", v: "Spanish, English, French, Italian, German and Dutch" },
      { k: `${toolsEn.length} free tools`, v: "No sign-up and no email needed", href: TOOLS_EN_HUB },
      { k: "One team", v: "VAT, packaging, product and law, coordinated" },
    ],
    chipsTitle: "Most requested filings",
    chips: (): [string, string][] => {
      const oss = toolsEn.find((t) => t.slug === "oss-ioss-checker");
      const c: [string, string][] = [
        [page("vat").label, page("vat").href],
        [page("epr-rep").label, page("epr-rep").href],
        [page("packaging").label, page("packaging").href],
        [page("gpsr").label, page("gpsr").href],
        [page("amazon").label, page("amazon").href],
      ];
      if (oss) c.splice(1, 0, [oss.name, toolEnPath(oss)]);
      return c;
    },
  },
  areas: {
    eyebrow: "What we do",
    title: "Four areas, one point of contact",
    intro:
      "Selling across borders touches the tax authorities, the environmental registers, product safety and your contracts all at once. We look at everything together so that nothing falls between two advisers.",
    list: (): HomeArea[] => [
      {
        icon: "euro",
        title: "Tax and VAT",
        text: "VAT in every country where you hold stock, one-stop-shop returns and filings kept up to date.",
        href: page("vat").href,
        items: ["VAT registrations in the EU and the UK", "OSS and IOSS", "Fiscal representation", "Recovery of foreign VAT"],
      },
      {
        icon: "box",
        title: "EPR and packaging",
        text: "Producer registrations, collective schemes and filings, country by country.",
        href: page("epr-rep").href,
        items: ["Packaging registration in Spain", "LUCID in Germany", "IDU in France", "Electrical equipment and batteries"],
      },
      {
        icon: "shield",
        title: "Product compliance",
        text: "Make sure your listings and products meet GPSR and the sector rules.",
        href: page("gpsr").href,
        items: ["Responsible economic operator", "Mandatory product information", "CE marking where it applies", "Recalls and notices"],
      },
      {
        icon: "scale",
        title: "Legal services",
        text: "Lawyers for your shop, your contracts and your disputes with platforms.",
        href: page("lawyer").href,
        items: ["Legal texts and consumer law", "Supplier contracts", "Suspended accounts", "Withheld funds"],
      },
    ],
  },
  markets: {
    eyebrow: "Markets",
    title: "From Spain, to every country where you sell",
    intro: "Each market has its own VAT registration, packaging system and particularities. We start with Spain and the countries where most online sellers trade across Europe.",
    names: ["Spain", "Germany", "France", "Italy", "Portugal", "United Kingdom", "Netherlands", "Belgium", "Poland"],
    list: (): HomeLink[] => homeEn.markets.names.map((label) => ({ label, href: enRegistry.countries.find((c) => c.label === label)?.href })),
  },
  modalities: {
    eyebrow: "Ways to work with us",
    title: "However suits you best",
    intro: "You do not need to change advisers to work with us. Hand us a single filing or your whole international compliance.",
    items: [
      ["One-off filing", "A VAT registration, a packaging registration or one specific claim."],
      ["Fixed-scope consulting", "Before opening your shop or entering a new country: a report and an action plan."],
      ["Recurring compliance", "Periodic VAT and packaging filings in each country, with a calendar."],
      ["Defence and incidents", "Notices, penalties, blocked accounts and disputes with platforms."],
    ] as [string, string][],
  },
  tools: {
    eyebrow: "Free tools",
    title: "Know what applies before you talk to anyone",
    intro: "Checkers with reviewable rules and an instant result, with no email needed. If you want, you turn the result into a quote request without re-entering your data.",
    cta: (n: number) => `See all ${n} tools`,
    meta: (minutes: number) => `${minutes} min · no sign-up`,
  },
  channels: {
    eyebrow: "Sales channels",
    title: "We know how your marketplace works",
    // Primera frase de la página española de cada canal, traducida.
    items: [
      ["Amazon FBA", "With FBA, Amazon stores your stock and ships the orders."],
      ["Amazon Pan-European FBA", "Switching on Pan-European FBA means accepting that Amazon moves your stock between warehouses in seven countries."],
      ["Shopify", "Shopify calculates taxes, but only with the settings you give it."],
      ["TikTok Shop", "TikTok Shop works like any other marketplace, with its own registration requirements."],
      ["WooCommerce and your own shop", "With your own shop no marketplace warns you: you are responsible for the legal texts, for charging each country's VAT correctly, for invoicing and for registering packaging and products."],
      ["Miravia", "Miravia is the Alibaba group's marketplace focused on Spain."],
      ["Amazon FBM", "With FBM the stock stays in your warehouse and you prepare and ship every order."],
      ["Etsy", "Many Etsy shops start as a hobby and at some point become a business."],
      ["eBay", "On eBay private individuals and businesses sell side by side, and the rules are not the same."],
      ["Dropshipping", "In dropshipping you never touch the product, but to the customer and to the authorities you are the seller."],
      ["Digital products and SaaS", "A course, an ebook or a software subscription are services supplied by electronic means."],
    ] as [string, string][],
  },
  process: {
    eyebrow: "How we work",
    title: "From the first message to the filing calendar",
    steps: [
      { n: "01", title: "You tell us your case", text: "With the three-step form, a free tool or by phone." },
      { n: "02", title: "Case review", text: "We see where you are, where you sell and what is missing. Studying it in order to quote carries no charge." },
      { n: "03", title: "Fixed quote", text: "Scope, deliverables, timing and who delivers each part. In writing." },
      { n: "04", title: "We get it moving", text: "Registrations, filings and returns, with a calendar of deadlines." },
    ],
  },
  incidents: {
    id: "express",
    eyebrow: "Incidents",
    title: "Has this happened to you?",
    intro: "When a deadline is running or an account is blocked, the first rule is not to make it worse. Write to us or call and we will tell you what to do today.",
    list: (): HomeLink[] =>
      [
        "Amazon has suspended my account",
        "Amazon has withheld my funds",
        "I need to register with LUCID",
        "I have an inspection or an official notice",
        "I need to bring my online shop into line with the rules",
        "I need to regularise overdue VAT",
      ].map((label) => ({ label, href: enRegistry.solutions.find((s) => s.label === label)?.href })),
    formTitle: "Express contact",
  },
  backing: {
    eyebrow: "Legal backing",
    title: "A law firm stands behind us",
    intro:
      "European Commerce Compliance is a service line of Praetoria. Legal and tax matters are signed by Praetoria Abogados; the technology of the platform is developed by Praetoria Tecnológica.",
    cta: "Meet the team",
    facts: (): { k: string; v: string; wide?: boolean; href?: string; logo?: { src: string; width: number; height: number } }[] => [
      { k: "Legal and tax", v: site.legalBacking, href: site.legalBackingUrl, logo: site.legalBackingLogo },
      { k: "Technology", v: site.techPartner, href: site.techPartnerUrl, logo: site.techPartnerLogo },
      { k: "Phone", v: site.phone, wide: true, href: site.phoneHref },
      { k: "Email", v: site.email, wide: true, href: `mailto:${site.email}` },
    ],
  },
  faq: {
    eyebrow: "Frequently asked questions",
    title: "Before you request a quote",
  },
  cta: {
    title: "Your quote, in three steps",
    text: "Tell us where you sell and what you need. We reply with a fixed quote.",
  },
};

/** Un solo array para la lista visible y el JSON-LD (FAQPage): no pueden separarse. */
export function homeFaqsEn(platformLive: boolean): { q: string; a: string }[] {
  return [
    {
      q: "How are you different from an ordinary accountancy firm?",
      a: "A general accountant handles domestic taxes well. We focus on what appears when you sell online across borders: VAT in other countries, packaging, product safety and disputes with platforms, with lawyers in the same team.",
    },
    {
      q: "Do you work with companies based outside Spain?",
      a: "Yes. We serve companies from other EU countries and from outside the EU that sell in Spain or elsewhere in Europe. Information and quotes are available in Spanish, English, French, Italian, German and Dutch.",
    },
    {
      q: "Do you work with small sellers?",
      a: "Yes. Many problems appear precisely when you start selling abroad, before there is enough volume to justify an in-house department.",
    },
    {
      q: "Do I need a fiscal representative in Spain?",
      a: "If your company is outside the EU and has VAT obligations in Spain, in general yes: Article 164.One.7 of the Spanish VAT Act requires it, and the Spanish Tax Agency states that the exception now only covers Norway. If your company is in the EU, it is optional.",
    },
    {
      q: "Who files the returns in other countries?",
      a: "We file the Spanish returns ourselves. In other countries a local partner files them, and we name that partner in the quote before we start.",
    },
    {
      q: "Do you publish prices?",
      a: "Yes. The platform plans and their prices, excluding VAT, are on the plans page. For advisory work the final amount depends on the countries, channels and volume, and we give it to you fixed and in writing before we start.",
    },
    {
      q: "What is the platform and how much does it cost?",
      a: platformLive
        ? `It is an account to keep the registrations, deadlines and documents of every country where you sell. It has a free plan and the Control plan, at €${CONTROL_PRICE.monthly} per month or €${CONTROL_PRICE.yearly} per year excluding VAT. If you hire us as advisers and the engagement includes the app, Control is included for as long as the engagement lasts.`
        : `It is the client area we are building: an account to keep the registrations, deadlines and documents of every country where you sell. It will have a free plan and the Control plan, at €${CONTROL_PRICE.monthly} per month or €${CONTROL_PRICE.yearly} per year excluding VAT. If you hire us as advisers and the engagement includes the app, Control will be included for as long as the engagement lasts.`,
    },
    {
      q: "Who is behind this?",
      a: `European Commerce Compliance is a service line of Praetoria. The legal and tax side is backed by ${site.legalBacking} and the technology by ${site.techPartner}.`,
    },
  ];
}
