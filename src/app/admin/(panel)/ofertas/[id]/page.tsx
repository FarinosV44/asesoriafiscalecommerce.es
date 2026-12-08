import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { anonymiseOfferAction, cancelOfferAction, cancelOfferSubscriptionAction, declineOfferAction, sendOfferAction } from "@/app/admin/(panel)/ofertas/actions";
import { AdminShell } from "@/components/admin/shell";
import { FilterField, inputClass, ResultNotice } from "@/components/admin/list";
import { SendOfferPanel } from "@/components/admin/send-offer-panel";
import { SubmitButton } from "@/components/admin/submit-button";
import { buttonSecondary, DefinitionList, Disclosure, EmptyState, PageHeader, Panel, Pill } from "@/components/admin/ui";
import { introLine, minusCents, SUPLIDOS_NOTE } from "@/lib/offers/copy";
import { formatCents } from "@/lib/offers/money";
import { computeOfferTotals, itemKind, lineCents } from "@/lib/offers/totals";
import { fmtDateTime } from "@/server/admin/format";
import { adminMetadata, requireAdmin } from "@/server/admin/guard";
import { offerActor, offerAuditTrail, offerDeps, trailActionLabel, trailDetail } from "@/server/admin/offers";
import { LIMIT_LABEL } from "@/server/admin/plans-form";
import { isUuid } from "@/server/admin/query";
import { OFFER_RECURRING_PORTAL_READY } from "@/server/offers/checkout-params";
import { hasSettlingPayment, type OfferDetail } from "@/server/offers/detail";
import { INTERVAL_LABEL, INTERVAL_SUFFIX, OFFER_NOTICES, STATUS_HELP, STATUS_LABEL, STATUS_TONE } from "@/server/offers/labels";
import { readOfferDetail } from "@/server/offers/staff-ops";
import { LIMIT_KEYS } from "@/content/plan-limits";

export const generateMetadata = adminMetadata("Oferta");

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

const ZERO_UUID = "00000000-0000-0000-0000-000000000000";
const SESSION_STATE: Record<string, string> = { open: "Abierta", completed: "Completada", expired: "Caducada", failed: "Fallida" };
const mono = "font-mono text-xs [overflow-wrap:anywhere]";
/** Etiqueta de las partidas que no son un honorario (los honorarios no llevan etiqueta). */
const KIND_TAG: Record<string, string> = { suplido: "suplido, informativo", discount: "descuento" };

function limitsSummary(d: OfferDetail): string {
  const parts = LIMIT_KEYS.filter((k) => d.plan_limits[k] !== undefined).map((k) => {
    const v = d.plan_limits[k];
    const shown = typeof v === "boolean" ? (v ? "incluida" : "no incluida") : v === null ? "sin límite" : k === "storageMb" ? `${String(v)} MB` : String(v);
    return `${LIMIT_LABEL[k]}: ${shown}`;
  });
  return parts.length ? parts.join(" · ") : "los del plan Empresa";
}

export default async function AdminOffer({ params, searchParams }: Props) {
  await connection();
  const admin = await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  if (!isUuid(id)) notFound();
  // La lectura de la ficha (contiene datos personales) la audita la función SQL en la misma transacción.
  const d = await readOfferDetail(offerDeps(admin), offerActor(admin), id.toLowerCase());
  if (!d) notFound();
  const trail = await offerAuditTrail(admin, d.id);

  const status = d.status;
  const stored = d.stored_status;
  const totals = computeOfferTotals(d.items);
  const settling = hasSettlingPayment(d);
  const anonymised = d.anonymised_at !== null;
  const recurring = d.billing_interval !== "one_off";
  const sendable = stored === "draft" || ((stored === "sent" || stored === "viewed") && status !== "expired");
  const blockedReason = recurring && !OFFER_RECURRING_PORTAL_READY ? "Esta oferta es de cuota recurrente y esas ofertas están cerradas hasta que el portal de Stripe impida al cliente cancelar la cuota por su cuenta (unidad PLANUI). El destinatario no podría pagarla: no se envía." : null;
  const cancellable = stored === "draft" || stored === "sent" || stored === "viewed" || stored === "accepted";
  const canDecline = stored === "paid";
  // Rechazada pero la devolución aún no consta confirmada (Stripe falló o no estaba configurado): se puede reintentar, no se devuelve dos veces.
  const retryRefund = stored === "declined";
  const hasMoney = stored === "paid" || stored === "declined" || stored === "refunded";
  const erasable = !anonymised && ["expired", "cancelled", "paid", "declined", "refunded"].includes(stored);
  const cancelledBy = d.cancelled_by === ZERO_UUID ? "el sistema (cancelación automática)" : d.cancelled_by ? "el personal" : null;

  const timeline: { label: string; at: string | null; extra?: string }[] = [
    { label: "Creada", at: d.created_at },
    { label: d.send_count > 1 ? `Enviada (${d.send_count} envíos; último)` : "Enviada", at: d.send_count > 1 ? d.last_sent_at : d.sent_at },
    { label: "Vista por el destinatario", at: d.first_viewed_at },
    { label: "Aceptada", at: d.accepted_at, extra: d.accepted_by_email ? `por ${d.accepted_by_email}` : undefined },
    { label: "Pagada", at: d.paid_at },
    { label: "Encargo rechazado", at: d.declined_at },
    { label: "Devuelta", at: d.refunded_at },
    { label: "Cancelada", at: d.cancelled_at, extra: cancelledBy ? `por ${cancelledBy}` : undefined },
    { label: "Baja de la cuota pedida por ECC", at: d.sub_cancel_at, extra: "pendiente de confirmar" },
    { label: "Anonimizada", at: d.anonymised_at },
  ];

  return (
    <AdminShell current="offers">
      <PageHeader
        back={{ href: "/admin/ofertas/", label: "Ofertas" }}
        title={<span className="[overflow-wrap:anywhere]">{d.title}</span>}
        description={<span className="font-mono text-xs">{d.reference}</span>}
        badges={
          <>
            <Pill tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Pill>
            <Pill>{INTERVAL_LABEL[d.billing_interval]}</Pill>
            {d.grants_plan ? <Pill>Plan Empresa</Pill> : null}
          </>
        }
      />
      <ResultNotice result={first(sp.r)} messages={OFFER_NOTICES} />
      {settling ? (
        <p role="alert" className="border-warning-700 mb-4 border bg-[#f5ebd8] p-3 text-sm">
          Pago en curso: una sesión de pago consta completada pero el cobro aún no se ha liquidado (transferencia o SEPA). Hasta que Stripe lo confirme o lo rechace, la oferta no se cancela sola. Si pasan más de 7 días, revisa el cobro en Stripe.
        </p>
      ) : null}
      {status === "expired" && stored !== "expired" ? (
        <p role="status" className="border-sand-300 mb-4 border bg-white p-3 text-sm">El enlace ha vencido; la tarea periódica la marcará como caducada. Ya no se puede reenviar: crea otra oferta.</p>
      ) : null}

      {/* Aquí aparece, a todo el ancho, el enlace de un solo uso tras enviar o reenviar (lo pinta SendOfferPanel). */}
      <div id="enlace-oferta" />

      {/* Por debajo de xl las columnas se disuelven (contents) y se ordenan por grupos: enviar/editar, resumen y partidas, acciones destructivas, el resto. */}
      <div className="grid items-start gap-5 xl:grid-cols-3">
        <div className="grid min-w-0 gap-5 max-xl:contents xl:col-span-2">
          <div className="grid min-w-0 gap-5 empty:hidden max-xl:order-2">
          <Panel title="Resumen" description={STATUS_HELP[status]}>
            <DefinitionList
              items={[
                { label: "Correo del destinatario", value: <span className="[overflow-wrap:anywhere]">{anonymised ? "anonimizado" : d.recipient_email}</span> },
                { label: "Nombre o empresa", value: anonymised ? "anonimizado" : (d.recipient_name ?? "—") },
                { label: "Importe que se cobra (sin IVA)", value: <strong className="tabular-nums">{formatCents(d.amount_cents)}{INTERVAL_SUFFIX[d.billing_interval]}</strong> },
                ...(totals.intro ? [{ label: "Precio de entrada", value: introLine(totals.intro, d.billing_interval, "es") }] : []),
                ...(totals.suplidosCents > 0 ? [{ label: "Suplidos estimados (aparte, sin IVA)", value: <span className="tabular-nums">{formatCents(totals.suplidosCents)}</span> }] : []),
                { label: "Cobro", value: INTERVAL_LABEL[d.billing_interval] },
                { label: "Plan incluido", value: d.grants_plan ? `Empresa · ${limitsSummary(d)}` : "Ninguno" },
                { label: "Plantilla de encargo", value: d.engagement_template ?? "—" },
                { label: "Vigencia del enlace", value: `${d.validity_days} días` },
                { label: "Caduca", value: d.expires_at ? fmtDateTime(d.expires_at) : "—" },
                { label: "Versión de términos", value: d.terms_version ?? "—" },
                { label: "Huella del contenido (sha256)", value: d.content_sha256 ? <span className={mono}>{d.content_sha256}</span> : "—" },
              ]}
            />
            <p className="text-ink-500 mt-3 text-xs">El IVA no está incluido: lo calcula Stripe Tax con el país y el NIF-IVA del cliente cuando paga (D-065).</p>
            {totals.suplidosCents > 0 ? <p className="text-ink-500 mt-1 text-xs">{SUPLIDOS_NOTE.es}</p> : null}
          </Panel>

          <Panel title="Partidas" description="Importes sin IVA. Los suplidos son informativos: no suman al importe que se cobra." flush>
            <div className="hidden overflow-x-auto sm:block">
            <table>
              <thead>
                <tr>
                  <th scope="col">Descripción</th>
                  <th scope="col" className="text-right">Cantidad</th>
                  <th scope="col" className="text-right">Unitario</th>
                  <th scope="col" className="text-right">Importe</th>
                </tr>
              </thead>
              <tbody>
                {d.items.map((i, n) => (
                  <tr key={n}>
                    <td className="[overflow-wrap:anywhere]">
                      {i.description}
                      {KIND_TAG[itemKind(i)] ? <span className="text-ink-500 ml-2 text-xs">({KIND_TAG[itemKind(i)]}{i.periods ? `, ${i.periods} periodos` : ""})</span> : null}
                    </td>
                    <td className="text-right tabular-nums">{i.quantity}</td>
                    <td className="text-right whitespace-nowrap tabular-nums">{formatCents(i.unit_amount_cents)}</td>
                    <td className="text-right whitespace-nowrap tabular-nums">{itemKind(i) === "discount" ? minusCents(lineCents(i), "es") : formatCents(lineCents(i))}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" colSpan={3} className="px-3 py-2 text-right text-sm">Honorarios con descuento (sin IVA)</th>
                  <td className="px-3 py-2 text-right font-bold whitespace-nowrap tabular-nums">{formatCents(d.amount_cents)}</td>
                </tr>
                <tr>
                  <th scope="row" colSpan={3} className="px-3 py-2 text-right text-sm">{d.billing_interval === "one_off" ? "IVA 21 % orientativo sobre los honorarios" : "IVA 21 % orientativo sobre la primera cuota"}</th>
                  <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{formatCents(totals.vatCents)}</td>
                </tr>
                {totals.suplidosCents > 0 ? (
                  <tr>
                    <th scope="row" colSpan={3} className="px-3 py-2 text-right text-sm">Suplidos estimados (aparte, sin IVA de ECC)</th>
                    <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{formatCents(totals.suplidosCents)}</td>
                  </tr>
                ) : null}
                {d.billing_interval === "one_off" ? (
                  <tr>
                    <th scope="row" colSpan={3} className="px-3 py-2 text-right text-sm">Coste total estimado para el cliente</th>
                    <td className="px-3 py-2 text-right font-bold whitespace-nowrap tabular-nums">{formatCents(totals.grandTotalCents)}</td>
                  </tr>
                ) : null}
              </tfoot>
            </table>
            </div>
            <ul className="grid divide-y sm:hidden" aria-label="Partidas">
              {d.items.map((i, n) => (
                <li key={n} className="border-sand-300 grid gap-0.5 p-3.5 text-sm">
                  <span className="[overflow-wrap:anywhere]">
                    {i.description}
                    {KIND_TAG[itemKind(i)] ? <span className="text-ink-500 ml-2 text-xs">({KIND_TAG[itemKind(i)]}{i.periods ? `, ${i.periods} periodos` : ""})</span> : null}
                  </span>
                  <span className="text-ink-500 text-xs tabular-nums">{i.quantity} × {formatCents(i.unit_amount_cents)} = <strong className="text-ink-900">{itemKind(i) === "discount" ? minusCents(lineCents(i), "es") : formatCents(lineCents(i))}</strong></span>
                </li>
              ))}
              <li className="border-sand-300 flex justify-between gap-3 p-3.5 text-sm font-bold">
                <span>Honorarios con descuento (sin IVA)</span>
                <span className="tabular-nums">{formatCents(d.amount_cents)}</span>
              </li>
              <li className="border-sand-300 flex justify-between gap-3 p-3.5 text-sm">
                <span>{d.billing_interval === "one_off" ? "IVA 21 % orientativo" : "IVA 21 % orientativo (primera cuota)"}</span>
                <span className="tabular-nums">{formatCents(totals.vatCents)}</span>
              </li>
              {totals.suplidosCents > 0 ? (
                <li className="border-sand-300 flex justify-between gap-3 p-3.5 text-sm">
                  <span>Suplidos estimados (aparte, sin IVA)</span>
                  <span className="tabular-nums">{formatCents(totals.suplidosCents)}</span>
                </li>
              ) : null}
              {d.billing_interval === "one_off" ? (
                <li className="border-sand-300 flex justify-between gap-3 p-3.5 text-sm font-bold">
                  <span>Coste total estimado</span>
                  <span className="tabular-nums">{formatCents(totals.grandTotalCents)}</span>
                </li>
              ) : null}
            </ul>
          </Panel>

          {d.conditions ? (
            <Panel title="Condiciones" description="Las ve el destinatario con el enlace.">
              <p className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{d.conditions}</p>
            </Panel>
          ) : null}
          </div>

          <div className="grid min-w-0 gap-5 empty:hidden max-xl:order-4">
          {d.stripe_checkout_session_id || d.sessions.length > 0 || d.stripe_payment_intent_id || d.stripe_subscription_id || d.refunds.length > 0 ? (
            <Panel title="Cobro en Stripe">
              <DefinitionList
                items={[
                  { label: "Sesión de pago guardada", value: d.stripe_checkout_session_id ? <span className={mono}>{d.stripe_checkout_session_id}</span> : null },
                  { label: "PaymentIntent", value: d.stripe_payment_intent_id ? <span className={mono}>{d.stripe_payment_intent_id}</span> : null },
                  { label: "Suscripción", value: d.stripe_subscription_id ? <span className={mono}>{d.stripe_subscription_id}</span> : null },
                  { label: "Devolución", value: d.stripe_refund_id ? <span className={mono}>{d.stripe_refund_id}</span> : null },
                ]}
              />
              {d.sessions.length > 0 ? (
                <>
                  <h3 className="text-ink-900 mt-4 mb-2 text-sm font-bold">Sesiones de pago abiertas para esta oferta</h3>
                  <ul className="grid gap-1.5 text-sm">
                    {d.sessions.map((s) => (
                      <li key={s.session_id} className="flex flex-wrap items-center justify-between gap-2">
                        <span className={mono}>{s.session_id}</span>
                        <Pill tone={s.state === "completed" ? "warning" : "neutral"}>{SESSION_STATE[s.state] ?? s.state}</Pill>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
              {d.refunds.length > 0 ? (
                <>
                  <h3 className="text-ink-900 mt-4 mb-2 text-sm font-bold">Devoluciones registradas</h3>
                  <ul className="grid gap-1.5 text-sm">
                    {d.refunds.map((r) => (
                      <li key={r.refund_id} className="flex flex-wrap items-center justify-between gap-2">
                        <span className={mono}>{r.refund_id}</span>
                        <Pill tone={r.full ? "success" : "warning"}>{r.full ? "Total" : "Parcial"}</Pill>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </Panel>
          ) : null}

          <Panel title="Historia" description="Fechas de la oferta y acciones del personal. Las lecturas de la ficha quedan en la auditoría general, no aquí.">
            <ol className="grid gap-1.5 text-sm" aria-label="Fechas de la oferta">
              {timeline.filter((t) => t.at).map((t) => (
                <li key={t.label} className="border-sand-300 flex flex-wrap justify-between gap-x-4 gap-y-0.5 border-b pb-1.5 last:border-b-0">
                  <span>{t.label}{t.extra ? <span className="text-ink-500"> · {t.extra}</span> : null}</span>
                  <span className="text-ink-500 tabular-nums">{fmtDateTime(t.at)}</span>
                </li>
              ))}
            </ol>
            <h3 className="text-ink-900 mt-5 mb-2 text-sm font-bold">Traza de acciones</h3>
            {trail.length === 0 ? (
              <EmptyState icon="clock" title="Sin acciones registradas">Cada creación, envío, cancelación o rechazo deja aquí su fila.</EmptyState>
            ) : (
              <ol className="grid gap-2 text-sm" aria-label="Traza de acciones sobre la oferta">
                {trail.map((e) => (
                  <li key={e.id} className="border-sand-300 grid gap-0.5 border-b pb-2 last:border-b-0">
                    <span className="flex flex-wrap justify-between gap-x-4">
                      <strong>{trailActionLabel(e.action)}</strong>
                      <span className="text-ink-500 tabular-nums">{fmtDateTime(e.at)}</span>
                    </span>
                    <span className="text-ink-500 text-xs [overflow-wrap:anywhere]">
                      {e.admin_email ?? "sistema"}
                      {trailDetail(e) ? ` · ${trailDetail(e)}` : ""}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </Panel>
          </div>
        </div>

        <div className="grid min-w-0 gap-5 max-xl:contents">
          <div className="grid min-w-0 gap-5 empty:hidden max-xl:order-1">
            {sendable ? <SendOfferPanel action={sendOfferAction} offerId={d.id} mode={stored === "draft" ? "send" : "resend"} sendCount={d.send_count} updatedAt={d.updated_at} blockedReason={blockedReason} /> : null}

            {stored === "draft" ? (
              <Panel title="Editar" description="Solo los borradores se editan: al enviarla, el contenido queda congelado.">
                <Link href={`/admin/ofertas/${d.id}/editar/`} className={buttonSecondary}>Editar el borrador</Link>
              </Panel>
            ) : null}
          </div>

          <div className="grid min-w-0 gap-5 empty:hidden max-xl:order-3">
          {cancellable ? (
            <Panel title="Cancelar la oferta" description="El enlace deja de valer. Las sesiones de pago abiertas se caducan en Stripe.">
              <form action={cancelOfferAction} className="grid gap-3">
                <input type="hidden" name="id" value={d.id} />
                {settling ? (
                  <div role="alert" className="border-warning-700 border bg-[#f5ebd8] p-3 text-sm">
                    <p className="font-bold">Hay un pago en curso.</p>
                    <p className="mt-1">Si cancelas ahora, el dinero llegará igualmente cuando Stripe lo liquide y el webhook lo devolverá. Cancela solo si estás seguro.</p>
                    <label className="mt-2 flex min-h-11 items-start gap-2">
                      <input type="checkbox" name="confirm_settling" required className="mt-0.5 size-4" />
                      <span>Entiendo que el cobro llegará y habrá que devolverlo</span>
                    </label>
                  </div>
                ) : null}
                <FilterField label="Motivo (opcional, interno, máximo 300 caracteres)">
                  <input name="reason" maxLength={300} autoComplete="off" className={inputClass} />
                </FilterField>
                <div>
                  <SubmitButton className="adm-btn adm-btn-danger" pendingLabel="Cancelando…">Cancelar la oferta</SubmitButton>
                </div>
              </form>
            </Panel>
          ) : null}

          {canDecline || retryRefund ? (
            <Panel
              title={retryRefund ? "Reintentar la devolución" : "Rechazar el encargo"}
              description={
                retryRefund
                  ? "El encargo ya está rechazado, pero la devolución no consta confirmada. Reintentar es seguro: Stripe no devuelve dos veces el mismo cobro."
                  : "Pagar no inicia el encargo (D-045). Si no lo aceptamos, se devuelve el importe íntegro."
              }
            >
              <form action={declineOfferAction} className="grid gap-3">
                <input type="hidden" name="id" value={d.id} />
                <FilterField label="Motivo (opcional, interno, máximo 300 caracteres)">
                  <input name="reason" maxLength={300} autoComplete="off" className={inputClass} />
                </FilterField>
                <p className="text-ink-500 text-xs">
                  Pide a Stripe la devolución íntegra del cobro{d.stripe_subscription_id ? " y cancela la cuota" : ""}. Es seguro repetirlo si algo falla: no se devuelve dos veces.
                </p>
                <label className="flex min-h-11 items-start gap-2 text-sm">
                  <input type="checkbox" name="confirm_refund" required className="mt-1 size-4" />
                  <span>Entiendo que se devuelve el cobro íntegro y no se puede deshacer</span>
                </label>
                <div>
                  <SubmitButton className="adm-btn adm-btn-danger" pendingLabel={retryRefund ? "Reintentando…" : "Rechazando…"}>
                    {retryRefund ? "Reintentar la devolución" : "Rechazar y devolver el importe"}
                  </SubmitButton>
                </div>
              </form>
            </Panel>
          ) : null}

          {hasMoney && d.stripe_subscription_id ? (
            <Panel title="Cuota recurrente" description="La baja de estas cuotas solo la hace ECC: se anota antes de cancelar en Stripe.">
              <p className="text-ink-500 mb-3 text-sm">
                {d.sub_cancel_at
                  ? `Baja pedida el ${fmtDateTime(d.sub_cancel_at)}: pendiente de confirmar. La ficha no recibe el aviso de Stripe; comprueba en Stripe que la suscripción figura cancelada. `
                  : ""}
                Cancelar la cuota detiene los cobros futuros; no devuelve nada.
              </p>
              <form action={cancelOfferSubscriptionAction} className="grid gap-3">
                <input type="hidden" name="id" value={d.id} />
                <label className="flex min-h-11 items-start gap-2 text-sm">
                  <input type="checkbox" name="confirm_sub_cancel" required className="mt-1 size-4" />
                  <span>Entiendo que se cancela la cuota y no se puede deshacer</span>
                </label>
                <div>
                  <SubmitButton className="adm-btn adm-btn-danger" pendingLabel="Cancelando…">{d.sub_cancel_at ? "Repetir la baja de la cuota" : "Cancelar la cuota"}</SubmitButton>
                </div>
              </form>
            </Panel>
          ) : null}

          {erasable ? (
            <Panel title="Privacidad" description="Derecho de supresión: borra correo, nombre, condiciones y motivos; conserva importes y fechas por obligación contable.">
              <Disclosure title="Anonimizar esta oferta">
                <form action={anonymiseOfferAction} className="grid gap-3">
                  <input type="hidden" name="id" value={d.id} />
                  <p className="text-ink-500 text-xs">No se puede deshacer. Una oferta con dinero solo se anonimiza pasado el plazo de conservación (provisional: 6 años).</p>
                  <div>
                    <SubmitButton className="adm-btn adm-btn-danger" pendingLabel="Anonimizando…">Anonimizar</SubmitButton>
                  </div>
                </form>
              </Disclosure>
            </Panel>
          ) : null}
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
