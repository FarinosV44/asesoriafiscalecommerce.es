/**
 * Contratos de salida de las herramientas MCP de cumplimiento (architecture.md 1.4). Los esquemas Zod son la única
 * fuente: de ellos salen los tipos y el `outputSchema` que se publica en `tools/list`.
 *
 * Sin estado de revisión jurídica (D-005): solo la versión de reglas. Sin `submitted: true` posible (D-021).
 */
import { z } from "zod";

export const complianceToolNames = [
  "check_epr_obligations",
  "check_gpsr_requirements",
  "check_spanish_vat_registration",
  "check_fiscal_representation",
  "check_packaging_registration",
  "check_amazon_fba_compliance",
  "check_oss_ioss_eligibility",
  "assess_european_market_entry",
  "get_compliance_calendar",
  "request_authorised_representative",
  "request_compliance_quote",
] as const;
export type ComplianceToolName = (typeof complianceToolNames)[number];

export const linkToolNames = ["request_authorised_representative", "request_compliance_quote"] as const;
export type LinkToolName = (typeof linkToolNames)[number];
export type CheckToolName = Exclude<ComplianceToolName, LinkToolName>;

export const levels = ["identified", "possible", "review", "not_applicable"] as const;

const ruleRef = z.object({ id: z.enum(["engine", "quick", "calendar"]), version: z.string() });

const finding = z.object({
  id: z.string(),
  area: z.enum(["fiscal", "epr", "producto", "juridico"]),
  level: z.enum(levels),
  title: z.string(),
  detail: z.string(),
  service: z.string().optional().describe("Service code of the matching service offered by the firm (for the quote link)"),
  url: z.string().optional().describe("Absolute URL of the page of this site that explains the finding, in the requested language"),
});

const source = z.object({ label: z.string(), url: z.string() });

export const complianceResultSchema = z.object({
  tool: z.enum(complianceToolNames),
  lang: z.enum(["es", "en"]),
  langFallback: z.boolean().describe("True if some text could not be translated and is in Spanish"),
  rules: z.array(ruleRef).describe("Versions of the rule sets used. Results are reproducible for the same input and versions."),
  summary: z.object({ identified: z.number(), possible: z.number(), review: z.number(), not_applicable: z.number() }),
  findings: z.array(finding),
  extra: z
    .object({
      expansion: z
        .array(
          z.object({
            market: z.string(),
            name: z.string(),
            setup: z.array(z.string()),
            recurring: z.array(z.object({ label: z.string(), perYear: z.array(z.number()).length(2).describe("[min, max] filings per year") })),
          }),
        )
        .optional()
        .describe("Set-up steps and recurring filings per country. No amounts: fees are quoted on request."),
      ossApplies: z.boolean().optional().describe("True if the answers point to OSS registration (EU distance sales above the 10,000 EUR threshold)"),
      deadlines: z.array(z.object({ key: z.string(), date: z.string(), model: z.string(), title: z.string(), period: z.string() })).optional(),
      ics: z.string().optional().describe("iCalendar text, only when format is ics"),
      labelling: z.array(z.object({ id: z.string(), title: z.string(), ce: z.boolean(), text: z.string(), source: source })).optional(),
    })
    .optional(),
  notices: z.array(z.string()).optional().describe("Caveats the reader should not miss, such as services that are not offered"),
  sources: z.array(source).describe("Official sources behind the rules"),
  toolPage: z.string().describe("Free equivalent tool on this site, for a person to use"),
  nextStep: z.object({
    quoteUrl: z.string().describe("Pre-filled link to the quote form. Opening it sends nothing."),
    submitted: z.literal(false),
    note: z.string(),
  }),
  disclaimer: z.string(),
});
export type ComplianceResult = z.infer<typeof complianceResultSchema>;
export type AgentFinding = z.infer<typeof finding>;
export type Source = z.infer<typeof source>;

export const linkResultSchema = z.object({
  tool: z.enum(linkToolNames),
  lang: z.enum(["es", "en"]),
  submitted: z.literal(false),
  method: z.literal("prefilled_form"),
  url: z.string().describe("Pre-filled form. A person must open it, review it, accept the privacy notice and send it."),
  personMustDo: z.array(z.string()),
  conditions: z.string().optional().describe("Conditions under which the firm takes on the role"),
  available: z.boolean().describe("False for regimes that are not offered today; the link then leads to the general quote form"),
  notice: z.string().optional(),
  indicativeFees: z.array(z.object({ label: z.string(), fee: z.string(), service: z.string().optional().describe("Service code the fee belongs to") })).describe("Published indicative fees, before VAT and official fees"),
  disclaimer: z.string(),
});
export type LinkResult = z.infer<typeof linkResultSchema>;

/** Contexto de una llamada. `isListed` dice si una ruta española es una página publicada (misma puerta que `get_page`). */
export type ToolContext = { now: Date; origin: string; isListed: (path: string) => boolean };

export type ComplianceTool = {
  name: ComplianceToolName;
  title: string;
  /** Inglés: lo leen modelos, no visitantes. */
  description: string;
  input: z.ZodObject;
  output: z.ZodObject;
  kind: "check" | "link";
  /** `args` ya validados por `input`. Puede lanzar `ToolInputError` para fallos que solo se ven al ejecutar. */
  run(args: Record<string, unknown>, ctx: ToolContext): ComplianceResult | LinkResult;
};

/** Error de entrada detectado al ejecutar (p. ej. año fuera de rango). Llega al agente con el campo concreto. */
export class ToolInputError extends Error {
  constructor(public issues: { field: string; message: string }[]) {
    super("invalid arguments");
  }
}
