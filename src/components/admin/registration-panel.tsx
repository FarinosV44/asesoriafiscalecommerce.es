import { setRegistrationItemAction, setRegistrationPhaseAction, setRegistrationTypeAction } from "@/app/admin/(panel)/gestion/actions";
import { FilterField, inputClass } from "@/components/admin/list";
import { buttonPrimary, buttonSecondary, Panel, Pill } from "@/components/admin/ui";
import { PremiumSelect } from "@/components/app/ui";
import { PHASE_LABEL_ES, trackerCopy } from "@/content/platform/registration-tracker-copy";
import { checkTransition, currentPhase, fullMap, madridDay, NA_PHASES, NOTE_MAX, PHASES, type PhaseId, type PhaseStatus, type TransitionError } from "@/lib/registration/phases";
import { checklistFor, COMPANY_TYPE_LABEL, COMPANY_TYPES, type CompanyType, type ItemStatus } from "@/server/registration/checklist-content";
import type { TrackerView } from "@/server/registration/data";

/**
 * Seguimiento del alta de un encargo en el panel (D-095): tipo de empresa, siete fases y lista de documentos. Un clic por fase («Marcar hecha»,
 * «No aplica», «Reabrir») con fecha y nota opcional; un clic por documento. Los botones que la base de datos rechazaría (orden de las fases)
 * salen desactivados con el motivo. Solo español: el panel es interno. La nota de cada fase LA VE EL CLIENTE en su área privada.
 */
const WHY: Record<TransitionError, string> = {
  invalid: "No válido",
  na: "Esta fase no admite «no aplica»",
  date: "Fecha no válida",
  date_order: "La fecha no puede ir antes de la de una fase anterior hecha ni después de la de una posterior hecha",
  order: "Antes hay que completar las fases anteriores",
  reopen: "Antes hay que reabrir las fases posteriores",
  note: "Nota no válida",
};
const STATUS_LABEL: Record<PhaseStatus, string> = { pending: "Pendiente", done: "Hecha", not_applicable: "No aplica" };
const STATUS_TONE: Record<PhaseStatus, "neutral" | "success" | "info"> = { pending: "neutral", done: "success", not_applicable: "info" };
const ITEM_LABEL: Record<ItemStatus, string> = { pending: "Pendiente", received: "Recibido", not_applicable: "No aplica" };
const ITEM_TONE: Record<ItemStatus, "neutral" | "success" | "info"> = { pending: "neutral", received: "success", not_applicable: "info" };
const ITEMS: readonly ItemStatus[] = ["pending", "received", "not_applicable"];

export function RegistrationPanel({ engagementId, tracker, closed, draft = false }: { engagementId: string; tracker: TrackerView; closed: boolean; draft?: boolean }) {
  // Un encargo cerrado o todavía en borrador no admite cambios (la base de datos los rechaza): se ve, sin botones.
  const locked = closed || draft;
  const today = madridDay();
  const phases = fullMap(tracker.phases);
  const current = currentPhase(tracker.phases);
  const copy = trackerCopy("es");
  const list = tracker.companyType ? checklistFor(tracker.companyType) : null;
  const received = list ? list.items.filter((i) => tracker.items[i.id] === "received").length : 0;

  return (
    <Panel
      id="seguimiento"
      className="mt-5"
      title="Seguimiento del alta"
      description={closed ? "Encargo cerrado: el seguimiento ya no admite cambios." : draft ? "Encargo en borrador: el seguimiento empieza cuando se envía al cliente. Aún no se puede cambiar nada." : "El cliente ve cada fase en su área privada, sin poder editarla, y recibe un correo cuando cambia. La nota de cada fase la ve el cliente."}
    >
      <form action={setRegistrationTypeAction} className="mb-6 flex flex-wrap items-end gap-3">
        <input type="hidden" name="id" value={engagementId} />
        <PremiumSelect
          name="company_type"
          label="Tipo de empresa (decide la lista de documentos)"
          defaultValue={tracker.companyType ?? ""}
          className="max-w-md"
          disabled={locked}
          options={[{ value: "", label: "Sin elegir" }, ...COMPANY_TYPES.map((t) => ({ value: t, label: COMPANY_TYPE_LABEL[t].es }))]}
        />
        <button type="submit" className={buttonSecondary} disabled={locked}>Guardar tipo</button>
      </form>

      <h3 className="mb-2 text-sm font-semibold">Fases</h3>
      <ol className="grid gap-3">
        {PHASES.map((p, i) => {
          const s = phases[p];
          const legal = copy.legalNotes[p];
          const block = (to: PhaseStatus): string | null => {
            const e = checkTransition(tracker.phases, p, to, to === "done" ? today : null, today);
            return e ? WHY[e] : null;
          };
          // Motivo VISIBLE de cada botón desactivado (no solo en un title, que no se ve con el teclado ni en el móvil).
          const reasons: string[] = [];
          if (s.status !== "done" && block("done")) reasons.push(`«Marcar hecha»: ${block("done")}`);
          if (NA_PHASES.includes(p) && s.status !== "not_applicable" && block("not_applicable")) reasons.push(`«No aplica»: ${block("not_applicable")}`);
          if (s.status !== "pending" && block("pending")) reasons.push(`«Reabrir»: ${block("pending")}`);
          const blockedText = reasons.join(". ");
          return (
            <li key={p} className="border-sand-300 border bg-white p-3 text-sm" aria-current={current === p ? "step" : undefined} data-phase={p}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{i + 1}. {PHASE_LABEL_ES[p]}</span>
                <Pill tone={STATUS_TONE[s.status]}>{STATUS_LABEL[s.status]}</Pill>
                {s.on ? <span className="text-ink-500 text-xs">el {s.on}</span> : null}
                {current === p ? <Pill tone="coral">Fase actual</Pill> : null}
              </div>
              {s.note ? <p className="text-ink-700 mt-1 [overflow-wrap:anywhere]">Nota: {s.note}</p> : null}
              {legal ? <p className="text-ink-500 mt-1 text-xs">Plazo legal: {legal.text} ({legal.cite}; pendiente de contrastar con el BOE consolidado)</p> : null}
              {p === "vies_active" ? <p className="text-ink-500 mt-1 text-xs">Hoy se marca a mano. Cuando exista el monitor de VIES podrá marcarse solo (ver src/server/admin/registration-tracker.ts).</p> : null}
              {locked ? null : (
                <form action={setRegistrationPhaseAction} className="mt-3 grid gap-2 sm:grid-cols-[10rem_1fr_8rem]">
                  <input type="hidden" name="id" value={engagementId} />
                  <input type="hidden" name="phase" value={p} />
                  {/* Botón por defecto desactivado y oculto: un Intro en la fecha o la nota NO envía el formulario (no marca la fase hecha por accidente). */}
                  <button type="submit" disabled hidden tabIndex={-1} aria-hidden="true" />
                  <FilterField label="Fecha del hito (vacía = hoy)">
                    <input name="on" type="date" max={today} defaultValue={s.on ?? ""} className={inputClass} />
                  </FilterField>
                  <FilterField label={`Nota para el cliente (opcional, máximo ${NOTE_MAX})`}>
                    <input name="note" maxLength={NOTE_MAX} defaultValue={s.note ?? ""} autoComplete="off" className={inputClass} />
                  </FilterField>
                  <PremiumSelect
                    name="lang"
                    label="Idioma del correo"
                    defaultValue="en"
                    options={[
                      { value: "en", label: "English" },
                      { value: "es", label: "Español" },
                    ]}
                  />
                  <div className="flex flex-wrap gap-2 sm:col-span-3">
                    {s.status !== "done" ? <button type="submit" name="to" value="done" className={buttonPrimary} disabled={block("done") !== null} aria-describedby={blockedText ? `why-${p}` : undefined}>Marcar hecha</button> : <button type="submit" name="to" value="done" className={buttonSecondary} title="Cambia la fecha o la nota">Guardar cambios</button>}
                    {NA_PHASES.includes(p) ? (
                      <button type="submit" name="to" value="not_applicable" className={buttonSecondary} disabled={s.status === "not_applicable" || block("not_applicable") !== null} aria-describedby={blockedText ? `why-${p}` : undefined}>No aplica</button>
                    ) : null}
                    {s.status !== "pending" ? <button type="submit" name="to" value="pending" className={buttonSecondary} disabled={block("pending") !== null} aria-describedby={blockedText ? `why-${p}` : undefined}>Reabrir</button> : null}
                  </div>
                  {blockedText ? <p id={`why-${p}`} className="text-ink-500 text-xs sm:col-span-3">{blockedText}</p> : null}
                </form>
              )}
            </li>
          );
        })}
      </ol>

      <h3 className="mt-6 mb-2 text-sm font-semibold">Documentos de la lista{list ? ` · ${received} de ${list.items.length} recibidos` : ""}</h3>
      {list === null ? (
        <p className="text-ink-500 text-sm">Elige el tipo de empresa para ver la lista de documentos de este encargo.</p>
      ) : (
        <>
          <ul className="grid gap-3">
            {list.items.map((it) => {
              const st: ItemStatus = tracker.items[it.id] ?? "pending";
              return (
                <li key={it.id} className="border-sand-300 border bg-white p-3 text-sm" data-item={it.id}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold [overflow-wrap:anywhere]">{it.title.es}</span>
                    <Pill tone={it.requirement === "mandatory" ? "coral" : "neutral"}>{copy.checklist.requirement[it.requirement]}</Pill>
                    <Pill tone={ITEM_TONE[st]}>{ITEM_LABEL[st]}</Pill>
                    {it.upload === null ? <Pill tone="warning">No se sube a la app (identidad)</Pill> : null}
                  </div>
                  {locked ? null : (
                    <form action={setRegistrationItemAction} className="mt-2 flex flex-wrap gap-2">
                      <input type="hidden" name="id" value={engagementId} />
                      <input type="hidden" name="item" value={it.id} />
                      {ITEMS.filter((x) => x !== st).map((x) => (
                        <button key={x} type="submit" name="to" value={x} className={x === "received" ? buttonPrimary : buttonSecondary}>{x === "pending" ? "Volver a pendiente" : x === "received" ? "Marcar recibido" : "No aplica"}</button>
                      ))}
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="text-ink-500 mt-3 text-xs">Lista {tracker.companyType ? COMPANY_TYPE_LABEL[tracker.companyType as CompanyType].es.toLowerCase() : ""}. Contenido pendiente de revisión jurídica (docs/LEGAL-REVIEW.md).</p>
        </>
      )}
    </Panel>
  );
}
