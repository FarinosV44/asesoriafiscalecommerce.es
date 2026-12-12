import type { EnInput } from "../en-content";
import { S, src } from "./shared";

/** Versión inglesa de src/content/pages/countries.ts y de Bélgica y Polonia (extra.ts). Mismos hechos; redactada para vendedores internacionales. */
export const countriesInput: EnInput[] = [
  {
    es: "espana",
    slug: "spain",
    need: "vat",
    jurisdiction: "Spain",
    navLabel: "Spain",
    metaTitle: "Selling online in Spain: VAT, packaging and consumer rules",
    metaDescription: "Tax and regulatory obligations for selling online in Spain: VAT number, OSS, packaging registration, plastic packaging tax and consumer law.",
    eyebrow: "Country · Spain",
    h1: "Selling online in Spain: VAT, packaging registration and consumer law",
    intro:
      "For a Spanish company the starting point is familiar. For a foreign seller on Amazon.es, or one with stock in Madrid or Barcelona, it is not. This page sums up what needs to be in order.",
    highlights: [
      "Spanish VAT number for non-established companies",
      "Packaging registration (Registry of Product Producers)",
      "Special tax on non-reusable plastic packaging",
      "Legal texts that meet Spanish e-commerce and consumer law",
    ],
    sections: [
      {
        h2: "Tax",
        body: [
          "A non-established company that stores goods in Spain or makes local sales needs a Spanish tax ID (NIF) and registration in the census of business owners (form 036). It files VAT returns using forms 303 and 390. If the company is based outside the EU, it generally has to appoint a tax representative as well.",
          "A Spanish company that sells to consumers in other EU countries has to watch the EUR 10,000 threshold. Once it is exceeded, VAT is due in the country of the customer through the One-Stop Shop, OSS (form 369).",
        ],
      },
      {
        h2: "Packaging and waste",
        body: [
          "Royal Decree 1055/2022 requires the producer of the product to register in the packaging section of the Registry of Product Producers and to file an annual declaration. Commercial packaging, including the boxes you ship to consumers, falls within the extended producer responsibility (EPR) system.",
          "Law 7/2022 also created a special tax on non-reusable plastic packaging. It affects whoever manufactures, imports or acquires such packaging from another EU member state.",
        ],
      },
      {
        h2: "Consumers and data protection",
        body: [
          "The shop has to display the information required by the Spanish e-commerce law (LSSI), its terms of sale, the 14-day right of withdrawal, the legal guarantee, and its privacy and cookie policies.",
        ],
      },
    ],
    faqs: [
      {
        q: "I sell on Amazon.es from France with no stock in Spain. Do I need a Spanish VAT number?",
        a: "If you only make distance sales and you are in the OSS, normally not. If Amazon moves your stock to Spanish warehouses, you do.",
      },
      {
        q: "Does the plastic tax affect me if I buy my boxes in Spain?",
        a: "The taxpayer is the manufacturer, the importer or the intra-EU acquirer. If you buy from a Spanish supplier, the tax is included in the price and you do not self-assess it, although it pays to keep the paperwork.",
      },
    ],
    sources: [
      src(S.liva, "Spanish VAT Act 37/1992 (BOE, in Spanish)"),
      src(S.rdEnvases, "Royal Decree 1055/2022 on packaging and packaging waste (BOE, in Spanish)"),
      src(S.ley7, "Law 7/2022 on waste and contaminated soils (BOE, in Spanish)"),
      src(S.lssi, "Law 34/2002 on information society services (BOE, in Spanish)"),
      src(S.trlgdcu, "Royal Legislative Decree 1/2007, General Consumer Protection Law (BOE, in Spanish)"),
    ],
  },
  {
    es: "alemania",
    slug: "germany",
    need: "vat",
    jurisdiction: "Germany",
    notes: "Verify the competent tax office for Spanish companies and the filing frequency in force.",
    navLabel: "Germany",
    metaTitle: "German VAT for online sellers: registration, returns and LUCID",
    metaDescription: "German VAT number (USt-IdNr.), returns, LUCID packaging registration and the dual system for selling on Amazon.de and online shops in Germany.",
    eyebrow: "Country · Germany",
    h1: "German VAT, returns and LUCID for selling online in Germany",
    intro:
      "Germany is the largest e-commerce market in the EU and one of the strictest. If you hold stock there you need a German VAT number. If you sell to consumers, you need LUCID and a dual system before your first shipment.",
    highlights: [
      "VAT registration with the competent tax office",
      "Periodic and annual returns",
      "LUCID registration and a contract with a dual system",
      "Tax certificate for marketplaces",
    ],
    sections: [
      {
        h2: "VAT in Germany",
        body: [
          "Foreign companies register with a tax office assigned according to their country of origin. For Spanish companies it is the Finanzamt Kassel-Hofgeismar. After registration you receive a tax number and, where relevant, an EU VAT number (USt-IdNr.).",
          "Advance returns are generally filed monthly or quarterly depending on volume, and there is an annual return. Marketplaces may ask for proof of registration, and liability for unpaid VAT can reach them.",
        ],
      },
      {
        h2: "Packaging: LUCID and the dual system",
        body: [
          "The German Packaging Act (VerpackG) requires you to register in LUCID, the register of the Zentrale Stelle Verpackungsregister, before you place packaging on the market. For packaging that ends up with households you also have to sign up with a dual system and report the quantities in both places.",
          "Since July 2022, marketplaces must check that their sellers are registered.",
        ],
      },
      {
        h2: "Other common obligations",
        body: [
          "Electrical equipment (ElektroG, registration with stiftung ear) and batteries (BattG) have their own registers, with an authorised representative if you are not established in Germany.",
        ],
      },
    ],
    faqs: [
      {
        q: "Can I register in LUCID myself?",
        a: "Yes. The registration is personal and cannot be delegated to a third party. We prepare the data and guide you through the process, and we handle the dual system and the declarations.",
      },
      {
        q: "Do I need an adviser in Germany if I am in the OSS?",
        a: "If you hold no stock in Germany, the OSS covers your distance sales. As soon as there is a warehouse there, you need German registration and returns.",
      },
    ],
    sources: [
      src(S.bzst, "Federal Central Tax Office (BZSt)"),
      src(S.lucid, "Zentrale Stelle Verpackungsregister (LUCID)"),
      src(S.ivaDirective, "EU VAT Directive 2006/112/EC (EUR-Lex)"),
    ],
  },
  {
    es: "francia",
    slug: "france",
    need: "vat",
    jurisdiction: "France",
    navLabel: "France",
    metaTitle: "French VAT and EPR (IDU) for e-commerce sellers",
    metaDescription: "VAT registration in France, tax representative for non-EU sellers and the EPR unique identifier (IDU) for packaging and other products sold online.",
    eyebrow: "Country · France",
    h1: "French VAT registration and the EPR unique identifier for online sellers",
    intro:
      "France pioneered extended producer responsibility and has more EPR categories than any other country. If you sell there, the number you will be asked for most often is the unique identifier (IDU).",
    highlights: [
      "VAT registration with the service for foreign businesses",
      "Tax representative for companies outside the EU",
      "Unique identifier (IDU) for each EPR category",
      "Triman logo and sorting information",
    ],
    sections: [
      {
        h2: "VAT in France",
        body: [
          "Foreign companies with obligations in France register with the DGFiP service for foreign businesses. Companies established outside the EU generally have to appoint an accredited tax representative.",
        ],
      },
      {
        h2: "EPR and the unique identifier",
        body: [
          "Each producer subject to an EPR category (packaging, electrical equipment, textiles, furniture, toys and others) must join an eco-organisation and obtain an IDU, which has to appear in its terms of sale. Marketplaces must collect their sellers' IDU or bear the contribution themselves.",
          "Products subject to labelling carry the Triman logo and waste-sorting information.",
        ],
      },
    ],
    faqs: [
      {
        q: "Does one IDU cover all my categories?",
        a: "No. You obtain one IDU for each EPR category in which you place products on the market.",
      },
      {
        q: "What happens if I have no IDU?",
        a: "The marketplace may block your products or declare the contribution and pass it on to you. There are also administrative penalties.",
      },
    ],
    sources: [
      src(S.impots, "Direction générale des Finances publiques (impots.gouv.fr)"),
      src(S.ademe, "French ministry of ecological transition, EPR and the unique identifier (IDU)"),
    ],
  },
  {
    es: "italia",
    slug: "italy",
    need: "vat",
    jurisdiction: "Italy",
    navLabel: "Italy",
    metaTitle: "Italian VAT for online sellers: partita IVA and packaging labels",
    metaDescription: "VAT registration in Italy for Amazon sellers and online shops, direct identification or tax representative, and environmental labelling of packaging.",
    eyebrow: "Country · Italy",
    h1: "Italian VAT registration for online sellers and environmental labelling",
    intro:
      "Italy requires a VAT registration from anyone who stores goods on its territory, and it has its own environmental labelling system for packaging. EU companies can identify themselves directly.",
    highlights: [
      "Direct identification or tax representative",
      "Periodic returns and communications",
      "Environmental labelling of packaging",
      "Membership of CONAI and its consortia",
    ],
    sections: [
      {
        h2: "VAT in Italy",
        body: [
          "A company established in another EU member state can obtain an Italian VAT number by direct identification with the Agenzia delle Entrate. Companies outside the EU generally appoint a tax representative.",
        ],
      },
      {
        h2: "Packaging",
        body: [
          "Packaging destined for the Italian market must carry environmental labelling information on its composition and recycling route. EPR for packaging is managed through CONAI and its consortia.",
        ],
      },
    ],
    faqs: [
      {
        q: "Does direct identification mean I need an office in Italy?",
        a: "No. It is precisely the route for EU companies with no establishment in Italy.",
      },
      {
        q: "Do I have to relabel my boxes to sell in Italy?",
        a: "If your packaging does not carry the required environmental information, yes. We check which details have to appear and whether they can be provided in digital form.",
      },
    ],
    sources: [src(S.agenzia, "Agenzia delle Entrate"), src(S.ivaDirective, "EU VAT Directive 2006/112/EC (EUR-Lex)")],
  },
  {
    es: "portugal",
    slug: "portugal",
    need: "vat",
    jurisdiction: "Portugal",
    notes: "Confirm the packaging management entity and the regional VAT rates in force.",
    navLabel: "Portugal",
    metaTitle: "Portuguese VAT for online sellers: registration and duties",
    metaDescription: "When you need a Portuguese VAT number, how the OSS works for sales to Portugal and which packaging duties apply when you sell online there.",
    eyebrow: "Country · Portugal",
    h1: "Portuguese VAT: when to register and what to declare if you sell online",
    intro:
      "For many Spanish shops, Portugal is the first foreign market. If you ship from Spain to Portuguese consumers, the OSS is normally enough. If you hold stock there, you need a Portuguese VAT number.",
    highlights: [
      "Distance sales from Spain through the OSS",
      "VAT registration if there is a warehouse in Portugal",
      "VAT rates for the mainland, the Azores and Madeira",
      "Packaging and waste management",
    ],
    sections: [
      {
        h2: "Sales from Spain",
        body: [
          "Sales to Portuguese consumers from a warehouse in Spain are distance sales. They count towards the EU-wide EUR 10,000 threshold and, once it is exceeded, Portuguese VAT applies and is declared in the OSS from Spain.",
          "Watch the rates: Portugal has different rates on the mainland and in the autonomous regions of the Azores and Madeira, and the delivery address decides which one applies.",
        ],
      },
      {
        h2: "Stock in Portugal",
        body: [
          "If you keep goods in Portugal and sell from there, the sale is domestic and you need to register with the Autoridade Tributária e Aduaneira. Companies from other EU member states do not usually need a tax representative.",
        ],
      },
      {
        h2: "Packaging",
        body: [
          "Portugal has its own extended producer responsibility system for packaging. We check whether your shipments make you a producer there and which management entity you need to join.",
        ],
      },
    ],
    faqs: [
      {
        q: "Can I sell to Portugal without a Portuguese VAT number?",
        a: "Yes, if you ship from Spain and hold no stock there. Below the threshold you charge Spanish VAT; above it, Portuguese VAT through the OSS.",
      },
      {
        q: "Which rate do I apply to a customer in Madeira?",
        a: "Madeira's rate, which differs from the mainland rate. Your shop has to apply the rate according to the delivery address.",
      },
    ],
    sources: [
      src(S.ivaDirective, "EU VAT Directive 2006/112/EC (EUR-Lex)"),
      src(S.ossPortal, "European Commission, VAT One-Stop Shop (OSS)"),
      { label: "Autoridade Tributária e Aduaneira (Portal das Finanças)", url: "https://www.portaldasfinancas.gov.pt/" },
    ],
  },
  {
    es: "reino-unido",
    slug: "united-kingdom",
    need: "vat",
    jurisdiction: "United Kingdom",
    navLabel: "United Kingdom",
    metaTitle: "Selling in the UK after Brexit: UK VAT, EORI and customs",
    metaDescription: "UK VAT registration, EORI, low-value consignments and the duties of EU online sellers who sell on Amazon.co.uk or to British customers.",
    eyebrow: "Country · United Kingdom",
    h1: "Selling in the UK after Brexit: UK VAT, EORI and customs",
    intro:
      "The United Kingdom is now a third country. Every shipment is an export and an import. Before you send stock to Amazon UK or sell to British customers, you have to decide who imports and who pays the VAT.",
    highlights: ["VAT registration with HMRC", "EU and UK EORI numbers", "Consignments of up to GBP 135", "Coordination with freight forwarders"],
    sections: [
      {
        h2: "UK VAT",
        body: [
          "Non-established companies that store goods in the UK or sell them from there register with HMRC, with no minimum threshold. For consignments worth no more than GBP 135 sold to consumers, VAT is collected at the point of sale and, where a marketplace is involved, the marketplace accounts for it.",
        ],
      },
      {
        h2: "Customs",
        body: [
          "You need an EU EORI to export and, if you import into the UK in your own name, a UK EORI. You have to settle the incoterm, who acts as importer and how import VAT will be recovered.",
        ],
      },
    ],
    faqs: [
      {
        q: "Can I use the OSS for the United Kingdom?",
        a: "No. The OSS is an EU scheme. The United Kingdom has its own system.",
      },
      {
        q: "Is my EU EORI number still valid?",
        a: "It works for exports from the EU. To import into Great Britain you need an EORI that starts with GB.",
      },
    ],
    sources: [{ label: "GOV.UK, VAT for overseas sellers", url: S.hmrc.url }],
  },
  {
    es: "paises-bajos",
    slug: "netherlands",
    need: "vat",
    jurisdiction: "Netherlands",
    navLabel: "Netherlands",
    metaTitle: "Dutch VAT for online sellers: rates, registration, packaging",
    metaDescription: "Dutch VAT rates (21%, 9% and 0%), when a foreign company must register, importing through Rotterdam and packaging EPR with Afvalfonds.",
    eyebrow: "Country · Netherlands",
    h1: "Dutch VAT for online sellers: rates, registration and packaging",
    intro:
      "The Netherlands is a logistics gateway to Europe. Many imports clear customs in Rotterdam, and many sellers hold stock there without having checked what it means for their VAT.",
    highlights: [
      "VAT registration for non-residents",
      "Import under a deferment licence",
      "Packaging declaration to Afvalfonds",
      "Selling on bol.com and Amazon.nl",
    ],
    sections: [
      {
        h2: "VAT rates in the Netherlands",
        body: [
          "Dutch VAT (btw or omzetbelasting) has three rates: the standard 21%, the reduced 9% and 0%. The 9% rate covers food, medicines and books, e-books included. From 1 January 2026 overnight accommodation moved from 9% to 21%.",
          "If you sell from another EU country to Dutch consumers above the EUR 10,000 EU-wide threshold, you charge these rates and report them through the OSS at home, without a Dutch registration.",
        ],
        table: {
          caption: "VAT rates in the Netherlands",
          head: ["Rate", "Applies to (examples)"],
          rows: [
            ["21%", "Standard rate: most goods and services"],
            ["9%", "Food, medicines, books and e-books, newspapers and magazines"],
            ["0%", "Intra-EU supplies, exports and international transport of goods"],
          ],
        },
      },
      {
        h2: "When a foreign company must register",
        body: [
          "A company not established in the Netherlands that sells to consumers from Dutch stock, or imports or trades intra-EU with a filing duty, registers with the Belastingdienst using the VAT identification form for foreign entrepreneurs. The international department handles it, unless a fiscal representative acts for you.",
          "If you sell to a Dutch business without being established there, you normally do not charge VAT: the invoice states that VAT is reverse-charged and shows the customer's VAT number.",
        ],
        bullets: [
          "Stock in a Dutch warehouse, Amazon or a 3PL included",
          "Imports where you are the importer",
          "Local sales the OSS does not cover",
        ],
      },
      {
        h2: "Importing through Rotterdam",
        body: [
          "Many EU imports clear customs in Rotterdam. To avoid paying import VAT up front, a licence lets you defer it to the periodic return (the article 23 licence), normally through a representative. If the goods continue to Spain, check who is the importer and whether a regime defers the VAT until the destination.",
        ],
      },
      {
        h2: "Packaging",
        body: [
          "Producers and importers of packaging must report to Afvalfonds Verpakkingen and pay the contribution when they exceed the thresholds.",
        ],
      },
    ],
    faqs: [
      {
        q: "I import through Rotterdam but sell in Spain. Do I need Dutch VAT?",
        a: "It depends on who is named as the importer and on whether a customs regime is used that defers the VAT until the destination. This needs to be worked out with your freight forwarder.",
      },
      {
        q: "Does Afvalfonds apply to small sellers?",
        a: "There are thresholds below which no contribution is paid, although a registration duty may still apply. We check it against your figures.",
      },
    ],
    sources: [
      { label: "Belastingdienst (Dutch Tax Administration)", url: S.belasting.url },
      { label: "Business.gov.nl (Belastingdienst), VAT rates and exemptions", url: "https://business.gov.nl/regulations/vat-rates-and-exemptions/" },
      { label: "Business.gov.nl, VAT for non-resident businesses", url: "https://business.gov.nl/regulation/vat-businesses-outside-netherlands/" },
      { label: "Afvalfonds Verpakkingen (Netherlands)", url: S.afvalfonds.url },
    ],
  },
  {
    es: "belgica",
    slug: "belgium",
    need: "vat",
    jurisdiction: "Belgium",
    notes: "Confirm the IVCIE reporting thresholds and the language requirements in force. D-104: confirm with SPF Finances which goods take 6% and 12% in 2026 and the responsible representative regime.",
    navLabel: "Belgium",
    metaTitle: "Belgian VAT for online sellers: rates, registration, packaging",
    metaDescription: "Belgian VAT rates (21%, 12% and 6%), when you need a Belgian VAT number, the representative for non-EU companies and packaging with Fost Plus.",
    eyebrow: "Countries",
    h1: "Belgian VAT for online sellers",
    intro:
      "Belgium is a small market, but it has three official languages and its own packaging system. From Spain, most shops sell under the OSS; if you hold stock there or make local sales, you need a Belgian VAT number.",
    highlights: [
      "OSS if you ship from Spain",
      "Belgian VAT if you hold stock in Belgium",
      "Packaging: Fost Plus and reporting to IVCIE",
      "Labelling in the languages of the region of sale",
    ],
    sections: [
      {
        h2: "VAT rates in Belgium",
        body: [
          "Belgium has a standard rate of 21% and two reduced rates, 12% and 6%, plus 0% in specific cases. Many basic goods take 6% and 12% applies to categories such as part of catering. Before you set prices, check your product's rate against the SPF Finances list.",
        ],
        table: {
          caption: "VAT rates in Belgium",
          head: ["Rate", "Use"],
          rows: [
            ["21%", "Standard rate: most goods and services"],
            ["12%", "Intermediate rate for specific categories"],
            ["6%", "Reduced rate, many basic goods"],
            ["0%", "Cases set out in Belgian law"],
          ],
        },
      },
      {
        h2: "When you need a Belgian VAT number",
        body: [
          "Distance sales from another EU country to Belgian consumers carry your home VAT up to the EU-wide EUR 10,000 threshold and, after that, Belgian VAT declared through the OSS, without a Belgian registration.",
          "With stock in Belgium, or local sales the OSS does not cover, you need a Belgian VAT number. A company from outside the EU must appoint a responsible representative established in Belgium, who is jointly liable for the VAT. For a company from another EU country the representative is optional.",
        ],
      },
      {
        h2: "Packaging",
        body: [
          "Whoever places household packaging on the Belgian market joins Fost Plus or reports directly to the Interregional Packaging Commission (IVCIE). Industrial and commercial packaging has its own system. Check whether your volume exceeds the reporting thresholds.",
        ],
      },
      {
        h2: "Language",
        body: [
          "Consumer information must be in the language of the region where you sell: Dutch in Flanders, French in Wallonia and both in Brussels. For online sales across the whole country, the prudent choice is to offer both.",
        ],
      },
    ],
    faqs: [
      {
        q: "Do I need a Belgian VAT number to sell on Amazon.com.be?",
        a: "Only if Amazon stores your stock in Belgium or you make local transactions. If you ship from Spain, the OSS is normally enough.",
      },
      {
        q: "Is my packaging registration in Spain valid in Belgium?",
        a: "No. Each country has its own system.",
      },
    ],
    sources: [
      { label: "Fost Plus, household packaging in Belgium", url: "https://www.fostplus.be/" },
      { label: "Interregional Packaging Commission (IVCIE), Belgium", url: "https://www.ivcie.be/" },
      { label: "FPS Finance, VAT in Belgium", url: "https://finances.belgium.be/" },
      src(S.ossPortal, "European Commission, VAT One-Stop Shop (OSS)"),
    ],
  },
  {
    es: "polonia",
    slug: "poland",
    need: "vat",
    jurisdiction: "Poland",
    notes: "Confirm the BDO registration duty for distance sellers and the JPK filing frequency.",
    navLabel: "Poland",
    metaTitle: "Selling online in Poland: VAT, JPK returns and BDO register",
    metaDescription: "What an online seller needs to sell in Poland: VAT with stock in Polish warehouses, JPK returns, BDO registration and labelling in Polish.",
    eyebrow: "Countries",
    h1: "Selling online in Poland from Spain",
    intro:
      "Many sellers reach Poland without looking for it: Amazon stores stock in its Polish warehouses under the pan-European programme. From that moment you need a Polish VAT number, monthly returns in JPK format and, if you place packaging on the Polish market, a BDO registration.",
    highlights: [
      "Polish VAT if there is stock in Poland",
      "JPK_V7 returns with the detail of each transaction",
      "BDO registration for products and packaging",
      "Labelling and instructions in Polish",
    ],
    sections: [
      {
        h2: "VAT",
        body: [
          "Distance sales from Spain to Polish consumers follow the general rule: Spanish VAT up to EUR 10,000 and Polish VAT through the OSS after that. With stock in Poland, you need a Polish VAT number and you file returns in the structured JPK format, which includes the detail of the transactions.",
        ],
      },
      {
        h2: "Packaging and the BDO register",
        body: [
          "The BDO database registers producers and introducers of packaging, electrical equipment and batteries. Before you sell packaged products to Polish consumers, check whether you have to register and which scheme you should use to meet the collection duty.",
        ],
      },
      {
        h2: "If Amazon moved your stock without telling you",
        body: [
          "This is the most common case. It is resolved by registering, declaring the transfers and the pending sales and, if needed, switching off storage in Poland. We have a page on regularising back VAT.",
        ],
      },
    ],
    faqs: [
      {
        q: "Can I avoid Polish VAT?",
        a: "Yes, if you limit your inventory to warehouses in other countries in your Amazon settings. If stock was already held in Poland, that period has to be regularised.",
      },
      {
        q: "Is JPK a separate return?",
        a: "It is the electronic format in which Poland receives the VAT return and the record of transactions.",
      },
    ],
    sources: [
      { label: "BDO, Polish register of products and packaging", url: "https://bdo.mos.gov.pl/" },
      { label: "Polish Ministry of Finance, VAT", url: "https://www.podatki.gov.pl/" },
      { label: "Amazon Seller Central, VAT obligations in Europe", url: S.amazonVat.url },
    ],
  },
];
