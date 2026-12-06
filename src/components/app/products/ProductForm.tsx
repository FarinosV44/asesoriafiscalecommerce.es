"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { saveProduct } from "@/app/(plataforma)/app/product-actions";
import { AppLink } from "@/components/app/ui/app-link";
import { Card } from "@/components/app/ui/card";
import { AppIcon } from "@/components/app/ui/icons";
import { PremiumSelect } from "@/components/app/ui/premium-select";
import { buttonClasses } from "@/components/ui/button";
import { FormAlert, SubmitButton, TextField } from "@/components/ui/form";
import { authCopy } from "@/content/platform/auth-copy";
import { productsCopy } from "@/content/platform/products-copy";
import {
  ADD_RP_REGISTRATION,
  COUNTRIES_MAX,
  PRODUCT_CATEGORY_CODES,
  TRI_VALUES,
  countryChips,
  countryOptions,
  productPayload,
  validateProductForm,
  type ProductField,
  type ProductFormValues,
  type Tri,
  type TriField,
} from "@/lib/app/product-input";
import { plansHref } from "@/lib/platform";
import type { PlatformLang } from "@/lib/platform-lang";

type El = HTMLInputElement | HTMLTextAreaElement | null;
type Errors = Partial<Record<ProductField, string | null>>;

/**
 * Tres opciones (sí, no, sin responder) como grupo de botones de radio: una sola pregunta por fila, sin lista desplegable. El grupo es un
 * `radiogroup` con la pregunta como nombre (`aria-labelledby`) y la ayuda como descripción: un `<legend>` dentro de un `<div>` no daba nombre.
 */
function TriChoice({ lang, field, label, hint, value, onChange }: { lang: PlatformLang; field: TriField; label: string; hint: string; value: Tri; onChange: (v: Tri) => void }) {
  const c = productsCopy(lang).form;
  return (
    <div
      role="radiogroup"
      aria-labelledby={`tri-${field}-label`}
      aria-describedby={hint ? `tri-${field}-hint` : undefined}
      className="min-w-0 lg:grid lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-center lg:gap-x-8"
      data-testid={`tri-${field}`}
    >
      <div className="min-w-0">
        <p id={`tri-${field}-label`} className="form-label">
          {label}
        </p>
        {hint && (
          <p id={`tri-${field}-hint`} className="form-hint">
            {hint}
          </p>
        )}
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2 lg:mt-0">
        {TRI_VALUES.map((v) => (
          <label
            key={v}
            className="border-sand-500 bg-cream-50 text-ink-900 has-[:checked]:border-ink-900 has-[:checked]:bg-ink-900 has-[:checked]:text-cream-50 has-[:focus-visible]:ring-ink-900 hover:bg-cream-200 has-[:checked]:hover:bg-ink-900 relative flex min-h-11 cursor-pointer items-center justify-center rounded-lg border px-2 py-2 text-center text-sm leading-tight font-medium has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-offset-2"
          >
            <input type="radio" name={`${field}`} value={v} checked={value === v} onChange={() => onChange(v)} className="sr-only" />
            {c.tri[v]}
          </label>
        ))}
      </div>
    </div>
  );
}

function Section({ id, title, lead, children }: { id: string; title: string; lead: string; children: ReactNode }) {
  return (
    <Card id={id} title={title} description={lead} testId={`product-form-${id}`}>
      <div className="space-y-6">{children}</div>
    </Card>
  );
}

/**
 * Alta y edición de un producto (solo owner y admin; la página no se sirve a nadie más y el servidor lo vuelve a comprobar). Lleva
 * `entityId` en cada guardado: el servidor lo comprueba contra la pertenencia, el rol y el plan, no se fía de la cookie de empresa activa.
 * Valida en el navegador lo mismo que el servidor (`validateProductForm`), que lo repite. Un solo envío por formulario (botón
 * deshabilitado mientras guarda): crear sin SKU no es idempotente. Todos los selectores son `PremiumSelect`.
 */
export function ProductForm({
  lang,
  entityId,
  productId,
  initial,
  rpOptions,
}: {
  lang: PlatformLang;
  entityId: string;
  productId?: string;
  initial: ProductFormValues;
  rpOptions: ReadonlyArray<{ value: string; label: string }>;
}) {
  const c = productsCopy(lang);
  const f = c.form;
  const router = useRouter();
  const [v, setV] = useState<ProductFormValues>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [failed, setFailed] = useState<{ message: string; plan: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  const refs = useRef<Partial<Record<ProductField, El>>>({});
  const ref = (k: ProductField) => (el: El) => void (refs.current[k] = el);
  const set = <K extends keyof ProductFormValues>(k: K, x: ProductFormValues[K]) => {
    setV((p) => ({ ...p, [k]: x }));
    setErrors((e) => (e[k as ProductField] ? { ...e, [k]: null } : e));
  };
  const focus = (field: string) => {
    const direct = refs.current[field as ProductField];
    if (direct) return direct.focus();
    document.getElementById(`product-${field}`)?.focus();
  };

  const chips = countryChips(v.countries, lang);
  const select = f.choose;
  const rpEnabled = v.has_eu_responsible_person === "yes";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFailed(null);
    const checked = validateProductForm(v);
    if (!checked.ok) {
      setErrors({ [checked.field]: c.errors.fields[checked.code] });
      return focus(checked.field);
    }
    setErrors({});
    setLoading(true);
    const r = await saveProduct({ entityId, ...(productId ? { id: productId } : {}), values: productPayload(v) }).catch(() => null);
    // `loading` solo se apaga si falla: con éxito el botón sigue deshabilitado mientras dura la navegación (evita un segundo alta con doble clic).
    if (!r) {
      setLoading(false);
      return setFailed({ message: authCopy(lang).server.failed, plan: false });
    }
    if (!r.ok) {
      setLoading(false);
      if (r.field) {
        setErrors({ [r.field]: r.message });
        return focus(r.field);
      }
      return setFailed({ message: r.message, plan: r.code === "plan" });
    }
    router.push("/app/productos/?notice=saved");
    router.refresh();
  }

  return (
    <form noValidate onSubmit={submit} data-testid="product-form" aria-label={productId ? c.meta.editTitle : c.meta.newTitle}>
      <div className="max-w-4xl space-y-6">
        <Section id="producto" title={f.sections.product.title} lead={f.sections.product.lead}>
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField label={f.name} value={v.name} onChange={(x) => set("name", x)} error={errors.name} maxLength={200} autoComplete="off" inputRef={ref("name")} />
            <TextField label={f.sku} value={v.sku} onChange={(x) => set("sku", x)} error={errors.sku} hint={f.skuHint} optional maxLength={100} autoComplete="off" inputRef={ref("sku")} />
          </div>
          <PremiumSelect
            id="product-category"
            label={f.category}
            value={v.category}
            onChange={(x) => set("category", x)}
            options={PRODUCT_CATEGORY_CODES.map((code) => ({ value: code, label: f.categories[code] }))}
            hint={f.categoryHint}
            error={errors.category}
            placeholder={select.placeholder}
            searchPlaceholder={select.searchPlaceholder}
            noResultsLabel={select.noResults}
            testId="product-category"
          />
          <div className="space-y-3">
            <PremiumSelect
              id="product-countries"
              label={f.countries}
              value=""
              onChange={(code) => {
                if (code && v.countries.length < COUNTRIES_MAX) set("countries", [...v.countries, code]);
              }}
              options={countryOptions(lang, v.countries)}
              hint={f.countriesHint}
              error={errors.countries}
              placeholder={f.countriesAdd}
              searchPlaceholder={select.searchPlaceholder}
              noResultsLabel={select.noResults}
              disabled={v.countries.length >= COUNTRIES_MAX}
              testId="product-countries"
            />
            {chips.length === 0 ? (
              <p className="text-ink-500 text-sm" data-testid="product-countries-none">
                {f.countriesNone}
              </p>
            ) : (
              <ul aria-label={f.countryList} className="flex flex-wrap gap-2" data-testid="product-country-list">
                {chips.map((k) => (
                  <li key={k.code}>
                    <button
                      type="button"
                      className="border-sand-500 bg-cream-100 text-ink-900 hover:bg-cream-200 focus-visible:outline-coral-600 inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-pill border py-1 pr-2.5 pl-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2"
                      aria-label={f.countryRemove(k.label)}
                      onClick={() => {
                        set(
                          "countries",
                          v.countries.filter((x) => x !== k.code),
                        );
                        document.getElementById("product-countries")?.focus();
                      }}
                    >
                      <span className="wrap-anywhere">{k.label}</span>
                      <AppIcon name="close" className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Section>

        <Section id="operador" title={f.sections.operator.title} lead={f.sections.operator.lead}>
          {(["own_brand", "manufacturer_in_eu", "has_eu_responsible_person"] as const).map((k) => (
            <TriChoice key={k} lang={lang} field={k} label={f.questions[k].label} hint={f.questions[k].hint} value={v[k]} onChange={(x) => set(k, x)} />
          ))}
          <div>
            {rpOptions.length === 0 ? (
              <div className="space-y-2" data-testid="product-rp-none">
                <p className="form-label">{f.registration}</p>
                <p className="text-ink-700 text-sm">{f.registrationNoneYet}</p>
                <AppLink href={ADD_RP_REGISTRATION} className={buttonClasses({ variant: "ghost", size: "md", className: "w-full sm:w-auto" })}>
                  {f.registrationAdd}
                </AppLink>
              </div>
            ) : (
              <PremiumSelect
                id="product-rp_registration"
                label={f.registration}
                value={rpEnabled ? v.rp_registration : ""}
                onChange={(x) => set("rp_registration", x)}
                options={[{ value: "", label: f.registrationNone }, ...rpOptions]}
                hint={rpEnabled ? f.registrationHint : f.registrationOnlyYes}
                error={errors.rp_registration}
                placeholder={f.registrationNone}
                searchPlaceholder={select.searchPlaceholder}
                noResultsLabel={select.noResults}
                disabled={!rpEnabled}
                testId="product-rp"
              />
            )}
          </div>
        </Section>

        <Section id="puntos" title={f.sections.points.title} lead={f.sections.points.lead}>
          {(["manufacturer_identified", "safety_information", "traceability", "technical_documentation", "listing_information"] as const).map((k) => (
            <TriChoice key={k} lang={lang} field={k} label={f.questions[k].label} hint={f.questions[k].hint} value={v[k]} onChange={(x) => set(k, x)} />
          ))}
        </Section>

        <Section id="notas" title={f.sections.notes.title} lead={f.sections.notes.lead}>
          <TextField label={f.notes} value={v.notes} onChange={(x) => set("notes", x)} error={errors.notes} hint={f.notesHint} optional multiline rows={4} maxLength={1200} inputRef={ref("notes")} />
        </Section>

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
        <div className="flex flex-col gap-3 sm:flex-row">
          <SubmitButton loading={loading} loadingLabel={f.saving} className="w-full sm:w-64">
            {productId ? f.save : f.saveCreate}
          </SubmitButton>
          <AppLink href="/app/productos/" className={buttonClasses({ variant: "ghost", size: "lg", className: "w-full sm:w-auto" })}>
            {f.cancel}
          </AppLink>
        </div>
      </div>
    </form>
  );
}
