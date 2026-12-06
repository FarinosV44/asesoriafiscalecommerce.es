import { registrationsCopy } from "@/content/platform/registrations-copy";
import { formatDay } from "@/lib/app/format";
import type { PlatformLang } from "@/lib/platform-lang";
import { countryLabel } from "@/rules/countries";
import { registrationLabel, registrationStatusLabel, type RegistrationStatus } from "@/rules/registrations";
import type { RegistrationDisplay } from "@/server/app/status-core";
import { buttonClasses } from "@/components/ui/button";
import { RegistrationDeleteButton } from "./RegistrationDeleteButton";
import { AppLink } from "./ui/app-link";
import { AppIcon } from "./ui/icons";
import { DataTable, type Column } from "./ui/data-table";
import { Pill, type PillTone } from "./ui/pill";

const STATUS_TONE: Record<RegistrationStatus, PillTone> = { planned: "info", requested: "warn", in_progress: "warn", granted: "ok", suspended: "stop", deregistered: "neutral", not_required: "info" };

/** Lista de registros de la empresa. Las filas que lleva o representa ECC salen con candado y sin acciones: solo lectura (RLS). */
export function RegistrationsTable({ rows, lang, entityId, canEdit, empty }: { rows: readonly RegistrationDisplay[]; lang: PlatformLang; entityId: string; canEdit: boolean; empty: React.ReactNode }) {
  const c = registrationsCopy(lang).table;
  const label = (r: RegistrationDisplay) => `${countryLabel(r.country, lang)}: ${registrationLabel(r.country, r.kind, r.stream, lang)}`;
  const columns: Column<RegistrationDisplay>[] = [
    {
      key: "registration",
      header: `${c.columns.country} / ${c.columns.registration}`,
      primary: true,
      className: "min-w-[14rem]",
      rowHeader: true,
      cell: (r) => (
        <div>
          <p className="font-semibold">{countryLabel(r.country, lang)}</p>
          <p>{registrationLabel(r.country, r.kind, r.stream, lang)}</p>
          <p className="mt-1 text-sm">
            <span className="text-ink-700">{c.columns.identifier}: </span>
            {r.identifier ? <span className="font-mono wrap-anywhere">{r.identifier}</span> : <span className="text-ink-500">{c.noIdentifier}</span>}
          </p>
          {r.status === "not_required" && r.notRequiredReason && <p className="text-ink-700 mt-1 text-sm">{c.notRequiredReason(r.notRequiredReason)}</p>}
        </div>
      ),
    },
    {
      key: "status",
      // Estado y fechas en una sola columna: con el menú lateral, la zona de contenido a 1536 px no da para una columna de fechas aparte.
      header: `${c.columns.status} / ${c.columns.dates}`,
      className: "w-px whitespace-nowrap",
      cell: (r) => {
        const items: Array<[string, string | null]> = [
          [c.dates.requested, r.requestedOn],
          [c.dates.granted, r.grantedOn],
          [c.dates.validUntil, r.validUntil],
          [c.dates.deregistered, r.deregisteredOn],
        ];
        const shown = items.filter(([, d]) => d);
        return (
          <div className="flex flex-col items-start gap-1.5">
            <Pill tone={STATUS_TONE[r.status]} className="whitespace-nowrap">
              {registrationStatusLabel[lang][r.status]}
            </Pill>
            {r.expired && (
              <Pill tone="stop" className="whitespace-nowrap">
                {c.expired}
              </Pill>
            )}
            {shown.length > 0 && (
              <ul className="space-y-0.5 text-sm">
                {shown.map(([k, d]) => (
                  <li key={k}>
                    <span className="text-ink-700">{k}:</span> {formatDay(d!, lang)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      },
    },
    {
      key: "managedBy",
      header: c.columns.managedBy,
      className: "min-w-[14rem]",
      cell: (r) => (
        <div>
          <p>{r.managedBy === "client" ? c.managedBy.client : r.managedBy === "third_party" ? c.managedBy.third_party(r.managedByName ?? "") : r.managedBy === "ecc" ? c.managedBy.ecc : c.managedBy.ecc_collaborator(r.managedByName ?? "")}</p>
          <p className="mt-1 text-sm">
            <span className="text-ink-700">{c.columns.representative}: </span>
            {r.representative === "none" ? c.representative.none : r.representative === "ecc" ? c.representative.ecc : r.representative === "ecc_collaborator" ? c.representative.ecc_collaborator(r.representativeName ?? "") : c.representative.third_party(r.representativeName ?? "")}
          </p>
          {!r.editable && <p className="text-ink-700 mt-2 text-sm">{c.lockedHelp}</p>}
        </div>
      ),
    },
  ];
  if (canEdit) {
    columns.push({
      key: "actions",
      header: c.columns.actions,
      className: "w-px",
      cell: (r) =>
        r.editable ? (
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-start">
            <AppLink href={`/app/paises/?edit=${r.id}#registro`} aria-label={c.edit(label(r))} className={buttonClasses({ variant: "ghost", size: "md", className: "w-full whitespace-nowrap sm:w-auto" })}>
              {c.editButton}
            </AppLink>
            <RegistrationDeleteButton lang={lang} entityId={entityId} id={r.id} label={label(r)} />
          </div>
        ) : (
          <p className="text-ink-700 inline-flex items-center gap-1.5 text-sm font-semibold whitespace-nowrap" data-testid="locked-row">
            <AppIcon name="lock" className="size-4" />
            {c.locked}
          </p>
        ),
    });
  }
  // Sin región con desplazamiento interno (`max-h-none`): la página es la que se desplaza; por debajo de 1536 px, tarjetas.
  return <DataTable caption={c.caption} columns={columns} rows={rows} rowKey={(r) => r.id} empty={empty} minWidth="min-w-[56rem]" maxHeight="max-h-none" cardsBelow="2xl" />;
}
