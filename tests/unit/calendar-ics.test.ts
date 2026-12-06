import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildFeed, foldLine, icsEscape } from "@/server/calendar/ics";
import { feedUrl, generateFeedToken, hashFeedToken, parseFeedPathToken } from "@/server/calendar/feed-token";
import type { CalendarItem } from "@/server/calendar/items";

const ENTITY = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const item = (over: Partial<CalendarItem> = {}): CalendarItem => ({
  addedBy: null,
  id: "oss-2026-4",
  kind: "model",
  key: "oss-2026-4",
  date: "2027-01-31",
  title: "Ventanilla única OSS",
  model: "369",
  period: "4T 2026",
  country: "ES",
  topic: "oss",
  state: "open",
  daysLeft: 21,
  ...over,
});
const feed = (items: CalendarItem[], over: Partial<Parameters<typeof buildFeed>[0]> = {}) =>
  buildFeed({ calendarName: "Acme GmbH", items, stamp: new Date("2027-01-10T09:30:15.123Z"), lang: "es", entityId: ENTITY, calendarVersion: "2026.11-c3", baseUrl: "https://asesoriafiscalecommerce.es", ...over });
/** Desdobla (RFC 5545 §3.1): quita CRLF + un espacio o tabulador. */
const unfold = (s: string) => s.replace(/\r\n[ \t]/g, "");
const lines = (s: string) => unfold(s).split("\r\n");

describe("icsEscape (RFC 5545 §3.3.11)", () => {
  it("escapa barra invertida, punto y coma, coma y saltos de línea", () => {
    expect(icsEscape("a\\b;c,d")).toBe("a\\\\b\\;c\\,d");
    expect(icsEscape("uno\r\ndos\ntres\rcuatro")).toBe("uno\\ndos\\ntres\\ncuatro");
  });
  it("un título no puede inyectar propiedades ni eventos: ningún salto de línea en bruto sobrevive", () => {
    const evil = "Pago\r\nBEGIN:VEVENT\r\nSUMMARY:falso\u2028ATTENDEE:mailto:x@y.z\u0085FIN";
    const out = icsEscape(evil);
    expect(out).not.toMatch(/[\r\n\u2028\u2029\u0085]/);
    expect(out).toContain("\\nBEGIN:VEVENT");
  });
  it("quita los caracteres de control (NUL, campana…) y conserva tabulador y Unicode", () => {
    expect(icsEscape("a\u0000b\u0007c\u007fd\te ñ € 😀")).toBe("abcd\te ñ € 😀");
  });
});

describe("foldLine (líneas de 75 octetos como máximo)", () => {
  const octets = (s: string) => Buffer.byteLength(s, "utf8");
  it("una línea corta no se toca", () => {
    expect(foldLine("SUMMARY:corto")).toBe("SUMMARY:corto");
  });
  it("pliega a 75 octetos, la continuación empieza por un espacio y al desplegar sale el original", () => {
    const long = "DESCRIPTION:" + "palabra ".repeat(60);
    const folded = foldLine(long);
    for (const l of folded.split("\r\n")) expect(octets(l)).toBeLessThanOrEqual(75);
    expect(folded.split("\r\n").slice(1).every((l) => l.startsWith(" "))).toBe(true);
    expect(unfold(folded)).toBe(long);
  });
  it("nunca parte un carácter multibyte (ñ, €, emoji): cada tramo es UTF-8 válido y se recompone", () => {
    for (const unit of ["ñ", "€", "😀", "ñ€😀"]) {
      const long = "SUMMARY:" + unit.repeat(80);
      const folded = foldLine(long);
      for (const l of folded.split("\r\n")) {
        expect(octets(l)).toBeLessThanOrEqual(75);
        expect(Buffer.from(l, "utf8").toString("utf8")).toBe(l);
        expect(l).not.toContain("�");
      }
      expect(unfold(folded)).toBe(long);
    }
  });
  it("el pliegue no cae entre un `\\` de escape y el carácter que escapa solo si hay más sitio: se recompone igual", () => {
    const long = "DESCRIPTION:" + icsEscape("a, b; ".repeat(40));
    expect(unfold(foldLine(long))).toBe(long);
  });
});

describe("nombre del calendario: marcas bidi e invisibles", () => {
  const name = (calendarName: string) => (lines(feed([item()], { calendarName })).find((x) => x.startsWith("X-WR-CALNAME:")) ?? "").slice("X-WR-CALNAME:".length);
  const cp = (...codes: number[]) => String.fromCodePoint(...codes); // sin caracteres invisibles en el fichero fuente
  it("quita las marcas bidireccionales (U+202A-202E, U+2066-2069, U+200E/F, U+061C) y los caracteres invisibles", () => {
    expect(name(`Acme${cp(0x202e)}GmbH${cp(0x202c)}`)).toBe("ECC · AcmeGmbH");
    for (const c of [0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2066, 0x2067, 0x2068, 0x2069]) expect(name(`Ac${cp(c)}me`), c.toString(16)).toBe("ECC · Acme");
    for (const c of [0x200b, 0x2060, 0xfeff, 0x00ad, 0x200e, 0x200f, 0x061c, 0x180e, 0x3164, 0xe0041]) expect(name(`Ac${cp(c)}me GmbH`), c.toString(16)).toBe("ECC · Acme GmbH");
  });
  it("sigue conservando acentos, eñes, emoji y el texto normal", () => {
    expect(name("Ñandú & Co., S.L.")).toContain("Ñandú & Co.");
    expect(name(`Fiesta ${cp(0x1f680)}`)).toContain(cp(0x1f680));
  });
});

describe("buildFeed", () => {
  const out = feed([item(), item({ id: "349-2026-4", key: "349-2026-4", model: "349", title: "Declaración de operaciones intracomunitarias", topic: "349", date: "2027-01-30", daysLeft: 20 })]);

  it("estructura de VCALENDAR: CRLF, versión, producto, método y cierre", () => {
    const l = lines(out);
    expect(l[0]).toBe("BEGIN:VCALENDAR");
    expect(l.at(-2)).toBe("END:VCALENDAR");
    expect(l.at(-1)).toBe("");
    expect(out.endsWith("\r\n")).toBe(true);
    expect(out.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    expect(l).toContain("VERSION:2.0");
    expect(l).toContain("CALSCALE:GREGORIAN");
    expect(l).toContain("METHOD:PUBLISH");
    expect(l.some((x) => x.startsWith("PRODID:-//European Commerce Compliance//"))).toBe(true);
    expect(l).toContain("X-WR-CALNAME:ECC · Acme GmbH".replace("·", "·"));
    expect(l).toContain("REFRESH-INTERVAL;VALUE=DURATION:P1D");
  });

  it("ninguna línea física pasa de 75 octetos", () => {
    const longOne = feed([item({ title: "ñ".repeat(100), model: null, period: null, kind: "custom", key: ENTITY, id: `custom-${ENTITY}` })]);
    for (const l of longOne.split("\r\n")) expect(Buffer.byteLength(l, "utf8")).toBeLessThanOrEqual(75);
  });

  it("un VEVENT de día completo por plazo abierto, con DTEND el día siguiente", () => {
    const l = lines(out);
    expect(l.filter((x) => x === "BEGIN:VEVENT")).toHaveLength(2);
    expect(l.filter((x) => x === "END:VEVENT")).toHaveLength(2);
    expect(l).toContain("DTSTART;VALUE=DATE:20270131");
    expect(l).toContain("DTEND;VALUE=DATE:20270201");
    expect(l).toContain("DTSTART;VALUE=DATE:20270130");
    expect(l).toContain("TRANSP:TRANSPARENT");
    expect(l).toContain("DTSTAMP:20270110T093015Z");
  });

  it("el fin de año no se rompe (31/12 → 1/1 del año siguiente)", () => {
    expect(lines(feed([item({ date: "2027-12-31" })]))).toContain("DTEND;VALUE=DATE:20280101");
  });

  it("el resumen no afirma ninguna obligación: modelo, título y periodo (con «Modelo» solo si el código empieza por cifra)", () => {
    const l = lines(out);
    expect(l).toContain("SUMMARY:Modelo 369 · Ventanilla única OSS (4T 2026)");
    const en = lines(feed([item({ model: "Intrastat", title: "Intrastat statistical return", period: "December 2026", key: "intrastat-2026-12", id: "intrastat-2026-12", topic: "intrastat" })], { lang: "en" }));
    expect(en).toContain("SUMMARY:Intrastat · Intrastat statistical return (December 2026)");
  });

  it("cada plazo lleva la nota de estimación de D2 en la descripción (español e inglés)", () => {
    const es = lines(out).filter((x) => x.startsWith("DESCRIPTION:"));
    expect(es).toHaveLength(2);
    for (const d of es) {
      expect(d).toMatch(/estimaci[oó]n/i);
      expect(d).toContain("Último día orientativo");
      expect(d).toMatch(/no sustituye|no es (un )?asesoramiento/i);
    }
    const en = lines(feed([item()], { lang: "en" })).filter((x) => x.startsWith("DESCRIPTION:"));
    expect(en[0]).toMatch(/estimate/i);
    expect(en[0]).toContain("Indicative last day");
    expect(en[0]).toMatch(/not (legal or tax )?advice|does not replace/i);
  });

  it("no hay lenguaje de asesoramiento ni de obligación en ningún texto del archivo", () => {
    const text = lines(out).join("\n") + lines(feed([item()], { lang: "en" })).join("\n");
    expect(text).not.toMatch(/\b(debes presentar|tienes que presentar|you must file|you are required|obligatorio|garantiza|guarantee)\b/i);
  });

  it("el UID es estable, único por empresa y plazo, y no lleva datos personales", () => {
    const uids = lines(out).filter((x) => x.startsWith("UID:"));
    expect(uids).toEqual([`UID:ecc-${ENTITY}-oss-2026-4@asesoriafiscalecommerce.es`, `UID:ecc-${ENTITY}-349-2026-4@asesoriafiscalecommerce.es`]);
    expect(unfold(feed([item()]))).toContain(`UID:ecc-${ENTITY}-oss-2026-4@asesoriafiscalecommerce.es`);
    expect(lines(feed([item()], { stamp: new Date("2030-01-01T00:00:00Z") })).filter((x) => x.startsWith("UID:"))).toEqual([uids[0]]);
  });

  it("los plazos cerrados (presentado, no aplica, hecho) no salen: marcarlos los quita del calendario", () => {
    const l = lines(feed([item({ state: "filed" }), item({ key: "x", id: "x", state: "not_applicable" }), item({ key: ENTITY, id: `custom-${ENTITY}`, kind: "custom", state: "done" }), item({ key: "349-2026-4", id: "349-2026-4", state: "overdue" })]));
    expect(l.filter((x) => x === "BEGIN:VEVENT")).toHaveLength(1);
    expect(l.some((x) => x.startsWith("UID:") && x.includes("349-2026-4"))).toBe(true);
  });

  it("un plazo propio lleva su título escapado y una descripción que dice que lo ha puesto la persona", () => {
    const c = feed([item({ kind: "custom", key: ENTITY, id: `custom-${ENTITY}`, model: null, period: null, title: "Renovar poder; ver, urgente", country: "DE", topic: "custom" })]);
    const l = lines(c);
    expect(l).toContain("SUMMARY:Renovar poder\\; ver\\, urgente");
    const d = l.find((x) => x.startsWith("DESCRIPTION:"))!;
    expect(d).toMatch(/Plazo propio|tu propio plazo|you added/i);
    expect(l).toContain(`UID:ecc-${ENTITY}-custom-${ENTITY}@asesoriafiscalecommerce.es`);
  });

  it("el nombre del calendario se escapa, se recorta y no admite saltos de línea", () => {
    const l = lines(feed([item()], { calendarName: "Acme\r\nBEGIN:VEVENT; S.L., " + "x".repeat(200) }));
    const name = l.find((x) => x.startsWith("X-WR-CALNAME:"))!;
    expect(name.length).toBeLessThan(130);
    expect(name).not.toContain("\r");
    expect(l.filter((x) => x === "BEGIN:VEVENT")).toHaveLength(1);
  });

  it("sin plazos abiertos el archivo sigue siendo un calendario válido y vacío", () => {
    const l = lines(feed([]));
    expect(l[0]).toBe("BEGIN:VCALENDAR");
    expect(l.filter((x) => x === "BEGIN:VEVENT")).toHaveLength(0);
    expect(l.at(-2)).toBe("END:VCALENDAR");
  });
});

describe("token del enlace", () => {
  it("el secreto tiene 256 bits en base64url (43 caracteres), distinto cada vez", () => {
    const a = generateFeedToken();
    const b = generateFeedToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(b);
  });
  it("el resumen es SHA-256 en hexadecimal y determinista; no contiene el secreto", () => {
    const t = "A".repeat(43);
    expect(hashFeedToken(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashFeedToken(t)).toBe(hashFeedToken(t));
    expect(hashFeedToken(t)).not.toBe(hashFeedToken("B".repeat(43)));
    expect(hashFeedToken(t)).not.toContain(t);
  });
  it("parseFeedPathToken: acepta el secreto con o sin .ics y rechaza todo lo demás", () => {
    const t = generateFeedToken();
    expect(parseFeedPathToken(t)).toBe(t);
    expect(parseFeedPathToken(`${t}.ics`)).toBe(t);
    expect(parseFeedPathToken(`${t}.ICS`)).toBe(t);
    for (const bad of ["", "corto", `${t}x`, t.slice(1), `${t}.txt`, `${t}.ics.ics`, `${t.slice(1)}!`, "../" + t.slice(3), `${t}/`, "a b"]) expect(parseFeedPathToken(bad), bad).toBeNull();
  });
  it("feedUrl: HTTPS del sitio, extensión .ics e idioma; sin barra doble", () => {
    const t = "T".repeat(43);
    expect(feedUrl("https://asesoriafiscalecommerce.es/", t, "es")).toBe(`https://asesoriafiscalecommerce.es/api/calendar/${t}.ics?lang=es`);
    expect(feedUrl("https://asesoriafiscalecommerce.es", t, "en")).toBe(`https://asesoriafiscalecommerce.es/api/calendar/${t}.ics?lang=en`);
  });
});

describe("el código fuente del calendario no lleva caracteres invisibles o bidi en crudo (auditoría D6, I1)", () => {
  // La clase se escribe con escapes: este fichero tampoco puede llevarlos en crudo. Mismos rangos que TITLE_FORBIDDEN sin los C0.
  const RAW = /[\u007F\u0085\u2028\u2029\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF0-\uFFF8\u{1BCA0}-\u{1BCA3}\u{1D173}-\u{1D17A}\u{E0000}-\u{E0FFF}]/u;
  const dirs = ["src/server/calendar", "src/server/cron/jobs"];
  const files = dirs.flatMap((d) => readdirSync(path.join(process.cwd(), d), { recursive: true }).map(String).filter((f) => f.endsWith(".ts") || f.endsWith(".tsx")).map((f) => path.join(d, f)));

  it("hay ficheros que revisar", () => {
    expect(files.length).toBeGreaterThan(5);
    expect(files).toContain(path.join("src/server/calendar", "ics.ts"));
  });

  it("ningún fichero de calendario ni de tareas lleva uno en el texto fuente (se escriben como escapes unicode)", () => {
    const offenders: string[] = [];
    for (const f of files) {
      const lines = readFileSync(path.join(process.cwd(), f), "utf8").split(/\r?\n/);
      lines.forEach((l, i) => {
        const m = RAW.exec(l);
        if (m) offenders.push(`${f}:${i + 1} U+${m[0].codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`);
      });
    }
    expect(offenders).toEqual([]);
  });

  it("la prueba detecta un invisible en crudo (no pasa en falso)", () => {
    expect(RAW.test(`const x = "a${String.fromCodePoint(0x202e)}b";`)).toBe(true);
    expect(RAW.test(String.raw`const x = "a\u202Eb";`)).toBe(false);
  });
});
