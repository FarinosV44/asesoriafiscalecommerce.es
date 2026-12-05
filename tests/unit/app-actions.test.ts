import { beforeEach, describe, expect, it, vi } from "vitest";

class Redirect extends Error {
  constructor(readonly to: string) {
    super(`redirect:${to}`);
  }
}
const h = vi.hoisted(() => ({
  session: null as null | { supabase: Record<string, unknown>; user: Record<string, unknown> },
  lang: "en" as "en" | "es",
  updates: [] as Array<{ patch: unknown; id: string }>,
  updateError: null as unknown,
  allowProfile: true,
  allowSecurity: true,
  mfaCalls: [] as Array<{ op: string; arg: unknown }>,
  mfaError: null as null | string,
  mailed: [] as string[],
  revalidated: [] as unknown[],
  signOutArgs: [] as unknown[],
}));

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Redirect(to);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: (...a: unknown[]) => void h.revalidated.push(a) }));
vi.mock("@/lib/platform-i18n", () => ({ platformLang: async () => h.lang }));
vi.mock("@/lib/supabase/server", () => ({
  createSessionClient: async () => ({ auth: { signOut: async (a: unknown) => void h.signOutArgs.push(a) } }),
}));
vi.mock("@/server/app/guard", () => ({ verifiedSession: async () => h.session }));
vi.mock("@/server/auth/limiters", () => ({ allowProfileUpdate: () => h.allowProfile, allowAccountSecurity: () => h.allowSecurity }));
vi.mock("@/server/email/account-emails", () => ({ queueMfaDisabledEmail: (_u: unknown, id: string) => void h.mailed.push(id) }));

const { saveCompanyProfile, signOutEverywhere } = await import("@/app/(plataforma)/app/actions");
const { disableTwoFactor } = await import("@/app/(plataforma)/app/(shell)/seguridad/actions");

const FACTOR = "11111111-2222-4333-8444-555555555555";
const OTHER = "99999999-2222-4333-8444-555555555555";

function session(factors: unknown[] = []) {
  const mfa = {
    challengeAndVerify: async (p: unknown) => {
      h.mfaCalls.push({ op: "verify", arg: p });
      return { error: h.mfaError ? { message: h.mfaError } : null };
    },
    unenroll: async (p: unknown) => {
      h.mfaCalls.push({ op: "unenroll", arg: p });
      return { error: null };
    },
  };
  return {
    supabase: {
      auth: { mfa },
      from: () => ({
        update: (patch: unknown) => ({
          eq: async (_c: string, id: string) => {
            h.updates.push({ patch, id });
            return { error: h.updateError };
          },
        }),
      }),
    },
    user: { id: "u1", factors },
  };
}

beforeEach(() => {
  Object.assign(h, { session: session(), lang: "en", updates: [], updateError: null, allowProfile: true, allowSecurity: true, mfaCalls: [], mfaError: null, mailed: [], revalidated: [], signOutArgs: [] });
});

const input = { companyName: "Acme", country: "KR", vatNumber: "KR1234567890", fullName: "" };

describe("saveCompanyProfile (acción)", () => {
  it("guarda en la fila del titular (el id sale de la sesión) y revalida el marco", async () => {
    expect(await saveCompanyProfile(input)).toEqual({ ok: true });
    expect(h.updates).toHaveLength(1);
    expect(h.updates[0]!.id).toBe("u1");
    expect(h.updates[0]!.patch).toMatchObject({ company_name: "Acme", country_of_establishment: "KR", onboarding_step: "done" });
    expect(h.revalidated).toEqual([["/app", "layout"]]);
  });
  it("sin sesión verificada (o con el 2FA pendiente) no escribe", async () => {
    h.session = null;
    const r = await saveCompanyProfile(input);
    expect(r.ok).toBe(false);
    expect(h.updates).toEqual([]);
    expect(h.revalidated).toEqual([]);
  });
  it("el límite por titular y los errores de la base no dejan escribir ni revalidan", async () => {
    h.allowProfile = false;
    expect((await saveCompanyProfile(input)).ok).toBe(false);
    h.allowProfile = true;
    h.updateError = { message: "rls" };
    expect(await saveCompanyProfile(input)).toEqual({ ok: false, message: "We could not complete that. Please try again." });
    expect(h.revalidated).toEqual([]);
  });
  it("los mensajes siguen el idioma de la persona", async () => {
    h.lang = "es";
    expect(await saveCompanyProfile({ ...input, companyName: "" })).toMatchObject({ ok: false, field: "company", message: "Escribe el nombre de tu empresa." });
  });
});

describe("signOutEverywhere", () => {
  it("revoca todas las sesiones (scope global) y vuelve a /acceso/", async () => {
    await expect(signOutEverywhere()).rejects.toMatchObject({ to: "/acceso/" });
    expect(h.signOutArgs).toEqual([{ scope: "global" }]);
  });
});

describe("disableTwoFactor (acción)", () => {
  const verified = (id = FACTOR) => [{ id, factor_type: "totp", status: "verified" }];

  it("con un código válido comprueba el código, retira el factor y avisa por correo", async () => {
    h.session = session(verified());
    expect(await disableTwoFactor(FACTOR, "123 456")).toEqual({ ok: true });
    expect(h.mfaCalls.map((c) => c.op)).toEqual(["verify", "unenroll"]);
    expect(h.mfaCalls[0]!.arg).toEqual({ factorId: FACTOR, code: "123456" });
    expect(h.mailed).toEqual([FACTOR]);
  });
  it("sin sesión verificada no hace nada", async () => {
    h.session = null;
    expect(await disableTwoFactor(FACTOR, "123456")).toMatchObject({ ok: false });
    expect(h.mfaCalls).toEqual([]);
    expect(h.mailed).toEqual([]);
  });
  it("el factor debe ser un TOTP verificado del titular según Auth, no el que diga el navegador", async () => {
    h.session = session(verified(OTHER));
    expect(await disableTwoFactor(FACTOR, "123456")).toMatchObject({ ok: false });
    h.session = session([{ id: FACTOR, factor_type: "totp", status: "unverified" }]);
    expect(await disableTwoFactor(FACTOR, "123456")).toMatchObject({ ok: false });
    expect(await disableTwoFactor("no-es-uuid", "123456")).toMatchObject({ ok: false });
    expect(h.mfaCalls).toEqual([]);
    expect(h.mailed).toEqual([]);
  });
  it("un código mal formado se rechaza con el mensaje del idioma, sin llamar a Auth", async () => {
    h.session = session(verified());
    expect(await disableTwoFactor(FACTOR, "abc")).toEqual({ ok: false, message: "The code has 6 digits, no letters." });
    h.lang = "es";
    expect(await disableTwoFactor(FACTOR, "")).toEqual({ ok: false, message: "Escribe el código de 6 dígitos de tu aplicación." });
    expect(h.mfaCalls).toEqual([]);
  });
  it("si Auth rechaza el código, el factor sigue y no sale ningún correo; el error va traducido", async () => {
    h.session = session(verified());
    h.mfaError = "Invalid TOTP code entered";
    expect(await disableTwoFactor(FACTOR, "123456")).toEqual({ ok: false, message: "The code is not correct or has expired. Wait for the next one and try again." });
    expect(h.mfaCalls.map((c) => c.op)).toEqual(["verify"]);
    expect(h.mailed).toEqual([]);
  });
  it("el límite por titular corta antes de llamar a Auth", async () => {
    h.session = session(verified());
    h.allowSecurity = false;
    expect(await disableTwoFactor(FACTOR, "123456")).toMatchObject({ ok: false, message: expect.stringContaining("Too many") });
    expect(h.mfaCalls).toEqual([]);
  });
});
