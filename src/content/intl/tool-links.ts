/**
 * Enlaces de las herramientas inglesas a las páginas inglesas de servicio y al formulario `#quote` (U2).
 * Puro y ligero (se importa desde componentes de cliente): no usa src/lib/prefill.ts, que arrastra las reglas y Zod.
 * Una prueba comprueba que las rutas coinciden con `QUOTE_PATH_EN` de prefill.ts y que las páginas existen.
 */
import type { NeedCode } from "./needs";

export type IntentNeed = Exclude<NeedCode, "unsure">;

/** Página inglesa con formulario de cada necesidad (misma tabla que `QUOTE_PATH_EN` de src/lib/prefill.ts). */
export const intentPathEn: Record<IntentNeed, string> = {
  "epr-rep": "/en/epr-authorised-representative-spain/",
  packaging: "/en/packaging-registration-spain/",
  vat: "/en/vat-registration-spain/",
  "fiscal-rep": "/en/fiscal-representative-spain/",
  gpsr: "/en/gpsr-compliance-spain/",
  lawyer: "/en/ecommerce-lawyer-spain/",
  amazon: "/en/selling-on-amazon-spain/",
};

/** Servicio del catálogo de reglas a necesidad del formulario inglés. `tax` (asesoría fiscal nacional) no tiene página inglesa. */
const serviceNeed: Record<string, IntentNeed | undefined> = { epr: "packaging", vat: "vat", oss: "vat", rep: "fiscal-rep", gpsr: "gpsr", legal: "lawyer" };

/** Excepciones por id de hallazgo. */
const idNeed: Record<string, IntentNeed> = { "ppwr-ar": "epr-rep", paneu: "amazon", "paneu-storage": "amazon", efn: "amazon" };

/** Enlaces españoles de los hallazgos rápidos (`QuickFinding.link`) a su necesidad. */
const linkNeed: Record<string, IntentNeed> = {
  "/servicios/representacion-fiscal/": "fiscal-rep",
  "/servicios/gpsr-seguridad-productos/": "gpsr",
};

export type LinkableFinding = { id: string; service?: string; link?: string };

/**
 * Hallazgos sobre otros países (IVA, aduanas o envases fuera de España, traslados de stock): las páginas inglesas de servicio son
 * de España, así que no se enlazan. `vat-ES` y `pack-es` sí son de España.
 */
// `vat-es-registration` (alta española del vendedor de fuera de la UE) sí es de España y conserva su enlace al representante fiscal.
const otherCountry = (id: string): boolean => /^vat-(?!(?:ES|es-registration)$)/.test(id) || /^pack-(?!es$)/.test(id) || id === "eori" || id === "stock-transfers";

/**
 * Contexto del resultado. `spain: false` = ningún destino ni stock en España: las páginas de servicio son de España, así que no se
 * enlaza ningún hallazgo (IVA genérico, OSS, representante fiscal...). Sin contexto (etiquetado, que no pregunta países) se enlaza.
 */
export type LinkContext = { spain?: boolean };

/** `frep-required-other` es, por construcción, el caso sin España entre los destinos. */
const neverSpain = new Set(["frep-required-other"]);

/** Necesidad (y por tanto página inglesa) a la que lleva un hallazgo, si tiene una. */
export function needOfFinding(f: LinkableFinding, ctx?: LinkContext): IntentNeed | undefined {
  if (ctx?.spain === false || neverSpain.has(f.id) || otherCountry(f.id)) return undefined;
  return idNeed[f.id] ?? (f.service ? serviceNeed[f.service] : undefined) ?? (f.link ? linkNeed[f.link] : undefined);
}

/** Página inglesa de un hallazgo (sin formulario) o `undefined`. */
export const findingPathEn = (f: LinkableFinding, ctx?: LinkContext): string | undefined => {
  const need = needOfFinding(f, ctx);
  return need ? intentPathEn[need] : undefined;
};

/** Necesidades de un conjunto de hallazgos, sin repeticiones y empezando por `main`. */
export function needsOfFindings(findings: readonly LinkableFinding[], main: IntentNeed, ctx?: LinkContext): IntentNeed[] {
  const set = new Set<IntentNeed>([main]);
  for (const f of findings) {
    const n = needOfFinding(f, ctx);
    if (n) set.add(n);
  }
  return [...set];
}

/** Enlace al formulario inglés de la necesidad principal, con todas las necesidades del resultado en `need`. */
export function quoteHrefEn(needs: readonly IntentNeed[]): string {
  const [first] = needs;
  return `${intentPathEn[first]}?need=${needs.join(",")}#quote`;
}
