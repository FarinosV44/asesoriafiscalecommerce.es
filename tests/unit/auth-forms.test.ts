import { describe, expect, it, vi } from "vitest";
import { authCopy, type AuthCopy } from "@/content/platform/auth-copy";
import { COUNTRY_CODES, countryName, countryOptions, isCountryCode, normalizeVat, parseCompany, validateVat } from "@/lib/auth/company";
import { translateAuthError, translateMfaError } from "@/lib/auth/errors";
import { mfaEnrolUrl } from "@/lib/auth/mfa-urls";
import { PASSWORD_MIN, validateCurrentPassword, validateEmail, validateNewPassword, validateTotp } from "@/lib/auth/validate";
import { acceptTermsCore, type AcceptDeps } from "@/server/auth/accept-terms";
import { allowAccess, allowAccountSecurity } from "@/server/auth/limiters";
import { setNewPasswordCore, type PasswordDeps } from "@/server/auth/password";
import { syncProfileFromSignup, type ProfileSyncClient } from "@/server/auth/profile-sync";
import { PRIVACY_POLICY_VERSION } from "@/content/site";

const en = authCopy("en");
const es = authCopy("es");

/** Todas las claves de un objeto de textos, con el tipo de cada una (cadena, función, lista u objeto). */
function shape(o: unknown, path = ""): string[] {
  if (Array.isArray(o)) return [`${path}[]:${o.length}`];
  if (typeof o === "function") return [`${path}()`];
  if (typeof o === "object" && o) return Object.entries(o).flatMap(([k, v]) => shape(v, path ? `${path}.${k}` : k));
  return [path];
}

describe("catálogo de textos: inglés y español con la misma forma", () => {
  it("mismas claves, mismas funciones y mismas listas", () => {
    expect(shape(en)).toEqual(shape(es));
  });

  it("ningún texto vacío, y el español no es una copia del inglés", () => {
    const flat = (c: AuthCopy) => Object.entries(JSON.parse(JSON.stringify(c, (_k, v) => (typeof v === "function" ? "fn" : v))) as Record<string, unknown>);
    const strings = (o: unknown): string[] => (typeof o === "string" ? [o] : Array.isArray(o) ? o.flatMap(strings) : typeof o === "object" && o ? Object.values(o).flatMap(strings) : []);
    for (const lang of [en, es]) for (const [, v] of flat(lang)) for (const s of strings(v)) expect(s.trim().length).toBeGreaterThan(0);
    expect(es.signin.title).not.toBe(en.signin.title);
    expect(es.validation.emailRequired).not.toBe(en.validation.emailRequired);
  });

  it("sin muletillas de IA ni guiones largos en los textos visibles", () => {
    const strings = (o: unknown): string[] => (typeof o === "string" ? [o] : Array.isArray(o) ? o.flatMap(strings) : typeof o === "object" && o ? Object.values(o).flatMap(strings) : []);
    for (const s of [...strings(en), ...strings(es)]) {
      expect(s, s).not.toMatch(/\b(delve|seamless(ly)?|unlock|leverage|elevate|adéntrate|sumérgete|en el panorama)\b/i);
      expect(s, s).not.toMatch(/—/);
    }
  });

  it("las funciones de texto dependen de sus argumentos", () => {
    expect(en.validation.passwordMin(10, 4)).toContain("10");
    expect(es.validation.passwordMin(10, 4)).toContain("4");
    expect(en.verify.wait(30)).toContain("30");
    expect(en.verify.sent("a@b.es")[1]).toBe("a@b.es");
    expect(es.accept.decline("x@y.es")[1]).toBe("x@y.es");
  });
});

describe("validación con mensajes localizados", () => {
  it("correo", () => {
    expect(validateEmail("", en.validation)).toBe(en.validation.emailRequired);
    expect(validateEmail("", es.validation)).toBe(es.validation.emailRequired);
    expect(validateEmail("ana", en.validation)).toBe(en.validation.emailFormat);
    expect(validateEmail("ana@empresa.com", en.validation)).toBeNull();
    expect(validateEmail(`${"a".repeat(320)}@x.es`, en.validation)).toBe(en.validation.emailFormat);
  });

  it("contraseña nueva: mínimo, máximo en bytes y vacío", () => {
    expect(validateNewPassword("", en.validation)).toBe(en.validation.passwordRequired);
    expect(validateNewPassword("corta", es.validation)).toBe(es.validation.passwordMin(PASSWORD_MIN, 5));
    expect(validateNewPassword("a".repeat(PASSWORD_MIN), en.validation)).toBeNull();
    expect(validateNewPassword("ñ".repeat(37), en.validation)).toBe(en.validation.passwordMax(72));
    expect(validateCurrentPassword("", en.validation)).toBe("Enter your password.");
    expect(validateCurrentPassword("", es.validation)).toBe("Escribe tu contraseña.");
    expect(validateCurrentPassword("", en.validation)).not.toBe(en.validation.passwordRequired);
    expect(validateCurrentPassword("x", en.validation)).toBeNull();
  });

  it("código TOTP: espacios y guiones se ignoran", () => {
    expect(validateTotp("", en.validation)).toBe(en.validation.totpRequired);
    expect(validateTotp("12345", es.validation)).toBe(es.validation.totpFormat);
    expect(validateTotp("12a456", en.validation)).toBe(en.validation.totpFormat);
    expect(validateTotp("123 456", en.validation)).toBeNull();
    expect(validateTotp("123-456", en.validation)).toBeNull();
  });

  it("errores de Supabase traducidos sin filtrar el original", () => {
    expect(translateAuthError("Invalid login credentials", en.errors)).toBe(en.errors.invalidCredentials);
    expect(translateAuthError("User already registered", es.errors)).toBe(es.errors.alreadyRegistered);
    expect(translateAuthError("Password should contain letters", en.errors)).toBe(en.errors.passwordPolicy);
    expect(translateAuthError("email rate limit exceeded", en.errors)).toBe(en.errors.rate);
    expect(translateAuthError("db connection string postgres://secret", en.errors)).toBe(en.errors.generic);
    expect(translateMfaError("Invalid TOTP code entered", en.errors)).toBe(en.errors.mfaInvalid);
    expect(translateMfaError("over_request_rate_limit", es.errors)).toBe(es.errors.mfaRate);
    expect(translateMfaError("AAL2 required", en.errors)).toBe(en.errors.mfaAal);
    expect(translateMfaError("boom", en.errors)).toBe(en.errors.generic);
  });

  it("la URL de activación del segundo factor codifica el destino", () => {
    expect(mfaEnrolUrl("/app/paises/?a=1&b=2")).toBe("/acceso/mfa/activar/?next=%2Fapp%2Fpaises%2F%3Fa%3D1%26b%3D2");
  });
});

describe("datos de empresa (profiles.company_name, country_of_establishment, vat_number)", () => {
  it("NIF-IVA normalizado como la base de datos: mayúsculas, sin espacios, puntos ni guiones", () => {
    expect(normalizeVat(" de 123.456-789 ")).toBe("DE123456789");
    expect(normalizeVat("ESB-12345678")).toBe("ESB12345678");
  });

  it("NIF-IVA opcional; con valor, 2 a 20 letras o cifras", () => {
    expect(validateVat("", en.validation)).toBeNull();
    expect(validateVat("   ", en.validation)).toBeNull();
    expect(validateVat("DE123456789", en.validation)).toBeNull();
    expect(validateVat("D", en.validation)).toBe(en.validation.vatFormat);
    expect(validateVat("A".repeat(21), en.validation)).toBe(en.validation.vatFormat);
    expect(validateVat("DE12#34", en.validation)).toBe(en.validation.vatFormat);
    expect(validateVat(`${"1".repeat(61)}`, en.validation)).toBe(en.validation.vatFormat);
  });

  it("lista de países: ISO alfa-2 mayúsculas, sin duplicados, con los mercados clave y nombres en el idioma", () => {
    expect(new Set(COUNTRY_CODES).size).toBe(COUNTRY_CODES.length);
    for (const c of COUNTRY_CODES) expect(c).toMatch(/^[A-Z]{2}$/);
    for (const c of ["ES", "DE", "FR", "IT", "NL", "PL", "GB", "CH", "US", "CN", "KR", "TR"]) expect(isCountryCode(c)).toBe(true);
    for (const c of ["XX", "es", "", "ESP", null, 5]) expect(isCountryCode(c)).toBe(false);
    expect(countryName("DE", "en")).toBe("Germany");
    expect(countryName("DE", "es")).toBe("Alemania");
    expect(countryName("KR", "en")).toBe("South Korea");
    const opts = countryOptions("es");
    expect(opts).toHaveLength(COUNTRY_CODES.length);
    expect(opts.find((o) => o.value === "ES")?.label).toBe("España");
    expect([...opts].map((o) => o.label)).toEqual([...opts].map((o) => o.label).sort((a, b) => a.localeCompare(b, "es")));
  });

  it("parseCompany valida, recorta y normaliza", () => {
    const ok = parseCompany({ companyName: "  Acme Co.  ", country: "KR", vatNumber: "kr 123-45-67890" }, en.validation);
    expect(ok).toEqual({ ok: true, value: { companyName: "Acme Co.", country: "KR", vatNumber: "KR1234567890" } });
    expect(parseCompany({ companyName: "Acme", country: "KR" }, en.validation)).toEqual({ ok: true, value: { companyName: "Acme", country: "KR", vatNumber: null } });
    expect(parseCompany({ companyName: "", country: "KR" }, es.validation)).toEqual({ ok: false, field: "company", message: es.validation.companyRequired });
    expect(parseCompany({ companyName: "A", country: "" }, en.validation)).toMatchObject({ ok: false, field: "country", message: en.validation.countryRequired });
    expect(parseCompany({ companyName: "A", country: "Narnia" }, en.validation)).toMatchObject({ ok: false, field: "country", message: en.validation.countryInvalid });
    expect(parseCompany({ companyName: "A", country: "DE", vatNumber: "!!" }, en.validation)).toMatchObject({ ok: false, field: "vat" });
  });
});

describe("copia de los datos de empresa del alta al perfil", () => {
  function client(profile: Record<string, unknown> | null, updateError: unknown = null) {
    const update = vi.fn((_patch: Record<string, unknown>) => ({ eq: async (_c: string, _v: string) => ({ error: updateError }) }));
    const select = vi.fn((_cols: string) => ({ eq: (_c: string, _v: string) => ({ maybeSingle: async () => ({ data: profile }) }) }));
    return { c: { from: () => ({ select, update }) } as unknown as ProfileSyncClient, update };
  }
  const meta = { company_name: "  Acme GmbH ", country_of_establishment: "DE", vat_number: "de 123-456" };

  it("rellena las columnas vacías con los datos validados y normalizados", async () => {
    const f = client({ company_name: null, country_of_establishment: null, vat_number: null });
    expect(await syncProfileFromSignup(f.c, { id: "u1", user_metadata: meta })).toBe("updated");
    expect(f.update).toHaveBeenCalledWith({ company_name: "Acme GmbH", country_of_establishment: "DE", vat_number: "DE123456" });
  });

  it("no pisa lo que el perfil ya tiene", async () => {
    const f = client({ company_name: "Ya puesta", country_of_establishment: "FR", vat_number: null });
    await syncProfileFromSignup(f.c, { id: "u1", user_metadata: meta });
    expect(f.update).toHaveBeenCalledWith({ vat_number: "DE123456" });
    const g = client({ company_name: "a", country_of_establishment: "FR", vat_number: "X1" });
    expect(await syncProfileFromSignup(g.c, { id: "u1", user_metadata: meta })).toBe("skipped");
    expect(g.update).not.toHaveBeenCalled();
  });

  it("metadatos ajenos, incompletos o manipulados no escriben nada", async () => {
    for (const user_metadata of [undefined, null, {}, { company_name: "A" }, { company_name: "A", country_of_establishment: "ZZ" }, { company_name: "x".repeat(200), country_of_establishment: "DE" }, { company_name: 5, country_of_establishment: "DE" }, { company_name: "A", country_of_establishment: { $ne: 1 } }]) {
      const f = client({ company_name: null, country_of_establishment: null, vat_number: null });
      expect(await syncProfileFromSignup(f.c, { id: "u1", user_metadata: user_metadata as never })).toBe("skipped");
      expect(f.update).not.toHaveBeenCalled();
    }
  });

  it("un NIF-IVA mal formado no impide copiar la empresa y el país", async () => {
    const f = client({ company_name: null, country_of_establishment: null, vat_number: null });
    await syncProfileFromSignup(f.c, { id: "u1", user_metadata: { ...meta, vat_number: "###" } });
    expect(f.update).toHaveBeenCalledWith({ company_name: "Acme GmbH", country_of_establishment: "DE" });
  });

  it("sin fila de perfil o con error de escritura: se omite sin lanzar", async () => {
    expect(await syncProfileFromSignup(client(null).c, { id: "u1", user_metadata: meta })).toBe("skipped");
    expect(await syncProfileFromSignup(client({ company_name: null, country_of_establishment: null, vat_number: null }, { message: "rls" }).c, { id: "u1", user_metadata: meta })).toBe("skipped");
  });
});

describe("aceptar condiciones (acceptTermsCore)", () => {
  function deps(over: Partial<AcceptDeps> & { data?: unknown; error?: unknown; already?: boolean } = {}) {
    const rpc = vi.fn(async (_fn: string, _a: { p_version: string }) => ({ data: over.data ?? true, error: over.error ?? null }));
    const first = vi.fn();
    const d: AcceptDeps = { rpc: rpc as AcceptDeps["rpc"], alreadyAccepted: async () => over.already ?? false, onFirstAcceptance: first, ...over };
    return { d, rpc, first };
  }

  it("sin la casilla marcada no llama a la base de datos", async () => {
    for (const v of [null, "0", "", "true", undefined]) {
      const f = deps();
      expect(await acceptTermsCore(f.d, v)).toEqual({ ok: false, state: { error: "consent" } });
      expect(f.rpc).not.toHaveBeenCalled();
    }
  });

  it("registra la versión vigente (PRIVACY_POLICY_VERSION) y programa la bienvenida solo la primera vez", async () => {
    const f = deps();
    expect(await acceptTermsCore(f.d, "1")).toEqual({ ok: true });
    expect(f.rpc).toHaveBeenCalledWith("accept_privacy_policy", { p_version: PRIVACY_POLICY_VERSION });
    expect(f.first).toHaveBeenCalledTimes(1);
  });

  it("doble envío (la RPC devuelve false pero ya constaba): adelante, sin segunda bienvenida", async () => {
    const f = deps({ data: false, already: true });
    expect(await acceptTermsCore(f.d, "1")).toEqual({ ok: true });
    expect(f.first).not.toHaveBeenCalled();
  });

  it("rechazada por la base de datos (versión distinta, sesión anónima, aal1) o con error: «rejected»", async () => {
    for (const f of [deps({ data: false, already: false }), deps({ error: { message: "x" } })]) {
      expect(await acceptTermsCore(f.d, "1")).toEqual({ ok: false, state: { error: "rejected" } });
      expect(f.first).not.toHaveBeenCalled();
    }
    const boom = deps({ rpc: (async () => {
      throw new Error("red");
    }) as AcceptDeps["rpc"] });
    expect(await acceptTermsCore(boom.d, "1")).toEqual({ ok: false, state: { error: "rejected" } });
  });
});

describe("contraseña nueva tras la recuperación (setNewPasswordCore)", () => {
  function deps(over: Partial<PasswordDeps> = {}) {
    const updatePassword = vi.fn(async (_pw: string) => ({ error: null as unknown }));
    const onChanged = vi.fn();
    const signOutOthers = vi.fn(async () => ({ error: null as unknown }));
    const d: PasswordDeps = { lang: "en", signedIn: true, linkSession: true, allow: () => true, updatePassword, signOutOthers, onChanged, ...over };
    return { d, updatePassword, onChanged, signOutOthers };
  }

  it("cambia la contraseña con la sesión y avisa por correo solo si Auth lo confirma", async () => {
    const f = deps();
    expect(await setNewPasswordCore(f.d, "a long and safe passphrase")).toEqual({ ok: true });
    expect(f.updatePassword).toHaveBeenCalledWith("a long and safe passphrase");
    expect(f.onChanged).toHaveBeenCalledTimes(1);
  });

  it("S2: una sesión que no nació de un enlace reciente (contraseña, Google) no puede cambiarla: expired, sin cambio ni aviso", async () => {
    const f = deps({ linkSession: false });
    expect(await setNewPasswordCore(f.d, "a long and safe passphrase")).toEqual({ ok: false, message: en.server.signInAgain, expired: true });
    expect(f.updatePassword).not.toHaveBeenCalled();
    expect(f.onChanged).not.toHaveBeenCalled();
    expect(f.signOutOthers).not.toHaveBeenCalled();
  });

  it("S2: tras un cambio correcto cierra las demás sesiones; si eso falla (o lanza), el cambio sigue siendo correcto", async () => {
    const f = deps();
    await setNewPasswordCore(f.d, "a long and safe passphrase");
    expect(f.signOutOthers).toHaveBeenCalledTimes(1);
    const boom = deps({ signOutOthers: async () => { throw new Error("red"); } });
    expect(await setNewPasswordCore(boom.d, "a long and safe passphrase")).toEqual({ ok: true });
    expect(boom.onChanged).toHaveBeenCalledTimes(1);
  });

  it("S2: si el cambio falla o no valida, no se cierran las demás sesiones", async () => {
    const rejected = deps({ updatePassword: async () => ({ error: { message: "x" } }) });
    await setNewPasswordCore(rejected.d, "a long and safe passphrase");
    await setNewPasswordCore(rejected.d, "corta");
    expect(rejected.signOutOthers).not.toHaveBeenCalled();
  });

  it("C4: delega en changePasswordCore con los mensajes de su idioma (sin reglas duplicadas)", async () => {
    const es1 = deps({ lang: "es" });
    expect(await setNewPasswordCore(es1.d, 42)).toEqual({ ok: false, message: es.server.passwordRequirements });
    const bad = deps({ lang: "es", updatePassword: async () => ({ error: true }) });
    expect(await setNewPasswordCore(bad.d, "a long and safe passphrase")).toEqual({ ok: false, message: es.server.passwordChangeFailed });
  });

  it("sin sesión (o con el segundo factor pendiente) no hace nada", async () => {
    const f = deps({ signedIn: false });
    expect(await setNewPasswordCore(f.d, "a long and safe passphrase")).toEqual({ ok: false, message: en.server.signInAgain });
    expect(f.updatePassword).not.toHaveBeenCalled();
  });

  it("límite por titular superado: sin cambio ni aviso", async () => {
    const f = deps({ allow: () => false, lang: "es" });
    expect(await setNewPasswordCore(f.d, "a long and safe passphrase")).toEqual({ ok: false, message: es.server.tooMany });
    expect(f.updatePassword).not.toHaveBeenCalled();
  });

  it("valida en el servidor (corta, demasiado larga, no es texto) con el mensaje en su idioma", async () => {
    for (const raw of ["corta", "x".repeat(201), "ñ".repeat(40), null, 42, {}]) {
      const f = deps({ lang: "es" });
      const r = await setNewPasswordCore(f.d, raw);
      expect(r.ok).toBe(false);
      expect(f.updatePassword).not.toHaveBeenCalled();
      expect(f.onChanged).not.toHaveBeenCalled();
    }
    expect(await setNewPasswordCore(deps({ lang: "es" }).d, "corta")).toMatchObject({ message: es.validation.passwordMin(PASSWORD_MIN, 5) });
  });

  it("si Auth rechaza o falla, no hay aviso y el mensaje es genérico", async () => {
    const rejected = deps({ updatePassword: async () => ({ error: { message: "same password" } }) });
    expect(await setNewPasswordCore(rejected.d, "a long and safe passphrase")).toEqual({ ok: false, message: en.server.passwordChangeFailed });
    expect(rejected.onChanged).not.toHaveBeenCalled();
    const thrown = deps({
      updatePassword: async () => {
        throw new Error("red");
      },
    });
    expect(await setNewPasswordCore(thrown.d, "a long and safe passphrase")).toEqual({ ok: false, message: en.server.passwordChangeFailed });
    expect(thrown.onChanged).not.toHaveBeenCalled();
  });
});

describe("límites en memoria de los correos de acceso", () => {
  const env = {} as NodeJS.ProcessEnv;

  it("por IP, 10 cada 15 minutos; por correo, 5; sin IP fiable, 3", () => {
    const t0 = 9_000_000_000;
    const run = (scope: "ip" | "email" | "email_strict", key: string, max: number) => {
      for (let i = 0; i < max; i++) expect(allowAccess(scope, key, env, t0 + i), `${scope} #${i + 1}`).toBe(true);
      expect(allowAccess(scope, key, env, t0 + max)).toBe(false);
      expect(allowAccess(scope, key, env, t0 + 15 * 60_000 + 1)).toBe(true);
    };
    run("ip", "203.0.113.50", 10);
    run("email", "signup:lim@example.com", 5);
    run("email_strict", "signup:lim@example.com", 3);
  });

  it("R2: el enlace de contraseña de la sesión abierta tiene su propio presupuesto diario por titular (5), aparte del de la dirección", () => {
    const t0 = 6_000_000_000;
    const env = {} as NodeJS.ProcessEnv;
    for (let i = 0; i < 5; i++) expect(allowAccess("user_day", "pw-link:u-1", env, t0 + i), `#${i + 1}`).toBe(true);
    expect(allowAccess("user_day", "pw-link:u-1", env, t0 + 5)).toBe(false);
    expect(allowAccess("user_day", "pw-link:u-2", env, t0 + 6)).toBe(true);
    expect(allowAccess("email_day", "recovery:u-1", env, t0 + 7)).toBe(true);
    expect(allowAccess("user_day", "pw-link:u-1", env, t0 + 24 * 60 * 60_000 + 1)).toBe(true);
  });

  it("S3: por IP y hora, una quinta parte del tope global (mínimo 1)", () => {
    const t0 = 7_000_000_000;
    const g = { RATE_LIMIT_AUTH_EMAIL_PER_HOUR: "100" } as unknown as NodeJS.ProcessEnv;
    for (let i = 0; i < 20; i++) expect(allowAccess("ip_hour", "198.51.100.1", g, t0 + i), `#${i + 1}`).toBe(true);
    expect(allowAccess("ip_hour", "198.51.100.1", g, t0 + 20)).toBe(false);
    expect(allowAccess("ip_hour", "198.51.100.2", g, t0 + 21)).toBe(true);
    expect(allowAccess("ip_hour", "198.51.100.1", g, t0 + 60 * 60_000 + 1)).toBe(true);
    const tiny = { RATE_LIMIT_AUTH_EMAIL_PER_HOUR: "3" } as unknown as NodeJS.ProcessEnv;
    expect(allowAccess("ip_hour", "198.51.100.3", tiny, t0)).toBe(true);
    expect(allowAccess("ip_hour", "198.51.100.3", tiny, t0)).toBe(false);
  });

  it("tope global por hora: 100 por defecto o RATE_LIMIT_AUTH_EMAIL_PER_HOUR; un valor no válido vuelve a 100", () => {
    const t0 = 8_000_000_000;
    const g = { RATE_LIMIT_AUTH_EMAIL_PER_HOUR: "2" } as unknown as NodeJS.ProcessEnv;
    expect(allowAccess("global", "t1", g, t0)).toBe(true);
    expect(allowAccess("global", "t1", g, t0)).toBe(true);
    expect(allowAccess("global", "t1", g, t0)).toBe(false);
    const bad = { RATE_LIMIT_AUTH_EMAIL_PER_HOUR: "abc" } as unknown as NodeJS.ProcessEnv;
    for (let i = 0; i < 100; i++) expect(allowAccess("global", "t2", bad, t0)).toBe(true);
    expect(allowAccess("global", "t2", bad, t0)).toBe(false);
  });

  it("cambios de seguridad: 5 por minuto y titular, y cada titular tiene su cupo", () => {
    const t0 = 7_000_000_000;
    for (let i = 0; i < 5; i++) expect(allowAccountSecurity("user-a", "password", t0)).toBe(true);
    expect(allowAccountSecurity("user-a", "password", t0)).toBe(false);
    expect(allowAccountSecurity("user-b", "password", t0)).toBe(true);
    expect(allowAccountSecurity("user-a", "password", t0 + 60_001)).toBe(true);
  });
});
