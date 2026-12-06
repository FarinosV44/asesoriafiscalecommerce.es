"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { saveRegistration } from "@/app/(plataforma)/app/registration-actions";
import { buttonClasses } from "@/components/ui/button";
import { FormAlert, SelectField, SubmitButton, TextField } from "@/components/ui/form";
import { authCopy } from "@/content/platform/auth-copy";
import { registrationsCopy } from "@/content/platform/registrations-copy";
import { EU_ONLY_KINDS, REGISTRATION_COUNTRIES, validateRegistration, type RegistrationField, type RegistrationInput } from "@/lib/app/registration-input";
import type { PlatformLang } from "@/lib/platform-lang";
import { compareCountries, countryLabel, isEu27 } from "@/rules/countries";
import { EPR_STREAMS, REGISTRATION_KINDS, REGISTRATION_STATUSES, kindLabel, registrationStatusLabel, streamLabel, type RegistrationKind } from "@/rules/registrations";
import { RadioGroup } from "./ProfileFields";
import { AppLink } from "./ui/app-link";
import { Card } from "./ui/card";

type El = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;

/**
 * Alta y edición de un registro de la empresa (solo para member, admin y owner; la página no lo pinta para viewer y el servidor lo
 * vuelve a comprobar). Lleva `entityId` en cada guardado: el servidor lo comprueba contra la pertenencia y el rol, no se fía de la
 * cookie de empresa activa. Valida en el navegador lo mismo que el servidor (`validateRegistration`), que lo repite. El cliente solo
 * declara registros suyos o de terceros: los que lleva o representa ECC los da de alta el despacho dentro de un encargo.
 */
export function RegistrationForm({ lang, entityId, registrationId, initial }: { lang: PlatformLang; entityId: string; registrationId?: string; initial: RegistrationInput }) {
  const c = registrationsCopy(lang);
  const router = useRouter();
  const [v, setV] = useState<RegistrationInput>(initial);
  const [errors, setErrors] = useState<Partial<Record<RegistrationField, string | null>>>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const refs = useRef<Partial<Record<RegistrationField, El>>>({});
  const ref = (f: RegistrationField) => (el: El) => void (refs.current[f] = el);
  const set = (f: RegistrationField) => (x: string) => {
    setV((p) => ({ ...p, [f]: x }));
    setErrors((e) => (e[f] ? { ...e, [f]: null } : e));
  };

  const euOnly = EU_ONLY_KINDS.includes(v.kind as RegistrationKind);
  const countries = REGISTRATION_COUNTRIES.filter((code) => !euOnly || isEu27(code))
    .sort((a, b) => compareCountries(a, b, lang))
    .map((code) => ({ value: code, label: countryLabel(code, lang) }));
  const setKind = (kind: string) => {
    const onlyEu = EU_ONLY_KINDS.includes(kind as RegistrationKind);
    setV((p) => ({ ...p, kind, stream: kind === "epr" ? p.stream : "", country: onlyEu && p.country && !isEu27(p.country) ? "" : p.country }));
    setErrors((e) => ({ ...e, kind: null, stream: null, country: e.country && !onlyEu ? null : e.country }));
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFailed(null);
    const checked = validateRegistration(v);
    if (!checked.ok) {
      setErrors({ [checked.field]: c.errors[checked.code] });
      return refs.current[checked.field]?.focus();
    }
    setErrors({});
    setLoading(true);
    const r = await saveRegistration({ entityId, id: registrationId, values: v }).catch(() => null);
    setLoading(false);
    if (!r) return setFailed(authCopy(lang).server.failed);
    if (!r.ok) {
      if (r.field) {
        setErrors({ [r.field]: r.message });
        return refs.current[r.field]?.focus();
      }
      return setFailed(r.message);
    }
    router.push("/app/paises/?notice=saved");
    router.refresh();
  }

  const managed = [
    { value: "client", label: c.form.managedByOptions.client },
    { value: "third_party", label: c.form.managedByOptions.third_party },
  ];
  const reps = [
    { value: "none", label: c.form.representativeOptions.none },
    { value: "third_party", label: c.form.representativeOptions.third_party },
  ];

  return (
    <form noValidate onSubmit={submit} data-testid="registration-form" aria-label={registrationId ? c.form.editTitle : c.form.addTitle}>
      <Card id="registro" className="scroll-mt-20" title={registrationId ? c.form.editTitle : c.form.addTitle} description={c.form.lead}>
        <div className="max-w-3xl space-y-6">
          <div className="grid gap-5 sm:grid-cols-2">
            <SelectField label={c.form.kind} placeholder={c.form.kindPlaceholder} value={v.kind} onChange={setKind} options={REGISTRATION_KINDS.map((k) => ({ value: k, label: kindLabel[lang][k] }))} error={errors.kind} inputRef={ref("kind")} />
            <SelectField label={c.form.country} placeholder={c.form.countryPlaceholder} value={v.country} onChange={set("country")} options={countries} error={errors.country} hint={euOnly ? c.form.euOnlyHint : undefined} inputRef={ref("country")} />
          </div>
          {v.kind === "epr" && (
            <SelectField label={c.form.stream} placeholder={c.form.streamPlaceholder} value={v.stream} onChange={set("stream")} options={EPR_STREAMS.map((s) => ({ value: s, label: streamLabel[lang][s] }))} error={errors.stream} inputRef={ref("stream")} />
          )}
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField label={c.form.identifier} optional value={v.identifier} onChange={set("identifier")} error={errors.identifier} hint={c.form.identifierHint} maxLength={64} autoComplete="off" inputRef={ref("identifier")} />
            <SelectField label={c.form.status} value={v.status} onChange={set("status")} options={REGISTRATION_STATUSES.map((s) => ({ value: s, label: registrationStatusLabel[lang][s] }))} error={errors.status} inputRef={ref("status")} />
          </div>
          {v.status === "not_required" && (
            <TextField label={c.form.notRequiredReason} value={v.notRequiredReason} onChange={set("notRequiredReason")} error={errors.notRequiredReason} hint={c.form.notRequiredReasonHint} multiline rows={3} maxLength={300} inputRef={ref("notRequiredReason")} />
          )}
          <div>
            <div className="grid gap-5 sm:grid-cols-2">
              <TextField label={c.form.requestedOn} optional type="date" value={v.requestedOn} onChange={set("requestedOn")} error={errors.requestedOn} inputRef={ref("requestedOn")} />
              <TextField label={c.form.grantedOn} optional type="date" value={v.grantedOn} onChange={set("grantedOn")} error={errors.grantedOn} inputRef={ref("grantedOn")} />
              <TextField label={c.form.validUntil} optional type="date" value={v.validUntil} onChange={set("validUntil")} error={errors.validUntil} inputRef={ref("validUntil")} />
              <TextField label={c.form.deregisteredOn} optional type="date" value={v.deregisteredOn} onChange={set("deregisteredOn")} error={errors.deregisteredOn} inputRef={ref("deregisteredOn")} />
            </div>
            <p className="form-hint">{c.form.datesHint}</p>
          </div>
          <RadioGroup legend={c.form.managedBy} options={managed} value={v.managedBy} onChange={set("managedBy")} />
          {v.managedBy === "third_party" && <TextField label={c.form.managedByName} value={v.managedByName} onChange={set("managedByName")} error={errors.managedByName} maxLength={120} autoComplete="off" inputRef={ref("managedByName")} />}
          <RadioGroup legend={c.form.representative} options={reps} value={v.representative} onChange={set("representative")} hint={c.form.eccNote} />
          {v.representative === "third_party" && <TextField label={c.form.representativeName} value={v.representativeName} onChange={set("representativeName")} error={errors.representativeName} maxLength={160} autoComplete="off" inputRef={ref("representativeName")} />}
          <TextField label={c.form.notes} optional value={v.notes} onChange={set("notes")} error={errors.notes} hint={c.form.notesHint} multiline rows={3} maxLength={1000} inputRef={ref("notes")} />
          {failed && <FormAlert>{failed}</FormAlert>}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch">
            <div className="sm:w-64">
              <SubmitButton loading={loading} loadingLabel={c.form.saving}>
                {c.form.save}
              </SubmitButton>
            </div>
            <AppLink href="/app/paises/" className={buttonClasses({ variant: "ghost", size: "lg", className: "w-full sm:w-auto" })}>
              {c.form.cancel}
            </AppLink>
          </div>
        </div>
      </Card>
    </form>
  );
}
