import { describe, expect, it } from "vitest";
import { DOC_ERROR_CODES, documentsCopy, type DocErrorCode } from "@/content/platform/documents-copy";
import { ALL_CATEGORIES } from "@/lib/documents/rules";

function shape(v: unknown): unknown {
  if (typeof v === "function") return "fn";
  if (typeof v === "string") return "str";
  return Object.fromEntries(Object.entries(v as object).map(([k, x]) => [k, shape(x)]));
}
function strings(v: unknown): string[] {
  if (typeof v === "string") return [v];
  if (typeof v === "function") {
    const f = v as (...a: unknown[]) => unknown;
    return [f("Acme", "2 MB", 1), f("Acme", null, 0), f(3, "1 MB"), f(50)].filter((x): x is string => typeof x === "string");
  }
  return Object.values(v as object).flatMap(strings);
}

describe("documents-copy (D8)", () => {
  it("inglés y español tienen exactamente las mismas claves", () => {
    expect(shape(documentsCopy("es"))).toEqual(shape(documentsCopy("en")));
  });
  it("ningún texto vacío; los dos idiomas no coinciden salvo cognados y siglas", () => {
    const en = strings(documentsCopy("en"));
    const es = strings(documentsCopy("es"));
    for (const t of [...en, ...es]) expect(t.trim().length).toBeGreaterThan(0);
    // Solo los textos fijos: lo que producen las funciones de formato con datos de prueba no es redacción.
    const fixed = (v: unknown): string[] => (typeof v === "string" ? [v] : typeof v === "function" ? [] : Object.values(v as object).flatMap(fixed));
    const fe = fixed(documentsCopy("en"));
    const fs = fixed(documentsCopy("es"));
    const same = fe.filter((t, i) => t === fs[i] && t.length > 5);
    expect(same).toEqual([]);
  });
  it("sin «próximamente», sin guiones largos y sin muletillas de IA", () => {
    for (const t of [...strings(documentsCopy("en")), ...strings(documentsCopy("es"))]) {
      expect(t).not.toMatch(/pr[oó]ximamente|coming soon|muy pronto|soon available/i);
      expect(t).not.toMatch(/—/);
      expect(t).not.toMatch(/\b(delve|seamless|leverage|robust)\b/i);
    }
  });
  it("hay nombre para cada categoría que puede llevar una fila, en los dos idiomas", () => {
    for (const lang of ["en", "es"] as const) {
      for (const k of ALL_CATEGORIES) expect(documentsCopy(lang).categories[k], `${lang}:${k}`).toBeTruthy();
      expect(Object.keys(documentsCopy(lang).categories).sort()).toEqual([...ALL_CATEGORIES].sort());
    }
  });
  it("hay un mensaje para cada código de error que el servidor puede devolver", () => {
    for (const lang of ["en", "es"] as const) {
      const keys = Object.keys(documentsCopy(lang).errors).sort();
      expect(keys).toEqual([...DOC_ERROR_CODES].sort());
    }
  });
  it("los plurales y la caducidad concuerdan", () => {
    expect(documentsCopy("en").page.count(1)).toBe("1 document");
    expect(documentsCopy("en").page.count(4)).toBe("4 documents");
    expect(documentsCopy("es").page.count(1)).toBe("1 documento");
    expect(documentsCopy("es").page.count(4)).toBe("4 documentos");
    expect(documentsCopy("en").list.expiresIn(0)).toBe("Expires today");
    expect(documentsCopy("es").list.expiresIn(1)).toBe("Caduca mañana");
    expect(documentsCopy("es").list.expiresIn(12)).toBe("Caduca en 12 días");
  });
  it("lo que se promete en los textos coincide con las reglas", () => {
    expect(documentsCopy("en").errors.too_large).toMatch(/10 MB/);
    expect(documentsCopy("es").upload.lead).toMatch(/10 MB/);
    expect(documentsCopy("en").errors.count_limit).toMatch(/2,000/);
    expect(documentsCopy("es").errors.count_limit).toMatch(/2\.000/);
  });
  it("D-065: la pantalla de subida pide no subir documentos de identidad, en los dos idiomas", () => {
    expect(documentsCopy("en").upload.lead).toMatch(/do not upload identity documents.*(passport|ID card|driving licen[cs]e)/i);
    expect(documentsCopy("es").upload.lead).toMatch(/No subas documentos de identidad.*(DNI|NIE|pasaporte)/);
  });
  it("D-078: la pantalla de subida avisa de que el PDF se vuelve a guardar y de qué no conserva la copia, en los dos idiomas", () => {
    expect(documentsCopy("en").upload.resaved).toMatch(/re-save every PDF.*digital signatures.*form fields.*links.*comments.*Factur-X.*contact the team/s);
    expect(documentsCopy("es").upload.resaved).toMatch(/volvemos a guardar cada PDF.*firmas digitales.*campos de formulario.*enlaces.*comentarios.*Factur-X.*escríbenos/s);
    expect(documentsCopy("en").upload.lead).toMatch(/attachments/);
    expect(documentsCopy("es").upload.lead).toMatch(/adjuntos/);
  });
  it("tipo satisface DocErrorCode", () => {
    const code: DocErrorCode = "failed";
    expect(documentsCopy("en").errors[code]).toBeTruthy();
  });
});
