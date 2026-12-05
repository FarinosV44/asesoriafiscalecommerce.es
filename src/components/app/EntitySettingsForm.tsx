"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { updateEntity } from "@/app/(plataforma)/app/entity-actions";
import { Card } from "@/components/app/ui/card";
import { FormAlert, SubmitButton, TextField } from "@/components/ui/form";
import { authCopy } from "@/content/platform/auth-copy";
import { entityCopy } from "@/content/platform/entity-copy";
import { countryName, normalizeVat, validateCompanyName, validateVat } from "@/lib/auth/company";
import { EMPTY_PROFILE_INPUT, isUntouched, profileMissing, type ProfileInput } from "@/lib/app/profile-input";
import type { PlatformLang } from "@/lib/platform-lang";
import type { ProfileLabels } from "@/server/app/compliance-profile";
import { ProfileFields, RadioGroup } from "./ProfileFields";

type Field = "legalName" | "vat";
type El = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
type Tri = "yes" | "no" | "unknown";

export interface EntitySettingsInitial {
  entityId: string;
  legalName: string;
  country: string;
  vatNumber: string | null;
  intraEu: Tri;
  intrastat: Tri;
  /** Perfil guardado y válido, o null si la empresa aún no lo ha contestado. */
  profile: ProfileInput | null;
}

/**
 * Ajustes de la empresa activa (solo owner y admin; la página no lo pinta para los demás y el servidor lo vuelve a comprobar).
 * Lleva `entityId` en cada guardado: el servidor lo comprueba contra la pertenencia, no se fía de la cookie de empresa activa. El
 * país se muestra bloqueado (la base de datos no lo deja cambiar desde aquí). Un perfil que la persona no toca no se envía.
 */
export function EntitySettingsForm({ lang, initial, labels }: { lang: PlatformLang; initial: EntitySettingsInitial; labels: ProfileLabels }) {
  const copy = authCopy(lang);
  const ec = entityCopy(lang);
  const router = useRouter();
  const [name, setName] = useState(initial.legalName);
  const [vat, setVat] = useState(initial.vatNumber ?? "");
  const [intraEu, setIntraEu] = useState<Tri>(initial.intraEu);
  const [intrastat, setIntrastat] = useState<Tri>(initial.intrastat);
  const [profile, setProfile] = useState<ProfileInput>(initial.profile ?? EMPTY_PROFILE_INPUT);
  const [profileTouched, setProfileTouched] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Field | "markets" | "products", string | null>>>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(false);
  const refs = useRef<Record<Field, El>>({ legalName: null, vat: null });
  const v = copy.validation;
  const check: Record<Field, (x: string) => string | null> = { legalName: (x) => validateCompanyName(x, v), vat: (x) => validateVat(x, v) };
  const ref = (f: Field) => (el: El) => void (refs.current[f] = el);
  const change = (f: Field, set: (x: string) => void) => (x: string) => {
    set(x);
    setSaved(false);
    if (errors[f] && !check[f](x)) setErrors((e) => ({ ...e, [f]: null }));
  };
  const blur = (f: Field, x: string) => () => x && setErrors((e) => ({ ...e, [f]: check[f](x) }));
  const touch = <T,>(set: (x: T) => void) => (x: T) => {
    set(x);
    setSaved(false);
  };
  const updateProfile = (p: ProfileInput) => {
    setProfile(p);
    setProfileTouched(true);
    setSaved(false);
    const m = profileMissing(p);
    setErrors((e) => ({ ...e, markets: e.markets && m.markets ? e.markets : null, products: e.products && m.products ? e.products : null }));
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFailed(null);
    setSaved(false);
    const found: Partial<Record<Field, string | null>> = { legalName: check.legalName(name), vat: check.vat(vat) };
    // Un perfil sin contestar y sin tocar no se envía; uno contestado (o editado) debe estar completo.
    const sendProfile = profileTouched || !isUntouched(profile);
    const missing = sendProfile ? profileMissing(profile) : { markets: false, products: false };
    setErrors({ ...found, markets: missing.markets ? ec.profile.marketsRequired : null, products: missing.products ? ec.profile.productsRequired : null });
    const first = (["legalName", "vat"] as const).find((f) => found[f]);
    if (first) return refs.current[first]?.focus();
    if (missing.markets || missing.products) return;
    setLoading(true);
    const r = await updateEntity({ entityId: initial.entityId, legalName: name.trim(), vatNumber: normalizeVat(vat), intraEu, intrastat, profile: sendProfile ? profile : null }).catch(() => ({ ok: false as const, code: "failed" as const, message: copy.server.failed, field: undefined }));
    setLoading(false);
    if (!r.ok) {
      if (r.field === "legalName" || r.field === "vat") {
        setErrors({ [r.field]: r.message });
        return refs.current[r.field]?.focus();
      }
      return setFailed(r.message);
    }
    setProfileTouched(false);
    setSaved(true);
    router.refresh();
  }

  const triOptions = [
    { value: "yes", label: ec.intra.yes },
    { value: "no", label: ec.intra.no },
    { value: "unknown", label: ec.intra.unknown },
  ];

  return (
    <form className="space-y-6" noValidate onSubmit={submit} data-testid="entity-settings-form">
      <Card id="datos" title={ec.settings.cardTitle}>
        <div className="max-w-xl space-y-5">
          <TextField label={ec.form.legalName} autoComplete="organization" value={name} onChange={change("legalName", setName)} onBlur={blur("legalName", name)} error={errors.legalName} hint={ec.form.legalNameHint} maxLength={160} inputRef={ref("legalName")} />
          <div>
            <p className="form-label">{ec.form.country}</p>
            <p className="font-semibold" data-testid="entity-country">
              {countryName(initial.country, lang)}
            </p>
            <p className="form-hint">{ec.form.countryLocked}</p>
          </div>
          <TextField label={ec.form.vat} optional value={vat} onChange={change("vat", setVat)} onBlur={blur("vat", vat)} error={errors.vat} hint={ec.form.vatHint} maxLength={60} inputRef={ref("vat")} />
        </div>
      </Card>
      <Card id="perfil" title={ec.settings.profileCardTitle} description={initial.profile ? ec.profile.editIntro : ec.profile.lead}>
        <ProfileFields labels={labels} value={profile} onChange={updateProfile} errors={{ markets: errors.markets, products: errors.products }} />
      </Card>
      <Card id="intracomunitarias" title={ec.settings.intraCardTitle} description={ec.intra.lead}>
        <div className="space-y-6">
          <RadioGroup legend={ec.intra.intraLegend} options={triOptions} value={intraEu} onChange={touch((x: string) => setIntraEu(x as Tri))} />
          <RadioGroup legend={ec.intra.intrastatLegend} options={triOptions} value={intrastat} onChange={touch((x: string) => setIntrastat(x as Tri))} hint={ec.intra.intrastatHint} />
        </div>
      </Card>
      {failed && <FormAlert>{failed}</FormAlert>}
      {saved && (
        <p role="status" className="border-success-700/30 bg-success-50 text-success-700 rounded-card border p-3.5 font-medium" data-testid="entity-saved">
          {ec.settings.saved}
        </p>
      )}
      <div className="sm:max-w-xs">
        <SubmitButton loading={loading} loadingLabel={ec.form.saving}>
          {ec.form.save}
        </SubmitButton>
      </div>
    </form>
  );
}
