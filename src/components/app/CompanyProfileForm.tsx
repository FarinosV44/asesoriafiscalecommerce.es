"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { saveCompanyProfile } from "@/app/(plataforma)/app/actions";
import { FormAlert, SelectField, SubmitButton, TextField } from "@/components/ui/form";
import { appCopy } from "@/content/platform/app-copy";
import { authCopy } from "@/content/platform/auth-copy";
import { countryOptions, normalizeVat, validateCompanyName, validateCountry, validateVat } from "@/lib/auth/company";
import type { PlatformLang } from "@/lib/platform-lang";

type Field = "company" | "country" | "vat" | "name";
type El = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;

export interface CompanyInitial {
  fullName: string | null;
  companyName: string | null;
  country: string | null;
  vatNumber: string | null;
}

/**
 * Datos de la empresa: los mismos campos y reglas que el alta (`src/lib/auth/company.ts`), en la incorporación de `/app/bienvenida/`
 * (tras entrar con Google) y en Ajustes. Se validan aquí y el servidor vuelve a validar. En la incorporación, al guardar sigue a
 * `next` (ya validado por el servidor con safeNext); en Ajustes, se queda y avisa con un `role="status"`.
 */
export function CompanyProfileForm({ lang, initial, mode, next = "/app/" }: { lang: PlatformLang; initial: CompanyInitial; mode: "onboarding" | "settings"; next?: string }) {
  const copy = authCopy(lang);
  const app = appCopy(lang);
  const router = useRouter();
  const [name, setName] = useState(initial.fullName ?? "");
  const [company, setCompany] = useState(initial.companyName ?? "");
  const [country, setCountry] = useState(initial.country ?? "");
  const [vat, setVat] = useState(initial.vatNumber ?? "");
  const [errors, setErrors] = useState<Partial<Record<Field, string | null>>>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(false);
  const refs = useRef<Record<Field, El>>({ company: null, country: null, vat: null, name: null });
  const countries = useMemo(() => countryOptions(lang), [lang]);
  const v = copy.validation;

  const check: Record<Exclude<Field, "name">, (x: string) => string | null> = {
    company: (x) => validateCompanyName(x, v),
    country: (x) => validateCountry(x, v),
    vat: (x) => validateVat(x, v),
  };
  const ref = (f: Field) => (el: El) => void (refs.current[f] = el);
  const change = (f: Field, set: (x: string) => void) => (x: string) => {
    set(x);
    setSaved(false);
    // Un error ya visible se corrige en cuanto el valor es válido, sin salir del campo.
    if (errors[f] && f !== "name" && !check[f](x)) setErrors((e) => ({ ...e, [f]: null }));
  };
  const blur = (f: Exclude<Field, "name">, x: string) => () => x && setErrors((e) => ({ ...e, [f]: check[f](x) }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFailed(null);
    setSaved(false);
    const found: Partial<Record<Field, string | null>> = { company: check.company(company), country: check.country(country), vat: check.vat(vat) };
    setErrors(found);
    const first = (["company", "country", "vat"] as const).find((f) => found[f]);
    if (first) return refs.current[first]?.focus();
    setLoading(true);
    const r = await saveCompanyProfile({ fullName: name.trim(), companyName: company.trim(), country, vatNumber: normalizeVat(vat) }).catch(() => ({ ok: false as const, message: app.company.failed, field: undefined }));
    setLoading(false);
    if (!r.ok) {
      if (r.field) {
        setErrors({ [r.field]: r.message });
        return refs.current[r.field]?.focus();
      }
      return setFailed(r.message);
    }
    if (mode === "onboarding") {
      router.replace(next);
      router.refresh();
      return;
    }
    setSaved(true);
    router.refresh();
  }

  return (
    <form className="max-w-xl space-y-5" noValidate onSubmit={submit} data-testid={`company-form-${mode}`}>
      <TextField label={copy.fields.company} autoComplete="organization" value={company} onChange={change("company", setCompany)} onBlur={blur("company", company)} error={errors.company} hint={copy.fields.companyHint} maxLength={160} inputRef={ref("company")} />
      <SelectField label={copy.fields.country} placeholder={copy.fields.countryPlaceholder} value={country} onChange={change("country", setCountry)} onBlur={blur("country", country)} options={countries} inputRef={(el) => void (refs.current.country = el)} error={errors.country} />
      <TextField label={copy.fields.vat} optional value={vat} onChange={change("vat", setVat)} onBlur={blur("vat", vat)} error={errors.vat} hint={`${copy.fields.vatHint} ${app.company.vatDeclared}`} maxLength={60} inputRef={ref("vat")} />
      {mode === "settings" && <TextField label={app.company.fullName} optional autoComplete="name" value={name} onChange={change("name", setName)} error={errors.name} hint={app.company.fullNameHint} maxLength={120} inputRef={ref("name")} />}
      {failed && <FormAlert>{failed}</FormAlert>}
      {saved && (
        <p role="status" className="border-success-700/30 bg-success-50 text-success-700 rounded-card border p-3.5 font-medium" data-testid="company-saved">
          {app.company.saved}
        </p>
      )}
      <div className="sm:max-w-xs">
        <SubmitButton loading={loading} loadingLabel={app.company.saving}>
          {mode === "onboarding" ? app.onboarding.submit : app.company.save}
        </SubmitButton>
      </div>
    </form>
  );
}
