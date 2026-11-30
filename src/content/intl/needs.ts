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
 * de ningún servicio: quien la pide tiene que pasar `needs` explícitos.
 */
export function needsForServices(services: readonly string[]): NeedCode[] {
  const out: NeedCode[] = [];
  for (const s of services) {
    const n = primaryNeed(s);
    if (n && !out.includes(n)) out.push(n);
  }
  return out;
}
