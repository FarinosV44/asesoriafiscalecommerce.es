/**
 * Textos de «Plan y facturas» (src/content/platform/plan-copy.ts): los dos idiomas con la misma forma, sin «próximamente» (D-069), un
 * mensaje para cada código de error que escribe una acción, y los formatos de importe y fecha. La baja no es un botón principal.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { eur, longDate, megabytes, yearlySaving } from "@/components/app/plan/format";
import { CANCEL_REASONS } from "@/content/cancel-reasons";
import { planCopy, type PlanCopy } from "@/content/platform/plan-copy";
import { CONTROL_PRICE } from "@/content/plans";

const ROOT = path.resolve(import.meta.dirname, "../..");

/** Forma de un objeto de textos: claves anidadas; las funciones cuentan como texto (se llaman con argumentos de ejemplo). */
function shape(v: unknown): unknown {
  if (typeof v === "function") return "fn";
  if (typeof v === "string") return "str";
  return Object.fromEntries(Object.entries(v as object).map(([k, x]) => [k, shape(x)]));
}
function strings(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") out.push(v);
  else if (typeof v === "function") out.push(String((v as (...a: string[]) => string)("A", "B")));
  else if (v && typeof v === "object") for (const x of Object.values(v)) strings(x, out);
  return out;
}

describe("plan-copy", () => {
  const en = planCopy("en");
  const es = planCopy("es");

  it("inglés y español tienen exactamente las mismas claves", () => {
    expect(shape(es)).toEqual(shape(en));
  });
  it("ningún texto está vacío ni repetido tal cual entre idiomas donde debe traducirse (los títulos de la pantalla difieren)", () => {
    for (const s of [...strings(en), ...strings(es)]) expect(s.trim().length).toBeGreaterThan(0);
    expect(en.title).not.toBe(es.title);
    expect(en.cancel.open).not.toBe(es.cancel.open);
  });
  it("sin marcas de «próximamente» ni de apertura futura (D-069), sin urgencia ni culpa en la baja", () => {
    for (const s of [...strings(en), ...strings(es)]) {
      expect(s, s).not.toMatch(/pr[óo]ximamente|coming soon|cuando abramos|when we open|when the platform launches|en preparaci[óo]n|launching soon/i);
      expect(s, s).not.toMatch(/last chance|[úu]ltima oportunidad|act now|solo hoy|only today|are you sure you want to leave|seguro que quieres irte/i);
    }
  });
  it("cada motivo de baja tiene texto en los dos idiomas y la lista del flujo es la de la base de datos", () => {
    for (const r of CANCEL_REASONS) {
      expect(en.cancel.reasons[r]).toBeTruthy();
      expect(es.cancel.reasons[r]).toBeTruthy();
    }
    expect(Object.keys(en.cancel.reasons).sort()).toEqual([...CANCEL_REASONS].sort());
    const sql = readFileSync(path.join(ROOT, "supabase/migrations/20261205140000_subscription_events.sql"), "utf8");
    const listed = [...sql.match(/reason in \(([^)]*)\)/)![1]!.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    expect(listed.sort()).toEqual([...CANCEL_REASONS].sort());
  });
  it("cada código de ?error= y ?r= que escriben las acciones tiene su mensaje (y ninguno sobra sin motivo)", () => {
    const src = readFileSync(path.join(ROOT, "src/server/billing/actions.ts"), "utf8");
    const planPart = src.slice(src.indexOf("export async function startCheckout"), src.indexOf("export async function startServiceCheckout"));
    const literal = [...planPart.matchAll(/\$\{PLAN\}\?error=([a-z_0-9-]+)/g)].map((m) => m[1]!).filter((c) => !c.endsWith("-"));
    // Códigos que la acción compone con un valor de error (SubscriptionError.code, `change-${code}`).
    const dynamic = ["not_subscribed", "not_cancellable", "staff_scheduled", "change-cancelling", "change-not_subscribed", "change-same", "change-price", "change-preview", "change-unavailable"];
    for (const code of new Set([...literal, ...dynamic])) {
      expect(en.errors[code], `en: ${code}`).toBeTruthy();
      expect(es.errors[code], `es: ${code}`).toBeTruthy();
    }
    for (const r of ["cancelled", "reactivated", "changed"]) expect(planPart + src).toContain(`?r=${r}`);
    for (const code of ["amount_changed", "expired", "payment_failed"]) {
      expect(en.change.errors[code]).toBeTruthy();
      expect(es.change.errors[code]).toBeTruthy();
    }
  });
  it("cada problema que puede devolver la vista previa del cambio tiene mensaje", () => {
    for (const code of ["cancelling", "not_subscribed", "same", "yearly_only", "price", "preview", "unavailable", "rate"]) {
      expect(en.change.problems[code], code).toBeTruthy();
      expect(es.change.problems[code], code).toBeTruthy();
    }
  });
  it("las funciones con argumentos escriben fechas e importes tal cual", () => {
    expect(en.results.cancelled("14 January 2027")).toContain("14 January 2027");
    expect(es.cancel.accessUntil("14 de enero de 2027")).toBe("Tu plan sigue activo hasta el 14 de enero de 2027.");
    expect(en.cancel.accessUntil("14 January 2027")).toBe("Your plan stays active until 14 January 2027.");
  });
});

describe("format", () => {
  it("importes en euros: sin decimales si son redondos, con separador de miles, según el idioma", () => {
    expect(eur(2900, "en").replace(/\s/g, "")).toBe("€29");
    expect(eur(29000, "en").replace(/\s/g, "")).toBe("€290");
    expect(eur(29000, "es").replace(/\s/g, " ")).toMatch(/^290 €$/);
    expect(eur(35090, "es").replace(/\s/g, " ")).toBe("350,90 €");
    expect(eur(123456, "es").replace(/\s/g, " ")).toBe("1.234,56 €");
    expect(eur(0, "es").replace(/\s/g, " ")).toBe("0 €");
  });
  it("fechas largas en el idioma de la persona y hora de Madrid (la medianoche UTC de fin de año ya es el día siguiente en España)", () => {
    expect(longDate("2027-01-14T10:00:00Z", "en")).toBe("14 January 2027");
    expect(longDate("2027-01-14T10:00:00Z", "es")).toBe("14 de enero de 2027");
    expect(longDate("2026-12-31T23:30:00Z", "en")).toBe("1 January 2027");
    expect(longDate("no es una fecha", "en")).toBe("no es una fecha");
  });
  it("almacenamiento en MB o GB y ahorro anual de Control (58 €)", () => {
    expect(megabytes(100, "en")).toBe("100 MB");
    expect(megabytes(2048, "en")).toBe("2 GB");
    expect(megabytes(0.4, "es")).toBe("0,4 MB");
    expect(yearlySaving(CONTROL_PRICE.monthly, CONTROL_PRICE.yearly)).toBe(5800);
  });
});

describe("tipo", () => {
  it("planCopy devuelve el inglés por defecto para cualquier otro idioma", () => {
    const x = planCopy("fr" as never) as PlanCopy;
    expect(x.title).toBe("Plan and invoices");
  });
});
