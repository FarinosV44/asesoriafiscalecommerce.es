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
  updateRows: [{ id: "u1" }] as unknown[],
  allowProfile: true,
  allowSecurity: true,
  mfaCalls: [] as Array<{ op: string; arg: unknown }>,
  mfaError: null as null | string,
  badFactors: [] as string[],
  unenrollError: null as null | string,
  mailed: [] as string[],
  revalidated: [] as unknown[],
  signOutArgs: [] as unknown[],
  signOutError: null as unknown,
  mailedLang: [] as string[],
  mode: "app" as "app" | "supabase",
  resetCalls: [] as unknown[],
  coreCalls: [] as unknown[],
  coreResult: { ok: true } as { ok: boolean; message?: string },
  recoverCalls: [] as unknown[],
  recoverError: null as unknown,
}));

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Redirect(to);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: (...a: unknown[]) => void h.revalidated.push(a) }));
vi.mock("@/lib/platform-i18n", () => ({ platformLang: async () => h.lang }));
vi.mock("@/lib/supabase/server", () => ({
  createSessionClient: async () => ({
    auth: {
      signOut: async (a: unknown) => {
        h.signOutArgs.push(a);
        return { error: h.signOutError };
      },
    },
  }),
}));
vi.mock("@/server/app/guard", () => ({ verifiedAcceptedSession: async () => h.session }));
vi.mock("@/server/auth/access-live", () => ({ accessEmailMode: () => h.mode, liveAccessDeps: async () => ({ marker: "live-deps" }) }));
vi.mock("@/server/auth/email-access", async (orig) => ({
  ...(await orig<typeof import("@/server/auth/email-access")>()),
  requestOwnPasswordLinkCore: async (deps: unknown, raw: unknown) => {
    h.coreCalls.push({ deps, raw });
    return h.coreResult;
  },
}));
vi.mock("@/server/auth/limiters", () => ({ allowProfileUpdate: () => h.allowProfile, allowAccountSecurity: () => h.allowSecurity }));
vi.mock("@/server/email/account-emails", () => ({ queueMfaDisabledEmail: (_u: unknown, id: string, lang: string) => void (h.mailed.push(id), h.mailedLang.push(lang)) }));

const { saveCompanyProfile, signOutEverywhere } = await import("@/app/(plataforma)/app/actions");
const { disableTwoFactor, emailPasswordLink } = await import("@/app/(plataforma)/app/(shell)/seguridad/actions");

const FACTOR = "11111111-2222-4333-8444-555555555555";
const OTHER = "99999999-2222-4333-8444-555555555555";

function session(factors: unknown[] = []) {
  // Reglas de GoTrue: verify ata la sesión al factor (aal2); retirar un factor verificado exige aal2; retirar el factor al que está
  // atada la sesión la baja a aal1 (y con aal1 ya no se puede retirar ninguno más).
  const gt = { aal: "aal1", bound: null as string | null };
  const mfa = {
    challengeAndVerify: async (p: unknown) => {
      h.mfaCalls.push({ op: "verify", arg: p });
      if (h.badFactors.includes((p as { factorId: string }).factorId)) return { error: { message: "Invalid TOTP code entered" } };
      if (h.mfaError) return { error: { message: h.mfaError } };
      gt.aal = "aal2";
      gt.bound = (p as { factorId: string }).factorId;
      return { error: null };
    },
    unenroll: async (p: unknown) => {
      const id = (p as { factorId: string }).factorId;
      h.mfaCalls.push({ op: "unenroll", arg: p });
      if (h.unenrollError && id === h.unenrollError) return { error: { message: "boom" } };
      if (gt.aal !== "aal2") return { error: { message: "AAL2 required to unenroll verified factor" } };
      if (gt.bound === id) Object.assign(gt, { aal: "aal1", bound: null });
      return { error: null };
    },
  };
  return {
    supabase: {
      auth: {
        mfa,
        resetPasswordForEmail: async (email: string, o: unknown) => {
          h.recoverCalls.push({ email, o });
          return { error: h.recoverError };
        },
      },
      from: () => ({
        update: (patch: unknown) => ({
          eq: (_c: string, id: string) => ({
            select: async () => {
              h.updates.push({ patch, id });
              return { error: h.updateError, data: h.updateRows };
            },
          }),
        }),
      }),
    },
    user: { id: "u1", email: "ana@acme.example", factors },
  };
}

beforeEach(() => {
  Object.assign(h, { session: session(), lang: "en", updates: [], updateError: null, updateRows: [{ id: "u1" }], allowProfile: true, allowSecurity: true, mfaCalls: [], mfaError: null, badFactors: [], unenrollError: null, mailed: [], revalidated: [], signOutArgs: [], signOutError: null, mailedLang: [], mode: "app", coreCalls: [], coreResult: { ok: true }, recoverCalls: [], recoverError: null });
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
  it("un guardado que no toca ninguna fila (p. ej. una sesión anónima o sin perfil) es un fallo", async () => {
    h.updateRows = [];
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
  it("si Auth devuelve un error no finge que se cerró todo: vuelve a /app/seguridad/ con el aviso", async () => {
    h.signOutError = { name: "AuthRetryableFetchError", status: 503, message: "upstream" };
    await expect(signOutEverywhere()).rejects.toMatchObject({ to: "/app/seguridad/?signout=failed#actividad" });
    expect(h.signOutArgs).toEqual([{ scope: "global" }]);
  });
});

describe("disableTwoFactor (acción)", () => {
  const SECOND = "77777777-2222-4333-8444-555555555555";
  const verified = (...ids: string[]) => ids.map((id) => ({ id, factor_type: "totp", status: "verified" }));
  const ops = () => h.mfaCalls.map((c) => `${c.op}:${(c.arg as { factorId: string }).factorId}`);

  it("«desactivar» retira TODOS los TOTP verificados con un solo código y avisa una vez, en el idioma de la persona", async () => {
    h.lang = "es";
    h.session = session([...verified(FACTOR, SECOND), { id: OTHER, factor_type: "totp", status: "unverified" }]);
    expect(await disableTwoFactor("123456")).toEqual({ ok: true });
    expect(ops()).toEqual([`verify:${FACTOR}`, `unenroll:${SECOND}`, `unenroll:${FACTOR}`]);
    expect(h.mailed).toEqual([FACTOR]);
    expect(h.mailedLang).toEqual(["es"]);
  });
  it("R1: el código es del segundo factor: se prueba contra cada TOTP verificado hasta que uno coincide y se retiran todos", async () => {
    h.session = session(verified(FACTOR, SECOND));
    h.badFactors = [FACTOR];
    expect(await disableTwoFactor("123456")).toEqual({ ok: true });
    expect(ops()).toEqual([`verify:${FACTOR}`, `verify:${SECOND}`, `unenroll:${FACTOR}`, `unenroll:${SECOND}`]);
    expect(h.mailed).toEqual([SECOND]);
  });
  it("R1: si el código no coincide con ninguno, no se retira nada, no hay correo y el error va traducido", async () => {
    h.session = session(verified(FACTOR, SECOND));
    h.badFactors = [FACTOR, SECOND];
    expect(await disableTwoFactor("123456")).toEqual({ ok: false, message: "The code is not correct or has expired. Wait for the next one and try again." });
    expect(ops()).toEqual([`verify:${FACTOR}`, `verify:${SECOND}`]);
    expect(h.mailed).toEqual([]);
  });
  it("G3: los intentos están acotados (3 factores como mucho) y salen de los factores del titular según Auth (nunca ids del navegador)", async () => {
    const many = Array.from({ length: 14 }, (_, i) => `aaaaaaaa-2222-4333-8444-${String(i).padStart(12, "0")}`);
    h.session = session(verified(...many));
    h.badFactors = many;
    await disableTwoFactor("123456");
    expect(h.mfaCalls).toHaveLength(3);
    expect(disableTwoFactor.length).toBe(1);
  });
  it("G3: un error que no es «código incorrecto» (límite de Auth) corta la búsqueda en el primer factor", async () => {
    h.session = session(verified(FACTOR, SECOND));
    h.mfaError = "Too many requests: over_request_rate_limit";
    expect(await disableTwoFactor("123456")).toEqual({ ok: false, message: expect.stringContaining("Too many") });
    expect(ops()).toEqual([`verify:${FACTOR}`]);
    expect(h.mailed).toEqual([]);
  });
  it("R3: si falla el retiro de cualquier factor no sale el aviso de «2FA desactivada» y el error va en el idioma de la persona", async () => {
    h.lang = "es";
    h.unenrollError = SECOND;
    h.session = session(verified(FACTOR, SECOND));
    expect(await disableTwoFactor("123456")).toEqual({ ok: false, message: "No se ha podido completar. Inténtalo de nuevo." });
    expect(h.mailed).toEqual([]);
  });
  it("sin ningún TOTP verificado según Auth no hay nada que retirar (mensaje del idioma)", async () => {
    h.session = session([{ id: FACTOR, factor_type: "totp", status: "unverified" }]);
    expect(await disableTwoFactor("123456")).toEqual({ ok: false, message: "We could not complete that. Please try again." });
    h.lang = "es";
    h.session = session([]);
    expect(await disableTwoFactor("123456")).toEqual({ ok: false, message: "No se ha podido completar. Inténtalo de nuevo." });
    expect(h.mfaCalls).toEqual([]);
    expect(h.mailed).toEqual([]);
  });
  it("con un código válido (con espacios) comprueba el código, retira el factor y avisa por correo", async () => {
    h.session = session(verified(FACTOR));
    expect(await disableTwoFactor("123 456")).toEqual({ ok: true });
    expect(h.mfaCalls.map((c) => c.op)).toEqual(["verify", "unenroll"]);
    expect(h.mfaCalls[0]!.arg).toEqual({ factorId: FACTOR, code: "123456" });
    expect(h.mailed).toEqual([FACTOR]);
  });
  it("sin sesión verificada no hace nada", async () => {
    h.session = null;
    expect(await disableTwoFactor("123456")).toMatchObject({ ok: false });
    expect(h.mfaCalls).toEqual([]);
    expect(h.mailed).toEqual([]);
  });
  it("un código mal formado se rechaza con el mensaje del idioma, sin llamar a Auth", async () => {
    h.session = session(verified(FACTOR));
    expect(await disableTwoFactor("abc")).toEqual({ ok: false, message: "The code has 6 digits, no letters." });
    h.lang = "es";
    expect(await disableTwoFactor("")).toEqual({ ok: false, message: "Escribe el código de 6 dígitos de tu aplicación." });
    expect(h.mfaCalls).toEqual([]);
  });
  it("si Auth rechaza el código, el factor sigue y no sale ningún correo; el error va traducido", async () => {
    h.session = session(verified(FACTOR));
    h.mfaError = "Invalid TOTP code entered";
    expect(await disableTwoFactor("123456")).toEqual({ ok: false, message: "The code is not correct or has expired. Wait for the next one and try again." });
    expect(h.mfaCalls.map((c) => c.op)).toEqual(["verify"]);
    expect(h.mailed).toEqual([]);
  });
  it("el límite por titular corta antes de llamar a Auth", async () => {
    h.session = session(verified(FACTOR));
    h.allowSecurity = false;
    expect(await disableTwoFactor("123456")).toMatchObject({ ok: false, message: expect.stringContaining("Too many") });
    expect(h.mfaCalls).toEqual([]);
  });
});

describe("emailPasswordLink (acción: enlace para poner una contraseña nueva)", () => {
  it("manda el enlace de recuperación SOLO al correo de la cuenta según Auth, con los datos de acceso reales", async () => {
    expect(await emailPasswordLink()).toEqual({ ok: true });
    expect(h.coreCalls).toEqual([{ deps: { marker: "live-deps" }, raw: { userId: "u1", email: "ana@acme.example" } }]);
    expect(h.recoverCalls).toEqual([]);
  });
  it("la acción no acepta ningún argumento del navegador (ni correo ni contraseña)", () => {
    expect(emailPasswordLink.length).toBe(0);
  });
  it("sin sesión verificada (o con las condiciones sin aceptar) no envía nada", async () => {
    h.session = null;
    expect(await emailPasswordLink()).toEqual({ ok: false, message: "We could not complete that. Sign in again and retry." });
    expect(h.coreCalls).toEqual([]);
  });
  it("una sesión sin correo (p. ej. anónima) no envía nada", async () => {
    h.session = { ...session(), user: { id: "u1", factors: [] } };
    expect((await emailPasswordLink()).ok).toBe(false);
    expect(h.coreCalls).toEqual([]);
  });
  it("el límite por titular corta antes de enviar, con el mensaje del idioma", async () => {
    h.allowSecurity = false;
    expect(await emailPasswordLink()).toEqual({ ok: false, message: "Too many attempts. Please wait a few minutes." });
    h.lang = "es";
    expect(await emailPasswordLink()).toEqual({ ok: false, message: expect.stringContaining("Demasiados intentos") });
    expect(h.coreCalls).toEqual([]);
  });
  it("el fallo del envío (tope global, sin servicio) llega a la persona sin cambios", async () => {
    h.coreResult = { ok: false, message: "This is not available right now. Please try again later." };
    expect(await emailPasswordLink()).toEqual({ ok: false, message: "This is not available right now. Please try again later." });
  });
  it("sin Resend ni service role, Supabase envía el correo con el cliente de sesión y el mismo destino", async () => {
    h.mode = "supabase";
    expect(await emailPasswordLink()).toEqual({ ok: true });
    expect(h.coreCalls).toEqual([]);
    expect(h.recoverCalls).toHaveLength(1);
    const call = h.recoverCalls[0] as { email: string; o: { redirectTo: string } };
    expect(call.email).toBe("ana@acme.example");
    expect(call.o.redirectTo).toMatch(/\/auth\/callback\/\?next=%2Frecuperar%2Fnueva%2F$/);
    h.recoverError = { message: "x" };
    expect(await emailPasswordLink()).toEqual({ ok: false, message: "We could not complete that. Please try again." });
  });
});
