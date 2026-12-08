import Link from "next/link";
import { connection } from "next/server";
import { AdminShell } from "@/components/admin/shell";
import { FilterField, inputClass, Pager, ResultNotice } from "@/components/admin/list";
import { PremiumSelect } from "@/components/app/ui";
import { OfferTemplateList } from "@/components/admin/offer-template-picker";
import { buttonPrimary, buttonSecondary, EmptyState, PageHeader, Panel, Pill, tableLink } from "@/components/admin/ui";
import { formatCents } from "@/lib/offers/money";
import { fmtDate } from "@/server/admin/format";
import { adminMetadata, requireAdmin } from "@/server/admin/guard";
import { listAdminOffers } from "@/server/admin/offers";
import { encodeCursor, listHref, parseCursor, parseSearch } from "@/server/admin/query";
import { OFFER_RECURRING_PORTAL_READY } from "@/server/offers/checkout-params";
import { INTERVAL_LABEL, isOfferInterval, isOfferStatus, OFFER_NOTICES, STATUS_LABEL, STATUS_TONE } from "@/server/offers/labels";
import { OFFER_STATUSES, type OfferStatus } from "@/server/offers/schema";
import { listOfferTemplates } from "@/server/offers/templates";

export const generateMetadata = adminMetadata("Ofertas");

const PAGE_SIZE = 50;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function AdminOffers({ searchParams }: Props) {
  await connection();
  const admin = await requireAdmin();
  const sp = await searchParams;
  const rawStatus = first(sp.estado);
  const status: OfferStatus | null = isOfferStatus(rawStatus) ? rawStatus : null;
  const q = parseSearch(sp.q);
  const after = parseCursor(sp.after);

  // La lectura del listado la audita la función SQL (solo metadatos de los filtros: el texto de la búsqueda solo como longitud).
  const page = await listAdminOffers(admin, { status, q, after, limit: PAGE_SIZE });
  const filters = { estado: status, q: q || null };

  return (
    <AdminShell current="offers">
      <PageHeader
        title="Ofertas personalizadas"
        description="Propuestas cerradas que el superadmin prepara y envía a una persona o empresa concreta, con un enlace personal. Los importes se muestran sin IVA: lo calcula Stripe Tax al pagar."
        actions={<Link href="/admin/ofertas/nueva/" className={buttonPrimary}>Nueva oferta</Link>}
      />
      <ResultNotice result={first(sp.r)} messages={OFFER_NOTICES} />
      {!OFFER_RECURRING_PORTAL_READY ? (
        <p role="status" className="border-sand-300 mb-4 border bg-white p-3 text-sm">
          Las ofertas de cuota recurrente están cerradas hasta que el portal de Stripe impida al cliente cancelar la cuota por su cuenta: hoy solo se pueden enviar pagos únicos.
        </p>
      ) : null}

      <OfferTemplateList templates={listOfferTemplates()} open={page.rows.length === 0 && !status && !q} />

      <form method="get" action="/admin/ofertas/" role="search" aria-label="Filtrar ofertas" className="mb-5 flex flex-wrap items-end gap-2">
        <FilterField label="Correo, referencia o título" className="w-full sm:w-80">
          <input name="q" type="search" defaultValue={q} maxLength={100} autoComplete="off" className={inputClass} />
        </FilterField>
        <PremiumSelect
          name="estado"
          label="Estado"
          defaultValue={status ?? ""}
          className="w-full sm:w-56"
          options={[{ value: "", label: "Todos" }, ...OFFER_STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))]}
        />
        <button type="submit" className={buttonSecondary}>Filtrar</button>
        {status || q ? <Link href="/admin/ofertas/" className={buttonSecondary}>Limpiar</Link> : null}
      </form>

      <Panel flush title={`${page.rows.length}${page.next ? "+" : ""} ofertas`}>
        {page.rows.length === 0 ? (
          <EmptyState icon="tag" title="Ninguna oferta con este filtro" action={<Link href="/admin/ofertas/nueva/" className={buttonSecondary}>Crear la primera oferta</Link>}>
            Una oferta lleva partidas con importe, pago único y condiciones. El destinatario la ve con el enlace y, para aceptarla y pagarla, entra con una cuenta.
          </EmptyState>
        ) : (
          <>
            <div className="hidden overflow-x-auto xl:block" tabIndex={0} role="region" aria-label="Ofertas, desplazable">
            <table>
              <thead>
                <tr>
                  <th scope="col">Oferta</th>
                  <th scope="col">Destinatario</th>
                  <th scope="col" className="text-right">Importe sin IVA</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Enviada</th>
                  <th scope="col">Caduca</th>
                </tr>
              </thead>
              <tbody>
                {page.rows.map((o) => {
                  const st = (isOfferStatus(o.effective_status) ? o.effective_status : "draft") as OfferStatus;
                  return (
                    <tr key={o.id}>
                      <td className="min-w-48">
                        <Link href={`/admin/ofertas/${o.id}/`} className={`${tableLink} [overflow-wrap:anywhere]`}>{o.reference}</Link>
                        <div className="text-ink-500 text-xs [overflow-wrap:anywhere]">{o.title}</div>
                      </td>
                      <td className="[overflow-wrap:anywhere]">{o.recipient_email}</td>
                      <td className="text-right whitespace-nowrap tabular-nums">
                        {formatCents(o.amount_cents)}
                        <div className="text-ink-500 text-xs">{isOfferInterval(o.billing_interval) ? INTERVAL_LABEL[o.billing_interval] : "—"}</div>
                      </td>
                      <td>
                        <div className="flex flex-wrap gap-1">
                          <Pill tone={STATUS_TONE[st]}>{STATUS_LABEL[st]}</Pill>
                          {o.grants_plan ? <Pill>Plan Empresa</Pill> : null}
                          {o.settling_overdue ? <Pill tone="warning">Pago en curso más de 7 días</Pill> : null}
                        </div>
                      </td>
                      <td className="tabular-nums">{fmtDate(o.sent_at)}</td>
                      <td className="tabular-nums">{fmtDate(o.expires_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>

            <ul className="bg-sand-300 grid gap-px md:grid-cols-2 xl:hidden" aria-label="Ofertas">
              {page.rows.map((o) => {
                const st = (isOfferStatus(o.effective_status) ? o.effective_status : "draft") as OfferStatus;
                return (
                  <li key={o.id} className="grid content-start gap-1.5 bg-white p-3.5 md:[&:last-child:nth-child(odd)]:col-span-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <Link href={`/admin/ofertas/${o.id}/`} className={`${tableLink} [overflow-wrap:anywhere]`}>{o.reference}</Link>
                      <Pill tone={STATUS_TONE[st]}>{STATUS_LABEL[st]}</Pill>
                    </div>
                    <p className="text-sm [overflow-wrap:anywhere]">{o.title}</p>
                    <p className="text-ink-500 text-xs [overflow-wrap:anywhere]">{o.recipient_email}</p>
                    <p className="text-sm tabular-nums">
                      <strong>{formatCents(o.amount_cents)}</strong> <span className="text-ink-500 text-xs">sin IVA{isOfferInterval(o.billing_interval) ? ` · ${INTERVAL_LABEL[o.billing_interval]}` : ""}</span>
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {o.grants_plan ? <Pill>Plan Empresa</Pill> : null}
                      {o.settling_overdue ? <Pill tone="warning">Pago en curso más de 7 días</Pill> : null}
                    </div>
                    <p className="text-ink-500 text-xs tabular-nums">
                      {o.sent_at ? `Enviada ${fmtDate(o.sent_at)}` : "Sin enviar"}
                      {o.expires_at ? ` · caduca ${fmtDate(o.expires_at)}` : ""}
                    </p>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </Panel>
      <Pager shown={page.rows.length} isFirst={after === null} firstHref={listHref("/admin/ofertas/", filters)} nextHref={page.next ? listHref("/admin/ofertas/", { ...filters, after: encodeCursor(page.next) }) : null} />
    </AdminShell>
  );
}
