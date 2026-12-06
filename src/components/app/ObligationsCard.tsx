import { registrationsCopy } from "@/content/platform/registrations-copy";
import type { PlatformLang } from "@/lib/platform-lang";
import { countryLabel, isPseudo } from "@/rules/countries";
import { registrationLabel } from "@/rules/registrations";
import type { CountryStatus, Versions } from "@/rules/status";
import { statusCatalog } from "@/rules/status-text";
import { requirementState, type RequirementStateKey } from "@/server/app/status-core";
import { buttonClasses } from "@/components/ui/button";
import { EstimateNote } from "./EstimateNote";
import { AppLink } from "./ui/app-link";
import { Card } from "./ui/card";
import { DataTable, type Column } from "./ui/data-table";
import { EmptyState } from "./ui/empty-state";
import { Pill, type PillTone } from "./ui/pill";

type Entry = CountryStatus["requirements"][number];
type Row = { key: string; country: string; entry: Entry };

const TONE: Record<RequirementStateKey, PillTone> = {
  covered: "ok",
  covered_by_vat: "ok",
  not_required: "info",
  missing: "stop",
  planned: "warn",
  pending: "warn",
  suspended: "stop",
  deregistered: "stop",
  expired: "stop",
  representative_missing: "warn",
};

/** Dirección del formulario de alta con el registro que indica la regla ya elegido (país solo si es un Estado concreto). */
export function prefillHref(req: Entry["req"]): string {
  const q = new URLSearchParams({ add: "1", kind: req.kind });
  if (!isPseudo(req.country)) q.set("country", req.country);
  if (req.stream) q.set("stream", req.stream);
  return `/app/paises/?${q.toString()}#registro`;
}

/**
 * «Lo que indican tus respuestas»: los requisitos que `status.ts` (D2) saca de los hallazgos del evaluador, con la situación de cada
 * uno y un botón para añadir el registro con el formulario prerrellenado. Estimación según los datos introducidos: lleva su
 * `EstimateNote`. Sin perfil completo no hay requisitos: se pide completarlo.
 */
export function ObligationsCard({ statuses, today, versions, lang, profileComplete, canEdit, canManage }: { statuses: readonly CountryStatus[]; today: string; versions: Versions; lang: PlatformLang; profileComplete: boolean; canEdit: boolean; canManage: boolean }) {
  const c = registrationsCopy(lang).obligations;
  const note = statusCatalog(lang).requirementNote;
  const rows: Row[] = statuses.flatMap((s) => s.requirements.map((entry, i) => ({ key: `${s.country}|${entry.req.findingId}|${entry.req.kind}|${entry.req.stream ?? ""}|${i}`, country: s.country, entry })));
  const columns: Column<Row>[] = [
    {
      key: "requirement",
      header: c.columns.requirement,
      primary: true,
      rowHeader: true,
      cell: ({ entry: { req } }) => (
        <div>
          <p className="font-semibold">{registrationLabel(req.country, req.kind, req.stream, lang)}</p>
          {req.needsRepresentative && <p className="text-ink-700 mt-0.5 text-sm">{c.representative}</p>}
          {req.notes?.map((n) => (
            <p key={n} className="text-ink-700 mt-0.5 text-sm">
              {note[n]}
            </p>
          ))}
        </div>
      ),
    },
    { key: "country", header: c.columns.country, className: "whitespace-nowrap", cell: ({ country }) => countryLabel(country, lang) },
    { key: "level", header: c.columns.level, cell: ({ entry: { req } }) => c.level[req.level] },
    {
      key: "state",
      header: c.columns.state,
      cell: ({ entry }) => {
        const k = requirementState(entry, today);
        return (
          <Pill tone={TONE[k]} className="whitespace-normal">
            {c.state[k]}
          </Pill>
        );
      },
    },
  ];
  if (canEdit) {
    columns.push({
      key: "action",
      header: c.columns.action,
      cell: ({ entry }) => {
        const k = requirementState(entry, today);
        // Si ya está cubierto, o el cliente lo marcó como no necesario, no hay nada que añadir. Con un registro existente, se edita en la tabla de abajo.
        if (k === "covered" || k === "covered_by_vat" || k === "not_required" || entry.registration) return null;
        return (
          <AppLink href={prefillHref(entry.req)} className={buttonClasses({ variant: "ghost", size: "md", className: "w-full sm:w-auto" })}>
            {c.addThis}
          </AppLink>
        );
      },
    });
  }
  return (
    <Card id="obligaciones" title={c.title} description={profileComplete ? c.lead : c.leadNoProfile} testId="obligations-card">
      <div className="space-y-4">
        {!profileComplete ? (
          canManage && (
            <AppLink href="/app/ajustes/empresa/#perfil" className={buttonClasses({ className: "w-full sm:w-auto" })}>
              {c.profileCta}
            </AppLink>
          )
        ) : (
          <DataTable caption={c.caption} columns={columns} rows={rows} rowKey={(r) => r.key} minWidth="min-w-[44rem]" cardsBelow="xl" maxHeight="max-h-none" empty={<EmptyState icon="checklist" title={c.none} />} />
        )}
        <EstimateNote lang={lang} versions={versions} kinds={["status"]} />
      </div>
    </Card>
  );
}
