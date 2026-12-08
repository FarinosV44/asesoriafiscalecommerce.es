/**
 * English texts of the launch roadmap (D-090), the twin of `src/content/roadmap-es.ts`: same rules, same steps, same flags.
 * Machine-assisted drafting; legal and linguistic review is tracked in docs/LEGAL-REVIEW.md and is not shown to visitors (D-039).
 * Only `ToolSwitchEn` imports this module, so the Spanish pages never load it (tests/unit/import-graph.test.ts).
 */
import { sister } from "@/content/site";
import type { RoadmapContext, RoadmapCountry, RoadmapText } from "@/rules/roadmap";
import { DISTANCE_SALES_THRESHOLD, dispatchOnlySpain, FORM_349_QUARTERLY_LIMIT } from "@/rules/roadmap";

const nf = new Intl.NumberFormat("en-GB");
const eur = (n: number) => `EUR ${nf.format(n)}`;
const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const long = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${months[m - 1]} ${y}`;
};

const countryNames: Record<RoadmapCountry, string> = {
  ES: "Spain",
  DE: "Germany",
  FR: "France",
  IT: "Italy",
  NL: "the Netherlands",
  PT: "Portugal",
  PL: "Poland",
  BE: "Belgium",
  AT: "Austria",
  OTHER_EU: "other EU countries",
};
const list = (codes: readonly string[]) => codes.map((c) => countryNames[c as RoadmapCountry] ?? c).join(", ");
const nonDeDestinations = (c: RoadmapContext) => c.input.targets.filter((t) => t !== "ES" && t !== "DE");

export const roadmapEn: RoadmapText = {
  lang: "en",
  htmlLocale: "en-GB",
  levels: {
    identified: "Obligation identified",
    possible: "Possible obligation",
    review: "Needs professional review",
    not_applicable: "Not applicable with your answers",
  },
  phases: { setup: "Before you sell", first: "Before your first shipment or sale", recurring: "Every period", watch: "Watch and review" },
  flags: {
    "not-available": "Not available today",
    "pending-publication": "Awaiting publication in the Official Journal",
    draft: "Draft, not yet in force",
    "pending-review": "Legal review outstanding",
  },
  services: {
    vat: "International VAT: registration and returns",
    oss: "One-Stop Shop (OSS and IOSS)",
    roi: "ROI, VIES, Form 349 and Intrastat",
    "fiscal-rep": "Tax representation in Spain",
    eori: "Imports and EORI",
    lucid: "LUCID registration in Germany",
    packaging: "EPR and packaging registration",
    "epr-rep": "Authorised representative for packaging",
    weee: "WEEE: electrical and electronic equipment",
    batteries: "Batteries",
    textiles: "Textile EPR",
    gpsr: "GPSR and responsible person",
    labelling: "Labelling and CE marking",
    amazon: "Amazon Pan-European FBA",
    germany: "Selling in Germany",
  },
  sources: {
    vatDirective: "Council Directive 2006/112/EC on VAT (EUR-Lex)",
    aeatOss: "Spanish Tax Agency, special one-stop-shop schemes (in Spanish)",
    aeat369: "Spanish Tax Agency, Form 369, Union scheme (in Spanish)",
    aeatRoi: "Spanish Tax Agency, identification for intra-EU trade: ROI, VIES and VAT number (in Spanish)",
    aeat349: "Spanish Tax Agency, VAT practical manual 2025: Form 349 filing deadline (in Spanish)",
    aeatIntrastat: "Spanish Tax Agency, Intrastat declaration (in Spanish)",
    hacienda041: "Spanish Ministry of Finance, draft order for Forms 041 and 350, 13 November 2025 (in Spanish)",
    ihkSme: "IHK Rhein-Neckar, EU small-business VAT scheme (in German)",
    lucid: "Zentrale Stelle Verpackungsregister (LUCID)",
    lucidMailOrder: "Verpackungsregister, information for mail-order and online sellers (in German)",
    lucidRep: "Verpackungsregister, authorised representative (in German)",
    ppwr: "Regulation (EU) 2025/40 on packaging and packaging waste (EUR-Lex)",
    ppwrDeal: "Packaging Europe, provisional deal of 1 December 2026 on the authorised representative",
    rd1055: "Royal Decree 1055/2022 on packaging (BOE, in Spanish)",
    mitecoRpp: "MITECO, Register of Product Producers, packaging section (in Spanish)",
    gpsr: "Regulation (EU) 2023/988 on general product safety (EUR-Lex)",
    weeeDirective: "Directive 2012/19/EU on waste electrical and electronic equipment, WEEE (EUR-Lex)",
    batteriesReg: "Regulation (EU) 2023/1542 on batteries (EUR-Lex)",
    ceLvd: "Directive 2014/35/EU, low voltage (EUR-Lex)",
    ceEmc: "Directive 2014/30/EU, electromagnetic compatibility (EUR-Lex)",
    ceRed: "Directive 2014/53/EU, radio equipment (EUR-Lex)",
    ceRohs: "Directive 2011/65/EU, restriction of hazardous substances, RoHS (EUR-Lex)",
    eudr: "Regulation (EU) 2025/2650 amending the deforestation regulation (EUR-Lex)",
    fnmt: "FNMT, price list of the company representative certificate (in Spanish)",
  },
  options: {
    establishment: [
      { code: "ES", label: "Spain" },
      { code: "EU", label: "Another EU country" },
      { code: "NON_EU", label: "Outside the EU" },
    ],
    homeCountry: [
      { code: "DE", label: "Germany" },
      { code: "FR", label: "France" },
      { code: "IT", label: "Italy" },
      { code: "NL", label: "Netherlands" },
      { code: "PT", label: "Portugal" },
      { code: "PL", label: "Poland" },
      { code: "BE", label: "Belgium" },
      { code: "AT", label: "Austria" },
      { code: "OTHER_EU", label: "Another EU country" },
    ],
    product: [
      { code: "general", label: "General physical product" },
      { code: "electronics", label: "Electrical or electronic equipment" },
      { code: "batteries", label: "Batteries" },
      { code: "textiles", label: "Clothing, footwear or home textiles" },
      { code: "specialist", label: "Cosmetics or food (needs a specialist)" },
    ],
    supply: [
      { code: "own-eu", label: "Own brand or EU-based manufacturer" },
      { code: "import", label: "Manufacturer outside the EU" },
      { code: "resell", label: "I resell goods from an EU manufacturer" },
    ],
    channels: [
      { code: "own_b2c", label: "Own web shop to consumers" },
      { code: "b2b_eu", label: "Sales to retailers in other EU countries (B2B)" },
      { code: "marketplace", label: "Marketplaces (Amazon FBM, TikTok Shop, eBay...)" },
      { code: "amazon_paneu", label: "Amazon FBA with stock in several countries (Pan-EU)" },
    ],
    targets: [
      { code: "ES", label: "Spain" },
      { code: "DE", label: "Germany" },
      { code: "FR", label: "France" },
      { code: "IT", label: "Italy" },
      { code: "NL", label: "Netherlands" },
      { code: "PT", label: "Portugal" },
      { code: "PL", label: "Poland" },
      { code: "BE", label: "Belgium" },
      { code: "AT", label: "Austria" },
      { code: "OTHER_EU", label: "Other EU countries" },
    ],
    stock: [
      { code: "ES", label: "Spain" },
      { code: "DE", label: "Germany" },
      { code: "FR", label: "France" },
      { code: "IT", label: "Italy" },
      { code: "NL", label: "Netherlands" },
      { code: "PT", label: "Portugal" },
      { code: "PL", label: "Poland" },
      { code: "BE", label: "Belgium" },
      { code: "AT", label: "Austria" },
      { code: "OTHER_EU", label: "Another EU country" },
      { code: "OUTSIDE_EU", label: "Outside the EU (imported)" },
    ],
    distance: [
      { code: "none", label: "I do not sell to other countries yet" },
      { code: "lt10k", label: "Up to EUR 10,000 a year" },
      { code: "gt10k", label: "More than EUR 10,000 a year" },
      { code: "unknown", label: "I do not know" },
    ],
    eudr: [
      { code: "no", label: "No" },
      { code: "yes", label: "Yes or not sure" },
    ],
  },
  deadline: (key) => {
    if (key.startsWith("rm-lucid")) return { title: "Annual packaging report in Germany", period: "1 June" };
    if (key.startsWith("rm-rpp")) return { title: "Simplified annual packaging declaration in Spain", period: "by 31 March" };
    if (key === "rm-eudr-large") return { title: "Deforestation Regulation (EUDR) starts to apply to large and medium operators and traders", period: "30 December 2026" };
    return { title: "Deforestation Regulation (EUDR) starts to apply to micro and small companies", period: "30 June 2027" };
  },
  steps: {
    fnmt: () => ({
      title: "Digital certificate for the company representative (FNMT)",
      why: "Tax registrations, the ROI, the OSS and returns are signed electronically. If the company has a sole director or directors who can each act alone, the certificate is requested online, with no visit to an office.",
      form: "FNMT certificate for a sole director or directors who can each act alone. Online application with an electronic ID card or a personal certificate.",
      deadline: "Before your first filing with the Spanish Tax Agency.",
      cost: "EUR 24 + VAT, valid for 2 years (FNMT price list, checked on 8 December 2026).",
      note: "If the directors can only act together, the certificate is a different one: check on the FNMT website.",
    }),
    "vat-es-registration": () => ({
      title: "Spanish VAT registration with a tax representative",
      why: "A company established outside the EU that sells from stock in Spain is liable to Spanish VAT on those sales. It has to register with the Tax Agency and, unless an equivalent mutual-assistance agreement exists, appoint a tax representative who answers for the tax.",
      form: "Tax registration (form 036) through the representative. Then Form 303 quarterly and Form 390 annually.",
      deadline: "Before the first sale subject to Spanish VAT.",
      note: "If your country has a mutual-assistance agreement with Spain, a representative may not be needed: it is checked country by country.",
    }),
    "import-goods": (c) => ({
      title: "EORI and importing the goods",
      why: c.euEstablished
        ? `Goods that arrive from outside the EU are imported: they need an EORI number, a customs declaration and import VAT. For consignments to consumers of up to EUR 150 the IOSS lets you collect the VAT of the customer's country at the point of sale; as you are established in the EU, you register for it in your own State. An import is not a distance sale within the EU: the ${eur(DISTANCE_SALES_THRESHOLD)} threshold and the distance-sales OSS do not apply to those goods.`
        : c.stockEu.length
          ? "If the stock arrives from outside the EU, each arrival is an import: it needs an EORI number, a customs declaration and import VAT. Settle in writing who is the importer of record."
          : "If you sell to EU consumers from outside the EU, each parcel is an import. For consignments of up to EUR 150 the IOSS lets you collect VAT at the point of sale; a company outside the EU needs an intermediary established in the Union for that.",
      form: c.euEstablished
        ? "EORI registration with the customs authority of your country, an import declaration and, if you use the IOSS, registration for that scheme with the tax authority of your State."
        : "EORI registration with the customs authority of the country you import through (in Spain, the Tax Agency) and an import declaration.",
      deadline: "Before the first shipment into the EU.",
    }),
    "b2b-import": () => ({
      title: "B2B sales with the goods outside the EU: an import, not an exempt supply",
      why: "If all your stock is outside the EU, selling to a business in another State is not an exempt intra-EU supply: the goods are imported. Either your B2B customer imports them, or you do if you ship duty-paid. Whoever is the importer decides who pays the import VAT and files the customs declaration, and whether you need the ROI and Form 349 depends on it too.",
      form: "A written agreement on who imports (delivery terms or Incoterm), EORI registration for the importer and an import declaration.",
      deadline: "Before the first order.",
      note: "If you later hold stock in the EU, those shipments may be intra-EU supplies.",
    }),
    "nonEu-marketplace": (c) => ({
      title: "The marketplace may be the one accounting for the VAT on your sales",
      why: `When a company outside the EU sells through a marketplace from stock in the EU (${list(c.stockEu)}), the VAT Directive (art. 14a) treats the platform as if it had bought and sold the goods. Your sale to the platform is still a supply that has to be documented, and your VAT registration in each State with stock${c.stockEu.includes("ES") ? " and your tax representative in Spain are still needed" : " is still needed"}.`,
      form: "Marketplace contract, invoicing to the platform and the VAT return of each State with stock (in Spain, Form 303).",
      deadline: "Before the first sale; confirm it with the platform and with your adviser.",
      note: "The exact split depends on each transaction and each platform.",
    }),
    "vat-foreign-registration": (c) => ({
      title: `VAT registration where you hold stock: ${list([...c.vatStock, ...(c.uncertainStock ? ["OTHER_EU"] : [])])}`,
      why: "Selling from a warehouse in another Member State is a domestic supply of that State, not a distance sale. You need a VAT number there and periodic returns; sales from that warehouse to customers in the same country are not covered by the OSS.",
      form: c.euEstablished
        ? "VAT registration with the tax authority of each country. Moving your own goods there is also declared as a stock transfer."
        : "VAT registration with the tax authority of each country. If the goods enter that country directly from outside the EU, that is an import, not a stock transfer.",
      deadline: "Before the goods enter the warehouse.",
      note: c.euEstablished ? undefined : "Some States require companies established outside the EU to appoint a tax representative: check each country.",
    }),
    "roi-vies": () => ({
      title: "Registration in the intra-EU operators register (ROI)",
      why: "To sell without VAT to businesses in other Member States you have to be in the ROI: that is how your VAT number is validated in the VIES system and your customers can check it.",
      form: "Tax registration (form 036): registration in the ROI, ticking the intra-EU operator box.",
      deadline: "Before your first intra-EU invoice.",
      note: "Also check each buyer's VAT number in VIES before invoicing.",
    }),
    "vat-b2c-regime": (c) => {
      const home = c.home ? "Spanish VAT (21% standard rate)" : "your home-country VAT";
      const base = { form: "Not a filing: it is the regime that decides what to do next.", note: "Reduced rates depend on the product." };
      if (c.regime === "home")
        return {
          ...base,
          title: `Sales to consumers in other countries: ${c.home ? "Spanish" : "home-country"} VAT while you stay under ${eur(DISTANCE_SALES_THRESHOLD)}`,
          why: `There is a single EU-wide threshold of ${eur(DISTANCE_SALES_THRESHOLD)} a year (distance sales to consumers plus telecoms, broadcasting and electronic services). If you exceeded it in neither the previous nor the current year and ship only from ${c.home ? "Spain" : "your country"}, you charge ${home}. From the sale that crosses it, you charge the VAT of the customer's country. You can also opt for destination VAT from the start; the option binds you for at least two years.`,
          deadline: "Track the running total for the current and the previous year.",
        };
      if (c.regime === "destination")
        return {
          ...base,
          title: `You exceed ${eur(DISTANCE_SALES_THRESHOLD)}: VAT of the customer's country`,
          why: "You apply the destination country's rate to each sale to a consumer and declare everything through the OSS from your own country, without registering in every State.",
          deadline: "From the sale that crosses the threshold.",
        };
      if (c.regime === "stock")
        return {
          ...base,
          title: `With stock in more than one State, the ${eur(DISTANCE_SALES_THRESHOLD)} threshold does not help you`,
          why: "The threshold only works if you ship from a single State. With stock in another country, distance sales carry the VAT of the customer's country, and sales from that warehouse to customers in the same country are domestic supplies with their own VAT registration.",
          deadline: "From the first sale with stock in another State.",
        };
      return {
        ...base,
        title: `Find out whether you exceed ${eur(DISTANCE_SALES_THRESHOLD)} of sales to consumers in other countries`,
        why: "Add up your distance sales to consumers in other EU States for the previous and the current year. If you do not know how much it will be, plan as if you will exceed it: registering for the OSS is the usual route.",
        deadline: "Before your first sale to another country.",
      };
    },
    "sme-scheme": (c) => {
      const f = c.flags.spainSmeCrossBorder;
      const de = c.input.targets.includes("DE");
      if (f.available)
        return {
          title: "VAT small-business scheme in other EU countries",
          why: "The Spanish Tax Agency has enabled the cross-border small-business scheme. Before deciding, check the requirements and the procedure on its website (Forms 041 and 350).",
          form: "Form 041 (application) and Form 350 (quarterly information return).",
          deadline: `Checked on ${long(f.checkedAt)}.`,
        };
      return {
        title: "VAT small-business scheme in other EU countries: not available to Spanish companies today",
        why: `Directive (EU) 2020/285 lets a small business use another State's VAT exemption. Spain has not put that mechanism in place: the draft order for Forms 041 and 350 (13 November 2025) depends on a law that has not been passed. Below ${eur(DISTANCE_SALES_THRESHOLD)} of distance sales it changes nothing, because you already charge Spanish VAT.${de ? " For context, Germany applies its exemption if turnover did not exceed EUR 25,000 in the previous year and does not exceed EUR 100,000 in the current one, with a EUR 100,000 ceiling across the whole EU, and it requires the identification number with the EX suffix issued by the State where you are established." : ""}`,
        form: "Forms 041 (application) and 350 (quarterly information return): draft only.",
        deadline: `Checked on ${long(f.checkedAt)}; next review: ${long(f.reviewBy)}.`,
      };
    },
    "oss-register": (c) => {
      if (!c.euEstablished) {
        const from = list(c.stockEu);
        return {
          title: `Union OSS from your stock in ${from}`,
          why: `If you also sell from your stock in ${from} to consumers in other EU States, those distance sales are declared through the OSS. Companies not established in the EU have no ${eur(DISTANCE_SALES_THRESHOLD)} threshold: destination VAT applies from the first sale.`,
          form: dispatchOnlySpain(c)
            ? "Form 035 (registration in the Union scheme) in Spain, the State the goods are dispatched from."
            : `Registration in the Union scheme of the OSS of the State the goods are dispatched from (${from}). If they ship from several, you choose one: confirm the procedure with that State's tax authority.`,
          deadline: "Before the first sale to another State. When the registration takes effect: to be confirmed with the tax authority of that State.",
          note: "The Union OSS does not require an intermediary; the IOSS does. Depending on the State, a company outside the EU may need further formalities or a representative: confirm it with an adviser.",
        };
      }
      return {
        title: c.regime === "unknown" ? "OSS registration if you exceed the threshold" : "One-Stop Shop registration (Union scheme)",
        why: "It lets you declare the VAT of all your EU customers in a single quarterly return, without registering in each country.",
        form: c.home ? "Form 035 (registration in the Union scheme) on the Spanish Tax Agency website." : "Registration in the OSS of your State of establishment (in Spain it would be Form 035).",
        deadline: "Before the first sale at destination VAT. When the registration takes effect: to be confirmed with the Spanish Tax Agency.",
      };
    },
    "oss-return": (c) => ({
      title: c.home ? "Quarterly OSS return (Form 369)" : "Quarterly OSS return",
      why: "You declare and pay the VAT of all EU countries at once, broken down by destination country and rate.",
      form: c.home || (!c.euEstablished && dispatchOnlySpain(c)) ? "Form 369, Union scheme." : c.euEstablished ? "The OSS return of your State." : "The OSS return of the State the goods are dispatched from.",
      deadline: "Last day of the month after the quarter: 30 April, 31 July, 31 October and 31 January. It does not move if it falls on a weekend or holiday. Indicative: confirm it with the Spanish Tax Agency.",
    }),
    "b2b-supply": (c) => ({
      title: "Invoicing exempt intra-EU supplies to retailers in other countries",
      why: `A supply of goods to a business in another Member State, transported to that State, is exempt from VAT (${c.home ? "art. 25 of the Spanish VAT Act" : "art. 138 of the VAT Directive"}) if the buyer gives you a VAT number that is valid in VIES and you can prove the transport. If something is missing, it is taxed as a sale with your home-country VAT.`,
      form: "A VIES check, an invoice with both VAT numbers and the exemption wording, and proof of transport (signed delivery note or CMR, carrier's invoice).",
      deadline: "On every invoice.",
    }),
    "form-349": (c) => ({
      title: c.home ? "Recapitulative statement of intra-EU transactions (Form 349)" : "Recapitulative statement of intra-EU transactions",
      why: "Exempt supplies to businesses in other States and transfers of your own stock are declared separately, even though no VAT is charged.",
      form: c.home ? "Form 349." : "The recapitulative statement of your State (in Spain, Form 349).",
      deadline: `Quarterly if, in the quarter and the previous four, you do not exceed ${eur(FORM_349_QUARTERLY_LIMIT)} (excluding VAT); otherwise monthly. Due by the 20th of the following month; the last quarter by 30 January.`,
    }),
    intrastat: (c) => {
      const now = c.intrastat.find((x) => x.status === "in-force");
      const next = c.intrastat.find((x) => x.status === "draft");
      return {
        title: "Intrastat: watch the statistical threshold",
        why: "If your dispatches of goods to other States exceed the annual threshold for the flow, you have to file a monthly statistical declaration.",
        form: "Intrastat declaration (Spanish Tax Agency).",
        deadline: "Once you exceed it: monthly, by the 12th of the following month (moved to the next business day).",
        note: `Spanish dispatches threshold: ${eur(now!.amount)} per flow in ${now!.year}. For ${next!.year} a draft raises it to ${eur(next!.amount)}: it is still only a proposal, so do not treat it as in force.`,
      };
    },
    "amazon-paneu": (c) => ({
      title: "Pan-European FBA: VAT in every country where Amazon stores your stock",
      why: "Amazon decides which warehouses in which countries hold your stock. Each State with stock requires a VAT number, and moving goods from one country to another is a stock transfer that has to be declared.",
      form: c.home ? "VAT registration in every country with stock, and Form 349 in Spain for the transfers." : "VAT registration in every country with stock, and the recapitulative statement of each State of dispatch for the transfers.",
      deadline: "Before you activate the programme.",
    }),
    "pack-de-b2c": () => ({
      title: "Germany: LUCID registration and dual system",
      why: "If you ship directly to German consumers, you are the 'producer' of the packaging, including shipping cartons and fillers. You must register in LUCID before the first shipment, join a dual system that covers the shipping packaging, and file the annual report.",
      form: "LUCID registration (Zentrale Stelle Verpackungsregister) and a contract with a dual system.",
      deadline: "Registration before the first shipment. Annual report: 1 June.",
      cost: "LUCID registration is free of charge. The dual system charges by weight and type of packaging.",
    }),
    "pack-de-rep": (c) => {
      if (!c.euEstablished)
        return {
          title: "Germany: authorised representative for packaging (mandatory)",
          why: "Since 12 August 2026 (Regulation (EU) 2025/40) a producer outside the EU that sells directly to end users in Germany must appoint an authorised representative there. The LUCID registration cannot be delegated; the other obligations can.",
          form: "A written contract with the representative, and naming them when you register in LUCID.",
          deadline: "Before the first shipment.",
        };
      return {
        title: "Germany: authorised representative for packaging, suspension awaiting publication",
        why: `Since 12 August 2026 Regulation (EU) 2025/40 requires an authorised representative from anyone who sells directly to end users in another State without being established there. On 1 December 2026 the Council and the Parliament provisionally agreed to suspend that obligation until 2032 for producers established in the EU that place less than ${c.flags.ppwrRepSuspension.thresholdTonnes} t of packaging a year in that State. It still has to be published in the Official Journal of the EU: until then the obligation remains applicable.`,
        form: "A written contract with the representative, and naming them when you register in LUCID.",
        deadline: "Before the first shipment, unless the suspension is published and covers you.",
        note: "Even if it is suspended, you still have to register in LUCID and join a dual system.",
      };
    },
    "pack-de-b2b": (c) => ({
      title: "Germany: sales to German retailers",
      why: `If you sell packaged goods to a German retailer who starts the domestic sales chain, the producer of that packaging is usually the retailer, not you${c.b2c ? ". Your direct shipments to consumers do make you a producer (previous step)" : ", unless you also ship directly to end users"}.`,
      form: "A written agreement with your customer on who registers in LUCID.",
      deadline: "Before the first order.",
    }),
    "pack-es": (c) => ({
      title: "Spain: Register of Product Producers, packaging section",
      why: "The obligation covers only packaging you place on the Spanish market: if you sell to customers in Spain, you must register and file every year (Royal Decree 1055/2022).",
      form: "Register of Product Producers, packaging section (MITECO) and the annual declaration. Below 15 t of packaging, a simplified declaration from 1 January to 31 March.",
      deadline: "Registration before placing packaging on the Spanish market; annual declaration from 1 January to 31 March.",
      note: c.home ? undefined : "If you are not established in Spain, check whether you must appoint an authorised representative for packaging.",
    }),
    "pack-es-na": () => ({
      title: "Spain: the packaging register does not affect you if you do not sell in Spain",
      why: "The Spanish register covers only packaging placed on the Spanish market. If you pack in Spain but sell abroad, that packaging is placed on the market of the destination country.",
      note: "This changes if you start selling to customers in Spain.",
    }),
    "pack-other": (c) => ({
      title: `Packaging in ${list(nonDeDestinations(c))}`,
      why: "Almost every EU State has its own extended producer responsibility scheme for packaging: registration, a collective scheme and reporting. The EU regulation harmonises the rules, but the register stays national.",
      form: "The national register of each country.",
      deadline: "Before the first shipment to each country.",
    }),
    weee: () => ({
      title: "Electrical and electronic equipment: WEEE registration in each country",
      why: "Anyone selling equipment to consumers in another country usually has to register there as a producer, sometimes through an authorised representative, and finance the waste management.",
      form: "The producer register for equipment in each country (for example Stiftung EAR in Germany).",
      deadline: "Before the first shipment to each country.",
    }),
    batt: (c) => ({
      title: c.input.product === "batteries" ? "Batteries: producer registration and labelling" : "Batteries built into the equipment",
      why: "Batteries, including built-in ones, require producer registration, membership of a take-back scheme and labelling in each country (Regulation (EU) 2023/1542).",
      form: "The battery register of each country.",
      deadline: "Before the first shipment to each country.",
    }),
    textile: () => ({
      title: "Textiles and footwear: extended producer responsibility",
      why: "France already has a textile scheme with its own identifier, and other countries are introducing theirs. Each market has to be checked.",
      deadline: "Before the first shipment to each country.",
    }),
    specialist: () => ({
      title: "Cosmetics or food: you need a specialist",
      why: "Cosmetics require a responsible person in the EU, a CPNP notification, a safety report and labelling. Food requires sanitary registration, food labelling and country requirements. This roadmap does not cover them.",
      form: "CPNP portal (cosmetics) and the country's sanitary registration (food).",
      deadline: "Before you manufacture or import the first batch.",
    }),
    gpsr: (c) => ({
      title: "Product safety (GPSR): labelling and data on your online listing",
      why:
        c.input.supply === "own-eu"
          ? "A manufacturer established in the EU is itself the responsible economic operator. The product must carry the type or batch number, your name, your postal and electronic address and the warnings in the buyer's language."
          : c.input.supply === "import"
            ? "With the manufacturer outside the EU, the product needs an operator established in the Union (importer or responsible person) whose details appear on the product. It must carry the type or batch number, the name and postal and electronic address of the manufacturer and of that operator, and the warnings in the buyer's language."
            : "As a distributor you check that the manufacturer complies and that its name, address and the type or batch number are on the product. If you sell it under your own brand you become the manufacturer in law.",
      form: "The product or packaging label, and each online offer with the information required by art. 19 of Regulation (EU) 2023/988: manufacturer, address, product identification, warnings.",
      deadline: "Before the first sale, in the language of each destination country.",
    }),
    "ce-electronics": () => ({
      title: "CE marking for electrical and electronic equipment",
      why: "Depending on the product, the low-voltage, electromagnetic compatibility and radio equipment directives and the hazardous-substances directive (RoHS) apply. The manufacturer carries out the assessment and signs the EU declaration of conformity.",
      form: "EU declaration of conformity and technical file.",
      deadline: "Before the first sale.",
    }),
    eudr: () => ({
      title: "Deforestation Regulation (EUDR): classify your customs code",
      why: "It covers products of wood, paper and paperboard (chapter 48), leather, rubber, cocoa, coffee, soy or palm oil, among others. Regulation (EU) 2025/2650 took printed products of chapter 49 out, but paper and paperboard of chapter 48 stay in. Classify your product by HS code to know whether you are in scope.",
      form: "The product's HS code and, if it is in scope, a due-diligence statement.",
      deadline: "30 December 2026 for large and medium operators and traders; 30 June 2027 for micro and small companies.",
    }),
  },
  later: {
    "later-vat-stock": () => ({
      title: "VAT in every country where Amazon holds your stock",
      text: "With Pan-European FBA, Amazon spreads your stock across warehouses in several countries. Each State with stock requires its own VAT number and returns. You need them before you activate the programme.",
    }),
    "later-threshold": () => ({
      title: `The ${eur(DISTANCE_SALES_THRESHOLD)} threshold stops helping you`,
      text: "With stock in more than one State, sales to consumers in other countries carry the VAT of the customer's country from the first sale, and the OSS becomes essential.",
    }),
    "later-transfers": (c) => ({
      title: "Every stock transfer is declared",
      text: `Sending your goods to an Amazon warehouse in another country is a transfer: it is declared at origin (${c.home ? "in Spain, on Form 349" : "in the recapitulative statement of your State"}) and as an acquisition at destination.`,
    }),
    "later-packaging": () => ({
      title: "Packaging, equipment and batteries in every country with stock",
      text: "The packaging registers (LUCID in Germany, each country's own) and the equipment or battery registers are yours even though Amazon stores and ships. Marketplaces usually check that you are registered.",
    }),
    "later-listing": () => ({
      title: "Product listings and seller data",
      text: "Every offer must carry the GPSR information (art. 19). Amazon and other marketplaces report your sales to the tax authority of your country (DAC7): what you declare has to match.",
    }),
  },
  ui: {
    legends: {
      establishment: "Where is your company established?",
      homeCountry: "In which EU country?",
      product: "What do you sell?",
      supply: "Who makes the product?",
      channels: "How will you sell?",
      targets: "Which countries do you sell to?",
      distance: "Expected sales to consumers in other EU countries, per year",
      stock: "Where will your stock be?",
      eudr: "Does it contain wood, paper, paperboard, leather, rubber, cocoa, coffee, soy or palm oil?",
    },
    multipleHint: "· you can tick several",
    choose: "Tell us where your company is established and you will see your roadmap.",
    resultTitle: (n) => `Your roadmap: ${n} ${n === 1 ? "step" : "steps"}`,
    resultIntro: "In order: what to do before you sell, before your first shipment, every period, and what to keep an eye on.",
    why: "Why",
    form: "Form or register",
    deadline: "Deadline",
    cost: "Third-party cost",
    service: "How we help",
    seeService: "See service",
    laterTitle: "What changes if you add Amazon FBA or Pan-EU later",
    laterIntro: "You have not ticked them today. If you switch them on later, this is added to your roadmap.",
    sourcesTitle: "Sources",
    sourcesIntro: (date) => `Checked on ${date}.`,
    scope: "This roadmap covers cross-border VAT, packaging and waste, and product compliance. It does not cover setting up the company or its bookkeeping.",
    scopeDomestic: "It does not cover registering as a company director on the self-employed scheme, social-security contributions, combining jobs, incorporation costs, bookkeeping or corporate income tax.",
    disclaimer: (v) => `Indicative result from the roadmap rules (version ${v}). It is not legal or tax advice: confirm each step with a professional before acting. Deadlines and requirements change; the linked sources prevail.`,
    print: "Save or print as PDF",
    ics: "Add the deadlines to my calendar",
    icsFile: "launch-roadmap.ics",
    icsNote: "Deadline from your launch roadmap. Indicative date: confirm it with the relevant authority.",
    icsNoteUnconfirmed: "Date to be confirmed: we could not check it against an official source. Verify it with the relevant authority before relying on it.",
    icsNoteStart: "Date from which the rule starts to apply, not a last day. Confirm it in the regulation or with the relevant authority.",
    toConfirm: "to be confirmed",
    icsEmpty: "With your answers there are no fixed-date deadlines to add.",
    quoteCta: "Request a quote with these answers",
    nextDeadlines: "Dated deadlines",
    smeFlagNote: (d) => `Reviewed regularly; next review: ${long(d)}.`,
    referral: {
      title: "Missing the domestic side of the company?",
      text: `Registration as a company director on the self-employed scheme, contributions, combining jobs, incorporation costs, bookkeeping and corporate income tax are handled by ${sister.name}, a sister firm of the same group specialising in self-employed people and small businesses in Spain.`,
      linkLabel: `See ${sister.name}`,
      newTab: "opens in a new tab",
    },
    noSteps: "Your answers produce no steps: check the countries and channels.",
  },
};
