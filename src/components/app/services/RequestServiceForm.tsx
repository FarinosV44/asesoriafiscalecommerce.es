"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { requestService } from "@/app/(plataforma)/app/(shell)/servicios/actions";
import { Alert, Pill } from "@/components/app/ui";
import { FormAlert, SubmitButton, TextField } from "@/components/ui/form";
import { servicesCopy, type CopyArea, type CopyMode } from "@/content/platform/services-copy";
import { cleanCaseText, CASE_BODY_MAX } from "@/lib/app/case-text";
import type { PlatformLang } from "@/lib/platform-lang";

/** Un servicio del catálogo ya resuelto en el servidor: texto en el idioma de la persona, precio de la fuente única y elegibilidad. */
export interface ServiceOption {
  id: string;
  area: CopyArea;
  title: string;
  mode: CopyMode;
  prior: boolean;
  priceKind: "fixed" | "quote";
  priceText: string;
  eligible: boolean;
  reason?: string;
}

const GENERAL = "general";

/**
 * Pedir un servicio: una lista de opciones (botones de radio nativos, una fila por servicio, todas del mismo ancho), la nota y UN solo
 * botón principal. Enviar abre un expediente y no cobra ni acepta nada: el texto lo dice antes del botón. Se valida aquí y el servidor
 * vuelve a validar (servicio, país de la empresa, texto). El `entityId` va explícito en cada envío.
 */
export function RequestServiceForm({ lang, entityId, options, initial, canRequest }: { lang: PlatformLang; entityId: string; options: readonly ServiceOption[]; initial?: string; canRequest: boolean }) {
  const c = servicesCopy(lang).request;
  const router = useRouter();
  const first = options.find((o) => o.id === initial && o.eligible)?.id ?? (initial === GENERAL ? GENERAL : "");
  const [selected, setSelected] = useState(first);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<{ service?: string; note?: string }>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const noteRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const groupRef = useRef<HTMLFieldSetElement | null>(null);
  const areas = Array.from(new Set(options.map((o) => o.area)));
  const general = selected === GENERAL;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFailed(null);
    if (!selected) {
      setErrors({ service: c.selectFirst });
      return groupRef.current?.querySelector<HTMLInputElement>("input:not(:disabled)")?.focus();
    }
    const text = cleanCaseText(note);
    if (general && !text.ok && text.reason === "empty") {
      setErrors({ note: c.errors.bodyRequired });
      return noteRef.current?.focus();
    }
    if (note.trim() !== "" && !text.ok) {
      setErrors({ note: c.errors.bodyInvalid });
      return noteRef.current?.focus();
    }
    setErrors({});
    setLoading(true);
    const r = await requestService({ entityId, serviceId: selected, note }).catch(() => null);
    setLoading(false);
    if (!r) return setFailed(c.errors.unavailable);
    if (!r.ok) {
      if (r.field === "body") {
        setErrors({ note: r.code === "invalid" && general && note.trim() === "" ? c.errors.bodyRequired : c.errors.bodyInvalid });
        return noteRef.current?.focus();
      }
      return setFailed(c.errors[r.code === "not_found" || r.code === "closed" ? "unavailable" : r.code]);
    }
    router.push(`/app/servicios/expedientes/${r.data.caseId}/?nuevo=1`);
    router.refresh();
  }

  const row = (o: { id: string; title: string; eligible: boolean; children: React.ReactNode }) => (
    <label
      key={o.id}
      data-testid="service-option"
      data-service={o.id}
      className={
        "border-sand-300 bg-cream-50 relative flex gap-3 rounded-card border p-4 transition-colors has-[:checked]:border-ink-900 has-[:checked]:bg-cream-100 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ink-900 has-[:focus-visible]:ring-offset-2 " +
        (o.eligible ? "hover:border-ink-700 cursor-pointer" : "")
      }
    >
      <input
        type="radio"
        name="service"
        value={o.id}
        checked={selected === o.id}
        disabled={!o.eligible || !canRequest}
        onChange={() => {
          setSelected(o.id);
          setErrors((x) => ({ ...x, service: undefined }));
        }}
        className="accent-ink-900 mt-1 size-5 shrink-0"
        aria-describedby={errors.service ? "service-error" : undefined}
      />
      <span className="min-w-0 flex-1">{o.children}</span>
    </label>
  );

  return (
    <form className="space-y-8" noValidate onSubmit={submit} data-testid="request-service-form">
      {!canRequest && (
        <Alert tone="info" testId="request-viewer">
          {c.viewerNotice}
        </Alert>
      )}
      <fieldset ref={groupRef} className="min-w-0 space-y-8" aria-describedby={errors.service ? "service-error" : undefined}>
        <legend className="sr-only">{c.legend}</legend>
        <p className="text-ink-700 text-sm">{c.legendHint}</p>
        {areas.map((area) => (
          <div key={area} className="space-y-3" role="group" aria-labelledby={`area-${area}`}>
            <h2 id={`area-${area}`} className="text-ink-700 text-sm font-semibold tracking-wide uppercase">
              {c.area[area]}
            </h2>
            <div className="space-y-3">
              {options
                .filter((o) => o.area === area)
                .map((o) =>
                  row({
                    id: o.id,
                    title: o.title,
                    eligible: o.eligible,
                    children: (
                      <>
                        {/* Sin poder pedirlo, se atenúa lo del servicio, no el aviso de por qué (que se lee entero). */}
                        <span className={o.eligible ? "block" : "block opacity-80"}>
                          <span className="flex flex-col gap-x-4 gap-y-1 md:flex-row md:items-baseline md:justify-between">
                            <span className="wrap-anywhere font-semibold">{o.title}</span>
                            <span className="text-ink-900 text-sm font-semibold md:shrink-0 md:text-right">{o.priceText}</span>
                          </span>
                          <span className="mt-1 flex flex-wrap items-center gap-2">
                            <Pill tone={o.priceKind === "fixed" ? "ok" : "neutral"}>{o.priceKind === "fixed" ? c.priceFixed : c.priceQuote}</Pill>
                            <span className="text-ink-700 text-sm">{c.mode[o.mode]}</span>
                          </span>
                          {o.prior && <span className="text-ink-700 mt-2 block max-w-[75ch] text-sm text-pretty">{c.prior}</span>}
                        </span>
                        {!o.eligible && o.reason && (
                          <span className="text-ink-700 mt-2 block text-sm text-pretty">
                            <strong className="font-semibold">{c.notEligible}.</strong> {o.reason}
                          </span>
                        )}
                      </>
                    ),
                  }),
                )}
            </div>
          </div>
        ))}
        <div className="space-y-3">
          {row({
            id: GENERAL,
            title: c.general.title,
            eligible: true,
            children: (
              <>
                <span className="wrap-anywhere block font-semibold">{c.general.title}</span>
                <span className="text-ink-700 mt-1 block text-sm text-pretty">{c.general.text}</span>
              </>
            ),
          })}
        </div>
        {errors.service && (
          <p id="service-error" className="form-error" role="alert">
            {errors.service}
          </p>
        )}
      </fieldset>

      <TextField
        label={c.noteLabel}
        multiline
        rows={6}
        optional={!general}
        value={note}
        onChange={(v) => {
          setNote(v);
          if (errors.note) setErrors((x) => ({ ...x, note: undefined }));
        }}
        error={errors.note}
        hint={general ? c.noteHintGeneral : c.noteHint(CASE_BODY_MAX)}
        inputRef={(el) => void (noteRef.current = el)}
        maxLength={CASE_BODY_MAX}
      />

      <p className="text-ink-700 max-w-[75ch] text-pretty" data-testid="request-after-submit">
        {c.afterSubmit}
      </p>
      {failed && <FormAlert>{failed}</FormAlert>}
      {canRequest && (
        <SubmitButton loading={loading} loadingLabel={c.submitting}>
          {c.submit}
        </SubmitButton>
      )}
    </form>
  );
}
