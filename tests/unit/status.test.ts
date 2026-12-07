import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EU_MARKETS } from "@/content/catalog";
import { CALENDAR_VERSION } from "@/rules/calendar";
import { compareCountries, countryLabel, EU27, isIsoCountry, normaliseCountry } from "@/rules/countries";
import { evaluateAll, evaluateAmazon, RULES_VERSION } from "@/rules/engine";
import { vatRates } from "@/rules/vat-rates";
import {
  DEADLINE_MARK_STATES,
  DOCUMENT_CATEGORIES,
  EPR_STREAMS,
  MANAGED_BY,
  OSS_SALE_SOURCES,
  REGISTRATION_KINDS,
  REGISTRATION_STATUSES,
  REPRESENTATIVES,
  kindLabel,
  localRegistrationKeys,
  registrationLabel,
  registrationStatusLabel,
  streamLabel,
} from "@/rules/registrations";
import {
  answersForEntity,
  calendarInputFor,
  classifyFinding,
  countryStatuses,
  DEADLINE_KEY_PATTERN,
  establishmentFor,
  findingItems,
  ossThreshold,
  personalCalendar,
  requirementsFromFindings,
  STATUS_REVIEW_STATUS,
  STATUS_VERSION,
  statusesFromPlan,
  versions,
  type CountryStatus,
  type Requirement,
  type StatusInput,
  type StatusPlan,
} from "@/rules/status";
import { DEFAULT_LANG, STATUS_CATALOGS, statusCatalog, statusEn, statusEs } from "@/rules/status-text";
import { answerMatrix } from "./answers-matrix";
import { doc, entity, finding, profileOf, reg, req, sale } from "./status-fixtures";

const byCountry = (list: CountryStatus[], c: string) => {
  const r = list.find((x) => x.country === c);
  if (!r) throw new Error(`sin fila ${c}: ${list.map((x) => x.country).join(",")}`);
  return r;
};
const codes = (s: CountryStatus) => s.reasons.map((r) => `${r.code}${r.ref ? `:${r.ref}` : ""}`);
const shape = (r: Requirement[]) => r.map((x) => [x.country, x.kind, x.stream ?? "", x.needsRepresentative ? "rep" : "", x.level, (x.notes ?? []).join("+")].join("|"));

/* ------------------------------------------------------------------ */

describe("versiones y revisión", () => {
  it("STATUS_VERSION tiene el formato y la revisión sigue pendiente", () => {
    expect(STATUS_VERSION).toMatch(/^\d{4}\.\d{2}-s\d+$/);
    expect(STATUS_REVIEW_STATUS).toBe("pending");
  });
  it("versions() junta reglas, estado y calendario; el pie no muestra la revisión (D-005)", () => {
    expect(versions()).toEqual({ rules: RULES_VERSION, status: STATUS_VERSION, calendar: CALENDAR_VERSION });
    for (const c of [statusEn, statusEs]) {
      const label = c.versions(versions());
      for (const v of [RULES_VERSION, STATUS_VERSION, CALENDAR_VERSION]) expect(label).toContain(v);
      for (const t of [label, ...Object.values(c.notes)]) expect(t).not.toMatch(/revisad|aprobad|pending|pendiente de revisión|reviewed by|approved/i);
    }
    expect(statusEs.versions({ ...versions(), vatRates: "2026-11-28" })).toContain("Tipos de IVA 2026-11-28");
    expect(statusEn.versions({ ...versions(), vatRates: "2026-11-28" })).toContain("VAT rates 2026-11-28");
  });
  it("inglés por defecto; español de España como segundo idioma", () => {
    expect(DEFAULT_LANG).toBe("en");
    expect(statusCatalog()).toBe(statusEn);
    expect(statusCatalog("es")).toBe(statusEs);
    expect(STATUS_CATALOGS).toEqual({ en: statusEn, es: statusEs });
  });
  it("los dos catálogos tienen las mismas claves y ningún texto vacío ni repetido entre idiomas por descuido", () => {
    const flat = (c: typeof statusEn) => ({ ...c.light, ...c.reason, ...c.requirementNote, ...c.notes, ...c.thresholdState, notRequired: c.notRequired, liva: c.thresholdSources.liva, directive: c.thresholdSources.directive });
    const en = flat(statusEn);
    const es = flat(statusEs);
    expect(Object.keys(en).sort()).toEqual(Object.keys(es).sort());
    for (const k of Object.keys(en)) {
      expect(en[k as keyof typeof en].trim().length, k).toBeGreaterThan(0);
      expect(es[k as keyof typeof es].trim().length, k).toBeGreaterThan(0);
    }
    // Solo coinciden las palabras que son iguales en los dos idiomas.
    expect(Object.keys(en).filter((k) => en[k as keyof typeof en] === es[k as keyof typeof es])).toEqual([]);
  });
  it("textos obligatorios de §4.7 (español)", () => {
    const n = statusEs.notes;
    expect(n.status).toContain("según los datos que has introducido");
    expect(n.status).toMatch(/no una declaración/);
    expect(n.calendar).toMatch(/^Último día orientativo/);
    expect(n.calendar).toMatch(/festivos autonómicos/);
    expect(n.sheet).toMatch(/No es un certificado/);
    expect(n.oss).toMatch(/No es una declaración/);
    expect(n.noFiling).toMatch(/ni presenta una declaración/);
    expect(statusEs.light).toEqual({ green: "Sin pendientes según tus datos", amber: "Revisar", red: "Acción necesaria", grey: "Sin datos" });
    expect(statusEs.notRequired).toBe("Marcado por ti como no necesario");
    expect(statusEs.requirementNote.ioss_intermediary_not_offered).toBe("Normalmente necesitarás un intermediario establecido en la UE; nosotros no actuamos como tal.");
  });
  it("textos obligatorios de §4.7 (inglés)", () => {
    const n = statusEn.notes;
    expect(n.status).toContain("from the data you have entered");
    expect(n.status).toMatch(/not a tax return/);
    expect(n.calendar).toMatch(/^Indicative last day/);
    expect(n.calendar).toMatch(/Regional and local holidays/);
    expect(n.sheet).toMatch(/not a certificate/);
    expect(n.oss).toMatch(/not a tax return/);
    expect(n.noFiling).toMatch(/files a tax return/);
    expect(statusEn.light).toEqual({ green: "Nothing pending based on your data", amber: "Review", red: "Action needed", grey: "No data" });
    expect(statusEn.requirementNote.ioss_intermediary_not_offered).toBe("You will usually need an intermediary established in the EU; we do not act as one.");
    // Sin colaborador confirmado, ningún texto promete ponerle en contacto con uno.
    for (const c of [statusEn, statusEs]) expect(c.requirementNote.ioss_intermediary_not_offered).not.toMatch(/coordin|put you in touch/i);
  });
  it("los textos no afirman cumplimiento (lista de §6)", () => {
    for (const c of [statusEn, statusEs]) {
      const all = [...Object.values(c.light), ...Object.values(c.reason), ...Object.values(c.requirementNote), c.notes.status, c.notes.calendar, c.notes.oss];
      for (const t of all) expect(t).not.toMatch(/\b(conforme|homologado|cumples|compliant|certified)\b/i);
    }
  });
});

/* ------------------------------------------------------------------ */

describe("catálogos", () => {
  it("EU-27: 27 códigos, los mismos que la tabla de tipos de IVA, con su nombre español", () => {
    expect(EU27).toHaveLength(27);
    expect(EU27.map((c) => c.code).sort()).toEqual(vatRates.map((c) => c.code).sort());
    for (const c of EU27) expect(countryLabel(c.code, "es")).toBe(vatRates.find((v) => v.code === c.code)!.name);
    for (const c of EU27) expect(countryLabel(c.code)).toBe(c.en);
  });
  it("los mercados UE del catálogo están en EU-27", () => {
    for (const m of EU_MARKETS) if (m !== "OTHER_EU") expect(EU27.map((c) => c.code)).toContain(m);
  });
  it("etiquetas de países y pseudofilas en los dos idiomas; un código desconocido se muestra tal cual", () => {
    expect(countryLabel("GB")).toBe("United Kingdom");
    expect(countryLabel("GB", "es")).toBe("Reino Unido");
    expect(countryLabel("NON_EU", "es")).toBe("Fuera de la UE: no lo seguimos aquí");
    expect(countryLabel("NON_EU")).toBe("Outside the EU: not tracked here");
    expect(countryLabel("OTHER_EU", "es")).toBe("Otros países de la UE");
    expect(countryLabel("EU", "es")).toMatch(/Unión Europea/);
    expect(countryLabel("ZZ")).toBe("ZZ");
    expect(countryLabel("ZZ", "es")).toBe("ZZ");
    expect(countryLabel("KR")).toBe("South Korea");
    expect(countryLabel("KR", "es")).toBe("Corea del Sur");
    for (const c of ["KR", "CN", "US", "JP", "IN", "TR", "CA", "AU", "HK", "TW", "SG", "IL", "UA", "AE", "BR", "MX", "CH", "NO"]) {
      expect(countryLabel(c), c).not.toBe(c);
      expect(countryLabel(c, "es"), c).not.toBe(c);
    }
    expect(normaliseCountry("EL")).toBe("GR");
    expect(normaliseCountry("DE")).toBe("DE");
    expect(isIsoCountry("EU")).toBe(false);
  });
  it("orden por nombre en cada idioma, luego códigos sin etiqueta, luego pseudofilas", () => {
    const list = ["NON_EU", "ZZ", "SE", "EU", "DE", "OTHER_EU", "ES", "AT", "GB", "US"];
    expect([...list].sort((a, b) => compareCountries(a, b, "es"))).toEqual(["DE", "AT", "ES", "US", "GB", "SE", "ZZ", "EU", "OTHER_EU", "NON_EU"]);
    expect([...list].sort((a, b) => compareCountries(a, b))).toEqual(["AT", "DE", "ES", "SE", "GB", "US", "ZZ", "EU", "OTHER_EU", "NON_EU"]);
  });
  it("etiquetas de registro: locales solo con nombres del motor, genéricas para el resto, en los dos idiomas", () => {
    expect(registrationLabel("DE", "epr", "packaging", "es")).toBe("LUCID y sistema dual");
    expect(registrationLabel("DE", "epr", "packaging")).toBe("LUCID and dual system");
    expect(registrationLabel("ES", "epr", "packaging", "es")).toMatch(/Registro de Productores de Producto/);
    expect(registrationLabel("PL", "epr", "weee", "es")).toMatch(/RAEE/);
    expect(registrationLabel("PL", "epr", "weee")).toMatch(/WEEE/);
    expect(registrationLabel("PL", "vat", null, "es")).toBe("Número de IVA");
    expect(registrationLabel("PL", "vat")).toBe("VAT number");
    expect(registrationLabel("GB", "vat")).toMatch(/HMRC/);
    expect(localRegistrationKeys("en").sort()).toEqual(localRegistrationKeys("es").sort());
    for (const lang of ["en", "es"] as const) {
      expect(Object.keys(kindLabel[lang]).sort()).toEqual([...REGISTRATION_KINDS].sort());
      expect(Object.keys(streamLabel[lang]).sort()).toEqual([...EPR_STREAMS].sort());
      expect(Object.keys(registrationStatusLabel[lang]).sort()).toEqual([...REGISTRATION_STATUSES].sort());
    }
  });

  // Cuando la migración de dominio (D1) está en el árbol, sus `check` y este catálogo tienen que coincidir.
  const migDir = path.resolve(import.meta.dirname, "../../supabase/migrations");
  const mig = fs.existsSync(migDir) ? fs.readdirSync(migDir).find((f) => f.endsWith("_app_domain.sql")) : undefined;
  it.skipIf(!mig)("los enumerados coinciden con los check de la migración de dominio", () => {
    const sql = fs.readFileSync(path.join(migDir, mig!), "utf8");
    const table = (name: string) => {
      const start = sql.indexOf(`create table public.${name} (`);
      expect(start, name).toBeGreaterThanOrEqual(0);
      return sql.slice(start, sql.indexOf("\n);", start));
    };
    const list = (block: string, col: string) => {
      const m = new RegExp(`\\n\\s*${col} text[\\s\\S]*?check \\(${col} in \\(([^)]*)\\)`).exec(block);
      return m ? [...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]) : [];
    };
    const regs = table("country_registrations");
    expect(list(regs, "kind")).toEqual([...REGISTRATION_KINDS]);
    expect(list(regs, "stream")).toEqual([...EPR_STREAMS]);
    expect(list(regs, "status")).toEqual([...REGISTRATION_STATUSES]);
    expect(list(regs, "managed_by")).toEqual([...MANAGED_BY]);
    expect(list(regs, "representative")).toEqual([...REPRESENTATIVES]);
    expect(list(table("deadline_marks"), "state")).toEqual([...DEADLINE_MARK_STATES]);
    expect(list(table("documents"), "category")).toEqual([...DOCUMENT_CATEGORIES]);
    // El origen de `oss_sales` lo amplió IMPORT-UI (Amazon y Shopify): la última palabra la tiene su migración, y la de dominio sigue con el original.
    expect(list(table("oss_sales"), "source")).toEqual(["manual", "csv_generic"]);
    const sources = fs.readFileSync(path.join(migDir, "20261207195000_sales_import_sources.sql"), "utf8");
    const check = /constraint oss_sales_source_check\s+check \(source in \(([^)]*)\)\)/.exec(sources);
    expect([...(check?.[1] ?? "").matchAll(/'([a-z_]+)'/g)].map((x) => x[1])).toEqual([...OSS_SALE_SOURCES]);
    expect(table("deadline_marks")).toContain(`'${DEADLINE_KEY_PATTERN.source}'`);
  });
});

/* ------------------------------------------------------------------ */

describe("answersForEntity", () => {
  it.each([
    ["ES", "ES"],
    ["DE", "EU"],
    ["GR", "EU"],
    ["GB", "GB"],
    ["US", "NON_EU"],
    ["CH", "NON_EU"],
    ["NO", "NON_EU"],
    ["CN", "NON_EU"],
  ])("establecimiento derivado de %s: %s", (country, est) => {
    expect(establishmentFor(country)).toBe(est);
    expect(answersForEntity(entity(country))?.establishment).toBe(est);
  });

  it.each([
    ["perfil vacío", {}],
    ["null", null],
    ["array", []],
    ["texto", "ES"],
    ["sin mercados", profileOf({ markets: [] })],
    ["mercado fuera del catálogo", profileOf({ markets: ["XX"] })],
    ["con establishment (se deriva del país)", profileOf({ establishment: "ES" })],
    ["campo desconocido", profileOf({ email: "x@example.test" })],
    ["producto inválido", profileOf({ products: ["weapons"] })],
  ])("perfil incompleto o inválido (%s) → null", (_, p) => {
    expect(answersForEntity(entity("ES", p))).toBeNull();
  });

  it.each(["es", "ESP", "", "1A", "EU", "OTHER_EU"])("país con formato inválido o pseudofila (%s) → null", (c) => {
    expect(answersForEntity(entity(c))).toBeNull();
  });

  it.each(["markets", "stockMarkets", "channels", "crossBorderB2C", "importsLowValue", "products", "ownBrand", "manufacturerOutsideEU"])(
    "sin %s el perfil está incompleto (no se rellena con los valores por defecto, que suponen stock en España)",
    (field) => {
      const p: Record<string, unknown> = profileOf();
      delete p[field];
      expect(answersForEntity(entity("DE", p))).toBeNull();
    },
  );

  it("perfil completo: respuestas tal cual, sin repetidos; Grecia como EL se normaliza", () => {
    const a = answersForEntity(entity("DE", profileOf({ markets: ["FR", "FR", "DE"], stockMarkets: [] })))!;
    expect(a).toMatchObject({ establishment: "EU", markets: ["FR", "DE"], stockMarkets: [], crossBorderB2C: "none", products: ["general"] });
    expect(a.amazonProgram).toBeUndefined();
    expect(answersForEntity(entity("EL"))?.establishment).toBe("EU");
  });
});

/* ------------------------------------------------------------------ */

describe("hallazgo → registro (§4.3)", () => {
  it("exhaustividad: todo id de evaluateAll y evaluateAmazon sobre answerMatrix está clasificado", () => {
    const ids = new Set<string>();
    for (const a of answerMatrix()) for (const f of [...evaluateAll(a), ...evaluateAmazon(a)]) ids.add(f.id);
    expect(ids.size).toBeGreaterThan(30);
    const unknown = [...ids].filter((id) => classifyFinding(id) === undefined);
    expect(unknown).toEqual([]);
  });

  it("sobre toda la matriz, ningún hallazgo queda como desconocido y los requisitos solo usan tipos y flujos válidos", () => {
    for (const a of answerMatrix()) {
      const f = evaluateAll(a);
      const country = a.establishment === "ES" ? "ES" : a.establishment === "EU" ? "DE" : a.establishment === "GB" ? "GB" : "US";
      expect(findingItems(f).filter((i) => i.disposition === "unknown")).toEqual([]);
      for (const r of requirementsFromFindings(f, { establishmentCountry: country, markets: a.markets })) {
        expect(REGISTRATION_KINDS).toContain(r.kind);
        expect(r.kind === "epr").toBe(r.stream !== undefined);
        expect(r.country === "EU" || r.country === "OTHER_EU" || /^[A-Z]{2}$/.test(r.country)).toBe(true);
        expect(r.level).not.toBe("not_applicable");
        if (r.kind === "ioss" && r.country === "EU") expect(r.notes).toContain("ioss_intermediary_not_offered"); // D-029
      }
    }
  });

  it("id desconocido: no desaparece, sale como «unknown»", () => {
    expect(classifyFinding("audit-lssi")).toBeUndefined();
    expect(findingItems([finding("nueva-regla", "possible")])).toEqual([{ findingId: "nueva-regla", level: "possible", disposition: "unknown" }]);
    expect(requirementsFromFindings([finding("nueva-regla")], { establishmentCountry: "ES", markets: ["ES"] })).toEqual([]);
  });

  const ES = { establishmentCountry: "ES", markets: ["ES", "DE", "OTHER_EU", "GB", "NON_EU"] };
  const DE = { establishmentCountry: "DE", markets: ["DE"] };
  const US = { establishmentCountry: "US", markets: ["ES", "FR"] };
  const GB = { establishmentCountry: "GB", markets: ["GB", "FR"] };
  const cases: [string, string, "identified" | "possible" | "review" | "not_applicable", { establishmentCountry: string; markets: string[] }, string[]][] = [
    ["vat-es (establecida en España)", "vat-es", "identified", ES, ["ES|vat|||identified|"]],
    ["vat-ES (stock en España, no establecida)", "vat-ES", "identified", DE, ["ES|vat|||identified|"]],
    ["vat-DE", "vat-DE", "identified", ES, ["DE|vat|||identified|"]],
    ["vat-gb", "vat-gb", "identified", ES, ["GB|vat|||identified|"]],
    ["vat-other", "vat-other", "review", ES, ["OTHER_EU|vat|||review|"]],
    ["oss posible, establecida en DE", "oss", "possible", DE, ["DE|oss_union|||possible|"]],
    ["oss sin Estado UE conocido (defensivo)", "oss", "review", US, ["EU|oss_union|||review|"]],
    ["rep-es", "rep-es", "possible", US, ["ES|vat||rep|possible|"]],
    ["ioss establecida en ES", "ioss", "possible", ES, ["ES|ioss|||possible|"]],
    ["ioss establecida en DE", "ioss", "possible", DE, ["DE|ioss|||possible|"]],
    ["ioss fuera de la UE (D-029)", "ioss", "identified", US, ["EU|ioss|||identified|ioss_intermediary_not_offered"]],
    ["ioss Reino Unido (D-029)", "ioss", "identified", GB, ["EU|ioss|||identified|ioss_intermediary_not_offered"]],
    ["eori establecida en ES", "eori", "identified", ES, ["ES|eori|||identified|", "GB|eori|||identified|"]],
    ["eori establecida en GB", "eori", "identified", GB, ["GB|eori|||identified|"]],
    ["eori fuera de la UE", "eori", "identified", US, ["GB|eori|||identified|"]],
    ["pack-es", "pack-es", "identified", ES, ["ES|epr|packaging||identified|"]],
    ["pack-de", "pack-de", "identified", ES, ["DE|epr|packaging||identified|"]],
    ["pack-fr", "pack-fr", "identified", ES, ["FR|epr|packaging||identified|"]],
    ["pack-it", "pack-it", "possible", ES, ["IT|epr|packaging||possible|"]],
    ["pack-nl", "pack-nl", "possible", ES, ["NL|epr|packaging||possible|"]],
    ["pack-PT (plantilla)", "pack-PT", "review", ES, ["PT|epr|packaging||review|"]],
    ["pack-OTHER_EU", "pack-OTHER_EU", "review", ES, ["OTHER_EU|epr|packaging||review|"]],
    ["pack-gb", "pack-gb", "review", ES, ["GB|epr|packaging||review|"]],
    ["ppwr-ar: cada mercado UE extranjero", "ppwr-ar", "possible", ES, ["DE|epr|packaging|rep|possible|", "OTHER_EU|epr|packaging|rep|possible|"]],
    ["ppwr-ar: solo el propio país, nada", "ppwr-ar", "possible", DE, []],
    ["weee: cada mercado UE", "weee", "identified", ES, ["ES|epr|weee||identified|", "DE|epr|weee||identified|epr_rep_not_offered_directly", "OTHER_EU|epr|weee||identified|epr_rep_not_offered_directly"]],
    ["batt fuera de la UE", "batt", "identified", US, ["ES|epr|batteries||identified|epr_rep_not_offered_directly", "FR|epr|batteries||identified|epr_rep_not_offered_directly"]],
    ["textile con Francia", "textile", "identified", ES, ["FR|epr|textiles||identified|"]],
    ["textile sin Francia: revisión, sin registro", "textile", "review", ES, []],
    ["gpsr-operator", "gpsr-operator", "identified", ES, ["EU|gpsr_rp|||identified|"]],
    ["no aplicable no genera requisito", "vat-DE", "not_applicable", ES, []],
    ["non-eu-seller: revisión sin registro", "non-eu-seller", "review", US, []],
    ["stock-transfers: propuesta, sin registro", "stock-transfers", "identified", ES, []],
    ["informativo dac7", "dac7", "identified", ES, []],
    ["informativo legal-shop", "legal-shop", "identified", ES, []],
    ["informativo gpsr-na", "gpsr-na", "not_applicable", ES, []],
  ];
  it.each(cases)("%s", (_, id, level, ctx, expected) => {
    expect(shape(requirementsFromFindings([finding(id, level)], ctx))).toEqual(expected);
  });

  it("copia servicio y enlace del hallazgo", () => {
    const [r] = requirementsFromFindings([finding("pack-de", "identified", { service: "epr", link: "/x/" })], { establishmentCountry: "ES", markets: ["DE"] });
    expect(r).toMatchObject({ findingId: "pack-de", service: "epr", link: "/x/" });
  });

  it("funde requisitos repetidos con el nivel más alto y separa los que piden representación", () => {
    const f = [finding("vat-DE", "possible"), finding("vat-DE", "identified"), finding("pack-de", "identified"), finding("ppwr-ar", "possible")];
    expect(shape(requirementsFromFindings(f, { establishmentCountry: "ES", markets: ["DE"] }))).toEqual([
      "DE|vat|||identified|",
      "DE|epr|packaging||identified|",
      "DE|epr|packaging|rep|possible|",
    ]);
  });

  it("findingItems: revisión, propuesta e informativos", () => {
    const items = findingItems([finding("non-eu-seller", "review"), finding("stock-transfers"), finding("dac7"), finding("epr-na", "not_applicable"), finding("textile", "review"), finding("textile"), finding("vat-DE")]);
    expect(items).toEqual([
      { findingId: "non-eu-seller", level: "review", disposition: "review", country: "EU" },
      { findingId: "stock-transfers", level: "identified", disposition: "proposal", proposal: { intraEuOperations: true } },
      { findingId: "dac7", level: "identified", disposition: "informative" },
      { findingId: "epr-na", level: "not_applicable", disposition: "informative" },
      { findingId: "textile", level: "review", disposition: "review", country: "EU" },
      { findingId: "textile", level: "identified", disposition: "review", country: "EU" }, // revisar los demás mercados
    ]);
  });
});

/* ------------------------------------------------------------------ */

describe("calendarInputFor (§4.5)", () => {
  const none = { esVatNonResident: false, oss: false, ioss: false, intraEu: false, intrastat: false };
  const cases: [string, ReturnType<typeof entity>, ReturnType<typeof reg>[], Partial<typeof none>][] = [
    ["empresa española sin nada", entity("ES"), [], {}],
    ["española con operaciones intracomunitarias e Intrastat", entity("ES", {}, { intra_eu_operations: true, intrastat_obliged: true }), [], { intraEu: true, intrastat: true }],
    ["española con IVA español: sin 303 nacional (D-044)", entity("ES"), [reg("ES", "vat")], {}],
    ["española con OSS e IOSS concedidos", entity("ES"), [reg("ES", "oss_union"), reg("ES", "ioss")], { oss: true, ioss: true }],
    ["alemana con IVA español concedido", entity("DE"), [reg("ES", "vat")], { esVatNonResident: true }],
    ["alemana con IVA español en trámite", entity("DE"), [reg("ES", "vat", "in_progress")], {}],
    ["alemana con IVA español dado de baja", entity("DE"), [reg("ES", "vat", "deregistered")], {}],
    ["alemana con 349 pero sin IVA español: se presenta fuera", entity("DE", {}, { intra_eu_operations: true, intrastat_obliged: true }), [], {}],
    ["alemana con IVA español y 349", entity("DE", {}, { intra_eu_operations: true }), [reg("ES", "vat")], { esVatNonResident: true, intraEu: true }],
    ["OSS en Alemania: no es modelo español", entity("DE"), [reg("DE", "oss_union")], {}],
    ["fuera de la UE con OSS no Unión en España", entity("US"), [reg("ES", "oss_non_union")], { oss: true }],
    ["flags sin confirmar (null) cuentan como no", entity("ES", {}, { intra_eu_operations: null, intrastat_obliged: null }), [], {}],
  ];
  it.each(cases)("%s", (_, e, regs, expected) => {
    expect(calendarInputFor(e, regs)).toEqual({ ...none, ...expected });
  });
});

/* ------------------------------------------------------------------ */

describe("calendario personal", () => {
  const de = entity("DE", profileOf({ markets: ["ES"], stockMarkets: ["ES"] }), { intra_eu_operations: true, intrastat_obliged: true });
  const allRegs = [reg("ES", "vat"), reg("ES", "oss_non_union"), reg("ES", "ioss")];

  it("formato de Deadline.key: contrato con deadline_marks (2024-2030)", () => {
    for (let y = 2024; y <= 2030; y++)
      for (const d of personalCalendar(y, de, allRegs, [], `${y}-06-01`)) {
        expect(d.key).toMatch(DEADLINE_KEY_PATTERN);
        expect(d.date.startsWith(`${y}-`)).toBe(true);
        expect(d.country).toBe("ES");
      }
  });

  it("D-044: una empresa española nunca recibe 303 ni 390", () => {
    const es = entity("ES", profileOf(), { intra_eu_operations: true, intrastat_obliged: true });
    const keys = personalCalendar(2027, es, [reg("ES", "vat"), reg("ES", "oss_union")], [], "2027-01-01").map((d) => d.key.split("-")[0]);
    expect(new Set(keys)).toEqual(new Set(["349", "oss", "intrastat"]));
  });

  const at = (year: number, key: string, today = `${year}-01-01`) => personalCalendar(year, de, allRegs, [], today).find((d) => d.key === key);
  it.each([
    ["303 4T: 30/01/2027 es sábado, pasa al lunes", 2027, "303-2026-4", "2027-02-01"],
    ["390 sigue la misma regla", 2027, "390-2026", "2027-02-01"],
    ["OSS 4T: 31/01/2027 es domingo y no se traslada", 2027, "oss-2026-4", "2027-01-31"],
    ["IOSS enero 2028 (bisiesto): 29/02", 2028, "ioss-2028-1", "2028-02-29"],
    ["IOSS enero 2027: 28/02", 2027, "ioss-2027-1", "2027-02-28"],
    ["Intrastat septiembre 2026: 12/10 es festivo nacional", 2026, "intrastat-2026-9", "2026-10-13"],
    ["Intrastat diciembre: vence en enero del año siguiente", 2027, "intrastat-2026-12", "2027-01-12"],
    ["349 1T 2027", 2027, "349-2027-1", "2027-04-20"],
  ])("%s", (_, year, key, date) => {
    expect(at(year, key)?.date).toBe(date);
  });

  it.each([
    ["el mismo día: due_soon con 0 días", "2027-04-20", "due_soon", 0],
    ["a 14 días: due_soon", "2027-04-06", "due_soon", 14],
    ["a 15 días: upcoming", "2027-04-05", "upcoming", 15],
    ["un día después: vencido sin confirmar", "2027-04-21", "overdue_unconfirmed", -1],
  ])("estado del plazo (%s)", (_, today, state, days) => {
    const d = personalCalendar(2027, de, allRegs, [], today).find((x) => x.key === "303-2027-1")!;
    expect(d).toMatchObject({ state, daysLeft: days });
  });

  it("las marcas mandan sobre la fecha", () => {
    const marks = [
      { deadline_key: "303-2027-1", state: "filed" as const },
      { deadline_key: "349-2027-1", state: "not_applicable" as const },
    ];
    const list = personalCalendar(2027, de, allRegs, marks, "2027-06-01");
    expect(list.find((d) => d.key === "303-2027-1")?.state).toBe("filed");
    expect(list.find((d) => d.key === "349-2027-1")?.state).toBe("not_applicable");
    expect(list.find((d) => d.key === "390-2026")?.state).toBe("overdue_unconfirmed");
  });

  it("quita los periodos que terminaron antes de conceder el registro", () => {
    const regs = [reg("ES", "vat", "granted", { granted_on: "2027-03-01" }), reg("ES", "oss_non_union", "granted", { granted_on: "2027-04-15" })];
    const keys = personalCalendar(2027, de, regs, [], "2027-01-01").map((d) => d.key);
    expect(keys).not.toContain("303-2026-4");
    expect(keys).not.toContain("390-2026");
    expect(keys).toContain("303-2027-1"); // marzo está dentro del 1T
    // OSS concedida el 15/04: lado seguro, desde el trimestre que la contiene (art. 57 quinquies Reglamento 282/2011, pendiente de
    // confirmación jurídica en docs/LEGAL-REVIEW.md).
    expect(keys).not.toContain("oss-2027-1");
    expect(keys).toContain("oss-2027-2");
    expect(keys).toContain("oss-2027-3");
    expect(keys).not.toContain("intrastat-2027-1");
    expect(keys).toContain("intrastat-2027-3");
  });

  it("títulos y periodos en inglés por defecto y en español a petición; clave, fecha y modelo iguales", () => {
    const en = personalCalendar(2027, de, allRegs, [], "2027-01-01");
    const es = personalCalendar(2027, de, allRegs, [], "2027-01-01", "es");
    expect(en.map((d) => [d.key, d.date, d.model])).toEqual(es.map((d) => [d.key, d.date, d.model]));
    const oss = (l: typeof en) => l.find((d) => d.key === "oss-2027-1")!;
    expect(oss(es)).toMatchObject({ title: "Ventanilla única OSS", period: "1T 2027" });
    expect(oss(en)).toMatchObject({ title: "One-Stop Shop (OSS) return", period: "Q1 2027" });
    for (const d of en) expect(d).not.toHaveProperty("fallback");
  });

  it.each(["2027-02-30", "2027/01/01", "", "hoy", "2027-1-1"])("today inválido (%s) lanza", (today) => {
    expect(() => personalCalendar(2027, de, allRegs, [], today)).toThrow(RangeError);
  });
});

/* ------------------------------------------------------------------ */

describe("umbral OSS (§4.6)", () => {
  const de = entity("DE", profileOf({ markets: ["FR", "IT"], stockMarkets: ["DE"] }));
  const run = (sales: ReturnType<typeof sale>[], today = "2027-06-15", e = de, regs: ReturnType<typeof reg>[] = []) => ossThreshold({ entity: e, registrations: regs, sales, today, lang: "es" });
  const prev = sale(2026, null, "FR", 100);

  it.each([
    ["Reino Unido", "GB"],
    ["fuera de la UE", "US"],
    ["Suiza", "CH"],
  ])("no aplica a empresas de %s", (_, c) => {
    const r = run([sale(2027, 1, "FR", 50_000)], "2027-06-15", entity(c));
    expect(r).toMatchObject({ state: "not_applicable", currentYearCents: 0, warnings: [] });
    expect(r.message).toMatch(/establecidas en un Estado de la UE/);
  });

  it.each([
    ["por debajo", [sale(2027, 1, "FR", 5_000), prev], "below", 50],
    ["79,99 %: por debajo", [sale(2027, 1, "FR", 7_999.99), prev], "below", 79],
    ["80 % justo: cerca", [sale(2027, 1, "FR", 8_000), prev], "near", 80],
    ["10.000 € justos: cerca, no superado (hay que superarlo)", [sale(2027, 1, "FR", 10_000), prev], "near", 100],
    ["10.000,01 €: superado este año", [sale(2027, 1, "FR", 10_000.01), prev], "exceeded_current_year", 100],
    ["varios destinos suman", [sale(2027, 1, "FR", 6_000), sale(2027, 2, "IT", 4_500), prev], "exceeded_current_year", 105],
    ["año anterior superado", [sale(2026, null, "FR", 12_000)], "exceeded_previous_year", 0],
    ["año anterior en 10.000 € justos: no cuenta", [sale(2026, null, "FR", 10_000), sale(2027, 1, "IT", 1_000)], "below", 10],
  ] as const)("%s", (_, sales, state, percent) => {
    const r = run([...sales]);
    expect(r.state).toBe(state);
    expect(r.percent).toBe(percent);
  });

  it("superado a mitad de trimestre: mes en que se cruza y mensaje", () => {
    const r = run([sale(2027, 1, "FR", 2_000), sale(2027, 4, "IT", 3_000), sale(2027, 5, "FR", 6_000), sale(2027, 6, "FR", 1_000), prev]);
    expect(r).toMatchObject({ state: "exceeded_current_year", crossedInMonth: 5, currentYearCents: 1_200_000 });
    expect(r.message).toContain("mayo de 2027");
  });

  it("con un total anual del año en curso no se sabe el mes", () => {
    const r = run([sale(2027, null, "FR", 11_000), prev]);
    expect(r.state).toBe("exceeded_current_year");
    expect(r.crossedInMonth).toBeUndefined();
    expect(r.message).not.toMatch(/ de 2027, según/);
  });

  it("superado el año anterior: IVA de destino desde el 1 de enero", () => {
    const r = run([sale(2026, 11, "FR", 10_500), sale(2027, 1, "FR", 100)]);
    expect(r.message).toContain("1 de enero de 2027");
    expect(r.previousYearCents).toBe(1_050_000);
  });

  it("no cuentan las ventas al propio país ni fuera de la UE", () => {
    const r = run([sale(2027, 1, "DE", 50_000), sale(2027, 1, "GB", 20_000), sale(2027, 1, "US", 1_000), sale(2027, 1, "FR", 1_000), prev]);
    expect(r).toMatchObject({ state: "below", currentYearCents: 100_000, excludedCents: { currentYear: { ownCountry: 5_000_000, outsideEu: 2_100_000 }, previousYear: { ownCountry: 0, outsideEu: 0 } } });
    expect(r.byDestination).toEqual([{ country: "FR", cents: 100_000 }]);
  });

  it("frontera de año: el 1 de enero el año anterior pasa a ser «anterior»", () => {
    const sales = [sale(2026, 3, "FR", 9_000), sale(2026, 12, "IT", 2_000)];
    expect(run(sales, "2026-12-31").state).toBe("exceeded_current_year");
    const jan = run(sales, "2027-01-01");
    expect(jan.state).toBe("exceeded_previous_year");
    expect(jan.currentYearCents).toBe(0);
    expect(run(sales, "2028-01-01").state).toBe("below"); // dos años atrás ya no cuenta
  });

  it("filas futuras, inválidas y años antiguos", () => {
    const r = run([
      sale(2027, 7, "FR", 9_000), // mes futuro
      sale(2028, 1, "FR", 9_000), // año futuro
      sale(2025, 1, "FR", 90_000), // dos años atrás: no cuenta, sin aviso
      { ...sale(2027, 1, "FR", 1), net_amount_cents: -5 },
      { ...sale(2027, 1, "FR", 1), net_amount_cents: 1.5 },
      { ...sale(2027, 1, "FR", 1), month: 13 },
      { ...sale(2027, 1, "FR", 1), destination_country: "fr" },
      sale(2027, 6, "FR", 1_000), // el mes en curso sí
      prev,
    ]);
    expect(r.currentYearCents).toBe(100_000);
    expect(r.warnings).toEqual(["future_rows_ignored", "invalid_rows_ignored"]);
  });

  it("avisos: stock en otros Estados, año anterior sin datos, total anual y mensual, manual y CSV", () => {
    const stock = entity("DE", profileOf({ markets: ["FR"], stockMarkets: ["DE", "PL"] }));
    expect(run([sale(2027, 1, "FR", 10)], "2027-06-15", stock).warnings).toEqual(["stock_in_other_states", "previous_year_missing"]);
    expect(run([prev], "2027-06-15", entity("DE", profileOf({ markets: ["FR"], stockMarkets: ["DE"] }))).warnings).toEqual([]);
    expect(run([prev], "2027-06-15", entity("DE", profileOf({ markets: ["FR"], stockMarkets: ["OTHER_EU"] }))).warnings).toEqual(["stock_in_other_states"]);
    const mixed = run([sale(2027, null, "FR", 6_000), sale(2027, 2, "FR", 3_000), prev]);
    expect(mixed.currentYearCents).toBe(600_000);
    expect(mixed.warnings).toContain("annual_and_monthly_mixed");
    const both = run([sale(2027, 2, "FR", 3_000, "manual"), sale(2027, 2, "FR", 3_000, "csv_generic"), prev]);
    expect(both.currentYearCents).toBe(600_000);
    expect(both.warnings).toContain("manual_and_csv_same_period");
  });

  it("perfil incompleto: se calcula igual, sin aviso de stock", () => {
    expect(run([sale(2027, 1, "FR", 9_000), prev], "2027-06-15", entity("DE", {})).state).toBe("near");
  });

  it("registro OSS: solicitado, en trámite o concedido cuenta; planificado no", () => {
    for (const s of ["granted", "requested", "in_progress"] as const) expect(run([], "2027-06-15", de, [reg("DE", "oss_union", s)]).hasOssRegistration).toBe(true);
    expect(run([], "2027-06-15", de, [reg("DE", "oss_union", "planned")]).hasOssRegistration).toBe(false);
  });

  it("estimación con fuente y versiones", () => {
    const r = run([]);
    expect(r).toMatchObject({ estimate: true, lang: "es", thresholdCents: 1_000_000 });
    // Empresa alemana: primero la Directiva; española: primero la LIVA.
    expect(r.sources).toEqual([
      { label: "Directiva 2006/112/CE del IVA, art. 59 quater", url: "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32006L0112" },
      { label: "Ley 37/1992 del IVA, art. 73", url: "https://www.boe.es/buscar/act.php?id=BOE-A-1992-28740" },
    ]);
    expect(run([], "2027-06-15", entity("ES", profileOf())).sources.map((x) => x.label)).toEqual(["Ley 37/1992 del IVA, art. 73", "Directiva 2006/112/CE del IVA, art. 59 quater"]);
    expect(r.versions).toEqual(versions());
    expect(r.note).toBe(statusEs.notes.oss);
    expect(statusEs.thresholdMessage("near", { year: 2027, percent: 85 })).toContain("85 %");
    expect(statusEn.thresholdMessage("near", { year: 2027, percent: 85 })).toContain("85%");
  });

  it("inglés por defecto: mensaje, nota y fuente", () => {
    const r = ossThreshold({ entity: de, registrations: [], sales: [sale(2027, 1, "FR", 2_000), sale(2027, 5, "FR", 9_000)], today: "2027-06-15" });
    expect(r.lang).toBe("en");
    expect(r.message).toBe("You exceeded the €10,000 threshold in May 2027, according to your data. From the sale that exceeds it, the destination country's VAT applies.");
    expect(r.note).toBe(statusEn.notes.oss);
    expect(r.sources.map((x) => x.label)).toEqual(["VAT Directive 2006/112/EC, art. 59c", "Spanish VAT Act (Ley 37/1992), art. 73"]);
    expect(statusEn.thresholdWarning("previous_year_missing", { year: 2027 })).toContain("2026");
    expect(statusEn.thresholdMessage("exceeded_previous_year", { year: 2027, percent: 0 })).toContain("From 1 January 2027");
  });
});

/* ------------------------------------------------------------------ */

describe("semáforo por país (§4.4)", () => {
  const TODAY = "2027-06-15";
  const input = (over: Partial<StatusInput> = {}): StatusInput => ({ entity: entity("ES"), registrations: [], today: TODAY, ...over });
  const plan = (requirements: Requirement[], markets: string[] = [], stockMarkets: string[] = []): StatusPlan => ({ requirements, markets, stockMarkets });

  describe("casos guía con el motor", () => {
    // Empresa española que solo vende en España productos físicos: vat-es y pack-es.
    const es = entity("ES", profileOf());
    it("rojo: requisitos identificados sin registro", () => {
      const [row] = countryStatuses(input({ entity: es }));
      expect(row).toMatchObject({ country: "ES", light: "red", tracked: true });
      expect(codes(row)).toEqual(["missing_identified:pack-es", "missing_identified:vat-es"]);
      expect(row.requirements.map((r) => `${r.req.kind}|${r.satisfied}`)).toEqual(["vat|false", "epr|false"]);
    });
    it("verde: todo cubierto", () => {
      const regs = [reg("ES", "vat"), reg("ES", "epr", "granted", { stream: "packaging" })];
      const rows = countryStatuses(input({ entity: es, registrations: regs }));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ light: "green", reasons: [] });
      expect(rows[0].registrations).toHaveLength(2);
    });
    it("ámbar: registro solicitado", () => {
      const regs = [reg("ES", "vat"), reg("ES", "epr", "requested", { stream: "packaging" })];
      const [row] = countryStatuses(input({ entity: es, registrations: regs }));
      expect(row.light).toBe("amber");
      expect(codes(row)).toEqual(["pending_registration:reg-ES-epr-packaging"]);
    });
    it("gris: perfil incompleto", () => {
      const rows = countryStatuses(input({ entity: entity("ES", {}) }));
      expect(rows).toEqual([{ country: "ES", light: "grey", reasons: [{ code: "profile_incomplete", severity: "grey" }], requirements: [], registrations: [], tracked: true }]);
    });
    it("perfil incompleto con un registro vencido: el rojo no se esconde", () => {
      const rows = countryStatuses(input({ entity: entity("ES", {}), registrations: [reg("FR", "vat", "granted", { valid_until: "2027-06-14" })] }));
      expect(byCountry(rows, "FR").light).toBe("red");
      expect(codes(byCountry(rows, "FR"))).toEqual(["registration_expired:reg-FR-vat", "profile_incomplete"]);
      expect(byCountry(rows, "ES").light).toBe("grey");
    });

    it("empresa alemana con stock en España, vende en Francia y fuera de la UE", () => {
      const e = entity("DE", profileOf({ markets: ["ES", "FR", "NON_EU"], stockMarkets: ["ES"], crossBorderB2C: "gt10k" }));
      const rows = countryStatuses(input({ entity: e, registrations: [reg("ES", "vat"), reg("DE", "oss_union", "not_required", { id: "oss" })] }));
      expect(rows.map((r) => r.country)).toEqual(["DE", "FR", "ES", "NON_EU"]); // inglés: France antes que Spain
      expect(countryStatuses(input({ entity: e, lang: "es" })).map((r) => r.country)).toEqual(["DE", "ES", "FR", "NON_EU"]);
      expect(byCountry(rows, "NON_EU")).toMatchObject({ light: "grey", tracked: false, reasons: [] });
      const deRow = byCountry(rows, "DE");
      expect(deRow.requirements.find((r) => r.req.kind === "oss_union")?.satisfied).toBe("user_says_not_required");
      expect(byCountry(rows, "FR").light).toBe("red"); // pack-fr identificado sin registro
      expect(byCountry(rows, "ES").requirements.map((r) => `${r.req.findingId}|${r.satisfied}`)).toContain("vat-ES|true");
    });

    it("empresa de fuera de la UE: IOSS en la fila UE con el aviso de D-029", () => {
      const e = entity("US", profileOf({ markets: ["ES"], stockMarkets: [], importsLowValue: true }));
      const rows = countryStatuses(input({ entity: e }));
      const eu = byCountry(rows, "EU");
      const ioss = eu.requirements.find((r) => r.req.kind === "ioss")!;
      expect(ioss.req.notes).toEqual(["ioss_intermediary_not_offered"]);
      expect(eu.light).toBe("red");
      // El país de establecimiento fuera de la UE no se sigue: va al final, gris y sin motivos.
      expect(rows.at(-1)).toMatchObject({ country: "US", tracked: false, light: "grey", reasons: [] });
    });
  });

  describe("requisitos y registros", () => {
    const cases: [string, Requirement, ReturnType<typeof reg>[], CountryStatus["light"], string[], boolean | "user_says_not_required"][] = [
      ["identificado sin registro → rojo", req("FR", "vat"), [], "red", ["missing_identified:f-FR-vat"], false],
      ["posible sin registro → ámbar", req("FR", "vat", "possible"), [], "amber", ["missing_possible:f-FR-vat"], false],
      ["revisión sin registro → ámbar", req("FR", "vat", "review"), [], "amber", ["missing_possible:f-FR-vat"], false],
      ["identificado planificado → rojo", req("FR", "vat"), [reg("FR", "vat", "planned")], "red", ["missing_identified:f-FR-vat"], false],
      ["identificado suspendido → rojo", req("FR", "vat"), [reg("FR", "vat", "suspended")], "red", ["missing_identified:f-FR-vat"], false],
      ["identificado de baja → rojo", req("FR", "vat"), [reg("FR", "vat", "deregistered")], "red", ["missing_identified:f-FR-vat"], false],
      ["posible planificado → ámbar", req("FR", "vat", "possible"), [reg("FR", "vat", "planned")], "amber", ["missing_possible:f-FR-vat"], false],
      ["identificado solicitado → ámbar", req("FR", "vat"), [reg("FR", "vat", "requested")], "amber", ["pending_registration:reg-FR-vat"], false],
      ["identificado en trámite → ámbar", req("FR", "vat"), [reg("FR", "vat", "in_progress")], "amber", ["pending_registration:reg-FR-vat"], false],
      ["concedido → verde", req("FR", "vat"), [reg("FR", "vat")], "green", [], true],
      ["concedido con validez futura → verde", req("FR", "vat"), [reg("FR", "vat", "granted", { valid_until: TODAY })], "green", [], true],
      ["concedido vencido ayer → rojo", req("FR", "vat"), [reg("FR", "vat", "granted", { valid_until: "2027-06-14" })], "red", ["registration_expired:reg-FR-vat"], false],
      ["no necesario → verde, marcado por el cliente", req("FR", "vat"), [reg("FR", "vat", "not_required")], "green", [], "user_says_not_required"],
      ["representación posible y registro sin representante → ámbar", req("ES", "vat", "possible", { needsRepresentative: true }), [reg("ES", "vat")], "amber", ["representative_missing:reg-ES-vat"], false],
      ["representación identificada y registro sin representante → rojo", req("ES", "vat", "identified", { needsRepresentative: true }), [reg("ES", "vat")], "red", ["representative_missing:reg-ES-vat"], false],
      ["representación con tercero → cubierta", req("ES", "vat", "possible", { needsRepresentative: true }), [reg("ES", "vat", "granted", { representative: "third_party" })], "green", [], true],
      ["EPR: otro flujo no cubre envases", req("FR", "epr", "identified", { stream: "packaging" }), [reg("FR", "epr", "granted", { stream: "weee" })], "red", ["missing_identified:f-FR-epr"], false],
      ["registro de otro país no cubre", req("FR", "vat"), [reg("BE", "vat")], "red", ["missing_identified:f-FR-vat"], false],
    ];
    it.each(cases)("%s", (_, r, regs, light, reasons, satisfied) => {
      const rows = statusesFromPlan(input({ registrations: regs }), plan([r]));
      const row = byCountry(rows, r.country);
      expect(row.requirements[0].satisfied).toBe(satisfied);
      expect(row.light).toBe(light);
      expect(codes(row)).toEqual(reasons);
    });

    it("UE: un registro GPSR en cualquier Estado miembro cubre; en Suiza no", () => {
      const r = req("EU", "gpsr_rp");
      const ok = statusesFromPlan(input({ registrations: [reg("IE", "gpsr_rp")] }), plan([r]));
      expect(byCountry(ok, "EU")).toMatchObject({ light: "green" });
      expect(byCountry(ok, "EU").registrations.map((x) => x.country)).toEqual(["IE"]);
      expect(byCountry(ok, "IE").light).toBe("green");
      expect(byCountry(statusesFromPlan(input({ registrations: [reg("CH", "gpsr_rp")] }), plan([r])), "EU").light).toBe("red");
    });

    it("Otros países de la UE: cubre un registro en un Estado fuera del catálogo de mercados (CZ), no en uno del catálogo (DE)", () => {
      const r = req("OTHER_EU", "vat", "review");
      expect(byCountry(statusesFromPlan(input({ registrations: [reg("CZ", "vat")] }), plan([r], ["OTHER_EU"])), "OTHER_EU").light).toBe("green");
      expect(byCountry(statusesFromPlan(input({ registrations: [reg("DE", "vat")] }), plan([r], ["OTHER_EU"])), "OTHER_EU").light).toBe("amber");
    });

    it("elige el mejor registro entre varios candidatos (concedido antes que solicitado)", () => {
      const rows = statusesFromPlan(input({ registrations: [reg("SK", "gpsr_rp", "requested"), reg("AT", "gpsr_rp")] }), plan([req("EU", "gpsr_rp")]));
      expect(byCountry(rows, "EU").requirements[0].registration?.country).toBe("AT");
    });

    it("país sin requisitos ni registros concedidos: gris sin motivos", () => {
      const rows = statusesFromPlan(input(), plan([], ["SE"]));
      expect(byCountry(rows, "SE")).toMatchObject({ light: "grey", reasons: [] });
    });

    it("registros fuera de la UE y del Reino Unido (CH, US): filas no seguidas, al final, grises y sin motivos", () => {
      const rows = statusesFromPlan(input({ registrations: [reg("CH", "vat"), reg("US", "vat", "granted", { valid_until: "2020-01-01" }), reg("GB", "vat")] }), plan([]));
      expect(rows.map((r) => [r.country, r.tracked, r.light, r.reasons.length])).toEqual([
        ["ES", true, "grey", 0],
        ["GB", true, "green", 0],
        ["CH", false, "grey", 0],
        ["US", false, "grey", 0],
      ]);
      expect(byCountry(rows, "CH").registrations).toHaveLength(1);
    });

    it("Grecia registrada como EL se trata como GR", () => {
      const rows = statusesFromPlan(input({ registrations: [reg("EL", "vat")] }), plan([req("GR", "vat")]));
      expect(byCountry(rows, "GR")).toMatchObject({ light: "green", tracked: true });
      expect(rows.some((r) => r.country === "EL")).toBe(false);
    });

    it("F1: requisito de la UE con el único registro vencido → rojo en la fila UE", () => {
      const rows = statusesFromPlan(input({ registrations: [reg("IE", "gpsr_rp", "granted", { valid_until: "2027-01-01" })] }), plan([req("EU", "gpsr_rp")]));
      const eu = byCountry(rows, "EU");
      expect(eu.light).toBe("red");
      expect(codes(eu)).toEqual(["registration_expired:reg-IE-gpsr_rp"]);
      expect(eu.requirements[0].satisfied).toBe(false);
      expect(byCountry(rows, "IE").light).toBe("red");
    });

    it("F1: uno vencido (AT) y otro vigente (IE) → cubre el vigente", () => {
      const rows = statusesFromPlan(input({ registrations: [reg("AT", "gpsr_rp", "granted", { valid_until: "2027-01-01" }), reg("IE", "gpsr_rp")] }), plan([req("EU", "gpsr_rp")]));
      const eu = byCountry(rows, "EU");
      expect(eu.requirements[0]).toMatchObject({ satisfied: true, registration: { country: "IE" } });
      expect(eu.light).toBe("green");
      expect(byCountry(rows, "AT").light).toBe("red"); // el vencido sigue en rojo en su país
    });

    it("F1: un solicitado gana a un concedido vencido", () => {
      const rows = statusesFromPlan(input({ registrations: [reg("AT", "gpsr_rp", "granted", { valid_until: "2027-01-01" }), reg("IE", "gpsr_rp", "requested")] }), plan([req("EU", "gpsr_rp")]));
      expect(byCountry(rows, "EU").requirements[0].registration?.country).toBe("IE");
      expect(codes(byCountry(rows, "EU"))).toEqual(["pending_registration:reg-IE-gpsr_rp"]);
    });

    it("F8: empresa española con NIF-IVA en la ficha: el IVA español cuenta como cubierto sin fila de registro", () => {
      const e = entity("ES", profileOf(), { vat_number: "ESB12345678" });
      const rows = statusesFromPlan(input({ entity: e }), plan([req("ES", "vat")]));
      expect(byCountry(rows, "ES").requirements[0]).toMatchObject({ satisfied: true, via: "entity_vat_number" });
      expect(byCountry(rows, "ES").light).toBe("green");
      // No vale para la representación ni para empresas no españolas, ni con el NIF en blanco.
      expect(byCountry(statusesFromPlan(input({ entity: e }), plan([req("ES", "vat", "possible", { needsRepresentative: true })])), "ES").requirements[0].satisfied).toBe(false);
      expect(byCountry(statusesFromPlan(input({ entity: entity("DE", profileOf(), { vat_number: "DE123456789" }) }), plan([req("ES", "vat")])), "ES").light).toBe("red");
      expect(byCountry(statusesFromPlan(input({ entity: entity("ES", profileOf(), { vat_number: "  " }) }), plan([req("ES", "vat")])), "ES").light).toBe("red");
      // Una fila de registro manda sobre la ficha.
      expect(byCountry(statusesFromPlan(input({ entity: e, registrations: [reg("ES", "vat", "suspended")] }), plan([req("ES", "vat")])), "ES").light).toBe("red");
    });

    it("F6: OSS posible y ventas por debajo del umbral → informativo; cerca → ámbar", () => {
      const de = entity("DE", profileOf({ markets: ["FR"], stockMarkets: ["DE"] }));
      const ossReq = req("DE", "oss_union", "possible");
      // Con el año anterior introducido (si falta, no se rebaja: ver status-review.test.ts).
      const th = (euros: number) => ossThreshold({ entity: de, registrations: [], sales: [sale(2027, 1, "FR", euros), sale(2026, null, "FR", 100)], today: TODAY });
      const below = byCountry(statusesFromPlan(input({ entity: de, threshold: th(1_000) }), plan([ossReq])), "DE");
      expect(below.requirements[0]).toMatchObject({ satisfied: false, info: "below_threshold" });
      expect(below.light).toBe("grey");
      expect(codes(below)).toEqual([]);
      const near = byCountry(statusesFromPlan(input({ entity: de, threshold: th(9_000) }), plan([ossReq])), "DE");
      expect(codes(near)).toEqual(["missing_possible:f-DE-oss_union", "threshold_near"]);
      // Sin datos de ventas, se queda como estaba; y un OSS identificado no se rebaja nunca.
      expect(codes(byCountry(statusesFromPlan(input({ entity: de }), plan([ossReq])), "DE"))).toEqual(["missing_possible:f-DE-oss_union"]);
      expect(codes(byCountry(statusesFromPlan(input({ entity: de, threshold: th(1_000) }), plan([req("DE", "oss_union")])), "DE"))).toEqual(["missing_identified:f-DE-oss_union"]);
    });

    it("rojo manda sobre ámbar y ámbar sobre verde", () => {
      const rows = statusesFromPlan(input({ registrations: [reg("FR", "vat", "requested")] }), plan([req("FR", "vat"), req("FR", "epr", "identified", { stream: "packaging" })]));
      expect(byCountry(rows, "FR").light).toBe("red");
      expect(codes(byCountry(rows, "FR"))).toEqual(["missing_identified:f-FR-epr", "pending_registration:reg-FR-vat"]);
    });
  });

  describe("documentos", () => {
    const base = plan([req("ES", "vat")]);
    const regs = [reg("ES", "vat")];
    const run = (docs: ReturnType<typeof doc>[]) => byCountry(statusesFromPlan(input({ registrations: regs, documents: docs }), base), "ES");
    it.each([
      ["mandato caducado → rojo", [doc("d1", "mandate", "2027-06-14")], "red", ["document_expired:d1"]],
      ["poder caducado → rojo", [doc("d1", "power_of_attorney", "2027-01-01")], "red", ["document_expired:d1"]],
      ["certificado caducado → ámbar", [doc("d1", "vat_certificate", "2027-06-14")], "amber", ["document_expired:d1"]],
      ["caduca hoy → ámbar (por caducar)", [doc("d1", "vat_certificate", TODAY)], "amber", ["document_expiring:d1"]],
      ["caduca en 30 días → ámbar", [doc("d1", "mandate", "2027-07-15")], "amber", ["document_expiring:d1"]],
      ["caduca en 31 días → nada", [doc("d1", "mandate", "2027-07-16")], "green", []],
      ["sin caducidad → nada", [doc("d1", "mandate", null)], "green", []],
      ["caducado pero sustituido por uno posterior → solo cuenta el nuevo", [doc("d1", "mandate", "2027-01-01"), doc("d2", "mandate", "2028-01-01")], "green", []],
      ["caducado y el posterior caduca pronto", [doc("d1", "mandate", "2027-01-01"), doc("d2", "mandate", "2027-06-20")], "amber", ["document_expiring:d2"]],
    ] as const)("%s", (_, docs, light, reasons) => {
      const row = run([...docs]);
      expect(row.light).toBe(light);
      expect(codes(row)).toEqual(reasons);
    });
    it("documento ligado a un registro va al país del registro; sin país ni registro no se asigna", () => {
      const rows = statusesFromPlan(
        input({ registrations: [reg("IT", "vat")], documents: [doc("d1", "mandate", "2027-01-01", { country: null, registration_id: "reg-IT-vat" }), doc("d2", "mandate", "2027-01-01", { country: null })] }),
        plan([]),
      );
      expect(codes(byCountry(rows, "IT"))).toEqual(["document_expired:d1"]);
      expect(codes(byCountry(rows, "ES"))).toEqual([]);
    });
  });

  describe("plazos", () => {
    const de = entity("DE", profileOf({ markets: ["ES"], stockMarkets: ["ES"] }));
    // Empresa alemana: el envase en España pide además representante autorizado (ppwr-ar), aquí un tercero.
    const eprEs = reg("ES", "epr", "granted", { stream: "packaging", representative: "third_party" });
    const regs = [reg("ES", "vat"), eprEs];
    const esRow = (today: string, marks: StatusInput["deadlineMarks"] = [], e = de, r = regs) => byCountry(countryStatuses({ entity: e, registrations: r, deadlineMarks: marks, today }), "ES");

    it("plazo a 12 días sin marcar → ámbar; marcado → verde", () => {
      const row = esRow("2027-01-20");
      expect(codes(row)).toContain("deadline_soon:303-2026-4");
      expect(codes(row)).toContain("deadline_soon:390-2026");
      expect(row.nextDeadline).toMatchObject({ key: "303-2026-4", date: "2027-02-01" });
      const marked = esRow("2027-01-20", [
        { deadline_key: "303-2026-4", state: "filed" },
        { deadline_key: "390-2026", state: "filed" },
        { deadline_key: "303-2026-3", state: "filed" },
        { deadline_key: "303-2026-2", state: "filed" },
        { deadline_key: "303-2026-1", state: "filed" },
        { deadline_key: "390-2025", state: "filed" },
        { deadline_key: "303-2025-4", state: "filed" },
      ]);
      expect(marked.light).toBe("green");
      expect(marked.nextDeadline?.key).toBe("303-2027-1");
    });

    it("vencido sin marcar → «Vencido sin confirmar» (ámbar); más de un año atrás ya no cuenta", () => {
      const row = esRow("2027-02-02");
      expect(codes(row)).toContain("deadline_unconfirmed:303-2026-4");
      expect(row.light).toBe("amber");
      expect(codes(row)).not.toContain("deadline_unconfirmed:303-2025-3");
    });

    it("la fecha de concesión evita «vencidos» anteriores al registro", () => {
      const fresh = [reg("ES", "vat", "granted", { granted_on: "2027-04-01" }), eprEs];
      const row = esRow("2027-05-01", [], de, fresh);
      expect(row.light).toBe("green");
      expect(row.nextDeadline?.key).toBe("303-2027-2");
    });

    it("frontera de año: el 31/12 ve el Intrastat de diciembre (12/01) y la IOSS de noviembre (hoy)", () => {
      const es = entity("ES", profileOf(), { intrastat_obliged: true });
      const r = [reg("ES", "vat"), reg("ES", "epr", "granted", { stream: "packaging" }), reg("ES", "ioss")];
      const marks = [...Array.from({ length: 11 }, (_, i) => ({ deadline_key: `intrastat-2026-${i + 1}`, state: "filed" as const })), ...Array.from({ length: 10 }, (_, i) => ({ deadline_key: `ioss-2026-${i + 1}`, state: "filed" as const })), { deadline_key: "intrastat-2025-12", state: "filed" as const }, { deadline_key: "ioss-2025-12", state: "filed" as const }, { deadline_key: "ioss-2025-11", state: "filed" as const }];
      const row = esRow("2026-12-31", marks, es, r);
      expect(codes(row)).toEqual(["deadline_soon:intrastat-2026-12", "deadline_soon:ioss-2026-11"]);
      expect(row.nextDeadline).toMatchObject({ key: "ioss-2026-11", date: "2026-12-31" });
    });

    it("año bisiesto: la IOSS de enero vence el 29/02 y a 14 días es ámbar", () => {
      const es = entity("ES", profileOf());
      const r = [reg("ES", "vat"), reg("ES", "epr", "granted", { stream: "packaging" }), reg("ES", "ioss", "granted", { granted_on: "2028-01-01" })];
      expect(codes(esRow("2028-02-15", [], es, r))).toEqual(["deadline_soon:ioss-2028-1"]);
      expect(codes(esRow("2028-02-14", [], es, r))).toEqual([]);
    });

    it("recordatorios propios con país; los hechos no cuentan", () => {
      const rows = statusesFromPlan(
        input({
          customDeadlines: [
            { id: "c1", due_on: "2027-06-20", country: "FR", done_at: null },
            { id: "c2", due_on: "2027-06-01", country: "FR", done_at: null },
            { id: "c3", due_on: "2027-06-16", country: "FR", done_at: "2027-06-10T10:00:00Z" },
            { id: "c4", due_on: "2027-06-16", country: null, done_at: null },
            { id: "c5", due_on: "2025-01-01", country: "FR", done_at: null },
          ],
        }),
        plan([]),
      );
      expect(codes(byCountry(rows, "FR"))).toEqual(["deadline_unconfirmed:c2", "deadline_soon:c1"]);
    });
  });

  describe("umbral OSS en el semáforo", () => {
    const de = entity("DE", profileOf({ markets: ["FR"], stockMarkets: ["DE"] }));
    const th = (sales: ReturnType<typeof sale>[], regs: ReturnType<typeof reg>[] = []) => ossThreshold({ entity: de, registrations: regs, sales, today: TODAY });
    const deRow = (threshold: ReturnType<typeof th>, regs: ReturnType<typeof reg>[] = []) => byCountry(statusesFromPlan(input({ entity: de, registrations: regs, threshold }), plan([])), "DE");
    it("cerca sin OSS → ámbar", () => {
      expect(codes(deRow(th([sale(2027, 1, "FR", 9_000)])))).toEqual(["threshold_near"]);
    });
    it("superado sin OSS → ámbar", () => {
      expect(codes(deRow(th([sale(2027, 1, "FR", 11_000)])))).toEqual(["threshold_exceeded_without_oss"]);
      expect(codes(deRow(th([sale(2026, 1, "FR", 11_000)])))).toEqual(["threshold_exceeded_without_oss"]);
    });
    it("con OSS, nada", () => {
      const regs = [reg("DE", "oss_union", "in_progress")];
      expect(codes(deRow(th([sale(2027, 1, "FR", 11_000)], regs), regs))).toEqual([]);
    });
    it("por debajo, nada", () => {
      expect(codes(deRow(th([sale(2027, 1, "FR", 1_000)])))).toEqual([]);
    });
  });

  describe("propiedades", () => {
    it("determinista y no muta la entrada", () => {
      const regs = Object.freeze([Object.freeze(reg("ES", "vat")), Object.freeze(reg("FR", "vat", "requested"))]);
      const i = Object.freeze(input({ entity: entity("ES", profileOf({ markets: ["ES", "FR"] })), registrations: regs, documents: Object.freeze([Object.freeze(doc("d", "mandate", "2027-06-20"))]) }));
      expect(countryStatuses(i)).toEqual(countryStatuses(i));
    });
    it("la fila del establecimiento va primero y cada fila lleva texto, no solo color", () => {
      for (const a of answerMatrix().slice(0, 200)) {
        const country = a.establishment === "ES" ? "ES" : a.establishment === "EU" ? "PL" : a.establishment === "GB" ? "GB" : "US";
        const profile = { markets: a.markets, stockMarkets: a.stockMarkets, channels: a.channels, crossBorderB2C: a.crossBorderB2C, importsLowValue: a.importsLowValue, products: a.products, ownBrand: a.ownBrand, manufacturerOutsideEU: a.manufacturerOutsideEU };
        if (a.establishment === "NONE") continue;
        const rows = countryStatuses(input({ entity: entity(country, profile) }));
        if (country === "US") expect(rows.find((r) => r.country === "US")).toMatchObject({ tracked: false, light: "grey" });
        else expect(rows[0].country).toBe(country);
        // Las filas seguidas van antes que las no seguidas.
        const firstUntracked = rows.findIndex((r) => !r.tracked);
        if (firstUntracked >= 0) expect(rows.slice(firstUntracked).every((r) => !r.tracked)).toBe(true);
        for (const r of rows) {
          for (const c of [statusEn, statusEs]) {
            expect(c.light[r.light]).toBeTruthy();
            for (const x of r.reasons) expect(c.reason[x.code]).toBeTruthy();
          }
          if (r.light === "red") expect(r.reasons.some((x) => x.severity === "red")).toBe(true);
        }
      }
    });
    it("today inválido lanza", () => {
      expect(() => countryStatuses(input({ today: "2027-13-01" }))).toThrow(RangeError);
      expect(() => ossThreshold({ entity: entity("DE"), registrations: [], sales: [], today: "x" })).toThrow(RangeError);
    });
  });
});
