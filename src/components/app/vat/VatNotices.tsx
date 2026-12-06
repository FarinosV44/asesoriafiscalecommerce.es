import { vatCopy } from "@/content/platform/vat-copy";
import { vatDataNotes, vatExcludedItems } from "@/lib/app/vat-notes";
import type { PlatformLang } from "@/lib/platform-lang";
import type { VatEstimate } from "@/rules/vat-estimate";
import type { VatCoreResult } from "@/server/vat/core";
import type { ImportNotesTotals } from "@/lib/app/import-notes";
import { buttonClasses } from "@/components/ui/button";
import { Alert } from "../ui/alert";
import { AppLink } from "../ui/app-link";
import { Card } from "../ui/card";

/**
 * Avisos sobre los datos de entrada: totales anuales que no entran, filas ilegibles, manual y archivo en el mismo mes y país, perfil
 * incompleto o el stock de otros países que se ha tenido en cuenta. Dicen lo que se ha dejado fuera, no lo arreglan.
 */
export function VatDataNotes({
  data,
  lang,
  canManage,
}: {
  data: Pick<
    VatCoreResult,
    "aggregation" | "profileComplete" | "stockCountries" | "stockOtherEu"
  > & { importNotes?: ImportNotesTotals };
  lang: PlatformLang;
  canManage: boolean;
}) {
  const c = vatCopy(lang).data;
  const notes = vatDataNotes(data, lang);
  if (notes.length === 0 && data.profileComplete) return null;
  return (
    <div className="space-y-3" data-testid="vat-data-notes">
      {notes.map((n) => (
        <Alert
          key={n.key}
          tone={n.tone}
          live={false}
          testId={`vat-note-${n.key}`}
        >
          {n.text}
        </Alert>
      ))}
      {!data.profileComplete && (
        <Alert tone="info" live={false} testId="vat-note-profile">
          <p>{c.profile}</p>
          {canManage && (
            <AppLink
              href="/app/ajustes/empresa/#perfil"
              className={buttonClasses({
                variant: "secondary",
                className: "mt-3 w-full sm:w-auto",
              })}
            >
              {c.profileCta}
            </AppLink>
          )}
        </Alert>
      )}
    </div>
  );
}

/** Lo que el módulo deja fuera (todos los años) con su motivo; no se pinta si no se dejó nada fuera. */
export function VatExcluded({
  estimate,
  lang,
}: {
  estimate: VatEstimate;
  lang: PlatformLang;
}) {
  const c = vatCopy(lang).excluded;
  const items = vatExcludedItems(estimate, lang);
  if (items.length === 0) return null;
  return (
    <Card title={c.title} description={c.lead} testId="vat-excluded">
      <ul className="grid gap-3 md:grid-cols-2">
        {items.map((i) => (
          <li
            key={i.key}
            className="border-sand-300 bg-cream-100 rounded-card min-w-0 border p-4"
          >
            <p className="wrap-anywhere font-semibold">{i.label}</p>
            <p className="text-ink-700 mt-0.5 text-sm tabular-nums">
              {i.detail}
            </p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Los avisos del módulo, en la lengua de la persona. El primero («no es una declaración») ya va en la nota de estimación. */
export function VatCaveats({
  estimate,
  lang,
}: {
  estimate: VatEstimate;
  lang: PlatformLang;
}) {
  const copy = vatCopy(lang);
  const items = estimate.caveats.filter((k) => k !== "estimate_not_a_filing");
  if (items.length === 0) return null;
  return (
    <Card
      title={copy.caveats.title}
      description={copy.caveats.lead}
      testId="vat-caveats"
    >
      <ul className="text-ink-700 list-disc space-y-2 pl-5 text-[0.95rem]">
        {items.map((k) => (
          <li key={k} className="wrap-anywhere max-w-3xl" data-caveat={k}>
            {copy.notes[k]}
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Qué es la pantalla y qué no: estimación, no presenta nada y contraste con un asesor. */
export function VatHelp({ lang }: { lang: PlatformLang }) {
  const c = vatCopy(lang).help;
  const items = [c.estimate, c.notFiling, c.adviser];
  return (
    <Card title={c.title} testId="vat-help">
      <div className="space-y-5">
        <ul className="grid gap-4 lg:grid-cols-3">
          {items.map((i) => (
            <li
              key={i.title}
              className="border-sand-300 bg-cream-100 rounded-card min-w-0 border p-4"
            >
              <h3 className="font-semibold">{i.title}</h3>
              <p className="text-ink-700 mt-1 text-[0.95rem]">{i.text}</p>
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-3 sm:flex-row">
          <AppLink
            href="/app/servicios/solicitar/"
            className={buttonClasses({
              variant: "ghost",
              className: "w-full sm:w-auto",
            })}
          >
            {c.cta}
          </AppLink>
        </div>
      </div>
    </Card>
  );
}
