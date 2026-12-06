import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { servicesCopy } from "@/content/platform/services-copy";
import { SERVICE_CATALOG } from "@/content/service-catalog";

function shape(v: unknown): unknown {
  if (typeof v === "function") return "fn";
  if (typeof v === "string") return "str";
  return Object.fromEntries(Object.entries(v as object).map(([k, x]) => [k, shape(x)]));
}
/** Todos los textos, evaluando las funciones con argumentos de ejemplo. */
function strings(v: unknown): string[] {
  if (typeof v === "string") return [v];
  if (typeof v === "function") {
    const f = v as (...a: unknown[]) => unknown;
    const tries: unknown[][] = [["x", ["Fiscalis SL"]], ["collaborator", ["Fiscalis SL"]], ["mixed", ["Fiscalis SL"]], [2, 3], ["12 Dec 2026"], ["direct", []], ["ECC-E-2026-0001", "12 Dec 2026"], ["4,50 €", "month"], ["4,50 €", "quarter"], ["4,50 €", "year"]];
    return tries.flatMap((a) => {
      try {
        const out = f(...a);
        return typeof out === "string" ? [out] : [];
      } catch {
        return [];
      }
    });
  }
  return Object.values(v as object).flatMap(strings);
}

// Resultados de las funciones con argumentos de muestra y cognados que se escriben igual.
const SAMPLE = /^(collaborator|direct|Intrastat|12 Dec 2026|ECC-E-2026-0001|4,50 €)$/;

describe("services-copy (D9)", () => {
  it("inglés y español tienen exactamente las mismas claves, también las de alcances", () => {
    expect(shape(servicesCopy("es"))).toEqual(shape(servicesCopy("en")));
    expect(Object.keys(servicesCopy("es").scopes).sort()).toEqual(Object.keys(servicesCopy("en").scopes).sort());
  });
  it("ningún texto vacío ni igual en los dos idiomas", () => {
    const en = strings(servicesCopy("en"));
    const es = strings(servicesCopy("es"));
    for (const t of [...en, ...es]) expect(t.trim().length).toBeGreaterThan(0);
    expect(en.filter((t, i) => t === es[i] && t.length > 5 && !SAMPLE.test(t))).toEqual([]);
  });
  it("sin «próximamente», sin guiones largos, sin muletillas de IA", () => {
    for (const t of [...strings(servicesCopy("en")), ...strings(servicesCopy("es"))]) {
      expect(t).not.toMatch(/pr[oó]ximamente|coming soon|muy pronto/i);
      expect(t).not.toMatch(/—/);
      expect(t).not.toMatch(/\b(delve|seamless|leverage|robust)\b/i);
    }
  });
  it("honestidad (LEGAL-MATRIX): enviar no empieza ni cobra, nada aceptado hasta que el equipo confirme, y la aceptación previa habla de mandato escrito", () => {
    const en = servicesCopy("en");
    const es = servicesCopy("es");
    expect(en.request.afterSubmit).toMatch(/does not start/i);
    expect(en.request.afterSubmit).toMatch(/nothing is accepted until we confirm/i);
    expect(es.request.afterSubmit).toMatch(/ni empieza ningún servicio/i);
    expect(es.request.afterSubmit).toMatch(/nada queda aceptado hasta que lo confirmemos/i);
    expect(en.request.prior).toMatch(/written mandate/i);
    expect(es.request.prior).toMatch(/mandato por escrito/i);
    expect(en.overview.notice.paid).toMatch(/subject to us accepting the engagement/i);
    expect(es.overview.notice.paid).toMatch(/sujeto a la aceptación del encargo/i);
    expect(en.overview.engagements.statusHint.sent).toMatch(/not in force/i);
    expect(es.overview.engagements.statusHint.sent).toMatch(/no está en vigor/i);
    for (const lang of ["en", "es"] as const) expect(servicesCopy(lang).request.legendHint).toMatch(/VAT|IVA/);
  });
  it("ningún texto promete representar, certificar ni garantizar", () => {
    for (const t of [...strings(servicesCopy("en")), ...strings(servicesCopy("es"))]) expect(t).not.toMatch(/\b(guarantee|certified|certificamos|garantizamos|garantizado|we will represent|te representamos)\b/i);
  });
  it("cada alcance de encargo del diseño (APP-DESIGN §3.3) tiene etiqueta", () => {
    const scopes = ["vat-registration", "vat-returns", "fiscal-representation", "oss-registration", "oss-returns", "ioss-registration", "ioss-returns", "roi-registration", "ec-sales-list", "intrastat", "eori", "epr-packaging", "epr-authorised-rep", "epr-returns", "weee-registration", "batteries-registration", "textiles-registration", "lucid-assistance", "gpsr-advice", "gpsr-responsible-person", "labelling-review", "legal", "tax-audit-defence", "refund-360", "marketplace-dispute", "other"];
    for (const lang of ["en", "es"] as const) for (const s of scopes) expect(servicesCopy(lang).scopes[s], `${lang}:${s}`).toBeTruthy();
  });
  it("los títulos del catálogo no repiten el español en inglés ni al revés", () => {
    for (const s of SERVICE_CATALOG) expect(s.title.en, s.id).not.toBe(s.title.es);
  });
});

describe("pantallas de servicios (D9): lo que no se muestra no se promete", () => {
  const root = path.join(process.cwd(), "src");
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = path.join(dir, n);
      return statSync(p).isDirectory() ? files(p) : /\.(tsx?|ts)$/.test(n) ? [p] : [];
    });
  const mine = [...files(path.join(root, "app/(plataforma)/app/(shell)/servicios")), ...files(path.join(root, "components/app/services")), ...files(path.join(root, "server/services")), path.join(root, "content/service-catalog.ts"), path.join(root, "content/platform/services-copy.ts")];
  it("ninguna pantalla lleva «Próximamente» ni «Coming soon»", () => {
    for (const f of mine) expect(readFileSync(f, "utf8"), f).not.toMatch(/pr[oó]ximamente|coming soon/i);
  });
  it("ningún componente ni página usa el rol de servicio, la cookie de empresa o dangerouslySetInnerHTML", () => {
    for (const f of mine.filter((x) => !x.endsWith("service-catalog.ts"))) {
      const t = readFileSync(f, "utf8");
      expect(t, f).not.toMatch(/createServiceClient|SUPABASE_SERVICE_ROLE_KEY|ecc_entity|dangerouslySetInnerHTML/);
    }
  });
  it("los formularios de cliente mandan el entityId explícito", () => {
    for (const f of ["RequestServiceForm", "ReplyForm"]) expect(readFileSync(path.join(root, `components/app/services/${f}.tsx`), "utf8")).toMatch(/entityId/);
  });
  it("los mensajes se pintan como texto (React escapa) y nunca como HTML", () => {
    const page = readFileSync(path.join(root, "app/(plataforma)/app/(shell)/servicios/expedientes/[id]/page.tsx"), "utf8");
    expect(page).toContain("{m.body}");
    expect(page).not.toMatch(/dangerouslySetInnerHTML|marked|markdown/i);
  });
  it("el catálogo no contiene importes: los lee de fees.ts y prices.ts", () => {
    const catalog = readFileSync(path.join(root, "content/service-catalog.ts"), "utf8");
    expect(catalog).not.toMatch(/€\s?\d|\d\s?€|from:\s*\d/);
  });
});
