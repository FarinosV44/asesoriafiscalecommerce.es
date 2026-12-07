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

/**
 * Simula el estado anterior a D-082: plataforma cerrada y textos pendientes. Sirve para seguir probando la rama «no
 * publicado» (noindex, fuera del sitemap y sin enlaces) ahora que el estado real es `approved`.
 */
async function simulatePendingClosed() {
  vi.stubEnv("NEXT_PUBLIC_PLATFORM_OPEN", "");
  vi.doMock("@/content/legal/types", async (orig) => ({ ...(await orig<typeof import("@/content/legal/types")>()), LEGAL_DOCS_REVIEW_STATUS: "pending" as const }));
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
  // 07/12/2026 (D-082): texto aprobado con los plazos rellenados. Se mantiene la versión 2026-12-05 y solo cambia el hash
  // porque nadie había aceptado ninguna versión (producción con 0 usuarios y 0 aceptaciones, comprobado). Antes: 8096df8a…69669.
  "2026-12-05": "e90ebb8191bcaf9507c6da64b8becd9c57444f950444e8c3e7be83c9088d2bd8",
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

  it("D-082: aprobados con revisor real (docs/LEGAL-REVIEW.md); el texto público no dice quién lo revisó", () => {
    expect(LEGAL_DOCS_REVIEW_STATUS).toBe("approved");
    expect(read("docs/LEGAL-REVIEW.md")).toMatch(/D-082/);
    for (const key of legalKeys) for (const l of locales) expect(flat(key, l), `${key}/${l}`).not.toMatch(/revisad[oa]s? (por|el)|revisión jurídica|reviewed (by|on)|legal review/i); // el letrado del aviso legal sí sale como prestador (prestador), no como revisor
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
    // D-082: la contraparte del encargo profesional la fija su hoja de encargo.
    expect(sectionText("terms", "es", "prestador")).toMatch(/La parte contratante de cada encargo profesional es la que figura en su hoja de encargo/);
    expect(sectionText("terms", "en", "prestador")).toMatch(/The contracting party for each professional engagement is the one named in its engagement letter/);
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

  it("T4 y D-082: 5 días hábiles para aceptar o rechazar (silencio = rechazo), 10 para devolver; la cuota recurrente se cancela; los plazos de presentación siguen siendo del cliente", () => {
    const es = sectionText("terms", "es", "encargo");
    expect(es).toMatch(/en un máximo de 5 días hábiles desde el pago/);
    expect(es).toMatch(/no te ha respondido, el encargo se entiende rechazado/);
    expect(es).toMatch(/en un máximo de 10 días hábiles desde que te comunique que no lo acepta/);
    expect(es).toMatch(/cuota recurrente, esa suscripción se cancela/);
    expect(es).toMatch(/plazos de presentación de declaraciones[^.]*siguen siendo responsabilidad tuya/);
    const en = sectionText("terms", "en", "encargo");
    expect(en).toMatch(/within 5 working days of payment/);
    expect(en).toMatch(/the engagement is treated as declined/);
    expect(en).toMatch(/within 10 working days of telling you that it does not accept/);
    expect(en).toMatch(/recurring fee, that subscription is cancelled/);
    expect(en).toMatch(/deadlines for filing returns[^.]*remain your responsibility/);
  });

  it("las cuotas recurrentes de ofertas solo se cancelan a través de ECC, con efecto al final del periodo pagado (D-082, sustituye a T3)", () => {
    expect(section("terms", "es", "cuotas").p![0]).toMatch(/no se cancelan desde el portal de Stripe/);
    expect(section("terms", "en", "cuotas").p![0]).toMatch(/cannot be cancelled from the Stripe portal/);
    expect(sectionText("terms", "es", "cuotas")).toMatch(/Surte efecto al final del periodo ya pagado y no se vuelve a cobrar/);
    expect(sectionText("terms", "en", "cuotas")).toMatch(/It takes effect at the end of the period you have already paid for/);
    expect(sectionText("terms", "es", "cuotas")).toMatch(/Los periodos ya iniciados no se reembolsan, salvo en los casos de la sección «Reembolsos»/);
    expect(sectionText("terms", "en", "cuotas")).toMatch(/Periods that have already started are not refunded, except in the cases in the "Refunds" section/);
    for (const l of locales) expect(sectionText("terms", l, "cuotas")).not.toMatch(/desde la fecha en que nos la pides|from the date you ask for it/);
  });

  it("D-082: preavisos de 30 días (precio, resolución por ECC, cambio de condiciones) y 30 días para exportar al terminar", () => {
    expect(sectionText("terms", "es", "suscripcion")).toMatch(/con al menos 30 días de antelación y se aplicará desde la siguiente renovación/);
    expect(sectionText("terms", "en", "suscripcion")).toMatch(/at least 30 days beforehand and it will apply from the next renewal/);
    expect(sectionText("terms", "es", "duracion")).toMatch(/ECC puede resolver el contrato con 30 días de preaviso/);
    expect(sectionText("terms", "es", "duracion")).toMatch(/tendrás 30 días para exportar tus datos antes de que los borremos, salvo lo que debamos conservar por ley/);
    expect(sectionText("terms", "en", "duracion")).toMatch(/on 30 days' notice/);
    expect(sectionText("terms", "en", "duracion")).toMatch(/you will have 30 days to export your data before we delete it, except for what we must keep by law/);
    expect(sectionText("terms", "es", "cambios")).toMatch(/con al menos 30 días de antelación/);
    expect(sectionText("terms", "en", "cambios")).toMatch(/at least 30 days beforehand/);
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

  it("T6 y D-082: prevalece la versión inglesa y fuero de Valencia, igual en condiciones y encargo", () => {
    for (const doc of ["terms", "dpa"] as const) {
      expect(sectionText(doc, "es", "ley"), doc).toMatch(/si difieren, prevalece la inglesa/i);
      expect(sectionText(doc, "es", "ley"), doc).toMatch(/juzgados y tribunales de Valencia \(España\), salvo que la ley imponga otro fuero/);
      expect(sectionText(doc, "en", "ley"), doc).toMatch(/if they differ, the English version prevails/i);
      expect(sectionText(doc, "es", "ley") + sectionText(doc, "en", "ley"), doc).not.toMatch(/prevalece la española|Spanish (one|version) prevails/i);
      expect(sectionText(doc, "en", "ley"), doc).toMatch(/courts of Valencia \(Spain\), unless the law requires another venue/);
    }
  });

  it("D-082: reembolsos de Control: efecto al final del periodo, sin reembolso de periodos iniciados salvo error, duplicado o resolución sin causa", () => {
    const es = sectionText("terms", "es", "reembolsos");
    expect(es).toMatch(/mensual o anual, surte efecto al final del periodo ya pagado/);
    expect(es).toMatch(/Los periodos ya iniciados no se reembolsan/);
    expect(es).toMatch(/cobrado por error o dos veces por lo mismo/);
    expect(es).toMatch(/parte proporcional del periodo ya pagado y no disfrutado si ECC resuelve el contrato sin que haya un incumplimiento tuyo/);
    expect(es).not.toMatch(/se fijará en esta cláusula/);
    const en = sectionText("terms", "en", "reembolsos");
    expect(en).toMatch(/monthly or yearly, takes effect at the end of the period you have already paid for/);
    expect(en).toMatch(/Periods that have already started are not refunded/);
    expect(en).toMatch(/charged in error or charged twice/);
    expect(en).toMatch(/proportionate part[^.]*if ECC terminates the contract without any breach on your part/);
  });

  it("D-082: la responsabilidad tiene límite (lo pagado a ECC en doce meses), sin daños indirectos ni lucro cesante, salvo dolo o culpa grave; el encargo remite a ella", () => {
    expect(sectionText("terms", "es", "responsabilidad")).toMatch(/se limita a las cantidades que le hayas pagado en los doce meses anteriores al hecho que da lugar a la reclamación. ECC no responde de los daños indirectos ni del lucro cesante/);
    expect(sectionText("terms", "es", "responsabilidad")).toMatch(/no se aplican en caso de dolo o culpa grave de ECC/);
    expect(sectionText("terms", "es", "responsabilidad")).toMatch(/Nada de lo dispuesto en estas condiciones limita la responsabilidad que no pueda limitarse conforme a la ley/);
    expect(sectionText("terms", "en", "responsabilidad")).toMatch(/limited to the amounts you have paid ECC in the twelve months before the event giving rise to the claim. ECC is not liable for indirect or consequential loss or for loss of profit/);
    expect(sectionText("terms", "en", "responsabilidad")).toMatch(/do not apply in cases of wilful misconduct or gross negligence by ECC/);
    expect(sectionText("dpa", "es", "responsabilidad")).toMatch(/cláusula de responsabilidad de las condiciones de uso/);
    expect(sectionText("dpa", "en", "responsabilidad")).toMatch(/liability clause of the terms of use/);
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
    expect(sectionText("dpa", "es", "fin")).toMatch(/ECC los suprime o devuelve en un plazo de 30 días\. Las copias de seguridad se eliminan por caducidad en un máximo de 30 días más/);
    expect(sectionText("dpa", "en", "fin")).toMatch(/within 30 days\. Backups are removed by expiry within no more than a further 30 days/);
    expect(sectionText("dpa", "es", "fin")).toMatch(/y durante los 30 días siguientes a la baja/);
    expect(sectionText("dpa", "en", "fin")).toMatch(/and for 30 days after closure/);
    // D-082: violaciones en 48 horas, auditoría con preaviso de al menos 15 días y coste del cliente salvo incumplimiento de ECC.
    expect(sectionText("dpa", "es", "obligaciones")).toMatch(/en todo caso, en un máximo de 48 horas/);
    expect(sectionText("dpa", "es", "obligaciones")).toMatch(/con preaviso razonable de al menos 15 días/);
    expect(sectionText("dpa", "es", "obligaciones")).toMatch(/El cliente asume el coste de la auditoría, salvo que revele un incumplimiento/);
    expect(sectionText("dpa", "en", "obligaciones")).toMatch(/on reasonable notice of at least 15 days/);
    expect(sectionText("dpa", "en", "obligaciones")).toMatch(/The customer bears the cost of the audit, unless it reveals a breach/);
    expect(sectionText("dpa", "es", "subencargados")).toMatch(/con al menos 30 días de antelación/);
    expect(sectionText("dpa", "es", "subencargados")).toMatch(/condiciones de tratamiento[^.]*equivalentes en lo esencial[^.]*art\. 28\.4/);
    expect(sectionText("dpa", "en", "subencargados")).toMatch(/essentially equivalent[^.]*Article 28\(4\)/);
  });

  it("G: el responsable garantiza base jurídica e información del art. 14 a sus compradores", () => {
    expect(sectionText("dpa", "es", "responsable")).toMatch(/base jurídica[\s\S]*artículos 13 y 14[\s\S]*art\. 14/);
    expect(sectionText("dpa", "en", "responsable")).toMatch(/legal basis[\s\S]*Articles 13 and 14[\s\S]*Article 14/);
  });

  it("G y D-082: el contrato cubre solo la plataforma; los encargos profesionales se rigen por su hoja de encargo", () => {
    expect(sectionText("dpa", "es", "ambito")).toMatch(/Este contrato se refiere solo a los datos de la plataforma\. Los datos de los encargos profesionales[^.]*se rigen por su hoja de encargo/);
    expect(sectionText("dpa", "en", "ambito")).toMatch(/This agreement refers only to the platform's data\. The data in professional engagements[^.]*is governed by their engagement letter/);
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

  it("con el estado real (textos aprobados, D-082) están publicados aunque la plataforma siga cerrada", () => {
    expect(legalDocsPublished(false)).toBe(true);
    expect(legalDocsPublished()).toBe(true);
  });

  it("con la revisión pendiente y la plataforma cerrada, la regla por defecto no los publica", async () => {
    await simulatePendingClosed();
    const v = await import("@/content/legal/visibility");
    expect(v.legalDocsPublished()).toBe(false);
    expect(v.legalFooterLinks("es")).toEqual([]);
    expect(v.legalSitemapEntries()).toEqual([]);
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
    const real = (await import("@/app/sitemap")).default(); // estado real: aprobados (D-082)
    for (const key of legalKeys) for (const l of locales) expect(real.some((x) => x.url === `${site.url}${legalPaths[key][l]}`), legalPaths[key][l]).toBe(true);
    await simulatePendingClosed();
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

  // En producción (SITE_ENV=production) para que `meta()` no fuerce noindex por estar en staging y la prueba mida la regla.
  it("metadatos en producción: indexables con el estado real (D-082)", async () => {
    vi.stubEnv("SITE_ENV", "production");
    vi.resetModules();
    const real = [(await import("@/app/(es)/condiciones/page")).metadata, (await import("@/app/(es)/encargo-tratamiento/page")).metadata];
    const realEn = [await (await import("@/app/(intl)/[locale]/terms/page")).generateMetadata({ params: Promise.resolve({ locale: "en" }) }), await (await import("@/app/(intl)/[locale]/dpa/page")).generateMetadata({ params: Promise.resolve({ locale: "en" }) })];
    for (const m of [...real, ...realEn]) expect(m.robots).toEqual({ index: true, follow: true });
  });

  it("metadatos en producción con la revisión pendiente y la plataforma cerrada: robots noindex y descripción de 155 caracteres como máximo", async () => {
    vi.stubEnv("SITE_ENV", "production");
    await simulatePendingClosed();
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
    const real = renderToStaticMarkup(createElement((await import("@/app/(es)/privacidad/page")).default)); // aprobados (D-082)
    expect(real).toMatch(/href="\/condiciones\/?"/);
    expect(real).toMatch(/href="\/encargo-tratamiento\/?"/);
    vi.resetModules();

    await simulatePendingClosed();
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
    const props = { params: Promise.resolve({ locale: "en", slug: "privacy-notice" }) };
    const real = renderToStaticMarkup(await (await import("@/app/(intl)/[locale]/[slug]/page")).default(props)); // aprobados (D-082)
    expect(real).toMatch(/href="\/en\/terms\/?"/);

    await simulatePendingClosed();
    const mod = await import("@/app/(intl)/[locale]/[slug]/page");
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

describe("D-082: la página aprobada no enseña avisos de revisión ni notas internas", () => {
  it("sin aviso, sin marcas de cláusula y sin el texto de las notas `lawyer`; con `pending`, el aviso sí sale", async () => {
    const { LegalDocument } = await import("@/components/layout/legal-document");
    const { legalUi } = await import("@/content/legal/types");
    for (const key of legalKeys)
      for (const l of locales) {
        const html = renderToStaticMarkup(createElement(LegalDocument, { docKey: key, locale: l }));
        for (const t of [legalUi[l].pendingNotice, legalUi[l].chip, legalUi[l].tocPending]) expect(html, `${key}/${l}`).not.toContain(t);
        for (const s of legalDocFor(key, l).sections) if (s.lawyer) expect(html, `${key}/${l}/${s.id}`).not.toContain(s.lawyer.slice(0, 40));
      }
    await simulatePendingClosed();
    const pending = await import("@/components/layout/legal-document");
    const html = renderToStaticMarkup(createElement(pending.LegalDocument, { docKey: "terms", locale: "es" }));
    expect(html).toContain(legalUi.es.chip);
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
