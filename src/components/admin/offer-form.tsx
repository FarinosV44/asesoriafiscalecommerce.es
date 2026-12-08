"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { catalogFormItem, type OfferCatalogEntry, type OfferLang } from "@/lib/offers/catalog";
import { introLine, minusCents, perPeriod, SUPLIDOS_NOTE, VAT_NOTE } from "@/lib/offers/copy";
import { emptyOfferItem, OFFER_LIMIT_FIELDS, type OfferFormState, type OfferFormValues } from "@/lib/offers/form-values";
import { formatCents, parseEuros } from "@/lib/offers/money";
import { hasUnfilledPlaceholder } from "@/lib/offers/placeholders";
import { previewOffer } from "@/lib/offers/preview";
import { OFFER_FORM_ERRORS } from "@/server/offers/labels";
import { PremiumSelect } from "@/components/app/ui";
import { FilterField, inputClass } from "./list";
import { ReplyTemplatePicker } from "./reply-template-picker";
import { SubmitButton } from "./submit-button";
import { buttonPrimary, buttonSecondary, Disclosure, Panel } from "./ui";

/**
 * Formulario de oferta del backoffice (crear y editar un borrador). Todo está controlado por estado: si el servidor devuelve un error
 * no se pierde lo escrito. Los importes se escriben en euros SIN IVA y se leen como céntimos enteros en el servidor (las cifras del
 * resumen que se ven aquí son las mismas cuentas, `previewOffer`, sin coma flotante). Con la puerta de las cuotas cerrada, las
 * periodicidades recurrentes se ven pero no se pueden elegir: el destinatario no podría pagarlas.
 *
 * Partidas (D-089): honorarios de ECC (se cobran al pagar y llevan IVA) y suplidos (gastos de terceros: informativos, se facturan aparte,
 * sin el IVA de ECC). «Añadir del catálogo» precarga un honorario con el precio vigente de la fuente única de honorarios; el importe sigue
 * siendo editable. El descuento de paquete solo toca honorarios; el precio reducido de entrada solo existe en cuotas mensuales o trimestrales.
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

const AREA_LABEL: Record<string, string> = {
  vat: "IVA y representación",
  oss: "OSS e IOSS",
  customs: "Aduanas, ROI y Intrastat",
  epr: "Responsabilidad ampliada del productor (EPR)",
  product: "Producto y GPSR",
  legal: "Jurídico y requerimientos",
  refund: "Devolución de IVA",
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
  catalog,
}: {
  action: (prev: OfferFormState, form: FormData) => Promise<OfferFormState>;
  initial: OfferFormValues;
  offerId?: string;
  submitLabel: string;
  cancelHref: string;
  recurringOpen: boolean;
  maxItems: number;
  catalog: readonly OfferCatalogEntry[];
}) {
  const [state, formAction] = useActionState(action, null);
  const [v, setV] = useState<OfferFormValues>(initial);
  const [catalogNote, setCatalogNote] = useState<string | null>(null);
  const set = <K extends keyof OfferFormValues>(key: K, value: OfferFormValues[K]) => setV((p) => ({ ...p, [key]: value }));
  const setItem = (i: number, patch: Partial<OfferFormValues["items"][number]>) => setV((p) => ({ ...p, items: p.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) }));
  const setLimit = (k: string, value: string) => setV((p) => ({ ...p, limits: { ...p.limits, [k]: value } }));
  // Al cambiar la periodicidad se borra lo que ya no vale: el descuento de paquete es de pago único; el precio de entrada, de las cuotas mensuales y trimestrales.
  const changeInterval = (x: string) =>
    setV((p) => ({
      ...p,
      billing_interval: x,
      ...(x === "one_off" ? {} : { discount_mode: "", discount_value: "", discount_label: "" }),
      ...(x === "month" || x === "quarter" ? {} : { intro_price: "", intro_periods: "" }),
    }));

  const lang: OfferLang = v.lang === "en" ? "en" : "es";
  const preview = previewOffer(v);
  const t = preview.totals;
  const hasExtraLine = t.discountCents > 0 || t.intro !== null || v.discount_mode !== "" || v.intro_price.trim() !== "";
  const rowsFull = v.items.length >= maxItems - (hasExtraLine ? 1 : 0);

  // Añade del catálogo: aprovecha la primera fila vacía y, si no hay, añade una nueva. El precio sale de la fuente única de honorarios.
  const addFromCatalog = (id: string) => {
    const entry = catalog.find((c) => c.id === id);
    if (!entry) return;
    const item = catalogFormItem(entry, lang);
    setV((p) => {
      const blank = p.items.findIndex((it) => it.description.trim() === "" && it.price.trim() === "" && (it.kind ?? "fee") === "fee");
      if (blank >= 0) return { ...p, items: p.items.map((it, j) => (j === blank ? item : it)) };
      return p.items.length >= maxItems ? p : { ...p, items: [...p.items, item] };
    });
    setCatalogNote(
      entry.cents === null
        ? `«${entry.label[lang]}» es un servicio a presupuesto: escribe el importe.`
        : entry.approximate
          ? `«${entry.label[lang]}»: precio publicado ${entry.priceText.es}. Se ha puesto el importe base; ajústalo al caso.`
          : `«${entry.label[lang]}»: precio publicado ${entry.priceText.es}.`,
    );
  };
  const catalogOptions = catalog.map((c) => ({
    value: c.id,
    label: c.label[lang],
    description: `${AREA_LABEL[c.area] ?? c.area} · ${c.priceText.es}`,
  }));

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

  const recurringInterval = v.billing_interval === "month" || v.billing_interval === "quarter";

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
            onChange={changeInterval}
            options={INTERVALS.map(([value, label, recurring]) => ({
              value,
              label: `${label}${recurring && !recurringOpen ? " (cerrada por ahora)" : ""}`,
              disabled: recurring && !recurringOpen && v.billing_interval !== value,
            }))}
          />
          <PremiumSelect
            name="offer_lang"
            label="Idioma de la oferta"
            value={lang}
            onChange={(x) => set("lang", x)}
            options={[
              { value: "es", label: "Español" },
              { value: "en", label: "Inglés" },
            ]}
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
        <p className="text-ink-500 mt-3 text-xs">
          El idioma elige los textos del catálogo y los de la línea de descuento o de precio de entrada. No traduce lo que ya has escrito.
        </p>
        {!recurringOpen ? (
          <p className="text-ink-500 mt-3 text-xs">
            Las cuotas recurrentes están cerradas hasta que el portal de Stripe impida al cliente cancelarlas por su cuenta (unidad PLANUI): hoy solo se pueden ofrecer pagos únicos.
          </p>
        ) : null}
      </Panel>

      <Panel
        title="Partidas"
        description="Importes en euros sin IVA (por ejemplo 900 o 1.234,50). Los honorarios de ECC se cobran al pagar. Los suplidos (notaría, registro, certificado de la FNMT…) son gastos de terceros: se enseñan aparte y sin IVA, y se facturan al coste fuera de esta oferta."
      >
        <div className="mb-4 grid gap-1">
          <PremiumSelect
            label="Añadir del catálogo"
            value=""
            onChange={addFromCatalog}
            options={catalogOptions}
            placeholder="Elegir un servicio con su precio publicado…"
            disabled={rowsFull}
            hint="Pone el servicio con el precio vigente de la lista de honorarios. Sigue siendo editable."
          />
          <p className="text-ink-500 text-xs" role="status" aria-live="polite">
            {catalogNote ?? ""}
          </p>
        </div>
        {hasUnfilledPlaceholder(...v.items.map((it) => it.description)) ? (
          <p className="border-sand-300 mb-4 border bg-white p-3 text-sm">
            {"Hay partidas con un hueco entre llaves, como «{{precio}}»: pon el importe y borra el hueco de la descripción, o quita la partida. La oferta no se guarda con huecos sin completar."}
          </p>
        ) : null}
        <ul className="grid gap-3" aria-label="Partidas de la oferta">
          {v.items.map((it, i) => {
            const bad = badField(i);
            const errId = `partida-${i + 1}-error`;
            const invalid = (f: ItemField) => (bad === f ? true : undefined);
            const suplido = (it.kind ?? "fee") === "suplido";
            return (
              <li key={i} className="border-sand-300 grid grid-cols-[11rem_minmax(0,1fr)_5.5rem_11.5rem_auto] items-end gap-2 border-b pb-3 max-lg:grid-cols-[5.5rem_minmax(0,1fr)_auto] last:border-b-0 last:pb-0">
                <PremiumSelect
                  name="item_kind"
                  label={`Tipo de la partida ${i + 1}`}
                  hideLabel
                  compact
                  className="max-lg:col-span-3"
                  value={it.kind ?? "fee"}
                  onChange={(x) => setItem(i, { kind: x === "suplido" ? "suplido" : "fee" })}
                  options={[
                    { value: "fee", label: "Honorario de ECC" },
                    { value: "suplido", label: "Suplido (terceros)" },
                  ]}
                />
                <FilterField label={`${suplido ? "Descripción del suplido" : "Descripción de la partida"} ${i + 1}`} className="max-lg:col-span-3">
                  <input name="item_description" maxLength={200} autoComplete="off" value={it.description} aria-invalid={invalid("description")} aria-describedby={bad === "description" ? errId : undefined} onChange={(e) => setItem(i, { description: e.target.value })} className={`${inputClass}`} />
                </FilterField>
                <FilterField label="Cantidad">
                  <input name="item_quantity" inputMode="numeric" maxLength={3} autoComplete="off" value={it.quantity} aria-invalid={invalid("quantity")} aria-describedby={bad === "quantity" ? errId : undefined} onChange={(e) => setItem(i, { quantity: e.target.value })} className={`${inputClass} tabular-nums`} />
                </FilterField>
                <FilterField label={suplido ? "Importe estimado (€, sin IVA)" : "Importe unitario (€, sin IVA)"}>
                  <input name="item_price" inputMode="decimal" maxLength={20} autoComplete="off" placeholder="0,00" value={it.price} aria-invalid={invalid("price")} aria-describedby={bad === "price" ? errId : undefined} onChange={(e) => setItem(i, { price: e.target.value })} className={`${inputClass} text-right tabular-nums`} />
                </FilterField>
                {/* Con una sola partida no hay nada que quitar: el botón no aparece (en vez de quedar desactivado sin explicación). */}
                {v.items.length > 1 ? (
                  <button type="button" onClick={() => setV((p) => ({ ...p, items: p.items.filter((_, j) => j !== i) }))} className="adm-btn adm-btn-danger">
                    Quitar<span className="sr-only"> la partida {i + 1}</span>
                  </button>
                ) : null}
                {suplido ? <p className="text-ink-500 col-span-full text-xs">Informativo: no suma al importe que se cobra ni lleva el IVA de ECC. Se factura aparte, al coste, con justificante.</p> : null}
                {bad ? (
                  <p id={errId} className="text-danger-700 col-span-full text-xs font-semibold">
                    {ROW_ERROR[bad]}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" disabled={rowsFull} onClick={() => setV((p) => ({ ...p, items: [...p.items, emptyOfferItem()] }))} className={buttonSecondary}>
            Añadir partida
          </button>
          <button type="button" disabled={rowsFull} onClick={() => setV((p) => ({ ...p, items: [...p.items, emptyOfferItem("suplido")] }))} className={buttonSecondary}>
            Añadir suplido
          </button>
          {preview.incomplete > 0 ? <span className="text-warning-700 text-xs">{preview.incomplete === 1 ? "1 partida sin completar" : `${preview.incomplete} partidas sin completar`}</span> : null}
        </div>
      </Panel>

      <Panel
        title={recurringInterval ? "Precio reducido de entrada" : "Descuento del paquete"}
        description={
          recurringInterval
            ? "Opcional, por cliente: un precio menor durante los primeros periodos y después la cuota normal. Solo lo ve quien recibe esta oferta."
            : v.billing_interval === "one_off"
              ? "Opcional: un descuento sobre los honorarios de ECC. Nunca se aplica a los suplidos."
              : "Las cuotas anuales no tienen precio de entrada ni descuento de paquete."
        }
      >
        {v.billing_interval === "one_off" ? (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] items-end gap-3">
            <PremiumSelect
              name="discount_mode"
              label="Tipo de descuento"
              value={v.discount_mode}
              onChange={(x) => set("discount_mode", x)}
              options={[
                { value: "", label: "Sin descuento" },
                { value: "percent", label: "Porcentaje de los honorarios" },
                { value: "fixed", label: "Importe fijo (€)" },
              ]}
            />
            <FilterField label={v.discount_mode === "percent" ? "Porcentaje (por ejemplo 10 o 12,5)" : "Importe del descuento (€, sin IVA)"}>
              <input name="discount_value" inputMode="decimal" maxLength={20} autoComplete="off" disabled={v.discount_mode === ""} value={v.discount_value} onChange={(e) => set("discount_value", e.target.value)} className={`${inputClass} tabular-nums`} />
            </FilterField>
            <FilterField label="Texto de la línea (opcional)">
              <input name="discount_label" maxLength={200} autoComplete="off" disabled={v.discount_mode === ""} placeholder={lang === "es" ? "Descuento del paquete" : "Package discount"} value={v.discount_label} onChange={(e) => set("discount_label", e.target.value)} className={inputClass} />
            </FilterField>
            {preview.discountInvalid ? (
              <p aria-live="polite" className="text-danger-700 text-xs font-semibold sm:col-span-full">
                El descuento no es válido todavía: debe ser mayor que cero y menor que los honorarios.
              </p>
            ) : null}
          </div>
        ) : recurringInterval ? (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] items-end gap-3">
            <FilterField label={`Cuota reducida (€ ${v.billing_interval === "month" ? "al mes" : "al trimestre"}, sin IVA)`}>
              <input name="intro_price" inputMode="decimal" maxLength={20} autoComplete="off" placeholder="0,00" value={v.intro_price} onChange={(e) => set("intro_price", e.target.value)} className={`${inputClass} text-right tabular-nums`} />
            </FilterField>
            <FilterField label={`Durante cuántos ${v.billing_interval === "month" ? "meses (1 a 12)" : "trimestres (1 a 4)"}`}>
              <input name="intro_periods" inputMode="numeric" maxLength={2} autoComplete="off" value={v.intro_periods} onChange={(e) => set("intro_periods", e.target.value)} className={`${inputClass} tabular-nums`} />
            </FilterField>
            <p className="text-ink-500 text-xs sm:col-span-full">La cuota normal es la suma de los honorarios de arriba. Se aplica con un cupón de Stripe que dura esos meses (un trimestre cuenta como tres) y no se muestra en ninguna página pública.</p>
            {preview.introInvalid ? (
              <p aria-live="polite" className="text-danger-700 text-xs font-semibold sm:col-span-full">
                El precio de entrada no es válido todavía: indica un importe menor que la cuota normal y un número de periodos dentro del límite.
              </p>
            ) : null}
          </div>
        ) : null}
      </Panel>

      <Panel title="Resumen de importes" description="Lo que verá el cliente, calculado con las partidas de arriba (euros, sin coma flotante).">
        {/* Pago único y cuota se cuentan por separado: una cuota es un importe periódico y los suplidos se pagan una sola vez, así que no se suman. */}
        <dl className="grid max-w-xl gap-y-1.5 text-sm" aria-live="polite">
          {recurringInterval ? (
            <>
              <Row label={`Cuota normal ${perPeriod(v.billing_interval, "es")} (honorarios, sin IVA)`} value={formatCents(t.netFeesCents)} />
              {t.intro ? <Row label={`Cuota reducida de entrada ${perPeriod(v.billing_interval, "es")} (sin IVA)`} value={formatCents(t.firstFeesCents)} /> : null}
              <Row label={`IVA 21 % orientativo sobre la primera cuota`} value={formatCents(t.vatCents)} />
              <Row label="A pagar al aceptar (primera cuota con IVA)" value={formatCents(t.dueNowCents)} strong />
            </>
          ) : (
            <>
              <Row label="Honorarios de ECC" value={formatCents(t.feesCents)} />
              {t.discountCents > 0 ? <Row label="Descuento del paquete" value={minusCents(t.discountCents, "es")} /> : null}
              {t.discountCents > 0 ? <Row label="Honorarios con descuento (base)" value={formatCents(t.netFeesCents)} strong /> : null}
              <Row label="IVA 21 % sobre los honorarios (orientativo)" value={formatCents(t.vatCents)} />
              <Row label="A pagar al aceptar (honorarios + IVA)" value={formatCents(t.dueNowCents)} strong />
            </>
          )}
          {t.suplidosCents > 0 ? <Row label="Suplidos estimados (una sola vez, aparte, sin IVA de ECC)" value={formatCents(t.suplidosCents)} /> : null}
          {t.suplidosCents > 0 && !recurringInterval ? <Row label="Coste total estimado para el cliente" value={formatCents(t.grandTotalCents)} strong /> : null}
        </dl>
        {t.intro ? (
          <p className="mt-3 text-sm">
            <strong>Precio de entrada: </strong>
            {introLine(t.intro, v.billing_interval, "es")} (sin IVA).
          </p>
        ) : null}
        <p className="text-ink-500 mt-3 text-xs">{VAT_NOTE.es}</p>
        {t.suplidosCents > 0 ? <p className="text-ink-500 mt-1 text-xs">{SUPLIDOS_NOTE.es}</p> : null}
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
                {Object.entries(LIMIT_TEXT).map(([k, lt]) => (
                  <FilterField key={k} label={lt.label}>
                    <input name={`limit_${k}`} maxLength={10} autoComplete="off" placeholder={lt.placeholder} value={v.limits[k] ?? ""} onChange={(e) => setLimit(k, e.target.value)} className={inputClass} />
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

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="border-sand-300 flex items-baseline justify-between gap-4 border-b py-1 last:border-b-0">
      <dt className={strong ? "font-semibold" : "text-ink-500"}>{label}</dt>
      <dd className={`tabular-nums whitespace-nowrap ${strong ? "font-bold" : ""}`}>{value}</dd>
    </div>
  );
}
