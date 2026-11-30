import type { serviceOptions } from "@/content/catalog";
import { needCodes } from "./codes";

export type NeedCode = (typeof needCodes)[number];
export type ServiceCode = (typeof serviceOptions)[number]["code"];

/** Necesidad del formulario internacional → servicios del catálogo común (para que el equipo filtre igual). Era `needToService` de intl-quote.tsx. */
export const needToService: Record<NeedCode, ServiceCode[]> = {
  "epr-rep": ["epr", "rep"],
  packaging: ["epr"],
  vat: ["vat"],
  "fiscal-rep": ["rep"],
  gpsr: ["gpsr"],
  lawyer: ["legal"],
  amazon: ["marketplace"],
  unsure: ["other"],
};

/** Inverso completo: servicio del catálogo → todas las necesidades que lo incluyen, en el orden de `needCodes`. No sirve para elegir página: usa `needsForServices`. */
export const serviceToNeeds: Partial<Record<ServiceCode, NeedCode[]>> = (() => {
  const out: Partial<Record<ServiceCode, NeedCode[]>> = {};
  for (const need of needCodes) for (const s of needToService[need]) (out[s] ??= []).push(need);
  return out;
})();

export const isNeedCode = (v: string): v is NeedCode => (needCodes as readonly string[]).includes(v);

/** Servicios de un conjunto de necesidades, sin repeticiones. Ignora códigos desconocidos. */
export function servicesForNeeds(needs: readonly string[]): ServiceCode[] {
  return Array.from(new Set(needs.flatMap((n) => (isNeedCode(n) ? needToService[n] : []))));
}

/**
 * Necesidad principal de cada servicio: la más específica, es decir, la que cubre menos servicios (a igualdad, la primera de `needCodes`).
 * `rep` va a `fiscal-rep` y `epr` a `packaging`, no a `epr-rep`, que abarca dos servicios.
 */
const primaryNeed = (service: string): NeedCode | undefined =>
  needCodes
    .filter((n) => (needToService[n] as string[]).includes(service))
    .sort((a, b) => needToService[a].length - needToService[b].length)[0];

/**
 * Necesidades que corresponden a unos servicios: una por servicio, en el orden en que llegan los servicios, sin repeticiones.
 * Ignora los servicios sin necesidad equivalente (oss, tax, diagnostic, refund). La representación de EPR (`epr-rep`) no se deduce
 * de un servicio solo; sí del par `epr` + `rep` pedido a la vez (el representante de EPR), salvo que la empresa esté establecida en
 * España (`establishment` = ES), donde son dos trámites distintos (registro de envases y representación fiscal).
 */
export function needsForServices(services: readonly string[], opts: { establishment?: string } = {}): NeedCode[] {
  const out: NeedCode[] = [];
  for (const s of services) {
    const n = primaryNeed(s);
    if (n && !out.includes(n)) out.push(n);
  }
  if (opts.establishment !== "ES" && services.includes("epr") && services.includes("rep")) {
    const at = Math.min(...(["packaging", "fiscal-rep"] as NeedCode[]).map((n) => out.indexOf(n)).filter((i) => i >= 0));
    const rest = out.filter((n) => n !== "packaging" && n !== "fiscal-rep");
    rest.splice(Math.min(at, rest.length), 0, "epr-rep");
    return rest;
  }
  return out;
}
