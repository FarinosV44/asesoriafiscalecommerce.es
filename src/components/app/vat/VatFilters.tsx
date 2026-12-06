import { vatCopy } from "@/content/platform/vat-copy";
import type { OssChoice } from "@/lib/app/vat-input";
import type { PlatformLang } from "@/lib/platform-lang";
import { buttonClasses } from "@/components/ui/button";
import { PremiumSelect } from "../ui/premium-select";

/**
 * Qué año se enseña y qué registro OSS se supone. Formulario GET: los dos valores solo cambian el cálculo y viajan en la URL, no se
 * guardan. Los selectores son `PremiumSelect` (valor en un `input` oculto), así que el formulario funciona igual sin JavaScript.
 */
export function VatFilters({ lang, years, year, oss, ossFromRegistrations }: { lang: PlatformLang; years: readonly number[]; year: number; oss: OssChoice; ossFromRegistrations: boolean }) {
  const c = vatCopy(lang).filters;
  const status = oss === "auto" ? c.ossAuto(ossFromRegistrations) : c.ossForced[oss];
  return (
    <form method="get" action="/app/iva/" data-testid="vat-filters" className="border-sand-300 bg-cream-100 rounded-card space-y-4 border p-4 sm:p-5">
      <fieldset className="min-w-0 space-y-4">
        <legend className="text-ink-900 font-semibold">{c.legend}</legend>
        <div className="grid gap-4 sm:grid-cols-2 sm:items-start">
          <PremiumSelect
            id="vat-year"
            name="year"
            label={c.year}
            defaultValue={String(year)}
            options={years.map((y) => ({ value: String(y), label: String(y) }))}
            placeholder={c.placeholder}
            searchPlaceholder={c.search}
            noResultsLabel={c.noResults}
            testId="vat-year"
          />
          <PremiumSelect
            id="vat-oss"
            name="oss"
            label={c.oss}
            defaultValue={oss}
            options={[
              { value: "auto", label: c.ossOptions.auto },
              { value: "yes", label: c.ossOptions.yes },
              { value: "no", label: c.ossOptions.no },
            ]}
            placeholder={c.placeholder}
            searchPlaceholder={c.search}
            noResultsLabel={c.noResults}
            testId="vat-oss"
          />
        </div>
        <p className="text-ink-700 max-w-3xl text-sm" data-testid="vat-oss-note">
          {status} {c.hint}
        </p>
      </fieldset>
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="submit" className={buttonClasses({ variant: "secondary", size: "md", className: "w-full sm:w-auto" })}>
          {c.apply}
        </button>
      </div>
    </form>
  );
}
