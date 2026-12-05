"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { signUpWithEmail } from "@/app/(plataforma)/(acceso)/registro/actions";
import { AUTH_LINK } from "@/components/auth/AuthShell";
import { DataProtectionNotice } from "@/components/auth/DataProtectionNotice";
import { GoogleButton, OrDivider } from "@/components/auth/GoogleButton";
import { BusinessDeclarationCheck, TermsOfUseCheck } from "@/components/auth/ContractAcceptance";
import { TermsAcceptance } from "@/components/auth/TermsAcceptance";
import { VerifyEmailScreen, type ResendResult } from "@/components/auth/VerifyEmailScreen";
import { FormAlert, SelectField, SubmitButton, TextField } from "@/components/ui/form";
import { Icon } from "@/components/ui/icon";
import { authCopy } from "@/content/platform/auth-copy";
import { PRIVACY_POLICY_VERSION, TERMS_VERSION } from "@/content/site";
import { countryOptions, normalizeVat, validateCompanyName, validateCountry, validateVat } from "@/lib/auth/company";
import { translateAuthError } from "@/lib/auth/errors";
import { authErrorMessage, callbackUrl, startGoogleSignIn } from "@/lib/auth/google";
import { SIGNUP_DEFAULT_NEXT } from "@/lib/auth/next";
import { PASSWORD_MIN, validateCurrentPassword, validateEmail, validateNewPassword } from "@/lib/auth/validate";
import { needsMfaChallenge } from "@/lib/mfa";
import { mfaChallengeUrl } from "@/lib/mfa-gate";
import type { PlatformLang } from "@/lib/platform-lang";
import { safeNext } from "@/lib/safe-next";
import { createBrowserSupabase } from "@/lib/supabase/browser";

type Field = "email" | "password" | "consent" | "terms" | "business" | "company" | "country" | "vat";
type Errors = Partial<Record<Field, string | null>>;
type FieldEl = HTMLElement | null;

/**
 * emailDelivery (solo alta): "app" = acción del servidor y nuestro correo por Resend; "supabase" (por defecto) = signUp desde el
 * navegador como siempre. Lo decide la página en el servidor (accessEmailMode). El alta pide empresa, país de establecimiento y
 * NIF-IVA (opcional) además de correo y contraseña: viajan en los metadatos del usuario y se copian al perfil al confirmar.
 */
export function AuthForm({ lang, mode, googleEnabled = false, emailDelivery = "supabase" }: { lang: PlatformLang; mode: "signin" | "signup"; googleEnabled?: boolean; emailDelivery?: "app" | "supabase" }) {
  const copy = authCopy(lang);
  const v = copy.validation;
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [company, setCompany] = useState("");
  const [country, setCountry] = useState("");
  const [vat, setVat] = useState("");
  const [consent, setConsent] = useState(false);
  const [terms, setTerms] = useState(false);
  const [business, setBusiness] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [state, setState] = useState<{ kind: "idle" | "loading" | "error" | "sent"; message?: string }>({ kind: "idle" });
  const [google, setGoogle] = useState<{ busy: boolean; error: string | null }>({ busy: false, error: null });
  const refs = useRef<Record<Field, FieldEl>>({ email: null, password: null, consent: null, terms: null, business: null, company: null, country: null, vat: null });
  const countries = useMemo(() => countryOptions(lang), [lang]);
  // Error que escribe /auth/callback/ (?error=google, enlace, ...): solo códigos conocidos.
  const urlError = authErrorMessage(params.get("error"), copy);

  const signup = mode === "signup";
  const check: Record<Field, (val?: string) => string | null> = {
    email: (x = email) => validateEmail(x, v),
    password: (x = password) => (signup ? validateNewPassword(x, v) : validateCurrentPassword(x, v)),
    consent: () => (signup && !consent ? v.consentSignup : null),
    terms: () => (signup && !terms ? v.termsSignup : null),
    business: () => (signup && !business ? v.businessSignup : null),
    company: (x = company) => (signup ? validateCompanyName(x, v) : null),
    country: (x = country) => (signup ? validateCountry(x, v) : null),
    vat: (x = vat) => (signup ? validateVat(x, v) : null),
  };
  const blur = (k: Field) => () => setErrors((prev) => ({ ...prev, [k]: check[k]() }));
  // Un error ya mostrado se corrige en cuanto el valor es válido, sin esperar a salir del campo.
  const change = (k: Field, set: (s: string) => void) => (val: string) => {
    set(val);
    if (errors[k]) setErrors((prev) => ({ ...prev, [k]: check[k](val) }));
  };
  const order: Field[] = signup ? ["company", "country", "vat", "email", "password", "consent", "terms", "business"] : ["email", "password"];

  // Destino pedido en /registro/?next=… (C1): validado aquí y otra vez en el servidor. Sin él, la bienvenida.
  const wantedNext = safeNext(params.get("next"), "");
  const signupDest = wantedNext || SIGNUP_DEFAULT_NEXT;
  const emailRedirectTo = () => callbackUrl(window.location.origin, signupDest);
  const signupPayload = () => ({ email: email.trim(), password, consent, terms, business, companyName: company.trim(), country, vatNumber: normalizeVat(vat) || null, next: wantedNext || null });

  async function withGoogle() {
    if (google.busy) return;
    const supabase = createBrowserSupabase();
    if (!supabase) return setGoogle({ busy: false, error: copy.server.unavailable });
    setGoogle({ busy: true, error: null });
    const dest = signup ? signupDest : safeNext(params.get("next"));
    const { failed } = await startGoogleSignIn(supabase.auth, window.location.origin, dest);
    // Si todo va bien el navegador ya está yendo a Google; solo se llega aquí con error.
    if (failed) setGoogle({ busy: false, error: copy.google.failed });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const next: Errors = {};
    for (const k of order) next[k] = check[k]();
    setErrors(next);
    const first = order.find((k) => next[k]);
    if (first) return refs.current[first]?.focus();
    if (signup && emailDelivery === "app") {
      setState({ kind: "loading" });
      // En el servidor (src/server/auth/email-access.ts): mismas validaciones y consentimiento, límites y nuestro correo de
      // confirmación por Resend. La respuesta no revela si el correo ya tenía cuenta.
      const r = await signUpWithEmail(signupPayload()).catch(() => ({ ok: false as const, message: copy.server.failed }));
      if (!r.ok) {
        setState({ kind: "error", message: r.message });
        const field = "field" in r ? r.field : undefined;
        if (field) {
          setErrors((prev) => ({ ...prev, [field]: r.message }));
          refs.current[field]?.focus();
        }
        return;
      }
      return setState({ kind: "sent" });
    }
    const supabase = createBrowserSupabase();
    if (!supabase) return setState({ kind: "error", message: copy.server.unavailable });
    setState({ kind: "loading" });
    if (signup) {
      // Modo Supabase (sin RESEND_API_KEY): desde el navegador, con el límite de Supabase por IP de cada persona.
      const { error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: emailRedirectTo(),
          data: {
            privacy_accepted: true,
            privacy_policy_version: PRIVACY_POLICY_VERSION,
            terms_accepted: true,
            terms_version: TERMS_VERSION,
            business_declared: true,
            company_name: company.trim(),
            country_of_establishment: country,
            ...(normalizeVat(vat) ? { vat_number: normalizeVat(vat) } : {}),
            lang,
          },
        },
      });
      if (error) return setState({ kind: "error", message: translateAuthError(error.message, copy.errors) });
      return setState({ kind: "sent" });
    }
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) return setState({ kind: "error", message: translateAuthError(error.message, copy.errors) });
    const dest = safeNext(params.get("next"));
    // Con un segundo factor activado la sesión nace en aal1: falta el desafío antes de ir al destino.
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    router.replace(needsMfaChallenge(aal) ? mfaChallengeUrl(dest) : dest);
    router.refresh();
  }

  if (state.kind === "sent") {
    return (
      <VerifyEmailScreen
        lang={lang}
        email={email.trim()}
        resendAsksPassword={emailDelivery === "app"}
        onResend={() => (emailDelivery === "app" ? signUpWithEmail({ ...signupPayload(), resend: true }) : resendFromBrowser(email.trim(), emailRedirectTo(), copy))}
        onChangeEmail={() => {
          setState({ kind: "idle" });
          requestAnimationFrame(() => refs.current.email?.focus());
        }}
      />
    );
  }

  const loading = state.kind === "loading";
  const longEnough = password.length >= PASSWORD_MIN;
  const ref = (k: Field) => (el: FieldEl) => void (refs.current[k] = el);

  return (
    <div className="space-y-5">
      {urlError && <FormAlert>{urlError}</FormAlert>}
      {googleEnabled && (
        <>
          <div>
            <GoogleButton onClick={withGoogle} busy={google.busy} describedBy="google-nota" label={copy.google.button} busyLabel={copy.google.busy} />
            <p id="google-nota" className="text-ink-700 mt-2 text-center text-sm">
              {signup ? copy.signup.googleNote : `${copy.signin.googleNote}${copy.signin.googleNoteNew}`}
            </p>
            {mode === "signin" && (
              <div className="mt-3">
                <DataProtectionNotice lang={lang} />
              </div>
            )}
            {google.error && (
              <div className="mt-3">
                <FormAlert>{google.error}</FormAlert>
              </div>
            )}
          </div>
          <OrDivider>{copy.google.separator}</OrDivider>
        </>
      )}
      <form onSubmit={submit} className="space-y-5" noValidate>
        {signup && (
          <>
            <TextField label={copy.fields.company} autoComplete="organization" value={company} onChange={change("company", setCompany)} onBlur={blur("company")} error={errors.company} hint={copy.fields.companyHint} maxLength={160} inputRef={ref("company")} />
            <SelectField
              label={copy.fields.country}
              placeholder={copy.fields.countryPlaceholder}
              value={country}
              onChange={change("country", setCountry)}
              onBlur={blur("country")}
              options={countries}
              inputRef={ref("country")}
              error={errors.country}
            />
            <TextField label={copy.fields.vat} optional value={vat} onChange={change("vat", setVat)} onBlur={blur("vat")} error={errors.vat} hint={copy.fields.vatHint} maxLength={60} inputRef={ref("vat")} />
          </>
        )}
        <TextField label={copy.fields.email} type="email" autoComplete="email" inputMode="email" value={email} onChange={change("email", setEmail)} onBlur={blur("email")} error={errors.email} inputRef={ref("email")} />
        <TextField
          label={copy.fields.password}
          type="password"
          autoComplete={signup ? "new-password" : "current-password"}
          value={password}
          onChange={change("password", setPassword)}
          onBlur={blur("password")}
          error={errors.password}
          inputRef={ref("password")}
          hint={signup ? copy.fields.passwordHint : undefined}
          extra={
            signup ? (
              <p className={`mt-2 flex items-center gap-1.5 text-sm ${longEnough ? "text-success-700 font-medium" : "text-ink-700"}`}>
                <Icon name="check" className={`size-4 ${longEnough ? "" : "opacity-30"}`} />
                {longEnough ? copy.fields.passwordLongEnough : copy.fields.passwordProgress(password.length, PASSWORD_MIN)}
              </p>
            ) : (
              <p className="mt-2 text-right text-sm">
                <a href="/recuperar/" className={`${AUTH_LINK} inline-block py-2`}>
                  {copy.signin.forgot}
                </a>
              </p>
            )
          }
        />
        {signup && (
          <>
            <TermsAcceptance
              lang={lang}
              checked={consent}
              onChange={(c) => {
                setConsent(c);
                if (c) setErrors((prev) => ({ ...prev, consent: null }));
              }}
              error={errors.consent}
              inputRef={(el) => void (refs.current.consent = el)}
            />
            <TermsOfUseCheck
              lang={lang}
              checked={terms}
              onChange={(c) => {
                setTerms(c);
                if (c) setErrors((prev) => ({ ...prev, terms: null }));
              }}
              error={errors.terms}
              inputRef={(el) => void (refs.current.terms = el)}
            />
            <BusinessDeclarationCheck
              lang={lang}
              checked={business}
              onChange={(c) => {
                setBusiness(c);
                if (c) setErrors((prev) => ({ ...prev, business: null }));
              }}
              error={errors.business}
              inputRef={(el) => void (refs.current.business = el)}
            />
            <DataProtectionNotice lang={lang} />
          </>
        )}
        {state.kind === "error" && <FormAlert>{state.message}</FormAlert>}
        <SubmitButton loading={loading}>{signup ? copy.signup.submit : copy.signin.submit}</SubmitButton>
      </form>
    </div>
  );
}

/** «Reenviar el correo» en el modo Supabase (como antes: desde el navegador). */
async function resendFromBrowser(email: string, redirectTo: string, copy: ReturnType<typeof authCopy>): Promise<ResendResult> {
  const supabase = createBrowserSupabase();
  if (!supabase) return { ok: false, message: copy.verify.resendFailed };
  const { error } = await supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: redirectTo } });
  if (!error) return { ok: true };
  return { ok: false, message: /rate|too many|seconds/i.test(error.message) ? copy.verify.resendLimit : copy.verify.resendFailed };
}
