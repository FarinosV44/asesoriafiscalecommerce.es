"use client";

import { useState } from "react";
import { Chips, Field, inputClass } from "@/components/forms/fields";
import { compareGrossPrice, VAT_RATES_CHECKED, vatBreakdown, vatRates, type VatCountry } from "@/rules/vat-rates";

const eur = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" });
const pct = (n: number) => `${String(n).replace(".", ",")} %`;

/** Calculadora de IVA por país (issue #23). Cálculo en el navegador; no se envía nada. */
export function VatTool() {
  const [raw, setRaw] = useState("49,99");
  const [mode, setMode] = useState<"gross" | "net">("gross");
  const [country, setCountry] = useState<VatCountry>("FR");
  const amount = Number(raw.replace(/\./g, "").replace(",", "."));
  const c = vatRates.find((r) => r.code === country)!;
  const b = vatBreakdown(amount, c.rate, mode);
  const table = b ? compareGrossPrice(b.gross) : [];

  return (
    <div className="tool-result">
      <div className="border-sand-300 bg-cream-50 grid gap-6 rounded-[1.75rem] border p-6 sm:p-8">
        <Field label="Importe en euros" id="vat-amount" error={raw && !b ? "Escribe un importe válido, por ejemplo 49,99" : undefined}>
          <input id="vat-amount" inputMode="decimal" className={inputClass} value={raw} onChange={(e) => setRaw(e.target.value)} />
        </Field>
        <Chips
          legend="El importe es"
          options={[
            { code: "gross", label: "Precio final con IVA" },
            { code: "net", label: "Precio sin IVA" },
          ]}
          value={[mode]}
          onChange={(v) => setMode(v[0] as "gross" | "net")}
        />
        <Field label="País del comprador" id="vat-country">
          <select id="vat-country" className={inputClass} value={country} onChange={(e) => setCountry(e.target.value as VatCountry)}>
            {vatRates.map((r) => (
              <option key={r.code} value={r.code}>
                {r.name} ({pct(r.rate)})
              </option>
            ))}
          </select>
        </Field>
      </div>

      {b ? (
        <>
          <div className="bg-ink-900 text-cream-50 mt-6 rounded-[1.75rem] p-7 sm:p-9" aria-live="polite">
            <p className="text-coral-500 text-xs font-semibold tracking-[0.14em] uppercase">
              {c.name} · tipo general {pct(c.rate)}
            </p>
            <dl className="mt-5 grid gap-4 min-[360px]:grid-cols-3">
              {[
                ["Sin IVA", b.net],
                ["IVA", b.vat],
                ["Total", b.gross],
              ].map(([k, v]) => (
                <div key={k as string} className="border-cream-50/15 border-l pl-4">
                  <dt className="text-cream-200 text-sm">{k}</dt>
                  <dd className="font-display text-2xl font-semibold tabular-nums sm:text-3xl">{eur.format(v as number)}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="mt-8">
            <h2 className="font-display text-xl font-semibold">Si cobras {eur.format(b.gross)} en todos los países</h2>
            <p className="text-ink-700 mt-1 text-sm">Lo que te queda sin IVA en cada uno, con el tipo general. Útil para fijar un precio único en tu tienda.</p>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[28rem] text-left text-[0.95rem]">
                <thead>
                  <tr className="border-sand-300 text-ink-500 border-b text-sm">
                    <th scope="col" className="py-2 font-semibold">País</th>
                    <th scope="col" className="py-2 text-right font-semibold">Tipo</th>
                    <th scope="col" className="py-2 text-right font-semibold">IVA</th>
                    <th scope="col" className="py-2 text-right font-semibold">Te queda</th>
                  </tr>
                </thead>
                <tbody>
                  {table.map((r) => (
                    <tr key={r.code} className={`border-sand-300 border-b ${r.code === country ? "bg-cream-100 font-semibold" : ""}`}>
                      <th scope="row" className="py-2 font-medium">{r.name}</th>
                      <td className="py-2 text-right tabular-nums">{pct(r.rate)}</td>
                      <td className="py-2 text-right tabular-nums">{eur.format(r.vat)}</td>
                      <td className="py-2 text-right tabular-nums">{eur.format(r.net)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}

      <p className="text-ink-500 mt-6 text-sm leading-relaxed">
        Solo tipos generales, revisados el {VAT_RATES_CHECKED.split("-").reverse().join("/")}. Muchos productos (libros, alimentación, infantil) llevan un tipo reducido distinto en cada país.
        El IVA del país del comprador solo se aplica si superas el umbral de 10.000 € o has optado por tributar en destino.
      </p>
    </div>
  );
}
