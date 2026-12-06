import { eprCopy } from "@/content/platform/epr-copy";
import { formatQuantity, formYears, isMaterial, periodChoices } from "@/lib/app/epr-input";
import type { PlatformLang } from "@/lib/platform-lang";
import type { EprQuantityRow } from "@/server/epr/service";
import { Alert } from "../ui/alert";
import { Card } from "../ui/card";
import { DataTable, type Column } from "../ui/data-table";
import { EmptyState } from "../ui/empty-state";
import { EprMaterialsForm } from "./EprMaterialsForm";
import { EprRemoveButton } from "./EprRemoveButton";

const PERIOD_ORDER = (p: string) => (p === "Y" ? 0 : p[0] === "Q" ? Number(p.slice(1)) : 10 + Number(p.slice(1)));

/**
 * España: kilos por material. Formulario (solo owner y admin) y lista de lo guardado (todo el que lee la empresa). El formulario y la
 * lista cubren los envases de España, que son los únicos con materiales conocidos (`EPR_PACKAGING_CATEGORIES`); para el resto de países
 * y flujos no hay una lista de categorías verificada y esta pantalla no la inventa.
 */
export function EprSpain({ lang, entityId, today, quantities, canManage }: { lang: PlatformLang; entityId: string; today: string; quantities: readonly EprQuantityRow[]; canManage: boolean }) {
  const c = eprCopy(lang);
  const periods = new Map(periodChoices(lang).map((p) => [p.value, p.label]));
  const rows = quantities
    .filter((q) => isMaterial(q.category))
    .slice()
    .sort((a, b) => b.year - a.year || PERIOD_ORDER(a.period) - PERIOD_ORDER(b.period) || a.category.localeCompare(b.category));
  const label = (q: EprQuantityRow) => `${q.year} ${periods.get(q.period) ?? q.period}`;
  const material = (q: EprQuantityRow) => (isMaterial(q.category) ? c.spain.materials[q.category] : q.category);

  // `align-middle`: el botón «Quitar» es más alto que el texto y, con `align-top`, las celdas quedaban desalineadas con él (L2).
  const columns: Column<EprQuantityRow>[] = [
    { key: "period", header: c.quantities.columns.period, primary: true, rowHeader: true, className: "align-middle whitespace-nowrap", cell: (q) => label(q) },
    { key: "material", header: c.quantities.columns.material, className: "align-middle", cell: (q) => material(q) },
    { key: "kilos", header: c.quantities.columns.kilos, align: "right", className: "align-middle", cell: (q) => formatQuantity(q.quantity, lang) },
  ];
  if (canManage) {
    columns.push({
      key: "actions",
      header: c.quantities.columns.actions,
      className: "w-px align-middle",
      cell: (q) => <EprRemoveButton lang={lang} entityId={entityId} id={q.id} material={material(q)} period={label(q)} />,
    });
  }

  return (
    <div className="space-y-6">
      <Card id="espana" title={c.spain.title} description={c.spain.lead} testId="epr-spain" className="scroll-mt-20">
        {canManage ? (
          <EprMaterialsForm lang={lang} entityId={entityId} years={formYears(today)} saved={rows.map((q) => ({ year: q.year, period: q.period, category: q.category, quantity: q.quantity }))} />
        ) : (
          <Alert live={false} tone="info" testId="epr-viewer-note">
            {c.spain.viewer}
          </Alert>
        )}
      </Card>
      <Card title={c.quantities.title} description={c.quantities.lead} testId="epr-quantities">
        <DataTable
          caption={c.quantities.caption}
          columns={columns}
          rows={rows}
          rowKey={(q) => q.id}
          minWidth="min-w-[32rem]"
          maxHeight="max-h-none"
          cardsBelow="md"
          empty={
            <EmptyState icon="box" title={c.quantities.empty}>
              {canManage ? c.quantities.emptyText : undefined}
            </EmptyState>
          }
        />
      </Card>
    </div>
  );
}
