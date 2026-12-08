"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { emptyOfferItem, OFFER_LIMIT_FIELDS, type OfferFormState, type OfferFormValues } from "@/lib/offers/form-values";
import { formatCents, parseEuros } from "@/lib/offers/money";
import { OFFER_FORM_ERRORS } from "@/server/offers/labels";
import { PremiumSelect } from "@/components/app/ui";
import { FilterField, inputClass } from "./list";
import { ReplyTemplatePicker } from "./reply-template-picker";
import { SubmitButton } from "./submit-button";
import { buttonPrimary, buttonSecondary, Disclosure, Panel } from "./ui";

/**
 * Formulario de oferta del backoffice (crear y editar un borrador). Todo está controlado por estado: si el servidor devuelve un error
 * no se pierde lo escrito. Los importes se escriben en euros SIN IVA y se leen como céntimos enteros en el servidor (la cifra del
 * total que se ve aquí es solo orientativa y usa la misma conversión, `parseEuros`, sin coma flotante). Con la puerta de las cuotas
 * cerrada, las periodicidades recurrentes se ven pero no se pueden elegir: el destinatario no podría pagarlas.
 */
const INTERVALS: [string, string, boolean][] = [
  ["one_off", "Pago único", false],
  ["month", "Cuota mensual", true],
  ["quarter", "Cuota trimestral", true],
  ["year", "Cuota anual", true],
];

const LIMIT_TEXT: Record<string, { label: string; placeholder: string }> = {
  entities: { label: "Empresas (sociedades)", placeholder: "número o «sin»" },
  seats: { label: "Usuarios", placeholder: "número o «sin»" },
  storageMb: { label: "Almacenamiento (MB)", placeholder: "número" },
  importsPerMonth: { label: "Importaciones al mes", placeholder: "número" },
};

type ItemField = "description" | "quantity" | "price";
/** Qué campo de la partida señala cada error del servidor, y el mensaje que se pinta junto a él. */
const ERROR_FIELD: Record<string, ItemField> = { descripcion: "description", cantidad: "quantity", importe: "price" };
const ROW_ERROR: Record<ItemField, string> = {
  description: "Falta la descripción (hasta 200 caracteres)",
  quantity: "Cantidad no válida (de 1 a 100)",
  price: "Importe no válido",
};

export function OfferForm({
  action,
  initial,
  offerId,
  submitLabel,
  cancelHref,
  recurringOpen,
  maxItems,
}: {
  action: (prev: OfferFormState, form: FormData) => Promise<OfferFormState>;
  initial: OfferFormValues;
  offerId?: string;
  submitLabel: string;
  cancelHref: string;
  recurringOpen: boolean;
  maxItems: number;
}) {
  const [state, formAction] = useActionState(action, null);
  const [v, setV] = useState<OfferFormValues>(initial);
  const set = <K extends keyof OfferFormValues>(key: K, value: OfferFormValues[K]) => setV((p) => ({ ...p, [key]: value }));
  const setItem = (i: number, patch: Partial<OfferFormValues["items"][number]>) => setV((p) => ({ ...p, items: p.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) }));
  const setLimit = (k: string, value: string) => setV((p) => ({ ...p, limits: { ...p.limits, [k]: value } }));

  let total = 0;
  let incomplete = 0;
  for (const it of v.items) {
    const touched = it.description.trim() !== "" || it.price.trim() !== "";
    const cents = parseEuros(it.price);
    const qty = /^\d{1,3}$/.test(it.quantity.trim()) ? Number(it.quantity.trim()) : 0;
    if (cents !== null && qty > 0) total += cents * qty;
    else if (touched) incomplete++;
  }
  // Campo de la partida señalada por el servidor que sigue mal AHORA (al corregirlo, la marca desaparece sin esperar a otro envío).
  const badField = (i: number): ItemField | undefined => {
    const field = state?.row === i && state.error ? ERROR_FIELD[state.error] : undefined;
    const it = v.items[i];
    if (!field || !it) return undefined;
    const stillBad =
      field === "description" ? it.description.trim() === "" || it.description.trim().length > 200
      : field === "quantity" ? !/^\d{1,3}$/.test(it.quantity.trim()) || Number(it.quantity.trim()) < 1 || Number(it.quantity.trim()) > 100
      : parseEuros(it.price) === null;
    return stillBad ? field : undefined;
  };
  const base = state?.error ? (OFFER_FORM_ERRORS[state.error] ?? OFFER_FORM_ERRORS.error) : null;
  const error = base && state?.row !== undefined ? `Partida ${state.row + 1}: ${base}` : base;
  // Un error del servidor se anuncia y se lleva a la vista: el botón está al final de un formulario largo y el aviso arriba.
  const alertRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (state?.error) alertRef.current?.focus();
  }, [state]);

  return (
    <form action={formAction} className="grid gap-5" noValidate={false}>
      {offerId ? <input type="hidden" name="id" value={offerId} /> : null}
      {error ? (
        <p ref={alertRef} tabIndex={-1} role="alert" className="border-danger-700 scroll-mt-16 border bg-[#f5e1df] p-3 text-sm focus:outline-none">
          {error}
        </p>
      ) : null}

      <Panel title="Destinatario" description="A esta persona o empresa se le envía el enlace. Para aceptar y pagar tendrá que entrar con una cuenta con este mismo correo.">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))] items-end gap-3">
          <FilterField label="Correo del destinatario (obligatorio)">
            <input name="recipient_email" type="email" required maxLength={254} autoComplete="off" spellCheck={false} value={v.recipient_email} onChange={(e) => set("recipient_email", e.target.value)} className={inputClass} />
          </FilterField>
          <FilterField label="Nombre o empresa (opcional)">
            <input name="recipient_name" maxLength={120} autoComplete="off" value={v.recipient_name} onChange={(e) => set("recipient_name", e.target.value)} className={inputClass} />
          </FilterField>
        </div>
      </Panel>

      <Panel title="La oferta">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))] items-end gap-3">
          <FilterField label="Título (obligatorio)" className="sm:col-span-2">
            <input name="title" required maxLength={200} autoComplete="off" value={v.title} onChange={(e) => set("title", e.target.value)} className={inputClass} />
          </FilterField>
          <PremiumSelect
            name="billing_interval"
            label="Cobro"
            value={v.billing_interval}
            onChange={(x) => set("billing_interval", x)}
            options={INTERVALS.map(([value, label, recurring]) => ({
              value,
              label: `${label}${recurring && !recurringOpen ? " (cerrada por ahora)" : ""}`,
              disabled: recurring && !recurringOpen && v.billing_interval !== value,
            }))}
          />
          <FilterField label="Vigencia del enlace (días, 1 a 90)">
            <input name="validity_days" type="number" inputMode="numeric" min={1} max={90} step={1} required value={v.validity_days} onChange={(e) => set("validity_days", e.target.value)} className={inputClass} />
          </FilterField>
          <FilterField label="Plantilla de encargo (opcional)">
            <input name="engagement_template" maxLength={60} pattern="[a-z0-9\-]{1,60}" title="Minúsculas, cifras y guiones" aria-describedby="plantilla-ayuda" autoComplete="off" spellCheck={false} value={v.engagement_template} onChange={(e) => set("engagement_template", e.target.value)} className={inputClass} />
          </FilterField>
          <p id="plantilla-ayuda" className="text-ink-500 text-xs sm:col-span-2">
            Identificador de la plantilla de encargo que usará el personal al aceptar el encargo: minúsculas, cifras y guiones, hasta 60 caracteres. Déjalo vacío si no hay ninguna.
          </p>
        </div>
        {!recurringOpen ? (
          <p className="text-ink-500 mt-3 text-xs">
            Las cuotas recurrentes están cerradas hasta que el portal de Stripe impida al cliente cancelarlas por su cuenta (unidad PLANUI): hoy solo se pueden ofrecer pagos únicos.
          </p>
        ) : null}
      </Panel>

      <Panel
        title="Partidas"
        description="Importes en euros sin IVA (por ejemplo 900 o 1.234,50). El IVA lo calcula Stripe Tax con los datos de facturación del cliente al pagar."
      >
        <ul className="grid gap-3" aria-label="Partidas de la oferta">
          {v.items.map((it, i) => {
            const bad = badField(i);
            const errId = `partida-${i + 1}-error`;
            const invalid = (f: ItemField) => (bad === f ? true : undefined);
            return (
              <li key={i} className="border-sand-300 grid grid-cols-[minmax(0,1fr)_5.5rem_11.5rem_auto] items-end gap-2 border-b pb-3 max-lg:grid-cols-[5.5rem_minmax(0,1fr)_auto] last:border-b-0 last:pb-0">
                <FilterField label={`Descripción de la partida ${i + 1}`} className="max-lg:col-span-3">
                  <input name="item_description" maxLength={200} autoComplete="off" value={it.description} aria-invalid={invalid("description")} aria-describedby={bad === "description" ? errId : undefined} onChange={(e) => setItem(i, { description: e.target.value })} className={`${inputClass}`} />
                </FilterField>
                <FilterField label="Cantidad">
                  <input name="item_quantity" inputMode="numeric" maxLength={3} autoComplete="off" value={it.quantity} aria-invalid={invalid("quantity")} aria-describedby={bad === "quantity" ? errId : undefined} onChange={(e) => setItem(i, { quantity: e.target.value })} className={`${inputClass} tabular-nums`} />
                </FilterField>
                <FilterField label="Importe unitario (€, sin IVA)">
                  <input name="item_price" inputMode="decimal" maxLength={20} autoComplete="off" placeholder="0,00" value={it.price} aria-invalid={invalid("price")} aria-describedby={bad === "price" ? errId : undefined} onChange={(e) => setItem(i, { price: e.target.value })} className={`${inputClass} text-right tabular-nums`} />
                </FilterField>
                {/* Con una sola partida no hay nada que quitar: el botón no aparece (en vez de quedar desactivado sin explicación). */}
                {v.items.length > 1 ? (
                  <button type="button" onClick={() => setV((p) => ({ ...p, items: p.items.filter((_, j) => j !== i) }))} className="adm-btn adm-btn-danger">
                    Quitar<span className="sr-only"> la partida {i + 1}</span>
                  </button>
                ) : null}
                {bad ? (
                  <p id={errId} className="text-danger-700 col-span-full text-xs font-semibold">
                    {ROW_ERROR[bad]}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <button type="button" disabled={v.items.length >= maxItems} onClick={() => setV((p) => ({ ...p, items: [...p.items, emptyOfferItem()] }))} className={buttonSecondary}>
            Añadir partida
          </button>
          <p className="text-sm" aria-live="polite">
            <span className="text-ink-500">Total sin IVA: </span>
            <strong className="tabular-nums">{formatCents(total)}</strong>
            {incomplete > 0 ? <span className="text-warning-700 block text-xs sm:ml-2 sm:inline">{incomplete === 1 ? "1 partida sin completar" : `${incomplete} partidas sin completar`}</span> : null}
          </p>
        </div>
      </Panel>

      <Panel title="Plan incluido y condiciones">
        <div className="grid gap-3">
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))] items-end gap-3">
            <PremiumSelect
              name="grants_plan"
              label="Plan que se concede al aceptar el encargo (opcional)"
              value={v.grants_plan}
              onChange={(x) => set("grants_plan", x)}
              options={[
                { value: "", label: "Ninguno" },
                { value: "empresa", label: "Empresa (excepción de plan a medida)" },
              ]}
            />
          </div>
          {v.grants_plan === "empresa" ? (
            <Disclosure title="Límites propios de esta oferta (opcional)" open={OFFER_LIMIT_FIELDS.some((k) => (v.limits[k] ?? "") !== "")}>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] items-end gap-3">
                {Object.entries(LIMIT_TEXT).map(([k, t]) => (
                  <FilterField key={k} label={t.label}>
                    <input name={`limit_${k}`} maxLength={10} autoComplete="off" placeholder={t.placeholder} value={v.limits[k] ?? ""} onChange={(e) => setLimit(k, e.target.value)} className={inputClass} />
                  </FilterField>
                ))}
                <PremiumSelect
                  name="limit_apiPrivate"
                  label="API privada"
                  className="sm:[&:last-child:nth-child(odd)]:col-span-2"
                  value={v.limits.apiPrivate ?? ""}
                  onChange={(x) => setLimit("apiPrivate", x)}
                  options={[
                    { value: "", label: "La del plan" },
                    { value: "on", label: "Incluida" },
                    { value: "off", label: "No incluida" },
                  ]}
                />
              </div>
              <p className="text-ink-500 mt-2 text-xs">Vacío usa los límites del plan Empresa. Pagar no activa el plan: lo activa el personal al aceptar el encargo.</p>
            </Disclosure>
          ) : null}
          <FilterField label="Condiciones (opcional, hasta 8.000 caracteres; las ve el destinatario)">
            <textarea name="conditions" maxLength={8000} rows={7} value={v.conditions} onChange={(e) => set("conditions", e.target.value)} className="border-sand-500 w-full border bg-white p-2 text-sm" />
          </FilterField>
          <ReplyTemplatePicker value={v.conditions} max={8000} onChange={(t) => set("conditions", t)} clientName={v.recipient_name} />
        </div>
      </Panel>

      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton className={buttonPrimary} pendingLabel="Guardando…">
          {submitLabel}
        </SubmitButton>
        <Link href={cancelHref} className={buttonSecondary}>
          Volver sin guardar
        </Link>
      </div>
    </form>
  );
}
