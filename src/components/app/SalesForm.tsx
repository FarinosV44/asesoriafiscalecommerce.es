"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { saveSale } from "@/app/(plataforma)/app/sales-actions";
import { buttonClasses } from "@/components/ui/button";
import { FormAlert, SubmitButton, TextField } from "@/components/ui/form";
import { authCopy } from "@/content/platform/auth-copy";
import { salesCopy } from "@/content/platform/sales-copy";
import { ANNUAL, validateSale, type SaleField, type SaleInput } from "@/lib/app/sales-input";
import { monthName } from "@/lib/app/sales-format";
import type { PlatformLang } from "@/lib/platform-lang";
import { compareCountries, countryLabel, EU27, normaliseCountry } from "@/rules/countries";
import { AppLink } from "./ui/app-link";
import { PremiumSelect } from "./ui/premium-select";
import { Card } from "./ui/card";

type El = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
/** Ids de los selectores (botones combobox): sin `inputRef`, el foco al fallar la validación va por id. */
const SELECT_IDS = { year: "sales-year-select", month: "sales-month-select", country: "sales-country-select" } as const;
const focusField = (f: SaleField, refs: Partial<Record<SaleField, El>>) => (f === "amount" ? refs.amount : document.getElementById(SELECT_IDS[f as "year" | "month" | "country"]))?.focus();

/**
 * Alta y edición manual de una entrada de ventas (solo para member, admin y owner; la página no lo pinta para viewer y el servidor lo
 * vuelve a comprobar). Lleva `entityId` en cada guardado: el servidor lo comprueba contra la pertenencia y el rol, no se fía de la
 * cookie de empresa activa. Valida en el navegador lo mismo que el servidor (`validateSale`), que lo repite con el país de la empresa y
 * el día de hoy en Madrid. Con `saleId` edita esa entrada; sin él, crea una.
 */
export function SalesForm({ lang, entityId, saleId, initial, today, ownCountry, years, cancelHref }: { lang: PlatformLang; entityId: string; saleId?: string; initial: SaleInput; today: string; ownCountry: string | null; years: readonly number[]; cancelHref?: string }) {
  const c = salesCopy(lang);
  const router = useRouter();
  const [v, setV] = useState<SaleInput>(initial);
  const [errors, setErrors] = useState<Partial<Record<SaleField, string | null>>>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const refs = useRef<Partial<Record<SaleField, El>>>({});
  const ref = (f: SaleField) => (el: El) => void (refs.current[f] = el);
  const set = (f: SaleField) => (x: string) => {
    setV((p) => ({ ...p, [f]: x }));
    setErrors((e) => (e[f] ? { ...e, [f]: null } : e));
  };

  const own = ownCountry ? normaliseCountry(ownCountry) : null;
  const countries = EU27.map((x) => x.code)
    .filter((code) => code !== own)
    .sort((a, b) => compareCountries(a, b, lang))
    .map((code) => ({ value: code, label: countryLabel(code, lang) }));
  const months = [...Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: monthName(i + 1, lang) })), { value: ANNUAL, label: c.form.annualOption }];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFailed(null);
    const checked = validateSale(v, { today, ownCountry });
    if (!checked.ok) {
      setErrors({ [checked.field]: c.errors[checked.code] });
      return focusField(checked.field, refs.current);
    }
    setErrors({});
    setLoading(true);
    const r = await saveSale({ entityId, id: saleId, values: v }).catch(() => null);
    setLoading(false);
    if (!r) return setFailed(authCopy(lang).server.failed);
    if (!r.ok) {
      if (r.field) {
        setErrors({ [r.field]: r.message });
        return focusField(r.field, refs.current);
      }
      return setFailed(r.message);
    }
    router.push("/app/ventas/?notice=saved");
    router.refresh();
  }

  return (
    <form noValidate onSubmit={submit} data-testid="sales-form" aria-label={saleId ? c.form.editTitle : c.form.addTitle}>
      <Card id="anadir" className="scroll-mt-20" title={saleId ? c.form.editTitle : c.form.addTitle} description={c.form.lead}>
        <div className="flex flex-col gap-5">
          <div className="grid items-start gap-5 sm:grid-cols-2 xl:grid-cols-4">
            <PremiumSelect id={SELECT_IDS.year} testId="sales-year" label={c.form.year} value={v.year} onChange={set("year")} options={years.map((y) => ({ value: String(y), label: String(y) }))} error={errors.year} searchPlaceholder={c.form.searchPlaceholder} noResultsLabel={c.form.noResults} />
            <PremiumSelect id={SELECT_IDS.month} testId="sales-month" label={c.form.month} placeholder={c.form.monthPlaceholder} value={v.month} onChange={set("month")} options={months} error={errors.month} searchPlaceholder={c.form.searchPlaceholder} noResultsLabel={c.form.noResults} />
            <PremiumSelect id={SELECT_IDS.country} testId="sales-country" label={c.form.country} placeholder={c.form.countryPlaceholder} value={v.country} onChange={set("country")} options={countries} error={errors.country} hint={c.form.countryHint} searchPlaceholder={c.form.searchPlaceholder} noResultsLabel={c.form.noResults} />
            <TextField label={c.form.amount} value={v.amount} onChange={set("amount")} error={errors.amount} hint={c.form.amountHint} inputMode="text" autoComplete="off" maxLength={24} inputRef={ref("amount")} />
          </div>
          <p className="border-sand-300 bg-cream-100 text-ink-700 rounded-card border p-4 text-sm" data-testid="sales-mix-note">
            {c.entries.mixNote}
          </p>
          {failed && <FormAlert>{failed}</FormAlert>}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch">
            <div className="sm:w-48">
              <SubmitButton loading={loading} loadingLabel={c.form.saving}>
                {c.form.save}
              </SubmitButton>
            </div>
            {cancelHref && (
              <AppLink href={cancelHref} className={buttonClasses({ variant: "ghost", size: "lg", className: "w-full sm:w-auto" })}>
                {c.form.cancel}
              </AppLink>
            )}
          </div>
        </div>
      </Card>
    </form>
  );
}
