"use client";

import { useActionState, useEffect, useRef } from "react";
import { acceptOfferAction, clearOfferCookieAction, markOfferViewedAction, payOfferAction, signOutForOffer, type OfferActionState } from "@/app/(plataforma)/(acceso)/oferta/actions";
import { Alert } from "@/components/app/ui/alert";
import { buttonClasses } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/form";

/**
 * Piezas de navegador de la página de una oferta (docs/OFFERS.md, O3). Los textos llegan ya resueltos desde el servidor (en el idioma de la
 * oferta); los formularios no llevan ningún id ni el token: el servidor lo lee de la cookie httpOnly.
 */

/** Marca de «vista»: un POST del navegador, una sola vez por carga (un escáner de correo que no ejecuta JavaScript no la dispara). */
export function OfferViewedBeacon() {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    void markOfferViewedAction().catch(() => undefined);
  }, []);
  return null;
}

/** Borra la cookie de la oferta cuando la página ya no la necesita (estado final o vuelta de un pago): un POST, una vez por carga. */
export function OfferCookieClear() {
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    void clearOfferCookieAction().catch(() => undefined);
  }, []);
  return null;
}

/** Botón de imprimir: el navegador ofrece «Guardar como PDF». La hoja de estilos de impresión quita botones y cabecera. */
export function OfferPrintButton({ label }: { label: string }) {
  return (
    <button type="button" onClick={() => window.print()} className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto print:hidden" })} data-testid="offer-print">
      {label}
    </button>
  );
}

function ErrorAlert({ state, errors, testId }: { state: OfferActionState; errors: Record<string, string>; testId: string }) {
  if (!state.code) return null;
  return (
    <Alert tone={state.code === "in_progress" || state.code === "rate_limited" ? "warn" : "error"} testId={testId} live>
      {errors[state.code] ?? errors.unavailable}
    </Alert>
  );
}

/** Aceptar (POST explícito). Con éxito el servidor vuelve a cargar la página, que ya enseña el pago. */
export function OfferAcceptForm({ label, loadingLabel, hint, errors }: { label: string; loadingLabel: string; hint: string; errors: Record<string, string> }) {
  const [state, action, pending] = useActionState<OfferActionState, FormData>(acceptOfferAction, { code: null });
  const final = state.code === "email_mismatch" || state.code === "not_available" || state.code === "expired" || state.code === "not_found";
  return (
    <div className="space-y-4">
      <ErrorAlert state={state} errors={errors} testId="offer-accept-result" />
      {!final && (
        <form action={action} data-testid="offer-accept-form" className="space-y-3">
          <SubmitButton loading={pending} loadingLabel={loadingLabel}>
            {label}
          </SubmitButton>
          <p className="text-ink-700 text-sm text-pretty">{hint}</p>
        </form>
      )}
    </div>
  );
}

/** Pagar: abre el Checkout de Stripe. El aviso de que pagar no inicia el encargo (D-045) va junto al botón. */
export function OfferPayForm({ label, loadingLabel, notice, locale, errors }: { label: string; loadingLabel: string; notice: string; locale: "es" | "en"; errors: Record<string, string> }) {
  const [state, action, pending] = useActionState<OfferActionState, FormData>(payOfferAction, { code: null });
  return (
    <div className="space-y-4">
      <ErrorAlert state={state} errors={errors} testId="offer-pay-result" />
      <form action={action} data-testid="offer-pay-form" className="space-y-3">
        <input type="hidden" name="locale" value={locale} />
        {/* El aviso va ANTES del botón en el orden del documento: quien navega con lector de pantalla lo oye antes de pagar. */}
        <p className="border-warning-700/35 bg-warning-50 text-ink-900 rounded-card border p-3 text-sm text-pretty" data-testid="offer-pay-notice">
          {notice}
        </p>
        <SubmitButton loading={pending} loadingLabel={loadingLabel}>
          {label}
        </SubmitButton>
      </form>
    </div>
  );
}

/** «¿No es tu cuenta?»: cierra la sesión y vuelve a la oferta tras entrar con otra. */
export function OfferSignOut({ question, label }: { question: string; label: string }) {
  return (
    <form action={signOutForOffer} className="border-sand-300 text-ink-700 border-t pt-4 text-sm" data-testid="offer-signout-form">
      <p>{question}</p>
      <button type="submit" className={buttonClasses({ variant: "ghost", className: "mt-2 w-full sm:w-auto" })}>
        {label}
      </button>
    </form>
  );
}
