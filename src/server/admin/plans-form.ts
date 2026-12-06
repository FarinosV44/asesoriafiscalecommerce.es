import { z } from "zod";
import { LIMIT_KEYS, type LimitKey, type PartialLimits } from "@/content/plan-limits";
import { PLAN_IDS } from "./query";

/**
 * Lectura y validación de los formularios de /admin/planes/. Módulo PURO (sin E/S ni Next): se prueba aparte
 * (tests/unit/admin-plans-form.test.ts). Toda entrada del navegador pasa por zod aquí ANTES de llegar a la base de datos,
 * que además la valida por su cuenta (`app_private.valid_plan_limits`). Cada función devuelve `{ ok: true, … }` o
 * `{ ok: false, error }` con la clave del aviso que pinta la página (`?r=`), nunca el texto del navegador.
 */
export type Parsed<T> = ({ ok: true } & T) | { ok: false; error: string };

const MAX_LIMIT = 10_000_000;
const str = (v: FormDataEntryValue | null | undefined) => (typeof v === "string" ? v.trim() : "");

export const PlanIdSchema = z.enum(PLAN_IDS);

/** Los mismos límites que `app_private.valid_plan_limits` (entero 0..10.000.000; null solo donde la columna lo admite). */
export const PartialLimitsSchema = z
  .object({
    entities: z.number().int().min(0).max(MAX_LIMIT).nullable(),
    seats: z.number().int().min(0).max(MAX_LIMIT).nullable(),
    storageMb: z.number().int().min(0).max(MAX_LIMIT),
    importsPerMonth: z.number().int().min(0).max(MAX_LIMIT),
    apiPrivate: z.boolean(),
  })
  .partial()
  .strict();

export const LIMIT_LABEL: Record<LimitKey, string> = {
  entities: "Empresas (sociedades)",
  seats: "Usuarios",
  storageMb: "Almacenamiento (MB)",
  importsPerMonth: "Importaciones al mes",
  apiPrivate: "API privada",
};

/** Límites que admiten «sin límite» (null en la base de datos). */
const NULLABLE: readonly LimitKey[] = ["entities", "seats"];
const UNLIMITED_WORDS = new Set(["sin", "ilimitado", "∞"]);

const WholeNumber = z.string().regex(/^\d{1,8}$/).transform(Number).pipe(z.number().int().min(0).max(MAX_LIMIT));

/** Un campo numérico: vacío → undefined (usa el valor del plan); «sin» → null donde se admite; entero → número. */
export function parseLimitField(key: LimitKey, raw: string): Parsed<{ value: number | null | undefined }> {
  const v = raw.trim().toLowerCase();
  if (v === "") return { ok: true, value: undefined };
  if (UNLIMITED_WORDS.has(v)) return NULLABLE.includes(key) ? { ok: true, value: null } : { ok: false, error: "limite" };
  const n = WholeNumber.safeParse(v);
  return n.success ? { ok: true, value: n.data } : { ok: false, error: "limite" };
}

/** Límites del formulario (campos `limit_<clave>` y `apiPrivate`): solo los que se rellenan. Vacío = el valor del plan. */
export function parseLimitsForm(form: FormData): Parsed<{ limits: PartialLimits }> {
  const out: Record<string, number | null | boolean> = {};
  for (const key of LIMIT_KEYS) {
    if (key === "apiPrivate") {
      const v = str(form.get("apiPrivate"));
      if (v === "on" || v === "off") out.apiPrivate = v === "on";
      else if (v !== "") return { ok: false, error: "limite" };
      continue;
    }
    const r = parseLimitField(key, str(form.get(`limit_${key}`)));
    if (!r.ok) return r;
    if (r.value !== undefined) out[key] = r.value;
  }
  const parsed = PartialLimitsSchema.safeParse(out);
  return parsed.success ? { ok: true, limits: parsed.data } : { ok: false, error: "limite" };
}

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;
const MADRID = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });

/** Último segundo del día indicado en hora de Madrid (con el cambio de hora de verano), en ISO UTC. null si no es una fecha real. */
export function endOfDayMadrid(ymd: string): string | null {
  const m = YMD.exec(ymd);
  if (!m) return null;
  for (const offset of ["+02:00", "+01:00"]) {
    const d = new Date(`${ymd}T23:59:59${offset}`);
    if (Number.isNaN(d.getTime())) return null;
    const p = Object.fromEntries(MADRID.formatToParts(d).map((x) => [x.type, x.value]));
    if (`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}` === `${ymd}T23:59:59`) return d.toISOString();
  }
  return null;
}

/** Caducidad de una cortesía: vacío = sin caducidad; si se pone, ha de ser una fecha real que aún no haya terminado. */
export function parseExpiry(raw: string, now: Date = new Date()): Parsed<{ iso: string | null }> {
  if (raw === "") return { ok: true, iso: null };
  const iso = endOfDayMadrid(raw);
  if (!iso || new Date(iso).getTime() <= now.getTime()) return { ok: false, error: "fecha" };
  return { ok: true, iso };
}

/** Día de hoy en Madrid (aaaa-mm-dd): el mínimo del selector de fecha, coherente con parseExpiry (fin de día de Madrid). */
export function todayMadrid(now: Date = new Date()): string {
  return TODAY.format(now);
}
const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" });

export const NOTE_MAX = 500;

/** Motivo limpio: sin caracteres invisibles (ancho cero, marcas de dirección, guion blando) ni espacios en los extremos. */
export const cleanReason = (raw: string): string => raw.replace(/\p{Cf}/gu, "").trim();

const Reason = z.string().transform(cleanReason).pipe(z.string().min(1).max(NOTE_MAX));

/** Motivo obligatorio de una resolución, un descarte o una cortesía. Hecho solo de invisibles es vacío. */
export function parseReason(raw: FormDataEntryValue | null | undefined): Parsed<{ reason: string }> {
  const r = Reason.safeParse(typeof raw === "string" ? raw : "");
  return r.success ? { ok: true, reason: r.data } : { ok: false, error: "motivo" };
}

const OverrideFields = z.object({
  email: z.string().trim().toLowerCase().max(320).email(),
  plan: z.enum(["", ...PLAN_IDS]),
  note: Reason,
});

export interface OverrideValues {
  email: string;
  planOverride: (typeof PLAN_IDS)[number] | null;
  limits: PartialLimits;
  expiresAt: string | null;
  note: string;
}

/**
 * Cortesía por usuario: correo de una cuenta, plan que se concede (o solo límites), caducidad y MOTIVO (obligatorio: queda
 * en la ficha interna; el titular nunca lo lee y la auditoría solo guarda su longitud). Una cortesía sin plan ni límites no
 * hace nada y se rechaza.
 */
export function parseOverrideForm(form: FormData, now: Date = new Date()): Parsed<{ value: OverrideValues }> {
  const f = OverrideFields.safeParse({ email: form.get("email") ?? "", plan: str(form.get("plan_override")), note: form.get("note") ?? "" });
  if (!f.success) {
    const field = f.error.issues[0]?.path[0];
    return { ok: false, error: field === "email" ? "correo" : field === "plan" ? "plan" : "motivo" };
  }
  const limits = parseLimitsForm(form);
  if (!limits.ok) return limits;
  const expiry = parseExpiry(str(form.get("expires")), now);
  if (!expiry.ok) return expiry;
  const planOverride = f.data.plan === "" ? null : f.data.plan;
  // «Gratis» sin límites propios no cambia nada (Gratis no sube a nadie): igual que no indicar nada.
  if ((planOverride === null || planOverride === "free") && Object.keys(limits.limits).length === 0) return { ok: false, error: "sin-efecto" };
  if (importsOnlyWithoutEffect(planOverride, limits.limits)) return { ok: false, error: "importaciones-sin-efecto" };
  return { ok: true, value: { email: f.data.email, planOverride, limits: limits.limits, expiresAt: expiry.iso, note: f.data.note } };
}

/**
 * D3: importar ventas es una función de Control (`csv_generico`, `csv_marketplaces`), así que dar importaciones al mes a un
 * plan efectivo Gratis sin ningún otro límite no tiene efecto (la base responde `plan_limit:csv_generico` antes de mirar el
 * cupo). Con plan null (cortesía solo de límites) el plan efectivo depende de la cuenta y no se puede decidir aquí.
 */
export function importsOnlyWithoutEffect(plan: (typeof PLAN_IDS)[number] | null, limits: PartialLimits): boolean {
  const keys = Object.keys(limits);
  return plan === "free" && keys.length === 1 && keys[0] === "importsPerMonth";
}

/** Identificador de evento de Stripe: `evt_` y 8 a 100 caracteres seguros. */
export const EVENT_ID = /^evt_[A-Za-z0-9_]{8,100}$/;
