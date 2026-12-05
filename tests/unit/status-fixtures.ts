import type { Finding, Level } from "@/rules/engine";
import type { DocumentSnapshot, EntitySnapshot, OssSaleRow, RegistrationSnapshot, Requirement } from "@/rules/status";

/** Datos sintéticos para las pruebas del estado por país (sin datos personales). */

export const profileOf = (p: Record<string, unknown> = {}) => ({
  markets: ["ES"],
  stockMarkets: ["ES"],
  channels: [],
  crossBorderB2C: "none",
  importsLowValue: false,
  products: ["general"],
  ownBrand: false,
  manufacturerOutsideEU: false,
  ...p,
});

export const entity = (country: string, profile: unknown = profileOf(), extra: Partial<EntitySnapshot> = {}): EntitySnapshot => ({
  country_of_establishment: country,
  compliance_profile: profile,
  intra_eu_operations: null,
  intrastat_obliged: null,
  ...extra,
});

export const reg = (country: string, kind: RegistrationSnapshot["kind"], status: RegistrationSnapshot["status"] = "granted", extra: Partial<RegistrationSnapshot> = {}): RegistrationSnapshot => ({
  id: `reg-${country}-${kind}${extra.stream ? `-${extra.stream}` : ""}`,
  country,
  kind,
  stream: null,
  status,
  granted_on: null,
  valid_until: null,
  representative: "none",
  ...extra,
});

export const doc = (id: string, category: DocumentSnapshot["category"], expires_on: string | null, extra: Partial<DocumentSnapshot> = {}): DocumentSnapshot => ({
  id,
  category,
  country: "ES",
  registration_id: null,
  expires_on,
  ...extra,
});

export const finding = (id: string, level: Level = "identified", extra: Partial<Finding> = {}): Finding => ({ id, area: "fiscal", level, title: id, detail: id, ...extra });

export const req = (country: string, kind: Requirement["kind"], level: Level = "identified", extra: Partial<Requirement> = {}): Requirement => ({
  findingId: `f-${country}-${kind}`,
  level,
  country,
  kind,
  ...extra,
});

export const eur = (n: number) => Math.round(n * 100);

export const sale = (year: number, month: number | null, destination_country: string, euros: number, source: OssSaleRow["source"] = "manual"): OssSaleRow => ({
  year,
  month,
  destination_country,
  net_amount_cents: eur(euros),
  source,
});
