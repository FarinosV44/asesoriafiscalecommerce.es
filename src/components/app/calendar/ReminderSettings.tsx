"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { saveReminders } from "@/app/(plataforma)/app/(shell)/calendario/actions";
import { Card } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { CheckField, FormAlert, SubmitButton } from "@/components/ui/form";
import { ALERT_TOPICS, calendarCopy, REMINDER_DAYS, type AlertTopic } from "@/content/platform/calendar-copy";
import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Recordatorios por correo de la persona en esta empresa (unidad D6). Activar exige el plan Control: la página dice si lo incluye
 * (`planAllowed`) y la acción de servidor lo vuelve a comprobar. Sin temas marcados, los avisos quedan desactivados (desactivar se
 * permite siempre). El idioma de los correos es el de la plataforma en el momento de guardar.
 */
export function ReminderSettings({ lang, entityId, email, initial, planAllowed }: { lang: PlatformLang; entityId: string; email: string; initial: { topics: AlertTopic[]; days: number | null }; planAllowed: boolean }) {
  const c = calendarCopy(lang);
  const r = c.reminders;
  const router = useRouter();
  const uid = useId();
  const [topics, setTopics] = useState<AlertTopic[]>(initial.topics);
  const [days, setDays] = useState<number>(initial.days ?? 7);
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  const upsell = !planAllowed && initial.topics.length === 0;
  const toggle = (t: AlertTopic, on: boolean) => {
    setTopics((cur) => (on ? [...new Set([...cur, t])] : cur.filter((x) => x !== t)));
    setSaved(false);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFailed(null);
    setSaved(false);
    setLoading(true);
    const res = await saveReminders({ entityId, topics, days }).catch(() => null);
    setLoading(false);
    if (!res || !res.ok) return setFailed(res && !res.ok ? res.message : c.actions.failed);
    setSaved(true);
    router.refresh();
  }

  return (
    <Card id="recordatorios" title={r.title} description={r.lead} fill testId="reminders-card" headingLevel={2}>
      {upsell ? (
        <div className="flex flex-1 flex-col gap-3" data-testid="reminders-upsell">
          <p className="font-semibold">{r.planTitle}</p>
          <p className="text-ink-700">{r.planText}</p>
          <div className="mt-auto pt-3">
            <a href={lang === "en" ? "/en/plans/" : "/planes/"} className={buttonClasses({ variant: "secondary", className: "w-full md:w-auto" })}>
              {r.planCta}
            </a>
          </div>
        </div>
      ) : (
        <form className="flex flex-1 flex-col gap-4" noValidate onSubmit={submit} data-testid="reminders-form">
          <fieldset>
            <legend className="form-label">{r.topicsLegend}</legend>
            <div className="md:grid md:grid-cols-2 md:gap-x-4">
              {ALERT_TOPICS.map((t) => (
                <CheckField key={t} label={r.topics[t]} checked={topics.includes(t)} onChange={(on) => toggle(t, on)} name={`topic-${t}`} />
              ))}
            </div>
          </fieldset>
          <p className="text-ink-700 text-sm">
            {r.emailLine(email)} {r.langLine(lang === "en" ? "English" : "español")}
          </p>
          <p className="text-ink-700 text-sm">{topics.length === 0 ? r.noTopics : r.switchOff}</p>
          {failed && <FormAlert>{failed}</FormAlert>}
          {saved && (
            <p role="status" className="text-success-700 font-semibold" data-testid="reminders-saved">
              {r.saved}
            </p>
          )}
          {/* Los días y el botón comparten fila desde md; en móvil, uno bajo el otro (el botón, al final del formulario). */}
          <div className="mt-auto flex flex-col gap-4 pt-1 md:flex-row md:items-end md:justify-start md:gap-6">
            <div className="md:w-72">
              <label htmlFor={`${uid}-days`} className="form-label">
                {r.daysLabel}
              </label>
              <select id={`${uid}-days`} className="form-input" value={days} onChange={(e) => (setDays(Number(e.target.value)), setSaved(false))} data-testid="reminder-days">
                {REMINDER_DAYS.map((n) => (
                  <option key={n} value={n}>
                    {r.daysOption(n)}
                  </option>
                ))}
              </select>
            </div>
            <SubmitButton loading={loading} loadingLabel={r.saving} variant="secondary" className="w-full md:w-auto">
              {r.save}
            </SubmitButton>
          </div>
        </form>
      )}
    </Card>
  );
}
