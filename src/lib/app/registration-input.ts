/**
 * Alta y edición de registros fiscales por el cliente (unidad D5, docs/APP-DESIGN.md §2.3 y §2.5). Validación pura, compartida por
 * el formulario del navegador y la acción de servidor (que la repite: lo del navegador solo orienta). Refleja los `check` de
 * `public.country_registrations` y las políticas de RLS para el cliente (el escritor solo crea filas suyas o de terceros, nunca las
 * que gestiona o representa ECC); la base de datos las vuelve a hacer cumplir.
 *
 * Sin React, Next ni E/S: puede importarse desde un componente de cliente.
 */
import { EU27, OTHER_COUNTRIES, isEu27, normaliseCountry } from "@/rules/countries";
import { EPR_STREAMS, REGISTRATION_KINDS, REGISTRATION_STATUSES, type EprStream, type RegistrationKind, type RegistrationStatus } from "@/rules/registrations";

/** Quién lleva el registro, para lo que el cliente puede escribir (RLS: `managed_by in ('client','third_party')`). */
export const CLIENT_MANAGED_BY = ["client", "third_party"] as const;
export type ClientManagedBy = (typeof CLIENT_MANAGED_BY)[number];

/** Representante que el cliente puede declarar (RLS: `representative in ('none','third_party')`). */
export const CLIENT_REPRESENTATIVES = ["none", "third_party"] as const;
export type ClientRepresentative = (typeof CLIENT_REPRESENTATIVES)[number];

/** Países en los que se puede dar de alta un registro: los 27 y los demás con etiqueta (Reino Unido, Suiza…). */
export const REGISTRATION_COUNTRIES: readonly string[] = [...EU27, ...OTHER_COUNTRIES].map((c) => c.code);

/** OSS e IOSS se identifican siempre en un Estado miembro de la UE. */
export const EU_ONLY_KINDS: readonly RegistrationKind[] = ["oss_union", "oss_non_union", "ioss"];

export const REGISTRATION_FIELDS = [
  "country",
  "kind",
  "stream",
  "identifier",
  "status",
  "notRequiredReason",
  "requestedOn",
  "grantedOn",
  "validUntil",
  "deregisteredOn",
  "managedBy",
  "managedByName",
  "representative",
  "representativeName",
  "notes",
] as const;
export type RegistrationField = (typeof REGISTRATION_FIELDS)[number];

/** Lo que escribe la persona: cadenas de formulario, vacío = sin dato. */
export type RegistrationInput = Record<RegistrationField, string>;

export const EMPTY_REGISTRATION_INPUT: RegistrationInput = {
  country: "",
  kind: "",
  stream: "",
  identifier: "",
  status: "planned",
  notRequiredReason: "",
  requestedOn: "",
  grantedOn: "",
  validUntil: "",
  deregisteredOn: "",
  managedBy: "client",
  managedByName: "",
  representative: "none",
  representativeName: "",
  notes: "",
};

export type RegistrationErrorCode =
  | "country_invalid"
  | "country_eu_only"
  | "kind_invalid"
  | "stream_invalid"
  | "stream_required"
  | "identifier_length"
  | "identifier_characters"
  | "status_invalid"
  | "reason_required"
  | "reason_length"
  | "text_characters"
  | "date_invalid"
  | "dates_order"
  | "managed_by_invalid"
  | "managed_name_required"
  | "managed_name_length"
  | "name_reserved"
  | "name_characters"
  | "representative_invalid"
  | "representative_name_required"
  | "representative_name_length"
  | "notes_length";

export type RegistrationCheck = { ok: true; row: RegistrationRow } | { ok: false; field: RegistrationField; code: RegistrationErrorCode };

/** Columnas de `country_registrations` que el cliente escribe (las del GRANT por columna), con `null` donde no hay dato. */
export interface RegistrationRow {
  country: string;
  kind: RegistrationKind;
  stream: EprStream | null;
  identifier: string | null;
  status: RegistrationStatus;
  not_required_reason: string | null;
  requested_on: string | null;
  granted_on: string | null;
  valid_until: string | null;
  deregistered_on: string | null;
  managed_by: ClientManagedBy;
  managed_by_name: string | null;
  representative: ClientRepresentative;
  representative_name: string | null;
  notes: string | null;
}

const has = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === "string" && (list as readonly string[]).includes(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** Fecha real AAAA-MM-DD (el calendario no inventa un 31 de febrero), entre 2000 y 2100. */
export function isIsoDate(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const y = Number(v.slice(0, 4));
  if (y < 2000 || y > 2100) return false;
  return new Date(Date.UTC(y, Number(v.slice(5, 7)) - 1, Number(v.slice(8, 10)))).toISOString().slice(0, 10) === v;
}

/**
 * Caracteres que `country_registrations` rechaza en un nombre de una línea (`reg_names_single_line`): de control, separadores de
 * línea y de párrafo, e invisibles. Sin la lista completa de Unicode (la base de datos la tiene): lo habitual. Rangos en código
 * (no en una expresión regular) para que ningún carácter invisible quede escrito en el fichero.
 */
export const FORBIDDEN_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x00, 0x1f],
  [0x7f, 0x7f],
  [0x85, 0x85],
  [0xad, 0xad],
  [0x34f, 0x34f],
  [0x61c, 0x61c],
  [0x115f, 0x1160],
  [0x17b4, 0x17b5],
  [0x180b, 0x180f],
  [0x200b, 0x200b],
  [0x200e, 0x200f],
  [0x2028, 0x202e],
  [0x2060, 0x206f],
  [0x3164, 0x3164],
  [0xfe00, 0xfe0f],
  [0xfeff, 0xfeff],
  [0xffa0, 0xffa0],
  [0xfff0, 0xfff8],
  [0x1bca0, 0x1bca3],
  [0x1d173, 0x1d17a],
  [0xe0000, 0xe0fff],
];
const inRanges = (v: string, ranges: ReadonlyArray<readonly [number, number]>): boolean => [...v].some((ch) => ranges.some(([a, b]) => ch.codePointAt(0)! >= a && ch.codePointAt(0)! <= b));
const NAME_FORBIDDEN = { test: (v: string): boolean => inRanges(v, FORBIDDEN_RANGES) };
// El identificador y el motivo usan los mismos rangos que los nombres (con los controles bidireccionales de aislamiento, U+2066 a
// U+2069, y las etiquetas Unicode, U+E0000 a U+E0FFF). Espejo de `reg_identifier_plain` y `reg_free_text_no_bidi`; la prueba de
// paridad (registrations-hardening-migration.test.ts) compara la aplicación con la base de datos carácter a carácter.
const IDENTIFIER_FORBIDDEN_RANGES = FORBIDDEN_RANGES;
// Controles de dirección: lo mínimo para el texto libre (notas). Espejo de `reg_free_text_no_bidi`.
export const BIDI_RANGES: ReadonlyArray<readonly [number, number]> = [[0x61c, 0x61c], [0x200e, 0x200f], [0x202a, 0x202e], [0x2066, 0x2069]];
// Controles C0 y DEL salvo tabulador, salto de línea y retorno (las notas pueden tener varias líneas).
export const CONTROL_EXCEPT_LINE_BREAKS: ReadonlyArray<readonly [number, number]> = [[0x00, 0x08], [0x0b, 0x0c], [0x0e, 0x1f], [0x7f, 0x7f], [0x85, 0x85], [0x2028, 0x2029]];

/**
 * Primer filtro de los nombres reservados del despacho (la base de datos es la que decide, con una comprobación mucho más
 * amplia: homoglifos, iniciales…): un tercero no puede llamarse «ECC», «European Commerce Compliance» ni «Praetoria». Solo sirve
 * para dar el aviso antes de enviar. «Ecco», «Deccan» o «3CC» se admiten.
 */
export function looksReservedName(name: string): boolean {
  const flat = name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  const letters = flat.replace(/[^a-z0-9]/g, "");
  if (letters.includes("praetoria") || letters.includes("europeancommercecompliance")) return true;
  return /(^|[^a-z0-9])e[\s._/-]*c[\s._/-]*c($|[^a-z0-9])/.test(flat);
}

function name(v: string, max: number, which: "managed" | "representative"): { ok: true; value: string } | { ok: false; code: RegistrationErrorCode } {
  // Sin recortar para el límite de la base de datos (cuenta los caracteres tal cual); con al menos uno que no sea espacio.
  if (v.trim().length === 0) return { ok: false, code: which === "managed" ? "managed_name_required" : "representative_name_required" };
  if (v.length > max) return { ok: false, code: which === "managed" ? "managed_name_length" : "representative_name_length" };
  if (NAME_FORBIDDEN.test(v)) return { ok: false, code: "name_characters" };
  if (looksReservedName(v)) return { ok: false, code: "name_reserved" };
  return { ok: true, value: v.trim() };
}

/**
 * Valida lo que llega del formulario (o de una acción invocada a mano) y lo convierte en la fila que se escribe. Devuelve el primer
 * error con el campo al que enfocar. Las columnas que no corresponden al estado elegido se dejan en `null` (motivo de «no necesario»
 * solo con ese estado; nombres solo con tercero; flujo solo en EPR).
 */
export function validateRegistration(raw: unknown): RegistrationCheck {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const fail = (field: RegistrationField, code: RegistrationErrorCode): RegistrationCheck => ({ ok: false, field, code });

  const country = normaliseCountry(str(r.country).trim().toUpperCase());
  if (!has(REGISTRATION_COUNTRIES, country)) return fail("country", "country_invalid");
  const kind = str(r.kind);
  if (!has(REGISTRATION_KINDS, kind)) return fail("kind", "kind_invalid");
  if (EU_ONLY_KINDS.includes(kind) && !isEu27(country)) return fail("country", "country_eu_only");

  let stream: EprStream | null = null;
  if (kind === "epr") {
    const s = str(r.stream);
    if (s === "") return fail("stream", "stream_required");
    if (!has(EPR_STREAMS, s)) return fail("stream", "stream_invalid");
    stream = s;
  }

  const identifierRaw = str(r.identifier).trim();
  if (identifierRaw.length > 64) return fail("identifier", "identifier_length");
  if (inRanges(identifierRaw, IDENTIFIER_FORBIDDEN_RANGES)) return fail("identifier", "identifier_characters");

  const status = str(r.status);
  if (!has(REGISTRATION_STATUSES, status)) return fail("status", "status_invalid");
  let reason: string | null = null;
  if (status === "not_required") {
    const t = str(r.notRequiredReason).trim();
    if (t === "") return fail("notRequiredReason", "reason_required");
    if (t.length > 300) return fail("notRequiredReason", "reason_length");
    if (inRanges(t, FORBIDDEN_RANGES)) return fail("notRequiredReason", "text_characters");
    reason = t;
  }

  const dates: Array<[RegistrationField, string]> = [
    ["requestedOn", str(r.requestedOn).trim()],
    ["grantedOn", str(r.grantedOn).trim()],
    ["validUntil", str(r.validUntil).trim()],
    ["deregisteredOn", str(r.deregisteredOn).trim()],
  ];
  for (const [field, v] of dates) if (v !== "" && !isIsoDate(v)) return fail(field, "date_invalid");
  const [requested, granted, validUntil, deregistered] = dates.map(([, v]) => v || null);
  if (requested && granted && granted < requested) return fail("grantedOn", "dates_order");

  const managedBy = str(r.managedBy);
  if (!has(CLIENT_MANAGED_BY, managedBy)) return fail("managedBy", "managed_by_invalid");
  let managedByName: string | null = null;
  if (managedBy === "third_party") {
    const n = name(str(r.managedByName), 120, "managed");
    if (!n.ok) return fail("managedByName", n.code);
    managedByName = n.value;
  }
  const representative = str(r.representative);
  if (!has(CLIENT_REPRESENTATIVES, representative)) return fail("representative", "representative_invalid");
  let representativeName: string | null = null;
  if (representative === "third_party") {
    const n = name(str(r.representativeName), 160, "representative");
    if (!n.ok) return fail("representativeName", n.code);
    representativeName = n.value;
  }

  const notesRaw = str(r.notes).trim();
  if (notesRaw.length > 1000) return fail("notes", "notes_length");
  if (inRanges(notesRaw, [...CONTROL_EXCEPT_LINE_BREAKS, ...BIDI_RANGES])) return fail("notes", "text_characters");

  return {
    ok: true,
    row: {
      country,
      kind,
      stream,
      identifier: identifierRaw || null,
      status,
      not_required_reason: reason,
      requested_on: requested,
      granted_on: granted,
      valid_until: validUntil,
      deregistered_on: deregistered,
      managed_by: managedBy,
      managed_by_name: managedByName,
      representative,
      representative_name: representativeName,
      notes: notesRaw || null,
    },
  };
}

/**
 * Valores iniciales del formulario de alta desde la dirección (`?add=1&country=DE&kind=epr&stream=packaging`, la que arma «Añadir» en
 * «Lo que indican tus respuestas»). Solo se admite lo que el formulario aceptaría: lo demás se ignora (la dirección no es de fiar).
 * El estado inicial es «previsto».
 */
export function prefillInput(params: { country?: unknown; kind?: unknown; stream?: unknown }): RegistrationInput {
  const out = { ...EMPTY_REGISTRATION_INPUT };
  const kind = str(params.kind);
  if (has(REGISTRATION_KINDS, kind)) {
    out.kind = kind;
    const stream = str(params.stream);
    if (kind === "epr" && has(EPR_STREAMS, stream)) out.stream = stream;
  }
  const country = normaliseCountry(str(params.country).toUpperCase());
  if (has(REGISTRATION_COUNTRIES, country) && !(EU_ONLY_KINDS.includes(out.kind as RegistrationKind) && !isEu27(country))) out.country = country;
  return out;
}

/** Fila de la base de datos → valores del formulario (edición). Una fila malformada devuelve `null`. */
export function inputFromRow(row: Record<string, unknown>): RegistrationInput | null {
  const s = (v: unknown) => (typeof v === "string" ? v : "");
  if (!has(REGISTRATION_KINDS, row.kind) || !has(REGISTRATION_STATUSES, row.status)) return null;
  return {
    country: s(row.country),
    kind: row.kind,
    stream: s(row.stream),
    identifier: s(row.identifier),
    status: row.status,
    notRequiredReason: s(row.not_required_reason),
    requestedOn: s(row.requested_on),
    grantedOn: s(row.granted_on),
    validUntil: s(row.valid_until),
    deregisteredOn: s(row.deregistered_on),
    managedBy: s(row.managed_by),
    managedByName: s(row.managed_by_name),
    representative: s(row.representative),
    representativeName: s(row.representative_name),
    notes: s(row.notes),
  };
}
