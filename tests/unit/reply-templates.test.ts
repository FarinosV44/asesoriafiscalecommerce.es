/**
 * Respuestas tipo del personal (D-088): integridad del contenido (español e inglés, mismas variables, todo pendiente de revisión, sin
 * importes ni temas de Asesoría Fiscal Digital fuera de la derivación), utilidades de sustitución y que el contenido no llegue al
 * navegador (solo lo lee el servidor tras requireAdmin()).
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { feesByEsSlug, feesByIntent } from "@/content/fees";
import { pricesByEsSlug } from "@/content/prices";
import { AUTO_VARIABLES, CATEGORY_LABEL, REPLY_CATEGORIES, REPLY_FRAME, REPLY_LANGS, REPLY_TEMPLATES, REPLY_VARIABLES } from "@/content/admin/reply-templates";
import { appendReplyText, fillReply, foldText, frameReply, pendingVariables, preventEnterSubmit, splitPending, submittedLength } from "@/lib/reply-fill";

const variablesOf = pendingVariables;

const REFERRAL = "derivacion-asesoria-fiscal-digital";
const allText = (t: (typeof REPLY_TEMPLATES)[number]) => REPLY_LANGS.flatMap((l) => [t.title[l], t.body[l]]).join("\n");

describe("contenido de las respuestas tipo", () => {
  it("hay respuestas para los temas pedidos y los ids son únicos y en minúsculas con guiones", () => {
    const ids = REPLY_TEMPLATES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    for (const id of ["roi-plazo", "roi-solicitud-previa", "tramites-a-distancia", "nif-m-administrador", "nif-n-sociedad-extranjera", "certificado-representante-fnmt", "representacion-aeat", "declaraciones-a-cero", "modelos-303-349-390", "representacion-fiscal-obligatoria", "traslado-stock-propio", "envases-epr-impuesto-plastico", "honorarios-y-suplidos", REFERRAL]) {
      expect(ids, id).toContain(id);
    }
  });

  it("cada respuesta tiene título y texto en español e inglés, no vacíos, y una categoría y fuentes", () => {
    for (const t of REPLY_TEMPLATES) {
      expect(REPLY_CATEGORIES, t.id).toContain(t.category);
      for (const l of REPLY_LANGS) {
        expect(t.title[l].trim().length, `${t.id} título ${l}`).toBeGreaterThan(8);
        expect(t.body[l].trim().length, `${t.id} texto ${l}`).toBeGreaterThan(200);
      }
      expect(t.title.es, t.id).not.toBe(t.title.en);
      expect(t.body.es, t.id).not.toBe(t.body.en);
      expect(t.sources.length, `${t.id} sin fuentes que comprobar`).toBeGreaterThan(0);
    }
    for (const c of REPLY_CATEGORIES) for (const l of REPLY_LANGS) expect(CATEGORY_LABEL[c][l].length).toBeGreaterThan(2);
  });

  it("las variables son las mismas en español e inglés y todas están declaradas", () => {
    const known = Object.keys(REPLY_VARIABLES);
    for (const t of REPLY_TEMPLATES) {
      const es = variablesOf(t.body.es).sort();
      const en = variablesOf(t.body.en).sort();
      expect(en, `${t.id}: variables distintas entre idiomas`).toEqual(es);
      for (const v of [...es, ...variablesOf(t.title.es), ...variablesOf(t.title.en)]) expect(known, `${t.id}: variable sin declarar {{${v}}}`).toContain(v);
      // Ninguna llave suelta: lo que parece una variable tiene que serlo.
      for (const l of REPLY_LANGS) expect(t.body[l].replace(/\{\{[a-z_]+\}\}/g, ""), `${t.id} ${l}`).not.toMatch(/[{}]/);
    }
    for (const v of AUTO_VARIABLES) expect(known).toContain(v);
    for (const f of Object.values(REPLY_FRAME)) for (const v of [...variablesOf(f.open), ...variablesOf(f.close)]) expect(known).toContain(v);
  });

  it("todas están pendientes de revisión, sin revisor ni fecha (Ningún contenido jurídico se marca approved sin revisor real)", () => {
    for (const t of REPLY_TEMPLATES) expect(t.review, t.id).toEqual({ status: "pending", reviewer: null, lastReviewed: null });
  });

  it("si alguna se aprueba en el futuro, exige revisor y fecha", () => {
    for (const t of REPLY_TEMPLATES) {
      if (t.review.status === "approved") {
        expect(t.review.reviewer.trim().length, t.id).toBeGreaterThan(3);
        expect(t.review.lastReviewed, t.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      } else {
        expect(t.review.reviewer, t.id).toBeNull();
      }
    }
  });

  it("ninguna lleva importes: ni símbolos de moneda ni cifras de los honorarios publicados (fees.ts, prices.ts)", () => {
    const published = new Set<number>();
    const collect = (list: unknown) => {
      for (const item of (list as ({ from: number; to?: number } | { fee: { from: number; to?: number } | null } | null)[]) ?? []) {
        const fee = item && "fee" in item ? item.fee : (item as { from: number; to?: number } | null);
        if (fee) {
          published.add(fee.from);
          if (fee.to) published.add(fee.to);
        }
      }
    };
    for (const v of Object.values(feesByIntent)) collect(v);
    for (const v of Object.values(feesByEsSlug)) collect(v);
    for (const v of Object.values(pricesByEsSlug)) collect(v);
    expect(published.size, "control positivo: se leen las cifras publicadas").toBeGreaterThan(5);
    for (const t of REPLY_TEMPLATES) {
      const text = allText(t);
      expect(text, `${t.id}: importes en la respuesta`).not.toMatch(/€|\bEUR\b|\beuros?\b|\bUSD\b|\$\s?\d/i);
      for (const n of published) expect(text, `${t.id}: cifra publicada ${n}`).not.toMatch(new RegExp(`(?<![\\d./-])${n}(?![\\d./-])`));
    }
  });

  it("la de honorarios remite a la oferta y no cita ningún importe", () => {
    const t = REPLY_TEMPLATES.find((x) => x.id === "honorarios-y-suplidos")!;
    // La referencia de la oferta no existe cuando se inserta el texto: ninguna respuesta la lleva como variable.
    expect(Object.keys(REPLY_VARIABLES)).not.toContain("oferta");
    for (const x of REPLY_TEMPLATES) for (const l of REPLY_LANGS) expect(x.body[l], x.id).not.toContain("{{oferta}}");
    expect(t.body.es).toMatch(/suplidos/);
    expect(t.body.en).toMatch(/disbursements/);
    // Solo son suplidos los gastos pagados en nombre y por cuenta del cliente (art. 78.Tres.3.º LIVA), también en inglés.
    expect(t.body.es).toMatch(/en su nombre y por su cuenta \(art\. 78\.Tres\.3\.º/);
    expect(t.body.en).toMatch(/in your name and on your behalf are disbursements \(suplidos, art\. 78\.Tres\.3\.º/);
  });

  it("revisión de redacción: plazos del 303/349, Cl@ve, REDEME, apoderamientos y glosas en inglés", () => {
    const by = (id: string) => REPLY_TEMPLATES.find((x) => x.id === id)!;
    const q = by("modelos-303-349-390");
    expect(q.body.es).toMatch(/primeros veinte días del mes siguiente/);
    expect(q.body.es).not.toMatch(/durante el mes siguiente/);
    expect(q.body.en).toMatch(/first twenty days of the month after/);
    expect(q.body.es).toMatch(/REDEME/);
    expect(q.body.en).toMatch(/REDEME/);
    expect(q.title.es).toMatch(/anual/);
    expect(q.title.en).toMatch(/annual/);
    for (const x of REPLY_TEMPLATES) for (const l of REPLY_LANGS) expect(x.body[l], `${x.id} ${l}: Cl@ve no es para sociedades`).not.toMatch(/Cl@ve/);
    const rep = by("representacion-aeat");
    expect(rep.body.es).toMatch(/Registro de apoderamientos/);
    expect(rep.body.en).toMatch(/register of powers/);
    expect(rep.body.es).toMatch(/sin pasar por notario/);
    expect(rep.body.en).toMatch(/"social collaboration" scheme for authorised filers/);
    expect(by(REFERRAL).body.en).toMatch(/being employed and self-employed at the same time/);
  });

  it("los temas de Asesoría Fiscal Digital (D-044, D-046) solo aparecen en la respuesta de derivación, que es la única de su categoría", () => {
    const AFD_TOPICS = /aut[oó]nom|pluriactividad|\bIRPF\b|n[oó]minas?\b|gastos deducibles|self-employed|payroll|personal income tax|gastos anteriores a la constituci/i;
    const AFD_NAME = /Asesor[ií]a Fiscal Digital|asesoriafiscaldigital/i;
    for (const t of REPLY_TEMPLATES) {
      const text = allText(t);
      if (t.id === REFERRAL) {
        expect(text).toMatch(AFD_TOPICS);
        expect(text).toMatch(AFD_NAME);
      } else {
        expect(text, `${t.id}: tema de Asesoría Fiscal Digital fuera de la derivación`).not.toMatch(AFD_TOPICS);
        expect(text, `${t.id}: nombra a Asesoría Fiscal Digital`).not.toMatch(AFD_NAME);
        expect(t.category, t.id).not.toBe("fuera-de-alcance");
      }
    }
    expect(REPLY_TEMPLATES.filter((t) => t.category === "fuera-de-alcance").map((t) => t.id)).toEqual([REFERRAL]);
  });

  it("la derivación es transparente: lleva el enlace automático, dice que no se comparten datos y no pide ninguno", () => {
    const t = REPLY_TEMPLATES.find((x) => x.id === REFERRAL)!;
    for (const l of REPLY_LANGS) expect(variablesOf(t.body[l]), l).toContain("enlace_afd");
    expect(t.body.es).toMatch(/no hemos compartido sus datos/);
    expect(t.body.en).toMatch(/have not shared your data/);
    expect(t.body.es).toMatch(/sin su consentimiento/);
    expect(t.body.en).toMatch(/without your consent/);
    for (const l of REPLY_LANGS) expect(variablesOf(t.body[l]).filter((v) => !AUTO_VARIABLES.includes(v as never)), l).toEqual([]);
  });

  it("no incluyen datos de clientes reales: ni correos, ni NIF o NIE, ni referencias de solicitud", () => {
    for (const t of REPLY_TEMPLATES) {
      const text = allText(t);
      expect(text, t.id).not.toMatch(/@[a-z0-9-]+\.[a-z]{2,}/i);
      expect(text, t.id).not.toMatch(/\b[XYZ]\d{7}[A-Z]\b|\b\d{8}[A-Z]\b|\b[A-Z]\d{7}[A-Z0-9]\b/);
      expect(text, t.id).not.toMatch(/\bECC-\d{8}-[A-Z0-9]{6}\b/);
    }
  });

  it("estilo: sin rayas largas ni muletillas de redacción automática", () => {
    const FILLER = /es importante (destacar|se[ñn]alar|tener en cuenta)|cabe (destacar|se[ñn]alar)|en el panorama actual|es fundamental|no dude en|sin duda|it is important to note|it'?s worth noting|delve|in today'?s|don'?t hesitate|rest assured|\bseamless/i;
    for (const t of REPLY_TEMPLATES) {
      const text = allText(t);
      expect(text, `${t.id}: raya larga`).not.toContain("—");
      expect(text, `${t.id}: muletilla`).not.toMatch(FILLER);
      expect(text, `${t.id}: espacios dobles o saltos de más`).not.toMatch(/ {2,}|\n{3,}/);
    }
  });

  it("lo que afirma una norma lleva su tipo de fuente: AEAT, BOE, MITECO o FNMT en las fuentes de las respuestas con citas legales", () => {
    for (const t of REPLY_TEMPLATES) {
      const cites = /\bart\.|Ley \d|Real Decreto|Directiva|Reglamento \(UE\)/.test(t.body.es);
      if (cites) expect(t.sources.join(" "), t.id).toMatch(/BOE|AEAT|MITECO|FNMT|Directiva|EUR-Lex/);
    }
  });
});

describe("sustitución de variables", () => {
  it("rellena las que tienen valor, deja a la vista las vacías y no interpreta nombres del prototipo", () => {
    expect(fillReply("Hola {{cliente}}, {{empresa}} y {{plazo}}", { cliente: " Ana ", empresa: "" })).toBe("Hola Ana, {{empresa}} y {{plazo}}");
    expect(fillReply("{{constructor}} {{__proto__}} {{toString}}", {})).toBe("{{constructor}} {{__proto__}} {{toString}}");
    expect(pendingVariables("{{a}} {{b}} {{a}} {c}")).toEqual(["a", "b"]);
  });

  it("parte el texto en trozos para resaltar lo pendiente sin perder nada", () => {
    const parts = splitPending("uno {{a}} dos {{b}}");
    expect(parts.map((p) => p.text).join("")).toBe("uno {{a}} dos {{b}}");
    expect(parts.filter((p) => p.pending).map((p) => p.text)).toEqual(["{{a}}", "{{b}}"]);
    expect(splitPending("")).toEqual([]);
  });

  it("enmarca con saludo y despedida en cada idioma", () => {
    for (const l of REPLY_LANGS) {
      const out = fillReply(frameReply("Cuerpo", REPLY_FRAME[l]), { cliente: "Ana", firmante: "Equipo" });
      expect(out.startsWith(l === "es" ? "Hola Ana:" : "Hello Ana,")).toBe(true);
      expect(out.endsWith("Equipo")).toBe(true);
    }
  });

  it("añadir a un campo con tope: separa con línea en blanco y no corta una respuesta a medias", () => {
    expect(appendReplyText("", "Texto", 100)).toBe("Texto");
    expect(appendReplyText("Previo  \n", "Texto", 100)).toBe("Previo\n\nTexto");
    expect(appendReplyText("x".repeat(95), "Texto", 100)).toBeNull();
    expect(appendReplyText("", "x".repeat(100), 100)).toHaveLength(100);
  });

  it("el tope se mide como el servidor: cada salto de línea cuenta 2 (CRLF del navegador)", () => {
    expect(submittedLength("a\nb")).toBe(4);
    expect(submittedLength("a\r\nb")).toBe(4);
    // 4 + 2 (línea en blanco, dos saltos = 4) + 4 = 12 con CRLF; con LF solo serían 10.
    expect(appendReplyText("abcd", "efgh", 10)).toBeNull();
    expect(appendReplyText("abcd", "efgh", 12)).toBe("abcd\n\nefgh");
    expect(appendReplyText("", "a\nb\nc", 7)).toBe("a\nb\nc");
    expect(appendReplyText("", "a\nb\nc", 6)).toBeNull();
  });

  it("Enter en el buscador del selector no envía el formulario de la oferta; otras teclas no se tocan", () => {
    let prevented = 0;
    const ev = (key: string) => ({ key, preventDefault: () => void prevented++ });
    preventEnterSubmit(ev("Enter"));
    expect(prevented).toBe(1);
    for (const k of ["a", "Escape", "Tab", " "]) preventEnterSubmit(ev(k));
    expect(prevented).toBe(1);
    // El buscador del selector (el único campo de texto que vive dentro del formulario de ofertas) lo usa de verdad.
    const picker = readFileSync(path.resolve(import.meta.dirname, "../../src/components/admin/reply-template-picker.tsx"), "utf8");
    expect(picker).toMatch(/<input type="search"[^\n]*onKeyDown=\{preventEnterSubmit\}/);
  });

  it("buscar ignora tildes y mayúsculas", () => {
    expect(foldText("Nómina ÁÉÍ")).toBe("nomina aei");
  });

  it("todas las respuestas cabrían, de una en una, en el campo de condiciones de la oferta (8.000 caracteres)", () => {
    for (const t of REPLY_TEMPLATES) for (const l of REPLY_LANGS) expect(appendReplyText("", t.body[l], 8000), `${t.id} ${l}`).not.toBeNull();
  });
});

describe("el contenido no llega al navegador", () => {
  const SRC = path.resolve(import.meta.dirname, "../../src");
  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  const files = walk(SRC).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => path.relative(SRC, f).replace(/\\/g, "/"));
  const importsContent = (f: string) => [...readFileSync(path.join(SRC, f), "utf8").matchAll(/^import\s+(type\s+)?[^;]*?from\s+["']@\/content\/admin\/reply-templates["']/gm)].map((m) => (m[1] ? "type" : "value"));

  it("solo el módulo de servidor lo importa con valor; los demás, solo tipos y solo los de las respuestas", () => {
    const value = files.filter((f) => importsContent(f).includes("value")).sort();
    expect(value, "el contenido de las respuestas solo se lee en src/server/admin/reply-library.ts (tras requireAdmin())").toEqual(["server/admin/reply-library.ts"]);
    const typeOnly = files.filter((f) => importsContent(f).includes("type")).sort();
    expect(typeOnly).toEqual(["components/admin/reply-library.tsx", "components/admin/reply-template-picker.tsx", "lib/reply-fill.ts"]);
  });

  it("el selector de la oferta: nota fija de revisión, aria-controls solo con el panel abierto, dos regiones vivas fijas y el nombre del destinatario en {{empresa}}", () => {
    const picker = readFileSync(path.join(SRC, "components/admin/reply-template-picker.tsx"), "utf8");
    expect(picker).toContain("Textos pendientes de revisión jurídica: revisa y completa los huecos");
    expect(picker).toMatch(/aria-controls=\{open \? panelId : undefined\}/);
    expect(picker.match(/role="alert"/g)).toHaveLength(1);
    expect(picker.match(/role="status"/g)).toHaveLength(1);
    expect(picker).not.toMatch(/role=\{/);
    expect(picker).toMatch(/empresa: name, cliente: name/);
    // Una sola copia de la utilería: ni VAR, ni fold, ni etiquetas de idioma propias.
    for (const f of ["components/admin/reply-library.tsx", "components/admin/reply-template-picker.tsx", "content/admin/reply-templates.ts"]) {
      const src = readFileSync(path.join(SRC, f), "utf8");
      expect(src, f).not.toMatch(/const fold\b|normalize\("NFD"\)|const LANG_LABEL|VARIABLE_PATTERN|function variablesOf/);
    }
  });

  it("ningún componente del navegador del panel importa el módulo de servidor ni el contenido por otra ruta", () => {
    for (const f of ["components/admin/reply-library.tsx", "components/admin/reply-template-picker.tsx"]) {
      const src = readFileSync(path.join(SRC, f), "utf8");
      expect(src.startsWith('"use client"'), f).toBe(true);
      expect(src, f).not.toMatch(/server\/admin\/reply-library|server-only/);
    }
  });
});
