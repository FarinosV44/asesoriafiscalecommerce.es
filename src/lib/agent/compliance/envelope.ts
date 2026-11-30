/**
 * Sobre común de las respuestas de cumplimiento: versión de reglas, resumen, fuentes, herramienta gratuita, siguiente
 * paso (enlace prellenado, nunca envío) y aviso de no asesoramiento. Sin estado de revisión (D-005).
 */
import { serviceOptions } from "@/content/catalog";
import { intlByKey, intlPath } from "@/content/intl";
import { toolEnForEsSlug, toolEnPath } from "@/content/intl/tools-en";
import type { IntentKey } from "@/content/intl/types";
import { getTool } from "@/content/tools";
import { buildQuoteUrl, type QuotePrefill } from "@/lib/prefill";
import { needsForServices, type ServiceCode } from "@/content/intl/needs";
import { CALENDAR_VERSION } from "@/rules/calendar";
import { RULES_VERSION, type Answers, type Finding } from "@/rules/engine";
import { disclaimer, getCatalog, localiseFinding, localiseQuick, type Lang } from "@/rules/i18n";
import { QUICK_RULES_VERSION, type QuickFinding } from "@/rules/quick-tools";
import { nextStepNote, notOfferedNotice } from "./text";
import type { AgentFinding, CheckToolName, ComplianceResult, Source, ToolContext } from "./types";

export type RulesetId = "engine" | "quick" | "calendar";
const versions: Record<RulesetId, string> = { engine: RULES_VERSION, quick: QUICK_RULES_VERSION, calendar: CALENDAR_VERSION };
export const ruleRefs = (...ids: RulesetId[]) => ids.map((id) => ({ id, version: versions[id] }));

const serviceCodes = new Set<string>(serviceOptions.map((s) => s.code));

/* ---------- enlaces a páginas del sitio ---------- */

/** Excepciones por id: la página inglesa que mejor responde al hallazgo (architecture.md 1.4). */
const intentById: Record<string, IntentKey> = { "ppwr-ar": "epr-rep", "vat-ES": "vat", "rep-es": "fiscal-rep", "non-eu-seller": "fiscal-rep" };

/** Intención (página inglesa) de un servicio del catálogo: la necesidad principal de `needsForServices`, la misma que usa el prellenado. */
export const intentOfService = (service: string | undefined): IntentKey | undefined => {
  if (!service) return undefined;
  const need = needsForServices([service]).find((n) => n !== "unsure");
  return need as IntentKey | undefined;
};

/** URL absoluta de la página que explica un hallazgo, en el idioma pedido, solo si está publicada. */
export function findingUrl(lang: Lang, f: { id: string; service?: string; link?: string }, ctx: ToolContext): string | undefined {
  if (lang === "es") return f.link && ctx.isListed(f.link) ? `${ctx.origin}${f.link}` : undefined;
  const key = intentById[f.id] ?? intentOfService(f.service);
  const page = key ? intlByKey("en", key) : undefined;
  return page && ctx.isListed(intlPath(page)) ? `${ctx.origin}${intlPath(page)}` : undefined;
}

/* ---------- hallazgos ---------- */

/** Hallazgos de `engine.ts` a la forma pública, traducidos. `fallback` si alguno quedó en español. */
export function fromEngine(list: Finding[], lang: Lang, ctx: ToolContext): { findings: AgentFinding[]; fallback: boolean } {
  let fallback = false;
  const findings = list.map((f) => {
    const l = localiseFinding(f, lang);
    fallback ||= l.fallback;
    return {
      id: l.id,
      area: l.area,
      level: l.level,
      title: l.title,
      detail: l.detail,
      ...(l.service ? { service: l.service } : {}),
      ...optionalUrl(findingUrl(lang, l, ctx)),
    };
  });
  return { findings, fallback };
}

/** Hallazgos de `quick-tools.ts` (representante fiscal, etiquetado) a la forma pública. `meta` da área y servicio por id. */
export function fromQuick(
  list: QuickFinding[],
  lang: Lang,
  ctx: ToolContext,
  meta: (id: string) => { area: AgentFinding["area"]; service?: string },
): { findings: AgentFinding[]; fallback: boolean } {
  let fallback = false;
  const findings = list.map((f) => {
    const l = localiseQuick(f, lang);
    fallback ||= l.fallback;
    const m = meta(l.id);
    return {
      id: l.id,
      area: m.area,
      level: l.level,
      title: l.title,
      detail: l.text,
      ...(m.service ? { service: m.service } : {}),
      ...optionalUrl(findingUrl(lang, { id: l.id, service: m.service, link: l.link }, ctx)),
    };
  });
  return { findings, fallback };
}

const optionalUrl = (url: string | undefined) => (url ? { url } : {});

export function summarise(findings: AgentFinding[]): ComplianceResult["summary"] {
  const s = { identified: 0, possible: 0, review: 0, not_applicable: 0 };
  for (const f of findings) s[f.level]++;
  return s;
}

/** Servicios del catálogo de los hallazgos que sí aplican (para precargar el presupuesto), sin repetir y como máximo seis. */
export function servicesOf(findings: AgentFinding[]): ServiceCode[] {
  const out: ServiceCode[] = [];
  for (const f of findings) if (f.level !== "not_applicable" && f.service && serviceCodes.has(f.service) && !out.includes(f.service as ServiceCode)) out.push(f.service as ServiceCode);
  return out.slice(0, 6);
}

/** RAEE y pilas: la representación autorizada no se ofrece hoy; se dice en la respuesta. */
export function offeringNotices(lang: Lang, ids: string[]): string[] {
  return ids.some((id) => id === "weee" || id === "batt" || id === "rule-weee" || id === "rule-battery") ? [notOfferedNotice[lang]] : [];
}

/* ---------- fuentes, herramienta, aviso ---------- */

export function sourcesFor(slug: string, lang: Lang, extra: Source[] = []): Source[] {
  const catalog = getCatalog(lang);
  const seen = new Set<string>();
  const out: Source[] = [];
  for (const s of [...(getTool(slug)?.sources ?? []), ...extra]) {
    const t = lang === "es" ? undefined : catalog?.source(s.url);
    const item = t ?? { label: s.label, url: s.url };
    if (!seen.has(item.url)) (seen.add(item.url), out.push(item));
  }
  return out;
}

/** Herramienta gratuita equivalente: en inglés, la página /en/tools/ si existe y está publicada; si no, la española. */
export function toolPageFor(ctx: ToolContext, slug: string, lang: Lang): string {
  const en = lang === "en" ? toolEnForEsSlug(slug) : undefined;
  return en && ctx.isListed(toolEnPath(en)) ? `${ctx.origin}${toolEnPath(en)}` : `${ctx.origin}/herramientas/${slug}/`;
}

export function disclaimerFor(lang: Lang, rules: { version: string }[]): { text: string; fallback: boolean } {
  return disclaimer(lang, rules.map((r) => r.version).join(" + "));
}

/* ---------- siguiente paso ---------- */

export type Prefill = Omit<QuotePrefill, "lang" | "services" | "campaign"> & { services?: ServiceCode[] };

/** Enlace prellenado al formulario. Solo códigos de catálogo; nunca contacto ni texto libre (privacidad por construcción en `prefill.ts`). */
export function quoteLink(ctx: ToolContext, tool: string, lang: Lang, services: ServiceCode[], more: Prefill = {}): string {
  const needs = lang === "en" && !services.length && !more.needs?.length ? ({ needs: ["unsure" as const] }) : {};
  return buildQuoteUrl(ctx.origin, { ...more, ...needs, lang, services, campaign: tool });
}

/* ---------- ensamblado ---------- */

export type CheckParts = {
  tool: CheckToolName;
  slug: string;
  lang: Lang;
  fallback: boolean;
  rules: ReturnType<typeof ruleRefs>;
  findings: AgentFinding[];
  extra?: ComplianceResult["extra"];
  notices?: string[];
  extraSources?: Source[];
  /** Respuestas para adjuntar el diagnóstico al enlace (solo en español). */
  answers?: Answers;
  prefill?: Prefill;
  services?: ServiceCode[];
};

export function checkResult(ctx: ToolContext, p: CheckParts): ComplianceResult {
  const services = p.services ?? servicesOf(p.findings);
  const diagnosis = p.answers && getTool(p.slug)?.steps.length ? { diagnosis: { tool: p.slug, answers: p.answers } } : {};
  const notice = disclaimerFor(p.lang, p.rules);
  const quoteUrl = quoteLink(ctx, p.tool, p.lang, services, { ...p.prefill, ...diagnosis });
  return {
    tool: p.tool,
    lang: p.lang,
    langFallback: p.fallback || notice.fallback,
    rules: p.rules,
    summary: summarise(p.findings),
    findings: p.findings,
    ...(p.extra ? { extra: p.extra } : {}),
    ...(p.notices?.length ? { notices: p.notices } : {}),
    sources: sourcesFor(p.slug, p.lang, p.extraSources),
    toolPage: toolPageFor(ctx, p.slug, p.lang),
    nextStep: { quoteUrl, submitted: false, note: nextStepNote[p.lang] },
    disclaimer: notice.text,
  };
}
