import Link from "next/link";
import { connection } from "next/server";
import { AdminShell } from "@/components/admin/shell";
import { FilterField, inputClass, ResultNotice } from "@/components/admin/list";
import { buttonNeutral, buttonPrimary, buttonSecondary, Disclosure, EmptyState, PageHeader, Panel, Pill, StatCard, StatGrid, tableLink } from "@/components/admin/ui";
import { LIMIT_KEYS, PLAN_LIMITS, type LimitKey, type PartialLimits, type PlanLimits } from "@/content/plan-limits";
import { logAdmin } from "@/server/admin/audit";
import { errorLabel } from "@/server/billing/error-code";
import { loadHealth, stripeConfigured } from "@/server/admin/billing-ops";
import { fmtDate, fmtDateTime } from "@/server/admin/format";
import { adminMetadata, requireAdmin } from "@/server/admin/guard";
import { getEnforcement, listOverrides, listPlanConfig, type OverrideView, type PlanConfigView } from "@/server/admin/plans";
import { LIMIT_LABEL, NOTE_MAX, todayMadrid } from "@/server/admin/plans-form";
import { PLAN_IDS, PLAN_LABEL, type PlanId } from "@/server/admin/query";
import { deleteOverrideAction, discardEventAction, enforcementAction, reconcileDryRunAction, resetPlanLimitsAction, resolveDiscrepancyAction, retryEventsAction, saveOverrideAction, savePlanLimitsAction } from "./actions";

export const generateMetadata = adminMetadata("Planes y cortesías");

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
/** Cifra de un resultado (`?n=`): entero entre 0 y un millón; cualquier otra cosa es 0. */
const count = (v: string | string[] | undefined) => {
  const n = Number(first(v));
  return Number.isInteger(n) && n >= 0 && n <= 1_000_000 ? n : 0;
};

const limitText = (v: number | boolean | null | undefined) => (v === undefined ? "" : v === null ? "sin" : typeof v === "boolean" ? (v ? "on" : "off") : String(v));
const shown = (k: LimitKey, v: PlanLimits[LimitKey]) => (typeof v === "boolean" ? (v ? "incluida" : "no incluida") : v === null ? "sin límite" : k === "storageMb" ? `${v} MB` : String(v));
const summary = (l: PartialLimits) => {
  const parts = LIMIT_KEYS.filter((k) => l[k] !== undefined).map((k) => `${LIMIT_LABEL[k]}: ${shown(k, l[k] as PlanLimits[LimitKey])}`);
  return parts.length ? parts.join(" · ") : "—";
};

const KIND_LABEL: Record<string, string> = {
  state_mismatch: "Estado distinto al de Stripe",
  missing_local: "Stripe la tiene y aquí no consta",
  orphan_local: "Aquí consta y Stripe no la tiene",
  duplicate_live: "Dos suscripciones vivas (cobro doble)",
  unlinked_customer: "Cliente de Stripe sin cuenta",
};
const SUB_ID = /^sub_[A-Za-z0-9]{6,100}$/;
/** Suscripciones de Stripe implicadas en un duplicate_live: solo ids con forma de sub_…, nunca texto libre del detalle. */
function duplicateSubs(detail: Record<string, unknown>): { all: string[]; local: string | null } {
  // Dos formas: la de la conciliación (subscriptions + local_subscription) y la del webhook (kept_subscription + other_subscription).
  const isSub = (x: unknown): x is string => typeof x === "string" && SUB_ID.test(x);
  const raw = Array.isArray(detail.subscriptions) ? detail.subscriptions : [detail.kept_subscription, detail.other_subscription];
  const all = [...new Set(raw.filter(isSub))];
  const l = detail.local_subscription ?? detail.kept_subscription;
  return { all, local: isSub(l) ? l : null };
}
/** Campos que difieren, sin volcar el JSON del detalle. */
function detailFields(detail: Record<string, unknown>): string {
  const f = detail.fields;
  if (!Array.isArray(f)) return "—";
  const names = f.map((x) => (x && typeof x === "object" ? String((x as { field?: unknown }).field ?? "") : "")).filter(Boolean);
  return names.length ? names.join(", ") : "—";
}

const EVENT_STATUS: Record<string, string> = { received: "recibido", processing: "en proceso", failed: "fallido" };

function DuplicateSubs({ detail }: { detail: Record<string, unknown> }) {
  const { all, local } = duplicateSubs(detail);
  if (all.length === 0) return <>—</>;
  return (
    <>
      <span>Suscripciones vivas en Stripe: </span>
      {all.map((id, i) => (
        <span key={id}>
          {i > 0 ? ", " : ""}
          <span className="font-mono [overflow-wrap:anywhere]">{id}</span>
          {id === local ? " (la de la cuenta)" : ""}
        </span>
      ))}
    </>
  );
}

function LimitFields({ prefix, values, defaults }: { prefix: string; values: PartialLimits; defaults?: PlanLimits }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] gap-3">
      {LIMIT_KEYS.map((k) =>
        k === "apiPrivate" ? (
          <FilterField key={k} label={LIMIT_LABEL[k]}>
            <select name="apiPrivate" defaultValue={limitText(values.apiPrivate)} className={inputClass}>
              <option value="">{defaults ? `La del plan (${defaults.apiPrivate ? "incluida" : "no incluida"})` : "La del plan"}</option>
              <option value="on">Incluida</option>
              <option value="off">No incluida</option>
            </select>
          </FilterField>
        ) : (
          <FilterField key={k} label={LIMIT_LABEL[k]}>
            <input
              name={`limit_${k}`}
              defaultValue={limitText(values[k])}
              placeholder={defaults ? shown(k, defaults[k]).replace(" MB", "") : "el del plan"}
              inputMode="numeric"
              autoComplete="off"
              maxLength={8}
              aria-describedby={`${prefix}-ayuda`}
              className={inputClass}
            />
          </FilterField>
        ),
      )}
    </div>
  );
}

function PlanCard({ plan, config }: { plan: PlanId; config: PlanConfigView | undefined }) {
  const id = `plan-${plan}`;
  return (
    <Panel
      id={id}
      title={PLAN_LABEL[plan]}
      className="scroll-mt-4"
      actions={config ? <Pill tone="warning">valores propios</Pill> : <Pill>valores del código</Pill>}
    >
      <form action={savePlanLimitsAction} className="grid gap-3">
        <input type="hidden" name="plan" value={plan} />
        <LimitFields prefix={id} values={config?.limits ?? {}} defaults={PLAN_LIMITS[plan]} />
        <p id={`${id}-ayuda`} className="text-ink-500 text-xs">
          Vacío usa el valor del código (la sugerencia en gris). «sin» quita el tope de empresas o usuarios. Vacío en todos los campos restablece el plan.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={buttonPrimary}>Guardar {PLAN_LABEL[plan]}</button>
          <button type="submit" formAction={resetPlanLimitsAction} formNoValidate disabled={!config} className={buttonSecondary}>Restablecer</button>
        </div>
      </form>
    </Panel>
  );
}

function OverridesTable({ rows, now }: { rows: OverrideView[]; now: number }) {
  if (rows.length === 0) return <EmptyState icon="sliders" title="Ninguna cortesía concedida">Las cuentas siguen el plan de su suscripción, o Gratis.</EmptyState>;
  return (
    <div className="overflow-x-auto">
      <table>
        <thead>
          <tr>
            <th scope="col">Cuenta</th>
            <th scope="col">Plan concedido</th>
            <th scope="col">Límites propios</th>
            <th scope="col">Caduca</th>
            <th scope="col">Motivo (interno)</th>
            <th scope="col">Actualizada</th>
            <th scope="col"><span className="sr-only">Acción</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((o) => {
            const expired = o.expires_at !== null && new Date(o.expires_at).getTime() <= now;
            return (
              <tr key={o.user_id}>
                <td><Link href={`/admin/usuarios/${o.user_id}/`} className={`${tableLink} [overflow-wrap:anywhere]`}>{o.email ?? o.user_id}</Link></td>
                <td>{o.plan_override ? <Pill tone={expired ? "neutral" : "success"}>{PLAN_LABEL[o.plan_override] ?? o.plan_override}</Pill> : "—"}</td>
                <td className="max-w-64 text-xs">{summary(o.limits)}</td>
                <td className="tabular-nums">
                  {o.expires_at ? fmtDate(o.expires_at) : "sin caducidad"}
                  {expired ? <> <Pill tone="warning">caducada</Pill></> : null}
                </td>
                <td className="max-w-64 text-xs [overflow-wrap:anywhere]">{o.note ?? "—"}</td>
                <td className="tabular-nums">{fmtDateTime(o.updated_at)}</td>
                <td>
                  <form action={deleteOverrideAction}>
                    <input type="hidden" name="user_id" value={o.user_id} />
                    <button type="submit" className="adm-btn adm-btn-danger">Retirar<span className="sr-only"> la cortesía de {o.email ?? o.user_id}</span></button>
                  </form>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default async function AdminPlans({ searchParams }: Props) {
  await connection();
  const admin = await requireAdmin();
  const sp = await searchParams;
  await logAdmin(admin, "plans.view", "/admin/planes/");

  const [configs, overrides, enforced, health] = await Promise.all([listPlanConfig(admin), listOverrides(admin), getEnforcement(admin), loadHealth(admin)]);
  const configOf = new Map(configs.map((c) => [c.plan_id, c]));
  const stripeOn = stripeConfigured();
  const nowDate = new Date();
  const today = todayMadrid(nowDate);

  const n = count(sp.n);
  const messages: Record<string, { tone: "ok" | "error"; text: string }> = {
    // Solo si el estado real lo confirma: un ?r= copiado o reenviado no debe afirmar algo que ya no es cierto.
    ...(enforced ? { "limites-on": { tone: "ok", text: "Límites activados: la base de datos aplica los topes de cada plan." } } : { "limites-off": { tone: "ok", text: "Límites apagados: nada se limita." } }),
    "limites-sin-cobro": { tone: "error", text: "El cobro está apagado: encender los límites dejaría a todos con los topes de Gratis sin poder ampliar el plan. Marca la confirmación si de verdad quieres hacerlo." },
    guardado: { tone: "ok", text: "Límites guardados. Los topes numéricos se aplican cuando los límites están encendidos." },
    restablecido: { tone: "ok", text: "Plan restablecido a los valores del código." },
    limite: { tone: "error", text: "Algún límite no es válido: usa números enteros entre 0 y 10.000.000, o «sin» en empresas y usuarios." },
    cortesia: { tone: "ok", text: "Cortesía guardada." },
    "cortesia-retirada": { tone: "ok", text: "Cortesía retirada." },
    correo: { tone: "error", text: "Escribe un correo válido." },
    usuario: { tone: "error", text: "No hay ninguna cuenta con ese correo." },
    "cortesia-propia": { tone: "error", text: "No se puede conceder una cortesía a tu propia cuenta." },
    "cortesia-personal": { tone: "error", text: "No se puede conceder una cortesía a una cuenta de personal." },
    "cortesia-sin-confirmar": { tone: "error", text: "Esa cuenta no ha confirmado su correo: no se le puede conceder una cortesía hasta que lo haga." },
    "desajuste-resuelto": { tone: "ok", text: "Desajuste marcado como resuelto." },
    "desajuste-ignorado": { tone: "ok", text: "Desajuste ignorado." },
    "desajuste-sin-cambio": { tone: "error", text: "Ese desajuste ya no estaba abierto: no se ha cambiado nada." },
    "evento-descartado": { tone: "ok", text: "Evento descartado: no se volverá a procesar." },
    "evento-sin-cambio": { tone: "error", text: "Ese evento ya no se puede descartar (ya estaba tratado, se está procesando o no existe)." },
    plan: { tone: "error", text: "El plan no es válido." },
    motivo: { tone: "error", text: `El motivo es obligatorio y no puede pasar de ${NOTE_MAX} caracteres.` },
    fecha: { tone: "error", text: "La fecha de caducidad no es válida o ya ha pasado." },
    "sin-efecto": { tone: "error", text: "Indica un plan o al menos un límite: una cortesía vacía no hace nada." },
    "importaciones-sin-efecto": {
      tone: "error",
      text: "Gratis no incluye la importación de ventas: darle importaciones al mes no tiene ningún efecto. Concede el plan Control o indica otro límite.",
    },
    comprobado: { tone: "ok", text: `Comprobación en seco terminada: ${n} suscripciones revisadas, ${count(sp.d)} desajustes y ${count(sp.e)} errores. No se ha corregido ninguna suscripción: solo se han actualizado el informe y las marcas de última comprobación.` },
    reprocesado: { tone: "ok", text: `Eventos reprocesados: ${n} intentados, ${count(sp.ok)} correctos, ${count(sp.ko)} fallidos y ${count(sp.x)} caducados en Stripe (los cubre la conciliación).` },
    "sin-stripe": { tone: "error", text: "Stripe no está configurado en este entorno (STRIPE_SECRET_KEY)." },
    "en-curso": { tone: "error", text: "Ya hay una conciliación en curso: espera a que termine." },
    error: { tone: "error", text: "No se ha podido completar la operación. Inténtalo de nuevo; si persiste, mira el estado del sistema." },
  };

  return (
    <AdminShell current="plans">
      <PageHeader
        title="Planes y cortesías"
        description="Límites por plan, cortesías por cuenta, interruptor de aplicación de límites y desajustes con Stripe. Los importes de los planes no se editan aquí: salen de src/content/plans.ts y del Price de Stripe."
      />
      <ResultNotice result={first(sp.r)} messages={messages} />

      <div className="grid gap-5">
        <Panel
          id="limites"
          title="Aplicación de límites"
          description="billing_config.enforce_limits. Apagado, la base de datos no limita nada; encendido, aplica los topes del plan efectivo de cada cuenta."
          actions={<Pill tone={enforced ? "success" : "neutral"}>{enforced ? "encendida" : "apagada"}</Pill>}
        >
          {health.limitsMismatch === "enforce_without_billing" ? (
            <p role="alert" className="border-danger-700 mb-3 border bg-[#f5e1df] p-3 text-sm">
              Los límites están encendidos pero el cobro está apagado: la base de datos aplica los topes de Gratis y nadie puede ampliar el plan. Apaga los límites o abre el cobro.
            </p>
          ) : null}
          {health.limitsMismatch === "billing_without_enforce" ? (
            <p role="status" className="border-warning-700 mb-3 border bg-[#f5ebd8] p-3 text-sm">
              El cobro está abierto pero los límites siguen apagados: se cobra, pero los topes aún no se aplican. Antes de encenderlos, da de alta como cortesía a quien ya use la plataforma y deba conservar algo por encima de Gratis.
            </p>
          ) : null}
          <p className="text-ink-500 mb-3 text-sm">
            Cobro: <strong>{health.billingOn ? "abierto" : "apagado"}</strong>. Orden de puesta en marcha (docs/BILLING.md): primero el cobro, después las cortesías y solo entonces los límites; para apagar, al revés.
          </p>
          <form action={enforcementAction} className="flex flex-wrap items-center gap-3">
            <input type="hidden" name="enabled" value={enforced ? "off" : "on"} />
            {!enforced && !health.billingOn ? (
              <label className="flex min-h-9 items-center gap-2 text-sm">
                <input type="checkbox" name="confirm" className="size-4" />
                Entiendo que el cobro está apagado y que todos quedarían con los topes de Gratis
              </label>
            ) : null}
            <button type="submit" className={enforced ? buttonSecondary : buttonPrimary}>{enforced ? "Apagar los límites" : "Encender los límites"}</button>
          </form>
        </Panel>

        <section id="planes" aria-labelledby="planes-h" className="scroll-mt-4">
          <h2 id="planes-h" className="adm-overline text-ink-900 mb-2 font-bold">Límites por plan</h2>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,19rem),1fr))] items-stretch gap-5">
            {PLAN_IDS.map((p) => (
              <PlanCard key={p} plan={p} config={configOf.get(p)} />
            ))}
          </div>
        </section>

        <Panel id="cortesias" title="Cortesías por cuenta" description="Da acceso a un plan sin suscripción ni cobro durante un periodo: pruebas, acuerdos, el plan a medida de Empresa. Con el cobro abierto, la cuenta tiene el plan mayor entre su suscripción y la cortesía; los topes numéricos los aplica la base de datos con los límites encendidos." flush>
          <div className="border-sand-300 border-b p-3.5">
            <form action={saveOverrideAction} className="grid gap-3">
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] items-end gap-3">
                <FilterField label="Correo de la cuenta">
                  <input name="email" type="email" required maxLength={320} autoComplete="off" spellCheck={false} className={inputClass} />
                </FilterField>
                <FilterField label="Plan que se concede">
                  <select name="plan_override" defaultValue="control" className={inputClass}>
                    <option value="">Ninguno (solo límites)</option>
                    {PLAN_IDS.map((p) => (
                      <option key={p} value={p}>{PLAN_LABEL[p]}</option>
                    ))}
                  </select>
                </FilterField>
                <FilterField label="Caduca (vacío = sin caducidad)">
                  <input name="expires" type="date" min={today} className={inputClass} />
                </FilterField>
              </div>
              <FilterField label={`Motivo (obligatorio, interno, máximo ${NOTE_MAX} caracteres)`}>
                <textarea name="note" required maxLength={NOTE_MAX} rows={2} className="border-sand-500 w-full border bg-white p-2 text-sm" />
              </FilterField>
              <Disclosure title="Límites propios de esta cuenta (opcional)">
                <LimitFields prefix="cortesia" values={{}} />
                <p id="cortesia-ayuda" className="text-ink-500 mt-2 text-xs">Pisan los del plan solo para esta cuenta. Vacío = los del plan. Una cortesía vuelve a pedir el motivo cada vez que se actualiza.</p>
              </Disclosure>
              <div><button type="submit" className={buttonPrimary}>Conceder cortesía</button></div>
            </form>
          </div>
          <OverridesTable rows={overrides} now={nowDate.getTime()} />
        </Panel>

        <Panel
          id="desajustes"
          title="Desajustes con Stripe"
          description="Suscripciones locales frente a Stripe y eventos del webhook sin procesar. Corrigen las suscripciones el webhook y la conciliación periódica (POST /api/stripe/reconcile/); desde aquí se comprueba, se cierran desajustes a mano y se reprocesan o descartan eventos."
        >
          <StatGrid columns={4} label="Estado de la facturación">
            <StatCard label="Eventos fallidos" value={health.failedEvents} tone={health.failedEvents > 0 ? "danger" : "neutral"} />
            <StatCard label="Eventos atascados" value={health.stuckEvents} tone={health.stuckEvents > 0 ? "warning" : "neutral"} />
            <StatCard label="Desajustes abiertos" value={health.openDiscrepancies} tone={health.openDiscrepancies > 0 ? "danger" : "neutral"} />
            <StatCard label="Disputas y avisos de fraude (30 d)" value={health.riskEvents} tone={health.riskEvents > 0 ? "warning" : "neutral"} hint="Piden revisión humana" />
          </StatGrid>

          <p className="text-ink-500 mt-3 text-sm">
            {health.lastRun
              ? `Última comprobación: ${fmtDateTime(health.lastRun.started_at)} (${health.lastRun.trigger === "admin" ? "manual" : "periódica"}${health.lastRun.repair ? ", con corrección" : ", solo informe"}): ${health.lastRun.checked} revisadas, ${health.lastRun.discrepancies} desajustes, ${health.lastRun.repaired} corregidos.`
              : "Todavía no se ha ejecutado ninguna comprobación."}
          </p>
          {!stripeOn ? <p role="status" className="text-ink-500 mt-1 text-sm">Stripe no está configurado en este entorno: las dos operaciones de abajo no pueden ejecutarse.</p> : null}
          <div className="mt-3 flex flex-wrap gap-2">
            <form action={reconcileDryRunAction}>
              <button type="submit" disabled={!stripeOn} className={buttonPrimary}>Comprobar ahora (sin corregir)</button>
            </form>
            <form action={retryEventsAction}>
              <button type="submit" disabled={!stripeOn || health.events.length === 0} className={buttonNeutral}>Reprocesar todos los eventos pendientes</button>
            </form>
          </div>
          <p className="text-ink-500 mt-2 text-xs">
            No corrige ninguna suscripción: anota el informe y las marcas de última comprobación, y cierra los desajustes que ya no difieren. Reprocesar todos empieza por los eventos más recientes (hasta 50).
          </p>

          <h3 className="text-ink-900 mt-5 mb-2 text-sm font-bold">Desajustes abiertos</h3>
          {health.discrepancies.length === 0 ? (
            <p className="text-ink-500 text-sm">Ningún desajuste abierto.</p>
          ) : (
            <div className="border-sand-300 overflow-x-auto border">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Tipo</th>
                    <th scope="col">Cuenta</th>
                    <th scope="col">Cliente de Stripe</th>
                    <th scope="col">Campos</th>
                    <th scope="col">Detectado</th>
                    <th scope="col">Cerrar a mano</th>
                  </tr>
                </thead>
                <tbody>
                  {health.discrepancies.map((d) => (
                    <tr key={d.id}>
                      <td>{KIND_LABEL[d.kind] ?? d.kind}</td>
                      <td>{d.user_id ? <Link href={`/admin/usuarios/${d.user_id}/`} className={tableLink}>Ver cuenta</Link> : "—"}</td>
                      <td className="font-mono text-xs [overflow-wrap:anywhere]">{d.stripe_customer_id ?? "—"}</td>
                      <td className="text-xs">{d.kind === "duplicate_live" ? <DuplicateSubs detail={d.detail} /> : detailFields(d.detail)}</td>
                      <td className="tabular-nums">{fmtDateTime(d.detected_at)}</td>
                      <td>
                        <form action={resolveDiscrepancyAction} className="grid min-w-52 gap-1.5">
                          <input type="hidden" name="id" value={d.id} />
                          <label className="grid gap-1 text-xs">
                            <span className="sr-only">Motivo para cerrar el desajuste «{KIND_LABEL[d.kind] ?? d.kind}» detectado {fmtDateTime(d.detected_at)}</span>
                            <input name="reason" required maxLength={NOTE_MAX} autoComplete="off" placeholder="Motivo (interno)" className={inputClass} />
                          </label>
                          <div className="flex flex-wrap gap-2">
                            <button type="submit" name="resolution" value="repaired" className={buttonSecondary}>Ya resuelto<span className="sr-only"> ({KIND_LABEL[d.kind] ?? d.kind})</span></button>
                            <button type="submit" name="resolution" value="ignored" className={buttonNeutral}>Ignorar<span className="sr-only"> ({KIND_LABEL[d.kind] ?? d.kind})</span></button>
                          </div>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <h3 className="text-ink-900 mt-5 mb-2 text-sm font-bold">Eventos del webhook sin procesar</h3>
          {health.events.length === 0 ? (
            <p className="text-ink-500 text-sm">Ningún evento pendiente.</p>
          ) : (
            <div className="border-sand-300 overflow-x-auto border">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Evento</th>
                    <th scope="col">Tipo</th>
                    <th scope="col">Estado</th>
                    <th scope="col">Intentos</th>
                    <th scope="col">Último error</th>
                    <th scope="col">Actualizado</th>
                    <th scope="col"><span className="sr-only">Acción</span></th>
                  </tr>
                </thead>
                <tbody>
                  {health.events.map((e) => (
                    <tr key={e.event_id}>
                      <td className="font-mono text-xs [overflow-wrap:anywhere]">{e.event_id}</td>
                      <td className="text-xs [overflow-wrap:anywhere]">{e.type}</td>
                      <td><Pill tone={e.status === "failed" ? "danger" : "warning"}>{EVENT_STATUS[e.status] ?? e.status}</Pill></td>
                      <td className="tabular-nums">{e.attempts}</td>
                      <td className="max-w-64 text-xs [overflow-wrap:anywhere]">{errorLabel(e.last_error) || "—"}</td>
                      <td className="tabular-nums">{fmtDateTime(e.updated_at)}</td>
                      <td>
                        <div className="grid min-w-52 gap-2">
                          <form action={retryEventsAction}>
                            <input type="hidden" name="event_id" value={e.event_id} />
                            <button type="submit" disabled={!stripeOn} className={buttonSecondary}>Reprocesar<span className="sr-only"> {e.event_id}</span></button>
                          </form>
                          <form action={discardEventAction} className="grid gap-1.5">
                            <input type="hidden" name="event_id" value={e.event_id} />
                            <label className="grid gap-1 text-xs">
                              <span className="sr-only">Motivo del descarte de {e.event_id}</span>
                              <input name="reason" required maxLength={NOTE_MAX} autoComplete="off" placeholder="Motivo para descartarlo" className={inputClass} />
                            </label>
                            <div><button type="submit" className="adm-btn adm-btn-danger">Descartar<span className="sr-only"> {e.event_id}</span></button></div>
                          </form>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </AdminShell>
  );
}
