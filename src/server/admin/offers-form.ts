import { OFFER_LIMIT_FIELDS, type OfferFormValues } from "@/lib/offers/form-values";
import { parseEuros } from "@/lib/offers/money";
import type { LimitKey } from "@/content/plan-limits";
import { OFFER_INTERVALS, OFFER_MAX_AMOUNT_CENTS, OFFER_MAX_ITEMS, OFFER_MAX_UNIT_CENTS, createOfferSchema, type CreateOfferInput } from "@/server/offers/schema";
import { parseLimitField } from "./plans-form";

/**
 * Lectura y validación del formulario de ofertas del backoffice. Módulo PURO (sin E/S ni Next; se prueba aparte). Todo lo que viene del
 * navegador se acota al leerlo y se valida aquí ANTES del servicio (que vuelve a validar con zod y la base con sus restricciones). Cada
 * fallo es una CLAVE cerrada (OFFER_FORM_ERRORS), nunca texto del navegador.
 */
export type OfferFormParsed = { ok: true; input: CreateOfferInput } | { ok: false; error: string; /** Fila (desde 0, tal como está en el formulario) del error de una partida. */ row?: number };

/** Filas que se leen como mucho del formulario (el tope real es OFFER_MAX_ITEMS; el exceso se rechaza, no se ignora en silencio). */
const MAX_ROWS_READ = OFFER_MAX_ITEMS + 20;
const cap = (v: FormDataEntryValue | null | undefined, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const capAll = (all: FormDataEntryValue[], max: number) => all.slice(0, MAX_ROWS_READ).map((v) => cap(v, max));

/** Lee el formulario en bruto (texto acotado). No valida nada. */
export function readOfferForm(form: FormData): OfferFormValues {
  const descriptions = capAll(form.getAll("item_description"), 300);
  const quantities = capAll(form.getAll("item_quantity"), 8);
  const prices = capAll(form.getAll("item_price"), 30);
  const rows = Math.max(descriptions.length, quantities.length, prices.length);
  return {
    recipient_email: cap(form.get("recipient_email"), 400),
    recipient_name: cap(form.get("recipient_name"), 400),
    title: cap(form.get("title"), 400),
    billing_interval: cap(form.get("billing_interval"), 20),
    grants_plan: cap(form.get("grants_plan"), 20),
    engagement_template: cap(form.get("engagement_template"), 100),
    conditions: cap(form.get("conditions"), 8_200),
    validity_days: cap(form.get("validity_days"), 6),
    items: Array.from({ length: rows }, (_, i) => ({ description: descriptions[i] ?? "", quantity: quantities[i] ?? "", price: prices[i] ?? "" })),
    limits: Object.fromEntries(OFFER_LIMIT_FIELDS.map((k) => [k, cap(form.get(`limit_${k}`), 12)])),
  };
}

const QUANTITY = /^\d{1,3}$/;
const VALIDITY = /^\d{1,2}$/;
const TEMPLATE = /^[a-z0-9-]{1,60}$/;

/** Valida y convierte los valores en bruto a la entrada del servicio (importes en céntimos enteros, sin IVA). */
export function parseOfferForm(v: OfferFormValues, opts: { recurringOpen: boolean }): OfferFormParsed {
  const fail = (error: string, row?: number): OfferFormParsed => (row === undefined ? { ok: false, error } : { ok: false, error, row });

  const email = v.recipient_email.trim();
  if (email === "") return fail("correo");
  const name = v.recipient_name.trim();
  if (name.length > 120) return fail("nombre");
  const title = v.title.trim();
  if (title === "" || title.length > 200) return fail("titulo");

  // Una fila vacía (sin texto ni importe y con la cantidad por defecto) se descarta; una a medias es un error.
  const filled = v.items.map((row, index) => ({ row, index })).filter(({ row: i }) => i.description.trim() !== "" || i.price.trim() !== "" || !["", "1"].includes(i.quantity.trim()));
  if (filled.length < 1 || filled.length > OFFER_MAX_ITEMS) return fail("partidas");
  const items: { description: string; quantity: number; unit_amount_cents: number }[] = [];
  let total = 0;
  for (const { row, index } of filled) {
    const description = row.description.trim();
    if (description === "" || description.length > 200) return fail("descripcion", index);
    const qty = row.quantity.trim();
    if (!QUANTITY.test(qty) || Number(qty) < 1 || Number(qty) > 100) return fail("cantidad", index);
    const cents = parseEuros(row.price);
    if (cents === null || cents > OFFER_MAX_UNIT_CENTS) return fail("importe", index);
    total += Number(qty) * cents;
    items.push({ description, quantity: Number(qty), unit_amount_cents: cents });
  }
  if (total > OFFER_MAX_AMOUNT_CENTS) return fail("total");

  if (!(OFFER_INTERVALS as readonly string[]).includes(v.billing_interval)) return fail("periodicidad");
  const interval = v.billing_interval as (typeof OFFER_INTERVALS)[number];
  // Una cuota que el cliente podría cancelar por su cuenta (portal de Stripe) no se ofrece: no se crea ni se edita (docs/OFFERS.md).
  if (interval !== "one_off" && !opts.recurringOpen) return fail("recurrente-bloqueado");

  if (v.grants_plan !== "" && v.grants_plan !== "empresa") return fail("plan");
  const grants = v.grants_plan === "empresa" ? ("empresa" as const) : null;

  const limits: Record<string, number | boolean | null> = {};
  for (const key of OFFER_LIMIT_FIELDS) {
    const raw = (v.limits[key] ?? "").trim();
    if (key === "apiPrivate") {
      if (raw === "on" || raw === "off") limits.apiPrivate = raw === "on";
      else if (raw !== "") return fail("limites");
      continue;
    }
    const r = parseLimitField(key as LimitKey, raw);
    if (!r.ok) return fail("limites");
    if (r.value !== undefined) limits[key] = r.value;
  }
  if (grants === null && Object.keys(limits).length > 0) return fail("limites");

  const template = v.engagement_template.trim();
  if (template !== "" && !TEMPLATE.test(template)) return fail("plantilla");
  const conditions = v.conditions.trim();
  if (conditions.length > 8_000) return fail("condiciones");
  const validity = v.validity_days.trim();
  if (!VALIDITY.test(validity) || Number(validity) < 1 || Number(validity) > 90) return fail("vigencia");

  const parsed = createOfferSchema.safeParse({
    recipient_email: email,
    recipient_name: name === "" ? null : name,
    title,
    items,
    billing_interval: interval,
    grants_plan: grants,
    plan_limits: limits,
    engagement_template: template === "" ? null : template,
    conditions: conditions === "" ? null : conditions,
    validity_days: Number(validity),
  });
  if (!parsed.success) {
    const head = String(parsed.error.issues[0]?.path[0] ?? "");
    return fail(head === "recipient_email" ? "correo" : head === "plan_limits" ? "limites" : "error");
  }
  return { ok: true, input: parsed.data };
}
