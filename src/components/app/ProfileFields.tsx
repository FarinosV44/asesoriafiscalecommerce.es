"use client";

import { useId } from "react";
import { CheckField } from "@/components/ui/form";
import { Icon } from "@/components/ui/icon";
import type { ProfileInput } from "@/lib/app/profile-input";
import type { ProfileLabels } from "@/server/app/compliance-profile";

type Errors = { markets?: string | null; products?: string | null };

/** Grupo de casillas con leyenda (`fieldset`): cada pregunta del perfil que admite varias respuestas. */
function CheckGroup({ legend, options, value, onChange, error, required }: { legend: string; options: ProfileLabels["markets"]; value: string[]; onChange: (v: string[]) => void; error?: string | null; required?: boolean }) {
  const errId = useId();
  return (
    <fieldset aria-describedby={error ? errId : undefined} className="min-w-0">
      <legend className="form-label">
        {legend}
        {required && <span className="sr-only"> *</span>}
      </legend>
      <div className="grid gap-x-6 sm:grid-cols-2">
        {options.map((o) => (
          <CheckField key={o.value} label={o.label} checked={value.includes(o.value)} onChange={(on) => onChange(on ? [...value, o.value] : value.filter((x) => x !== o.value))} value={o.value} />
        ))}
      </div>
      {error && (
        <p id={errId} className="form-error" role="alert">
          <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </fieldset>
  );
}

/** Pregunta de una sola respuesta (`fieldset` con botones de opción), para «sí o no» y para el tramo de venta a distancia. */
export function RadioGroup({ legend, options, value, onChange, hint, cards = false }: { legend: string; options: ProfileLabels["markets"]; value: string; onChange: (v: string) => void; hint?: string; cards?: boolean }) {
  const name = useId();
  const hintId = useId();
  return (
    <fieldset className="min-w-0" aria-describedby={hint ? hintId : undefined}>
      <legend className="form-label">{legend}</legend>
      {hint && (
        <p id={hintId} className="form-hint mb-3">
          {hint}
        </p>
      )}
      {/* `cards` (N3): cada opción es una tarjeta del mismo alto que las demás de su fila (grid con items-stretch y label h-full); la elegida
          lleva borde y aro de tinta (no solo el color del círculo) y el foco de teclado se ve en la tarjeta entera. */}
      <div className={cards ? (options.length === 3 ? "grid items-stretch gap-3 sm:grid-cols-3 lg:grid-cols-1 lg:auto-rows-fr" : "grid items-stretch gap-3 sm:grid-cols-2 lg:grid-cols-1 lg:auto-rows-fr") : options.length === 3 ? "grid gap-x-6 pt-1 sm:grid-cols-3" : "grid gap-x-6 pt-1 sm:grid-cols-2"}>
        {options.map((o) => (
          <label
            key={o.value}
            className={
              cards
                ? "rounded-card border-sand-500 bg-cream-50 has-[:checked]:border-ink-900 has-[:checked]:ring-ink-900 has-[:checked]:bg-cream-100 has-[:focus-visible]:outline-ink-900 flex h-full min-h-[44px] cursor-pointer items-center gap-3 border p-4 text-[0.95rem] has-[:checked]:ring-1 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2"
                : "flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg py-2 text-[0.95rem]"
            }
          >
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className={cards ? "accent-ink-900 size-5 shrink-0" : "accent-ink-900 mt-0.5 size-5 shrink-0"} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Las seis preguntas del evaluador integral que alimentan el estado por país (pasos `markets`, `stock`, `channels`, `volume`,
 * `products` y `brand`), con el mismo texto que la herramienta pública. Controlado: el formulario que lo contiene guarda el valor
 * y valida (al menos un país de venta y un tipo de producto); el servidor vuelve a validar con el esquema del evaluador.
 */
export function ProfileFields({ labels, value, onChange, errors = {} }: { labels: ProfileLabels; value: ProfileInput; onChange: (v: ProfileInput) => void; errors?: Errors }) {
  const set = <K extends keyof ProfileInput>(k: K, v: ProfileInput[K]) => onChange({ ...value, [k]: v });
  const yesNo = [
    { value: "yes", label: labels.yes },
    { value: "no", label: labels.no },
  ];
  const bool = (b: boolean) => (b ? "yes" : "no");
  return (
    <div className="space-y-6" data-testid="profile-fields">
      <CheckGroup legend={labels.marketsLegend} options={labels.markets} value={value.markets} onChange={(v) => set("markets", v)} error={errors.markets} required />
      <CheckGroup legend={labels.stockLegend} options={labels.markets} value={value.stockMarkets} onChange={(v) => set("stockMarkets", v)} />
      <CheckGroup legend={labels.channelsLegend} options={labels.channels} value={value.channels} onChange={(v) => set("channels", v)} />
      <RadioGroup legend={labels.volumeLegend} options={labels.crossBorder} value={value.crossBorderB2C} onChange={(v) => set("crossBorderB2C", v)} />
      <RadioGroup legend={labels.importsLegend} options={yesNo} value={bool(value.importsLowValue)} onChange={(v) => set("importsLowValue", v === "yes")} />
      <CheckGroup legend={labels.productsLegend} options={labels.products} value={value.products} onChange={(v) => set("products", v)} error={errors.products} required />
      <RadioGroup legend={labels.ownBrandLegend} options={yesNo} value={bool(value.ownBrand)} onChange={(v) => set("ownBrand", v === "yes")} />
      <RadioGroup legend={labels.outsideLegend} options={yesNo} value={bool(value.manufacturerOutsideEU)} onChange={(v) => set("manufacturerOutsideEU", v === "yes")} />
    </div>
  );
}
