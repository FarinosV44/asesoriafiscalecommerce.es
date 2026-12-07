import type { EnInput } from "../en-content";
import { S, src } from "./shared";

const p2b = src(S.p2b, "Regulation (EU) 2019/1150 (P2B) on online platforms (EUR-Lex)");
const dsa = src(S.dsa, "Regulation (EU) 2022/2065, Digital Services Act (EUR-Lex)");
const dac7 = src(S.dac7, "Directive (EU) 2021/514 (DAC7) (EUR-Lex)");
const lgt = src(S.lgt, "Spanish General Tax Act 58/2003 (BOE, in Spanish)");

/** Versión inglesa de las soluciones (solutions.ts y extra.ts), en el mismo orden que el registro español. */
export const solutionsInput: EnInput[] = [
  {
    es: "cuenta-amazon-suspendida",
    slug: "suspended-amazon-account",
    need: "amazon",
    jurisdiction: "EU",
    navLabel: "Amazon has suspended my account",
    metaTitle: "Amazon suspended my seller account: what to do now",
    metaDescription: "Lawyers to recover suspended or deactivated Amazon seller accounts: plan of action, appeal, rights under the P2B Regulation and claims.",
    eyebrow: "Issue · Amazon",
    h1: "Amazon has suspended my seller account: what to do now",
    intro:
      "A deactivated account is not always lost. What you write in the next few hours counts for a lot. Before you send another plan of action, let us see the notification.",
    highlights: [
      "Analysis of the notification and the real reason behind it",
      "Plan of action with root cause, corrective measures and prevention",
      "Internal complaint based on the P2B Regulation",
      "Court action if the platform does not answer",
    ],
    sections: [
      {
        h2: "First things first, in this order",
        body: ["Before you reply to Amazon:"],
        bullets: [
          "Save the full notification and those of the last few months",
          "Download your sales, payments and account health reports",
          "Do not open a second account: it usually makes things worse",
          "Do not send a generic plan of action copied from a forum",
        ],
      },
      {
        h2: "Your rights against the platform",
        body: [
          "Regulation (EU) 2019/1150 requires intermediation services to give written reasons for a suspension or termination, to give 30 days' notice before ending the relationship (with exceptions) and to run an internal complaint-handling system. The Digital Services Act also requires a statement of reasons for content restrictions.",
          "Those duties give you grounds to ask for specific explanations, for reinstatement or for the release of funds.",
        ],
      },
    ],
    faqs: [
      {
        q: "How long does it take to recover an account?",
        a: "It depends on the reason. Some are reinstated within days after a good plan of action; others need several rounds or a formal complaint. We cannot guarantee the outcome.",
      },
      {
        q: "What happens to the money that was pending?",
        a: "Amazon usually holds it during the suspension. If the account is closed for good, you can claim the balance that is not tied to refunds or debts.",
      },
    ],
    sources: [p2b, dsa],
  },
  {
    es: "fondos-retenidos-amazon",
    slug: "amazon-held-funds",
    need: "amazon",
    jurisdiction: "EU / Spain",
    navLabel: "Amazon has withheld my funds",
    metaTitle: "Amazon is holding my funds: how to claim your money",
    metaDescription: "What to do if Amazon withholds the payments of your seller account: usual reasons, internal complaint, formal demand letter and legal options.",
    eyebrow: "Issue · Amazon",
    h1: "Amazon is holding my funds: how to claim your money",
    intro:
      "Having your balance withheld is one of the measures that hurts a seller most. There are holds under reserve policies, for verification and on account closure. Each one is claimed in a different way.",
    highlights: [
      "Identifying the type of hold",
      "A documented internal complaint",
      "A formal demand letter from a lawyer",
      "Court action where appropriate",
    ],
    sections: [
      {
        h2: "Why Amazon withholds funds",
        body: [
          "The most frequent causes are identity or invoice verification, suspicion about account performance, customer claims and the permanent closure of the account. In that last case, the contract with Amazon provides that the balance is released after a period and once possible refunds are covered.",
        ],
      },
      {
        h2: "How we act",
        body: [
          "We review the state of the account and the communication you have received. If the internal complaint goes nowhere, we send a formal demand letter citing the contract and the P2B Regulation. If there is no reply, we assess the court route with you.",
        ],
      },
    ],
    faqs: [
      {
        q: "Can Amazon keep my money?",
        a: "It can withhold it to cover refunds, claims or debts under its terms. Outside those cases, the balance belongs to the seller.",
      },
      {
        q: "Where do I sue?",
        a: "It depends on the jurisdiction clause of the contract and on your status as a professional. We analyse it before recommending anything.",
      },
    ],
    sources: [p2b],
  },
  {
    es: "registro-lucid-alemania",
    slug: "lucid-registration-germany",
    need: "packaging",
    jurisdiction: "Germany",
    navLabel: "I need to register with LUCID",
    metaTitle: "LUCID registration in Germany: a guide for online sellers",
    metaDescription: "How to register in LUCID (Verpackungsregister), sign up with a dual system and report packaging to sell on Amazon.de or your own shop in Germany.",
    eyebrow: "Procedure · Germany",
    h1: "LUCID registration to sell in Germany",
    intro:
      "Amazon has asked you for your LUCID number, or you are about to start selling in Germany. Registration is free, but it has to be done right and combined with a dual system and periodic declarations.",
    highlights: [
      "LUCID registration with the correct details",
      "Signing up with a dual system",
      "Consistent quantity declarations",
      "Registration number for marketplaces",
    ],
    sections: [
      {
        h2: "Step by step",
        body: ["The usual process is:"],
        bullets: [
          "Register in LUCID with the company details and the brands",
          "Estimate the kilos per material of the packaging you will ship",
          "Contract with a dual system for household packaging",
          "Report the contract and the quantities in LUCID",
          "Periodic declarations of actual quantities",
        ],
      },
      {
        h2: "Frequent mistakes",
        body: [
          "Registering only the company and forgetting the brands, declaring different figures in LUCID and with the dual system, or leaving out filler material. The register catches these errors.",
        ],
      },
    ],
    faqs: [
      {
        q: "Can you do the registration for me?",
        a: "German law requires the producer to make the registration itself. We prepare everything and accompany you through the process, and we take care of the dual system and the declarations.",
      },
      {
        q: "What if I use boxes supplied by Amazon?",
        a: "If Amazon prepares and ships with its own packaging, responsibility for that packaging can differ. Your own product packaging remains yours.",
      },
    ],
    sources: [src(S.lucid, "Zentrale Stelle Verpackungsregister (LUCID)")],
  },
  {
    es: "inspeccion-fiscal-ecommerce",
    slug: "tax-inspection-online-shop",
    need: "lawyer",
    jurisdiction: "Spain",
    navLabel: "I have an inspection or an official notice",
    metaTitle: "Tax inspection or information request to an online shop",
    metaDescription: "Lawyers and advisers for tax authority requests, audits and inspections of online sellers: DAC7 data, Amazon, VAT and regularisations.",
    eyebrow: "Issue · Tax authority",
    h1: "I have received a tax authority request or inspection about my online shop",
    intro:
      "Since platforms began reporting their sellers' sales to the tax authority (DAC7), requests aimed at e-commerce have increased. What matters is to reply on time and with figures that add up.",
    highlights: [
      "Analysis of the request and its deadline",
      "Reconciling platform sales with what you declared",
      "A technical reply with supporting documents",
      "Appeals and claims",
    ],
    sections: [
      {
        h2: "DAC7 and why the tax authority has your data",
        body: [
          "Directive (EU) 2021/514 requires platforms to report sellers who exceed certain thresholds: income, number of transactions and bank accounts. The tax authority cross-checks that data with your returns.",
        ],
      },
      {
        h2: "How we help",
        body: [
          "We review exactly what the request asks for, rebuild your sales from each platform's reports and prepare the reply. If there are differences, we assess whether it is worth regularising and how to reduce surcharges and penalties.",
        ],
      },
    ],
    faqs: [
      {
        q: "What happens if I do not reply to the request?",
        a: "Failing to answer a request can be an infringement, and the administration can regularise your position with the information it has. Always reply on time or ask for an extension.",
      },
      {
        q: "Can I regularise before I am inspected?",
        a: "Yes. A voluntary regularisation before any request carries surcharges, but in most cases it avoids penalties.",
      },
    ],
    sources: [lgt, dac7],
  },
  {
    es: "adaptar-tienda-online-normativa",
    slug: "bring-online-shop-into-compliance",
    need: "lawyer",
    jurisdiction: "Spain / EU",
    navLabel: "I need to bring my online shop into line with the rules",
    metaTitle: "Bring your online shop into compliance: a legal checklist",
    metaDescription: "What an online shop in Spain needs to comply: legal notice, terms, withdrawal, guarantees, privacy, cookies, invoicing, packaging and GPSR.",
    eyebrow: "Getting up to date",
    h1: "Bringing your online shop into line with Spanish and European rules",
    intro:
      "An online shop has to comply with e-commerce, consumer, data protection, VAT, packaging and product-safety rules. We carry out a full review and hand you the texts and the task list.",
    highlights: [
      "Legal review of the website and the checkout",
      "Tailor-made legal texts",
      "Review of cookies and third-party apps",
      "A tax and regulatory compliance plan",
    ],
    sections: [
      {
        h2: "What we review",
        body: ["The review covers, at least:"],
        bullets: [
          "The information required by the Spanish e-commerce law (LSSI) and about the provider",
          "The purchase process, the payment button and pre-contractual information",
          "Withdrawal, guarantees and returns",
          "Privacy, cookies and forms",
          "Invoicing and VAT depending on where you sell",
          "Packaging, GPSR and product labelling",
        ],
      },
      {
        h2: "What you receive",
        body: [
          "A report on what is fine, what is missing and the priority of each point, plus legal texts ready to publish. If you wish, we support you with the technical implementation together with Praetoria Tecnológica.",
        ],
      },
    ],
    faqs: [
      {
        q: "How long does the review take?",
        a: "It depends on the size of the shop and on the markets. We give you a deadline and a fixed price in the quote.",
      },
      {
        q: "Is it useful if I only sell on marketplaces?",
        a: "Partly. The marketplace provides the sales texts, but VAT, packaging and product safety remain your responsibility.",
      },
    ],
    sources: [
      src(S.lssi, "Law 34/2002 on information society services (BOE, in Spanish)"),
      src(S.trlgdcu, "Royal Legislative Decree 1/2007, General Consumer Protection Law (BOE, in Spanish)"),
      src(S.rgpd, "Regulation (EU) 2016/679, GDPR (EUR-Lex)"),
      src(S.gpsr, "Regulation (EU) 2023/988 on general product safety (EUR-Lex)"),
    ],
  },
  {
    es: "regularizar-iva-ecommerce",
    slug: "regularise-back-vat",
    need: "vat",
    jurisdiction: "Spain / EU",
    notes: "Confirm the wording in force of article 27 of the General Tax Act (surcharges for late filing).",
    navLabel: "I need to regularise overdue VAT",
    metaTitle: "Regularising back VAT for your online shop or Amazon sales",
    metaDescription: "What to do if you did not declare the VAT on your online sales or Amazon stock in other countries: surcharges, supplementary returns and the order of steps.",
    eyebrow: "Solutions",
    h1: "I have undeclared VAT on my online sales: how to regularise it",
    intro:
      "It is common: Amazon's pan-European programme gets switched on, the EUR 10,000 threshold is passed without anyone noticing, or form 349 is forgotten. Regularising before a request arrives costs far less than waiting, because voluntary-filing surcharges are lower than penalties.",
    highlights: [
      "Rebuilding sales and transfers from Amazon's reports",
      "Supplementary returns in Spain",
      "Overdue registrations in other countries",
      "Surcharges lower than penalties",
    ],
    sections: [
      {
        h2: "Why it pays to act early",
        body: [
          "If you file late without a prior request, article 27 of the General Tax Act applies surcharges that start at 1 % plus 1 % for each full month of delay, and reach 15 % plus interest after twelve months, with no penalty. If the administration sends you a request first, penalties can be considerably higher.",
        ],
      },
      {
        h2: "How we do it",
        body: ["The order matters:"],
        bullets: [
          "Download Amazon's VAT transactions report and your shop's sales",
          "Rebuild what you sold, from where and to whom",
          "Calculate what is missing in Spain: forms 303 and 349, and the OSS",
          "Register and regularise in the countries where you held stock",
          "File everything in a coordinated way and consider offsets",
        ],
      },
      {
        h2: "In other countries",
        body: [
          "Each country has its own surcharges and procedures. Germany, France or Italy allow voluntary regularisation on different terms. We coordinate it with local professionals.",
        ],
      },
    ],
    faqs: [
      {
        q: "Can I regularise if I have already received a letter?",
        a: "It depends on the letter. If it is a request about that tax and period, it is no longer voluntary. If it is only informational, it may still be. Send us the date and the type of communication.",
      },
      {
        q: "How far back can I regularise?",
        a: "In Spain, in general, the periods that are not time-barred: four years. Other countries have different limits.",
      },
    ],
    sources: [lgt, src(S.liva, "Spanish VAT Act 37/1992 (BOE, in Spanish)"), { label: "Amazon Seller Central, VAT obligations in Europe", url: S.amazonVat.url }],
  },
];
