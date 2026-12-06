import { reportsCopy } from "@/content/platform/reports-copy";
import type { PlatformLang } from "@/lib/platform-lang";
import { buttonClasses } from "@/components/ui/button";
import { PremiumSelect } from "../ui/premium-select";

/**
 * Año de la estimación de IVA. Formulario GET: el valor solo cambia lo que se enseña y viaja en la URL (no se guarda). El selector es un
 * `PremiumSelect` (valor en un `input` oculto), así que el formulario funciona igual sin JavaScript.
 */
export function ReportsFilters({ lang, years, year, action = "/app/informes/" }: { lang: PlatformLang; years: readonly number[]; year: number; action?: string }) {
  const c = reportsCopy(lang).filters;
  return (
    <form method="get" action={action} data-testid="reports-filters" className="border-sand-300 bg-cream-100 rounded-card space-y-4 border p-4 sm:p-5">
      <fieldset className="min-w-0 space-y-4">
        <legend className="text-ink-900 font-semibold">{c.legend}</legend>
        <div className="grid gap-4 sm:max-w-xs">
          <PremiumSelect id="reports-year" name="year" label={c.year} defaultValue={String(year)} options={years.map((y) => ({ value: String(y), label: String(y) }))} placeholder={c.placeholder} searchPlaceholder={c.search} noResultsLabel={c.noResults} testId="reports-year" />
        </div>
        <p className="text-ink-700 max-w-3xl text-sm">{c.hint}</p>
      </fieldset>
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="submit" className={buttonClasses({ variant: "secondary", size: "md", className: "w-full sm:w-auto" })}>
          {c.apply}
        </button>
      </div>
    </form>
  );
}
