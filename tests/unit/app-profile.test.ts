import { describe, expect, it, vi } from "vitest";
import { ONBOARDING_DONE, ONBOARDING_PATH, PROFILE_COLUMNS, isProfileComplete, loadProfile, markOnboardingDone, onboardingUrl, saveCompanyProfileCore, type SaveProfileDeps } from "@/server/app/profile";
import { formatInstant, signInMethods } from "@/server/app/security-view";

describe("isProfileComplete / onboardingUrl", () => {
  it("completo = empresa y país; el NIF-IVA y el nombre son opcionales", () => {
    expect(isProfileComplete({ company_name: "Acme", country_of_establishment: "KR" })).toBe(true);
    expect(isProfileComplete({ company_name: "Acme", country_of_establishment: null })).toBe(false);
    expect(isProfileComplete({ company_name: null, country_of_establishment: "KR" })).toBe(false);
    expect(isProfileComplete({ company_name: "   ", country_of_establishment: "KR" })).toBe(false);
    expect(isProfileComplete(null)).toBe(false);
    expect(isProfileComplete(undefined)).toBe(false);
  });
  it("la bienvenida lleva el destino salvo el de por defecto, codificado", () => {
    expect(onboardingUrl("/app/")).toBe(ONBOARDING_PATH);
    expect(onboardingUrl(ONBOARDING_PATH)).toBe(ONBOARDING_PATH);
    expect(onboardingUrl("/app/ajustes/")).toBe("/app/bienvenida/?next=%2Fapp%2Fajustes%2F");
  });
  it("coincide con el contrato de U4: la incorporación terminada es onboarding_step = done", () => {
    expect(ONBOARDING_DONE).toBe("done");
    expect(PROFILE_COLUMNS.split(",")).toContain("onboarding_step");
  });
});

describe("loadProfile", () => {
  it("lee las columnas del perfil del titular", async () => {
    const select = vi.fn(() => ({ eq: vi.fn(() => ({ maybeSingle: async () => ({ data: { company_name: "Acme" } }) })) }));
    const client = { from: vi.fn(() => ({ select })) };
    expect(await loadProfile(client, "u1")).toEqual({ company_name: "Acme" });
    expect(client.from).toHaveBeenCalledWith("profiles");
    expect(select).toHaveBeenCalledWith(PROFILE_COLUMNS);
  });
  it("sin fila devuelve null", async () => {
    const client = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) };
    expect(await loadProfile(client, "u1")).toBeNull();
  });
});

describe("markOnboardingDone", () => {
  it("escribe solo onboarding_step en la fila del titular", async () => {
    const eq = vi.fn(async () => ({ error: null }));
    const update = vi.fn(() => ({ eq }));
    expect(await markOnboardingDone({ from: () => ({ update }) }, "u1")).toBe(true);
    expect(update).toHaveBeenCalledWith({ onboarding_step: "done" });
    expect(eq).toHaveBeenCalledWith("id", "u1");
  });
  it("un error de la base o una excepción no la rompen", async () => {
    expect(await markOnboardingDone({ from: () => ({ update: () => ({ eq: async () => ({ error: { message: "rls" } }) }) }) }, "u1")).toBe(false);
    expect(
      await markOnboardingDone(
        {
          from: () => ({
            update: () => ({
              eq: () => {
                throw new Error("red");
              },
            }),
          }),
        },
        "u1",
      ),
    ).toBe(false);
  });
});

function deps(over: Partial<SaveProfileDeps> = {}) {
  const update = vi.fn(async (_p: Record<string, string | null>) => ({ error: null as unknown, data: [{ id: "u1" }] as unknown[] | null }));
  const d: SaveProfileDeps = { lang: "en", signedIn: true, allow: () => true, update, ...over };
  return { d, update };
}
const good = { companyName: "  Acme Co.  ", country: "KR", vatNumber: "kr 123-45-67890", fullName: " Min-jun Kim " };

describe("saveCompanyProfileCore", () => {
  it("valida, normaliza y guarda: empresa recortada, NIF-IVA normalizado, nombre recortado y la incorporación cerrada", async () => {
    const { d, update } = deps();
    expect(await saveCompanyProfileCore(d, good)).toEqual({ ok: true });
    expect(update).toHaveBeenCalledWith({ company_name: "Acme Co.", country_of_establishment: "KR", vat_number: "KR1234567890", full_name: "Min-jun Kim", onboarding_step: "done" });
  });
  it("NIF-IVA y nombre vacíos se guardan como null (se pueden borrar)", async () => {
    const { d, update } = deps();
    await saveCompanyProfileCore(d, { companyName: "Acme", country: "DE", vatNumber: "", fullName: "" });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ vat_number: null, full_name: null }));
    await saveCompanyProfileCore(d, { companyName: "Acme", country: "DE" });
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ vat_number: null, full_name: null }));
  });
  it("sin sesión verificada no escribe y pide volver a entrar", async () => {
    const { d, update } = deps({ signedIn: false });
    const r = await saveCompanyProfileCore(d, good);
    expect(r).toEqual({ ok: false, message: expect.stringContaining("Sign in again") });
    expect(update).not.toHaveBeenCalled();
  });
  it("el límite por titular corta antes de validar o escribir", async () => {
    const { d, update } = deps({ allow: () => false });
    const r = await saveCompanyProfileCore(d, good);
    expect(r).toEqual({ ok: false, message: expect.stringContaining("Too many") });
    expect(update).not.toHaveBeenCalled();
  });
  it("vuelve a validar en el servidor: empresa, país y NIF-IVA, con el campo y el mensaje del idioma", async () => {
    const { d, update } = deps();
    expect(await saveCompanyProfileCore(d, { ...good, companyName: " " })).toMatchObject({ ok: false, field: "company", message: "Enter your company name." });
    expect(await saveCompanyProfileCore(d, { ...good, companyName: "x".repeat(161) })).toMatchObject({ ok: false, field: "company" });
    expect(await saveCompanyProfileCore(d, { ...good, country: "" })).toMatchObject({ ok: false, field: "country" });
    expect(await saveCompanyProfileCore(d, { ...good, country: "ZZ" })).toMatchObject({ ok: false, field: "country", message: "Choose a country from the list." });
    expect(await saveCompanyProfileCore(d, { ...good, vatNumber: "###" })).toMatchObject({ ok: false, field: "vat" });
    expect(await saveCompanyProfileCore(deps({ lang: "es" }).d, { ...good, country: "ZZ" })).toMatchObject({ ok: false, field: "country", message: "Elige un país de la lista." });
    expect(update).not.toHaveBeenCalled();
  });
  it("tipos inesperados del navegador no pasan (objeto, número, nombre demasiado largo)", async () => {
    const { d, update } = deps();
    for (const raw of [null, undefined, "x", 3, [], { companyName: 5, country: "KR" }, { companyName: "A", country: ["KR"] }, { companyName: "A", country: "KR", vatNumber: 7 }]) {
      expect((await saveCompanyProfileCore(d, raw)).ok).toBe(false);
    }
    expect(await saveCompanyProfileCore(d, { ...good, fullName: "n".repeat(121) })).toMatchObject({ ok: false, field: "name" });
    expect(await saveCompanyProfileCore(d, { ...good, fullName: 12 })).toMatchObject({ ok: false, field: "name" });
    expect(update).not.toHaveBeenCalled();
  });
  it("una actualización que no toca ninguna fila (sin perfil, o RLS que la oculta) no es un guardado", async () => {
    const expected = { ok: false, message: "We could not complete that. Please try again." };
    expect(await saveCompanyProfileCore(deps({ update: async () => ({ error: null, data: [] }) }).d, good)).toEqual(expected);
    expect(await saveCompanyProfileCore(deps({ update: async () => ({ error: null, data: null }) }).d, good)).toEqual(expected);
    expect(await saveCompanyProfileCore(deps({ update: async () => ({ error: null }) }).d, good)).toEqual(expected);
  });
  it("un error de la base o una excepción dan un mensaje genérico, sin filtrar el original", async () => {
    const e1 = await saveCompanyProfileCore(deps({ update: async () => ({ error: { message: "new row violates row-level security policy" } }) }).d, good);
    expect(e1).toEqual({ ok: false, message: "We could not complete that. Please try again." });
    const e2 = await saveCompanyProfileCore(
      deps({
        update: async () => {
          throw new Error("ECONNRESET secreto");
        },
      }).d,
      good,
    );
    expect(e2).toEqual({ ok: false, message: "We could not complete that. Please try again." });
  });
  it("no escribe ninguna columna que no sea de empresa o incorporación (la fila y el id salen de la sesión)", async () => {
    const { d, update } = deps();
    await saveCompanyProfileCore(d, { ...good, id: "otro", privacy_accepted_at: "2020-01-01", marketing_consent_at: "x" });
    const patch = update.mock.calls[0]![0];
    expect(Object.keys(patch).sort()).toEqual(["company_name", "country_of_establishment", "full_name", "onboarding_step", "vat_number"]);
  });
});

describe("pestaña Seguridad: datos del usuario de Auth", () => {
  it("signInMethods reduce los proveedores a correo, Google u otro, sin repetir", () => {
    expect(signInMethods({ provider: "email", providers: ["email", "google"] })).toEqual(["email", "google"]);
    expect(signInMethods({ provider: "google" })).toEqual(["google"]);
    expect(signInMethods({ providers: ["github", "azure", "email"] })).toEqual(["other", "email"]);
    expect(signInMethods({})).toEqual([]);
    expect(signInMethods(undefined)).toEqual([]);
  });
  it("formatInstant da fecha y hora UTC en el idioma, o null si falta o no es fecha", () => {
    const en = formatInstant("2026-12-05T14:30:00Z", "en")!;
    const es = formatInstant("2026-12-05T14:30:00Z", "es")!;
    expect(en).toContain("2026");
    expect(en).toContain("UTC");
    expect(es).toContain("2026");
    expect(es).toContain("UTC");
    expect(en).not.toBe(es);
    expect(formatInstant(undefined, "en")).toBeNull();
    expect(formatInstant("", "en")).toBeNull();
    expect(formatInstant("no es una fecha", "es")).toBeNull();
  });
});
