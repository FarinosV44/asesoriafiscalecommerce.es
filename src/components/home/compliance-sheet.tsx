import { Icon, type IconName } from "@/components/ui/icon";
import { buildCalendar, type CalendarInput } from "@/rules/calendar";

/**
 * Visual del hero: una ficha de cumplimiento por país como la que dará la plataforma (docs/APP-DESIGN.md §1.2,
 * /app/paises/ficha/). Es un EJEMPLO con una empresa ficticia, rotulado como tal: ningún dato es de un cliente. Lo único
 * calculado son los próximos plazos españoles de ese perfil, con el calendario de las herramientas (src/rules/calendar.ts),
 * y por eso la portada se regenera a diario.
 */

type Status = "granted" | "upToDate" | "pending" | "inProgress" | "review" | "viaOss" | "notNeeded";

const STATUS: Record<Status, { label: string; icon: IconName | null; cls: string }> = {
  granted: { label: "Concedido", icon: "check", cls: "text-success-700" },
  upToDate: { label: "Al día", icon: "check", cls: "text-success-700" },
  inProgress: { label: "En trámite", icon: "clock", cls: "text-warning-700" },
  review: { label: "Revisar", icon: "eye", cls: "text-warning-700" },
  pending: { label: "Pendiente", icon: "alert", cls: "text-danger-700" },
  viaOss: { label: "Por OSS", icon: "route", cls: "text-ink-500" },
  notNeeded: { label: "No necesario", icon: null, cls: "text-ink-500" },
};

const COLUMNS = [
  { key: "vat", short: "NIF-IVA", long: "Número de IVA" },
  { key: "oss", short: "OSS", long: "Ventanilla única OSS" },
  { key: "epr", short: "EPR", long: "Registro de envases (EPR)" },
  { key: "gpsr", short: "GPSR", long: "Información de seguridad del producto (GPSR)" },
] as const;

type Row = { code: string; country: string; note: string; cells: Record<(typeof COLUMNS)[number]["key"], Status> };

/** Empresa ficticia establecida en Alemania, con stock de Amazon en España. */
const ROWS: Row[] = [
  { code: "DE", country: "Alemania", note: "Sede", cells: { vat: "granted", oss: "granted", epr: "granted", gpsr: "upToDate" } },
  { code: "ES", country: "España", note: "Stock", cells: { vat: "granted", oss: "viaOss", epr: "inProgress", gpsr: "upToDate" } },
  { code: "FR", country: "Francia", note: "Ventas", cells: { vat: "notNeeded", oss: "viaOss", epr: "inProgress", gpsr: "review" } },
  { code: "IT", country: "Italia", note: "Ventas", cells: { vat: "notNeeded", oss: "viaOss", epr: "pending", gpsr: "review" } },
];

/** Plazos españoles de este perfil: NIF-IVA de no establecido (303 y 390) y traslados de stock desde Alemania (349). */
const PROFILE: CalendarInput = { esVatNonResident: true, oss: false, ioss: false, intraEu: true, intrastat: false };

function todayMadrid(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function nextDeadlines(now: Date = new Date(), groups = 2): { date: string; models: string[] }[] {
  const today = todayMadrid(now);
  const year = Number(today.slice(0, 4));
  const all = [...buildCalendar(year, PROFILE), ...buildCalendar(year + 1, PROFILE)].filter((d) => d.date >= today);
  const byDate = new Map<string, string[]>();
  for (const d of all) {
    if (!byDate.has(d.date) && byDate.size >= groups) break;
    byDate.set(d.date, [...(byDate.get(d.date) ?? []), d.model]);
  }
  return [...byDate].map(([date, models]) => ({ date, models }));
}

const longDate = (iso: string) =>
  new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

const joinEs = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}`);

function Mark({ status }: { status: Status }) {
  const s = STATUS[status];
  return (
    <span className={`flex flex-col items-center gap-1 text-center sm:flex-row sm:justify-start sm:gap-1.5 sm:text-left ${s.cls}`}>
      {s.icon ? <Icon name={s.icon} className="size-4 shrink-0" /> : <span aria-hidden="true" className="block h-4 leading-4">–</span>}
      <span className="text-[0.7rem] leading-tight font-medium sm:text-[0.8rem]">{s.label}</span>
    </span>
  );
}

export function ComplianceSheet({ now }: { now?: Date }) {
  const deadlines = nextDeadlines(now);
  const actions = ROWS.reduce((n, r) => n + Object.values(r.cells).filter((c) => c === "pending" || c === "review").length, 0);

  return (
    <figure aria-labelledby="ficha-titulo" className="relative mx-auto w-full max-w-[36rem] lg:max-w-none">
      <div className="relative">
      {/* Hoja de detrás: sugiere el archivo por país sin añadir contenido. */}
      <div aria-hidden="true" className="bg-paper-200 border-sand-300 absolute inset-x-6 -top-3 bottom-6 rounded-card border sm:inset-x-10 sm:-top-4" />
      <div className="border-sand-300 bg-paper-50 shadow-pop relative overflow-hidden rounded-card border">
        <div className="bg-ink-900 text-paper-50 flex items-start justify-between gap-4 px-5 py-4 sm:px-6">
          <div>
            <p id="ficha-titulo" className="font-display text-xl leading-tight font-medium sm:text-2xl">
              Ficha de cumplimiento
            </p>
            <p className="text-ink-100 mt-1 text-sm">Empresa ficticia con sede en Alemania</p>
          </div>
          <span className="border-copper-500 text-copper-500 mt-0.5 shrink-0 rounded-pill border px-2.5 py-0.5 text-xs font-semibold">Ejemplo</span>
        </div>

        <table className="w-full table-fixed border-collapse text-left">
          <caption className="sr-only">Estado de registros por país de una empresa ficticia de ejemplo</caption>
          <colgroup>
            <col className="w-[27%] sm:w-[26%]" />
            <col />
            <col />
            <col />
            <col />
          </colgroup>
          <thead>
            <tr className="border-sand-300 text-ink-500 border-b text-[0.7rem] sm:text-xs">
              <th scope="col" className="px-3 py-2.5 font-medium sm:px-6">
                País
              </th>
              {COLUMNS.map((c) => (
                <th key={c.key} scope="col" className="px-1 py-2.5 text-center font-medium sm:px-2 sm:text-left">
                  <abbr title={c.long} className="no-underline">
                    {c.short}
                  </abbr>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-sand-300 divide-y">
            {ROWS.map((r) => (
              <tr key={r.code}>
                <th scope="row" className="px-3 py-3 align-middle font-normal sm:px-6">
                  <span className="flex items-center gap-2">
                    <span aria-hidden="true" className="bg-paper-200 text-ink-700 hidden w-7 shrink-0 rounded-[0.25rem] py-0.5 text-center text-[0.7rem] font-semibold tabular-nums sm:inline-block">
                      {r.code}
                    </span>
                    <span className="min-w-0">
                      <span className="text-ink-900 block text-[0.85rem] leading-tight font-semibold sm:text-[0.95rem]">{r.country}</span>
                      <span className="text-ink-500 block text-[0.7rem] leading-tight sm:text-xs">{r.note}</span>
                    </span>
                  </span>
                </th>
                {COLUMNS.map((c) => (
                  <td key={c.key} className="px-1 py-3 align-middle sm:px-2">
                    <Mark status={r.cells[c.key]} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>

        <div className="border-sand-300 bg-paper-100 grid gap-4 border-t px-5 py-4 sm:grid-cols-[auto_1fr] sm:gap-8 sm:px-6">
          <p className="text-sm">
            <span className="text-ink-500 block text-xs">Por resolver</span>
            <span className="font-display text-ink-900 text-2xl font-medium tabular-nums">{actions}</span>
            <span className="text-ink-700"> {actions === 1 ? "punto" : "puntos"}</span>
          </p>
          {deadlines.length ? (
            <div className="text-sm">
              <p className="text-ink-500 text-xs">Próximos plazos en España</p>
              <ul className="mt-1 grid gap-1">
                {deadlines.map((d) => (
                  <li key={d.date} className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <time dateTime={d.date} className="text-ink-900 font-semibold tabular-nums">
                      {longDate(d.date)}
                    </time>
                    <span className="text-ink-700">Modelos {joinEs(d.models)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </div>
      </div>
      <figcaption className="text-ink-500 mt-3 px-1 text-xs leading-relaxed">
        Ejemplo ilustrativo con una empresa inventada. Los plazos salen de nuestro calendario fiscal para ese perfil.
      </figcaption>
    </figure>
  );
}
