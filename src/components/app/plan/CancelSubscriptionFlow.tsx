"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { alternativesFor, CANCEL_COMMENT_MAX, CANCEL_REASONS, type CancelReason } from "@/content/cancel-reasons";
import type { PlanCopy } from "@/content/platform/plan-copy";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/lib/cn";

/**
 * «Cancelar suscripción» (flujo de baja, portado de Asesoría Fiscal Digital): una acción discreta y siempre disponible, nunca el botón
 * principal de la página. Abre un flujo corto: motivo (obligatorio), comentario opcional y, según el motivo, las alternativas que
 * encajan (quedarse en Gratis conservando los datos, o pedir ayuda) junto al único botón que cancela, con la fecha exacta hasta la que
 * sigue activo. Siempre cancela al FINAL del periodo pagado. «Mantener mi plan» cierra el flujo en cualquier paso. Sin segunda
 * confirmación, sin cuenta atrás ni mensajes de culpa. El servidor vuelve a validar el motivo: esto es solo comodidad.
 */
const link = "text-ink-700 hover:text-ink-900 inline-flex min-h-11 items-center font-medium underline underline-offset-4";

/**
 * Los tres botones del último paso. Mientras la baja está pendiente (`useFormStatus`, solo funciona en un descendiente del formulario), «Volver»
 * y «Mantener mi plan» también quedan deshabilitados: no se puede cerrar ni volver atrás en mitad de la baja (L3, ronda final de TEAM-UI).
 */
function ConfirmActions({ copy, onBack, onKeep }: { copy: Pick<PlanCopy["cancel"], "confirm" | "back" | "keep">; onBack: () => void; onKeep: () => void }) {
  const { pending } = useFormStatus();
  return (
    <div className={cn("mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center")}>
      <button type="submit" disabled={pending} aria-disabled={pending} data-testid="cancel-flow-confirm" className={buttonClasses({ variant: "danger" })}>
        {copy.confirm}
      </button>
      <button type="button" onClick={onBack} disabled={pending} aria-disabled={pending} data-testid="cancel-flow-back" className={cn(link, "justify-center sm:justify-start disabled:text-ink-500 disabled:no-underline disabled:cursor-not-allowed")}>
        {copy.back}
      </button>
      <button type="button" onClick={onKeep} disabled={pending} aria-disabled={pending} data-testid="cancel-flow-keep-2" className={buttonClasses({ variant: "primary" })}>
        {copy.keep}
      </button>
    </div>
  );
}

export function CancelSubscriptionFlow({
  action,
  copy,
  accessUntil,
  nonce,
  freeHref,
  helpHref,
}: {
  action: (form: FormData) => void | Promise<void>;
  /** Sin funciones: llega de un componente de servidor (la frase con la fecha se compone allí, en `accessUntil`). */
  copy: Omit<PlanCopy["cancel"], "accessUntil">;
  /** Frase ya compuesta con la fecha exacta (null si no se conoce: se usa `accessUntilNoDate`). */
  accessUntil: string | null;
  /** Generado por el servidor en cada pintado; entra en la clave de idempotencia de Stripe (un doble envío es una sola baja). */
  nonce: string;
  freeHref: string;
  helpHref: string;
}) {
  const [step, setStep] = useState<"closed" | "reason" | "confirm">("closed");
  const [reason, setReason] = useState<CancelReason | null>(null);
  const [comment, setComment] = useState("");
  const [needReason, setNeedReason] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (step !== "closed") heading.current?.focus();
  }, [step]);

  function keep() {
    setStep("closed");
    setReason(null);
    setComment("");
    setNeedReason(false);
    // El foco vuelve al botón que abrió el flujo.
    requestAnimationFrame(() => opener.current?.focus());
  }

  if (step === "closed") {
    return (
      <button ref={opener} type="button" onClick={() => setStep("reason")} data-testid="cancel-subscription-open" className={link}>
        {copy.open}
      </button>
    );
  }

  const alternatives = alternativesFor(reason);

  return (
    <section aria-labelledby="cancel-flow-title" className="border-sand-300 bg-cream-50 shadow-soft w-full max-w-2xl rounded-card border p-5 sm:p-6" data-testid="cancel-subscription-flow">
      <h3 id="cancel-flow-title" ref={heading} tabIndex={-1} className="text-lg font-semibold outline-none">
        {copy.title}
      </h3>

      {step === "reason" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!reason) {
              setNeedReason(true);
              return;
            }
            setStep("confirm");
          }}
          className="mt-3"
          noValidate
        >
          <fieldset aria-describedby={needReason ? "cancel-reason-required" : undefined}>
            <legend className="font-medium">{copy.reasonLegend}</legend>
            <div className="mt-2 grid gap-1">
              {CANCEL_REASONS.map((value) => (
                <label key={value} className="hover:bg-cream-200 flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2">
                  <input
                    type="radio"
                    name="cancel-reason"
                    value={value}
                    checked={reason === value}
                    onChange={() => {
                      setReason(value);
                      setNeedReason(false);
                    }}
                    data-testid={`cancel-reason-${value}`}
                    className="accent-coral-600 size-5 shrink-0"
                  />
                  <span className="min-w-0">{copy.reasons[value]}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="mt-4 block">
            <span className="font-medium">{copy.commentLabel}</span>
            <span className="text-ink-700 block text-sm">{copy.commentHint}</span>
            <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={CANCEL_COMMENT_MAX} rows={3} data-testid="cancel-comment" className="form-input mt-1 w-full" />
          </label>
          {needReason && (
            <p id="cancel-reason-required" role="alert" className="text-danger-700 mt-2 font-medium" data-testid="cancel-reason-required">
              {copy.reasonRequired}
            </p>
          )}
          <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <button type="submit" data-testid="cancel-flow-next" className={buttonClasses({ variant: "ghost" })}>
              {copy.next}
            </button>
            <button type="button" onClick={keep} data-testid="cancel-flow-keep" className={buttonClasses({ variant: "primary" })}>
              {copy.keep}
            </button>
          </div>
        </form>
      )}

      {step === "confirm" && (
        <form action={action} className="mt-3">
          <input type="hidden" name="reason" value={reason ?? ""} />
          <input type="hidden" name="comment" value={comment} />
          <input type="hidden" name="nonce" value={nonce} />
          <p className="border-warning-700/35 bg-warning-50 rounded-card border p-3 text-[0.95rem]" data-testid="cancel-flow-warning">
            <strong className="block">{copy.warningTitle}</strong>
            {copy.warning}
          </p>
          {(alternatives.length > 0 || reason === "temporary") && (
            <div className="mt-4 space-y-3" data-testid="cancel-alternatives">
              <p className="font-medium">{copy.alternativesTitle}</p>
              {alternatives.includes("free") && (
                <p>
                  <a href={freeHref} data-testid="cancel-alt-free" className="text-coral-600 hover:text-coral-700 inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
                    {copy.altFreeLink}
                  </a>
                  <span className="text-ink-700 block">{copy.altFreeText}</span>
                </p>
              )}
              {alternatives.includes("help") && (
                <p>
                  <a href={helpHref} data-testid="cancel-alt-help" className="text-coral-600 hover:text-coral-700 inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
                    {copy.altHelpLink}
                  </a>
                  <span className="text-ink-700 block">{copy.altHelpText}</span>
                </p>
              )}
              {reason === "temporary" && <p className="text-ink-700">{copy.altTemporary}</p>}
            </div>
          )}
          <p className="mt-4 font-medium" data-testid="cancel-access-until">
            {accessUntil ?? copy.accessUntilNoDate}
          </p>
          <ConfirmActions copy={copy} onBack={() => setStep("reason")} onKeep={keep} />
        </form>
      )}
    </section>
  );
}
