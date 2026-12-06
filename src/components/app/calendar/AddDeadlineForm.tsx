"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { addDeadline } from "@/app/(plataforma)/app/(shell)/calendario/actions";
import { Alert, Card } from "@/components/app/ui";
import { FormAlert, SelectField, SubmitButton, TextField } from "@/components/ui/form";
import { calendarCopy } from "@/content/platform/calendar-copy";
import { countryOptions } from "@/lib/auth/company";
import type { PlatformLang } from "@/lib/platform-lang";

type Field = "title" | "date" | "country";
type El = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;

const TITLE_MAX = 120;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const validDay = (s: string) => ISO.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s && s >= "2020-01-01" && s <= "2100-12-31";

/**
 * Alta de un plazo propio (unidad D6). Validación en el navegador solo para dar pistas pronto; el servidor la repite entera
 * (título recortado de 1 a 120 caracteres, fecha real, país de la lista) y vuelve a comprobar sesión, pertenencia y rol.
 */
export function AddDeadlineForm({ lang, entityId, canEdit }: { lang: PlatformLang; entityId: string; canEdit: boolean }) {
  const c = calendarCopy(lang).add;
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [country, setCountry] = useState("");
  const [errors, setErrors] = useState<Partial<Record<Field, string | null>>>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [added, setAdded] = useState(false);
  const [loading, setLoading] = useState(false);
  const refs = useRef<Record<Field, El>>({ title: null, date: null, country: null });
  const ref = (f: Field) => (el: El) => void (refs.current[f] = el);
  const dateRef = useRef<HTMLInputElement>(null);

  const checkTitle = (x: string) => {
    const n = x.replace(/\s+/g, " ").trim();
    return n.length < 1 ? c.errors.title : n.length > TITLE_MAX ? c.errors.titleLong : null;
  };
  const checkDate = (x: string) => (validDay(x) ? null : c.errors.date);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFailed(null);
    setAdded(false);
    const found: Partial<Record<Field, string | null>> = { title: checkTitle(title), date: checkDate(date) };
    setErrors(found);
    const first = (["title", "date"] as const).find((f) => found[f]);
    if (first) return first === "date" ? dateRef.current?.focus() : refs.current.title?.focus();
    setLoading(true);
    const r = await addDeadline({ entityId, title, dueOn: date, country: country || null }).catch(() => null);
    setLoading(false);
    if (!r || !r.ok) {
      const fields = r && !r.ok ? (r.fields ?? []) : [];
      const msg = r && !r.ok ? r.message : calendarCopy(lang).actions.failed;
      if (fields.includes("title")) return setErrors({ title: c.errors.title });
      if (fields.includes("dueOn")) return setErrors({ date: c.errors.date });
      if (fields.includes("country")) return setErrors({ country: c.errors.country });
      return setFailed(msg);
    }
    setTitle("");
    setDate("");
    setCountry("");
    setErrors({});
    setAdded(true);
    router.refresh();
  }

  return (
    <Card id="anadir" title={c.title} description={c.lead} fill testId="add-deadline-card" headingLevel={2}>
      {!canEdit ? (
        <Alert tone="info" testId="add-viewer-only">
          {c.viewerOnly}
        </Alert>
      ) : (
        <form className="flex flex-1 flex-col gap-5" noValidate onSubmit={submit} data-testid="add-deadline-form">
          <TextField label={c.titleLabel} hint={c.titleHint} value={title} onChange={(v) => (setTitle(v), setAdded(false), errors.title && !checkTitle(v) && setErrors((x) => ({ ...x, title: null })))} onBlur={() => title && setErrors((x) => ({ ...x, title: checkTitle(title) }))} error={errors.title} maxLength={TITLE_MAX + 40} inputRef={ref("title")} />
          <div className="grid gap-5 md:grid-cols-2 md:items-start">
          <div>
            <label htmlFor="deadline-date" className="form-label">
              {c.date}
            </label>
            <input id="deadline-date" ref={dateRef} type="date" className="form-input" required min="2020-01-01" max="2100-12-31" value={date} onChange={(e) => (setDate(e.target.value), setAdded(false), setErrors((x) => ({ ...x, date: null })))} aria-invalid={errors.date ? true : undefined} aria-describedby={`deadline-date-hint${errors.date ? " deadline-date-err" : ""}`} />
            <p id="deadline-date-hint" className="form-hint">
              {c.dateHint}
            </p>
            {errors.date && (
              <p id="deadline-date-err" className="form-error">
                {errors.date}
              </p>
            )}
          </div>
          <SelectField label={c.country} optional placeholder={c.countryNone} value={country} onChange={(v) => (setCountry(v), setAdded(false))} options={countryOptions(lang)} error={errors.country} inputRef={ref("country")} />
          </div>
          {failed && <FormAlert>{failed}</FormAlert>}
          {added && (
            <p role="status" className="text-success-700 font-semibold" data-testid="add-deadline-ok">
              {c.added}
            </p>
          )}
          <div className="mt-auto pt-1">
            <SubmitButton loading={loading} loadingLabel={c.saving} className="w-full md:w-auto">
              {c.submit}
            </SubmitButton>
          </div>
        </form>
      )}
    </Card>
  );
}
