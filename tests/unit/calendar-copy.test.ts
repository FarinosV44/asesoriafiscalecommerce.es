import { describe, expect, it } from "vitest";
import { ALERT_TOPICS, calendarCopy, REMINDER_DAYS } from "@/content/platform/calendar-copy";

/** Recorre el objeto de textos: cadenas y funciones (se llaman con argumentos de ejemplo). */
function strings(node: unknown, path = "", out: Array<[string, string]> = []): Array<[string, string]> {
  if (typeof node === "string") out.push([path, node]);
  else if (typeof node === "function") {
    out.push([`${path}()`, String((node as (...a: unknown[]) => unknown)("Model 349", "4Q 2026"))]);
    out.push([`${path}(1)`, String((node as (...a: unknown[]) => unknown)(1, "Acme"))]);
    out.push([`${path}(5)`, String((node as (...a: unknown[]) => unknown)(5, "Acme"))]);
  } else if (Array.isArray(node)) node.forEach((x, i) => strings(x, `${path}[${i}]`, out));
  else if (node && typeof node === "object") for (const [k, v] of Object.entries(node)) strings(v, path ? `${path}.${k}` : k, out);
  return out;
}

describe("textos del calendario (D-066: inglés primero, español de España)", () => {
  const en = calendarCopy("en");
  const es = calendarCopy("es");

  it("los dos idiomas tienen exactamente las mismas claves", () => {
    expect(strings(es).map(([p]) => p)).toEqual(strings(en).map(([p]) => p));
  });

  it("ningún texto está vacío, ni lleva marcas de «próximamente», emojis ni restos de plantilla", () => {
    for (const [lang, c] of [["en", en], ["es", es]] as const) {
      for (const [path, s] of strings(c)) {
        expect(s.trim().length, `${lang} ${path}`).toBeGreaterThan(0);
        expect(s, `${lang} ${path}`).not.toMatch(/pr[oó]ximamente|coming soon|lorem|undefined|\[object|NaN|\{\w+\}/i);
        expect(s, `${lang} ${path}`).not.toMatch(/\p{Extended_Pictographic}/u);
      }
    }
  });

  it("el español está traducido, no copiado: la mayoría de los textos difieren del inglés", () => {
    const a = strings(en);
    const b = new Map(strings(es));
    const same = a.filter(([p, s]) => b.get(p) === s && /[a-z]{4,}/i.test(s));
    expect(same.length / a.length).toBeLessThan(0.1);
  });

  it("la semana empieza en lunes y tiene siete días; los temas y los días de antelación coinciden con la base de datos", () => {
    expect(en.month.weekdays).toHaveLength(7);
    expect(es.month.weekdays).toHaveLength(7);
    expect(es.month.weekdays[0]).toBe("Lun");
    expect(Object.keys(en.reminders.topics).sort()).toEqual([...ALERT_TOPICS].sort());
    expect(Object.keys(es.reminders.topics).sort()).toEqual([...ALERT_TOPICS].sort());
    expect([...REMINDER_DAYS]).toEqual([0, 1, 3, 7, 14, 30]);
    for (const d of REMINDER_DAYS) expect(d).toBeLessThanOrEqual(60);
  });

  it("no promete más de lo que hace: nada de «presentamos», «garantizamos» ni «asesoramiento» afirmativo", () => {
    for (const [path, s] of strings(en)) expect(s, path).not.toMatch(/we (file|submit)|guarantee|we will file/i);
    for (const [path, s] of strings(es)) expect(s, path).not.toMatch(/presentamos|garantizamos|presentaremos/i);
  });

  it("los textos del correo y del archivo .ics dicen que es una estimación", () => {
    expect(en.email.note).toMatch(/estimate/i);
    expect(es.email.note).toMatch(/estimaci/i);
    expect(en.ics.estimate).toMatch(/estimate/i);
    expect(es.ics.estimate).toMatch(/estimaci/i);
  });
});
