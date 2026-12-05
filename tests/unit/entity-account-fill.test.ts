import { describe, expect, it } from "vitest";
import { accountFillPlan, createEntityCore, type CreateEntityDeps } from "@/server/app/entity-core";

const NEW = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const company = { name: "New Co", country: "FR", vat: "FR12345" as string | null };
const blank = { company_name: null, country_of_establishment: null, vat_number: null, full_name: null, onboarding_step: "start" };

describe("accountFillPlan: la cuenta solo se completa donde falta", () => {
  it("cuenta vacía: rellena empresa, país y NIF-IVA, y cierra la incorporación; cada campo escrito exige que siga vacío", () => {
    expect(accountFillPlan(blank, company)).toEqual({
      patch: { company_name: "New Co", country_of_establishment: "FR", vat_number: "FR12345", onboarding_step: "done" },
      onlyIfNull: ["company_name", "country_of_establishment", "vat_number"],
    });
  });
  it("sin NIF-IVA en la empresa no escribe vat_number (ni 'null' ni 'undefined')", () => {
    const plan = accountFillPlan(blank, { ...company, vat: null });
    expect(plan?.patch).toEqual({ company_name: "New Co", country_of_establishment: "FR", onboarding_step: "done" });
    expect(plan?.onlyIfNull).toEqual(["company_name", "country_of_establishment"]);
  });
  it("con la empresa ya escrita, nunca la sobrescribe: solo añade el país que falta", () => {
    const plan = accountFillPlan({ ...blank, company_name: "Acme Ltd", vat_number: "GB1" }, company);
    expect(plan).toEqual({ patch: { country_of_establishment: "FR", onboarding_step: "done" }, onlyIfNull: ["country_of_establishment"] });
  });
  it("cuenta completa o sin fila: nada que hacer", () => {
    expect(accountFillPlan({ ...blank, company_name: "Acme", country_of_establishment: "GB" }, company)).toBeNull();
    expect(accountFillPlan(null, company)).toBeNull();
  });
});

describe("createEntityCore devuelve la empresa validada para completar la cuenta", () => {
  const deps = (): CreateEntityDeps => ({
    lang: "en",
    signedIn: true,
    allow: () => true,
    create: async () => ({ id: NEW, error: null }),
    saveProfile: async () => ({ error: null, data: [{ id: NEW }] }),
    now: () => new Date("2026-12-05T10:00:00Z"),
  });
  it("sin vatNumber en la entrada (POST directo) o con null: vat es null, nunca texto", async () => {
    const a = await createEntityCore(deps(), { legalName: "New Co", country: "FR", profile: null });
    expect(a).toMatchObject({ ok: true, account: { name: "New Co", country: "FR", vat: null } });
    const b = await createEntityCore(deps(), { legalName: "New Co", country: "FR", vatNumber: null, profile: null });
    expect(b).toMatchObject({ ok: true, account: { vat: null } });
  });
  it("normaliza igual que lo que se guarda en la empresa", async () => {
    const r = await createEntityCore(deps(), { legalName: "  New Co ", country: "FR", vatNumber: "fr 12 345", profile: null });
    expect(r).toMatchObject({ ok: true, account: { name: "New Co", country: "FR", vat: "FR12345" } });
  });
});
