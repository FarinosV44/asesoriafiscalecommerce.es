import { serviceOptions } from "@/content/catalog";
import { needCodes } from "./ui";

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

/** Servicio del catálogo → necesidades internacionales que lo incluyen (inverso de `needToService`; sin repeticiones y en el orden de `needCodes`). */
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

/** Necesidades que cubren unos servicios, sin repeticiones. Ignora los servicios sin necesidad equivalente (oss, tax, diagnostic, refund). */
export function needsForServices(services: readonly string[]): NeedCode[] {
  const set = new Set(services.flatMap((s) => serviceToNeeds[s as ServiceCode] ?? []));
  return needCodes.filter((n) => set.has(n));
}
