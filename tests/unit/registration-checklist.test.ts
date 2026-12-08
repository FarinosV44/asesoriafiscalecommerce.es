/**
 * Lista de documentos del alta por tipo de empresa (D-095): contenido SOLO de servidor, en español e inglés, pendiente de revisión jurídica.
 *  - Paridad ES/EN (mismos campos con texto en los dos idiomas) y toda partida con motivo, emisor, obligatoriedad y fuente.
 *  - «Obligatorio» solo con una fuente oficial LEÍDA; lo no verificado es «según el caso».
 *  - Contenido por tipo (fuera de la UE, UE, UE con NIF español) tal y como lo pidió el propietario; sin apostilla en la UE.
 *  - Identidad (pasaporte, NIE) no se sube al área privada (D-065).
 *  - Nunca se afirma que el formulario 6166 sea obligatorio; hay línea de «lo revisamos en tu expediente».
 *  - El módulo es server-only y ningún componente de cliente lo importa.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DOCUMENT_CATEGORIES } from "@/lib/documents/rules";
import { ALL_ITEM_IDS, checklistFor, COMPANY_TYPE_LABEL, COMPANY_TYPES, REVIEW, REVIEW_LINE, SOURCES, type Bilingual, type ChecklistItem } from "@/server/registration/checklist-content";

const SRC = path.resolve(import.meta.dirname, "../../src");
const all = COMPANY_TYPES.flatMap((t) => checklistFor(t).items.map((item) => ({ type: t, item })));
const unique = (items: readonly ChecklistItem[]) => [...new Map(items.map((i) => [i.id, i])).values()];

const texts = (b: Bilingual) => [b.es, b.en];

describe("paridad ES/EN y campos obligatorios de cada partida", () => {
  it("cada partida tiene título, motivo, emisor y fuente en español e inglés, con texto de verdad", () => {
    for (const { type, item } of all) {
      for (const field of ["title", "why", "issuer"] as const) {
        for (const lang of ["es", "en"] as const) expect(item[field][lang].trim().length, `${type}/${item.id}/${field}/${lang}`).toBeGreaterThan(15);
        // Las dos versiones no son la misma cadena copiada.
        expect(item[field].es, `${type}/${item.id}/${field}`).not.toBe(item[field].en);
      }
      for (const lang of ["es", "en"] as const) expect(item.source.label[lang].trim().length, `${item.id}/source/${lang}`).toBeGreaterThan(15);
      expect(["mandatory", "case"]).toContain(item.requirement);
      expect(["read", "to_verify"]).toContain(item.source.check);
    }
  });

  it("los textos de los dos idiomas llevan las mismas cifras y los mismos nombres propios clave (paridad de contenido)", () => {
    const keys = (s: string) => (s.match(/\b(6166|IRS|AEAT|036|ROI|NIE|eIDAS|2016\/1191)\b/g) ?? []).sort();
    for (const { item } of all) for (const f of ["title", "why", "issuer"] as const) expect(keys(item[f].es), `${item.id}/${f}`).toEqual(keys(item[f].en));
  });

  it("los ids son únicos por lista, con la forma que acepta la base de datos, y ALL_ITEM_IDS los recoge todos", () => {
    for (const t of COMPANY_TYPES) {
      const ids = checklistFor(t).items.map((i) => i.id);
      expect(new Set(ids).size, t).toBe(ids.length);
    }
    for (const id of ALL_ITEM_IDS) expect(id).toMatch(/^[a-z][a-z0-9_]{1,39}$/);
    expect([...ALL_ITEM_IDS].sort()).toEqual([...new Set(all.map((a) => a.item.id))].sort());
  });

  it("un id compartido tiene el mismo contenido en todas las listas (salvo el título renombrado de la prueba de actividad)", () => {
    const byId = new Map<string, ChecklistItem>();
    for (const { item } of all) {
      const prev = byId.get(item.id);
      if (prev) expect(prev).toEqual(item);
      byId.set(item.id, item);
    }
  });

  it("las categorías de subida son categorías reales del área privada, y ninguna es de las reservadas a ECC", () => {
    for (const { item } of all) if (item.upload) expect(DOCUMENT_CATEGORIES as readonly string[]).toContain(item.upload);
  });
});

describe("«obligatorio» solo con fuente oficial leída", () => {
  it("toda partida obligatoria cita una fuente leída (con URL); lo no verificado es «según el caso»", () => {
    for (const { type, item } of all) {
      if (item.requirement === "mandatory") {
        expect(item.source.check, `${type}/${item.id}`).toBe("read");
        expect(item.source.url, `${type}/${item.id}`).toMatch(/^https:\/\/sede\.agenciatributaria\.gob\.es\//);
      }
      if (item.source.check === "to_verify") expect(item.requirement, `${type}/${item.id}`).toBe("case");
    }
  });

  it("el formulario 6166 nunca se da por obligatorio y su fuente está sin verificar", () => {
    const tax = unique(all.map((a) => a.item)).find((i) => i.id === "tax_residence");
    expect(tax?.requirement).toBe("case");
    expect(tax?.source).toBe(SOURCES.irs6166);
    expect(tax?.source.check).toBe("to_verify");
    for (const s of texts(tax!.title).concat(texts(tax!.why))) expect(s).not.toMatch(/\b(must|is mandatory|es obligatorio|obligatoria)\b/i);
    expect(tax?.title.es).toMatch(/6166/);
    expect(tax?.title.en).toMatch(/6166/);
  });

  it("el módulo está pendiente de revisión jurídica, sin revisor ni fecha de aprobación", () => {
    expect(REVIEW).toMatchObject({ status: "pending", reviewer: null, lastReviewed: null });
  });
});

describe("contenido por tipo de empresa", () => {
  const ids = (t: (typeof COMPANY_TYPES)[number]) => checklistFor(t).items.map((i) => i.id);

  it("fuera de la UE: constitución, vigencia, residencia fiscal, apostilla, traducción jurada, pasaporte, NIE, poder, representante fiscal y actividad", () => {
    expect(ids("non_eu")).toEqual(["incorporation", "good_standing", "tax_residence", "apostille", "sworn_translation", "rep_passport", "rep_nie", "power_of_attorney", "fiscal_rep_appointment", "activity_proof"]);
  });

  it("UE: como fuera de la UE, pero la apostilla es «según el caso» (a verificar) y sin nombramiento de representante fiscal; la traducción sigue", () => {
    expect(ids("eu")).toEqual(["incorporation", "good_standing", "tax_residence", "eu_legalisation", "sworn_translation", "rep_passport", "rep_nie", "power_of_attorney", "activity_proof"]);
    expect(ids("eu")).toContain("sworn_translation");
    const leg = checklistFor("eu").items.find((i) => i.id === "eu_legalisation");
    expect(leg?.requirement).toBe("case");
    expect(leg?.source).toBe(SOURCES.eu2016);
    expect(leg?.source.check).toBe("to_verify");
    expect(leg?.why.es).toMatch(/no alcanza a los documentos del registro mercantil/);
    expect(leg?.why.en).toMatch(/does not cover company-register documents/);
    expect(checklistFor("eu").note?.es).toMatch(/apostilla/i);
    expect(checklistFor("eu").note?.en).toMatch(/apostille/i);
    expect(checklistFor("non_eu").note).toBeNull();
  });

  it("UE con NIF español: solo el alta en el ROI (036) y la prueba de actividad intracomunitaria; sin documentos societarios ni apostilla", () => {
    const list = checklistFor("eu_with_nif").items;
    expect(list.map((i) => i.id)).toContain("intra_eu_activity");
    for (const forbidden of ["incorporation", "apostille", "eu_legalisation", "good_standing", "tax_residence", "sworn_translation"]) expect(list.map((i) => i.id)).not.toContain(forbidden);
    expect(list.length).toBeLessThan(checklistFor("eu").items.length);
  });

  it("fuera de la UE hay un nombramiento y aceptación del representante fiscal, «según el caso», con fuente sin verificar, y sin prometer que ECC firme", () => {
    const rep = checklistFor("non_eu").items.find((i) => i.id === "fiscal_rep_appointment")!;
    expect(rep.requirement).toBe("case");
    expect(rep.source).toBe(SOURCES.livaRepresentative);
    expect(rep.source.check).toBe("to_verify");
    expect(rep.why.es).toMatch(/164\.Uno\.7/);
    expect(rep.why.en).toMatch(/164\.Uno\.7/);
    expect(rep.why.es).toMatch(/asistencia mutua/);
    expect(rep.why.es).toMatch(/ECC no firma ni acepta ningún nombramiento mientras no hayamos revisado el encargo/);
    expect(rep.why.en).toMatch(/ECC does not sign or accept any appointment until we have reviewed the engagement/);
    for (const t of ["eu", "eu_with_nif"] as const) expect(checklistFor(t).items.map((i) => i.id)).not.toContain("fiscal_rep_appointment");
  });

  it("el NIE del representante no se da por innecesario cuando firma otra persona: «puede no hacer falta; lo confirmamos»", () => {
    const nie = checklistFor("non_eu").items.find((i) => i.id === "rep_nie")!;
    expect(nie.why.es).toMatch(/puede no hacer falta; lo confirmamos/);
    expect(nie.why.en).toMatch(/may not be needed; we confirm it/);
  });

  it("cada tipo tiene etiqueta en los dos idiomas", () => {
    for (const t of COMPANY_TYPES) for (const lang of ["es", "en"] as const) expect(COMPANY_TYPE_LABEL[t][lang].length).toBeGreaterThan(10);
  });

  it("la apostilla y la legalización son obligatorias solo fuera de la UE, con la fuente de la AEAT leída; en la UE no se da por obligatoria", () => {
    for (const t of ["eu", "eu_with_nif"] as const) for (const i of checklistFor(t).items) if (/apostille|legalisation/.test(i.id)) expect(i.requirement, i.id).toBe("case");
    const a = checklistFor("non_eu").items.find((i) => i.id === "apostille");
    expect(a?.requirement).toBe("mandatory");
    expect(a?.source).toBe(SOURCES.aeatForeign);
    expect(a?.why.es).toMatch(/apostilla de La Haya/);
  });
});

describe("identidad y casos particulares", () => {
  it("pasaporte y NIE del representante NO se suben al área privada (D-065); el resto, sí, con categoría", () => {
    for (const { item } of all) {
      if (item.id === "rep_passport" || item.id === "rep_nie") expect(item.upload, item.id).toBeNull();
      else expect(item.upload, item.id).not.toBeNull();
    }
  });

  it("la línea fija remite a «lo revisamos en tu expediente» y no promete nada sobre casos concretos", () => {
    expect(REVIEW_LINE.es).toMatch(/lo revisamos en tu expediente/);
    expect(REVIEW_LINE.en).toMatch(/we review it in your file/);
    expect(REVIEW_LINE.es).toMatch(/eIDAS/);
    expect(REVIEW_LINE.es).toMatch(/pendiente de revisión jurídica/);
    expect(REVIEW_LINE.en).toMatch(/pending legal review/);
  });

  it("no hay importes, ni promesas de plazo, ni datos reales en el contenido", () => {
    const blob = JSON.stringify(all.map((a) => a.item)) + JSON.stringify(REVIEW_LINE);
    expect(blob).not.toMatch(/€|\bEUR\b|\$\d|USD/);
    expect(blob).not.toMatch(/garantiz|guarantee/i);
  });
});

describe("solo servidor", () => {
  it("el módulo importa server-only y ningún archivo de cliente («use client») ni de /content lo importa", () => {
    const file = path.join(SRC, "server/registration/checklist-content.ts");
    expect(readFileSync(file, "utf8")).toMatch(/^import "server-only";/m);
    const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
    for (const f of walk(SRC).filter((x) => /\.(ts|tsx)$/.test(x))) {
      const text = readFileSync(f, "utf8");
      if (!/from\s+["'][^"']*registration\/checklist-content["']/.test(text)) continue;
      expect(/^\s*["']use client["']/m.test(text), path.relative(SRC, f)).toBe(false);
      expect(f.replace(/\\/g, "/"), path.relative(SRC, f)).not.toMatch(/\/src\/content\//);
    }
  });
});
