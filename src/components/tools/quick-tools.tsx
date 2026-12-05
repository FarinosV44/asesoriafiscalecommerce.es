"use client";

import Link from "next/link";
import { useState } from "react";
import { Chips, Field, inputClass } from "@/components/forms/fields";
import {
  evaluateDac7,
  evaluateFiscalRep,
  evaluateLabelling,
  fiscalRepEstablishments,
  fiscalRepTargets,
  labellingCategories,
  labellingRoles,
  marginCalc,
  type Dac7Input,
  type FiscalRepInput,
  type LabellingCategory,
  type QuickFinding,
  type Role,
} from "@/rules/quick-tools";
import { vatRates, type VatCountry } from "@/rules/vat-rates";
import { localiseLabellingRule, localiseOption, localiseQuick, type OptionList, type RulesCatalog } from "@/rules/i18n/core";
import { buttonClasses } from "@/components/ui/button";
import { useToolI18n } from "./tool-i18n";
import { findingPathEn, needsOfFindings, quoteHrefEn, type IntentNeed } from "@/content/intl/tool-links";

const eur = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" });
const num = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));
const box = "border-sand-300 bg-cream-50 grid gap-6 rounded-[1.75rem] border p-6 sm:p-8";

const toneCls: Record<QuickFinding["level"], string> = {
  identified: "bg-coral-600 text-cream-50",
  possible: "bg-ink-900 text-cream-50",
  review: "bg-sand-300 text-ink-900",
  not_applicable: "bg-cream-200 text-ink-700",
};

/** En inglés (contexto), `need` es la necesidad del formulario inglés a la que lleva el resultado (en español se usa `quote`, el código de servicio). */
function Findings({ items, quote, need = "vat", spain }: { items: QuickFinding[]; quote: string; need?: IntentNeed; spain?: boolean }) {
  const { locale, L, catalog } = useToolI18n();
  const Q = L.quick;
  const en = locale === "en";
  const shown = items.map((f) => localiseQuick(f, locale, catalog));
  const quoteHref = en
    ? quoteHrefEn(needsOfFindings(items.filter((f) => f.level !== "not_applicable"), need, { spain }))
    : `/presupuesto/?desde=herramienta&servicio=${quote}`;
  return (
    <div className="mt-6" aria-live="polite">
      <ul className="grid gap-4" data-testid="quick-findings">
        {shown.map((f) => {
          const href = en ? findingPathEn(f, { spain }) : f.link;
          return (
            <li key={f.id} className="border-sand-300 rounded-[1.25rem] border bg-white/60 p-5">
              <span className={`rounded-pill inline-block px-3 py-1 text-xs font-semibold ${toneCls[f.level]}`}>{L.quickTone[f.level]}</span>
              <p className="font-display mt-3 text-lg font-semibold">{f.title}</p>
              <p className="text-ink-700 mt-1 leading-relaxed">{f.text}</p>
              {href ? (
                <Link href={href} className="text-coral-700 mt-2 inline-block text-sm font-semibold underline-offset-4 hover:underline print:hidden">
                  {Q.seeService}
                </Link>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="text-ink-500 mt-5 text-sm leading-relaxed">{Q.disclaimer}</p>
      <Link href={quoteHref} rel="nofollow" className={buttonClasses({ variant: "secondary", className: "mt-5 print:hidden" })}>
        {Q.quoteCta}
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

const optsFor = (list: OptionList, base: readonly { code: string; label: string }[], locale: "es" | "en", catalog: RulesCatalog | undefined) =>
  base.map((o) => ({ code: o.code, label: localiseOption(list, o.code, locale, o.label, catalog) }));

export function FiscalRepTool() {
  const { locale, L, catalog } = useToolI18n();
  const Q = L.quick.fiscalRep;
  // En español el establecimiento viene marcado (España). En inglés no: hay que elegirlo para ver el resultado.
  const [est, setEst] = useState<FiscalRepInput["establishment"] | null>(locale === "en" ? null : "ES");
  const [targets, setTargets] = useState<string[]>(["DE"]);
  return (
    <div className="tool-result">
      <div className={box}>
        <Chips legend={Q.establishment} options={optsFor("fiscalRepEstablishments", fiscalRepEstablishments, locale, catalog)} value={est ? [est] : []} onChange={(v) => setEst(v[0] as FiscalRepInput["establishment"])} />
        <Chips legend={Q.targets} multiple multipleHint={locale === "en" ? "· you can tick several" : undefined} options={optsFor("fiscalRepTargets", fiscalRepTargets, locale, catalog)} value={targets} onChange={setTargets} />
      </div>
      {est ? (
        <Findings items={evaluateFiscalRep({ establishment: est, targets })} quote="rep" need="fiscal-rep" spain={targets.includes("ES")} />
      ) : (
        <p className="text-ink-500 mt-6 text-sm leading-relaxed" aria-live="polite">
          {Q.choose}
        </p>
      )}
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
  const { locale, L, catalog } = useToolI18n();
  const Q = L.quick.labelling;
  const [role, setRole] = useState<Role>("importer");
  const [cats, setCats] = useState<LabellingCategory[]>(["electric"]);
  const { findings, rules } = evaluateLabelling(role, cats);
  const shownRules = rules.map((r) => localiseLabellingRule(r, locale, catalog));
  const categories = optsFor("labellingCategories", labellingCategories, locale, catalog);
  return (
    <div className="tool-result">
      <div className={box}>
        <Chips legend={Q.role} options={optsFor("labellingRoles", labellingRoles, locale, catalog)} value={[role]} onChange={(v) => setRole(v[0] as Role)} />
        <Chips legend={Q.product} multiple multipleHint={locale === "en" ? "· you can tick several" : undefined} options={categories} value={cats} onChange={(v) => setCats(v as LabellingCategory[])} />
      </div>
      {shownRules.length ? (
        <div className="mt-6">
          <h2 className="font-display text-xl font-semibold">{Q.rules}</h2>
          <ul className="mt-3 grid gap-3" data-testid="labelling-rules">
            {shownRules.map((r) => (
              <li key={r.id} className="border-sand-300 border-b pb-3">
                <p className="font-semibold">{r.title} {r.ce ? <span className="text-coral-700 text-sm">{Q.ce}</span> : null}</p>
                <p className="text-ink-700 text-[0.95rem] leading-relaxed">{r.text}</p>
                <a href={r.source.url} rel="noopener noreferrer" target="_blank" className="text-ink-500 text-sm underline">{r.source.label}</a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <Findings items={findings} quote="gpsr" need="gpsr" />
    </div>
  );
}
