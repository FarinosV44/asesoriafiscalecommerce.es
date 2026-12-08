/**
 * Catálogo inglés de los resultados de las reglas (U2). Es contenido jurídico en otro idioma: traduce, no cambia criterio.
 * Las reglas siguen siendo las de `engine.ts`, `quick-tools.ts` y `calendar.ts`; una prueba (tests/unit/i18n-coverage.test.ts)
 * falla si se añade o cambia un id sin su traducción o si cambia la versión de las reglas sin revisar este archivo.
 * Estado de revisión: pendiente (docs/LEGAL-REVIEW.md); no se muestra al visitante (D-005).
 *
 * Inglés para un vendedor de fuera de España: se dice «Spanish VAT», «Producer Register», «Form 369»; los términos españoles
 * sin equivalente (LSSI, CPNP, IDU, LUCID) se conservan entre paréntesis o como nombre propio.
 */
import type { Level } from "../engine";
import type { QuickParams } from "../quick-tools";
import type { DeadlinePrefix, FindingParams, OptionList, RulesCatalog } from "./core";

type Text = { title: string; detail: string };
type Quick = { title: string; text: string };

/* ---------- Países ---------- */

const countries: Record<string, string> = {
  ES: "Spain",
  DE: "Germany",
  FR: "France",
  IT: "Italy",
  PT: "Portugal",
  NL: "the Netherlands",
  BE: "Belgium",
  PL: "Poland",
  AT: "Austria",
  SE: "Sweden",
  IE: "Ireland",
  GB: "the United Kingdom",
  OTHER_EU: "other EU countries",
  NON_EU: "countries outside the EU",
};
const countryName = (m: string | undefined): string => (m && countries[m]) || m || "";

/* ---------- Hallazgos de engine.ts ---------- */

/** Hallazgos con un único texto por id. */
const findings: Record<string, Text> = {
  "vat-es": {
    title: "Spanish VAT on your sales in Spain",
    detail: "Spanish VAT returns (Forms 303 and 390), with your online sales correctly classified by type of transaction.",
  },
  "vat-gb": {
    title: "VAT registration in the United Kingdom",
    detail: "With stock in the United Kingdom you need to register with HMRC. There is no minimum threshold for businesses not established there.",
  },
  "vat-other": {
    title: "VAT registration in other countries where you hold stock",
    detail: "You indicated stock in other EU countries. Each one requires local registration, so we need to pin down which ones.",
  },
  "stock-transfers": {
    title: "Reporting of stock transfers between countries",
    detail:
      "Moving your own goods to a warehouse in another Member State is treated as an intra-Community supply. It is reported in the country of origin (in Spain, Form 349) and as an acquisition in the destination country.",
  },
  "non-eu-seller": {
    title: "Seller not established in the EU",
    detail:
      "When a business from outside the EU sells through a marketplace, in many cases the platform accounts for the VAT. With your own shop or with stock in the EU you will need VAT registrations, the non-Union OSS or the IOSS and, often, a fiscal representative.",
  },
  "rep-es": {
    title: "Fiscal representative in Spain",
    detail: "Spanish VAT law requires many businesses from outside the EU with obligations in Spain to appoint one.",
  },
  eori: {
    title: "Customs with the United Kingdom (EORI)",
    detail: "Every shipment to the United Kingdom is an export. You need an EORI number and must decide who imports the goods and pays the import VAT.",
  },
  dac7: {
    title: "Your marketplace sales are reported to the tax authorities (DAC7)",
    detail: "Platforms report your income and transactions. What you declare must match that information.",
  },
  paneu: {
    title: "Pan-European FBA requires registrations in the storage countries",
    detail: "Amazon may store your stock in several countries. You need a VAT number in each of them before you activate the programme.",
  },
  "epr-na": {
    title: "Packaging and EPR",
    detail: "If you only sell digital products you do not place packaging on the market.",
  },
  "pack-es": {
    title: "Packaging registration in Spain",
    detail: "Registration in the packaging section of the Producer Register and an annual declaration (Royal Decree 1055/2022).",
  },
  "pack-de": {
    title: "LUCID and dual system in Germany",
    detail: "Register in LUCID before you sell and sign a contract with a dual system for packaging that reaches households.",
  },
  "pack-fr": {
    title: "Unique identifier (IDU) for packaging in France",
    detail: "Join an eco-organisation and obtain the IDU, which must appear in your terms of sale.",
  },
  "pack-it": {
    title: "Packaging in Italy",
    detail: "Environmental labelling of packaging and management through CONAI, depending on your position in the supply chain.",
  },
  "pack-nl": {
    title: "Packaging in the Netherlands",
    detail: "A declaration to Afvalfonds Verpakkingen if you exceed the thresholds.",
  },
  "pack-gb": {
    title: "Packaging in the United Kingdom",
    detail: "The United Kingdom has its own packaging producer responsibility scheme, with thresholds.",
  },
  "ppwr-ar": {
    title: "Authorised representative for packaging (Regulation 2025/40)",
    detail:
      "The EU packaging regulation, generally applicable from 12 August 2026, requires you to appoint an authorised representative in the Member States where you sell without being established. Dates and scope need to be confirmed country by country.",
  },
  weee: {
    title: "Electrical and electronic equipment (WEEE)",
    detail: "Registration as an equipment producer and funding of the end-of-life management of your products in each country where you sell to consumers.",
  },
  batt: {
    title: "Batteries",
    detail: "Registration as a battery producer and membership of a compliance scheme (producer responsibility organisation) in each country, also for batteries built into appliances.",
  },
  "gpsr-na": {
    title: "General product safety (GPSR)",
    detail: "The GPSR applies to physical consumer products placed or made available on the EU market.",
  },
  "gpsr-listing": {
    title: "Safety information on your product listings (GPSR)",
    detail: "Manufacturer, EU responsible person, product identification and warnings, visible in the online offer.",
  },
  "gpsr-operator": {
    title: "Responsible economic operator in the EU",
    detail: "If the manufacturer is outside the EU, the product needs an operator established in the Union whose details appear on the product or its packaging.",
  },
  "gpsr-manufacturer": {
    title: "You sell under your own brand: you are the manufacturer in law",
    detail: "Whoever puts their name or brand on a product takes on the manufacturer's obligations: risk assessment and technical documentation.",
  },
  "ce-elec": {
    title: "CE marking for electrical equipment",
    detail: "Depending on the product: low voltage, electromagnetic compatibility, radio equipment or hazardous substances.",
  },
  toys: {
    title: "Specific rules for toys",
    detail: "Toys have their own safety requirements, CE marking, warnings and documentation.",
  },
  cosm: {
    title: "Cosmetics: responsible person and notification",
    detail:
      "Regulation (EC) 1223/2009 requires a responsible person in the EU, a product information file and notification in the CPNP portal before the product is placed on the market.",
  },
  food: {
    title: "Food and supplements",
    detail: "Food labelling, health registrations and notification of supplements. This needs a specific analysis.",
  },
  efn: {
    title: "European Fulfilment Network: distance sales from your warehouse",
    detail:
      "With EFN your stock stays in your country and sales to other marketplaces are distance sales: they count towards the €10,000 threshold and, once it is exceeded, go through the OSS. Amazon charges a fee for each cross-border shipment.",
  },
  "paneu-storage": {
    title: "Pan-European FBA: Amazon may store stock in Germany, France, Italy, Spain and Poland",
    detail:
      "Amazon requires a VAT number in the storage countries before it activates the programme (it may let you exclude some). Check the current list in Seller Central.",
  },
};

/** Hallazgos con un texto por nivel: el mismo id cambia según la respuesta. */
const findingsByLevel: Record<string, Partial<Record<Level, Text>>> = {
  oss: {
    identified: {
      title: "Destination-country VAT and the One-Stop Shop (OSS)",
      detail:
        "You exceed the €10,000 threshold for EU distance sales. You must charge the VAT of the customer's country; the OSS lets you declare it from your own country in a single quarterly return.",
    },
    possible: {
      title: "Keep an eye on the €10,000 distance-sales threshold",
      detail:
        "Below the threshold you charge the VAT of your own country. The threshold is measured over the current and the previous year; once you exceed it, the next sale is already taxed at destination.",
    },
    review: {
      title: "Check whether you exceed the OSS threshold",
      detail: "Add up your sales to consumers in other EU countries for the current year and the previous one.",
    },
  },
  ioss: {
    possible: {
      title: "Low-value imports: IOSS",
      detail: "For shipments from outside the EU worth up to €150 you can use the IOSS and collect the VAT at the point of sale.",
    },
    identified: {
      title: "Low-value imports: IOSS",
      detail:
        "For shipments worth up to €150 the IOSS saves your customer from paying VAT on arrival. If you are established outside the EU, you normally need an intermediary established in the Union.",
    },
  },
  textile: {
    identified: {
      title: "Textiles and footwear",
      detail: "France has producer responsibility for textiles, with its own IDU. In other countries textile EPR is being introduced and needs to be reviewed.",
    },
    review: {
      title: "Textiles and footwear",
      detail: "Textile EPR is being introduced in several EU countries. The markets where you sell need to be reviewed.",
    },
  },
  "legal-shop": {
    identified: {
      title: "Legal texts for your online shop",
      detail:
        "Legal notice (Spanish LSSI), terms of sale, right of withdrawal, warranties, privacy (GDPR) and cookies, adapted to the countries where you sell.",
    },
    not_applicable: {
      title: "Legal texts for your own shop",
      detail: "You did not indicate your own shop. On marketplaces the platform provides the sales terms, although you remain responsible for the warranties.",
    },
  },
};

function finding(id: string, p: FindingParams): Text | undefined {
  const fixed = findings[id];
  if (fixed) return fixed;
  const byLevel = findingsByLevel[id];
  if (byLevel) return byLevel[p.level];
  // Plantillas por mercado. Los ids con minúsculas (`vat-es`, `vat-gb`, `pack-de`...) ya salieron arriba.
  const vat = /^vat-([A-Z]{2})$/.exec(id);
  if (vat) {
    const name = countryName(vat[1]);
    return {
      title: `VAT registration in ${name}`,
      detail: `Sales shipped from a warehouse in ${name} are taxed there. The One-Stop Shop (OSS) does not cover this case.`,
    };
  }
  const pack = /^pack-([A-Z][A-Z_]+)$/.exec(id);
  if (pack) {
    return { title: `Packaging in ${countryName(pack[1])}`, detail: "Almost every EU Member State has packaging EPR. The specific scheme needs to be reviewed." };
  }
  return undefined;
}

/* ---------- Hallazgos rápidos y normas de etiquetado ---------- */

const quickFixed: Record<string, Quick> = {
  "frep-pick-country": {
    title: "Choose at least one country",
    text: "Tick the countries where you hold stock, make local sales or where a marketplace has asked you to register.",
  },
  "frep-eu-no-rep": {
    title: "As an EU company you generally do not need a fiscal representative",
    text: "The VAT Directive only allows Member States to require one from businesses established outside the EU. You register directly in each country, although in practice you often need a local agent or accountant to file for you.",
  },
  "frep-home-es": {
    title: "Spain is your home country",
    text: "You meet your Spanish obligations with your Spanish tax ID.",
  },
  "frep-non-eu-targets": {
    title: "Countries outside the EU",
    text: "The United Kingdom, Norway and Switzerland have their own rules. Some require businesses that are not established there to appoint a representative or agent. Each country needs to be checked.",
  },
  "frep-agreement": {
    title: "It depends on the mutual assistance agreement",
    text: "Several states, Spain among them, do not require a representative from businesses in countries with mutual assistance instruments equivalent to those of the EU. Check your country's agreement with each state where you register.",
  },
  "frep-oss-ioss": {
    title: "IOSS and OSS for businesses not established in the EU",
    text: "For the IOSS, a business from outside the EU needs an intermediary established in the EU, except where an agreement provides otherwise.",
  },
  "lab-ce": {
    title: "Your product needs CE marking",
    text: "Before it is sold there must be a conformity assessment, a technical file and an EU declaration of conformity signed by the manufacturer.",
  },
  "lab-no-ce": {
    title: "In principle, no CE marking",
    text: "That does not mean it is free of requirements: it must be safe (GPSR) and comply with its labelling rules.",
  },
  "lab-gpsr": {
    title: "General product safety (GPSR)",
    text: "Name and postal address of the manufacturer and, if it is outside the EU, of the responsible operator in the EU; product identification, warnings in Spanish and an online listing with those details.",
  },
  "lab-importer": {
    title: "As an importer",
    text: "You check that the manufacturer carried out the assessment, keep the EU declaration for 10 years and put your name and address on the product or its packaging.",
  },
  "lab-distributor": {
    title: "As a distributor",
    text: "You verify that the product carries the required marking and documentation before you sell it. If you sell it under your own brand, you become the manufacturer.",
  },
  "lab-manufacturer": {
    title: "As a manufacturer",
    text: "You carry out or commission the conformity assessment, prepare the technical file and sign the EU declaration. If you sell under your own brand a product made by someone else, you are the manufacturer in law.",
  },
  "lab-spanish": {
    title: "Labelling in Spanish",
    text: "Mandatory information, instructions and warnings must be at least in Spanish (castellano) to sell in Spain (Royal Decree 1468/1988).",
  },
  // Normas de etiquetado (LabellingRule.id)
  "rule-lvd": { title: "Low voltage (Directive 2014/35/EU)", text: "Equipment rated 50 to 1,000 V AC. It requires a conformity assessment, an EU declaration and CE marking." },
  "rule-emc": { title: "Electromagnetic compatibility (Directive 2014/30/EU)", text: "Almost all electronic equipment." },
  "rule-rohs": { title: "RoHS hazardous substances (Directive 2011/65/EU)", text: "Limits for lead, mercury, cadmium and other substances. It is part of CE marking." },
  "rule-weee": { title: "Crossed-out wheelie bin and WEEE registration", text: "The crossed-out wheelie bin symbol and registration as an equipment producer in each country where you sell." },
  "rule-red": {
    title: "Radio equipment (Directive 2014/53/EU)",
    text: "It replaces the low voltage and electromagnetic compatibility directives for this equipment. Since 2025 it includes cybersecurity requirements for many connected devices.",
  },
  "rule-battery": {
    title: "Batteries (Regulation (EU) 2023/1542)",
    text: "Labelling with the crossed-out bin, composition and capacity; registration as a battery producer. CE marking of batteries is being phased in.",
  },
  "rule-toy-safety": {
    title: "Toy safety",
    text: "CE marking, warnings in the language of the country and traceability. The new Toy Safety Regulation will replace Directive 2009/48/EC and introduce a digital product passport.",
  },
  "rule-cosmetics": {
    title: "Cosmetics (Regulation (EC) 1223/2009)",
    text: "No CE marking. It requires a responsible person in the EU, notification in the CPNP portal, a product information file and labelling in Spanish.",
  },
  "rule-textile": {
    title: "Textile labelling (Regulation (EU) 1007/2011)",
    text: "No CE marking. Fibre composition using the names in the regulation, in the language of the country. Footwear has its own material labelling.",
  },
  "rule-ppe": { title: "Personal protective equipment (Regulation (EU) 2016/425)", text: "CE marking and, depending on the category, the involvement of a notified body." },
  "rule-machinery": {
    title: "Machinery (Regulation (EU) 2023/1230)",
    text: "It replaces the Machinery Directive from 20 January 2027. Until then, Directive 2006/42/EC applies.",
  },
};

const frepRequiredText =
  "Your company is established neither in the EU nor in a country with mutual assistance. Spain and most Member States require you to appoint a representative who answers to the tax authority for the VAT.";

function quick(id: string, p: QuickParams): Quick | undefined {
  if (id === "frep-required-es") return { title: "In Spain you need a fiscal representative", text: frepRequiredText };
  if (id === "frep-required-other") return { title: "You most likely need a fiscal representative", text: frepRequiredText };
  if (id === "frep-per-country")
    return {
      title: p.count ? `Country-by-country review (${p.count})` : "Country-by-country review",
      text: "Each state decides whether it requires a representative and whether the representative is jointly liable. Some also ask for a guarantee.",
    };
  // `dac7-*` no se ofrece en inglés en esta fase (el evaluador DAC7 es de ECC, pero se dirige a vendedores en España): sin entrada,
  // sale en español con `fallback`. Cuando se ofrezca, hay que traducir sus ids aquí.
  return quickFixed[id];
}

/* ---------- Calendario ---------- */

const deadlineTitles: Record<DeadlinePrefix, string> = {
  "303": "Quarterly VAT return",
  "349": "EC Sales List",
  oss: "One-Stop Shop (OSS) return",
  ioss: "Import One-Stop Shop (IOSS) return",
  intrastat: "Intrastat statistical declaration",
  "390": "Annual VAT summary",
};

const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** `oss-2027-1` a «Q1 2027»; `ioss-2027-3` y `intrastat-2027-3` a «March 2027»; `390-2026` a «2026». */
function period(key: string): string | undefined {
  const [prefix, year, n] = key.split("-");
  if (!/^\d{4}$/.test(year ?? "")) return undefined;
  if (prefix === "390") return year;
  if (prefix === "303" || prefix === "349" || prefix === "oss") return /^[1-4]$/.test(n ?? "") ? `Q${n} ${year}` : undefined;
  if (prefix === "ioss" || prefix === "intrastat") {
    const m = Number(n);
    return Number.isInteger(m) && m >= 1 && m <= 12 ? `${months[m - 1]} ${year}` : undefined;
  }
  return undefined;
}

/* ---------- Opciones de catálogo ---------- */

const options: Record<OptionList, Record<string, string>> = {
  markets: {
    ES: "Spain",
    DE: "Germany",
    FR: "France",
    IT: "Italy",
    PT: "Portugal",
    NL: "Netherlands",
    BE: "Belgium",
    PL: "Poland",
    AT: "Austria",
    SE: "Sweden",
    IE: "Ireland",
    GB: "United Kingdom",
    OTHER_EU: "Other EU countries",
    NON_EU: "Outside the EU",
  },
  establishments: {
    ES: "Spain",
    EU: "Another EU country",
    GB: "United Kingdom",
    NON_EU: "Outside the EU (China, USA, other)",
    NONE: "I don't have a company yet",
  },
  channels: {
    amazon_fba: "Amazon FBA",
    amazon_paneu: "Amazon Pan-European FBA",
    amazon_fbm: "Amazon FBM",
    shopify: "Shopify",
    woocommerce: "WooCommerce or another shop of your own",
    tiktok: "TikTok Shop",
    miravia: "Miravia",
    etsy_ebay: "Etsy or eBay",
    other: "Other channel",
  },
  products: {
    general: "Physical products in general",
    electronics: "Electrical or electronic equipment",
    batteries: "Batteries (including built-in ones)",
    textiles: "Clothing, footwear or home textiles",
    toys: "Toys or children's products",
    cosmetics: "Cosmetics or personal care",
    food: "Food or supplements",
    digital: "Digital products or services only",
  },
  services: {
    vat: "VAT registration and returns",
    oss: "OSS / IOSS",
    tax: "E-commerce tax advice",
    epr: "EPR and packaging registration",
    gpsr: "Product safety and compliance (GPSR)",
    rep: "Fiscal or authorised representation",
    legal: "E-commerce legal advice",
    marketplace: "Marketplace suspension or appeal",
    diagnostic: "Full diagnosis",
    refund: "Foreign VAT refund",
    other: "Other / not sure",
  },
  situations: {
    starting: "I am about to start selling",
    expanding: "I already sell and want to expand to other countries",
    regularize: "I sell abroad and I am not sure I am compliant",
    incident: "I have an urgent problem (notice, block, penalty)",
    unknown: "I don't know",
  },
  volumes: {
    lt10k: "Less than €10,000 a year outside my country",
    "10k_100k": "Between €10,000 and €100,000",
    "100k_1m": "Between €100,000 and €1M",
    gt1m: "More than €1M",
    unknown: "I don't know yet",
  },
  amazonPrograms: {
    local: "FBA in one country, selling only on that marketplace",
    efn: "European Fulfilment Network (EFN): stock in one country, shipped to others",
    paneu: "Pan-European FBA: Amazon distributes my stock",
    multi: "I send stock to warehouses in several countries myself (MCI)",
  },
  fiscalRepEstablishments: {
    ES: "Spain",
    EU: "Another EU country",
    AGREEMENT: "Outside the EU with an agreement (e.g. United Kingdom, Norway)",
    NON_EU: "Outside the EU (China, USA, other)",
  },
  fiscalRepTargets: {
    ES: "Spain",
    DE: "Germany",
    FR: "France",
    IT: "Italy",
    NL: "Netherlands",
    PL: "Poland",
    BE: "Belgium",
    PT: "Portugal",
    GB: "United Kingdom",
    CH: "Switzerland",
    NO: "Norway",
  },
  labellingRoles: {
    manufacturer: "Manufacturer or own brand",
    importer: "I import from outside the EU",
    distributor: "I resell products bought within the EU",
  },
  crossBorder: {
    none: "I don't sell to other countries",
    lt10k: "Up to €10,000",
    gt10k: "More than €10,000",
    unknown: "I don't know",
  },
  labellingCategories: {
    electric: "Electrical or electronic equipment",
    radio: "With Wi-Fi, Bluetooth or other radio",
    battery: "Contains batteries",
    toy: "Toys (children under 14)",
    cosmetic: "Cosmetics",
    textile: "Textiles and footwear",
    ppe: "Personal protective equipment",
    machine: "Machinery and power tools",
    other: "Other consumer product",
  },
};

/* ---------- Fuentes ---------- */

/** Etiqueta inglesa de las normas de EUR-Lex por su CELEX. La URL pasa de /ES/ a /EN/. */
const celex: Record<string, string> = {
  "32006L0112": "VAT Directive 2006/112/EC (EUR-Lex)",
  "32008L0009": "Directive 2008/9/EC, VAT refund to non-established businesses (EUR-Lex)",
  "32023R0988": "Regulation (EU) 2023/988 on general product safety (EUR-Lex)",
  "32019R1020": "Regulation (EU) 2019/1020 on market surveillance (EUR-Lex)",
  "32025R2650": "Regulation (EU) 2025/2650 amending the deforestation regulation (EUR-Lex)",
  "32025R0040": "Regulation (EU) 2025/40 on packaging and packaging waste (EUR-Lex)",
  "32019R1150": "Regulation (EU) 2019/1150 (P2B) on online platforms (EUR-Lex)",
  "32022R2065": "Regulation (EU) 2022/2065, Digital Services Act (EUR-Lex)",
  "32021L0514": "Directive (EU) 2021/514 (DAC7) (EUR-Lex)",
  "32016R0679": "Regulation (EU) 2016/679 (GDPR) (EUR-Lex)",
  "32022R0720": "Regulation (EU) 2022/720 on vertical agreements (EUR-Lex)",
  "32019L2161": "Directive (EU) 2019/2161 (Omnibus) on consumer protection (EUR-Lex)",
  "32024L0825": "Directive (EU) 2024/825 on environmental claims (EUR-Lex)",
  "32017R1001": "Regulation (EU) 2017/1001 on the European Union trade mark (EUR-Lex)",
  "32014L0035": "Directive 2014/35/EU, low voltage (EUR-Lex)",
  "32014L0030": "Directive 2014/30/EU, electromagnetic compatibility (EUR-Lex)",
  "32011L0065": "Directive 2011/65/EU, RoHS (EUR-Lex)",
  "32012L0019": "Directive 2012/19/EU, WEEE (EUR-Lex)",
  "32014L0053": "Directive 2014/53/EU, radio equipment (EUR-Lex)",
  "32023R1542": "Regulation (EU) 2023/1542 on batteries (EUR-Lex)",
  "32009L0048": "Directive 2009/48/EC on toy safety (EUR-Lex)",
  "32009R1223": "Regulation (EC) 1223/2009 on cosmetic products (EUR-Lex)",
  "32011R1007": "Regulation (EU) 1007/2011 on textile fibre names (EUR-Lex)",
  "32016R0425": "Regulation (EU) 2016/425 on personal protective equipment (EUR-Lex)",
  "32023R1230": "Regulation (EU) 2023/1230 on machinery (EUR-Lex)",
};

/** Otras fuentes por su URL española. BOE y AEAT conservan la URL y llevan «in Spanish». */
const sources: Record<string, { label: string; url: string }> = {
  "https://vat-one-stop-shop.ec.europa.eu/index_es": { label: "European Commission, VAT One-Stop Shop", url: "https://vat-one-stop-shop.ec.europa.eu/index_en" },
  "https://sede.agenciatributaria.gob.es/Sede/iva/regimenes-especiales-ventanilla-unica.html": {
    label: "Spanish Tax Agency, special one-stop-shop schemes (in Spanish)",
    url: "https://sede.agenciatributaria.gob.es/Sede/iva/regimenes-especiales-ventanilla-unica.html",
  },
  "https://www.boe.es/buscar/act.php?id=BOE-A-1992-28740": { label: "Spanish VAT Act, Law 37/1992 (BOE, in Spanish)", url: "https://www.boe.es/buscar/act.php?id=BOE-A-1992-28740" },
  "https://www.boe.es/buscar/act.php?id=BOE-A-2022-22690": { label: "Royal Decree 1055/2022 on packaging and packaging waste (BOE, in Spanish)", url: "https://www.boe.es/buscar/act.php?id=BOE-A-2022-22690" },
  "https://www.boe.es/buscar/act.php?id=BOE-A-2022-5809": { label: "Law 7/2022 on waste and contaminated soils (BOE, in Spanish)", url: "https://www.boe.es/buscar/act.php?id=BOE-A-2022-5809" },
  "https://www.boe.es/buscar/act.php?id=BOE-A-2003-23186": { label: "Spanish General Tax Act, Law 58/2003 (BOE, in Spanish)", url: "https://www.boe.es/buscar/act.php?id=BOE-A-2003-23186" },
  "https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758": { label: "Law 34/2002 on information society services (BOE, in Spanish)", url: "https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758" },
  "https://www.boe.es/buscar/act.php?id=BOE-A-2007-20555": { label: "Royal Legislative Decree 1/2007, Consumer Protection Act (BOE, in Spanish)", url: "https://www.boe.es/buscar/act.php?id=BOE-A-2007-20555" },
  "https://www.boe.es/buscar/act.php?id=BOE-A-1988-29001": { label: "Royal Decree 1468/1988 on labelling of industrial products (BOE, in Spanish)", url: "https://www.boe.es/buscar/act.php?id=BOE-A-1988-29001" },
  "https://www.verpackungsregister.org/": { label: "Zentrale Stelle Verpackungsregister (LUCID)", url: "https://www.verpackungsregister.org/" },
  "https://www.ecologie.gouv.fr/politiques-publiques/responsabilite-elargie-producteurs-rep": {
    label: "ADEME, unique identifier (IDU) for producer responsibility (in French)",
    url: "https://www.ecologie.gouv.fr/politiques-publiques/responsabilite-elargie-producteurs-rep",
  },
  "https://sellercentral-europe.amazon.com/": { label: "Amazon Seller Central, VAT obligations in Europe", url: "https://sellercentral-europe.amazon.com/" },
  "https://sell.amazon.es/precios": { label: "Amazon, seller plans and fees (in Spanish)", url: "https://sell.amazon.es/precios" },
  "https://sede.agenciatributaria.gob.es/Sede/calendario-contribuyente.html": {
    label: "Spanish Tax Agency, taxpayer calendar (in Spanish)",
    url: "https://sede.agenciatributaria.gob.es/Sede/calendario-contribuyente.html",
  },
  "https://www.ine.es/": { label: "INE, Intrastat statistics (in Spanish)", url: "https://www.ine.es/" },
  "https://ec.europa.eu/taxation_customs/tedb/": { label: "European Commission, TEDB database of VAT rates", url: "https://ec.europa.eu/taxation_customs/tedb/" },
  "https://sede.agenciatributaria.gob.es/Sede/aduanas/gestiones-aduaneras/intrastat.html": {
    label: "Spanish Tax Agency, Intrastat declaration (in Spanish)",
    url: "https://sede.agenciatributaria.gob.es/Sede/aduanas/gestiones-aduaneras/intrastat.html",
  },
  "https://sede.agenciatributaria.gob.es/Sede/iva/iva-comercio-electronico/presentacion-autoliquidaciones-periodicas-modelo-369/regimen-union.html": { label: "Spanish Tax Agency, Form 369, Union scheme (in Spanish)", url: "https://sede.agenciatributaria.gob.es/Sede/iva/iva-comercio-electronico/presentacion-autoliquidaciones-periodicas-modelo-369/regimen-union.html" },
  "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/manual-iva-2025/capitulo-09-declaraciones-informativas-iva-379/declaracion-recapitulativa-operac-intracomunitarias-modelo-349/plazo-presentacion.html": { label: "Spanish Tax Agency, VAT practical manual 2025: Form 349 filing deadline (in Spanish)", url: "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/manual-iva-2025/capitulo-09-declaraciones-informativas-iva-379/declaracion-recapitulativa-operac-intracomunitarias-modelo-349/plazo-presentacion.html" },
  "https://www.hacienda.gob.es/sgt/normativadoctrina/proyectos/12112025-proyecto-om-modelos-041-350.pdf": { label: "Spanish Ministry of Finance, draft order for Forms 041 and 350, 13 November 2025 (in Spanish)", url: "https://www.hacienda.gob.es/sgt/normativadoctrina/proyectos/12112025-proyecto-om-modelos-041-350.pdf" },
  "https://www.ihk.de/rhein-neckar/recht/steuerrecht/umsatzsteuer-international/eu-kleinunternehmerregelung-6676918": { label: "IHK Rhein-Neckar, EU small-business VAT scheme (in German)", url: "https://www.ihk.de/rhein-neckar/recht/steuerrecht/umsatzsteuer-international/eu-kleinunternehmerregelung-6676918" },
  "https://verpackungsregister.org/fileadmin/files/Themenpapiere/nicht_eingebunden/Themenpapier_Information-fuer-Versand-und-Onlinehandel.pdf": { label: "Verpackungsregister, information for mail-order and online sellers (in German)", url: "https://verpackungsregister.org/fileadmin/files/Themenpapiere/nicht_eingebunden/Themenpapier_Information-fuer-Versand-und-Onlinehandel.pdf" },
  "https://www.verpackungsregister.org/ppwr/bevollmaechtigung": { label: "Verpackungsregister, authorised representative (in German)", url: "https://www.verpackungsregister.org/ppwr/bevollmaechtigung" },
  "https://www.packagingeurope.com/eu-council-and-parliament-simplify-ppwrs-authorized-representative-rules/": { label: "Packaging Europe, provisional deal of 1 December 2026 on the authorised representative", url: "https://www.packagingeurope.com/eu-council-and-parliament-simplify-ppwrs-authorized-representative-rules/" },
  "https://www.miteco.gob.es/es/calidad-y-evaluacion-ambiental/temas/prevencion-y-gestion-residuos/prevencion-y-gestion-residuos/registro-productores-producto-seccion-envases.html": { label: "MITECO, Register of Product Producers, packaging section (in Spanish)", url: "https://www.miteco.gob.es/es/calidad-y-evaluacion-ambiental/temas/prevencion-y-gestion-residuos/prevencion-y-gestion-residuos/registro-productores-producto-seccion-envases.html" },
  "https://sede.agenciatributaria.gob.es/Sede/iva/iva-operaciones-comercio-exterior/identificacion-realizar-operaciones-otros-empresarios-ue.html": { label: "Spanish Tax Agency, identification for intra-EU trade: ROI, VIES and VAT number (in Spanish)", url: "https://sede.agenciatributaria.gob.es/Sede/iva/iva-operaciones-comercio-exterior/identificacion-realizar-operaciones-otros-empresarios-ue.html" },
  "https://ec.europa.eu/taxation_customs/vies/": { label: "European Commission, VAT number validation (VIES)", url: "https://ec.europa.eu/taxation_customs/vies/" },
  "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/guia-practica-cumplimentacion-modelo-censal-036/capitulo-06-impuesto-sobre-valor-anadido/registros/registro-operadores-intracomunitarios.html": { label: "Spanish Tax Agency, form 036 guide: register of intra-Community operators (in Spanish)", url: "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/guia-practica-cumplimentacion-modelo-censal-036/capitulo-06-impuesto-sobre-valor-anadido/registros/registro-operadores-intracomunitarios.html" },
  "https://www.sede.fnmt.gob.es/es/certificados/certificado-de-representante/lista-de-precios-politica-de-devolucion": { label: "FNMT, price list of the company representative certificate (in Spanish)", url: "https://www.sede.fnmt.gob.es/es/certificados/certificado-de-representante/lista-de-precios-politica-de-devolucion" },
};

function source(url: string): { label: string; url: string } | undefined {
  const eur = /^https:\/\/eur-lex\.europa\.eu\/legal-content\/ES\/TXT\/\?uri=CELEX:([0-9A-Z]+)$/.exec(url);
  if (eur) {
    const label = celex[eur[1]];
    return label ? { label, url: url.replace("/legal-content/ES/", "/legal-content/EN/") } : undefined;
  }
  return sources[url];
}

export const en: RulesCatalog = {
  // A mano a propósito: no se toman de las constantes vivas, para que un cambio de versión en las reglas haga fallar catalogMatchesRules
  // hasta que se revise este archivo (y se regeneren las huellas de tests/unit/fixtures).
  forVersions: { engine: "2026.11-r2", quick: "2026.11-q1", calendar: "2026.11-c3" },
  finding,
  quick,
  deadlineTitle: (prefix) => deadlineTitles[prefix],
  period,
  option: (list, code) => options[list]?.[code],
  source,
  disclaimer: (version) =>
    `Result generated automatically from general rules (version ${version}). It is guidance, not a legal opinion: a conclusion on your case requires a professional review of your details.`,
};
