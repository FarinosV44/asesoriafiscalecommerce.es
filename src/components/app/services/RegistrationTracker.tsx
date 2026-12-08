import { AppLink, Card, Pill, type PillTone } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { documentsCopy } from "@/content/platform/documents-copy";
import { trackerCopy } from "@/content/platform/registration-tracker-copy";
import type { PlatformLang } from "@/lib/platform-lang";
import { currentPhase, fullMap, PHASES, type PhaseStatus } from "@/lib/registration/phases";
import { checklistFor, COMPANY_TYPE_LABEL, REVIEW_LINE, type ItemStatus } from "@/server/registration/checklist-content";
import type { TrackerView } from "@/server/registration/data";
import { formatDay } from "@/server/services/views";

const PHASE_TONE: Record<PhaseStatus, PillTone> = { pending: "neutral", done: "ok", not_applicable: "neutral" };
const ITEM_TONE: Record<ItemStatus, PillTone> = { pending: "neutral", received: "ok", not_applicable: "neutral" };

/**
 * Seguimiento del alta de un encargo, SOLO LECTURA (D-093): las siete fases con su estado, fecha, nota del equipo y, donde una fuente oficial lo
 * dice, el plazo legal; y la lista de documentos del tipo de empresa con el estado de cada uno. Componente de servidor: la lista de documentos
 * (checklist-content) no viaja al navegador. La fase actual lleva `aria-current="step"`. Tarjetas a la misma altura (`h-full` en una rejilla),
 * texto que se parte (`wrap-anywhere`) y ninguna anchura fija, de 320 a 1920 px.
 */
export function RegistrationTracker({ lang, tracker }: { lang: PlatformLang; tracker: TrackerView }) {
  const c = trackerCopy(lang);
  const docs = documentsCopy(lang);
  const phases = fullMap(tracker.phases);
  const current = currentPhase(tracker.phases);
  const list = tracker.companyType ? checklistFor(tracker.companyType) : null;
  const received = list ? list.items.filter((i) => tracker.items[i.id] === "received").length : 0;

  return (
    <div className="space-y-6">
      {!tracker.started ? (
        <Card surface="muted" testId="tracker-not-started">
          <p>{c.notStarted}</p>
        </Card>
      ) : null}

      <Card title={c.phasesTitle} description={c.phasesLead} id="avance" testId="tracker-phases">
        <ol className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {PHASES.map((p, i) => {
            const s = phases[p];
            const legal = c.legalNotes[p];
            const isCurrent = current === p && tracker.started;
            return (
              <li
                key={p}
                aria-current={isCurrent ? "step" : undefined}
                data-phase={p}
                data-status={s.status}
                className={`rounded-card flex h-full min-w-0 flex-col border p-4 ${isCurrent ? "border-coral-100 bg-coral-50/70" : "border-sand-300 bg-cream-50"}`}
              >
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-ink-700 text-sm font-semibold" aria-hidden="true">
                    {i + 1}
                  </span>
                  <h3 className="wrap-anywhere min-w-0 text-base font-semibold">{c.phases[p].label}</h3>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Pill tone={PHASE_TONE[s.status]}>{c.status[s.status]}</Pill>
                  {isCurrent ? <Pill tone="info">{c.current}</Pill> : null}
                  {s.status === "done" && s.on ? <time dateTime={s.on} className="text-ink-700 text-sm">{c.onDate(formatDay(s.on, lang))}</time> : null}
                </div>
                <p className="text-ink-700 wrap-anywhere mt-2 text-sm">{c.phases[p].hint}</p>
                {s.note ? (
                  <p className="wrap-anywhere mt-2 text-sm">
                    <span className="font-semibold">{c.teamNote}: </span>
                    {s.note}
                  </p>
                ) : null}
                {legal ? (
                  <p className="border-sand-300 wrap-anywhere mt-auto border-t pt-3 text-sm" data-testid="legal-note">
                    <span className="font-semibold">{c.legalLabel}: </span>
                    {legal.text} <span className="text-ink-700">({legal.cite})</span>
                  </p>
                ) : null}
              </li>
            );
          })}
        </ol>
      </Card>

      <Card
        title={c.checklist.title}
        description={list ? `${c.checklist.typeLabel}: ${COMPANY_TYPE_LABEL[list.type][lang]}` : undefined}
        actions={list ? <Pill tone="neutral">{c.checklist.summary(received, list.items.length)}</Pill> : undefined}
        id="documentos"
        testId="tracker-checklist"
      >
        <p className="text-ink-700 mb-4 max-w-3xl">{c.checklist.lead}</p>
        {list === null ? (
          <p data-testid="checklist-pick-type">{c.checklist.pickType}</p>
        ) : (
          <>
            {list.note ? <p className="text-ink-700 mb-4 max-w-3xl text-sm">{list.note[lang]}</p> : null}
            <ul className="grid gap-4 lg:grid-cols-2">
              {list.items.map((it) => {
                const st: ItemStatus = tracker.items[it.id] ?? "pending";
                return (
                  <li key={it.id} data-item={it.id} data-status={st} className="border-sand-300 bg-cream-50 rounded-card flex h-full min-w-0 flex-col border p-4">
                    <h3 className="wrap-anywhere text-base font-semibold">{it.title[lang]}</h3>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <Pill tone={it.requirement === "mandatory" ? "info" : "neutral"}>{c.checklist.requirement[it.requirement]}</Pill>
                      <Pill tone={ITEM_TONE[st]}>{c.checklist.itemStatus[st]}</Pill>
                    </div>
                    <dl className="mt-3 space-y-2 text-sm">
                      <div>
                        <dt className="font-semibold">{c.checklist.why}</dt>
                        <dd className="text-ink-700 wrap-anywhere">{it.why[lang]}</dd>
                      </div>
                      <div>
                        <dt className="font-semibold">{c.checklist.issuer}</dt>
                        <dd className="text-ink-700 wrap-anywhere">{it.issuer[lang]}</dd>
                      </div>
                      <div>
                        <dt className="font-semibold">{c.checklist.source}</dt>
                        <dd className="text-ink-700 wrap-anywhere">
                          {it.source.url ? (
                            <AppLink href={it.source.url} rel="noopener noreferrer" target="_blank" className="underline underline-offset-4">
                              {it.source.label[lang]}
                            </AppLink>
                          ) : (
                            it.source.label[lang]
                          )}
                          {it.source.check === "to_verify" ? <span> ({c.checklist.sourceToVerify})</span> : null}
                        </dd>
                      </div>
                    </dl>
                    <div className="mt-auto pt-3 text-sm">
                      {it.upload ? (
                        st === "pending" ? (
                          <>
                            <p className="text-ink-700">{c.checklist.uploadVia(docs.categories[it.upload])}</p>
                            <p className="mt-2">
                              <AppLink href="/app/documentos/" className={buttonClasses({ variant: "secondary", className: "w-full sm:w-auto" })}>
                                {c.checklist.uploadLink}
                                <span className="sr-only"> · {it.title[lang]}</span>
                              </AppLink>
                            </p>
                          </>
                        ) : null
                      ) : (
                        <p className="text-ink-700">{c.checklist.noUpload}</p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="text-ink-700 mt-4 max-w-3xl text-sm" data-testid="checklist-review-line">
              {REVIEW_LINE[lang]}
            </p>
            <p className="mt-2">
              <Pill tone="warn">{c.checklist.pendingReview}</Pill>
            </p>
          </>
        )}
      </Card>
    </div>
  );
}
