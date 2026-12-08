import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PlanCards } from "@/components/home/plan-cards";
import { formatFee } from "@/content/fees";
import { FEATURE_BUILT } from "@/content/feature-build";
import { CONTROL_PRICE, MANAGEMENT_FEE_LABEL, PLAN_IDS, getPlan, planPriceText, planText, plans, platformModules } from "@/content/plans";
import { pricesByEsSlug } from "@/content/prices";
import { PLANS_HREF, PLATFORM_NOTIFY_HREF, parsePlatformOpen, platformCta, plansHref } from "@/lib/platform";

/** Intl separa importe y símbolo con espacio duro. */
const nbsp = (s: string) => s.replace(/ /g, " ");

describe("planes de la plataforma (D-063)", () => {
  it("identificadores de plan de código y SQL: free, control, empresa; Gestión es nivel de servicio", () => {
    expect(PLAN_IDS).toEqual(["free", "control", "empresa"]);
    expect(plans.map((p) => p.id)).toEqual(["free", "control", "gestion", "empresa"]);
    expect(getPlan("gestion").mode).toBe("service");
    expect(getPlan("gestion").price.kind).toBe("fees");
    // Gratis, Control y Empresa son planes de la plataforma: no se contratan hasta que abra.
    for (const id of PLAN_IDS) expect(getPlan(id).mode, id).toBe("platform");
  });

  it("Control cuesta 29 €/mes o 290 €/año sin IVA (D-070, también en inglés)", () => {
    expect(CONTROL_PRICE).toEqual({ monthly: 29, yearly: 290 });
    const p = getPlan("control").price;
    expect(p).toMatchObject({ kind: "subscription", monthly: 29, yearly: 290, currency: "EUR", vatIncluded: false });
    const t = planPriceText(getPlan("control"));
    expect(nbsp(t.amount)).toBe("29 €/mes");
    expect(nbsp(t.detail)).toContain("290 €/año");
    expect(t.detail).toMatch(/sin IVA/i);
    const en = planPriceText(getPlan("control"), "en");
    expect(nbsp(en.amount)).toBe("€29/month");
    expect(nbsp(en.detail)).toContain("€290/year");
    expect(en.detail).toMatch(/exclude VAT/);
  });

  it("Gratis es 0 € y Empresa va por presupuesto", () => {
    expect(getPlan("free").price.kind).toBe("free");
    expect(nbsp(planPriceText(getPlan("free")).amount)).toBe("0 €");
    expect(getPlan("empresa").price.kind).toBe("quote");
  });

  it("el importe de Gestión es la cuota mensual «Gestión recurrente por país» de prices.ts, elegida por su nombre", () => {
    const item = pricesByEsSlug["iva-internacional"].find((i) => i.label === MANAGEMENT_FEE_LABEL);
    expect(item?.fee?.unit).toBe("month");
    const p = getPlan("gestion").price;
    expect(p.kind === "fees" && p.fee).toBe(item!.fee);
    expect(planPriceText(getPlan("gestion")).detail).toContain(formatFee(item!.fee, "es").replace(/\s*\+ IVA$/, ""));
    // La tarjeta dice «Según país» (D-068); la cuota de prices.ts sale en el detalle.
    expect(planPriceText(getPlan("gestion")).amount).toBe("Según país");
    expect(planPriceText(getPlan("gestion"), "en").amount).toBe("Priced per country");
    expect(nbsp(planPriceText(getPlan("gestion")).detail)).toContain("desde 119 €/mes por país");
    expect(nbsp(planPriceText(getPlan("gestion"), "en").detail)).toContain("from €119/month per country");
    expect(planPriceText(getPlan("gestion"), "en").detail).toMatch(/Excluding VAT/);
  });

  it("contenido de las cuatro tarjetas fijado por el propietario (D-068), en español e inglés", () => {
    const view = (id: "free" | "control" | "gestion" | "empresa", l: "es" | "en") => {
      const p = getPlan(id);
      const t = planText(p, l);
      return { name: t.name, audience: t.audience, features: t.features, amount: planPriceText(p, l).amount };
    };
    expect(view("free", "es")).toMatchObject({
      name: "Gratis",
      audience: "Para empezar",
      features: ["Diagnóstico de cumplimiento", "Calendario de obligaciones", "Países y registros fiscales", "Contador OSS manual"],
    });
    expect(nbsp(view("free", "es").amount)).toBe("0 €");
    expect(planPriceText(getPlan("free")).detail).toBe("Para siempre");
    expect(planPriceText(getPlan("free"), "en").detail).toBe("Forever");
    expect(view("control", "es").features).toEqual([
      "Todo lo incluido en Gratis",
      "Importación Amazon y Shopify",
      "Estimación de IVA por país",
      "Control EPR y GPSR",
      "Informes exportables",
      "Vigilancia de números de IVA en VIES",
      "Hasta 3 usuarios",
    ]);
    expect(view("gestion", "es")).toMatchObject({ audience: "Software + servicios profesionales", amount: "Según país" });
    expect(view("gestion", "es").features).toEqual([
      "Plan Control incluido en los encargos con app",
      "Asesor especializado",
      "Gestión de obligaciones contratadas",
      "Registros y declaraciones contratados",
      "Seguimiento del alta fase a fase",
      "Representación fiscal según encargo",
    ]);
    expect(view("empresa", "es")).toMatchObject({
      audience: "Soluciones corporativas",
      amount: "A medida",
      features: ["Gestión multinacional", "Múltiples sociedades", "Integraciones personalizadas", "Interlocutor dedicado", "Presupuesto individualizado"],
    });
    expect(view("free", "en")).toMatchObject({ name: "Free", audience: "To get started" });
    expect(view("gestion", "en")).toMatchObject({ audience: "Software + professional services", amount: "Priced per country" });
    expect(view("empresa", "en")).toMatchObject({ audience: "Corporate solutions", amount: "Tailored" });
    // «Captación de clientes» es un objetivo interno, no un texto para el visitante.
    expect(JSON.stringify(plans)).not.toMatch(/Captaci|acquisition/i);
    // «Plan Control incluido» solo cuando el encargo incluye la app (engagements.includes_app).
    expect(getPlan("gestion").features[0].label).toMatch(/encargos con app/);
  });

  it("texto inglés de las tarjetas fijado por el propietario (D-069), literal a propósito: no sigue a plans.ts si alguien lo cambia", () => {
    const en = (id: "free" | "control" | "gestion" | "empresa") => planText(getPlan(id), "en");
    expect(en("free").features).toEqual(["Compliance check", "Compliance calendar", "Countries and tax registrations", "OSS threshold tracker (manual)"]);
    expect(en("control").features).toEqual(["Everything in Free", "Amazon and Shopify import", "VAT estimate by country", "EPR and GPSR tracking", "Exportable reports", "VIES monitoring of VAT numbers", "Up to 3 users"]);
    expect(en("gestion").features).toEqual([
      "Control plan included when your engagement covers the app",
      "Specialist adviser",
      "Filings and obligations you engage us for",
      "Registrations and returns you engage us for",
      "Step-by-step registration tracker",
      "Fiscal representation, where engaged",
    ]);
    expect(en("empresa").features).toEqual(["Multi-country management", "Multiple companies", "Custom integrations", "Dedicated account manager", "Custom quote"]);
    // Cada tarjeta lleva un subtítulo corto, como Gratis, Gestión y Empresa.
    expect([en("free"), en("control"), en("gestion"), en("empresa")].map((t) => t.audience.length < 40)).toEqual([true, true, true, true]);
    expect(planText(getPlan("control"), "es").audience).toBe("Cumplimiento autogestionado");
    expect(planPriceText(getPlan("gestion"), "en").amount).toBe("Priced per country");
    // El sitio dice «fiscal representation», no «tax representation».
    expect(JSON.stringify(plans)).not.toMatch(/Tax representation/);
  });

  it("inglés primero (D-066): cada campo de cada plan tiene texto en español y en inglés, ninguno vacío ni igual al español por descuido", () => {
    // Único texto que se escribe igual en los dos idiomas: el nombre propio del plan.
    const SAME = new Set(["Control"]);
    const pairs: [string, string, string][] = [];
    for (const p of plans) {
      pairs.push([`${p.id}.name`, p.name, p.en.name], [`${p.id}.audience`, p.audience, p.en.audience]);
      for (const f of p.features) pairs.push([`${p.id}.feature «${f.label}»`, f.label, f.en]);
      for (const l of ["es", "en"] as const) {
        const t = planPriceText(p, l);
        expect(t.amount.trim().length, `${p.id} amount ${l}`).toBeGreaterThan(0);
        expect(t.detail.trim().length, `${p.id} detail ${l}`).toBeGreaterThan(0);
      }
      const e = planPriceText(p, "es");
      const n = planPriceText(p, "en");
      if (p.price.kind !== "subscription") pairs.push([`${p.id}.amount`, e.amount, n.amount]);
      pairs.push([`${p.id}.detail`, e.detail, n.detail]);
    }
    for (const [where, es, en] of pairs) {
      expect(es.trim().length, `${where} (es) vacío`).toBeGreaterThan(0);
      expect(en.trim().length, `${where} (en) vacío`).toBeGreaterThan(0);
      if (!SAME.has(es)) expect(en, `${where}: el inglés es igual al español`).not.toBe(es);
      if (!where.endsWith(".detail")) expect(en, `${where}: el inglés debe empezar en mayúscula`).toMatch(/^[A-Z0-9€]/);
      // Sin restos de español en el texto inglés.
      expect(en, `${where}: español en el texto inglés`).not.toMatch(/[áéíóúñ¿¡«»]|\b(para|según|plan incluido|con|los|las|del)\b/i);
    }
  });

  it("cada plan y cada función tiene su versión inglesa", () => {
    for (const p of plans) {
      const en = planText(p, "en");
      expect(en.name.length, p.id).toBeGreaterThan(1);
      expect(en.features).toHaveLength(p.features.length);
      for (const f of en.features) expect(f, p.id).toMatch(/^[A-Z]/);
    }
    expect(planText(getPlan("gestion"), "en").name).toBe("Managed");
  });

  it("ninguna cifra inventada: los números de los textos son límites de D-063 o el umbral OSS", () => {
    const allowed = new Set(["2", "3", "10.000"]);
    const texts = [
      ...plans.flatMap((p) => [p.name, p.audience, p.en.name, p.en.audience, ...p.features.flatMap((f) => [f.label, f.en])]),
      ...platformModules.flatMap((m) => [m.name, m.text]),
    ];
    // Los modelos que aparecen son los del calendario fiscal, no cifras comerciales.
    const numbers = texts.flatMap((t) => t.match(/\d[\d.]*/g) ?? []).filter((n) => !["303", "349", "390"].includes(n));
    for (const n of numbers) expect(allowed, `cifra no prevista: ${n}`).toContain(n);
    expect(texts.join(" ")).not.toMatch(/clientes|clients|testimoni|certificamos|certif(y|ied)|homologad|garantizad|guarantee|«es conforme»/i);
  });

  it("el estado de construcción de cada función vive en feature-build.ts y solo alimenta la puerta de lanzamiento (D-069)", () => {
    const listed = [...plans.flatMap((p) => p.features.map((f) => [f.id, f.built] as const)), ...platformModules.map((m) => [`module.${m.id}`, m.built] as const)];
    // Las claves del mapa son exactamente las funciones de las tarjetas y los módulos: ninguna se escapa de la puerta ni sobra.
    expect(listed.map(([k]) => k).sort()).toEqual(Object.keys(FEATURE_BUILT).sort());
    expect(new Set(listed.map(([k]) => k)).size).toBe(listed.length);
    for (const [k, built] of listed) expect(built, k).toBe(FEATURE_BUILT[k]);
    // «Todo lo incluido en Gratis» no puede estar construido antes que las funciones de Gratis.
    const free = plans.find((p) => p.id === "free")!.features.every((f) => f.built);
    if (!free) expect(FEATURE_BUILT["control.everything-in-free"]).toBe(false);
    // Los servicios con encargo o presupuesto se prestan ya fuera de la plataforma.
    for (const k of ["gestion.adviser", "gestion.obligations", "gestion.registrations", "gestion.representation", "empresa.integrations", "empresa.quote"]) expect(FEATURE_BUILT[k], k).toBe(true);
  });

  it("ningún plan ofrece intermediación IOSS ni representación de RAEE o pilas (D-029, LEGAL-MATRIX 3b, 5 y 6)", () => {
    const all = plans.flatMap((p) => p.features.flatMap((f) => [f.label, f.en])).join(" ");
    expect(all).not.toMatch(/intermediar/i);
    expect(all).not.toMatch(/representa\w* .*(RAEE|pilas|WEEE|batter)/i);
  });
});

describe("tarjetas de planes (render)", () => {
  const CHECK = "m5 12.5 4.5 4.5L19 7.5"; // trazo del icono «check»
  const CLOCK = "M12 7v5l3 2"; // trazo del icono «clock»
  const featureItems = (html: string) => [...html.matchAll(/<li class="flex gap-2\.5">([\s\S]*?)<\/li>/g)].map((m) => m[1]);
  const card = (html: string, id: string) => html.split(`data-testid="plan-`).find((c) => c.startsWith(`${id}"`)) ?? "";

  it("el trazo del tic que busca el test es el del icono", () => {
    expect(renderToStaticMarkup(createElement(PlanCards, { open: true }))).toContain(CHECK);
  });

  for (const [open, locale] of [
    [false, "es"],
    [true, "es"],
    [false, "en"],
    [true, "en"],
  ] as const) {
    it(`${locale}, con la plataforma ${open ? "abierta" : "cerrada"}: sin marcas por función (D-069); solo «En preparación» de la plataforma entera cuando está cerrada`, () => {
      const html = renderToStaticMarkup(createElement(PlanCards, { open, locale }));
      const preparing = locale === "en" ? "In preparation" : "En preparación";
      const list = featureItems(html);
      expect(list.length).toBe(plans.flatMap((p) => p.features).length);
      // Todas las funciones se enseñan igual, con tic: ni reloj, ni punto, ni nota por función, ni data-status.
      for (const li of list) {
        expect(li).toContain(CHECK);
        expect(li).not.toContain(CLOCK);
      }
      expect(html).not.toMatch(/próximamente|coming soon|data-status/i);
      for (const id of PLAN_IDS) expect(card(html, id).includes(preparing), id).toBe(!open);
      expect(card(html, "gestion")).not.toContain(preparing);
      expect(html).not.toMatch(/\((en preparación|in preparation)\)/i);
    });
  }
});

describe("interruptor de la plataforma", () => {
  it("solo «true» la abre", () => {
    expect(parsePlatformOpen("true")).toBe(true);
    for (const v of [undefined, "", "false", "1", "TRUE", "yes"]) expect(parsePlatformOpen(v)).toBe(false);
  });

  it("cerrada, o abierta sin /registro/, lleva al aviso de apertura; abierta y con alta, a crear cuenta", () => {
    const notify = { href: PLATFORM_NOTIFY_HREF, label: "Avísame cuando abra" };
    expect(PLATFORM_NOTIFY_HREF).toBe("/#avisame");
    expect(platformCta(false, false)).toEqual(notify);
    expect(platformCta(false, true)).toEqual(notify);
    expect(platformCta(true, false)).toEqual(notify);
    expect(platformCta(true, true)).toEqual({ href: "/registro/", label: "Crear cuenta gratis" });
    expect(platformCta(false, false, "en")).toEqual({ href: "/en/#avisame", label: "Notify me when it opens" });
  });

  it("«Ver planes» apunta a la página de planes de cada idioma (U7); sin ella, al adelanto de la portada", () => {
    expect(PLANS_HREF).toBe("/planes/");
    expect(plansHref("es")).toBe("/planes/");
    expect(plansHref("en")).toBe("/en/plans/");
  });
});
