import type { EnInput } from "../en-content";
import { S, src } from "./shared";

const euVatDirective = src(S.ivaDirective, "EU VAT Directive 2006/112/EC (EUR-Lex)");
const gpsr = src(S.gpsr, "Regulation (EU) 2023/988 on general product safety (EUR-Lex)");
const dac7 = src(S.dac7, "Directive (EU) 2021/514 (DAC7) (EUR-Lex)");
const liva = src(S.liva, "Spanish VAT Act 37/1992 (BOE, in Spanish)");
const lssi = src(S.lssi, "Law 34/2002 on information society services (BOE, in Spanish)");
const consumers = src(S.trlgdcu, "Royal Legislative Decree 1/2007, General Consumer Protection Law (BOE, in Spanish)");
const aeatOss = { label: "Spanish Tax Agency, one-stop shop special schemes (in Spanish)", url: S.aeatOss.url };
const amazonVat = { label: "Amazon Seller Central, VAT obligations in Europe", url: S.amazonVat.url };

/** Versión inglesa de los canales de venta (marketplaces.ts, extra.ts y channels.ts), en el mismo orden que el registro español. */
export const marketplacesInput: EnInput[] = [
  {
    es: "amazon-fba",
    updatedAt: "2026-12-12",
    slug: "amazon-fba",
    need: "amazon",
    jurisdiction: "EU",
    navLabel: "Amazon FBA",
    metaTitle: "Tax and legal support for Amazon FBA sellers in Europe",
    metaDescription: "Tax and legal support for Amazon FBA sellers: VAT, transaction reports, stock in other countries, EPR, GPSR and account issues.",
    eyebrow: "Marketplace · Amazon FBA",
    h1: "Tax and legal support for Amazon FBA sellers",
    intro:
      "With FBA, Amazon stores your stock and ships the orders. For tax purposes, every warehouse is a place where you are selling. We review your Amazon reports and tell you what you have to declare, where and when.",
    highlights: [
      "Reading the VAT Transactions Report (VTR)",
      "VAT registrations in the countries where you have a warehouse",
      "EPR and GPSR, so that Amazon does not block your listings",
      "Defence against deactivations and held funds",
    ],
    sections: [
      {
        h2: "Three set-ups, three tax treatments",
        body: [
          "With FBA in a single country, your stock sits in one warehouse and you sell from there to that country and, at a distance, to the rest. With the European Fulfilment Network (EFN), stock stays in your own country but Amazon ships to other marketplaces. With Pan-European FBA, Amazon spreads your stock across warehouses in several countries, and every transfer is an intra-EU movement of goods.",
        ],
      },
      {
        h2: "What we usually find",
        body: ["When we review FBA sellers' accounts, almost the same problems come up every time:"],
        bullets: [
          "Stock transfers not declared on form 349 (the Spanish listing of intra-EU operations)",
          "Sales from foreign warehouses declared in the OSS",
          "VAT rates set up wrongly for each product category",
          "No packaging registration in Germany or France",
        ],
      },
      {
        h2: "Amazon's VAT services programme",
        body: [
          "Amazon offers, through third parties, to manage VAT registrations and returns. It can be useful, but it does not review your situation in Spain or your accounts. We work with your Seller Central data, alongside your accountant or in their place.",
        ],
      },
      {
        h2: "Packaging: LUCID, IDU and the Spanish register",
        body: [
          "Amazon checks that your packaging is registered before it lets you sell in some marketplaces. In Germany it asks for the LUCID registration number and in France for the unique identifier (IDU) of each category. Without it, sales in that country can be blocked even if your VAT is in order.",
          "In Spain, whoever places packaging on the market registers in the Producer Register, packaging section. With FBA that covers the box and wrapping the product travels in to the warehouse and the customer.",
        ],
        cta: { text: "Selling from abroad or need a representative in Spain?", label: "EPR authorised representative in Spain", href: "/en/epr-authorised-representative-spain/" },
      },
      {
        h2: "GPSR: what your listing must show",
        body: [
          "Regulation (EU) 2023/988 on general product safety has applied since 13 December 2024. To sell a consumer product in the EU you need an economic operator established in the EU who answers for it, and the online listing must show the manufacturer, that responsible person, the product identification and its warnings (art. 19).",
          "Amazon asks for this data in Seller Central and takes down listings that lack it. If you manufacture outside the EU or buy from a Chinese supplier, the responsible person is the first thing to sort out.",
        ],
        cta: { text: "See what you are missing:", label: "GPSR compliance in Spain", href: "/en/gpsr-compliance-spain/" },
      },
      {
        h2: "DAC7: what Amazon reports to the tax authorities",
        body: [
          "Since 2023 marketplaces report their sellers' details and earnings to the tax authorities every year (the DAC7 Directive; in Spain, form 238). The Spanish Tax Agency matches those figures against your VAT and income or corporate tax returns.",
          "If your Amazon sales do not match what you declared, a request for information usually follows. Differences can come from sales in other countries or from VAT that Amazon declares on your behalf in some cases.",
        ],
      },
    ],
    faqs: [
      {
        q: "What VAT do I pay with Amazon FBA?",
        a: "It depends on where the stock is held. With stock in Spain, sales to Spanish customers carry Spanish VAT. With stock in another country you need a VAT number there and declare the local sales in that country; the transfer from Spain is declared as an intra-EU operation on form 349. Sales to consumers in other EU countries are a different case: if you are established only in Spain and ship only from Spain, they carry Spanish VAT up to 10,000 euros a year and, above that, the VAT of the customer's country through the OSS. That threshold does not apply if you are established or hold stock in another country, or if you are based outside the EU, where the marketplace is usually the deemed supplier. Check your case.",
      },
      {
        q: "Does Amazon charge and pay the VAT for me?",
        a: "Only in specific cases, such as sales by non-established sellers or low-value imports. In every other case, you declare the VAT.",
      },
      {
        q: "Can I sell on Amazon Spain with FBA as a sole trader (autónomo)?",
        a: "Yes. The VAT obligations are the same as for a company.",
      },
    ],
    sources: [euVatDirective, amazonVat, gpsr, { label: "Zentrale Stelle Verpackungsregister (LUCID)", url: "https://www.verpackungsregister.org/" }],
  },
  {
    es: "amazon-paneuropeo",
    slug: "amazon-pan-european-fba",
    need: "amazon",
    jurisdiction: "EU",
    notes: "The list of Pan-European FBA storage countries is subject to change by Amazon.",
    navLabel: "Amazon Pan-European FBA",
    metaTitle: "Amazon Pan-European FBA: VAT registrations and obligations",
    metaDescription: "What Pan-European FBA means: VAT registrations in Germany, France, Italy, Poland and Czechia, stock transfers, EPR and returns.",
    eyebrow: "Marketplace · Pan-European FBA",
    h1: "Amazon Pan-European FBA: VAT registrations and obligations in each country",
    intro:
      "Switching on Pan-European FBA means accepting that Amazon will move your stock between warehouses in seven countries. Sales go up. So do your obligations. We prepare them before you switch it on, not after.",
    highlights: [
      "Registrations in the countries where Amazon can store your stock",
      "Declarations of intra-EU transfers",
      "EPR in each destination market",
      "One consolidated tax calendar",
    ],
    sections: [
      {
        h2: "What Amazon requires and what the law requires",
        body: [
          "Amazon asks for VAT numbers in the storage countries before it activates the programme. The law goes further: every transfer of your own stock to another country is treated like an intra-EU supply, which has to be declared in the country of origin and in the country of destination.",
        ],
      },
      {
        h2: "Alternatives",
        body: [
          "It is not always worth it. For some sellers the European Fulfilment Network is better, with stock in a single country and distance sales through the OSS. We run the numbers on your sales by market before you decide.",
        ],
      },
    ],
    faqs: [
      {
        q: "Can I exclude countries from Pan-European FBA?",
        a: "Amazon allows you to exclude some. Its conditions change, so check them in Seller Central when you activate the programme.",
      },
      {
        q: "How much does it cost to keep the registrations up to date?",
        a: "It depends on the number of countries and on your volume. Once we know where you will store stock, we give you a fixed annual quote per country.",
      },
    ],
    sources: [euVatDirective, amazonVat],
  },
  {
    es: "shopify",
    slug: "shopify",
    need: "vat",
    jurisdiction: "Spain / EU",
    navLabel: "Shopify",
    metaTitle: "Shopify tax set-up: VAT, OSS and the legal texts of your shop",
    metaDescription: "Tax and legal set-up for Shopify stores selling in Spain and Europe: tax by country, OSS, invoices, terms of sale, privacy and cookies.",
    eyebrow: "Platform · Shopify",
    h1: "Tax and legal requirements for Shopify stores in Spain and Europe",
    intro:
      "Shopify calculates taxes, but it does so with the settings you give it. If the settings are wrong, you charge the wrong VAT all over Europe. We help you get them right and bring the legal texts of your shop up to standard.",
    highlights: [
      "Tax settings by country and product",
      "OSS once you pass EUR 10,000 in the EU",
      "Correct invoicing of orders",
      "Terms of sale, privacy and cookies",
    ],
    sections: [
      {
        h2: "Taxes in Shopify",
        body: [
          "With your own shop there is no marketplace acting as the taxable person. You are responsible for applying the right VAT to every sale. Once you pass the EU-wide threshold, you have to apply the rate of the customer's country and declare it in the OSS.",
        ],
      },
      {
        h2: "Legal texts and apps",
        body: [
          "Shopify's templates do not cover Spanish rules. We review your legal notice, terms of sale, withdrawal rights, guarantees, privacy and cookies, and we check what data your installed apps send out.",
        ],
      },
    ],
    faqs: [
      {
        q: "Does Shopify file my VAT returns?",
        a: "No. It calculates the tax at checkout. You or your adviser file the returns.",
      },
      {
        q: "Do I need EPR if I only sell through Shopify?",
        a: "Yes. In your own shop you are the one placing the packaging on the market in each country.",
      },
    ],
    sources: [euVatDirective, lssi, consumers],
  },
  {
    es: "tiktok-shop",
    slug: "tiktok-shop",
    need: "lawyer",
    jurisdiction: "Spain / EU",
    navLabel: "TikTok Shop",
    metaTitle: "Selling on TikTok Shop in Spain: VAT, requirements and duties",
    metaDescription: "Tax, EPR, GPSR and consumer-law duties for selling on TikTok Shop in Spain and other European countries. Diagnosis and quote.",
    eyebrow: "Marketplace · TikTok Shop",
    h1: "Selling on TikTok Shop: tax and product obligations in Europe",
    intro:
      "TikTok Shop works like any other marketplace, with its own onboarding requirements. VAT, packaging and product-safety duties are the same as on Amazon. And advertising with creators has its own rules.",
    highlights: [
      "Tax requirements for opening a seller account",
      "VAT on sales and on commissions",
      "EPR and GPSR for each market",
      "Advertising with creators and influencers",
    ],
    sections: [
      {
        h2: "VAT and invoicing",
        body: [
          "Your sales to consumers follow the general rules: Spanish VAT if the customer is in Spain, and the OSS once you pass the EU-wide threshold. The commissions the platform invoices you must be treated correctly in your returns.",
        ],
      },
      {
        h2: "Commercial content",
        body: [
          "Collaborations with creators are commercial communications and have to be identified as such. We review the agreements and the messages about the product, especially in cosmetics, food and health.",
        ],
      },
    ],
    faqs: [
      {
        q: "Do I need a company to sell on TikTok Shop?",
        a: "The platform allows sole-trader and company accounts depending on the country. Check the current requirements in its seller centre.",
      },
      {
        q: "Does TikTok Shop withhold the VAT on my sales?",
        a: "Only when the platform acts as the taxable person, for example on sales by non-established sellers. For a Spanish seller selling in Spain, the VAT is yours.",
      },
    ],
    sources: [euVatDirective, gpsr, lssi],
  },
  {
    es: "woocommerce",
    slug: "woocommerce",
    need: "lawyer",
    jurisdiction: "Spain / EU",
    notes: "Confirm the Verifactu calendar in force.",
    navLabel: "WooCommerce and your own shop",
    metaTitle: "WooCommerce online shop: legal and tax requirements",
    metaDescription: "What your own WooCommerce shop needs: legal texts, cookies, VAT and OSS, invoicing, returns, packaging and product safety.",
    eyebrow: "Marketplaces",
    h1: "Your own WooCommerce shop: the legal and tax basics you need",
    intro:
      "With your own shop there is no marketplace to warn you: you are responsible for the legal texts, for charging the right VAT in each country, for invoicing and for registering packaging and products. In return, you control the relationship with the customer.",
    highlights: [
      "Legal notice, terms, privacy and cookies",
      "Destination VAT and OSS above EUR 10,000",
      "Invoicing and invoicing systems",
      "Packaging and GPSR, which nobody does for you",
    ],
    sections: [
      {
        h2: "Texts and the checkout process",
        body: [
          "The Spanish e-commerce law (LSSI) requires you to identify the company on the website. Consumer law calls for complete pre-contractual information, a purchase button that states the obligation to pay, an order confirmation and the 14-day right of withdrawal. Non-technical cookies need prior consent.",
        ],
      },
      {
        h2: "VAT and invoicing",
        body: [
          "Set up taxes by destination country if you pass EUR 10,000 of sales to consumers in other EU countries, and declare through the OSS. Also check the timetable of the new invoicing-system rules (Verifactu), which affect the software you issue invoices with.",
        ],
      },
      {
        h2: "Product and packaging",
        body: [
          "Your product page must comply with the GPSR, and your shipments make you a packaging producer in every country they reach. On Amazon some of this data is asked for at onboarding; in your own shop nobody checks until an inspection arrives.",
        ],
      },
    ],
    faqs: [
      {
        q: "Are the legal-text templates that come with my theme enough?",
        a: "They are usually incomplete or written for another country. They should be adapted to your real business.",
      },
      {
        q: "Does WooCommerce calculate the VAT of other countries correctly?",
        a: "It can, if you set it up with each country's rates and the OSS logic. The tool does not decide for you when you pass the threshold.",
      },
    ],
    sources: [
      lssi,
      consumers,
      aeatOss,
      { label: "Spanish Tax Agency, invoicing software systems (Verifactu) (in Spanish)", url: "https://sede.agenciatributaria.gob.es/Sede/iva/sistemas-informaticos-facturacion-verifactu.html" },
    ],
  },
  {
    es: "miravia",
    slug: "miravia",
    need: "vat",
    jurisdiction: "Spain",
    notes: "Verify the current Miravia seller conditions.",
    navLabel: "Miravia",
    metaTitle: "Selling on Miravia: tax and legal requirements",
    metaDescription: "What you need to sell on Miravia: tax registration, VAT, what the platform reports to the tax authority, packaging, GPSR and terms of sale.",
    eyebrow: "Marketplaces",
    h1: "Selling on Miravia: the tax and legal points before you open your shop",
    intro:
      "Miravia is the Alibaba group's marketplace focused on Spain. Like any platform, it asks for tax details at onboarding, reports your sales to the tax authority and expects you to comply with packaging, product-safety and consumer rules.",
    highlights: [
      "Registration as a company or sole trader",
      "VAT on your sales and on commission invoices",
      "DAC7: what the platform reports to the tax authority",
      "Packaging, GPSR and terms of sale",
    ],
    sections: [
      {
        h2: "Registration and VAT",
        body: [
          "You need to be registered with the tax authority and social security, or to operate through a company. Sales to Spanish customers carry Spanish VAT, which you declare. Check how the platform invoices its commissions so you can treat them correctly in your returns.",
        ],
      },
      {
        h2: "What the tax authority knows",
        body: [
          "Under DAC7, marketplaces report their sellers' details and income to the tax administration. If you sell regularly without being registered, the information will reach the authority anyway.",
        ],
      },
      {
        h2: "Product",
        body: [
          "As a seller you are the producer of the packaging you ship and, if you import, the importer for GPSR purposes. The platform may ask you for the manufacturer's details and for the responsible person in the EU.",
        ],
      },
    ],
    faqs: [
      {
        q: "Can I sell on Miravia as a private individual?",
        a: "For regular activity you need to be registered. The platform is designed for professional sellers and brands.",
      },
      {
        q: "What data does Miravia send to the tax authority?",
        a: "What DAC7 requires: identification, income, number of transactions and commissions, among other items.",
      },
    ],
    sources: [dac7, liva, gpsr],
  },
  {
    es: "temu",
    slug: "temu",
    need: "vat",
    jurisdiction: "Spain / EU",
    notes: "No Temu-specific conditions are stated: check whether to cite its local seller programme. Confirm the three-year guarantee and the 14-day withdrawal period.",
    navLabel: "Temu",
    metaTitle: "Selling on Temu with stock in Spain: VAT, packaging and GPSR",
    metaDescription: "What applies if you sell on Temu with stock in Spain or the EU: VAT on your sales, what the platform reports, packaging, GPSR and consumer rights.",
    eyebrow: "Marketplaces",
    h1: "Selling on Temu with stock in Spain: VAT, packaging and product safety",
    intro:
      "Temu is known for selling from factories outside the EU, but it also works with sellers who hold stock in Europe. If that is you, the rules are those of any marketplace: you declare the VAT on your sales, the platform reports what you earn to the tax authorities, and packaging and product safety must be in order before you list.",
    highlights: [
      "Spanish VAT with stock in Spain; OSS for other EU countries above EUR 10,000",
      "DAC7: Temu reports your earnings to the tax authorities",
      "Packaging: you are the producer of what you ship",
      "GPSR: manufacturer, EU responsible person and warnings on the listing",
    ],
    sections: [
      {
        h2: "VAT on your sales",
        body: [
          "If your company is established in Spain and ships from a Spanish warehouse to Spanish customers, you charge Spanish VAT and declare it. Sales to consumers in other EU countries follow the EUR 10,000 a year rule: below it, Spanish VAT; above it, each country's VAT through the One-Stop Shop (OSS).",
          "Things change if the seller is not established in the EU. The platform can then become the one that declares the VAT on those sales as the deemed supplier (art. 14a of the VAT Directive). If you sell from stock outside the EU, check your case before listing.",
        ],
        cta: { text: "Need a Spanish VAT number?", label: "Spanish VAT registration", href: "/en/vat-registration-spain/" },
      },
      {
        h2: "What Temu reports to the tax authorities",
        body: [
          "Like any marketplace, Temu must report its sellers' details and earnings every year under DAC7. The Spanish Tax Agency matches them against your returns, so your platform sales should match what you declare.",
        ],
      },
      {
        h2: "Packaging and product safety",
        body: [
          "You are the producer of the packaging you ship to the customer and must be in the Spanish Producer Register. If you import the goods yourself from China or another non-EU country, you are also the importer under Regulation (EU) 2023/988 on general product safety (GPSR).",
          "The online listing must show the manufacturer, the EU responsible person, the product identification and its warnings (art. 19 GPSR). Marketplaces have their own duties with this data and can ask for it or remove the listing.",
        ],
        cta: { text: "Selling from abroad and need a representative in Spain?", label: "EPR authorised representative in Spain", href: "/en/epr-authorised-representative-spain/" },
      },
      {
        h2: "Terms of sale and consumer rights",
        body: [
          "Even if the platform takes the payment, the sales contract is yours. Customers have 14 days to withdraw from an online purchase, and new products carry a three-year legal guarantee. Your terms of sale and returns policy must respect that.",
        ],
      },
    ],
    faqs: [
      { q: "Do I need a VAT number to sell on Temu?", a: "If you are a business in Spain you already have a tax ID and declare VAT on your sales. To sell to businesses in other countries or receive platform invoices without VAT, you also need to be in the Spanish register of intra-EU operators (ROI)." },
      { q: "Does Temu charge the VAT on my sales?", a: "Only in specific cases, mainly with sellers established outside the EU. If you are established in Spain, you declare the VAT on your sales." },
      { q: "Does the same apply to AliExpress?", a: "The VAT, DAC7, packaging and GPSR rules are the same for any marketplace. What changes are each platform's own terms, which are worth reading before you open the shop." },
    ],
    sources: [liva, euVatDirective, dac7, gpsr, consumers],
  },
  {
    es: "amazon-fbm",
    slug: "amazon-fbm",
    need: "amazon",
    jurisdiction: "Spain / EU",
    notes: "Confirm Amazon's current requirements for EPR numbers on FBM.",
    navLabel: "Amazon FBM",
    metaTitle: "Amazon FBM: VAT, packaging and duties when you ship yourself",
    metaDescription: "What changes when you sell on Amazon with your own shipping (FBM): VAT and OSS, packaging in each destination country, GPSR and returns.",
    eyebrow: "Marketplaces",
    h1: "Amazon FBM: what falls to you when you do the shipping",
    intro:
      "With FBM the stock stays in your own warehouse and you pack and ship every order. That saves you VAT registrations in other countries for storage, but it does not free you from the OSS, from the packaging you send into each country, or from answering to the customer.",
    highlights: [
      "No stock abroad, no VAT registration for warehousing",
      "OSS once you pass EUR 10,000 of sales to EU consumers",
      "Packaging: you are the producer in every country you ship to",
      "Delivery times, returns and complaints are yours",
    ],
    sections: [
      {
        h2: "VAT: Spain and the one-stop shop",
        body: [
          "While your stock is in Spain, sales to Spanish customers carry Spanish VAT and you do not need a VAT number in another country for storage. Sales to consumers in other EU countries count towards the EUR 10,000 threshold; once you pass it, you charge the VAT of the customer's country and declare it through the OSS.",
          "Amazon's fees are invoiced to you by a company in another EU country. As a business or sole trader, those invoices are handled with the reverse charge and usually require registration in the ROI (the Spanish register of intra-EU operators) and form 349. It is a very common oversight at the start.",
        ],
      },
      {
        h2: "Packaging and product registers",
        body: [
          "If you ship a parcel to Germany or France, the packaging arrives there and you are the one placing it on the market. Amazon asks for the packaging registration number (LUCID in Germany, the unique identifier in France) to sell in those countries, FBM included.",
          "If you sell electrical equipment, batteries or textiles, each country has its own register on top of the packaging one.",
        ],
      },
      {
        h2: "The customer is yours",
        body: [
          "With FBM you answer for the delivery times you show, for returns and for the 14-day right of withdrawal. Account metrics (late shipments, cancellations) depend on you, and a bad run can end in a suspension.",
        ],
      },
    ],
    faqs: [
      { q: "Does FBM spare me from registering for the OSS?", a: "No. The OSS depends on how much you sell to consumers in other EU countries, not on who does the shipping." },
      { q: "Do I need packaging registration in Germany if I ship from Spain?", a: "Yes, if the parcel reaches a German consumer. Your LUCID registration and the contract with a dual system are your responsibility." },
      { q: "Can I combine FBM and FBA?", a: "Yes. A common set-up is to keep FBM for bulky or slow-moving products. Check where your FBA stock ends up, because that can oblige you to register in other countries." },
    ],
    sources: [euVatDirective, aeatOss, src(S.lucid, "Zentrale Stelle Verpackungsregister (LUCID)"), { label: "Amazon, seller plans and fees (in Spanish)", url: S.amazonPricing.url }],
  },
  {
    es: "etsy",
    slug: "etsy",
    need: "vat",
    jurisdiction: "Spain / EU",
    notes: "Verify which entity invoices Etsy's fees and the cases in which Etsy collects VAT.",
    navLabel: "Etsy",
    metaTitle: "Selling on Etsy from Spain: VAT, EU sales and DAC7",
    metaDescription: "What you need to sell on Etsy as a maker or shop: tax registration, VAT on your sales, Etsy invoices from Ireland, ROI, DAC7 and packaging.",
    eyebrow: "Marketplaces",
    h1: "Selling on Etsy from Spain: VAT, sales to other countries and what Etsy reports to the tax authority",
    intro:
      "Many Etsy shops start as a hobby and at some point become a business. The line is drawn by regularity, not by the platform. From there on you need registration, VAT, commission invoices and, under DAC7, Etsy already reports your sales.",
    highlights: [
      "Hobby or business: where the difference lies",
      "Commissions invoiced from Ireland",
      "DAC7: sales and income reported to the tax authority",
      "Shipping abroad: VAT and packaging",
    ],
    sections: [
      {
        h2: "When you have to register",
        body: [
          "If you sell regularly to earn income, it is an economic activity: you register with the tax authority and, as a general rule, in the self-employed scheme. Occasionally selling things you own is not the same as making and selling pieces every week.",
        ],
      },
      {
        h2: "VAT and Etsy's invoices",
        body: [
          "Sales to Spanish customers carry Spanish VAT. So do sales to customers in other EU countries, until the total passes EUR 10,000 a year; after that, the VAT of the customer's country through the OSS.",
          "Etsy invoices its fees from Ireland. If you are registered, those invoices are declared under the reverse charge, and you need to be in the ROI and file form 349.",
        ],
      },
      {
        h2: "DAC7 and product",
        body: [
          "Etsy reports to the tax administration the details of sellers who exceed 30 sales or EUR 2,000 in the year. If the income you declare does not match what the platform reports, requests for information follow.",
          "Even if you make things by hand, your product has to be safe (GPSR) and, if you ship to other countries, you can be a packaging producer there.",
        ],
      },
    ],
    faqs: [
      { q: "Do I have to be self-employed to sell on Etsy?", a: "If it is a regular activity, as a general rule yes. If you occasionally sell things you already owned, no. Each case has to be looked at." },
      { q: "Does Etsy collect the VAT for me?", a: "Only in specific cases, such as some sales to countries outside the EU with their own rules. For a seller established in Spain who sells in the EU, you declare the VAT." },
    ],
    sources: [
      dac7,
      liva,
      { label: "Etsy, fees and payments", url: "https://www.etsy.com/legal/fees/" },
      { label: "European Commission, VAT number validation (VIES)", url: "https://ec.europa.eu/taxation_customs/vies/" },
    ],
  },
  {
    es: "ebay",
    slug: "ebay",
    need: "vat",
    jurisdiction: "Spain / EU",
    notes: "Confirm the guarantee periods for second-hand goods (consumer law) and eBay's current requirements.",
    navLabel: "eBay",
    metaTitle: "Selling on eBay as a professional: VAT, DAC7 and guarantees",
    metaDescription: "Private or professional eBay seller: when there is an economic activity, VAT and OSS, commissions from another EU country, DAC7, guarantees and returns.",
    eyebrow: "Marketplaces",
    h1: "Selling on eBay as a professional: tax and buyer rights",
    intro:
      "Private individuals and businesses live side by side on eBay, and the rules are not the same. If you sell as a professional, you must identify yourself as one, apply consumer rights and keep your VAT up to date. And eBay reports your sales to the tax authority.",
    highlights: [
      "Private or business account",
      "Legal guarantee and 14-day right of withdrawal",
      "VAT, OSS and commissions under the reverse charge",
      "DAC7: 30 sales or EUR 2,000 a year",
    ],
    sections: [
      {
        h2: "Private or professional",
        body: [
          "Occasionally selling your own things is not an activity. Buying to resell, or making to sell, is. If you are a professional and present yourself as a private seller, you risk losing the account and you face claims for the consumer rights you did not offer.",
        ],
      },
      {
        h2: "Guarantees, returns and auctions",
        body: [
          "As a professional seller, a consumer buyer has 14 days to withdraw and a three-year legal guarantee on new products. Auctions do not exempt you. On second-hand goods a shorter period can be agreed, never below one year.",
        ],
      },
      {
        h2: "VAT and DAC7",
        body: [
          "VAT follows the general rules: Spanish VAT up to EUR 10,000 of sales to consumers in other EU countries and, above it, the VAT of the destination country through the OSS. For used goods there is a special VAT scheme that can lower the cost considerably.",
          "eBay reports to the tax authority the details of those who exceed 30 sales or EUR 2,000 in the calendar year.",
        ],
      },
    ],
    faqs: [
      { q: "What is the special scheme for used goods?", a: "A VAT scheme in which you are taxed on the margin between purchase and sale, not on the full price. It comes with invoicing and record-keeping requirements." },
      { q: "Does eBay ask me for anything under DAC7?", a: "Your identification and tax details. If you do not provide them, it may limit the account or withhold payments." },
    ],
    sources: [dac7, consumers, liva, { label: "eBay, selling on eBay.es (in Spanish)", url: "https://www.ebay.es/sl/sell" }],
  },
  {
    es: "dropshipping",
    slug: "dropshipping",
    need: "vat",
    jurisdiction: "Spain / EU",
    notes: "Confirm the deemed-supplier cases (article 14a of the VAT Directive) and the wording on customs duties.",
    navLabel: "Dropshipping",
    metaTitle: "Dropshipping legally: VAT, IOSS, customs and product rules",
    metaDescription: "What dropshipping from Spain has to get right: who the seller is, IOSS for consignments up to EUR 150, customs, GPSR and guarantees.",
    eyebrow: "Marketplaces",
    h1: "Dropshipping: who answers for the VAT, the customs and the product",
    intro:
      "In dropshipping you never touch the product, but to the customer and to the tax authority you are the seller. That includes import VAT, guarantees, product safety and packaging. It all has to be settled before you launch ads.",
    highlights: [
      "Seller in the eyes of the customer, even if the supplier ships",
      "IOSS for shipments from outside the EU worth up to EUR 150",
      "Customs and delivery surprises above EUR 150",
      "GPSR: an economic operator in the EU",
    ],
    sections: [
      {
        h2: "If your supplier ships from outside the EU",
        body: [
          "Consignments of up to EUR 150 can go with VAT collected at the time of purchase and declared through the IOSS. Without IOSS, the customer pays the VAT and a handling fee on receiving the parcel, and many refuse it. Since 1 July 2026, those consignments also pay a customs duty of EUR 3 per item. Above EUR 150 there is full customs clearance and, depending on the product, tariffs.",
          "If you sell through a marketplace, in some cases the platform is the one declaring the VAT on those imports. Know which case is yours so you do not charge it twice.",
        ],
      },
      {
        h2: "If your supplier has a warehouse in the EU",
        body: [
          "The sale usually counts as an intra-EU distance sale or as a domestic sale in the warehouse's country. It depends on who transports the goods and from where, and sometimes it obliges you to register in that country.",
        ],
      },
      {
        h2: "Product and customer",
        body: [
          "The GPSR requires an economic operator established in the EU to be identified on the product. If your supplier is Chinese, that role can end up being yours. The 14-day withdrawal right and the three-year legal guarantee are also yours, even if the supplier does not accept returns.",
        ],
      },
    ],
    faqs: [
      { q: "Do I need IOSS to do dropshipping?", a: "It is not mandatory, but without it the customer pays the VAT on receiving the parcel. For low-value shipments it usually pays off." },
      { q: "Am I liable if the product is defective?", a: "Towards the customer, yes. You can then claim from the supplier, but that does not change what you owe the consumer." },
      { q: "Do I have to pay for packaging if the supplier ships?", a: "In many countries the person responsible is whoever sells to the final consumer. Check each destination country." },
    ],
    sources: [euVatDirective, { label: "Regulation (EU) 952/2013, Union Customs Code (EUR-Lex)", url: "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32013R0952" }, gpsr, consumers],
  },
  {
    es: "productos-digitales-saas",
    slug: "digital-products-saas",
    need: "vat",
    jurisdiction: "Spain / EU",
    notes: "Confirm article 24b of Regulation 282/2011 (location evidence) and the digital-content withdrawal rule in consumer law.",
    navLabel: "Digital products and SaaS",
    metaTitle: "VAT on digital products and SaaS in the EU: OSS and B2B",
    metaDescription: "VAT on online courses, ebooks, templates and software subscriptions: EUR 10,000 threshold, OSS, location evidence, B2B sales, VIES and withdrawal.",
    eyebrow: "Marketplaces",
    h1: "Digital products and SaaS: VAT in the EU and customer rights",
    intro:
      "A course, an ebook or a software subscription is a service supplied electronically. For VAT, what counts is where the customer is, whether it is a business or a consumer, and how you prove it. For the consumer, it matters when they lose the right to withdraw.",
    highlights: [
      "Consumer customers: VAT of their country above EUR 10,000",
      "Business customers: reverse charge and VIES",
      "Evidence of the customer's location",
      "Withdrawal rights on digital content",
    ],
    sections: [
      {
        h2: "Consumer customers",
        body: [
          "Up to EUR 10,000 a year of sales to consumers in other EU countries (adding goods and electronic services together), you apply Spanish VAT. Above it, the VAT of the customer's country, declared through the OSS every quarter.",
          "You must be able to prove where each customer is: billing address, IP address, the country of the bank or the card. Above the threshold, two pieces of evidence that do not contradict each other are required.",
        ],
      },
      {
        h2: "Business customers",
        body: [
          "If the customer is a business in another EU country with a valid VAT number, the invoice goes without VAT under the reverse charge. Check the number in VIES and keep the proof; to invoice this way you need to be in the ROI and report it on form 349.",
        ],
      },
      {
        h2: "Withdrawal and terms",
        body: [
          "A consumer loses the right to withdraw from digital content only if they give their express consent to start immediately and acknowledge that they lose that right. Without that checkbox in the purchase flow, they can return it within 14 days. For subscriptions, review automatic renewals and how to cancel.",
        ],
      },
    ],
    faqs: [
      { q: "Do platforms like Gumroad or app stores charge the VAT for me?", a: "Some act as the seller towards the customer and account for the VAT. Others only collect on your behalf. Check each one's terms." },
      { q: "Is a course with live classes an electronic service?", a: "Not always. If there is significant real-time human intervention, it may be taxed under another rule. It is one of the cases worth reviewing." },
    ],
    sources: [
      euVatDirective,
      { label: "Implementing Regulation (EU) 282/2011 on VAT (EUR-Lex)", url: "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32011R0282" },
      aeatOss,
      consumers,
    ],
  },
];
