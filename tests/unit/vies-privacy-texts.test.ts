/**
 * Textos de privacidad del comprobador y de la vigilancia VIES (D-097, correcciones M2 y M4 de la revisión): lo que se promete al visitante tiene que
 * coincidir con lo que hace el código. Texto pendiente de revisión jurídica (docs/LEGAL-REVIEW.md, «Vigilancia VIES y comprobador»).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { privacyViesFree, privacyPlatform } from "@/content/legal/privacy-platform";
import { privacyCopy } from "@/content/intl/privacy";
import { tools } from "@/content/tools";
import { PRIVACY_POLICY_VERSION } from "@/content/site";

const ROOT = path.resolve(import.meta.dirname, "../..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const flat = (sections: Array<{ h2: string; p: string[] }>) => sections.map((s) => `${s.h2}\n${s.p.join("\n")}`).join("\n");

describe("M2: el comprobador de VIES es la excepción a «se procesa en tu navegador»", () => {
  it("la política española lo declara: sale al servidor y a la Comisión Europea, no se guarda y la IP se conserva 10 minutos en memoria", () => {
    const es = privacyViesFree.es;
    expect(es).toContain("Excepción: el comprobador de números de IVA (VIES).");
    expect(es).toContain("sale de tu navegador hacia nuestro servidor y, desde él, hacia el VIES de la Comisión Europea");
    expect(es).toContain("La Comisión Europea es la destinataria de la consulta");
    expect(es).toContain("Nosotros no guardamos el número ni la respuesta del VIES, ni los registramos.");
    expect(es).toContain("mantenemos tu dirección IP solo en la memoria del servidor durante diez minutos");
    expect(read("src/app/(es)/privacidad/page.tsx")).toContain("privacyViesFree.es");
    // y la frase general ya no promete que NINGUNA herramienta envíe nada
    expect(read("src/app/(es)/privacidad/page.tsx")).toContain("Las respuestas de las herramientas de cálculo y diagnóstico se procesan en tu navegador");
  });

  it("el aviso inglés dice lo mismo (sección «Free tools»)", () => {
    const en = privacyCopy.en({ legalName: "X", taxId: "Y", address: "Z", email: "a@b.test" });
    const text = flat(en.sections);
    expect(text).toContain("Free tools");
    expect(text).toContain("Exception: the VAT number checker (VIES).");
    expect(text).toContain("The European Commission is the recipient of the query");
    expect(text).toContain("we keep your IP address only in the server's memory for ten minutes");
  });

  it("la política de la plataforma (ES y EN) cubre la vigilancia: terceros por encargo, el equipo de ECC recibe el aviso, la Comisión como destinataria y 30 días", () => {
    const es = flat(privacyPlatform.es());
    expect(es).toContain("si tienes un motivo legítimo para hacerlo, los de tus clientes y proveedores");
    expect(es).toContain("también al equipo de ECC, con el número enmascarado, para poder ayudarte si lo necesitas");
    expect(es).toContain("es destinataria de la consulta");
    expect(es).toContain("conforme al contrato de encargo de tratamiento");
    expect(es).toContain("conservamos su historial 30 días y después lo borramos");
    const en = flat(privacyPlatform.en());
    expect(en).toContain("if you have a legitimate reason to do so, those of your customers and suppliers");
    expect(en).toContain("also the ECC team, with the number masked, so that we can help you if you need it");
    expect(en).toContain("is the recipient of the query");
    expect(en).toContain("under the data processing agreement");
    expect(en).toContain("we keep its history for 30 days and then delete it");
    for (const t of [es, en]) expect(t).not.toMatch(/12 meses desde que quites|twelve months after you remove/);
  });

  it("la página de insertar no promete «solo en el navegador» con el comprobador en la lista, y /embed/ no lo sirve", () => {
    const page = read("src/app/(es)/herramientas/integrar/page.tsx");
    expect(page).toContain('.filter((t) => t.kind !== "vies")');
    expect(page).toContain("El comprobador de números de IVA (VIES) no se ofrece para insertar");
    const embed = read("src/app/(es)/embed/[slug]/page.tsx");
    expect(embed).toContain('tools.filter((t) => t.kind !== "vies")');
    expect(embed).toContain('t.kind === "vies"');
    expect(tools.some((t) => t.kind === "vies")).toBe(true); // la herramienta sigue existiendo en su propia página
  });

  it("no se ha subido PRIVACY_POLICY_VERSION (decisión del propietario y del letrado, docs/LEGAL-REVIEW.md)", () => {
    expect(PRIVACY_POLICY_VERSION).toBe("2026-12-03");
  });
});

describe("L7: accesibilidad del comprobador público", () => {
  const src = read("src/components/tools/vies-tool.tsx");

  it("la alerta de error está FUERA de la región educada (aria-live=polite)", () => {
    const alertAt = src.indexOf(`<p role="alert"`);
    const liveAt = src.indexOf(`aria-live="polite" data-testid`);
    expect(alertAt).toBeGreaterThan(-1);
    expect(liveAt).toBeGreaterThan(-1);
    expect(alertAt).toBeLessThan(liveAt); // la alerta se pinta antes y es hermana, no hija, de la región
    const region = src.slice(liveAt, src.indexOf("</div>", liveAt));
    expect(region).not.toContain('role="alert"');
  });

  it("un error de campo (también el que devuelve el servidor) lleva el foco al campo; el resto, al resultado", () => {
    expect(src).toContain("fieldFromServer");
    expect(src).toMatch(/if \(fieldFromServer\) numberRef\.current\?\.focus\(\)/);
    expect(src).toMatch(/aria-invalid=\{fieldError \? true : undefined\}/);
    expect(src).toMatch(/aria-describedby=\{fieldError \? `\$\{uid\}-number-error` : undefined\}/);
  });
});
