import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildLangMap } from "@/components/intl/lang-map";
import { legalDocFor } from "@/components/layout/legal-document";
import { plansHref } from "@/lib/platform";
import { legalAlternates, legalKeys, legalPaths } from "@/content/legal/paths";
import { privacyPlatform } from "@/content/legal/privacy-platform";
import { LEGAL_DOCS_REVIEW_STATUS, type LegalDocKey, type LegalLocale } from "@/content/legal/types";
import { legalDocsPublished, legalFooterLinks, legalSitemapEntries } from "@/content/legal/visibility";
import { PRIVACY_POLICY_VERSION, site, TERMS_VERSION } from "@/content/site";

vi.setConfig({ testTimeout: 30_000 });

/**
 * Condiciones de uso y contrato de encargo de tratamiento (unidad LEGAL). Comprobaciones de estructura y de datos: lo
 * jurídico lo decide el letrado (docs/LEGAL-REVIEW.md); aquí se impide que se pierdan datos, marcas de revisión o la
 * relación entre texto y versión. Nada se aprueba aquí.
 */
const locales: LegalLocale[] = ["es", "en"];
const flat = (key: LegalDocKey, l: LegalLocale) => JSON.stringify(legalDocFor(key, l));
const root = path.resolve(import.meta.dirname, "../..");
const read = (f: string) => readFileSync(path.join(root, f), "utf8");
const section = (key: LegalDocKey, l: LegalLocale, id: string) => legalDocFor(key, l).sections.find((s) => s.id === id)!;
const sectionText = (key: LegalDocKey, l: LegalLocale, id: string) => {
  const s = section(key, l, id);
  return [...(s.p ?? []), ...(s.bullets ?? [])].join(" ");
};

afterEach(() => {
  vi.doUnmock("@/content/feature-build");
  vi.doUnmock("@/content/legal/types");
  vi.unstubAllEnvs();
  vi.resetModules();
});

/**
 * Simula una plataforma ABIERTA de verdad: el interruptor en true, todas las funciones construidas y los textos legales
 * aprobados (la puerta de lanzamiento, D-069, no deja abrir sin ello). Los módulos se importan de nuevo después.
 */
async function simulateOpenPlatform() {
  vi.stubEnv("NEXT_PUBLIC_PLATFORM_OPEN", "true");
  vi.doMock("@/content/feature-build", async (orig) => (await import("./helpers/all-built")).allBuiltFactory(orig as never));
  vi.doMock("@/content/legal/types", async (orig) => ({ ...(await orig<typeof import("@/content/legal/types")>()), LEGAL_DOCS_REVIEW_STATUS: "approved" as const }));
  vi.resetModules();
}

describe("TERMS_VERSION", () => {
  it("es una fecha AAAA-MM-DD válida", () => {
    expect(TERMS_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(Number.isNaN(new Date(TERMS_VERSION).getTime())).toBe(false);
  });

  it("aparece en las dos versiones de las condiciones", () => {
    for (const l of locales) expect(flat("terms", l)).toContain(TERMS_VERSION);
  });
});

/**
 * Hash del texto contractual (condiciones y encargo, español e inglés) atado a TERMS_VERSION (F4). Sin las notas para el
 * letrado (`lawyer`), que no son texto del contrato, y con la propia versión sustituida por un marcador.
 *
 * CÓMO ACTUALIZAR: si este test falla porque cambió el texto, sube `TERMS_VERSION` en src/content/site.ts a la fecha de hoy y
 * añade a `PUBLISHED_TEXT_HASHES` una línea nueva con esa versión y el hash que imprime el fallo (deja las anteriores como
 * historial). Subir la versión obliga a pedir una nueva aceptación (migración `terms`, LEGAL-2 del plan de lanzamiento) y a
 * fijar la versión en las ofertas nuevas. Mientras no abra la plataforma y nadie haya aceptado ninguna versión, el
 * propietario puede decidir con el letrado no subirla y actualizar solo el hash de la versión vigente.
 */
const contractText = () => {
  const strip = (s: { h2: string; p?: string[]; bullets?: string[]; processors?: unknown[] }) => ({ h2: s.h2, p: s.p, bullets: s.bullets, processors: s.processors });
  const docs = legalKeys.flatMap((key) => locales.map((l) => ({ key, l, title: legalDocFor(key, l).title, lead: legalDocFor(key, l).lead, sections: legalDocFor(key, l).sections.map(strip) })));
  return JSON.stringify(docs).split(TERMS_VERSION).join("{TERMS_VERSION}");
};
const contractHash = () => createHash("sha256").update(contractText()).digest("hex");
const PUBLISHED_TEXT_HASHES: Record<string, string> = {
  "2026-12-05": "001b8785e748e3be8f08b9aa4092c0678749294ea64d76d73b13ee00a80e7da1",
};

describe("texto y versión van atados (F4)", () => {
  it("el hash del texto renderizado coincide con el registrado para TERMS_VERSION", () => {
    expect(PUBLISHED_TEXT_HASHES[TERMS_VERSION], `Falta el hash de la versión ${TERMS_VERSION}: añade "${TERMS_VERSION}": "${contractHash()}"`).toBeDefined();
    expect(contractHash(), `El texto cambió: sube TERMS_VERSION y registra el hash nuevo (ver el comentario de este bloque). Hash actual: ${contractHash()}`).toBe(PUBLISHED_TEXT_HASHES[TERMS_VERSION]);
  });
});

describe("estructura de los documentos", () => {
  for (const key of legalKeys) {
    it(`${key}: español e inglés tienen las mismas secciones, en el mismo orden`, () => {
      expect(legalDocFor(key, "es").sections.map((s) => s.id)).toEqual(legalDocFor(key, "en").sections.map((s) => s.id));
    });

    it(`${key}: las mismas cláusulas marcadas para el letrado en los dos idiomas`, () => {
      const flagged = (l: LegalLocale) => legalDocFor(key, l).sections.filter((s) => s.lawyer).map((s) => s.id);
      expect(flagged("es")).toEqual(flagged("en"));
      expect(flagged("es").length).toBeGreaterThanOrEqual(6);
    });

    it(`${key}: ninguna sección está vacía y cada marca tiene motivo`, () => {
      for (const l of locales)
        for (const s of legalDocFor(key, l).sections) {
          expect((s.p?.length ?? 0) + (s.bullets?.length ?? 0) + (s.processors?.length ?? 0), `${key}/${l}/${s.id}`).toBeGreaterThan(0);
          if (s.lawyer !== undefined) expect(s.lawyer.trim().length, `${key}/${l}/${s.id}`).toBeGreaterThan(30);
        }
    });
  }

  it("la revisión sigue pendiente: nada se marca aprobado sin revisor real", () => {
    expect(LEGAL_DOCS_REVIEW_STATUS).toBe("pending");
  });
});

describe("condiciones: contenido exigido", () => {
  it("identifica al prestador con los datos de site.ts y sin dato registral inventado", () => {
    for (const l of locales) {
      const t = flat("terms", l);
      for (const v of [site.provider.legalName, site.provider.taxId, site.provider.address, site.email]) expect(t).toContain(v);
    }
    expect(site.provider.registry).toBeNull();
    expect(legalDocFor("terms", "es").sections[0].p!.join(" ")).not.toContain("Datos registrales");
    expect(legalDocFor("terms", "en").sections[0].p!.join(" ")).not.toContain("registry details");
  });

  it("F8: ECC es la marca de PRAETORIA SL y el prestador profesional sale de site.ts y del aviso legal", () => {
    expect(sectionText("terms", "es", "prestador")).toContain(`«ECC» es esa marca: designa a ${site.provider.legalName}`);
    expect(sectionText("terms", "en", "prestador")).toContain(`"ECC" means that brand`);
    for (const l of locales) {
      const t = sectionText("terms", l, "prestador");
      for (const v of [site.legalBacking, site.provider.lawyer, site.provider.barNumber, site.provider.bar]) expect(t, `${l}/${v}`).toContain(v);
      expect(section("terms", l, "prestador").lawyer).toMatch(/PRAETORIA SL/);
    }
    // La contraparte del encargo profesional queda como cuestión abierta, no como hecho.
    expect(sectionText("terms", "es", "prestador")).toMatch(/\[Quién es la parte contratante/);
    expect(sectionText("terms", "en", "prestador")).toMatch(/\[Who is the contracting party/);
  });

  it("F4: ningún importe en el texto renderizado; apunta a la página de planes y al precio de Checkout", () => {
    const money = /\d[\d.,]*\s?(€|EUR|euros?)\b|€\s?\d|\bEUR\s?\d|\$\s?\d/i;
    for (const l of locales) {
      const t = flat("terms", l);
      expect(t, l).not.toMatch(money);
      const planes = sectionText("terms", l, "planes");
      expect(planes).toContain(`${site.url}${plansHref(l)}`); // /planes/ y /en/plans/ desde U7 (antes, el ancla de la portada)
      expect(planes).toMatch(/Stripe Checkout/);
    }
    const src = read("src/content/legal/terms.ts");
    expect(src).not.toMatch(/\d\s?€|€\s?\d|\d\s?EUR\b/);
    expect(src).not.toContain("CONTROL_PRICE");
  });

  it("recoge los cuatro planes y el IVA aparte", () => {
    const es = flat("terms", "es");
    for (const w of ["Gratis", "Control", "Gestión", "Empresa", "sin IVA"]) expect(es).toContain(w);
    const en = flat("terms", "en");
    for (const w of ["Free", "Control", "Managed", "Enterprise", "excluding VAT"]) expect(en).toContain(w);
  });

  it("F7: no queda la frase que contradice D-069", () => {
    expect(flat("terms", "es")).not.toContain("Una función que no existe no forma parte de lo contratado");
    expect(flat("terms", "es")).not.toContain("no forma parte de lo contratado");
    expect(flat("terms", "en")).not.toContain("not part of what you buy");
  });

  it("D-045: pagar no inicia el encargo; si no se acepta, devolución íntegra con plazos por fijar", () => {
    const es = section("terms", "es", "encargo");
    expect(es.h2).toMatch(/no inicia/);
    expect(es.p!.join(" ")).toMatch(/devuelve íntegro/);
    const en = section("terms", "en", "encargo");
    expect(en.h2).toMatch(/does not start/);
    expect(en.p!.join(" ")).toMatch(/refunds in full/);
  });

  it("T4: plazos [X] para aceptar, rechazar y devolver; la cuota recurrente se cancela; los plazos de presentación siguen siendo del cliente", () => {
    const es = sectionText("terms", "es", "encargo");
    expect(es.match(/\[X\] días hábiles/g)!.length).toBeGreaterThanOrEqual(2);
    expect(es).toMatch(/cuota recurrente, esa suscripción se cancela/);
    expect(es).toMatch(/plazos de presentación de declaraciones[^.]*siguen siendo responsabilidad tuya/);
    const en = sectionText("terms", "en", "encargo");
    expect(en.match(/\[X\] working days/g)!.length).toBeGreaterThanOrEqual(2);
    expect(en).toMatch(/recurring fee, that subscription is cancelled/);
    expect(en).toMatch(/deadlines for filing returns[^.]*remain your responsibility/);
  });

  it("las cuotas recurrentes de ofertas solo se cancelan a través de ECC, con efecto desde la fecha de la solicitud (T3)", () => {
    expect(section("terms", "es", "cuotas").p![0]).toMatch(/no se cancelan desde el portal de Stripe/);
    expect(section("terms", "en", "cuotas").p![0]).toMatch(/cannot be cancelled from the Stripe portal/);
    expect(sectionText("terms", "es", "cuotas")).toMatch(/surte efecto desde la fecha en que nos la pides/);
    expect(sectionText("terms", "en", "cuotas")).toMatch(/takes effect from the date you ask for it/);
  });

  it("T5: la aceptación de una oferta muestra y registra la versión de las condiciones", () => {
    expect(sectionText("terms", "es", "ofertas")).toMatch(/la plataforma te muestra la versión[^.]*ECC registra esa versión y la fecha/);
    expect(sectionText("terms", "en", "ofertas")).toMatch(/the platform shows you the version[^.]*ECC records that version and the date/);
  });

  it("T1 y T2: reembolso proporcional si se rechazan los cambios o ECC resuelve sin causa; la cuenta excluye fallos de seguridad de ECC", () => {
    expect(sectionText("terms", "es", "duracion")).toMatch(/sin que haya un incumplimiento tuyo, te devuelve la parte proporcional/);
    expect(sectionText("terms", "es", "cambios")).toMatch(/Si no la aceptas[^.]*parte proporcional/);
    expect(sectionText("terms", "en", "duracion")).toMatch(/without any breach on your part, it refunds the proportionate part/);
    expect(sectionText("terms", "en", "cambios")).toMatch(/If you do not accept it[^.]*proportionate part/);
    expect(sectionText("terms", "es", "cuenta")).toMatch(/salvo que se deba a un fallo de seguridad de ECC/);
    expect(sectionText("terms", "en", "cuenta")).toMatch(/unless it results from a security failure on ECC's side/);
  });

  it("T6: la cláusula de idioma no decide qué versión prevalece; queda para el letrado", () => {
    for (const l of locales) {
      const t = sectionText("terms", l, "ley") + sectionText("dpa", l, "ley");
      expect(t).not.toMatch(/prevalece la española|Spanish one prevails/);
      expect(section("terms", l, "ley").lawyer).toMatch(/D-066/);
      expect(section("dpa", l, "ley").lawyer).toMatch(/D-066/);
    }
    expect(sectionText("terms", "es", "ley")).toMatch(/\[Versión que prevalece[^\]]*pendiente de decidir por el letrado/);
  });

  it("reembolsos y responsabilidad son marcadores de posición para el letrado", () => {
    for (const l of locales)
      for (const id of ["reembolsos", "responsabilidad"]) {
        const s = section("terms", l, id);
        expect(s.lawyer, `${l}/${id}`).toMatch(/[Pp]laceholder|Marcador/);
      }
  });

  it("cubre cuenta, suscripción, cancelación, ofertas, alcance, uso aceptable, cambios y ley aplicable", () => {
    const ids = legalDocFor("terms", "es").sections.map((s) => s.id);
    for (const id of ["cuenta", "planes", "suscripcion", "cancelacion", "ofertas", "alcance", "uso-aceptable", "cambios", "ley"]) expect(ids).toContain(id);
  });
});

describe("encargo de tratamiento: contenido exigido", () => {
  it("F1: solo subencargados que tocan contenido de clientes, cada uno con finalidad, datos, región y estado «a verificar»", () => {
    for (const l of locales) {
      const list = section("dpa", l, "subencargados").processors!;
      expect(list.map((p) => p.name)).toEqual(["Supabase", "Hostinger", "Resend"]);
      for (const p of list) {
        for (const f of [p.purpose, p.data, p.region, p.status]) expect(f.trim().length).toBeGreaterThan(10);
        expect(`${p.region} ${p.status}`).toMatch(l === "es" ? /verificar/ : /verify/);
      }
      const t = sectionText("dpa", l, "subencargados");
      // Stripe y Google quedan fuera de la lista y se remiten a la privacidad; profesionales locales como marcador.
      expect(t).toMatch(/Stripe[^.]*Google|Google[^.]*Stripe/);
      expect(JSON.stringify(list)).not.toMatch(/"name":"(Stripe|Google)"/);
      expect(t).toMatch(l === "es" ? /Profesionales locales colaboradores, si los hubiera/ : /Local collaborating professionals, if any/);
    }
  });

  it("F2: el encargo y la política de privacidad dicen lo mismo de los acuerdos de tratamiento: a verificar", () => {
    expect(sectionText("dpa", "es", "subencargados")).toMatch(/incluido el acuerdo de tratamiento de cada uno, figura como «a verificar»/);
    expect(sectionText("dpa", "en", "subencargados")).toMatch(/including each provider's processing agreement, is marked "to verify"/);
    expect(read("src/app/(es)/privacidad/page.tsx")).toMatch(/acuerdo de tratamiento con cada proveedor está pendiente de verificar/);
    expect(read("src/content/intl/privacy.ts")).toMatch(/data processing agreement with each provider is still to be verified/);
    expect(read("src/app/(es)/privacidad/page.tsx")).not.toMatch(/proveedores con contrato de encargo de tratamiento/);
  });

  it("F3: transferencias de Supabase (empresa de EE. UU., soporte) y Hostinger (centro de datos por verificar), marcadas", () => {
    const es = sectionText("dpa", "es", "transferencias");
    expect(es).toMatch(/Supabase es una empresa de Estados Unidos\.[^.]*soporte/);
    expect(es).toMatch(/Hostinger: la ubicación del centro de datos está por verificar/);
    const en = sectionText("dpa", "en", "transferencias");
    expect(en).toMatch(/Supabase is a United States company.[^.]*support/);
    expect(en).toMatch(/Hostinger: the data centre location is still to be verified/);
    expect(section("dpa", "es", "transferencias").lawyer).toMatch(/Supabase/);
  });

  it("F5: la seguridad solo enumera medidas que existen; los documentos, cuando esté la función", () => {
    for (const l of locales) {
      const s = sectionText("dpa", l, "seguridad");
      expect(s).toMatch(l === "es" ? /TOTP/ : /TOTP/);
      expect(s).toMatch(l === "es" ? /registro de auditoría/ : /audit log/);
      expect(s).toMatch(l === "es" ? /cuando la función de documentos esté disponible/ : /when the documents feature is available/);
      expect(s).not.toMatch(/staff access limited|acceso del personal limitado a lo necesario/);
    }
  });

  it("F6: las importaciones guardan solo agregados, huella y recuentos; sin identificadores de pedido ni archivo original", () => {
    const es = sectionText("dpa", "es", "datos");
    expect(es).toMatch(/ventas agregadas \(país, mes e importe/);
    expect(es).toMatch(/sin identificadores de pedido/);
    expect(es).toMatch(/solo su huella \(hash\), tamaño, periodos y recuentos, no el archivo original/);
    expect(es).not.toMatch(/importe e identificador/);
    const en = sectionText("dpa", "en", "datos");
    expect(en).toMatch(/aggregated sales \(country, month and amount/);
    expect(en).toMatch(/no order identifiers/);
    expect(en).toMatch(/only its hash, size, periods and counts, not the original file/);
    expect(section("dpa", "es", "datos").lawyer).toMatch(/IMPORTS/);
  });

  it("G1 a G6, art. 28.3 RGPD: instrucciones, Derecho de la Unión, ilícitas «inmediatamente», auditor designado, bloqueo, copias", () => {
    const es = sectionText("dpa", "es", "obligaciones");
    expect(es).toMatch(/salvo que el Derecho de la Unión o de un Estado miembro le obligue a otra cosa; en ese caso, ECC informará al cliente de esa exigencia legal antes del tratamiento/);
    expect(es).toMatch(/transferencias a un tercer país/);
    expect(es).toMatch(/informar inmediatamente al cliente si, en su opinión, una instrucción infringe/);
    expect(es).toMatch(/auditorías, incluidas las inspecciones, realizadas por el cliente o por otro auditor designado por él/);
    const en = sectionText("dpa", "en", "obligaciones");
    expect(en).toMatch(/unless Union or Member State law requires otherwise; in that case ECC will inform the customer of that legal requirement before the processing/);
    expect(en).toMatch(/inform the customer immediately if, in its opinion, an instruction infringes/);
    expect(en).toMatch(/audits, including inspections, carried out by the customer or by another auditor appointed by it/);
    expect(sectionText("dpa", "es", "transferencias")).toMatch(/instrucciones documentadas del cliente/);
    expect(sectionText("dpa", "en", "transferencias")).toMatch(/documented instructions/);
    expect(sectionText("dpa", "es", "fin")).toMatch(/quedan bloqueados \(art\. 32 de la LOPDGDD\)/);
    expect(sectionText("dpa", "en", "fin")).toMatch(/is blocked \(Article 32 of the Spanish data protection law/);
    expect(sectionText("dpa", "es", "fin")).toMatch(/copias de seguridad se eliminan por caducidad en \[plazo por fijar/);
    expect(sectionText("dpa", "en", "fin")).toMatch(/Backups are removed by expiry within \[period to be set/);
    expect(sectionText("dpa", "es", "subencargados")).toMatch(/condiciones de tratamiento[^.]*equivalentes en lo esencial[^.]*art\. 28\.4/);
    expect(sectionText("dpa", "en", "subencargados")).toMatch(/essentially equivalent[^.]*Article 28\(4\)/);
  });

  it("G: el responsable garantiza base jurídica e información del art. 14 a sus compradores", () => {
    expect(sectionText("dpa", "es", "responsable")).toMatch(/base jurídica[\s\S]*artículos 13 y 14[\s\S]*art\. 14/);
    expect(sectionText("dpa", "en", "responsable")).toMatch(/legal basis[\s\S]*Articles 13 and 14[\s\S]*Article 14/);
  });

  it("G: el alcance sobre encargos profesionales es una cuestión abierta, no un hecho", () => {
    expect(sectionText("dpa", "es", "ambito")).toMatch(/\[Pendiente del letrado: si este contrato cubre también/);
    expect(sectionText("dpa", "en", "ambito")).toMatch(/\[Pending the lawyer: whether this agreement also covers/);
    expect(sectionText("dpa", "es", "ambito")).not.toMatch(/y la información de los encargos/);
    expect(section("dpa", "es", "ambito").lawyer).toMatch(/Cuestión abierta/);
  });

  it("cubre las letras del art. 28.3 RGPD: instrucciones, confidencialidad, seguridad, subencargados, derechos, asistencia, supresión y auditoría", () => {
    const bullets = section("dpa", "es", "obligaciones").bullets!.join(" ");
    for (const w of ["instrucciones", "confidencialidad", "seguridad", "subencargados", "derechos", "violaciones", "suprimir", "auditorías"]) expect(bullets).toContain(w);
    const en = section("dpa", "en", "obligaciones").bullets!.join(" ");
    for (const w of ["instructions", "confidentiality", "security", "sub-processors", "rights", "breaches", "delete", "audits"]) expect(en).toContain(w);
  });

  it("identifica al encargado con los datos de site.ts y define ECC", () => {
    for (const l of locales) for (const v of [site.provider.legalName, site.provider.taxId]) expect(flat("dpa", l)).toContain(v);
    expect(sectionText("dpa", "es", "partes")).toContain(`«ECC» es la marca bajo la que ${site.provider.legalName} presta la plataforma`);
    expect(sectionText("dpa", "en", "partes")).toContain(`"ECC" is the brand under which ${site.provider.legalName} provides the platform`);
  });
});

describe("rutas, hreflang y selector de idioma", () => {
  it("rutas fijas", () => {
    expect(legalPaths.terms).toEqual({ es: "/condiciones/", en: "/en/terms/" });
    expect(legalPaths.dpa).toEqual({ es: "/encargo-tratamiento/", en: "/en/dpa/" });
  });

  it("hreflang recíproco con el inglés por defecto", () => {
    for (const key of legalKeys) {
      const a = legalAlternates(key);
      expect(a["es-ES"]).toBe(`${site.url}${legalPaths[key].es}`);
      expect(a.en).toBe(`${site.url}${legalPaths[key].en}`);
      expect(a["x-default"]).toBe(a.en);
    }
  });

  it("selector de idioma: cada página enlaza a su equivalente", () => {
    const map = buildLangMap();
    for (const key of legalKeys) {
      for (const l of locales) {
        const eq = map[legalPaths[key][l]];
        expect(eq.es).toBe(legalPaths[key].es);
        expect(eq.en).toBe(legalPaths[key].en);
        expect(eq.fr).toBe("/fr/");
      }
    }
  });
});

describe("B1: borradores sin publicar (noindex, sitemap, pie y privacidad)", () => {
  it("una sola regla: plataforma abierta o texto aprobado", () => {
    expect(legalDocsPublished(false, "pending")).toBe(false);
    expect(legalDocsPublished(true, "pending")).toBe(true);
    expect(legalDocsPublished(false, "approved")).toBe(true);
    expect(legalDocsPublished(true, "approved")).toBe(true);
  });

  it("con el entorno por defecto (plataforma cerrada, revisión pendiente) no están publicados", () => {
    expect(legalDocsPublished()).toBe(false);
  });

  it("pie: sin enlaces si no están publicados; con ellos, en español e inglés; otros idiomas, nunca", () => {
    expect(legalFooterLinks("es", false)).toEqual([]);
    expect(legalFooterLinks("en", false)).toEqual([]);
    expect(legalFooterLinks("es", true).map((l) => l.href)).toEqual(["/condiciones/", "/encargo-tratamiento/"]);
    expect(legalFooterLinks("en", true).map((l) => l.href)).toEqual(["/en/terms/", "/en/dpa/"]);
    for (const l of ["fr", "de", "it", "nl"]) expect(legalFooterLinks(l, true)).toEqual([]);
  });

  it("los pies usan la regla única", () => {
    expect(read("src/components/layout/site-footer.tsx")).toContain("legalFooterLinks(");
    expect(read("src/components/intl/intl-footer.tsx")).toContain("legalFooterLinks(");
    expect(read("src/components/layout/site-footer.tsx")).not.toContain("legalPaths");
    expect(read("src/components/intl/intl-footer.tsx")).not.toContain("legalPaths");
  });

  it("sitemap: sin las cuatro páginas si no están publicadas; con ellas y sus alternates si lo están", async () => {
    expect(legalSitemapEntries(false)).toEqual([]);
    const entries = (await import("@/app/sitemap")).default();
    for (const key of legalKeys) for (const l of locales) expect(entries.some((x) => x.url === `${site.url}${legalPaths[key][l]}`), legalPaths[key][l]).toBe(false);
    const on = legalSitemapEntries(true);
    for (const key of legalKeys)
      for (const l of locales) {
        const e = on.find((x) => x.url === `${site.url}${legalPaths[key][l]}`);
        expect(e, legalPaths[key][l]).toBeTruthy();
        expect(e!.alternates?.languages).toEqual(legalAlternates(key));
      }
  });

  it("con la plataforma abierta, el sitemap las incluye", async () => {
    await simulateOpenPlatform();
    const entries = (await import("@/app/sitemap")).default();
    for (const key of legalKeys) for (const l of locales) expect(entries.some((x) => x.url === `${site.url}${legalPaths[key][l]}`), legalPaths[key][l]).toBe(true);
  });

  it("las cuatro páginas pasan `index` por la regla única y no por `true` fijo", () => {
    for (const f of ["src/app/(es)/condiciones/page.tsx", "src/app/(es)/encargo-tratamiento/page.tsx", "src/app/(intl)/[locale]/terms/page.tsx", "src/app/(intl)/[locale]/dpa/page.tsx"]) {
      const src = read(f);
      expect(src, f).toContain("index: legalDocsPublished()");
      expect(src, f).not.toMatch(/index:\s*true/);
    }
  });

  it("metadatos: robots noindex y descripción de 155 caracteres como máximo", async () => {
    const es = [(await import("@/app/(es)/condiciones/page")).metadata, (await import("@/app/(es)/encargo-tratamiento/page")).metadata];
    const terms = await import("@/app/(intl)/[locale]/terms/page");
    const dpa = await import("@/app/(intl)/[locale]/dpa/page");
    const en = [await terms.generateMetadata({ params: Promise.resolve({ locale: "en" }) }), await dpa.generateMetadata({ params: Promise.resolve({ locale: "en" }) })];
    for (const m of [...es, ...en]) {
      expect(m.robots).toEqual({ index: false, follow: true });
      expect(String(m.description).length, String(m.description)).toBeLessThanOrEqual(155);
    }
  });

  it("política de privacidad española: sin enlaces a los borradores si no están publicados; con ellos si lo están", async () => {
    const html = renderToStaticMarkup(createElement((await import("@/app/(es)/privacidad/page")).default));
    expect(html).not.toMatch(/href="\/condiciones\/?"/);
    expect(html).not.toMatch(/href="\/encargo-tratamiento\/?"/);
    expect(html).toContain("Cuando abra la plataforma");

    await simulateOpenPlatform();
    const open = renderToStaticMarkup(createElement((await import("@/app/(es)/privacidad/page")).default));
    expect(open).toMatch(/href="\/condiciones\/?"/);
    expect(open).toMatch(/href="\/encargo-tratamiento\/?"/);
  });

  it("aviso de privacidad en inglés: igual", async () => {
    const mod = await import("@/app/(intl)/[locale]/[slug]/page");
    const props = { params: Promise.resolve({ locale: "en", slug: "privacy-notice" }) };
    const html = renderToStaticMarkup(await mod.default(props));
    expect(html).not.toMatch(/href="\/en\/terms\/?"/);
    expect(html).not.toMatch(/href="\/en\/dpa\/?"/);
    expect(html).toContain("When the platform opens");

    await simulateOpenPlatform();
    const mod2 = await import("@/app/(intl)/[locale]/[slug]/page");
    const open = renderToStaticMarkup(await mod2.default(props));
    expect(open).toMatch(/href="\/en\/terms\/?"/);
    expect(open).toMatch(/href="\/en\/dpa\/?"/);
  });
});

describe("B2: la privacidad cubre la plataforma", () => {
  const es = () => privacyPlatform.es().flatMap((s) => [s.h2, ...s.p]).join(" ");
  const en = () => privacyPlatform.en().flatMap((s) => [s.h2, ...s.p]).join(" ");

  it("mismas secciones en español e inglés", () => {
    expect(privacyPlatform.es().length).toBe(privacyPlatform.en().length);
    expect(privacyPlatform.es().length).toBeGreaterThanOrEqual(5);
  });

  it("recoge cuenta, Google, Supabase, Hostinger, Resend, Stripe como responsable independiente y las tres bases jurídicas", () => {
    for (const w of ["Google", "Supabase", "Hostinger", "Resend", "Stripe", "responsable independiente", "6.1.b", "6.1.c", "6.1.f", "doce meses", "encargada"]) expect(es(), w).toContain(w);
    for (const w of ["Google", "Supabase", "Hostinger", "Resend", "Stripe", "independent controller", "6(1)(b)", "6(1)(c)", "6(1)(f)", "twelve months", "processor"]) expect(en(), w).toContain(w);
  });

  it("la conservación del registro de correos y de auditoría es la que hay en la migración", () => {
    expect(read("supabase/migrations/20261203220000_foundations.sql")).toMatch(/interval '12 months'/);
    expect(es()).toMatch(/registro de correos[^.]*no el destinatario ni el contenido[^.]*doce meses/);
    expect(es()).toMatch(/operaciones de administración[^.]*el plazo concreto se fijará antes de abrir/);
  });

  it("la política en español y el aviso inglés incluyen la parte de plataforma", () => {
    expect(read("src/app/(es)/privacidad/page.tsx")).toContain("privacyPlatform.es()");
    expect(read("src/content/intl/privacy.ts")).toContain("privacyPlatform.en()");
  });

  it("PRIVACY_POLICY_VERSION no se sube aquí: decide el propietario con el letrado (y exige la migración de aceptación)", () => {
    expect(PRIVACY_POLICY_VERSION).toBe("2026-12-03");
  });
});

describe("índice y claves de las páginas", () => {
  it("el índice marca las secciones pendientes y las claves no salen de un recorte de texto", () => {
    const src = read("src/components/layout/legal-document.tsx");
    expect(src).toContain("ui.tocPending");
    expect(src).not.toContain("x.slice(0, 48)");
    expect(src).not.toContain("key={pr.name}");
  });

  it("el texto del índice existe en los dos idiomas", async () => {
    const { legalUi } = await import("@/content/legal/types");
    for (const l of locales) expect(legalUi[l].tocPending.length).toBeGreaterThan(3);
  });
});
