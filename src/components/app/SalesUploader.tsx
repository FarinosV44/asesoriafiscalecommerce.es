"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { buttonClasses } from "@/components/ui/button";
import { CheckField, SubmitButton } from "@/components/ui/form";
import { salesCopy, UPLOAD_ERROR_CODES, type UiImportCode } from "@/content/platform/sales-copy";
import { IMPORT_SOURCES, limitsFor, type UploadSource } from "@/lib/import/limits";
import { IMPORT_ERROR_CODES, type ImportWarning, type SkipReason } from "@/lib/import/types";
import { formatEuros } from "@/lib/app/format";
import { periodLabel } from "@/lib/app/sales-format";
import type { PlatformLang } from "@/lib/platform-lang";
import { countryLabel } from "@/rules/countries";
import { Alert } from "./ui/alert";

const MB = 1024 * 1024;
/** Cuántos países se enseñan en la vista previa antes de resumir el resto (el servidor manda todos). */
const PREVIEW_COUNTRIES = 12;

type Done = { outcome: "created" | "duplicate"; months: number; rowsUsed: number; skipped: Partial<Record<SkipReason, number>>; warnings: ImportWarning[] };
type Preview = {
  source: UploadSource;
  months: number;
  rowsRead: number;
  rowsUsed: number;
  skipped: Partial<Record<SkipReason, number>>;
  warnings: ImportWarning[];
  partialPeriods: string[];
  /** Filas que salen de otro Estado de la UE distinto del de establecimiento (cuentan, pero el umbral puede no aplicar). */
  departureOtherEu: number;
  totalCents: number;
  byCountry: Array<{ country: string; cents: number }>;
  byMonth: Array<{ period: string; cents: number }>;
};
type Json = {
  ok?: boolean;
  code?: string;
  periods?: string[];
  outcome?: "created" | "duplicate" | "preview";
  months?: number;
  rowsRead?: number;
  rowsUsed?: number;
  skipped?: Done["skipped"];
  warnings?: ImportWarning[];
  partialPeriods?: string[];
  notes?: { departure_other_eu?: number };
  totalCents?: number;
  byCountry?: Preview["byCountry"];
  byMonth?: Preview["byMonth"];
};
const KNOWN = new Set<string>([...IMPORT_ERROR_CODES, ...UPLOAD_ERROR_CODES]);
const isNum = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n);

/** Solo lo que la interfaz usa de la respuesta de la vista previa, saneado (nunca se pinta un valor que no sea un recuento, un importe o un código). */
function toPreview(json: Json, source: UploadSource): Preview | null {
  if (!isNum(json.totalCents) || !Array.isArray(json.byCountry) || !Array.isArray(json.byMonth)) return null;
  return {
    source,
    months: isNum(json.months) ? json.months : 0,
    rowsRead: isNum(json.rowsRead) ? json.rowsRead : 0,
    rowsUsed: isNum(json.rowsUsed) ? json.rowsUsed : 0,
    skipped: json.skipped ?? {},
    warnings: json.warnings ?? [],
    partialPeriods: (json.partialPeriods ?? []).filter((p) => typeof p === "string").slice(0, 36),
    departureOtherEu: isNum(json.notes?.departure_other_eu) && json.notes.departure_other_eu > 0 ? json.notes.departure_other_eu : 0,
    totalCents: json.totalCents,
    byCountry: json.byCountry.filter((r) => typeof r?.country === "string" && isNum(r.cents)).slice(0, 300),
    byMonth: json.byMonth.filter((r) => typeof r?.period === "string" && isNum(r.cents)).slice(0, 36),
  };
}

/**
 * Subida de ventas desde un archivo: CSV genérico (un paso, como en D7), informe de transacciones de IVA de Amazon o exportación de pedidos
 * de Shopify (dos pasos, unidad IMPORT-UI). Envía el archivo a `/api/app/upload/ventas/?entity=<id>&source=<fuente>&mode=<preview|save>`
 * (multipart) con la confirmación del aviso de encargado: el servidor exige `notice=accepted` y vuelve a comprobar sesión, rol, plan,
 * tamaño y contenido en cada envío. En Amazon y Shopify el primer envío (`preview`) solo lee y devuelve los totales; el archivo se queda
 * en el navegador y, si la persona lo confirma, se reenvía con `save`. Si el archivo deja meses a medias, la vista previa lo avisa y el
 * botón pasa a «Guardar de todos modos». Los avisos y los descartes se enseñan por código (nunca valores del archivo).
 */
export function SalesUploader({
  lang,
  entityId,
  dpaHref,
  plansUrl,
  allowed,
  genericHelp,
}: {
  lang: PlatformLang;
  entityId: string;
  dpaHref: string;
  /** Destino de «Ver planes» (lo calcula el servidor: `plansHref`). */
  plansUrl: string;
  /** Qué fuentes incluye el plan de la empresa. */
  allowed: Record<UploadSource, boolean>;
  /** Plantilla, columnas y reglas del CSV genérico (las pinta el servidor): solo se ven con esa fuente. */
  genericHelp: ReactNode;
}) {
  const c = salesCopy(lang).importCard;
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const firstAllowed = IMPORT_SOURCES.find((s) => allowed[s]) ?? "csv_generic";
  const [source, setSource] = useState<UploadSource>(firstAllowed);
  const [file, setFile] = useState<File | null>(null);
  const [notice, setNotice] = useState(false);
  const [includesVat, setIncludesVat] = useState(false);
  const [loading, setLoading] = useState<"check" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [partial, setPartial] = useState<string[] | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);

  const marketplace = source !== "csv_generic";
  const limits = limitsFor(source);
  const maxMb = limits.maxBytes / MB;

  function clearResult() {
    setError(null);
    setPartial(null);
    setPreview(null);
  }
  function message(code: string | undefined): string {
    const errors = c.errors;
    const mine = marketplace ? c.marketplaceErrors({ mb: maxMb, rows: limits.maxRows }) : {};
    if (!code || !KNOWN.has(code)) return errors.failed;
    return mine[code as UiImportCode] ?? errors[code as UiImportCode];
  }

  async function send(mode: "preview" | "save", confirmPartial: boolean) {
    setError(null);
    setDone(null);
    if (!file) return setError(c.noFile);
    if (!notice) return setError(c.noNotice);
    if (file.size > limits.maxBytes) return setError(message("too_large"));
    setLoading(mode === "preview" ? "check" : "save");
    const body = new FormData();
    body.set("file", file);
    body.set("notice", "accepted");
    if (confirmPartial) body.set("confirmPartial", "1");
    if (source === "shopify_orders" && includesVat) body.set("pricesIncludeVat", "1");
    let res: Response | null = null;
    try {
      res = await fetch(`/api/app/upload/ventas/?entity=${encodeURIComponent(entityId)}&source=${source}&mode=${mode}`, { method: "POST", body });
    } catch {
      res = null;
    }
    const json = (await res?.json().catch(() => null)) as Json | null;
    setLoading(null);
    if (!json || typeof json !== "object") return setError(c.errors.upload_failed);
    if (json.ok === true && json.outcome === "preview") {
      const p = toPreview(json, source);
      return p ? setPreview(p) : setError(c.errors.failed);
    }
    if (json.ok === true && (json.outcome === "created" || json.outcome === "duplicate")) {
      setPartial(null);
      setPreview(null);
      setDone({ outcome: json.outcome, months: json.months ?? 0, rowsUsed: json.rowsUsed ?? 0, skipped: json.skipped ?? {}, warnings: json.warnings ?? [] });
      if (json.outcome === "created") {
        setFile(null);
        setNotice(false);
        if (inputRef.current) inputRef.current.value = "";
      }
      // El resultado se queda en esta tarjeta (el estado del cliente sobrevive al refresco); las tablas y el contador se recargan.
      return router.refresh();
    }
    if (json.code === "partial_period" && Array.isArray(json.periods)) return setPartial(json.periods.filter((p) => typeof p === "string").slice(0, 36));
    setPartial(null);
    setError(message(json.code));
  }

  const skipped = (counts: Partial<Record<SkipReason, number>>) => (Object.entries(counts) as Array<[SkipReason, number]>).filter(([, n]) => n > 0);
  const doneSkipped = done ? skipped(done.skipped) : [];
  const gateTitle = marketplace ? c.marketplacesPlanTitle : c.planTitle;
  const gateText = marketplace ? c.marketplacesPlanText : c.planText;
  const sourceAllowed = allowed[source];

  return (
    <form
      noValidate
      className="flex flex-1 flex-col gap-4"
      data-testid="sales-uploader"
      onSubmit={(e) => {
        e.preventDefault();
        // El CSV genérico se guarda en un paso (como en D7); Amazon y Shopify se leen primero y se guardan al confirmar la vista previa.
        void send(marketplace ? "preview" : "save", false);
      }}
    >
      <fieldset className="min-w-0" data-testid="sales-source">
        <legend className="form-label">{c.sourceLegend}</legend>
        <div className="mt-2 grid gap-2 lg:grid-cols-3">
          {IMPORT_SOURCES.map((s) => (
            <label
              key={s}
              data-testid={`sales-source-${s}`}
              className="border-sand-300 bg-cream-50 rounded-card has-[:checked]:border-ink-900 has-[:checked]:bg-cream-100 has-[:focus-visible]:ring-ink-900 hover:border-ink-700 relative flex min-w-0 cursor-pointer gap-3 border p-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-offset-2"
            >
              <input
                type="radio"
                name="sales-source"
                value={s}
                checked={source === s}
                onChange={() => {
                  setSource(s);
                  clearResult();
                  setDone(null);
                }}
                className="accent-ink-900 mt-1 size-5 shrink-0"
              />
              <span className="min-w-0 text-sm">
                <span className="text-ink-900 block font-semibold wrap-anywhere">{c.sources[s].label}</span>
                <span className="text-ink-700 mt-0.5 block wrap-anywhere">{c.sources[s].hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {!sourceAllowed ? (
        <div className="flex flex-col gap-4">
          <Alert live={false} tone="info" title={gateTitle} testId="sales-source-gate">
            {gateText}
          </Alert>
          <div>
            <a href={plansUrl} className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })}>
              {c.planCta}
            </a>
          </div>
        </div>
      ) : (
        <>
          {source === "csv_generic" ? (
            genericHelp
          ) : (
            <div data-testid="sales-source-help">
              <details className="border-sand-300 rounded-card border" open>
                <summary className="focus-visible:outline-coral-600 rounded-card min-h-11 cursor-pointer px-4 py-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2">{c.help[source].title}</summary>
                <ol className="text-ink-700 list-decimal space-y-1.5 px-4 pb-4 pl-9 text-sm">
                  {c.help[source].steps.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ol>
              </details>
              <ul className="text-ink-700 mt-3 list-disc space-y-1 pl-5 text-sm">
                {c.help[source].rules.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
          )}
          <div>
            <label htmlFor="sales-file" className="form-label">
              {c.fileLabel}
            </label>
            <input
              ref={inputRef}
              id="sales-file"
              type="file"
              accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
              className="form-input w-full file:mr-3 file:rounded-lg file:border-0 file:bg-transparent file:font-semibold"
              aria-describedby="sales-file-hint"
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                clearResult();
              }}
            />
            <p id="sales-file-hint" className="form-hint">
              {c.fileHint(maxMb)}
            </p>
          </div>
          {source === "shopify_orders" && (
            <CheckField
              label={
                <>
                  {c.pricesIncludeVat.label}
                  <span className="text-ink-700 mt-0.5 block text-sm">{c.pricesIncludeVat.hint}</span>
                </>
              }
              checked={includesVat}
              onChange={(v) => {
                setIncludesVat(v);
                clearResult();
              }}
              name="pricesIncludeVat"
            />
          )}
          <div role="group" aria-labelledby="sales-notice-h" className="border-sand-300 bg-cream-100 rounded-card border p-4 text-sm" data-testid="processor-notice">
            <p id="sales-notice-h" className="text-ink-900 font-semibold">
              {c.noticeTitle}
            </p>
            <p className="text-ink-700 mt-1">
              {(marketplace ? c.noticeMarketplaces : c.notice)(dpaHref).map((part, i) =>
                "link" in part ? (
                  <a key={i} href={part.link.href} className="text-ink-900 font-medium underline underline-offset-4" target="_blank" rel="noopener">
                    {part.link.label}
                  </a>
                ) : (
                  <span key={i}>{part.text}</span>
                ),
              )}
            </p>
            <CheckField label={c.noticeCheck} checked={notice} onChange={(v) => { setNotice(v); setError(null); }} name="notice" />
          </div>
          {partial && (
            <Alert tone="warn" title={c.partialTitle} testId="sales-partial">
              <p>{c.partialText(partial.map((p) => periodLabel(p, lang)).join(", "))}</p>
              <button type="button" className={buttonClasses({ variant: "secondary", size: "md", className: "mt-3 w-full sm:w-auto" })} onClick={() => void send("save", true)} disabled={loading !== null}>
                {c.partialConfirm}
              </button>
            </Alert>
          )}
          {error && (
            <p role="alert" className="text-danger-700 text-sm font-medium wrap-anywhere" data-testid="sales-upload-error">
              {error}
            </p>
          )}
          {preview && (
            <section aria-labelledby="sales-preview-h" className="border-sand-300 bg-cream-100 rounded-card text-ink-900 space-y-3 border p-4 text-sm" data-testid="sales-preview">
              <div>
                <h3 id="sales-preview-h" className="font-semibold">
                  {c.preview.title}
                </h3>
                <p className="text-ink-700 mt-0.5">{c.preview.lead}</p>
              </div>
              <p data-testid="sales-preview-stats">{c.preview.stats(preview.rowsRead, preview.rowsUsed, preview.months)}</p>
              {skipped(preview.skipped).length > 0 && (
                <p data-testid="sales-preview-skipped">
                  {c.preview.leftOut} {skipped(preview.skipped).map(([k, n]) => `${n} ${c.skipReason[k]}`).join("; ")}.
                </p>
              )}
              {preview.warnings.length > 0 && (
                <ul className="list-disc space-y-1 pl-5">
                  {preview.warnings.map((w) => (
                    <li key={w}>{c.warning[w]}</li>
                  ))}
                </ul>
              )}
              {preview.partialPeriods.length > 0 && (
                <Alert tone="warn" title={c.partialTitle} testId="sales-preview-partial" live={false}>
                  {c.partialText(preview.partialPeriods.map((p) => periodLabel(p, lang)).join(", "))}
                </Alert>
              )}
              {preview.departureOtherEu > 0 && (
                <Alert tone="warn" title={c.departureTitle} testId="sales-preview-departure" live={false}>
                  {c.departureText(preview.departureOtherEu)}
                </Alert>
              )}
              {preview.byCountry.length === 0 ? (
                <p className="font-semibold" data-testid="sales-preview-empty">
                  {c.preview.nothingToSave}
                </p>
              ) : (
                <div className="grid items-start gap-4 lg:grid-cols-2">
                  <table className="w-full text-left" data-testid="sales-preview-countries">
                    <caption className="text-ink-900 pb-1 text-left font-semibold">{c.preview.byCountry}</caption>
                    <thead className="sr-only">
                      <tr>
                        <th scope="col">{c.preview.country}</th>
                        <th scope="col">{c.preview.amount}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.byCountry.slice(0, PREVIEW_COUNTRIES).map((r) => (
                        <tr key={r.country} className="border-sand-300 border-t">
                          <th scope="row" className="py-1.5 pr-3 font-normal wrap-anywhere">
                            {countryLabel(r.country, lang)}
                          </th>
                          <td className="py-1.5 text-right tabular-nums whitespace-nowrap">{formatEuros(r.cents, lang)}</td>
                        </tr>
                      ))}
                      {preview.byCountry.length > PREVIEW_COUNTRIES && (
                        <tr className="border-sand-300 border-t">
                          <th scope="row" className="py-1.5 pr-3 font-normal">
                            +{preview.byCountry.length - PREVIEW_COUNTRIES}
                          </th>
                          <td className="py-1.5 text-right tabular-nums whitespace-nowrap">{formatEuros(preview.byCountry.slice(PREVIEW_COUNTRIES).reduce((a, r) => a + r.cents, 0), lang)}</td>
                        </tr>
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="border-ink-900 border-t font-semibold">
                        <th scope="row" className="py-1.5 pr-3 text-left">
                          {c.preview.total}
                        </th>
                        <td className="py-1.5 text-right tabular-nums whitespace-nowrap">{formatEuros(preview.totalCents, lang)}</td>
                      </tr>
                    </tfoot>
                  </table>
                  <table className="w-full text-left" data-testid="sales-preview-months">
                    <caption className="text-ink-900 pb-1 text-left font-semibold">{c.preview.byMonth}</caption>
                    <thead className="sr-only">
                      <tr>
                        <th scope="col">{c.preview.month}</th>
                        <th scope="col">{c.preview.amount}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.byMonth.map((r) => (
                        <tr key={r.period} className="border-sand-300 border-t">
                          <th scope="row" className="py-1.5 pr-3 font-normal wrap-anywhere">
                            {periodLabel(r.period, lang)}
                          </th>
                          <td className="py-1.5 text-right tabular-nums whitespace-nowrap">{formatEuros(r.cents, lang)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="text-ink-700">{c.preview.replaceNote}</p>
            </section>
          )}
          {done && (
            <div role="status" className="border-sand-300 bg-cream-100 rounded-card text-ink-900 space-y-2 border p-4 text-sm" data-testid="sales-upload-result">
              <p className="font-semibold">{done.outcome === "duplicate" ? c.duplicate : c.done(done.months, done.rowsUsed)}</p>
              {doneSkipped.length > 0 && (
                <p>
                  {c.skipped} {doneSkipped.map(([k, n]) => `${n} ${c.skipReason[k]}`).join("; ")}.
                </p>
              )}
              {done.warnings.length > 0 && (
                <ul className="list-disc space-y-1 pl-5">
                  {done.warnings.map((w) => (
                    <li key={w}>{c.warning[w]}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <div className="mt-auto flex flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            {preview ? (
              <>
                {preview.byCountry.length > 0 && (
                  <button
                    type="button"
                    className={buttonClasses({ size: "lg", className: "w-full sm:w-56" })}
                    onClick={() => void send("save", preview.partialPeriods.length > 0)}
                    disabled={loading !== null}
                    aria-busy={loading === "save"}
                    data-testid="sales-preview-save"
                  >
                    {loading === "save" ? c.preview.saving : preview.partialPeriods.length > 0 ? c.preview.saveAnyway : c.preview.save}
                  </button>
                )}
                <button
                  type="button"
                  className={buttonClasses({ variant: preview.byCountry.length > 0 ? "ghost" : "primary", size: "lg", className: "w-full sm:w-auto" })}
                  onClick={() => {
                    setPreview(null);
                    setFile(null);
                    if (inputRef.current) inputRef.current.value = "";
                  }}
                  disabled={loading !== null}
                  data-testid="sales-preview-change"
                >
                  {c.preview.change}
                </button>
              </>
            ) : (
              <div className="w-full sm:w-56">
                <SubmitButton loading={loading !== null} loadingLabel={marketplace ? c.checking : c.uploading}>
                  {marketplace ? c.check : c.submit}
                </SubmitButton>
              </div>
            )}
          </div>
        </>
      )}
    </form>
  );
}
