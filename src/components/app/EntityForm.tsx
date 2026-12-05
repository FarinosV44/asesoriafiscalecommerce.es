"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { createEntity } from "@/app/(plataforma)/app/entity-actions";
import { Alert } from "@/components/app/ui/alert";
import { AppLink } from "@/components/app/ui/app-link";
import { buttonClasses } from "@/components/ui/button";
import { CheckField, FormAlert, SelectField, SubmitButton, TextField } from "@/components/ui/form";
import { authCopy } from "@/content/platform/auth-copy";
import { entityCopy } from "@/content/platform/entity-copy";
import { countryOptions, normalizeVat, validateCompanyName, validateCountry, validateVat } from "@/lib/auth/company";
import { EMPTY_PROFILE_INPUT, profileMissing, type ProfileInput } from "@/lib/app/profile-input";
import type { PlatformLang } from "@/lib/platform-lang";
import type { ProfileLabels } from "@/server/app/compliance-profile";
import { ProfileFields } from "./ProfileFields";

type Field = "legalName" | "country" | "vat";
type El = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;

export interface EntityInitial {
  legalName: string | null;
  country: string | null;
  vatNumber: string | null;
}

/**
 * Alta de una empresa: razón social, país de establecimiento, NIF-IVA (opcional) y las seis preguntas del perfil de cumplimiento,
 * que se pueden saltar. Es el formulario de la incorporación (`/app/bienvenida/`, primera empresa) y de «Añadir una empresa»
 * (`/app/equipo/nueva/`). Se valida aquí y el servidor vuelve a validar. Si el plan no admite más empresas, ofrece ver los planes
 * en lugar de un error genérico. Al crear, la empresa pasa a ser la activa y se sigue a `next`.
 */
export function EntityForm({ lang, mode, next = "/app/", initial, labels, plansHref }: { lang: PlatformLang; mode: "onboarding" | "add"; next?: string; initial: EntityInitial; labels: ProfileLabels; plansHref: string }) {
  const copy = authCopy(lang);
  const ec = entityCopy(lang);
  const router = useRouter();
  const [name, setName] = useState(initial.legalName ?? "");
  const [country, setCountry] = useState(initial.country ?? "");
  const [vat, setVat] = useState(initial.vatNumber ?? "");
  const [skip, setSkip] = useState(false);
  const [profile, setProfile] = useState<ProfileInput>(EMPTY_PROFILE_INPUT);
  const [errors, setErrors] = useState<Partial<Record<Field | "markets" | "products", string | null>>>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [limit, setLimit] = useState(false);
  const [partial, setPartial] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const refs = useRef<Record<Field, El>>({ legalName: null, country: null, vat: null });
  const countries = useMemo(() => countryOptions(lang), [lang]);
  const v = copy.validation;
  const check: Record<Field, (x: string) => string | null> = {
    legalName: (x) => validateCompanyName(x, v),
    country: (x) => validateCountry(x, v),
    vat: (x) => validateVat(x, v),
  };
  const ref = (f: Field) => (el: El) => void (refs.current[f] = el);
  const change = (f: Field, set: (x: string) => void) => (x: string) => {
    set(x);
    if (errors[f] && !check[f](x)) setErrors((e) => ({ ...e, [f]: null }));
  };
  const blur = (f: Field, x: string) => () => x && setErrors((e) => ({ ...e, [f]: check[f](x) }));
  const updateProfile = (p: ProfileInput) => {
    setProfile(p);
    const m = profileMissing(p);
    setErrors((e) => ({ ...e, markets: e.markets && m.markets ? e.markets : null, products: e.products && m.products ? e.products : null }));
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFailed(null);
    setLimit(false);
    const found: Partial<Record<Field, string | null>> = { legalName: check.legalName(name), country: check.country(country), vat: check.vat(vat) };
    const missing = skip ? { markets: false, products: false } : profileMissing(profile);
    setErrors({ ...found, markets: missing.markets ? ec.profile.marketsRequired : null, products: missing.products ? ec.profile.productsRequired : null });
    const first = (["legalName", "country", "vat"] as const).find((f) => found[f]);
    if (first) return refs.current[first]?.focus();
    if (missing.markets || missing.products) return;
    setLoading(true);
    const r = await createEntity({ legalName: name.trim(), country, vatNumber: normalizeVat(vat), profile: skip ? null : profile }).catch(() => ({ ok: false as const, code: "failed" as const, message: copy.server.failed, field: undefined }));
    setLoading(false);
    if (!r.ok) {
      if (r.code === "plan_limit") return setLimit(true);
      if (r.field === "legalName" || r.field === "country" || r.field === "vat") {
        setErrors({ [r.field]: r.message });
        return refs.current[r.field]?.focus();
      }
      return setFailed(r.message);
    }
    if (r.profileMessage) return setPartial(r.profileMessage);
    router.replace(mode === "onboarding" ? next : "/app/");
    router.refresh();
  }

  if (partial) {
    return (
      <div className="max-w-xl space-y-4" data-testid="entity-created-partial">
        <Alert tone="warn">{partial}</Alert>
        <AppLink href={mode === "onboarding" ? next : "/app/"} className={buttonClasses({ className: "w-full sm:w-auto" })}>
          {ec.form.continue}
        </AppLink>
      </div>
    );
  }

  return (
    <form className="max-w-2xl space-y-6" noValidate onSubmit={submit} data-testid={`entity-form-${mode}`}>
      <div className="space-y-5">
        <TextField label={ec.form.legalName} autoComplete="organization" value={name} onChange={change("legalName", setName)} onBlur={blur("legalName", name)} error={errors.legalName} hint={ec.form.legalNameHint} maxLength={160} inputRef={ref("legalName")} />
        <SelectField label={ec.form.country} placeholder={copy.fields.countryPlaceholder} value={country} onChange={change("country", setCountry)} onBlur={blur("country", country)} options={countries} inputRef={(el) => void (refs.current.country = el)} error={errors.country} />
        <TextField label={ec.form.vat} optional value={vat} onChange={change("vat", setVat)} onBlur={blur("vat", vat)} error={errors.vat} hint={ec.form.vatHint} maxLength={60} inputRef={ref("vat")} />
      </div>
      <div className="border-sand-300 space-y-5 border-t pt-6">
        <div>
          <h2 className="text-lg font-semibold">{ec.profile.title}</h2>
          <p className="text-ink-700 mt-1">{ec.profile.lead}</p>
        </div>
        <CheckField
          label={
            <>
              <span className="font-semibold">{ec.profile.skipTitle}</span>
              <span className="text-ink-700 block text-sm">{ec.profile.skipHint}</span>
            </>
          }
          checked={skip}
          onChange={setSkip}
        />
        {!skip && <ProfileFields labels={labels} value={profile} onChange={updateProfile} errors={{ markets: errors.markets, products: errors.products }} />}
      </div>
      {limit && (
        <Alert tone="warn" title={ec.add.limitTitle} testId="entity-plan-limit">
          <p>{ec.add.limitText}</p>
          <p className="mt-3">
            <AppLink href={plansHref} className={buttonClasses({ variant: "secondary", className: "w-full sm:w-auto" })}>
              {ec.add.limitCta}
            </AppLink>
          </p>
        </Alert>
      )}
      {failed && <FormAlert>{failed}</FormAlert>}
      <div className="flex flex-col gap-3 sm:max-w-md">
        <SubmitButton loading={loading} loadingLabel={ec.form.saving}>
          {mode === "onboarding" ? ec.onboarding.submit : ec.onboarding.submitAdd}
        </SubmitButton>
        {mode === "add" && (
          <AppLink href="/app/equipo/" className={buttonClasses({ variant: "ghost", size: "lg", className: "w-full" })}>
            {ec.form.cancel}
          </AppLink>
        )}
      </div>
    </form>
  );
}
