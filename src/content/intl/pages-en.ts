import { SRC, pendingIntl, type IntlPageInput } from "./types";

const provider =
  "PRAETORIA SL (Praetoria Abogados, El Puig de Santa María, Valencia) provides EPR authorised representation and fiscal representation directly, once we have checked the requirements of your case and signed a written mandate. For product safety (GPSR) we advise directly and take on a responsible-person role only after an individual assessment, with specialised technical partners where the product needs them. The responsible lawyer is registered with the Valencia Bar (ICAV no. 13981).";

export const pagesEn: IntlPageInput[] = [
  {
    key: "epr-rep",
    locale: "en",
    slug: "epr-authorised-representative-spain",
    navLabel: "EPR authorised representative",
    keyword: "EPR authorised representative Spain",
    metaTitle: "EPR authorised representative in Spain for foreign sellers",
    metaDescription:
      "Selling packaged goods to Spain from abroad? We check whether you need an EPR authorised representative and handle the mandate, registration and reporting.",
    eyebrow: "Spain · Extended producer responsibility",
    h1: "EPR authorised representative in Spain for companies selling from abroad",
    intro:
      "If you ship packaged goods to customers in Spain without a Spanish entity, Spanish packaging law treats you as the producer. You need to be registered, report what you place on the market and finance its collection. A local authorised representative is how many foreign producers meet those duties, and from August 2026 the EU packaging regulation makes the role central.",
    highlights: [
      "Assessment of whether you are the producer in Spain",
      "Authorised representative mandate, scoped in writing",
      "Packaging registration and annual reporting",
      "Coordination with a collective EPR scheme",
    ],
    forWhom: [
      "Online shops in other EU countries shipping directly to Spanish consumers",
      "Brands outside the EU selling through Amazon.es or their own website",
      "Marketplace sellers asked by Amazon or other platforms for a Spanish registration number",
    ],
    sections: [
      {
        h2: "When Spain expects an authorised representative",
        body: [
          "Royal Decree 1055/2022 defines the producer as whoever first places packaged products on the Spanish market, including sellers established in another country who sell at a distance to Spanish end users. Those producers can meet their obligations through an authorised representative established in Spain.",
          "Regulation (EU) 2025/40, applicable since 12 August 2026, requires producers that make packaging available for the first time in a Member State where they are not established to appoint an authorised representative for EPR there by written mandate (Article 45). The Spanish Ministry's interpretive note of July 2026 confirms that a manufacturer established abroad that sells directly to end users in Spain must appoint one. If you sell to a Spanish importer or distributor, that company is usually the producer instead.",
          "In practice the representative needs a Spanish tax ID and acts through a representative digital certificate or the electronic register of powers of attorney. A branch is not enough; a Spanish subsidiary avoids the need. In early December 2026 the Council and the European Parliament reached a provisional agreement to suspend the authorised representative obligation for producers that place less than one tonne of packaging per year on the market of a Member State. It still needs formal adoption and publication and is not applicable law today.",
        ],
      },
      {
        h2: "Packaging is not the only EPR stream",
        body: [
          "Electrical and electronic equipment, batteries and, increasingly, textiles have their own producer registers in Spain, with similar representative rules. We tell you which streams apply to your catalogue so nothing is left out.",
        ],
        bullets: [
          "Packaging: Producer Register, packaging section (Ministry for the Ecological Transition)",
          "Electrical and electronic equipment: Royal Decree 110/2015",
          "Batteries: Regulation (EU) 2023/1542 and Spanish implementing rules",
        ],
      },
      {
        h2: "What the representative takes on",
        body: [
          "The authorised representative acts in your name before the Spanish authorities for the EPR obligations listed in the mandate: registration, reporting of quantities and membership of a collective scheme. It does not replace your responsibility for accurate data, so the mandate sets out what you provide, when, and what happens if figures change.",
        ],
      },
    ],
    scope: [
      "Producer status analysis by channel (own shop, Amazon, B2B)",
      "List of EPR streams and registers that apply to you",
      "Draft mandate with scope, duration, data flows and liability",
      "Registration in the Spanish Producer Register, packaging section",
      "Annual declaration of packaging placed on the Spanish market",
      "Coordination with the collective EPR scheme you join",
    ],
    documents: [
      "Company registration extract and VAT or tax number in your country",
      "Description of products and packaging (materials and approximate weights)",
      "Sales channels and estimated units shipped to Spain",
      "Power of attorney for the signatory",
    ],
    process: [
      { title: "Tell us how you sell", text: "Short form: country, products, channels and current status." },
      { title: "Assessment", text: "We confirm whether you are the producer in Spain and which streams apply." },
      { title: "Written quote and mandate", text: "Scope, deliverables, who acts and the information you will provide." },
      { title: "Registration and reporting", text: "We file the registration and keep a calendar of declarations." },
    ],
    modalities: [{"name": "Registration and set-up", "text": "We confirm you are the producer in Spain, prepare the representation (Spanish tax ID and electronic power of attorney) and register you in the Producer Register, packaging section."}, {"name": "Annual representation", "text": "We act as your authorised representative in Spain: Ministry communications, requests, reminders and renewals, all within the written mandate."}, {"name": "Packaging declarations", "text": "Annual report of packaging placed on the Spanish market by material, or the simplified declaration where your volumes allow it."}, {"name": "All-in annual package", "text": "Set-up, mandate, coordination with your collective scheme (SCRAP) and the annual declaration, with one contact in Spain."}],
    outcomes: ["Spanish producer registration number to give Amazon, platforms and customers", "Written mandate stating exactly what we do and what data you provide", "Membership of a collective scheme coordinated, with its contributions kept separate", "Calendar of declarations and renewals", "One contact for any letter from the Spanish authorities"],
    notThis:
      "An EPR authorised representative is not a fiscal representative for VAT, nor the EU economic operator required for product safety (GPSR). Each role has its own rules and may be held by different providers.",
    provider,
    faqs: [
      {
        q: "We already have a German LUCID number. Does it cover Spain?",
        a: "No. LUCID is the German packaging register. Spain has its own Producer Register and its own collective schemes, so you need a separate registration.",
      },
      {
        q: "Does Amazon handle Spanish EPR for us?",
        a: "Amazon may offer EPR services in some countries and categories, but the legal obligation remains yours. If you sell through your own shop as well, nobody else reports those packages.",
      },
      {
        q: "Is a representative mandatory today or only from 2026?",
        a: "Spanish law already provides for representatives of foreign producers, and the EU regulation makes appointment the rule from August 2026, with some dates phased in. We confirm the position for your products and channels.",
      },
    ],
    sources: [
      { label: "Royal Decree 1055/2022 on packaging (BOE, in Spanish)", url: SRC.rd1055 },
      { label: "Regulation (EU) 2025/40 on packaging and packaging waste (EUR-Lex)", url: SRC.ppwr },
      { label: "Producer Register, packaging section (MITECO, in Spanish)", url: SRC.miteco },
      { label: "Royal Decree 110/2015 on electrical and electronic equipment (BOE)", url: SRC.raee },
      { label: "German Federal Environment Ministry (BMUKN), suspension of the authorised representative rule (04/12/2026, in German)", url: "https://www.bundesumweltministerium.de/ME12010" },
      {
        label: "Packaging Europe, provisional agreement on the PPWR authorised representative rules (02/12/2026)",
        url: "https://www.packagingeurope.com/eu-council-and-parliament-simplify-ppwrs-authorized-representative-rules/",
      },
    ],
    esPath: "/servicios/representante-autorizado-epr/",
    related: ["packaging", "gpsr", "amazon"],
    esTools: ["evaluador-epr-envases"],
    quote: { service: "epr", need: "epr-rep" },
    review: { ...pendingIntl("Confirm RD 1055/2022 article on representatives of foreign producers and PPWR phase-in dates. Confirm capacity to act as authorised representative."), updatedAt: "2026-12-08" },
  },
  {
    key: "packaging",
    locale: "en",
    slug: "packaging-registration-spain",
    navLabel: "Packaging registration",
    keyword: "packaging registration Spain",
    metaTitle: "Packaging registration in Spain for foreign online sellers",
    metaDescription:
      "Packaging registration in Spain's Producer Register, scheme membership and annual declarations, for companies selling into Spain from abroad.",
    eyebrow: "Spain · Packaging",
    h1: "Packaging registration in Spain for companies selling from abroad",
    intro:
      "Every box you ship to a Spanish customer counts as packaging placed on the Spanish market. Registration, scheme membership and yearly declarations are separate steps, and marketplaces increasingly ask for proof. We take you through each one.",
    highlights: [
      "Registration in the Producer Register, packaging section",
      "Choice of collective scheme or individual system",
      "Annual declaration of quantities by material",
      "Labelling and plastic packaging tax check",
    ],
    forWhom: [
      "E-commerce brands shipping orders from a warehouse outside Spain",
      "Sellers whose stock sits in Amazon warehouses in Spain",
      "Manufacturers selling to Spanish distributors for the first time",
    ],
    sections: [
      {
        h2: "Four steps that are often confused",
        body: ["Spanish packaging EPR has several layers. Registering alone does not make you compliant."],
        bullets: [
          "Registration: entry in the Producer Register, packaging section",
          "Membership: joining a collective EPR scheme (SCRAP) or setting up an individual system",
          "Declarations: reporting the packaging you placed on the market each year",
          "Representation: an authorised representative where you are not established in Spain",
        ],
      },
      {
        h2: "What counts as your packaging",
        body: [
          "Sales packaging, the outer box and filling material sent to consumers all count. Who reports depends on who first places the packaged product on the Spanish market, which changes with the sales model: direct shipping, Spanish stock or sales through a distributor.",
          "If your packaging contains non-reusable plastic, check the Spanish special tax on non-reusable plastic packaging (Law 7/2022), which applies to manufacturers, importers and intra-EU acquirers.",
        ],
      },
      {
        h2: "If you know France or Germany",
        body: [
          "Spain does not use the French unique identifier (IDU) or the German LUCID system. The logic is similar, but the register, the schemes and the reporting are Spanish and run separately.",
        ],
      },
    ],
    scope: [
      "Analysis of your role in each sales channel",
      "Registration and update of your record",
      "Support choosing and joining a collective scheme",
      "Calculation and filing of the annual declaration",
      "Review of packaging marking for Spain",
      "Plastic packaging tax check",
    ],
    documents: [
      "Company details and tax number in your country",
      "Packaging list by material with unit weights",
      "Units shipped to Spain in the last year or a forecast",
      "Current EPR registrations in other countries, if any",
    ],
    process: [
      { title: "Short questionnaire", text: "Products, packaging, channels and volumes." },
      { title: "Compliance map", text: "Which steps you need in Spain and in which order." },
      { title: "Registration and membership", text: "We file the registration and coordinate the scheme." },
      { title: "Yearly reporting", text: "We prepare the declaration with your figures and remind you of deadlines." },
    ],
    modalities: [{"name": "Registration", "text": "Producer status check and registration in the Spanish Producer Register, packaging section."}, {"name": "Registration and scheme", "text": "Registration plus coordination of your membership of a collective scheme (SCRAP) for household packaging."}, {"name": "Ongoing reporting", "text": "Annual packaging declaration and updates when your products, materials or channels change."}],
    outcomes: ["Registration number you can show marketplaces", "Clear view of which packaging counts and who declares it", "Collective scheme membership coordinated", "Reminders before each declaration"],
    notThis:
      "Packaging registration is not the same as appointing an authorised representative, and it does not cover VAT or product safety duties.",
    provider,
    faqs: [
      {
        q: "Is there a minimum volume before registration is required?",
        a: "Registration does not depend on a minimum volume. Some reporting details and fees do depend on quantities.",
      },
      {
        q: "Can we register ourselves?",
        a: "Yes, but the procedure is in Spanish, needs a Spanish electronic identification or a representative, and must match what you declare to the scheme. We handle it end to end if you prefer.",
      },
      {
        q: "What happens if we are not registered?",
        a: "You may face administrative penalties, and marketplaces may ask for registration proof before listing products.",
      },
    ],
    sources: [
      { label: "Royal Decree 1055/2022 on packaging (BOE, in Spanish)", url: SRC.rd1055 },
      { label: "Producer Register, packaging section (MITECO, in Spanish)", url: SRC.miteco },
      { label: "Law 7/2022 on waste, plastic packaging tax (BOE, in Spanish)", url: SRC.ley7 },
      { label: "Regulation (EU) 2025/40 on packaging (EUR-Lex)", url: SRC.ppwr },
    ],
    related: ["epr-rep", "amazon", "vat"],
    esTools: ["evaluador-epr-envases"],
    quote: { service: "epr", need: "packaging" },
    review: pendingIntl("Confirm declaration deadline, electronic access route for foreign producers and marking obligations under RD 1055/2022."),
  },
  {
    key: "vat",
    locale: "en",
    slug: "vat-registration-spain",
    navLabel: "Spanish VAT registration",
    keyword: "Spanish VAT number / VAT registration Spain",
    metaTitle: "Spanish VAT number and VAT registration for foreign companies",
    metaDescription:
      "When a foreign company needs a Spanish VAT number, what OSS covers and what it does not, and how we register you and file Spanish VAT returns.",
    eyebrow: "Spain · VAT",
    h1: "Spanish VAT registration for foreign companies selling in Spain",
    intro:
      "A Spanish VAT number is not always needed. Distance sales from another EU country can go through the One-Stop Shop. But stock in a Spanish warehouse, local sales or imports usually mean registering with the Spanish Tax Agency. We tell you which case you are in and handle the registration and the returns.",
    highlights: [
      "Analysis of whether you need to register in Spain",
      "Tax ID (NIF) and VAT registration with the Tax Agency",
      "Intra-EU operator registration (ROI/VIES) where needed",
      "Periodic VAT returns and annual summary",
    ],
    forWhom: [
      "Sellers whose stock is stored in Spain, including Amazon FBA or Pan-European",
      "Companies importing goods into Spain in their own name",
      "Businesses making local sales in Spain that are not covered by reverse charge",
    ],
    sections: [
      {
        h2: "When registration is usually required",
        body: [
          "The general rule follows the goods. When goods are stored in Spain and sold from there, the sale takes place in Spain and the seller registers there. OSS only covers intra-EU distance sales to consumers and certain services, not sales from a local warehouse.",
        ],
        bullets: [
          "Stock held in Spain, including marketplace fulfilment centres",
          "Imports cleared in Spain with you as importer",
          "Transfers of your own goods into Spain from another Member State",
          "Local B2C sales or B2B sales outside reverse charge",
        ],
      },
      {
        h2: "What changes if you are outside the EU",
        body: [
          "Companies established outside the EU usually have to appoint a fiscal representative in Spain to register. Marketplaces may also be deemed suppliers for some of your sales, which changes who declares the VAT. We map both before you start.",
        ],
      },
      {
        h2: "After registration",
        body: [
          "Registration is the start. You will file periodic VAT returns (Form 303), an annual summary (Form 390) and, where you move goods between Member States, the recapitulative statement (Form 349). We keep the calendar and reconcile your marketplace reports with what is declared.",
        ],
      },
    ],
    scope: [
      "Assessment of the registration trigger and of OSS options",
      "Census registration and Spanish tax ID (Form 036)",
      "Intra-EU operator registration for a valid VIES number",
      "Quarterly or monthly VAT returns and annual summary",
      "Reconciliation with Amazon or marketplace VAT reports",
      "Coordination with your accountants at home",
    ],
    documents: [
      "Certificate of incorporation and articles, often apostilled",
      "VAT or tax certificate from your home country",
      "Identity documents of directors and power of attorney",
      "Description of the planned operations in Spain",
    ],
    process: [
      { title: "Short form", text: "Country, stock location, channels and timing." },
      { title: "Diagnosis", text: "Do you need to register, and is OSS enough for part of your sales." },
      { title: "Registration", text: "We prepare and file the forms with the Spanish Tax Agency." },
      { title: "Ongoing returns", text: "Periodic filings with a shared calendar." },
    ],
    modalities: [{"name": "NIF and VAT registration", "text": "Spanish tax ID (NIF) for your company and registration for VAT with form 036."}, {"name": "Periodic returns", "text": "VAT returns and the annual summary when you hire us for them, reconciled with your marketplace reports."}, {"name": "Ongoing tax management", "text": "Returns, notices from the Tax Agency and changes to your registration, handled month by month."}],
    outcomes: ["Spanish VAT number and, where it applies, entry in the intra-EU register (VIES)", "Calendar of returns adapted to your operations", "Electronic notices received and explained", "One contact for the Spanish Tax Agency"],
    notThis:
      "VAT registration is not the same as OSS registration in your own country, and it does not cover packaging EPR or product safety obligations.",
    provider,
    faqs: [
      {
        q: "How long does it take to get a Spanish VAT number?",
        a: "It depends on the documents and on the tax office. We do not promise a fixed date. Starting before stock arrives in Spain avoids problems.",
      },
      {
        q: "We are registered for OSS in Germany. Do we still need Spain?",
        a: "Only if your goods are stored in Spain or you carry out local operations there. Pure distance sales from Germany to Spanish consumers go through OSS.",
      },
      {
        q: "Do we need a Spanish bank account?",
        a: "Not always. Payment of Spanish VAT from foreign accounts is possible in some cases. We check what applies to you.",
      },
    ],
    sources: [
      { label: "Spanish VAT Act, Law 37/1992 (BOE, in Spanish)", url: SRC.liva },
      { label: "Spanish Tax Agency, non-residents (in English)", url: SRC.aeatNonResident },
      { label: "Council Directive 2006/112/EC on VAT (EUR-Lex)", url: SRC.vatDirective },
      { label: "European Commission, VAT One-Stop Shop", url: SRC.oss },
    ],
    related: ["fiscal-rep", "amazon", "packaging"],
    esTools: ["evaluador-fiscalidad-internacional", "evaluador-oss-ioss", "calendario-fiscal-ecommerce", "calculadora-iva-paises-ue"],
    quote: { service: "vat", need: "vat" },
    review: pendingIntl("Confirm foreign-account payment options and current documentation requirements for non-resident registration."),
  },
  {
    key: "fiscal-rep",
    locale: "en",
    slug: "fiscal-representative-spain",
    navLabel: "Fiscal representative",
    keyword: "fiscal representative Spain / fiscal representation Spain",
    metaTitle: "Fiscal representation in Spain: when you need one",
    metaDescription:
      "Fiscal representation in Spain: when a fiscal representative is mandatory for VAT, when it is optional, and how we review your case before taking the role.",
    eyebrow: "Spain · Fiscal representation",
    h1: "Fiscal representative in Spain: when you need one and how it works",
    intro:
      "A fiscal representative in Spain is a person or firm with a Spanish tax address that deals with the Tax Agency on your behalf. Many companies established outside the EU must appoint one to register for VAT in Spain. EU companies usually do not, though some appoint a representative to receive notices. Because the representative answers to the Tax Agency, we review your operations before accepting the role.",
    highlights: [
      "Analysis of whether representation is mandatory for you",
      "Representation before the Spanish Tax Agency",
      "Spanish tax ID and VAT registration",
      "Coordination with representatives in other countries",
    ],
    forWhom: [
      "Companies from the UK, the US, China and other non-EU countries selling in Spain",
      "EU companies that want a Spanish point of contact for tax notices",
      "Sellers who received a request from the Tax Agency and have no local contact",
    ],
    sections: [
      {
        h2: "When it is mandatory",
        body: [
          "Article 164.One.7 of the Spanish VAT Act requires taxable persons not established in the EU to appoint a representative when they must comply with Spanish VAT obligations, unless they are established in a country with mutual assistance instruments comparable to those within the EU. Under the General Tax Act (article 47), non-residents must appoint a representative only where tax legislation expressly requires it. For non-resident income tax, article 10.1 of that law requires one when the company operates in Spain through a permanent establishment or when the tax authorities request it.",
          "The Tax Agency currently lists only Norway as a country with equivalent mutual assistance, so companies from the UK, the US or China normally need a representative. EU companies selling into mainland Spain and the Balearics do not. Special schemes such as the OSS have their own rules, which we check for your flows.",
        ],
      },
      {
        h2: "Mandatory, voluntary and advisory roles",
        body: ["Representation means different things depending on the case:"],
        bullets: [
          "Mandatory fiscal representation for VAT registration",
          "Voluntary representative to receive notifications in Spain",
          "Tax advice without representation",
          "IOSS intermediary for low-value imports: a separate regime we do not take on at this stage",
        ],
      },
      {
        h2: "Why we review your case first",
        body: [
          "The representative answers to the Tax Agency, so we look at your business model, pending obligations and records before accepting. We may ask for guarantees depending on the case. The terms are set in a written agreement.",
        ],
      },
    ],
    scope: [
      "Analysis of whether representation is mandatory in your case",
      "Written representation agreement",
      "Spanish tax ID and VAT registration",
      "Receipt and handling of Tax Agency notifications",
      "Periodic VAT returns, if you hire them",
      "Answers to requests and reviews",
    ],
    documents: [
      "Company documents and home-country tax certificate",
      "Description of operations in Spain and expected volumes",
      "Previous Spanish filings, if any",
      "Any notice received from the Spanish authorities",
    ],
    process: [
      { title: "Short form", text: "Country, operations, current registrations and any notice received." },
      { title: "Needs assessment", text: "Mandatory, voluntary or not needed." },
      { title: "Written agreement", text: "Scope, liability, guarantees and fees." },
      { title: "Registration and representation", text: "We file and act as your contact with the Tax Agency." },
    ],
    modalities: [{"name": "Set-up", "text": "We check whether representation is mandatory or voluntary for you, prepare the powers and file the census registration naming the representative."}, {"name": "Annual fiscal representation", "text": "We receive tax notices and act before the Spanish Tax Agency within the agreed mandate."}, {"name": "Returns and recurring management", "text": "Periodic returns, requests and changes, when you hire them."}, {"name": "International tax advice", "text": "Analysis of your operations across countries, with specialist tax partners when the file requires it."}],
    outcomes: ["Representative registered with the Spanish Tax Agency", "Notices received, explained and answered on time", "Calendar of the returns you have hired", "Written mandate with scope, duration and termination"],
    notThis: "A fiscal representative is not an IOSS intermediary, a customs representative or the importer of record; we do not take on those roles at this stage. Ordinary representation does not mean the representative assumes all your tax liability: you remain the taxpayer, and the mandate sets out what each side does.",
    provider,
    faqs: [
      {
        q: "What is fiscal representation in Spain?",
        a: "It is the appointment, by written mandate, of a person or firm with a Spanish tax address to act before the Tax Agency for a company not established in Spain: receiving notices, filing the returns the mandate covers and answering requests. The company remains the taxpayer.",
      },
      {
        q: "We are a Portuguese company. Do we need a fiscal representative in Spain?",
        a: "Generally not. EU companies can register directly. You may still appoint a representative to manage notifications.",
      },
      {
        q: "Does a UK company need one after Brexit?",
        a: "It depends on the mutual assistance arrangements in force. We confirm the current position before you register.",
      },
      {
        q: "Is the representative liable for our VAT?",
        a: "The representative takes on duties before the Tax Agency, which is why we review the case and may ask for guarantees. The agreement sets out the details.",
      },
    ],
    sources: [
      { label: "Spanish VAT Act, art. 164 (BOE, in Spanish)", url: SRC.liva },
      { label: "Non-Resident Income Tax Act, art. 10 (BOE, in Spanish)", url: SRC.trlirnr },
      { label: "Spanish Tax Agency, non-residents (in English)", url: SRC.aeatNonResident },
    ],
    esPath: "/servicios/representacion-fiscal/",
    related: ["vat", "epr-rep", "amazon"],
    esTools: ["evaluador-representante-fiscal", "evaluador-fiscalidad-internacional"],
    quote: { service: "rep", need: "fiscal-rep" },
    review: { ...pendingIntl("Confirm art. 164.Uno.7.º LIVA wording, UK position after Brexit and guarantee policy. Confirm capacity to act as fiscal representative."), updatedAt: "2026-12-08" },
  },
  {
    key: "gpsr",
    locale: "en",
    slug: "gpsr-compliance-spain",
    navLabel: "GPSR and product safety",
    keyword: "GPSR compliance Spain / EU responsible person",
    metaTitle: "GPSR responsible person and compliance for selling in Spain",
    metaDescription:
      "What the General Product Safety Regulation requires to sell in Spain: EU economic operator, listing information, safety details in Spanish and recalls.",
    eyebrow: "Spain · Product safety",
    h1: "GPSR compliance for selling consumer products in Spain",
    intro:
      "Since 13 December 2024 the General Product Safety Regulation applies across the EU. To sell in Spain, your products and online listings must identify the manufacturer, an economic operator established in the EU when the manufacturer is outside it, and safety information in Spanish.",
    highlights: [
      "Check of who your EU economic operator is",
      "Online listing information under Article 19",
      "Spanish-language warnings and instructions",
      "Incident, notice and recall procedures",
    ],
    forWhom: [
      "Non-EU manufacturers selling through Amazon.es or their own shop",
      "Brands that import under their own name and become the legal manufacturer",
      "EU sellers entering Spain who want their listings reviewed",
    ],
    sections: [
      {
        h2: "You do not always need someone in Spain",
        body: [
          "The GPSR requires an economic operator established in the EU, not necessarily in Spain. An importer, an authorised representative or a fulfilment service provider in any Member State can fill the role. We check who that is for each product and whether the details on the product and in the listing match.",
        ],
      },
      {
        h2: "What your listing must show",
        body: ["Article 19 requires online offers to show clearly:"],
        bullets: [
          "Name, trade mark and contact details of the manufacturer",
          "Details of the EU responsible person where the manufacturer is outside the EU",
          "Information identifying the product, including a picture and type",
          "Warnings and safety information in the language of the country, Spanish for Spain",
        ],
      },
      {
        h2: "Legal review is not product testing",
        body: [
          "We review your obligations, documentation and listings. Laboratory testing, CE certification under sector rules and taking on the economic operator role are separate services, provided by technical partners or by you, and we say clearly who does what.",
        ],
      },
    ],
    scope: [
      "Mapping of your role: manufacturer, importer or distributor",
      "Identification of sector rules (toys, electrical, cosmetics)",
      "Review of product labels and online listings for Spain",
      "Spanish safety texts and warnings",
      "Incident and recall procedure",
      "Coordination with the EU economic operator",
    ],
    documents: [
      "Product list with categories and photos of labels",
      "Existing technical documentation or risk analysis",
      "Details of your current EU economic operator, if any",
      "Links to your listings",
    ],
    process: [
      { title: "Short form", text: "Role, products, channels and current operator." },
      { title: "Gap review", text: "What is missing for Spain, product by product." },
      { title: "Written quote", text: "Documents and texts to prepare, with who provides each part." },
      { title: "Implementation", text: "Corrected listings and procedures in place." },
    ],
    modalities: [{"name": "GPSR legal review", "text": "Review of your listings, labels and safety information against Regulation (EU) 2023/988."}, {"name": "Compliance coordination", "text": "Document review, corrective plan and coordination with technical partners when a product needs testing or sector expertise."}, {"name": "Responsible person in the EU", "text": "Only after an individual assessment of the technical documentation, risk, our capacity and insurance. Our name and address may only appear on products once the mandate is signed."}],
    outcomes: ["List of what each listing and label must show", "Plan of documents to complete, by product", "Clear allocation of roles: manufacturer, importer, authorised representative", "Contact for authorities and marketplaces, when we accept the role"],
    notThis: "We are a law firm, not an engineering firm, testing laboratory or certification body. Advice on GPSR is not the same as acting as your authorised representative or as the EU responsible person.",
    provider,
    faqs: [
      {
        q: "Does every foreign company need a responsible person in Spain?",
        a: "No. The requirement is an economic operator established in the EU. It can be in another Member State.",
      },
      {
        q: "Does GPSR replace CE marking?",
        a: "No. GPSR is the general safety net. Products covered by sector rules, such as toys or electrical equipment, still follow those rules.",
      },
      {
        q: "Do safety texts have to be in Spanish?",
        a: "Safety information and warnings must be in a language easily understood by consumers in the country where the product is sold. For Spain, that means Spanish.",
      },
    ],
    sources: [
      { label: "Regulation (EU) 2023/988 on general product safety (EUR-Lex)", url: SRC.gpsr },
      { label: "Regulation (EU) 2019/1020 on market surveillance (EUR-Lex)", url: SRC.surveillance },
      { label: "Safety Gate, EU rapid alert system", url: SRC.safetyGate },
    ],
    esPath: "/servicios/gpsr-seguridad-productos/",
    related: ["epr-rep", "amazon", "lawyer"],
    esTools: ["evaluador-gpsr", "evaluador-etiquetado-marcado-ce"],
    quote: { service: "gpsr", need: "gpsr" },
    review: pendingIntl("Confirm Spanish-language requirement wording and Spanish market surveillance authorities. Confirm technical partners."),
  },
  {
    key: "lawyer",
    locale: "en",
    slug: "ecommerce-lawyer-spain",
    navLabel: "E-commerce lawyer in Spain",
    keyword: "e-commerce lawyer Spain",
    metaTitle: "E-commerce lawyer in Spain for foreign online businesses",
    metaDescription:
      "Spanish legal services for foreign online sellers: consumer terms, privacy, distribution and logistics contracts, marketplace disputes and official requests.",
    eyebrow: "Spain · Legal services",
    h1: "E-commerce lawyer in Spain for foreign companies entering the market",
    intro:
      "Selling to Spanish consumers means Spanish consumer law, data protection rules and, sometimes, disputes before Spanish authorities or courts. Praetoria Abogados reviews your terms, drafts the contracts you need with Spanish partners and acts for you when something goes wrong.",
    highlights: [
      "Terms of sale and information duties for Spanish consumers",
      "Privacy policy, cookies and data processing agreements",
      "Distribution, logistics and supplier contracts",
      "Marketplace disputes and official requests",
    ],
    forWhom: [
      "Online shops opening a Spanish storefront",
      "Brands appointing a Spanish distributor or 3PL",
      "Sellers facing a Spanish consumer claim, a blocked account or a request from an authority",
    ],
    sections: [
      {
        h2: "Consumer law in Spain",
        body: [
          "Spanish consumers have a 14-day right of withdrawal, a three-year legal guarantee for new goods and detailed pre-contractual information rights under the Spanish Consumer Act. Missing withdrawal information extends the withdrawal period to up to twelve months. We adapt your terms and checkout to Spain.",
        ],
      },
      {
        h2: "Contracts with Spanish partners",
        body: [
          "Distribution, agency, warehousing and transport contracts governed by Spanish law, or with clauses that hold up before Spanish courts: liability for products, stock losses, payment terms, jurisdiction and governing law.",
        ],
      },
      {
        h2: "When something goes wrong",
        body: [
          "Account suspensions, withheld marketplace funds, consumer complaints, requests from consumer or data protection authorities. The EU Platform-to-Business Regulation gives sellers rights to reasons and internal complaints, which we use before considering court action.",
        ],
      },
    ],
    scope: [
      "Review and drafting of terms of sale for Spain",
      "Privacy notice, cookie policy and data processing agreements",
      "Commercial contracts with Spanish partners",
      "Handling of consumer complaints and authority requests",
      "Marketplace disputes and claims",
      "Ongoing legal advice for your Spanish operations",
    ],
    documents: [
      "Current terms, policies and checkout screenshots",
      "Draft or existing contracts with Spanish partners",
      "Any claim, notice or correspondence received",
    ],
    process: [
      { title: "Short form", text: "Company, sector, channel and the issue or project." },
      { title: "First assessment", text: "We tell you what is involved and whether there is a deadline." },
      { title: "Written quote", text: "Scope and fees agreed before any work starts." },
      { title: "Work and follow-up", text: "Drafting, negotiation or representation." },
    ],
    notThis:
      "Legal advice does not include acting as your fiscal or EPR representative unless agreed separately in writing.",
    provider,
    faqs: [
      {
        q: "Can we work with you in English?",
        a: "Yes. The firm works in Spanish, English, French, Italian, German and Dutch. Filings with Spanish authorities and courts are made in Spanish.",
      },
      {
        q: "Can you represent us before Spanish courts?",
        a: "Praetoria Abogados is a Spanish law firm. Whether a matter goes to court, and the cost, is assessed and agreed with you first.",
      },
      {
        q: "Do our EU-wide terms work in Spain?",
        a: "Often partly. Spanish rules add details on withdrawal, guarantees and information duties that EU templates tend to miss.",
      },
      {
        q: "Should we send documents with the first request?",
        a: "No. Describe the situation briefly. We ask for documents only once we know what is needed.",
      },
    ],
    sources: [
      { label: "Spanish Consumer Act, RDL 1/2007 (BOE, in Spanish)", url: SRC.trlgdcu },
      { label: "Spanish e-commerce act, Law 34/2002 (BOE, in Spanish)", url: SRC.lssi },
      { label: "Spanish Data Protection Agency (AEPD)", url: SRC.aepd },
      { label: "Regulation (EU) 2019/1150, platform-to-business (EUR-Lex)", url: SRC.p2b },
    ],
    related: ["amazon", "gpsr", "fiscal-rep"],
    esTools: ["auditoria-juridica-tienda-online"],
    quote: { service: "legal", need: "lawyer" },
    review: pendingIntl("Working languages confirmed by the owner on 29/11/2026 (ES, EN, FR, IT, DE, NL); no individual language level claimed. Linguistic review pending."),
  },
  {
    key: "amazon",
    locale: "en",
    slug: "selling-on-amazon-spain",
    navLabel: "Selling on Amazon Spain",
    keyword: "how to sell on Amazon Spain / selling on Amazon Spain / Amazon Spain VAT",
    metaTitle: "How to sell on Amazon Spain from abroad: VAT, EPR and GPSR",
    metaDescription:
      "How to sell on Amazon Spain from abroad: Seller Central, VAT with FBA and Pan-European stock, packaging EPR, GPSR listings and DAC7 reporting.",
    eyebrow: "Spain · Amazon.es",
    h1: "How to sell on Amazon Spain: the tax and compliance side",
    intro:
      "To sell on Amazon Spain you open an Amazon.es account in Seller Central, and that is the easy part. What you owe in Spain depends on where your stock sits, who ships the orders and what you sell. We look at your fulfilment model and tell you which registrations you need before your first Spanish sale.",
    highlights: [
      "VAT position with FBA, EFN or Pan-European",
      "Packaging EPR for Spanish shipments",
      "GPSR information on your listings",
      "Reconciliation of Amazon VAT and DAC7 reports",
    ],
    forWhom: [
      "Sellers already on Amazon.de, .fr or .it adding Spain",
      "Non-EU brands launching on Amazon Europe",
      "Sellers whose stock Amazon has started moving to Spanish warehouses",
    ],
    sections: [
      {
        h2: "Your fulfilment model decides your VAT",
        body: [
          "With the European Fulfilment Network your stock stays in one country and Spanish orders are distance sales, usually declared through OSS. With Pan-European FBA, Amazon may store your goods in Spain, which normally means a Spanish VAT registration and declarations of stock transfers. Merchant-fulfilled sales from outside Spain follow the general distance-selling rules.",
        ],
      },
      {
        h2: "Platform rules and the law are different things",
        body: [
          "Amazon asks for certain numbers and documents before activating programmes or categories. Those are platform requirements. The legal obligations come from Spanish and EU law and apply whether or not Amazon asks. We separate both so you know what is mandatory and what is a marketplace condition.",
        ],
      },
      {
        h2: "Beyond VAT",
        body: [
          "Your Spanish packaging obligations, product safety information on listings and Amazon's reporting of your sales to tax authorities under DAC7 all need to line up with what you declare.",
        ],
      },
    ],
    scope: [
      "Analysis of your fulfilment model and stock locations",
      "Spanish VAT registration and returns where required",
      "Packaging registration and EPR declarations",
      "GPSR review of your listings for Spain",
      "Reconciliation of Amazon VAT transaction reports",
      "Answers to Amazon or Tax Agency requests",
    ],
    documents: [
      "Seller Central reports (VAT transactions, inventory by country)",
      "List of products and packaging",
      "Existing VAT and EPR registrations in other countries",
    ],
    process: [
      { title: "Short form", text: "Marketplaces, programme, stock and launch date." },
      { title: "Obligation map", text: "VAT, EPR and product rules for Spain, in order." },
      { title: "Written quote", text: "Registrations and ongoing filings priced in advance." },
      { title: "Launch and follow-up", text: "Registrations in place and a filing calendar." },
    ],
    notThis:
      "We are not affiliated with Amazon and do not manage seller accounts or advertising. We handle the legal and tax obligations behind selling on Amazon.es.",
    provider,
    faqs: [
      {
        q: "How do I sell on Amazon Spain from abroad?",
        a: "Register a seller account on Amazon.es through Seller Central; a Spanish company is not required. Before the first sale, check four things: where your stock is held (that decides the VAT position), your packaging registration for Spain, the product-safety information (GPSR) on each listing, and the VAT and DAC7 reports Amazon sends to the tax authorities.",
      },
      {
        q: "Does Amazon collect VAT for us in Spain?",
        a: "Only in specific cases, such as some sales by non-EU sellers or low-value imports. Otherwise you declare the VAT yourself.",
      },
      {
        q: "Can we exclude Spain from Pan-European FBA?",
        a: "Amazon's programme rules change over time. Check the current options in Seller Central before activating, and tell us your choice so we plan registrations.",
      },
      {
        q: "Do we need a Spanish company to sell on Amazon.es?",
        a: "No. Foreign companies can sell on Amazon.es. The question is which Spanish registrations your model triggers.",
      },
    ],
    sources: [
      { label: "Council Directive 2006/112/EC on VAT (EUR-Lex)", url: SRC.vatDirective },
      { label: "Spanish VAT Act, Law 37/1992 (BOE, in Spanish)", url: SRC.liva },
      { label: "Royal Decree 1055/2022 on packaging (BOE, in Spanish)", url: SRC.rd1055 },
      { label: "Amazon Seller Central Europe", url: SRC.amazonEs },
    ],
    related: ["vat", "packaging", "gpsr"],
    esTools: ["evaluador-amazon-fba", "evaluador-obligaciones-ecommerce"],
    quote: { service: "marketplace", need: "amazon" },
    review: { ...pendingIntl("Confirm Pan-EU storage countries and Amazon-collected VAT cases."), updatedAt: "2026-12-08" },
  },
];
