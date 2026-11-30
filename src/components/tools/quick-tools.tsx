"use client";

import Link from "next/link";
import { useState } from "react";
import { Chips, Field, inputClass } from "@/components/forms/fields";
import {
  evaluateDac7,
  evaluateFiscalRep,
  evaluateLabelling,
  labellingCategories,
  marginCalc,
  type Dac7Input,
  type FiscalRepInput,
  type LabellingCategory,
  type QuickFinding,
  type Role,
} from "@/rules/quick-tools";
import { vatRates, type VatCountry } from "@/rules/vat-rates";

const eur = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" });
const num = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));
const box = "border-sand-300 bg-cream-50 grid gap-6 rounded-[1.75rem] border p-6 sm:p-8";

const tone: Record<QuickFinding["level"], { label: string; cls: string }> = {
  identified: { label: "Te afecta", cls: "bg-coral-600 text-cream-50" },
  possible: { label: "Probable", cls: "bg-ink-900 text-cream-50" },
  review: { label: "Revisar", cls: "bg-sand-300 text-ink-900" },
  not_applicable: { label: "No aplica", cls: "bg-cream-200 text-ink-700" },
};

function Findings({ items, quote }: { items: QuickFinding[]; quote: string }) {
  return (
    <div className="mt-6" aria-live="polite">
      <ul className="grid gap-4" data-testid="quick-findings">
        {items.map((f) => (
          <li key={f.title} className="border-sand-300 rounded-[1.25rem] border bg-white/60 p-5">
            <span className={`rounded-pill inline-block px-3 py-1 text-xs font-semibold ${tone[f.level].cls}`}>{tone[f.level].label}</span>
            <p className="font-display mt-3 text-lg font-semibold">{f.title}</p>
            <p className="text-ink-700 mt-1 leading-relaxed">{f.text}</p>
            {f.link ? (
              <Link href={f.link} className="text-coral-700 mt-2 inline-block text-sm font-semibold underline-offset-4 hover:underline print:hidden">
                Ver el servicio
              </Link>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="text-ink-500 mt-5 text-sm leading-relaxed">Resultado orientativo y sujeto a estudio. No sustituye el análisis de tu caso. Nada de lo que marcas sale de tu navegador.</p>
      <Link href={`/presupuesto/?desde=herramienta&servicio=${quote}`} className="bg-ink-900 text-cream-50 rounded-pill mt-5 inline-flex items-center px-6 py-3 font-semibold print:hidden">
        Pedir presupuesto con este resultado
      </Link>
    </div>
  );
}

export function Dac7Tool() {
  const [seller, setSeller] = useState<Dac7Input["seller"]>("individual");
  const [activity, setActivity] = useState<Dac7Input["activity"]>("goods");
  const [sales, setSales] = useState("40");
  const [amount, setAmount] = useState("3.500");
  const [platforms, setPlatforms] = useState("1");
  const ok = [sales, amount, platforms].every((s) => Number.isFinite(num(s)) && num(s) >= 0);
  const res = ok ? evaluateDac7({ seller, activity, sales: num(sales), amount: num(amount), platforms: Math.max(1, num(platforms)) }) : [];
  return (
    <div className="tool-result">
      <div className={box}>
        <Chips legend="Vendes como" options={[{ code: "individual", label: "Persona física" }, { code: "company", label: "Sociedad" }, { code: "listed", label: "Cotizada o filial" }, { code: "public", label: "Entidad pública" }]} value={[seller]} onChange={(v) => setSeller(v[0] as Dac7Input["seller"])} />
        <Chips legend="Qué vendes en la plataforma" options={[{ code: "goods", label: "Productos" }, { code: "services", label: "Servicios personales" }, { code: "rental", label: "Alquileres" }, { code: "transport", label: "Alquiler de vehículos" }]} value={[activity]} onChange={(v) => setActivity(v[0] as Dac7Input["activity"])} />
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Ventas en el año (en una plataforma)" id="dac7-sales"><input id="dac7-sales" inputMode="numeric" className={inputClass} value={sales} onChange={(e) => setSales(e.target.value)} /></Field>
          <Field label="Importe en euros" id="dac7-amount"><input id="dac7-amount" inputMode="decimal" className={inputClass} value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
          <Field label="Plataformas en las que vendes" id="dac7-platforms"><input id="dac7-platforms" inputMode="numeric" className={inputClass} value={platforms} onChange={(e) => setPlatforms(e.target.value)} /></Field>
        </div>
      </div>
      {ok ? <Findings items={res} quote="tax" /> : <p className="text-coral-700 mt-4">Escribe cifras válidas.</p>}
    </div>
  );
}

const repCountries = [
  { code: "ES", label: "España" }, { code: "DE", label: "Alemania" }, { code: "FR", label: "Francia" }, { code: "IT", label: "Italia" },
  { code: "NL", label: "Países Bajos" }, { code: "PL", label: "Polonia" }, { code: "BE", label: "Bélgica" }, { code: "PT", label: "Portugal" },
  { code: "GB", label: "Reino Unido" }, { code: "CH", label: "Suiza" }, { code: "NO", label: "Noruega" },
];

export function FiscalRepTool() {
  const [est, setEst] = useState<FiscalRepInput["establishment"]>("ES");
  const [targets, setTargets] = useState<string[]>(["DE"]);
  return (
    <div className="tool-result">
      <div className={box}>
        <Chips legend="¿Dónde está establecida tu empresa?" options={[{ code: "ES", label: "España" }, { code: "EU", label: "Otro país de la UE" }, { code: "AGREEMENT", label: "Fuera de la UE con acuerdo (p. ej. Reino Unido, Noruega)" }, { code: "NON_EU", label: "Fuera de la UE (China, EE. UU., otros)" }]} value={[est]} onChange={(v) => setEst(v[0] as FiscalRepInput["establishment"])} />
        <Chips legend="¿En qué países necesitas número de IVA?" multiple options={repCountries} value={targets} onChange={setTargets} />
      </div>
      <Findings items={evaluateFiscalRep({ establishment: est, targets })} quote="rep" />
    </div>
  );
}

export function MarginTool() {
  const [f, setF] = useState({ gross: "29,99", cost: "8", commission: "15", fixed: "0", shipping: "4,5", ads: "2" });
  const [country, setCountry] = useState<VatCountry>("ES");
  const [onGross, setOnGross] = useState(true);
  const rate = vatRates.find((r) => r.code === country)!.rate;
  const r = marginCalc({ gross: num(f.gross), vatRate: rate, cost: num(f.cost), commissionPct: num(f.commission), fixedFee: num(f.fixed), shipping: num(f.shipping), ads: num(f.ads), commissionOnGross: onGross });
  const field = (k: keyof typeof f, label: string, hint?: string) => (
    <Field label={label} id={`m-${k}`} hint={hint}>
      <input id={`m-${k}`} inputMode="decimal" className={inputClass} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
    </Field>
  );
  return (
    <div className="tool-result">
      <div className={box}>
        <div className="grid gap-4 sm:grid-cols-2">
          {field("gross", "Precio de venta con IVA (€)")}
          <Field label="País del comprador (IVA)" id="m-country">
            <select id="m-country" className={inputClass} value={country} onChange={(e) => setCountry(e.target.value as VatCountry)}>
              {vatRates.map((v) => (
                <option key={v.code} value={v.code}>{v.name} ({String(v.rate).replace(".", ",")} %)</option>
              ))}
            </select>
          </Field>
          {field("cost", "Coste del producto (€)", "Sin IVA si lo deduces")}
          {field("commission", "Comisión del marketplace (%)", "Consulta la de tu categoría")}
          {field("fixed", "Tarifa fija por unidad (€)")}
          {field("shipping", "Envío o logística por unidad (€)")}
          {field("ads", "Publicidad por unidad (€)")}
        </div>
        <Chips legend="La comisión se calcula sobre" options={[{ code: "gross", label: "El precio con IVA" }, { code: "net", label: "El precio sin IVA" }]} value={[onGross ? "gross" : "net"]} onChange={(v) => setOnGross(v[0] === "gross")} />
      </div>
      {r ? (
        <div className="bg-ink-900 text-cream-50 mt-6 rounded-[1.75rem] p-7 sm:p-9" aria-live="polite" data-testid="margin-result">
          <dl className="grid grid-cols-2 gap-5 sm:grid-cols-3">
            {[
              ["Ingreso sin IVA", eur.format(r.net)],
              ["IVA", eur.format(r.vat)],
              ["Comisión", eur.format(r.commission)],
              ["Costes totales", eur.format(r.costs)],
              ["Beneficio por unidad", eur.format(r.profit)],
              ["Margen sobre ingreso", `${String(r.marginPct).replace(".", ",")} %`],
            ].map(([k, v]) => (
              <div key={k} className="border-cream-50/15 border-l pl-4">
                <dt className="text-cream-200 text-sm">{k}</dt>
                <dd className={`font-display text-2xl font-semibold tabular-nums ${k === "Beneficio por unidad" && r.profit < 0 ? "text-coral-500" : ""}`}>{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : (
        <p className="text-coral-700 mt-4">Revisa los importes: deben ser números positivos y la comisión no puede pasar del 100 %.</p>
      )}
      <p className="text-ink-500 mt-5 text-sm leading-relaxed">
        Las comisiones son las que escribes tú; no consultamos tarifas en tiempo real. No incluye impuesto sobre beneficios, devoluciones ni almacenaje de larga duración. El IVA es el tipo general del país elegido.
      </p>
    </div>
  );
}

export function LabellingTool() {
  const [role, setRole] = useState<Role>("importer");
  const [cats, setCats] = useState<LabellingCategory[]>(["electric"]);
  const { findings, rules } = evaluateLabelling(role, cats);
  return (
    <div className="tool-result">
      <div className={box}>
        <Chips legend="Tu papel" options={[{ code: "manufacturer", label: "Fabricante o marca propia" }, { code: "importer", label: "Importo de fuera de la UE" }, { code: "distributor", label: "Revendo producto de la UE" }]} value={[role]} onChange={(v) => setRole(v[0] as Role)} />
        <Chips legend="¿Qué es tu producto?" multiple options={labellingCategories} value={cats} onChange={(v) => setCats(v as LabellingCategory[])} />
      </div>
      {rules.length ? (
        <div className="mt-6">
          <h2 className="font-display text-xl font-semibold">Normas que se aplican</h2>
          <ul className="mt-3 grid gap-3" data-testid="labelling-rules">
            {rules.map((r) => (
              <li key={r.title} className="border-sand-300 border-b pb-3">
                <p className="font-semibold">{r.title} {r.ce ? <span className="text-coral-700 text-sm">· marcado CE</span> : null}</p>
                <p className="text-ink-700 text-[0.95rem] leading-relaxed">{r.text}</p>
                <a href={r.source.url} rel="noopener noreferrer" target="_blank" className="text-ink-500 text-sm underline">{r.source.label}</a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <Findings items={findings} quote="gpsr" />
    </div>
  );
}
