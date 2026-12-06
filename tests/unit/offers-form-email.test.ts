/**
 * Formulario de ofertas del backoffice (lectura y validación puras), correo `offer_sent`, topes por administrador, etiquetas cerradas
 * y el envío del correo con sus claves de idempotencia. Sin base de datos ni red.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { emptyOfferForm, type OfferFormValues } from "@/lib/offers/form-values";
import { readOfferForm, parseOfferForm } from "@/server/admin/offers-form";
import { OFFER_FORM_ERRORS, OFFER_NOTICES, STATUS_HELP, STATUS_LABEL, STATUS_TONE, INTERVAL_LABEL, isOfferInterval, isOfferStatus } from "@/server/offers/labels";
import { renderOfferEmail } from "@/server/offers/offer-email";
import { offerDedupeKey, OFFER_EMAIL_DAILY_MAX } from "@/server/offers/offer-send";
import { OFFER_LIMITS, OFFER_WINDOW_MS, offerLimited } from "@/server/offers/rate-limits";
import { OFFER_INTERVALS, OFFER_STATUSES } from "@/server/offers/schema";

const valid = (extra: Partial<OfferFormValues> = {}): OfferFormValues => ({
  ...emptyOfferForm(),
  recipient_email: "ana@acme.test",
  title: "Representación fiscal",
  billing_interval: "one_off",
  validity_days: "30",
  items: [{ description: "Alta", quantity: "2", price: "1.234,50" }],
  ...extra,
});
const bad = (extra: Partial<OfferFormValues>, recurringOpen = false) => {
  const r = parseOfferForm(valid(extra), { recurringOpen });
  return r.ok ? "ok" : r.error;
};

describe("parseOfferForm", () => {
  it("convierte euros a céntimos enteros sin coma flotante y arma la entrada del servicio", () => {
    const r = parseOfferForm(valid(), { recurringOpen: false });
    expect(r.ok && r.input).toMatchObject({ recipient_email: "ana@acme.test", title: "Representación fiscal", billing_interval: "one_off", validity_days: 30, items: [{ description: "Alta", quantity: 2, unit_amount_cents: 123_450 }] });
  });

  it("acepta 0,1 + 0,2 sin error de redondeo y descarta filas totalmente vacías", () => {
    const r = parseOfferForm(valid({ items: [{ description: "a", quantity: "1", price: "0,10" }, { description: "b", quantity: "1", price: "0,20" }, { description: "", quantity: "1", price: "" }] }), { recurringOpen: false });
    expect(r.ok && r.input.items.map((i) => i.unit_amount_cents)).toEqual([10, 20]);
  });

  it("cada fallo es una clave cerrada con texto en OFFER_FORM_ERRORS", () => {
    const cases: [Partial<OfferFormValues>, string][] = [
      [{ recipient_email: "" }, "correo"],
      [{ recipient_email: "no-es-correo" }, "correo"],
      [{ recipient_name: "x".repeat(121) }, "nombre"],
      [{ title: "  " }, "titulo"],
      [{ title: "x".repeat(201) }, "titulo"],
      [{ items: [] }, "partidas"],
      [{ items: [{ description: "", quantity: "1", price: "" }] }, "partidas"],
      [{ items: [{ description: "", quantity: "1", price: "10" }] }, "descripcion"],
      [{ items: [{ description: "a", quantity: "0", price: "10" }] }, "cantidad"],
      [{ items: [{ description: "a", quantity: "101", price: "10" }] }, "cantidad"],
      [{ items: [{ description: "a", quantity: "1,5", price: "10" }] }, "cantidad"],
      [{ items: [{ description: "a", quantity: "1", price: "0" }] }, "importe"],
      [{ items: [{ description: "a", quantity: "1", price: "abc" }] }, "importe"],
      [{ items: [{ description: "a", quantity: "1", price: "1,234" }] }, "importe"],
      [{ items: [{ description: "a", quantity: "1", price: "1000000" }] }, "importe"],
      [{ items: [{ description: "a", quantity: "100", price: "999999" }, { description: "b", quantity: "100", price: "999999" }] }, "total"],
      [{ billing_interval: "week" }, "periodicidad"],
      [{ billing_interval: "month" }, "recurrente-bloqueado"],
      [{ grants_plan: "pro" }, "plan"],
      [{ limits: { ...emptyOfferForm().limits, seats: "3" } }, "limites"],
      [{ engagement_template: "Con Espacios" }, "plantilla"],
      [{ conditions: "x".repeat(8001) }, "condiciones"],
      [{ validity_days: "0" }, "vigencia"],
      [{ validity_days: "91" }, "vigencia"],
      [{ validity_days: "3,5" }, "vigencia"],
    ];
    for (const [extra, key] of cases) {
      const got = bad(extra);
      expect(got, JSON.stringify(extra)).toBe(key);
      expect(OFFER_FORM_ERRORS).toHaveProperty(key);
    }
  });

  it("las cuotas recurrentes solo pasan con la puerta abierta", () => {
    expect(bad({ billing_interval: "month" }, true)).toBe("ok");
    expect(bad({ billing_interval: "year" }, false)).toBe("recurrente-bloqueado");
  });

  it("los errores de una partida dicen QUÉ partida (índice en el formulario, contando también las filas vacías que se descartan)", () => {
    const items = [
      { description: "ok", quantity: "1", price: "10" },
      { description: "", quantity: "1", price: "" }, // vacía: se descarta, pero cuenta como fila 2
      { description: "mala", quantity: "1", price: "abc" },
    ];
    expect(parseOfferForm(valid({ items }), { recurringOpen: false })).toEqual({ ok: false, error: "importe", row: 2 });
    expect(parseOfferForm(valid({ items: [{ description: "", quantity: "1", price: "5" }] }), { recurringOpen: false })).toEqual({ ok: false, error: "descripcion", row: 0 });
    expect(parseOfferForm(valid({ items: [{ description: "a", quantity: "0", price: "5" }, { description: "b", quantity: "1", price: "5" }] }), { recurringOpen: false })).toEqual({ ok: false, error: "cantidad", row: 0 });
    // un error que no es de una partida no lleva fila
    expect(parseOfferForm(valid({ title: "" }), { recurringOpen: false })).toEqual({ ok: false, error: "titulo" });
  });

  it("el plan Empresa admite límites propios; un valor inválido es «limites»", () => {
    const l = emptyOfferForm().limits;
    const ok = parseOfferForm(valid({ grants_plan: "empresa", limits: { ...l, seats: "5", entities: "sin", apiPrivate: "on" } }), { recurringOpen: false });
    expect(ok.ok && ok.input.plan_limits).toMatchObject({ seats: 5, entities: null, apiPrivate: true });
    expect(bad({ grants_plan: "empresa", limits: { ...l, seats: "-1" } })).toBe("limites");
    expect(bad({ grants_plan: "empresa", limits: { ...l, apiPrivate: "quizá" } })).toBe("limites");
  });
});

describe("readOfferForm", () => {
  it("acota todo lo que viene del navegador y no confía en tipos", () => {
    const f = new FormData();
    f.set("recipient_email", "e".repeat(5000));
    f.set("conditions", "c".repeat(20_000));
    f.set("title", new Blob(["x"]) as unknown as string); // un fichero no es texto
    for (let i = 0; i < 200; i++) {
      f.append("item_description", "d");
      f.append("item_quantity", "1");
      f.append("item_price", "1");
    }
    const v = readOfferForm(f);
    expect(v.recipient_email.length).toBe(400);
    expect(v.conditions.length).toBe(8_200);
    expect(v.title).toBe("");
    expect(v.items.length).toBeLessThanOrEqual(40);
    // el exceso se rechaza, no se ignora en silencio
    expect(parseOfferForm({ ...valid(), items: v.items }, { recurringOpen: false })).toEqual({ ok: false, error: "partidas" });
  });
});

describe("renderOfferEmail", () => {
  const input = { reference: "ECC-O-2026-0007", title: "Alta <b>IVA</b>", recipientName: "Ana\r\nBcc: x@y.z", amountCents: 123_450, billingInterval: "one_off" as const, expiresAt: new Date("2026-12-31T12:00:00Z"), url: "https://example.test/oferta/TOKENTOKEN/" };

  it("español: asunto fijo, importe sin IVA con formato, enlace, y sin inyección ni HTML del personal", () => {
    const m = renderOfferEmail(input, { lang: "es" });
    expect(m.subject).toMatch(/^Propuesta ECC-O-2026-0007 de /);
    expect(m.subject).not.toMatch(/[\r\n]/);
    expect(m.html).toContain("https://example.test/oferta/TOKENTOKEN/");
    expect(m.text).toContain("https://example.test/oferta/TOKENTOKEN/");
    expect(m.text).toContain("1.234,50 €");
    expect(m.text).toMatch(/sin IVA/i);
    expect(m.html).not.toContain("<b>IVA</b>");
    expect(m.text.split("\n")).toContain("Hola Ana Bcc: x (at) y.z:"); // una sola línea: el salto no abre otra línea y la arroba no forma un correo
    expect(m.html).not.toContain("ana@");
  });

  it("inglés: formato €1,234.50, asunto en inglés y texto en inglés", () => {
    const m = renderOfferEmail({ ...input, billingInterval: "month" }, { lang: "en" });
    expect(m.subject).toMatch(/^Proposal ECC-O-2026-0007 from /);
    expect(m.text).toContain("€1,234.50");
    expect(m.text).toContain("Monthly fee");
    expect(m.text).toMatch(/excl\. VAT/);
  });

  it("un idioma desconocido cae a español y una referencia rara no entra en el asunto", () => {
    const m = renderOfferEmail({ ...input, reference: "ECC<script>1" }, { lang: "xx" as never });
    expect(m.subject).toMatch(/^Propuesta ECCscript1 de /);
    expect(m.subject).not.toContain("<");
  });
});

describe("offerDedupeKey y topes", () => {
  it("la clave depende del envío (otra caducidad, otra clave) y solo lleva el id y alfanuméricos", () => {
    const a = offerDedupeKey("e1000000-0000-4000-8000-000000000001", "2026-12-31T12:00:00.000Z");
    const b = offerDedupeKey("e1000000-0000-4000-8000-000000000001", "2027-01-05T12:00:00.000Z");
    expect(a).not.toBe(b);
    expect(a).toMatch(/^offer_sent:e1000000-0000-4000-8000-000000000001:[A-Za-z0-9]+$/);
    expect(OFFER_EMAIL_DAILY_MAX).toBe(30);
  });

  it("el tope por administrador se agota, es por acción y por persona, y la ventana lo libera", () => {
    const now = 1_000_000;
    const admin = "e1000000-0000-4000-8000-0000000000aa";
    for (let i = 0; i < OFFER_LIMITS.send; i++) expect(offerLimited("send", admin, now)).toBe(false);
    expect(offerLimited("send", admin, now)).toBe(true);
    expect(offerLimited("write", admin, now)).toBe(false);
    expect(offerLimited("send", "e1000000-0000-4000-8000-0000000000bb", now)).toBe(false);
    expect(offerLimited("send", admin, now + OFFER_WINDOW_MS + 1)).toBe(false);
  });
});

describe("etiquetas cerradas", () => {
  it("todo estado y periodicidad tiene etiqueta, tono y ayuda; los avisos tienen texto y tono", () => {
    for (const s of OFFER_STATUSES) {
      expect(STATUS_LABEL[s], s).toBeTruthy();
      expect(STATUS_TONE[s], s).toBeTruthy();
      expect(STATUS_HELP[s], s).toBeTruthy();
      expect(isOfferStatus(s)).toBe(true);
    }
    for (const i of OFFER_INTERVALS) {
      expect(INTERVAL_LABEL[i]).toBeTruthy();
      expect(isOfferInterval(i)).toBe(true);
    }
    expect(isOfferStatus("hacked")).toBe(false);
    expect(isOfferInterval(undefined)).toBe(false);
    for (const [k, v] of Object.entries(OFFER_NOTICES)) {
      expect(v.text.length, k).toBeGreaterThan(10);
      expect(v.tone, k).toMatch(/^(ok|error|warning|info)$/);
    }
  });
});
