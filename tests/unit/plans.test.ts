import { describe, expect, it } from "vitest";
import { feesByIntent, formatFee } from "@/content/fees";
import { CONTROL_PRICE, PLAN_IDS, featureStatus, getPlan, planPriceText, plans, platformModules } from "@/content/plans";
import { PLATFORM_NOTIFY_HREF, parsePlatformOpen, platformCta } from "@/lib/platform";

/** Intl separa importe y símbolo con espacio duro. */
const nbsp = (s: string) => s.replace(/ /g, " ");

describe("planes de la plataforma (D-055)", () => {
  it("identificadores de plan de código y SQL: free, control, empresa; Gestión es nivel de servicio", () => {
    expect(PLAN_IDS).toEqual(["free", "control", "empresa"]);
    expect(plans.map((p) => p.id)).toEqual(["free", "control", "gestion", "empresa"]);
    expect(getPlan("gestion").mode).toBe("service");
    expect(getPlan("gestion").price.kind).toBe("fees");
  });

  it("Control cuesta 19 €/mes o 190 €/año sin IVA", () => {
    expect(CONTROL_PRICE).toEqual({ monthly: 19, yearly: 190 });
    const p = getPlan("control").price;
    expect(p).toMatchObject({ kind: "subscription", monthly: 19, yearly: 190, currency: "EUR", vatIncluded: false });
    const t = planPriceText(getPlan("control"));
    expect(nbsp(t.amount)).toBe("19 €/mes");
    expect(nbsp(t.detail)).toContain("190 €/año");
    expect(t.detail).toMatch(/sin IVA/i);
  });

  it("Gratis es 0 € y Empresa va por presupuesto", () => {
    expect(getPlan("free").price.kind).toBe("free");
    expect(nbsp(planPriceText(getPlan("free")).amount)).toBe("0 €");
    expect(getPlan("empresa").price.kind).toBe("quote");
  });

  it("el importe de Gestión sale de fees.ts (gestión recurrente por país), no de plans.ts", () => {
    const fee = feesByIntent.vat![2]!;
    const p = getPlan("gestion").price;
    expect(p.kind === "fees" && p.fee).toBe(fee);
    expect(planPriceText(getPlan("gestion")).amount).toBe(formatFee(fee, "es").replace(/\s*\+ IVA$/, ""));
  });

  it("ninguna cifra inventada: los números de los textos son límites de D-055 o el umbral OSS", () => {
    const allowed = new Set(["0", "2", "3", "10.000"]);
    const texts = [...plans.flatMap((p) => [p.name, p.audience, ...p.features.map((f) => f.label)]), ...platformModules.flatMap((m) => [m.name, m.text])];
    const numbers = texts.flatMap((t) => t.match(/\d[\d.]*/g) ?? []).filter((n) => !["303", "349", "390"].includes(n));
    for (const n of numbers) expect(allowed, `cifra no prevista: ${n}`).toContain(n);
    // Los modelos que aparecen son los del calendario fiscal, no cifras comerciales.
    expect(texts.join(" ")).not.toMatch(/clientes|testimoni|certificamos|homologad|garantizad|«es conforme»/i);
  });

  it("solo se marca incluido lo que existe: cerrada, nada de la plataforma está disponible", () => {
    for (const p of plans)
      for (const f of p.features) {
        const st = featureStatus(f, false);
        if (f.phase === 0) expect(st).toBe("now");
        else expect(["preparing", "soon"]).toContain(st);
      }
    for (const m of platformModules) expect(featureStatus(m, false)).toBe("preparing");
  });

  it("abierta, solo la Fase 1 sale incluida; Fase 2 y 3, «Próximamente»", () => {
    for (const f of plans.flatMap((p) => p.features)) {
      const st = featureStatus(f, true);
      if (f.phase === 1) expect(st).toBe("available");
      if (f.phase >= 2) expect(st).toBe("soon");
    }
  });

  it("ningún plan ofrece intermediación IOSS ni representación de RAEE o pilas (D-029, LEGAL-MATRIX 3b, 5 y 6)", () => {
    const all = plans.flatMap((p) => p.features.map((f) => f.label)).join(" ");
    expect(all).not.toMatch(/intermediari/i);
    expect(all).not.toMatch(/representa\w* .*(RAEE|pilas)/i);
  });
});

describe("interruptor de la plataforma", () => {
  it("solo «true» la abre", () => {
    expect(parsePlatformOpen("true")).toBe(true);
    for (const v of [undefined, "", "false", "1", "TRUE", "yes"]) expect(parsePlatformOpen(v)).toBe(false);
  });

  it("cerrada lleva a «Avísame cuando abra» (contacto exprés); abierta, a crear cuenta", () => {
    expect(platformCta(false)).toEqual({ href: PLATFORM_NOTIFY_HREF, label: "Avísame cuando abra" });
    expect(PLATFORM_NOTIFY_HREF).toBe("/contacto/?asunto=plataforma");
    expect(platformCta(true)).toEqual({ href: "/registro/", label: "Crear cuenta gratis" });
  });
});
