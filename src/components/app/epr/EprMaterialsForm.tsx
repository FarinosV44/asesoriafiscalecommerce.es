"use client";

import { useRouter } from "next/navigation";
import { useId, useMemo, useRef, useState } from "react";
import { saveEprMaterials } from "@/app/(plataforma)/app/epr-actions";
import { AppLink } from "@/components/app/ui/app-link";
import { buttonClasses } from "@/components/ui/button";
import { FormAlert, SubmitButton, TextField } from "@/components/ui/form";
import { authCopy } from "@/content/platform/auth-copy";
import { eprCopy } from "@/content/platform/epr-copy";
import { ambiguousReadings, looksAmbiguous, looksNumeric, materialItems, MATERIALS, periodChoices, quantityKey, type Material, type QuantityField } from "@/lib/app/epr-input";
import { plansHref } from "@/lib/platform";
import type { PlatformLang } from "@/lib/platform-lang";

type Fields = Record<Material, QuantityField>;
type SavedQuantity = { year: number; period: string; category: string; quantity: number };

const EMPTY: Fields = Object.fromEntries(MATERIALS.map((m) => [m, { text: "" }])) as Fields;

/** Texto de un número guardado con el separador decimal del idioma. Un guardado como 1,234 se marca decimal: sin ello se leería como ambiguo. */
function savedField(n: number, lang: PlatformLang): QuantityField {
  const text = String(n).replace(".", lang === "es" ? "," : ".");
  return looksAmbiguous(text) ? { text, decimal: true } : { text };
}

/** Selector nativo sin opción vacía (año y periodo siempre tienen valor). */
function PlainSelect({ label, value, onChange, options, hint }: { label: string; value: string; onChange: (v: string) => void; options: Array<{ value: string; label: string }>; hint?: string }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="form-label">
        {label}
      </label>
      <select id={id} className="form-input" value={value} onChange={(e) => onChange(e.target.value)} aria-describedby={hint ? `${id}-hint` : undefined}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {hint && (
        <p id={`${id}-hint`} className="form-hint">
          {hint}
        </p>
      )}
    </div>
  );
}

/**
 * Kilos por material de España (envases) de un año y un periodo. Solo se pinta para owner y admin; el servidor lo vuelve a comprobar
 * (rol, plan y RLS). Al cambiar de año o periodo se rellenan las cifras ya guardadas; solo se envían las que la persona cambia, y un
 * campo vacío conserva lo guardado. Un texto como «1,234» no se adivina: se pregunta cómo leerlo y se reenvía como número.
 */
export function EprMaterialsForm({ lang, entityId, years, saved }: { lang: PlatformLang; entityId: string; years: readonly number[]; saved: readonly SavedQuantity[] }) {
  const c = eprCopy(lang);
  const router = useRouter();
  const [year, setYear] = useState(String(years[0]));
  const [period, setPeriod] = useState("Y");
  const baseline = useMemo(() => {
    const out = {} as Fields;
    for (const m of MATERIALS) {
      const hit = saved.find((s) => quantityKey(s.year, s.period, s.category) === quantityKey(Number(year), period, m));
      out[m] = hit ? savedField(hit.quantity, lang) : { text: "" };
    }
    return out;
  }, [saved, year, period, lang]);
  const [fields, setFields] = useState<Fields>(() => ({ ...EMPTY }));
  const [touched, setTouched] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Material, string>>>({});
  const [ask, setAsk] = useState<Material | null>(null);
  const [failed, setFailed] = useState<{ message: string; plan: boolean } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const refs = useRef<Partial<Record<Material, HTMLInputElement | HTMLTextAreaElement | null>>>({});

  // Lo que se enseña: lo que la persona ha escrito y, mientras no toque nada de este periodo, lo ya guardado.
  const shown: Fields = touched ? fields : baseline;
  const reset = () => {
    setTouched(false);
    setFields({ ...EMPTY });
    setErrors({});
    setAsk(null);
    setFailed(null);
    setDone(null);
  };
  const edit = (m: Material) => (text: string) => {
    setTouched(true);
    setFields((prev) => ({ ...(touched ? prev : baseline), [m]: { text } }));
    setErrors((e) => (e[m] ? { ...e, [m]: undefined } : e));
    setAsk((a) => (a === m ? null : a));
    setDone(null);
  };

  const focusField = (m: Material) => refs.current[m]?.focus();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFailed(null);
    setDone(null);
    const changed: Partial<Fields> = {};
    for (const m of MATERIALS) if (shown[m].text.trim() !== baseline[m].text.trim() && shown[m].text.trim() !== "") changed[m] = shown[m];
    const items = materialItems(changed);
    if (items.length === 0) return setFailed({ message: c.spain.nothing, plan: false });
    // Primero lo que se puede comprobar aquí: formato y ambigüedad. El servidor lo repite.
    for (const it of items) {
      const f = changed[it.category]!;
      if (!f.decimal && looksAmbiguous(f.text)) {
        setErrors({});
        setAsk(it.category);
        return focusField(it.category);
      }
      if (!f.decimal && !looksNumeric(f.text)) {
        setErrors({ [it.category]: c.errors.invalid });
        return focusField(it.category);
      }
    }
    setErrors({});
    setAsk(null);
    setLoading(true);
    const r = await saveEprMaterials({ entityId, year: Number(year), period, items }).catch(() => null);
    setLoading(false);
    if (!r) return setFailed({ message: authCopy(lang).server.failed, plan: false });
    if (!r.ok) {
      const m = MATERIALS.find((x) => x === r.field);
      if (r.ambiguous && m) {
        setAsk(m);
        return focusField(m);
      }
      if (m) {
        setErrors({ [m]: r.message });
        return focusField(m);
      }
      if (r.saved > 0) router.refresh();
      return setFailed({ message: r.message, plan: r.code === "plan" });
    }
    setDone(c.spain.savedCount(r.saved));
    router.refresh();
  }

  const askReadings = ask ? ambiguousReadings(shown[ask].text, lang) : null;
  const resolve = (decimal: boolean) => {
    if (!ask || !askReadings) return;
    const m = ask;
    setTouched(true);
    setFields({ ...shown, [m]: decimal ? { text: askReadings.decimal, decimal: true } : { text: askReadings.whole } });
    setAsk(null);
    focusField(m);
  };

  return (
    <form noValidate onSubmit={submit} data-testid="epr-materials-form" aria-label={c.spain.title}>
      <div className="max-w-3xl space-y-6">
        <div className="grid gap-5 sm:grid-cols-2">
          <PlainSelect
            label={c.spain.year}
            value={year}
            onChange={(v) => {
              setYear(v);
              reset();
            }}
            options={years.map((y) => ({ value: String(y), label: String(y) }))}
          />
          <PlainSelect
            label={c.spain.period}
            value={period}
            onChange={(v) => {
              setPeriod(v);
              reset();
            }}
            options={periodChoices(lang).map((p) => ({ value: p.value, label: p.label }))}
            hint={c.spain.periodHint}
          />
        </div>
        <fieldset className="min-w-0">
          <legend className="form-label">{c.spain.kilos}</legend>
          <p className="form-hint mb-4">{c.spain.kilosHint}</p>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {MATERIALS.map((m) => (
              <TextField
                key={m}
                label={`${c.spain.materials[m]} (${c.spain.kgSuffix})`}
                required={false}
                inputMode="decimal"
                autoComplete="off"
                maxLength={14}
                value={shown[m].text}
                onChange={edit(m)}
                error={errors[m] ?? null}
                inputRef={(el) => void (refs.current[m] = el)}
              />
            ))}
          </div>
          {ask && askReadings && (
            <div role="group" aria-label={c.spain.ambiguous.ask(shown[ask].text.trim(), askReadings.whole, askReadings.decimal)} className="border-warning-700/35 bg-warning-50 mt-4 space-y-2 rounded-card border p-3" data-testid="epr-ambiguous">
              <p role="alert" className="text-ink-900 text-sm font-medium">
                {c.spain.ambiguous.ask(shown[ask].text.trim(), askReadings.whole, askReadings.decimal)}
              </p>
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                <button type="button" className={buttonClasses({ variant: "secondary", size: "md", className: "w-full whitespace-nowrap sm:w-auto" })} onClick={() => resolve(false)}>
                  {c.spain.ambiguous.useWhole(askReadings.whole)}
                </button>
                <button type="button" className={buttonClasses({ variant: "secondary", size: "md", className: "w-full whitespace-nowrap sm:w-auto" })} onClick={() => resolve(true)}>
                  {c.spain.ambiguous.useDecimal(askReadings.decimal)}
                </button>
              </div>
            </div>
          )}
        </fieldset>
        {failed && (
          <div className="space-y-3">
            <FormAlert>{failed.message}</FormAlert>
            {failed.plan && (
              <AppLink href={plansHref(lang)} className={buttonClasses({ variant: "secondary", className: "w-full sm:w-auto" })}>
                {c.upsell.plans}
              </AppLink>
            )}
          </div>
        )}
        {done && (
          <p role="status" className="text-success-700 font-medium" data-testid="epr-saved">
            {done}
          </p>
        )}
        <div className="sm:w-64">
          <SubmitButton loading={loading} loadingLabel={c.spain.saving}>
            {c.spain.save}
          </SubmitButton>
        </div>
      </div>
    </form>
  );
}
