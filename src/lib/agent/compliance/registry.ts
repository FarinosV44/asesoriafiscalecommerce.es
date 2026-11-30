/**
 * Las once herramientas MCP de cumplimiento (architecture.md 1.3). Todas de solo lectura y sin estado.
 *
 * - Las de comprobación (`check_*`, `assess_*`, `get_*`) ejecutan las mismas reglas que la web mediante
 *   `runEvaluation`, `evaluateFiscalRep`, `evaluateLabelling` y `buildCalendar`: sin criterio propio ni versiones nuevas.
 *   Su entrada sale de los `steps` de la herramienta web equivalente (`answersInputFor`), como en la interfaz.
 * - Las `request_*` solo devuelven un enlace prellenado (D-021). Ningún esquema acepta nombre, correo, teléfono,
 *   empresa ni texto libre: solo códigos de catálogo.
 *
 * Los nombres y esquemas son API pública: un cambio incompatible exige un nombre nuevo.
 */
import { z } from "zod";
import { channels, establishments, markets, serviceOptions, situations, volumes, type MarketCode } from "@/content/catalog";
import { needsForServices, servicesForNeeds, type NeedCode, type ServiceCode } from "@/content/intl/needs";
import { countryCodes, ui } from "@/content/intl/ui";
import { tools as webTools } from "@/content/tools";
import { eprFunnelCodes, type ChannelCode, type EprFunnel, type SituationCode, type VolumeCode } from "@/lib/prefill";
import { buildCalendar, toIcs, type CalendarInput } from "@/rules/calendar";
import { runEvaluation, type EvalKind } from "@/rules/dispatch";
import { expansionPlan, type Answers } from "@/rules/engine";
import { expansionTextEn } from "@/content/intl/tool-labels-en";
import { localiseDeadline, localiseLabellingRule, localiseOption, type Lang } from "@/rules/i18n";
import { answersFieldsFor, answersFromInput, answersInputFor, calendarInput, fiscalRepInput, labellingInput } from "@/rules/inputs";
import { evaluateFiscalRep, evaluateLabelling, type LabellingCategory, type Role } from "@/rules/quick-tools";
import { checkResult, fromEngine, fromQuick, offeringNotices, quoteLink, ruleRefs, type Prefill } from "./envelope";
import { intentFees, serviceFees, type FeeRow } from "./pricing";
import {
  calendarScope,
  expansionNotice,
  fiscalConditions,
  gpsrConditions,
  labellingMapNotice,
  linkDisclaimer,
  notOffered,
  personMustDo,
} from "./text";
import {
  complianceResultSchema,
  linkResultSchema,
  ToolInputError,
  type AgentFinding,
  type ComplianceResult,
  type ComplianceTool,
  type CheckToolName,
  type LinkResult,
  type Source,
  type ToolContext,
} from "./types";

/* ---------- entradas ---------- */

const langField = z.enum(["en", "es"]).default("en").describe("Language of the answer: en (default) or es. Input codes are the same in both.");

/** Descripciones de los campos compartidos. Los esquemas salen de `rules/inputs.ts`; aquí solo se documentan para el modelo. */
const fieldDocs: Record<string, string> = {
  establishment: "Where the selling company is established: ES Spain, EU another EU country, GB United Kingdom, NON_EU outside the EU, NONE no company yet.",
  markets: "Countries where the customers are. OTHER_EU is any other EU country; NON_EU is outside the EU.",
  stockMarkets: "Countries where you hold stock (own warehouse, logistics partner or Amazon FBA); [] if none. Required: it is never assumed to be Spain.",
  channels: "Sales channels used.",
  crossBorderB2C: "Yearly B2C distance sales from the company's own country to consumers in other EU countries: none, lt10k (under 10,000 EUR), gt10k (over 10,000 EUR) or unknown (default).",
  importsLowValue: "True if consignments of up to 150 EUR are imported from outside the EU to EU consumers (IOSS).",
  products: "Product types sold.",
  ownBrand: "True if the products are sold under the company's own brand.",
  manufacturerOutsideEU: "True if the manufacturer is established outside the EU.",
  amazonProgram: "Amazon logistics programme: local (one country), efn (European Fulfilment Network), paneu (Pan-European FBA) or multi (own stock in several countries). Default local.",
  year: "Calendar year of the deadlines. Defaults to the current year; only the previous, current and next year are accepted.",
  esVatNonResident: "True if a company not established in Spain holds a Spanish VAT number (forms 303 and 390).",
  oss: "True if distance sales to other EU countries are declared through the OSS (form 369).",
  ioss: "True if imports of up to 150 EUR are declared through the IOSS.",
  intraEu: "True if there are intra-EU supplies or acquisitions, including transfers of own stock (form 349).",
  intrastat: "True if the company must file Intrastat (statistical threshold exceeded).",
  establishmentFiscalRep: "Where the company is established: ES, EU (another EU country), AGREEMENT (non-EU country with a mutual-assistance agreement) or NON_EU.",
  targets: "Countries where the company needs a VAT number.",
  role: "Role of the company for the product: manufacturer, importer or distributor.",
  categories: "Labelling and CE-marking product categories.",
};

type Shape = Record<string, z.ZodType>;

/** Esquema estricto: los campos de `base` documentados, más los extra y `lang`. Rechaza cualquier campo desconocido. */
function inputOf(base: z.ZodObject, extra: Shape = {}, docs: Record<string, string> = {}): z.ZodObject {
  return z.strictObject({ ...documented(base, docs), ...extra, lang: langField });
}

/**
 * Campos de `base` con su descripción. `stockMarkets` se hace obligatorio: la web lo pregunta y, si faltase, valdría España
 * (el valor de `emptyAnswers`), con lo que a una empresa sin almacén en España le saldría el alta de IVA español.
 */
function documented(base: z.ZodObject, docs: Record<string, string> = {}): Shape {
  const shape: Shape = {};
  for (const [k, v] of Object.entries(base.shape as Shape)) {
    const field = k === "stockMarkets" && v instanceof z.ZodDefault ? (v.unwrap() as z.ZodType) : v;
    const doc = docs[k] ?? fieldDocs[k];
    shape[k] = doc ? field.describe(doc) : field;
  }
  return shape;
}

/** Año natural en Madrid: el 31 de diciembre por la noche UTC ya es el año siguiente para quien consulta desde España. */
const madridYear = (d: Date): number => Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric" }).format(d));

const split = (args: Record<string, unknown>) => {
  const { lang, ...rest } = args;
  return { lang: lang as Lang, rest };
};

/* ---------- ayudas de ejecución ---------- */

/** Campos del enlace prellenado que la herramienta web equivalente sí pregunta (lo demás es valor por defecto, no respuesta). */
function prefillFrom(slug: string, a: Answers): Prefill {
  const asked = new Set<string>(answersFieldsFor(slug));
  return {
    ...(asked.has("markets") ? { markets: a.markets } : {}),
    ...(asked.has("establishment") ? { establishment: a.establishment } : {}),
    ...(asked.has("channels") && a.channels.length ? { channels: a.channels as ChannelCode[] } : {}),
  };
}

function evaluation(opts: { name: CheckToolName; slug: string; kind: EvalKind; lang: Lang; rest: Record<string, unknown>; ctx: ToolContext; funnel?: EprFunnel }): ComplianceResult {
  const a = answersFromInput(opts.rest as Partial<Answers>);
  const { findings, fallback } = fromEngine(runEvaluation(opts.kind, a), opts.lang, opts.ctx);
  return checkResult(opts.ctx, {
    tool: opts.name,
    slug: opts.slug,
    lang: opts.lang,
    fallback,
    rules: ruleRefs("engine"),
    findings,
    notices: offeringNotices(opts.lang, findings.map((f) => f.id)),
    answers: a,
    prefill: { ...prefillFrom(opts.slug, a), ...(opts.funnel ? { eprFunnel: opts.funnel } : {}) },
  });
}

const SUFFIX =
  " Rule-based guidance from general rules, not legal or tax advice. Accepts only country, channel and product codes; never send names, email addresses, phone numbers or free text. Read-only: requests and answers are not stored or logged by this application (the hosting provider may keep standard access logs); only in-memory per-IP usage counters are kept, for up to about 24 hours, to limit abuse. Nothing is sent. The result includes the rule version, official sources and a pre-filled quote link that a person can open (it submits nothing).";

type CheckDef = {
  name: CheckToolName;
  title: string;
  description: string;
  input: z.ZodObject;
  run: ComplianceTool["run"];
};

const check = (d: CheckDef): ComplianceTool => ({ ...d, description: d.description + SUFFIX, output: complianceResultSchema, kind: "check" });

/* ---------- herramientas de comprobación ---------- */

const eprFunnelFields: Shape = {
  materials: z.array(z.enum(eprFunnelCodes.materials)).max(eprFunnelCodes.materials.length).optional().describe("Packaging materials. Only used to pre-fill the quote form."),
  tonnes: z.enum(eprFunnelCodes.tonnes).optional().describe("Yearly packaging tonnes band. Only used to pre-fill the quote form."),
  flow: z.enum(eprFunnelCodes.flow).optional().describe("Household, commercial or both. Only used to pre-fill the quote form."),
  scheme: z.enum(eprFunnelCodes.scheme).optional().describe("Whether a collective scheme (SCRAP) is already in place. Only used to pre-fill the quote form."),
};

/** Categorías de etiquetado que se deducen de los tipos de producto cuando no se indican. Decisión de presentación pendiente del revisor técnico (architecture.md 1.3). */
const labellingFromProducts: Partial<Record<string, LabellingCategory>> = {
  electronics: "electric",
  batteries: "battery",
  textiles: "textile",
  toys: "toy",
  cosmetics: "cosmetic",
};

/** Área y servicio de los hallazgos de las herramientas rápidas, por id. */
function quickMeta(id: string): { area: AgentFinding["area"]; service?: string } {
  if (id.startsWith("frep-required") || id.startsWith("frep-agreement") || id.startsWith("frep-per-country")) return { area: "fiscal", service: "rep" };
  if (id === "frep-oss-ioss") return { area: "fiscal", service: "oss" };
  if (id.startsWith("frep-")) return { area: "fiscal" };
  if (id === "lab-gpsr") return { area: "producto", service: "gpsr" };
  return { area: "producto" };
}

const gpsrRegistry = check({
  name: "check_gpsr_requirements",
  title: "GPSR and product compliance check",
  description:
    "For sellers of consumer products in the EU. Says which General Product Safety Regulation (EU) 2023/988 duties apply (EU responsible person, listing information, manufacturer details, sector rules for electronics, toys, cosmetics and food) from the markets, product types and brand. Pass role (and optionally labellingCategories) to add the CE-marking and labelling rules for that role.",
  input: inputOf(
    answersInputFor("evaluador-gpsr"),
    {
      role: labellingInput.shape.role.optional().describe("Role for the product. If given, the CE-marking and labelling rules are added."),
      labellingCategories: labellingInput.shape.categories.optional().describe("Labelling categories. If omitted when role is given, they are inferred from products (radio, protective equipment and machinery are never inferred)."),
    },
  ),
  run(args, ctx) {
    const { lang, rest } = split(args);
    const { role, labellingCategories, ...answers } = rest as { role?: Role; labellingCategories?: LabellingCategory[] } & Record<string, unknown>;
    if (labellingCategories && !role) throw new ToolInputError([{ field: "role", message: "required when labellingCategories is given" }]);
    const a = answersFromInput(answers as Partial<Answers>);
    const engine = fromEngine(runEvaluation("gpsr", a), lang, ctx);
    let findings = engine.findings;
    let fallback = engine.fallback;
    const rules = ruleRefs("engine");
    const notices: string[] = [];
    let extra: ComplianceResult["extra"];
    const extraSources: Source[] = [];
    if (role) {
      const inferred = !labellingCategories;
      const cats = labellingCategories ?? Array.from(new Set(a.products.map((p) => labellingFromProducts[p]).filter((c): c is LabellingCategory => Boolean(c))));
      const lab = evaluateLabelling(role, cats.length ? cats : ["other"]);
      const quick = fromQuick(lab.findings, lang, ctx, quickMeta);
      findings = [...findings, ...quick.findings];
      fallback ||= quick.fallback;
      rules.push(...ruleRefs("quick"));
      if (inferred) notices.push(labellingMapNotice[lang]);
      const localised = lab.rules.map((r) => localiseLabellingRule(r, lang));
      fallback ||= localised.some((r) => r.fallback);
      extra = { labelling: localised.map((r) => ({ id: r.id, title: r.title, ce: r.ce, text: r.text, source: r.source })) };
      extraSources.push(...lab.rules.map((r) => r.source));
    }
    notices.push(...offeringNotices(lang, [...findings.map((f) => f.id), ...(extra?.labelling?.map((r) => r.id) ?? [])]));
    return checkResult(ctx, {
      tool: "check_gpsr_requirements",
      slug: "evaluador-gpsr",
      lang,
      fallback,
      rules,
      findings,
      extra,
      notices,
      extraSources,
      answers: a,
      prefill: prefillFrom("evaluador-gpsr", a),
    });
  },
});

const fiscalRepRegistry = check({
  name: "check_fiscal_representation",
  title: "Spanish fiscal representation check",
  description:
    "Says whether a company needs a fiscal representative for VAT in Spain or other countries, from where it is established (ES, another EU country, non-EU with a mutual-assistance agreement, other non-EU) and the countries where it needs a VAT number. Covers the interaction with OSS and IOSS intermediaries in outline.",
  input: inputOf(fiscalRepInput, {}, { establishment: fieldDocs.establishmentFiscalRep }),
  run(args, ctx) {
    const { lang, rest } = split(args);
    const input = rest as { establishment: "ES" | "EU" | "AGREEMENT" | "NON_EU"; targets: string[] };
    const { findings, fallback } = fromQuick(evaluateFiscalRep(input), lang, ctx, quickMeta);
    return checkResult(ctx, {
      tool: "check_fiscal_representation",
      slug: "evaluador-representante-fiscal",
      lang,
      fallback,
      rules: ruleRefs("quick"),
      findings,
      prefill: { markets: input.targets as MarketCode[], establishment: input.establishment === "AGREEMENT" ? "NON_EU" : input.establishment },
    });
  },
});

export const checkTools: ComplianceTool[] = [
  check({
    name: "check_epr_obligations",
    title: "EPR obligations check",
    description:
      "For e-commerce sellers placing products on the Spanish or other EU markets. Lists the extended producer responsibility (EPR) registrations likely to apply (packaging, electrical equipment, batteries, textiles, the EU Packaging Regulation authorised representative) from the establishment, markets and product types.",
    input: inputOf(answersInputFor("evaluador-epr-envases")),
    run(args, ctx) {
      const { lang, rest } = split(args);
      return evaluation({ name: "check_epr_obligations", slug: "evaluador-epr-envases", kind: "epr", lang, rest, ctx });
    },
  }),
  gpsrRegistry,
  check({
    name: "check_spanish_vat_registration",
    title: "Spanish VAT registration check",
    description:
      "For e-commerce sellers, usually established outside Spain, selling to customers in Spain. Says whether a Spanish VAT number, OSS/IOSS or a fiscal representative is likely needed, from where the company is established, where it sells and stores stock, its sales channels and its EU distance sales.",
    input: inputOf(answersInputFor("evaluador-fiscalidad-internacional")),
    run(args, ctx) {
      const { lang, rest } = split(args);
      return evaluation({ name: "check_spanish_vat_registration", slug: "evaluador-fiscalidad-internacional", kind: "es-vat", lang, rest, ctx });
    },
  }),
  fiscalRepRegistry,
  check({
    name: "check_packaging_registration",
    title: "Packaging registration check",
    description:
      "Says which packaging EPR registrations are likely needed in each market (Spain, Germany LUCID, France, Italy, Netherlands and others) and whether the EU Packaging Regulation requires an authorised representative. Materials, tonnes, flow and scheme are optional and only pre-fill the quote form; they do not change the result.",
    input: inputOf(answersInputFor("evaluador-epr-envases"), eprFunnelFields),
    run(args, ctx) {
      const { lang, rest } = split(args);
      const { materials, tonnes, flow, scheme, ...answers } = rest as EprFunnel & Record<string, unknown>;
      const funnel: EprFunnel = { ...(materials ? { materials } : {}), ...(tonnes ? { tonnes } : {}), ...(flow ? { flow } : {}), ...(scheme ? { scheme } : {}) };
      return evaluation({ name: "check_packaging_registration", slug: "evaluador-epr-envases", kind: "packaging", lang, rest: answers, ctx, funnel });
    },
  }),
  check({
    name: "check_amazon_fba_compliance",
    title: "Amazon FBA Spain compliance check",
    description:
      "For Amazon sellers using FBA. Lists the VAT, OSS, EPR and product-safety duties that follow from the logistics programme (single country, EFN, Pan-European FBA, multi-country), the markets and the product types. Stock is assumed to be in Spain for the single-country and EFN programmes, and in Amazon's Pan-European storage countries (DE, FR, IT, ES, PL) for Pan-European FBA; it is not an input.",
    input: inputOf(answersInputFor("evaluador-amazon-fba")),
    run(args, ctx) {
      const { lang, rest } = split(args);
      return evaluation({ name: "check_amazon_fba_compliance", slug: "evaluador-amazon-fba", kind: "amazon", lang, rest, ctx });
    },
  }),
  check({
    name: "check_oss_ioss_eligibility",
    title: "OSS and IOSS eligibility check",
    description:
      "Says whether the 10,000 EUR EU distance-sales threshold is likely exceeded, whether the One-Stop Shop (OSS) applies, which sales it does not cover and whether the Import One-Stop Shop (IOSS) is relevant for low-value imports. Does not offer to act as an IOSS intermediary.",
    input: inputOf(answersInputFor("evaluador-oss-ioss")),
    run(args, ctx) {
      const { lang, rest } = split(args);
      return evaluation({ name: "check_oss_ioss_eligibility", slug: "evaluador-oss-ioss", kind: "oss", lang, rest, ctx });
    },
  }),
  check({
    name: "assess_european_market_entry",
    title: "European market entry assessment",
    description:
      "Full map of obligations for a seller entering or expanding in EU markets: VAT and OSS, EPR, product safety and consumer law, plus a per-country plan of set-up steps and recurring filings (no amounts; fees are quoted on request). The broadest tool: use the specific checks when the question is narrow.",
    input: inputOf(answersInputFor("evaluador-obligaciones-ecommerce")),
    run(args, ctx) {
      const { lang, rest } = split(args);
      const result = evaluation({ name: "assess_european_market_entry", slug: "evaluador-obligaciones-ecommerce", kind: "integral", lang, rest, ctx });
      const a = answersFromInput(rest as Partial<Answers>);
      let fallback = result.langFallback;
      const tr = (s: string) => {
        if (lang === "es") return s;
        const t = expansionTextEn[s];
        if (!t) fallback = true;
        return t ?? s;
      };
      const marketName = (code: string, es: string) => {
        const n = localiseOption("markets", code, lang, es);
        if (lang !== "es" && n === es) fallback = true;
        return n;
      };
      const plan = expansionPlan(a);
      const rows = plan.rows.map((r) => ({
        market: r.market,
        name: marketName(r.market, r.name),
        setup: r.setup.map(tr),
        recurring: r.recurring.map((x) => ({ label: tr(x.label), perYear: x.perYear })),
      }));
      return { ...result, langFallback: fallback, extra: { expansion: rows, ossApplies: plan.oss }, notices: [...(result.notices ?? []), expansionNotice[lang]] };
    },
  }),
  check({
    name: "get_compliance_calendar",
    title: "Compliance calendar",
    description:
      "Deadlines of the international e-commerce obligations in a calendar year: OSS and IOSS returns, intra-EU form 349, Intrastat and, for non-established companies with a Spanish VAT number, forms 303 and 390. Dates follow the Spanish Tax Agency calendar: a deadline on a non-working day moves to the next business day, except the OSS/IOSS return (modelo 369), which is due that day even if non-working. Set format to ics to also get an iCalendar file.",
    input: inputOf(
      calendarInput.omit({ year: true }),
      { year: calendarInput.shape.year.optional().describe(fieldDocs.year), format: z.enum(["json", "ics"]).default("json").describe("json (default) or ics to also include an iCalendar file") },
    ),
    run(args, ctx) {
      const { lang, rest } = split(args);
      const { year: asked, format, ...flags } = rest as { year?: number; format: "json" | "ics" } & CalendarInput;
      const current = madridYear(ctx.now);
      const year = asked ?? current;
      if (year < current - 1 || year > current + 1) throw new ToolInputError([{ field: "year", message: `must be between ${current - 1} and ${current + 1}` }]);
      const localised = buildCalendar(year, flags).map((d) => localiseDeadline(d, lang));
      const deadlines = localised.map(({ fallback: _f, ...d }) => d);
      const services: ServiceCode[] = [...(flags.oss || flags.ioss ? (["oss"] as const) : []), ...(flags.esVatNonResident ? (["vat"] as const) : [])];
      const notices = [calendarScope[lang]];
      if (!deadlines.length) notices.push(lang === "es" ? "No hay plazos con las obligaciones indicadas: marca al menos una (esVatNonResident, oss, ioss, intraEu o intrastat)." : "No deadlines for the obligations given: set at least one of esVatNonResident, oss, ioss, intraEu or intrastat.");
      return checkResult(ctx, {
        tool: "get_compliance_calendar",
        slug: "calendario-fiscal-ecommerce",
        lang,
        fallback: localised.some((d) => d.fallback),
        rules: ruleRefs("calendar"),
        findings: [],
        extra: { deadlines, ...(format === "ics" ? { ics: toIcs(localised.map(({ fallback: _f, ...d }) => d), ctx.now.toISOString(), lang) } : {}) },
        notices,
        services,
      });
    },
  }),
];

/* ---------- herramientas de enlace ---------- */

const linkFrom = (ctx: ToolContext, tool: LinkResult["tool"], lang: Lang, parts: Omit<LinkResult, "tool" | "lang" | "submitted" | "method" | "personMustDo" | "disclaimer">): LinkResult => ({
  tool,
  lang,
  submitted: false,
  method: "prefilled_form",
  personMustDo: personMustDo[lang],
  disclaimer: linkDisclaimer[lang],
  ...parts,
});

const regimes = ["packaging_epr", "fiscal", "gpsr", "weee", "batteries"] as const;
const regimeNeed: Record<"packaging_epr" | "fiscal" | "gpsr", Exclude<NeedCode, "unsure" | "lawyer" | "amazon" | "vat" | "packaging">> = { packaging_epr: "epr-rep", fiscal: "fiscal-rep", gpsr: "gpsr" };

const regimeService = { packaging_epr: "epr", fiscal: "rep", gpsr: "gpsr" } as const;

const channelCodes = channels.map((c) => c.code) as [ChannelCode, ...ChannelCode[]];
const channelsField = z.array(z.enum(channelCodes)).max(channels.length).optional().describe("Sales channels used. Only used to pre-fill the quote form.");
const countryField = z.enum(countryCodes).optional().describe("Country where the company is established. Only used for the English form.");

const requestRepresentative: ComplianceTool = {
  name: "request_authorised_representative",
  title: "Request an authorised representative (link only)",
  description:
    "Prepares a pre-filled request for authorised representation in Spain: packaging EPR (packaging_epr), fiscal representation for VAT (fiscal) or the EU responsible person for product safety (gpsr). Does NOT submit anything: it returns a link that a person must open, review, complete with their own contact details and send. weee and batteries are not offered today and return available=false with the general quote link. Never send names, email addresses, phone numbers or free text." +
    " General information, not legal or tax advice. Read-only: requests are not stored or logged by this application (the hosting provider may keep standard access logs); only in-memory per-IP usage counters are kept, for up to about 24 hours, to limit abuse. Indicative published fees are returned for information.",
  input: z.strictObject({
    regime: z.enum(regimes).describe("packaging_epr, fiscal, gpsr, weee or batteries (the last two are not offered today)"),
    country: countryField,
    channels: channelsField,
    ...eprFunnelFields,
    lang: langField,
  }),
  output: linkResultSchema,
  kind: "link",
  run(args, ctx) {
    const { lang, rest } = split(args);
    const { regime, country, channels: chans, materials, tonnes, flow, scheme } = rest as { regime: (typeof regimes)[number]; country?: (typeof countryCodes)[number]; channels?: ChannelCode[] } & EprFunnel;
    const tool = "request_authorised_representative";
    if (regime === "weee" || regime === "batteries") {
      const services: ServiceCode[] = ["other"];
      return linkFrom(ctx, tool, lang, {
        available: false,
        notice: notOffered[lang],
        url: quoteLink(ctx, tool, lang, services, { needs: ["unsure"], ...(country ? { country } : {}), ...(chans ? { channels: chans } : {}) }),
        indicativeFees: [],
      });
    }
    const need = regimeNeed[regime];
    const funnel: EprFunnel = regime === "packaging_epr" ? { ...(materials ? { materials } : {}), ...(tonnes ? { tonnes } : {}), ...(flow ? { flow } : {}), ...(scheme ? { scheme } : {}) } : {};
    const acceptance = ui[lang].acceptanceNote;
    const conditions = regime === "gpsr" ? gpsrConditions[lang] : regime === "fiscal" ? `${acceptance} ${fiscalConditions[lang]}` : acceptance;
    return linkFrom(ctx, tool, lang, {
      available: true,
      conditions,
      url: quoteLink(ctx, tool, lang, servicesForNeeds([need]), { needs: [need], ...(country ? { country } : {}), ...(chans ? { channels: chans } : {}), ...(Object.keys(funnel).length ? { eprFunnel: funnel } : {}) }),
      indicativeFees: intentFees(lang, need, ctx).map((r) => ({ ...r, service: regimeService[regime] })),
    });
  },
};

const serviceCodes = serviceOptions.map((s) => s.code) as [ServiceCode, ...ServiceCode[]];
/** Diagnóstico adjunto: una variante por herramienta web con preguntas, cada una con exactamente sus campos (los mismos que su herramienta MCP). */
const diagnosisVariants = webTools
  .filter((t) => t.steps.length > 0)
  .map((t) => z.strictObject({ tool: z.literal(t.slug), answers: z.strictObject(documented(answersInputFor(t.slug))) })) as unknown as [z.ZodObject, ...z.ZodObject[]];

const requestQuote: ComplianceTool = {
  name: "request_compliance_quote",
  title: "Request a compliance quote (link only)",
  description:
    "Prepares a pre-filled quote request for one to six services (VAT, OSS/IOSS, EPR and packaging, GPSR, representation, legal, marketplace issues and others). Does NOT submit anything: it returns a link to the quote form that a person must open, review, complete with their own contact details and send. Optionally attaches the answers of a previous check (diagnosis); the form recalculates the findings itself and never accepts findings from the link. Never send names, email addresses, phone numbers or free text." +
    " General information, not legal or tax advice. Read-only: requests are not stored or logged by this application (the hosting provider may keep standard access logs); only in-memory per-IP usage counters are kept, for up to about 24 hours, to limit abuse. Indicative published fees are returned for information.",
  input: z.strictObject({
    services: z.array(z.enum(serviceCodes)).min(1).max(6).describe("Services needed. vat VAT registration and returns; oss OSS/IOSS; tax e-commerce tax advice; epr EPR and packaging; gpsr product safety; rep representation; legal e-commerce law; marketplace suspensions and claims; diagnostic full diagnosis; refund foreign VAT refund; other unsure."),
    markets: z.array(z.enum(markets.map((m) => m.code) as [string, ...string[]])).max(markets.length).optional().describe("Countries where the customers are."),
    establishment: z.enum(establishments.map((e) => e.code) as [string, ...string[]]).optional().describe(fieldDocs.establishment),
    channels: channelsField,
    volume: z.enum(volumes.map((v) => v.code) as [string, ...string[]]).optional().describe("Yearly sales outside the company's own country band."),
    situation: z.enum(situations.map((s) => s.code) as [string, ...string[]]).optional().describe("Where the company is: starting, expanding, regularize, incident or unknown."),
    country: countryField,
    diagnosis: z
      .discriminatedUnion("tool", diagnosisVariants)
      .optional()
      .describe("Answers of a previous check to attach. Only carried in Spanish (lang es) links."),
    lang: langField,
  }),
  output: linkResultSchema,
  kind: "link",
  run(args, ctx) {
    const { lang, rest } = split(args);
    const { services, markets: mk, establishment, channels: chans, volume, situation, country, diagnosis } = rest as {
      services: ServiceCode[];
      markets?: Prefill["markets"];
      establishment?: Prefill["establishment"];
      channels?: ChannelCode[];
      volume?: VolumeCode;
      situation?: SituationCode;
      country?: (typeof countryCodes)[number];
      diagnosis?: { tool: string; answers: Partial<Answers> };
    };
    const tool = "request_compliance_quote";
    let attached: { tool: string; answers: Answers } | undefined;
    // Las respuestas ya llegan validadas por la variante de su herramienta; las que no lleva toman el valor de la web.
    if (diagnosis) attached = { tool: diagnosis.tool, answers: answersFromInput(diagnosis.answers) };
    const rows: FeeRow[] = [];
    for (const s of services) for (const r of serviceFees(lang, s, ctx)) if (!rows.some((x) => x.label === r.label)) rows.push(r);
    const needs = needsForServices(services, { establishment });
    return linkFrom(ctx, tool, lang, {
      available: true,
      ...(attached && lang === "en" ? { notice: "The diagnosis is only carried in Spanish links (lang es); the English form does not take it." } : {}),
      url: quoteLink(ctx, tool, lang, services, {
        ...(mk?.length ? { markets: mk } : {}),
        ...(establishment ? { establishment } : {}),
        ...(chans?.length ? { channels: chans } : {}),
        ...(volume ? { volume } : {}),
        ...(situation ? { situation } : {}),
        ...(country ? { country } : {}),
        ...(lang === "en" ? { needs: needs.length ? needs : ["unsure"] } : {}),
        ...(attached ? { diagnosis: attached } : {}),
      }),
      indicativeFees: rows,
    });
  },
};

export const linkTools: ComplianceTool[] = [requestRepresentative, requestQuote];

/** Orden de publicación: comprobaciones y después enlaces. */
export const complianceTools: ComplianceTool[] = [...checkTools, ...linkTools];
export const complianceTool = (name: string): ComplianceTool | undefined => complianceTools.find((t) => t.name === name);

