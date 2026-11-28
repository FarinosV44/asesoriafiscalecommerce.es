import { describe, expect, it } from "vitest";
import { emptyAnswers, evaluateAll, evaluateAudit, evaluateEPR, evaluateFiscal } from "@/rules/engine";

const ids = (fs: { id: string; level: string }[]) => Object.fromEntries(fs.map((f) => [f.id, f.level]));

describe("reglas fiscales", () => {
  it("vendedor español con stock en Alemania: registro alemán y transferencias", () => {
    const r = ids(evaluateFiscal({ ...emptyAnswers, markets: ["ES", "DE"], stockMarkets: ["ES", "DE"] }));
    expect(r["vat-DE"]).toBe("identified");
    expect(r["stock-transfers"]).toBe("identified");
  });
  it("umbral OSS: por encima obligación, por debajo posible", () => {
    expect(ids(evaluateFiscal({ ...emptyAnswers, markets: ["ES", "FR"], crossBorderB2C: "gt10k" })).oss).toBe("identified");
    expect(ids(evaluateFiscal({ ...emptyAnswers, markets: ["ES", "FR"], crossBorderB2C: "lt10k" })).oss).toBe("possible");
  });
  it("solo España: sin OSS ni transferencias", () => {
    const r = ids(evaluateFiscal(emptyAnswers));
    expect(r.oss).toBeUndefined();
    expect(r["stock-transfers"]).toBeUndefined();
  });
  it("empresa de fuera de la UE: revisión y posible representante en España", () => {
    const r = ids(evaluateFiscal({ ...emptyAnswers, establishment: "NON_EU", markets: ["ES"], stockMarkets: [] }));
    expect(r["non-eu-seller"]).toBe("review");
    expect(r["rep-es"]).toBe("possible");
  });
});

describe("reglas EPR", () => {
  it("Alemania y Francia identificadas; digital no aplica", () => {
    const r = ids(evaluateEPR({ ...emptyAnswers, markets: ["DE", "FR"] }));
    expect(r["pack-de"]).toBe("identified");
    expect(r["pack-fr"]).toBe("identified");
    expect(ids(evaluateEPR({ ...emptyAnswers, products: ["digital"] }))["epr-na"]).toBe("not_applicable");
  });
});

describe("auditoría", () => {
  it("no => identificada, sin respuesta => revisión", () => {
    const r = ids(evaluateAudit({ lssi: "no", privacy: "yes" }));
    expect(r["audit-lssi"]).toBe("identified");
    expect(r["audit-privacy"]).toBe("not_applicable");
    expect(r["audit-cookies"]).toBe("review");
  });
});

it("evaluateAll siempre devuelve hallazgos de las cuatro áreas", () => {
  const areas = new Set(evaluateAll({ ...emptyAnswers, channels: ["shopify"] }).map((f) => f.area));
  expect([...areas].sort()).toEqual(["epr", "fiscal", "juridico", "producto"]);
});
