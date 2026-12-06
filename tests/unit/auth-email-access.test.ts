import { describe, expect, it, vi } from "vitest";
import { validateNewPassword } from "@/lib/auth/validate";
import { authCopy } from "@/content/platform/auth-copy";
import {
  ACCESS_DAILY_MAX,
  ACCESS_MIN_RESPONSE_MS,
  OWN_LINK_DAILY_MAX,
  NEW_USER_WINDOW_MS,
  confirmLink,
  createdByThisCall,
  ipLimitKey,
  limitEmailKey,
  requestOwnPasswordLinkCore,
  requestPasswordResetCore,
  signUpWithEmailCore,
  type AccessDeps,
  type AdminLinkApi,
} from "@/server/auth/email-access";
import { failOpenStore, type DeliverRequest, type EmailLogStore } from "@/server/email/deliver";

const SITE = "https://asesoriafiscalecommerce.es";
const PW = "a long and safe passphrase";
const HASH = "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c";
const NEXT_Q = "next=%2Fauth%2Fcontinue%2F";

type LinkReply = Awaited<ReturnType<AdminLinkApi["generateLink"]>>;
/** Usuario recién creado por esta llamada: created_at y confirmation_sent_at coinciden (así lo deja GoTrue). */
const NEW_AT = "2026-12-05T10:00:00.000Z";
/** Cuenta que ya existía sin confirmar: se creó mucho antes de esta llamada. */
const OLD_AT = "2026-12-01T09:00:00.000Z";
const ok = (user: Record<string, unknown> = { id: "user-1", email_confirmed_at: null, created_at: NEW_AT, confirmation_sent_at: NEW_AT }): LinkReply =>
  ({ data: { properties: { hashed_token: HASH }, user }, error: null }) as unknown as LinkReply;
/** Cuenta existente sin confirmar (pre-registro). */
const okExisting = (user: Record<string, unknown> = {}): LinkReply => ok({ id: "user-9", email_confirmed_at: null, created_at: OLD_AT, confirmation_sent_at: NEW_AT, ...user });
const fail = (code: string, status = 422, message = code): LinkReply => ({ data: { properties: null, user: null }, error: { code, status, message } });

/** Dobles: admin (generateLink, updateUserById), cola de correos, límites, reloj y espera. */
function setup(
  opts: {
    admin?: boolean;
    link?: LinkReply | (() => Promise<LinkReply>);
    update?: { error: { message: string } | null };
    allow?: (scope: string, key: string) => boolean;
    elapsed?: number;
    ip?: string;
    lang?: "en" | "es";
    /** Resultado de reservar el hueco en email_log (por defecto, reservado). */
    reserve?: "claimed" | "suppressed" | "unavailable";
    noReserveHook?: boolean;
  } = {},
) {
  let clock = 1_000_000;
  const queued: DeliverRequest[] = [];
  const events: string[] = [];
  const order: string[] = [];
  const generateLink = vi.fn(async (_p: unknown) => {
    order.push("generateLink");
    clock += opts.elapsed ?? 100;
    const l = opts.link ?? ok();
    return typeof l === "function" ? l() : l;
  });
  const updateUserById = vi.fn(async () => {
    order.push("updateUserById");
    return opts.update ?? { error: null };
  });
  const sleep = vi.fn(async (ms: number) => {
    clock += ms;
  });
  const allowCalls: string[] = [];
  const reserved: DeliverRequest[] = [];
  let released = 0;
  const deps: AccessDeps = {
    admin: opts.admin === false ? null : ({ generateLink, updateUserById } as unknown as AdminLinkApi),
    queueEmail: (req) => {
      order.push("queue");
      queued.push(req);
    },
    reserveEmail: opts.noReserveHook
      ? undefined
      : async (req) => {
          order.push("reserve");
          if (opts.reserve === "suppressed") return { ok: false, reason: "limit" };
          if (opts.reserve === "unavailable") return { ok: false, reason: "unavailable" };
          reserved.push(req as DeliverRequest);
          return {
            ok: true,
            reservation: {
              send: (render) => {
                order.push("send");
                queued.push({ ...req, render } as DeliverRequest);
              },
              release: () => void (released++, order.push("release")),
            },
          };
        },
    allow: (scope, key) => {
      allowCalls.push(`${scope}:${key}`);
      return opts.allow ? opts.allow(scope, key) : true;
    },
    ip: opts.ip ?? "203.0.113.7",
    siteUrl: SITE,
    lang: opts.lang ?? "en",
    now: () => clock,
    sleep,
    log: (e) => void events.push(e),
  };
  return { deps, queued, reserved, released: () => released, generateLink, updateUserById, sleep, allowCalls, events, order, elapsed: () => clock - 1_000_000 };
}

const signup = (over: Record<string, unknown> = {}) => ({ email: "Ana@Example.com ", password: PW,companyName: " Acme GmbH ", country: "DE", vatNumber: "DE 123.456-789", ...over });

describe("confirmLink", () => {
  it("enlace propio a /auth/confirm/ con token_hash, tipo y next saneado", () => {
    const u = new URL(confirmLink(SITE, HASH, "signup", "/auth/continue/"));
    expect(u.origin + u.pathname).toBe(`${SITE}/auth/confirm/`);
    expect(u.searchParams.get("token_hash")).toBe(HASH);
    expect(u.searchParams.get("type")).toBe("signup");
    expect(u.searchParams.get("next")).toBe("/auth/continue/");
  });
  it.each(["https://evil.example/", "//evil.example/", "/\\evil.example", "javascript:alert(1)"])("next externo %s → /app/", (next) => {
    expect(new URL(confirmLink(SITE, HASH, "recovery", next)).searchParams.get("next")).toBe("/app/");
  });
  it("origen no válido → dominio de producción", () => {
    expect(confirmLink("javascript:alert(1)", HASH, "signup", "/app/")).toMatch(/^https:\/\/asesoriafiscalecommerce\.es\/auth\/confirm\//);
  });
});

describe("política de contraseña local (la misma que el formulario y que Supabase)", () => {
  const m = authCopy("en").validation;
  it("más de 72 bytes en UTF-8 → error, aunque tenga menos de 72 caracteres", () => {
    expect(validateNewPassword("a".repeat(72), m)).toBeNull();
    expect(validateNewPassword("a".repeat(73), m)).toMatch(/72/);
    expect(validateNewPassword("ñ".repeat(37), m)).toMatch(/72/); // 74 bytes
  });
  it("una contraseña de 80 caracteres se rechaza ANTES de llamar a Supabase (no depende de si el correo existe)", async () => {
    const f = setup();
    expect(await signUpWithEmailCore(f.deps, signup({ password: "x".repeat(80) }))).toMatchObject({ ok: false, field: "password" });
    expect(f.generateLink).not.toHaveBeenCalled();
  });
});

describe("registro con Resend (generateLink + nuestro correo)", () => {
  it("crea el usuario con generateLink (contraseña e idioma; ninguna marca de aceptación, D-072), añade la empresa normalizada solo a la cuenta nueva y encola la confirmación con token_hash", async () => {
    const f = setup();
    expect(await signUpWithEmailCore(f.deps, signup())).toEqual({ ok: true });
    expect(f.generateLink).toHaveBeenCalledWith({
      type: "signup",
      email: "Ana@Example.com",
      password: PW,
      options: {
        data: { lang: "en" },
        redirectTo: `${SITE}/auth/callback/?${NEXT_Q}`,
      },
    });
    expect(f.updateUserById).toHaveBeenCalledTimes(1);
    expect(f.updateUserById).toHaveBeenCalledWith("user-1", { user_metadata: { company_name: "Acme GmbH", country_of_establishment: "DE", vat_number: "DE123456789" } });
    expect(f.queued).toHaveLength(1);
    const q = f.queued[0]!;
    expect(q).toMatchObject({ userId: "user-1", kind: "auth_signup", to: "Ana@Example.com" });
    expect(q.dedupeKey).toMatch(/^auth_signup:[0-9a-f-]{36}$/);
    expect(q.dedupeKey).not.toContain(HASH);
    const mail = q.render({ at: new Date() });
    const link = `${SITE}/auth/confirm/?token_hash=${HASH}&type=signup&${NEXT_Q}`;
    expect(mail.text).toContain(link);
    expect(mail.html).toContain(link.replaceAll("&", "&amp;"));
    expect(mail.subject).toBe("Confirm your email for European Commerce Compliance");
    expect(mail.html).toContain('<html lang="en"');
    expect(mail.html).not.toContain("{{");
  });

  it("en español: mismo flujo con la plantilla y el idioma españoles", async () => {
    const f = setup({ lang: "es" });
    expect(await signUpWithEmailCore(f.deps, signup())).toEqual({ ok: true });
    const call = f.generateLink.mock.calls[0]![0] as { options: { data: Record<string, unknown> } };
    expect(call.options.data.lang).toBe("es");
    const mail = f.queued[0]!.render({ at: new Date() });
    expect(mail.subject).toBe("Confirma tu correo en European Commerce Compliance");
    expect(mail.html).toContain('<html lang="es"');
  });

  it("sin NIF-IVA, no se guarda la clave; con el idioma elegido por el servidor, nunca por el cuerpo", async () => {
    const f = setup({ lang: "en" });
    await signUpWithEmailCore(f.deps, signup({ vatNumber: "  ", lang: "es" }));
    const data = (f.generateLink.mock.calls[0]![0] as { options: { data: Record<string, unknown> } }).options.data;
    expect(data.lang).toBe("en");
    const meta = (f.updateUserById.mock.calls[0] as unknown as [string, { user_metadata: Record<string, unknown> }])[1].user_metadata;
    expect(meta).not.toHaveProperty("vat_number");
  });

  it("S1: cuenta NUEVA: la contraseña es la de quien se registra (generateLink), no se vuelve a fijar, y el correo lleva a /auth/continue/", async () => {
    const f = setup();
    await signUpWithEmailCore(f.deps, signup());
    expect(f.updateUserById).not.toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ password: expect.anything() }));
    expect(f.order).toEqual(["generateLink", "updateUserById", "queue"]);
    expect(f.queued[0]!.render({ at: new Date() }).text).toContain(`&${NEXT_Q}`);
  });

  it("S1: cuenta existente SIN confirmar: ni la contraseña ni la empresa de quien escribe se aplican; contraseña aleatoria y enlace a /recuperar/nueva/", async () => {
    const f = setup({ link: okExisting() });
    expect(await signUpWithEmailCore(f.deps, signup())).toEqual({ ok: true });
    // generateLink solo lleva el idioma: ningún dato de empresa ni marca de aceptación que GoTrue pudiera mezclar en la cuenta ajena.
    const data = (f.generateLink.mock.calls[0]![0] as { options: { data: Record<string, unknown> } }).options.data;
    expect(Object.keys(data).sort()).toEqual(["lang"]);
    // Una sola escritura: la contraseña aleatoria (32 bytes en base64url), distinta de la escrita, y los datos de empresa del
    // pre-registro borrados (null); nunca los de quien escribe ahora.
    expect(f.updateUserById).toHaveBeenCalledTimes(1);
    const [id, attrs] = f.updateUserById.mock.calls[0] as unknown as [string, { password?: string; user_metadata?: unknown }];
    expect(id).toBe("user-9");
    // La aceptación no viaja en los metadatos (D-072): quien confirma el correo acepta en /aceptar-condiciones/.
    expect(attrs.user_metadata).toEqual({ company_name: null, country_of_establishment: null, vat_number: null });
    expect(attrs.password).toMatch(/^[A-Za-z0-9_-]{43,}$/);
    expect(attrs.password).not.toBe(PW);
    // Re-auditoría S1: la actualización de contraseña borra los tokens de un solo uso, así que el enlace que se envía sale de una
    // SEGUNDA generateLink hecha después (con la contraseña aleatoria, nunca la escrita).
    expect(f.order).toEqual(["generateLink", "updateUserById", "generateLink", "queue"]);
    expect((f.generateLink.mock.calls[1]![0] as { password: string }).password).toBe(attrs.password);
    expect(f.queued[0]!.render({ at: new Date() }).text).toContain("next=%2Frecuperar%2Fnueva%2F");
  });

  it("S1 (re-auditoría): si la segunda generateLink falla no se manda el enlace viejo (ya borrado) y se responde como un error normal", async () => {
    let n = 0;
    const f = setup({ link: async () => (++n === 1 ? okExisting() : fail("unexpected_failure", 500)) });
    expect(await signUpWithEmailCore(f.deps, signup())).toMatchObject({ ok: false });
    expect(f.queued).toHaveLength(0);
    expect(f.order).toEqual(["generateLink", "updateUserById", "generateLink"]);
  });

  it("S1 (re-auditoría): si entre las dos llamadas la cuenta se confirma, respuesta de éxito silenciosa y sin correo", async () => {
    let n = 0;
    const f = setup({ link: async () => (++n === 1 ? okExisting() : fail("email_exists")) });
    expect(await signUpWithEmailCore(f.deps, signup())).toEqual({ ok: true });
    expect(f.queued).toHaveLength(0);
  });

  it("S1: la contraseña aleatoria es distinta en cada llamada", async () => {
    const pw = async () => {
      const f = setup({ link: okExisting() });
      await signUpWithEmailCore(f.deps, signup());
      return (f.updateUserById.mock.calls[0] as unknown as [string, { password: string }])[1].password;
    };
    expect(await pw()).not.toBe(await pw());
  });

  it("S1: sin fechas fiables (o con un formato raro) se trata como existente: falla cerrado", async () => {
    for (const user of [
      { id: "user-9", email_confirmed_at: null },
      { id: "user-9", email_confirmed_at: null, created_at: "no es una fecha", confirmation_sent_at: NEW_AT },
      { id: "user-9", email_confirmed_at: null, created_at: OLD_AT, confirmation_sent_at: null },
    ]) {
      const f = setup({ link: ok(user) });
      await signUpWithEmailCore(f.deps, signup());
      expect((f.updateUserById.mock.calls[0] as unknown as [string, { password: string }])[1].password).not.toBe(PW);
      expect(f.queued[0]!.render({ at: new Date() }).text).toContain("next=%2Frecuperar%2Fnueva%2F");
    }
  });

  it("S1: createdByThisCall acepta unos segundos de diferencia y nada más", () => {
    const at = (ms: number) => new Date(Date.parse(NEW_AT) + ms).toISOString();
    expect(createdByThisCall({ created_at: NEW_AT, confirmation_sent_at: NEW_AT })).toBe(true);
    expect(createdByThisCall({ created_at: NEW_AT, confirmation_sent_at: at(NEW_USER_WINDOW_MS) })).toBe(true);
    expect(createdByThisCall({ created_at: NEW_AT, confirmation_sent_at: at(NEW_USER_WINDOW_MS + 1) })).toBe(false);
    expect(createdByThisCall({ created_at: at(5000), confirmation_sent_at: NEW_AT })).toBe(false);
    expect(createdByThisCall({})).toBe(false);
  });

  it("S1: nueva y existente dan la misma respuesta y el mismo tiempo mínimo (no se enumeran cuentas)", async () => {
    const nueva = setup({ elapsed: 20 });
    const existente = setup({ link: okExisting(), elapsed: 300 });
    expect(await signUpWithEmailCore(existente.deps, signup())).toEqual(await signUpWithEmailCore(nueva.deps, signup()));
    expect(nueva.elapsed()).toBe(ACCESS_MIN_RESPONSE_MS);
    expect(existente.elapsed()).toBe(ACCESS_MIN_RESPONSE_MS);
  });

  it("H1: el correo sale a la dirección guardada en la cuenta (la que devuelve Auth), no a la escrita", async () => {
    const f = setup({ link: ok({ id: "user-1", email: "ana@example.com", email_confirmed_at: null, created_at: NEW_AT, confirmation_sent_at: NEW_AT }) });
    await signUpWithEmailCore(f.deps, signup({ email: "ANA@Example.com" }));
    expect(f.queued[0]!.to).toBe("ana@example.com");
    const g = setup({ link: ok({ id: "user-1", email: "stored@example.com" }) });
    await requestPasswordResetCore(g.deps, { email: "typed@example.com" });
    expect(g.queued[0]!.to).toBe("stored@example.com");
    expect(g.queued[0]!.render({ at: new Date() }).text).toContain("stored@example.com");
  });

  it("C1: el destino pedido (next) viaja en el redirectTo y en el enlace del correo; uno externo se descarta", async () => {
    const confirmUrl = (f: ReturnType<typeof setup>) => /https:\/\/\S+\/auth\/confirm\/\?\S+/.exec(f.queued[0]!.render({ at: new Date() }).text)![0];
    const f = setup();
    await signUpWithEmailCore(f.deps, signup({ next: "/app/planes/?x=1" }));
    const call = f.generateLink.mock.calls[0]![0] as { options: { redirectTo: string } };
    const inner = "/auth/continue/?next=" + encodeURIComponent("/app/planes/?x=1");
    expect(call.options.redirectTo).toBe(`${SITE}/auth/callback/?next=${encodeURIComponent(inner)}`);
    expect(new URL(confirmUrl(f)).searchParams.get("next")).toBe(inner);
    for (const bad of ["https://evil.example/", "//evil.example", "/\\evil.example", 5, null, "/" + "a".repeat(600)]) {
      const g = setup();
      await signUpWithEmailCore(g.deps, signup({ next: bad }));
      expect(new URL(confirmUrl(g)).searchParams.get("next")).toBe("/auth/continue/");
    }
  });

  it("C1: una cuenta existente sin confirmar sigue yendo a /recuperar/nueva/ aunque se pida otro destino", async () => {
    const f = setup({ link: okExisting() });
    await signUpWithEmailCore(f.deps, signup({ next: "/app/planes/" }));
    expect(f.queued[0]!.render({ at: new Date() }).text).toContain("next=%2Frecuperar%2Fnueva%2F");
  });

  it("nunca toca ni escribe en un usuario confirmado, ni le manda enlace", async () => {
    const f = setup({ link: ok({ id: "user-9", email_confirmed_at: "2026-11-01T00:00:00Z" }) });
    expect(await signUpWithEmailCore(f.deps, signup())).toEqual({ ok: true });
    expect(f.updateUserById).not.toHaveBeenCalled();
    expect(f.queued).toHaveLength(0);
    const g = setup({ link: fail("email_exists") });
    await signUpWithEmailCore(g.deps, signup());
    expect(g.updateUserById).not.toHaveBeenCalled();
  });

  it("si no se puede anular la contraseña de la cuenta existente, no se envía el enlace", async () => {
    const f = setup({ link: okExisting(), update: { error: { message: "x" } } });
    expect((await signUpWithEmailCore(f.deps, signup())).ok).toBe(false);
    expect(f.queued).toHaveLength(0);
  });

  it("si no se pueden guardar los datos de empresa de una cuenta nueva, el alta sigue (la bienvenida los pide)", async () => {
    const f = setup({ update: { error: { message: "x" } } });
    expect(await signUpWithEmailCore(f.deps, signup())).toEqual({ ok: true });
    expect(f.queued).toHaveLength(1);
    expect(f.events).toContain("auth_access_error");
  });

  it("contraseña rechazada al anularla en una cuenta existente: misma respuesta que un alta nueva, sin correo", async () => {
    const f = setup({ link: okExisting(), update: { error: { message: "Password is known to be weak", code: "weak_password" } as { message: string } } });
    expect(await signUpWithEmailCore(f.deps, signup())).toEqual({ ok: true });
    expect(f.queued).toHaveLength(0);
  });

  it("invitación pendiente: no se cambia su contraseña ni se envía enlace de alta, con la misma respuesta", async () => {
    const f = setup({ link: ok({ id: "user-7", email_confirmed_at: null, invited_at: "2026-11-30T00:00:00Z" }) });
    expect(await signUpWithEmailCore(f.deps, signup())).toEqual({ ok: true });
    expect(f.updateUserById).not.toHaveBeenCalled();
    expect(f.queued).toHaveLength(0);
  });

  it("correo ya registrado y confirmado: misma respuesta, sin correo y tiempo mínimo igual", async () => {
    const nuevo = setup({ elapsed: 300 });
    const existe = setup({ link: fail("email_exists"), elapsed: 20 });
    const a = await signUpWithEmailCore(nuevo.deps, signup());
    const b = await signUpWithEmailCore(existe.deps, signup());
    expect(b).toEqual(a);
    expect(existe.queued).toHaveLength(0);
    expect(nuevo.elapsed()).toBe(ACCESS_MIN_RESPONSE_MS);
    expect(existe.elapsed()).toBe(ACCESS_MIN_RESPONSE_MS);
  });

  it("también con el mensaje antiguo «already registered»", async () => {
    const f = setup({ link: fail("", 422, "A user with this email address has already been registered") });
    expect(await signUpWithEmailCore(f.deps, signup())).toEqual({ ok: true });
    expect(f.queued).toHaveLength(0);
  });

  it.each(["weak_password", "validation_failed"])("%s de generateLink (solo se comprueba con correos nuevos) → la MISMA respuesta y tiempo que un alta, sin correo", async (code) => {
    const f = setup({ link: fail(code), elapsed: 30 });
    expect(await signUpWithEmailCore(f.deps, signup())).toEqual({ ok: true });
    expect(f.queued).toHaveLength(0);
    expect(f.elapsed()).toBe(ACCESS_MIN_RESPONSE_MS);
  });

  it("Supabase caído o respuesta sin token → error genérico, nada encolado", async () => {
    for (const link of [fail("unexpected_failure", 500), ok({ id: "" }), () => Promise.reject(new Error("red"))]) {
      const f = setup({ link: link as never });
      const r = await signUpWithEmailCore(f.deps, signup());
      expect(r.ok).toBe(false);
      expect(f.queued).toHaveLength(0);
    }
  });

  it("reenviar (resend: true) vuelve a pedir el enlace de alta y encola otro correo", async () => {
    const f = setup();
    expect(await signUpWithEmailCore(f.deps, signup({ resend: true }))).toEqual({ ok: true });
    expect(f.generateLink).toHaveBeenCalledTimes(1);
    expect(f.queued[0]!.kind).toBe("auth_signup");
  });
});

describe("registro: validación en el servidor (mismas reglas que el formulario)", () => {
  it.each([
    [{ email: "no-es-correo" }, "email"],
    [{ email: 42 }, "email"],
    [{ password: "corta" }, "password"],
    [{ password: null }, "password"],
    [{ password: "x".repeat(201) }, "password"],
    [{ companyName: "   " }, "company"],
    [{ companyName: 7 }, "company"],
    [{ companyName: "x".repeat(161) }, "company"],
    [{ country: "" }, "country"],
    [{ country: "XX" }, "country"],
    [{ country: "de" }, "country"],
    [{ country: ["DE"] }, "country"],
    [{ vatNumber: "DE-1" + "9".repeat(30) }, "vat"],
    [{ vatNumber: "DE#123" }, "vat"],
    [{ vatNumber: 5 }, "vat"],
  ])("%j → error en %s y no llama a Supabase", async (over, field) => {
    const f = setup();
    expect(await signUpWithEmailCore(f.deps, signup(over))).toMatchObject({ ok: false, field });
    expect(f.generateLink).not.toHaveBeenCalled();
    expect(f.allowCalls).toEqual([]);
  });
  it("entrada que no es un objeto → error sin llamar a nada", async () => {
    const f = setup();
    expect((await signUpWithEmailCore(f.deps, "x")).ok).toBe(false);
    expect(f.generateLink).not.toHaveBeenCalled();
  });
  it("los errores salen en el idioma de la petición", async () => {
    const en = await signUpWithEmailCore(setup({ lang: "en" }).deps, signup({ country: "" }));
    const es = await signUpWithEmailCore(setup({ lang: "es" }).deps, signup({ country: "" }));
    expect(en).toMatchObject({ ok: false, field: "country", message: authCopy("en").validation.countryRequired });
    expect(es).toMatchObject({ ok: false, field: "country", message: authCopy("es").validation.countryRequired });
  });

  it("D-072: el alta no pide ni registra aceptaciones; las casillas que llegaran del cliente se ignoran y no viajan a GoTrue", async () => {
    for (const extra of [{}, { consent: false, terms: false, business: false }, { consent: true, terms: true, business: true, privacy_accepted: true, terms_accepted: true }]) {
      const f = setup();
      expect(await signUpWithEmailCore(f.deps, signup(extra)), JSON.stringify(extra)).toEqual({ ok: true });
      const data = (f.generateLink.mock.calls[0]![0] as { options: { data: Record<string, unknown> } }).options.data;
      expect(data).toEqual({ lang: "en" });
      const meta = (f.updateUserById.mock.calls[0] as unknown as [string, { user_metadata: Record<string, unknown> }])[1].user_metadata;
      expect(Object.keys(meta).sort()).toEqual(["company_name", "country_of_establishment", "vat_number"]);
    }
  });
});

describe("límites", () => {
  it("claves: IP, correo normalizado por operación y tope global", async () => {
    const f = setup();
    await signUpWithEmailCore(f.deps, signup());
    expect(f.allowCalls).toEqual(["ip:203.0.113.7", "ip_hour:203.0.113.7", "ip_email:203.0.113.7|signup:ana@example.com", "email:signup:ana@example.com", "email_day:signup:ana@example.com", "global:access"]);
    const g = setup();
    await requestPasswordResetCore(g.deps, { email: " ANA@example.com" });
    expect(g.allowCalls).toEqual(["ip:203.0.113.7", "ip_hour:203.0.113.7", "ip_email:203.0.113.7|recovery:ana@example.com", "email:recovery:ana@example.com", "email_day:recovery:ana@example.com", "global:access"]);
  });

  it("IPv6 agrupada por /48", () => {
    expect(ipLimitKey("2001:db8:aa:bb::/64")).toBe("2001:db8:aa::/48");
    expect(ipLimitKey("203.0.113.7")).toBe("203.0.113.7");
  });

  it("correo normalizado solo para la clave: sin +alias; en gmail/googlemail, sin puntos", () => {
    expect(limitEmailKey("Ana.Perez+promo@GoogleMail.com")).toBe("anaperez@gmail.com");
    expect(limitEmailKey("a.n.a@gmail.com")).toBe("ana@gmail.com");
    expect(limitEmailKey("ana.perez+x@empresa.es")).toBe("ana.perez@empresa.es");
  });

  it("alias de un mismo buzón comparten el límite por dirección", async () => {
    const f = setup();
    await requestPasswordResetCore(f.deps, { email: "ana.perez+1@gmail.com" });
    await requestPasswordResetCore(f.deps, { email: "anaperez+2@gmail.com" });
    expect(f.allowCalls.filter((c) => c.startsWith("email:"))).toEqual(["email:recovery:anaperez@gmail.com", "email:recovery:anaperez@gmail.com"]);
  });

  it.each(["unknown", "invalid"])("sin IP fiable (%s): no se usa una clave de IP compartida, sino un límite más estricto por correo", async (ip) => {
    const f = setup({ ip });
    await signUpWithEmailCore(f.deps, signup());
    expect(f.allowCalls).toEqual(["email_strict:signup:ana@example.com", "email_day:signup:ana@example.com", "global:access"]);
  });

  it.each(["ip", "ip_hour", "email", "ip_email", "email_strict"])("límite de %s superado → «too many», sin llamar a Supabase", async (scope) => {
    const ip = scope === "email_strict" ? "unknown" : "203.0.113.7";
    const f = setup({ ip, allow: (s) => s !== scope });
    expect(await signUpWithEmailCore(f.deps, signup())).toMatchObject({ ok: false, message: expect.stringMatching(/too many/i) });
    expect(f.generateLink).not.toHaveBeenCalled();
    const g = setup({ ip, allow: (s) => s !== scope });
    expect(await requestPasswordResetCore(g.deps, { email: "ana@example.com" })).toMatchObject({ ok: false, message: expect.stringMatching(/too many/i) });
    expect(g.generateLink).not.toHaveBeenCalled();
  });

  it("S3: tope global superado (falla cerrado): «no disponible ahora, inténtalo más tarde» sincero, mismo tiempo, sin llamar a Supabase ni enviar, con registro", async () => {
    for (const run of [(d: AccessDeps) => signUpWithEmailCore(d, signup()), (d: AccessDeps) => requestPasswordResetCore(d, { email: "ana@example.com" })]) {
      const f = setup({ allow: (s) => s !== "global" });
      const r = await run(f.deps);
      expect(r).toEqual({ ok: false, message: authCopy("en").server.temporarilyUnavailable });
      expect(authCopy("en").server.temporarilyUnavailable).toMatch(/temporarily unavailable.*later/i);
      expect(r).not.toEqual({ ok: false, message: authCopy("en").server.tooMany });
      expect(f.generateLink).not.toHaveBeenCalled();
      expect(f.queued).toHaveLength(0);
      expect(f.events).toContain("auth_access_global_limit");
      expect(f.elapsed()).toBe(ACCESS_MIN_RESPONSE_MS);
    }
  });
});

describe("S3: el tope global no depende de la cuenta (no revela nada) y es el mismo en español", () => {
  it("con el global agotado, un correo con cuenta y uno sin ella reciben la misma respuesta", async () => {
    const a = setup({ allow: (s) => s !== "global", link: ok() });
    const b = setup({ allow: (s) => s !== "global", link: fail("email_exists") });
    expect(await signUpWithEmailCore(a.deps, signup())).toEqual(await signUpWithEmailCore(b.deps, signup()));
    const es = setup({ allow: (s) => s !== "global", lang: "es" });
    expect(await requestPasswordResetCore(es.deps, { email: "ana@example.com" })).toEqual({ ok: false, message: authCopy("es").server.temporarilyUnavailable });
  });
});

describe("restablecer contraseña con Resend", () => {
  it("generateLink(recovery) y nuestro correo con /auth/confirm/?type=recovery&next=/recuperar/nueva/", async () => {
    const f = setup();
    expect(await requestPasswordResetCore(f.deps, { email: "ana@example.com" })).toEqual({ ok: true });
    expect(f.generateLink).toHaveBeenCalledWith({ type: "recovery", email: "ana@example.com", options: { redirectTo: `${SITE}/auth/callback/?next=%2Frecuperar%2Fnueva%2F` } });
    expect(f.updateUserById).not.toHaveBeenCalled();
    expect(f.queued).toHaveLength(1);
    expect(f.queued[0]).toMatchObject({ userId: "user-1", kind: "auth_recovery", to: "ana@example.com" });
    const mail = f.queued[0]!.render({ at: new Date() });
    expect(mail.text).toContain(`${SITE}/auth/confirm/?token_hash=${HASH}&type=recovery&next=%2Frecuperar%2Fnueva%2F`);
    expect(mail.text).toContain("ana@example.com");
    expect(mail.subject).toBe("Choose a new password");
  });

  it("en español, asunto y texto españoles", async () => {
    const f = setup({ lang: "es" });
    await requestPasswordResetCore(f.deps, { email: "ana@example.com" });
    expect(f.queued[0]!.render({ at: new Date() }).subject).toBe("Crea una contraseña nueva");
  });

  it("respuesta idéntica (y mismo tiempo mínimo) exista o no la cuenta, o si Supabase falla", async () => {
    const results = [];
    for (const link of [ok(), fail("user_not_found", 404), fail("unexpected_failure", 500), () => Promise.reject(new Error("red"))] as const) {
      const f = setup({ link: link as never, elapsed: 50 });
      results.push(await requestPasswordResetCore(f.deps, { email: "ana@example.com" }));
      expect(f.elapsed()).toBe(ACCESS_MIN_RESPONSE_MS);
    }
    expect(new Set(results.map((r) => JSON.stringify(r)))).toEqual(new Set([JSON.stringify({ ok: true })]));
  });

  it("correo mal escrito → error en el campo, sin llamar a nada", async () => {
    const f = setup();
    expect(await requestPasswordResetCore(f.deps, { email: "ana" })).toMatchObject({ ok: false, field: "email" });
    expect(f.generateLink).not.toHaveBeenCalled();
  });
});

describe("failOpenStore: el correo de acceso sale aunque email_log no responda (el tope global sigue aplicándose antes)", () => {
  it("si la reserva falla, se reserva sin registro (claimed) y finish no lanza", async () => {
    const events: string[] = [];
    const broken: EmailLogStore = {
      claim: async () => {
        throw new Error("email_log_claim");
      },
      finish: async () => {
        throw new Error("email_log_finish");
      },
    };
    const store = failOpenStore(broken, () => "id-1", (e) => void events.push(e));
    const c = await store.claim({ userId: "u", kind: "auth_signup", dedupeKey: "k" });
    expect(c).toMatchObject({ id: "id-1", outcome: "claimed" });
    await expect(store.finish("id-1", { status: "failed" })).resolves.toBeUndefined();
    expect(events).toEqual(["email_log_unavailable"]);
  });
  it("si la reserva responde, se respeta (duplicate/suppressed no envían)", async () => {
    const okStore: EmailLogStore = { claim: async () => ({ id: "r", outcome: "suppressed", attempts: 0, createdAt: new Date() }), finish: async () => {} };
    expect((await failOpenStore(okStore, () => "x").claim({ userId: "u", kind: "auth_recovery", dedupeKey: "k" })).outcome).toBe("suppressed");
  });
});

describe("sin modo Resend (sin RESEND_API_KEY o sin clave de servicio)", () => {
  it("las acciones no llaman a nada y dicen «no disponible»: el formulario usa Supabase desde el navegador, como antes", async () => {
    const f = setup({ admin: false });
    expect(await signUpWithEmailCore(f.deps, signup())).toMatchObject({ ok: false, message: expect.stringMatching(/not available/) });
    expect(await requestPasswordResetCore(f.deps, { email: "ana@example.com" })).toMatchObject({ ok: false, message: expect.stringMatching(/not available/) });
    expect(f.allowCalls).toEqual([]);
  });
});

describe("R2: enlace de contraseña pedido desde la sesión abierta (requestOwnPasswordLinkCore)", () => {
  const input = { userId: "user-1", email: "ana@example.com" };
  const own = (email = "ana@example.com") => ok({ id: "user-1", email, created_at: OLD_AT });

  it("envía el enlace al correo de la cuenta, con presupuesto propio por titular (user_day) y el tope global; sin límites de IP ni de dirección", async () => {
    const s = setup({ link: own() });
    expect(await requestOwnPasswordLinkCore(s.deps, input)).toEqual({ ok: true });
    expect(s.allowCalls).toEqual(["user_day:pw-link:user-1", "global:access"]);
    expect(s.generateLink).toHaveBeenCalledTimes(1);
    expect(s.queued).toHaveLength(1);
    expect(s.queued[0]).toMatchObject({ userId: "user-1", kind: "auth_recovery", to: "ana@example.com" });
    // G2: el hueco en email_log se reserva ANTES de generar el enlace (que rota el token), y el envío usa esa reserva.
    expect(s.order).toEqual(["reserve", "generateLink", "send"]);
    expect(s.reserved).toHaveLength(1);
    // Holgura sobre el tope de la recuperación pública para que ese tope agotado no deje sin enlace a su titular.
    expect(s.reserved[0]!.dailyMax).toBe(OWN_LINK_DAILY_MAX);
    expect(OWN_LINK_DAILY_MAX).toBeGreaterThan(ACCESS_DAILY_MAX);
  });
  it("sin respuesta artificial: no iguala tiempos (no hay nada que ocultar a quien ya está identificado)", async () => {
    const s = setup({ link: own() });
    await requestOwnPasswordLinkCore(s.deps, input);
    expect(s.sleep).not.toHaveBeenCalled();
  });
  it("el presupuesto de la recuperación pública (por dirección y diario) no afecta al enlace propio, y a la inversa no se gasta", async () => {
    const s = setup({ link: own(), allow: (scope) => scope !== "email" && scope !== "email_day" && scope !== "ip" && scope !== "ip_hour" });
    expect(await requestOwnPasswordLinkCore(s.deps, input)).toEqual({ ok: true });
    expect(s.allowCalls.some((c) => c.startsWith("email"))).toBe(false);
  });
  it("tope diario del titular agotado: error sincero (no «enviado») y no llama a Auth", async () => {
    const s = setup({ allow: (scope) => scope !== "user_day" });
    expect(await requestOwnPasswordLinkCore(s.deps, input)).toEqual({ ok: false, message: authCopy("en").server.tooMany });
    expect(s.generateLink).not.toHaveBeenCalled();
    expect(s.queued).toEqual([]);
  });
  it("tope global agotado: «no disponible ahora», sin llamar a Auth ni enviar", async () => {
    const s = setup({ allow: (scope) => scope !== "global", lang: "es" });
    expect(await requestOwnPasswordLinkCore(s.deps, input)).toEqual({ ok: false, message: authCopy("es").server.temporarilyUnavailable });
    expect(s.generateLink).not.toHaveBeenCalled();
    expect(s.queued).toEqual([]);
  });
  it.each([
    ["Auth devuelve un error", fail("over_email_send_rate_limit", 429)],
    ["Auth no devuelve token", { data: { properties: null, user: { id: "user-1" } }, error: null } as unknown as LinkReply],
    ["el usuario del enlace no es el titular de la sesión", ok({ id: "otro", email: "ana@example.com" })],
  ])("fallo real, no el «enviado» anónimo: %s", async (_name, link) => {
    const s = setup({ link });
    expect(await requestOwnPasswordLinkCore(s.deps, input)).toEqual({ ok: false, message: authCopy("en").server.failed });
    expect(s.queued).toEqual([]);
  });
  it("un fallo de red al pedir el enlace también se cuenta, en el idioma de la persona", async () => {
    const s = setup({
      lang: "es",
      link: async () => {
        throw new Error("red");
      },
    });
    expect(await requestOwnPasswordLinkCore(s.deps, input)).toEqual({ ok: false, message: authCopy("es").server.failed });
  });
  it("G2: si el presupuesto de email_log rechaza la reserva NO se genera el enlace (no se rota el token) y se dice la verdad", async () => {
    const s = setup({ link: own(), reserve: "suppressed" });
    expect(await requestOwnPasswordLinkCore(s.deps, input)).toEqual({ ok: false, message: authCopy("en").server.tooMany });
    expect(s.generateLink).not.toHaveBeenCalled();
    expect(s.queued).toEqual([]);
    expect(s.order).toEqual(["reserve"]);
  });
  it("G2: sin registro de envíos (reserva no disponible) tampoco se genera el enlace", async () => {
    const s = setup({ link: own(), reserve: "unavailable", lang: "es" });
    expect(await requestOwnPasswordLinkCore(s.deps, input)).toEqual({ ok: false, message: authCopy("es").server.temporarilyUnavailable });
    expect(s.generateLink).not.toHaveBeenCalled();
    const n = setup({ link: own(), noReserveHook: true });
    expect(await requestOwnPasswordLinkCore(n.deps, input)).toMatchObject({ ok: false });
    expect(n.generateLink).not.toHaveBeenCalled();
  });
  it("G2: si generar el enlace falla después de reservar, la reserva se libera (anotada como fallida) y no se envía nada", async () => {
    const s = setup({ link: fail("over_email_send_rate_limit", 429) });
    expect(await requestOwnPasswordLinkCore(s.deps, input)).toEqual({ ok: false, message: authCopy("en").server.failed });
    expect(s.order).toEqual(["reserve", "generateLink", "release"]);
    expect(s.released()).toBe(1);
    expect(s.queued).toEqual([]);
    const thrown = setup({
      link: async () => {
        throw new Error("red");
      },
    });
    await requestOwnPasswordLinkCore(thrown.deps, input);
    expect(thrown.order).toEqual(["reserve", "generateLink", "release"]);
  });
  it("G2: la recuperación pública no conoce al titular antes de generar el enlace, así que su tope en email_log cubre también el enlace propio (10 + 5): nunca lo rechaza antes que los límites en memoria", async () => {
    const s = setup({ link: ok({ id: "user-1", email: "ana@example.com", created_at: OLD_AT }) });
    await requestPasswordResetCore(s.deps, { email: "ana@example.com" });
    expect(s.queued).toHaveLength(1);
    expect(s.queued[0]!.dailyMax).toBe(OWN_LINK_DAILY_MAX);
    expect(OWN_LINK_DAILY_MAX).toBe(ACCESS_DAILY_MAX + 5);
  });
  it("sin modo Resend (sin clave de servicio) no hay enlace propio", async () => {
    const s = setup({ admin: false });
    expect(await requestOwnPasswordLinkCore(s.deps, input)).toMatchObject({ ok: false });
    expect(s.allowCalls).toEqual([]);
  });
});
