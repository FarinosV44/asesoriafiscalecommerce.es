import { describe, expect, it } from "vitest";
import { signUpWithEmailCore, requestPasswordResetCore, type AccessDeps, type AdminLinkApi } from "@/server/auth/email-access";
import { allowAccess } from "@/server/auth/limiters";
import { syncProfileFromSignup, type ProfileSyncClient } from "@/server/auth/profile-sync";

/**
 * Reproducción de la auditoría S1 (toma de cuenta por pre-registro) contra un modelo de GoTrue: `generateLink(signup)` crea el
 * usuario sin confirmar o, si ya existe sin confirmar, MEZCLA los metadatos, deja la contraseña como estaba y rota el token
 * (solo vale el último); `created_at` es el de la creación y `confirmation_sent_at`, el de esta llamada. `verifyOtp` confirma.
 *
 * Re-auditoría de U4 (S1): una actualización de contraseña con `auth.admin` BORRA los tokens de un solo uso del usuario
 * (GoTrue `UpdatePassword`: internal/api/admin.go:267-270, internal/models/user.go:497-526) y un `null` en `user_metadata` borra
 * la clave (`UpdateUserMetaData`, user.go:230-243). El modelo lo reproduce: un correo enviado con un token anterior a esa
 * actualización no se puede verificar.
 */
function fakeGoTrue() {
  type U = { id: string; password: string; confirmed: boolean; token: string | null; meta: Record<string, unknown>; createdAt: string };
  const users = new Map<string, U>();
  let seq = 0;
  let now = Date.parse("2026-12-05T10:00:00.000Z");
  const iso = () => new Date(now).toISOString();
  const calls: string[] = [];
  const merge = (meta: Record<string, unknown>, patch: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) delete meta[k];
      else meta[k] = v;
    }
  };
  const admin = {
    async generateLink(p: { email: string; password?: string; options: { data?: Record<string, unknown> } }) {
      calls.push("generateLink");
      const key = p.email.trim().toLowerCase();
      let u = users.get(key);
      if (u?.confirmed) return { data: { properties: null, user: null }, error: { code: "email_exists", status: 422, message: "exists" } };
      if (!u) {
        u = { id: `user-${++seq}`, password: p.password!, confirmed: false, token: null, meta: {}, createdAt: iso() };
        users.set(key, u);
      }
      u.token = `tok${String(++seq).padStart(4, "0")}`.padEnd(40, "a");
      merge(u.meta, p.options.data ?? {});
      return { data: { properties: { hashed_token: u.token }, user: { id: u.id, email: key, email_confirmed_at: null, confirmed_at: null, created_at: u.createdAt, confirmation_sent_at: iso() } }, error: null };
    },
    async updateUserById(id: string, attrs: { password?: string; user_metadata?: Record<string, unknown> }) {
      calls.push("updateUserById");
      for (const u of users.values())
        if (u.id === id) {
          if (attrs.password) {
            u.password = attrs.password;
            u.token = null; // GoTrue UpdatePassword: ClearAllOneTimeTokensForUser
          }
          if (attrs.user_metadata) merge(u.meta, attrs.user_metadata);
        }
      return { error: null };
    },
  } as unknown as AdminLinkApi;
  const verifySignup = (tokenHash: string) => {
    for (const u of users.values())
      if (u.token === tokenHash) {
        u.token = null;
        u.confirmed = true;
        return u;
      }
    return null;
  };
  const passwordLogin = (email: string, pw: string) => {
    const u = users.get(email.toLowerCase());
    return !!u && u.confirmed && u.password === pw;
  };
  return { admin, calls, verifySignup, passwordLogin, advance: (ms: number) => void (now += ms) };
}

type Mail = { to: string; tokenHash: string; next: string };
function deps(admin: AdminLinkApi, ip: string, inbox: Mail[], allow: AccessDeps["allow"] = () => true): AccessDeps {
  let clock = 0;
  return {
    admin,
    queueEmail: (req) => {
      const text = req.render({ at: new Date() }).text;
      const link = new URL(/https:\/\/\S+\/auth\/confirm\/\?\S+/.exec(text)![0]);
      inbox.push({ to: req.to ?? "", tokenHash: link.searchParams.get("token_hash")!, next: link.searchParams.get("next")! });
    },
    allow,
    ip,
    siteUrl: "https://asesoriafiscalecommerce.es",
    lang: "en",
    now: () => clock,
    sleep: async (ms) => {
      clock += ms;
    },
    log: () => {},
  };
}

describe("S1: un segundo alta sobre una cuenta sin confirmar no la toma", () => {
  const victim = { email: "cfo@victim.example", password: "victim chosen passphrase", consent: true, terms: true, business: true, companyName: "Victim GmbH", country: "DE", vatNumber: "DE123456789" };
  const attacker = { ...victim, password: "attacker passphrase 123", companyName: "Attacker Ltd", country: "MT", vatNumber: "MT99999999" };

  it("la contraseña y la empresa del atacante no llegan a la cuenta de la víctima; el correo lleva a elegir contraseña", async () => {
    const g = fakeGoTrue();
    const inbox: Mail[] = [];
    expect(await signUpWithEmailCore(deps(g.admin, "198.51.100.10", inbox), victim)).toEqual({ ok: true });
    g.advance(3_600_000);
    expect(await signUpWithEmailCore(deps(g.admin, "203.0.113.66", inbox), attacker)).toEqual({ ok: true });

    expect(inbox.map((m) => m.to)).toEqual([victim.email, victim.email]);
    // El primer enlace ya no vale (token rotado); el segundo lleva a /recuperar/nueva/ para fijar la contraseña.
    expect(g.verifySignup(inbox[0]!.tokenHash)).toBeNull();
    expect(inbox[1]!.next).toBe("/recuperar/nueva/");
    const confirmed = g.verifySignup(inbox[1]!.tokenHash);
    expect(confirmed).not.toBeNull();
    // Ni el atacante ni la víctima pueden entrar con las contraseñas escritas: la cuenta tiene una aleatoria.
    expect(g.passwordLogin(victim.email, attacker.password)).toBe(false);
    expect(g.passwordLogin(victim.email, victim.password)).toBe(false);

    // Los datos de empresa del atacante no están en los metadatos, así que /auth/continue/ no los copia al perfil.
    const profile: Record<string, unknown> = { company_name: null, country_of_establishment: null, vat_number: null };
    const client = {
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: profile }) }) }),
        update: (patch: Record<string, unknown>) => ({ eq: async () => (Object.assign(profile, patch), { error: null }) }),
      }),
    } as unknown as ProfileSyncClient;
    await syncProfileFromSignup(client, { id: confirmed!.id, user_metadata: confirmed!.meta });
    expect(JSON.stringify(profile)).not.toMatch(/Attacker|MT99999999/);
    expect(profile.country_of_establishment).not.toBe("MT");
  });

  it("re-auditoría S1: «Reenviar» (mismo titular, 60 s después) manda un enlace que se puede verificar y lleva a elegir contraseña", async () => {
    const g = fakeGoTrue();
    const inbox: Mail[] = [];
    await signUpWithEmailCore(deps(g.admin, "198.51.100.10", inbox), victim);
    g.advance(60_000);
    await signUpWithEmailCore(deps(g.admin, "198.51.100.10", inbox), { ...victim, resend: true });
    expect(inbox).toHaveLength(2);
    expect(g.verifySignup(inbox[0]!.tokenHash)).toBeNull();
    expect(inbox[1]!.next).toBe("/recuperar/nueva/");
    expect(g.verifySignup(inbox[1]!.tokenHash)).not.toBeNull();
  });

  it("re-auditoría S1: el correo sale DESPUÉS de la última escritura con auth.admin (nada puede borrar su token)", async () => {
    const g = fakeGoTrue();
    const inbox: Mail[] = [];
    await signUpWithEmailCore(deps(g.admin, "198.51.100.10", inbox), victim);
    g.calls.length = 0;
    g.advance(60_000);
    await signUpWithEmailCore(deps(g.admin, "198.51.100.10", inbox), victim);
    // Último paso de auth.admin = generateLink; la contraseña aleatoria se pone antes.
    expect(g.calls.at(-1)).toBe("generateLink");
    expect(g.calls).toContain("updateUserById");
  });

  it("re-auditoría S1 (atacante primero): la empresa de quien se registró antes no sobrevive al alta del titular", async () => {
    const g = fakeGoTrue();
    const inbox: Mail[] = [];
    expect(await signUpWithEmailCore(deps(g.admin, "203.0.113.66", inbox), attacker)).toEqual({ ok: true });
    g.advance(3_600_000);
    expect(await signUpWithEmailCore(deps(g.admin, "198.51.100.10", inbox), victim)).toEqual({ ok: true });
    // Solo vale el enlace del titular; lleva a elegir contraseña y los metadatos ya no tienen la empresa del atacante.
    expect(g.verifySignup(inbox[0]!.tokenHash)).toBeNull();
    const confirmed = g.verifySignup(inbox[1]!.tokenHash);
    expect(confirmed).not.toBeNull();
    expect(inbox[1]!.next).toBe("/recuperar/nueva/");
    expect(JSON.stringify(confirmed!.meta)).not.toMatch(/Attacker|MT99999999/);
    expect(confirmed!.meta).not.toHaveProperty("company_name");
    expect(confirmed!.meta).not.toHaveProperty("country_of_establishment");
    expect(confirmed!.meta).not.toHaveProperty("vat_number");
    expect(g.passwordLogin(victim.email, attacker.password)).toBe(false);
  });

  it("re-auditoría S1: una dirección con el tope diario agotado no llega a generateLink (no se le rota el token)", async () => {
    const g = fakeGoTrue();
    const inbox: Mail[] = [];
    await signUpWithEmailCore(deps(g.admin, "198.51.100.10", inbox), victim);
    g.calls.length = 0;
    g.advance(60_000);
    const capped: AccessDeps["allow"] = (scope) => scope !== "email_day";
    const r = await signUpWithEmailCore(deps(g.admin, "203.0.113.66", inbox, capped), attacker);
    expect(r).toMatchObject({ ok: false, message: expect.stringMatching(/too many/i) });
    expect(g.calls).toEqual([]);
    expect(inbox).toHaveLength(1);
    // El enlace que ya tenía el titular sigue valiendo.
    expect(g.verifySignup(inbox[0]!.tokenHash)).not.toBeNull();
    // Lo mismo en la recuperación de contraseña.
    const g2 = fakeGoTrue();
    const r2 = await requestPasswordResetCore(deps(g2.admin, "203.0.113.66", [], capped), { email: victim.email });
    expect(r2).toMatchObject({ ok: false });
    expect(g2.calls).toEqual([]);
  });

  it("el alta normal sigue funcionando: la víctima entra con su contraseña y su empresa llega al perfil", async () => {
    const g = fakeGoTrue();
    const inbox: Mail[] = [];
    await signUpWithEmailCore(deps(g.admin, "198.51.100.10", inbox), victim);
    expect(inbox[0]!.next).toBe("/auth/continue/");
    const confirmed = g.verifySignup(inbox[0]!.tokenHash);
    expect(g.passwordLogin(victim.email, victim.password)).toBe(true);
    expect(confirmed!.meta).toMatchObject({ company_name: "Victim GmbH", country_of_establishment: "DE", vat_number: "DE123456789" });
  });
});

describe("S3: el tope global agotado ya no es un éxito silencioso", () => {
  it("100 peticiones de 10 IP agotan la hora; quien llega después recibe «temporalmente no disponible», no «revisa tu correo»", async () => {
    const g = fakeGoTrue();
    const junk: Mail[] = [];
    // 10 IP × 10 = 100 correos, pero cada IP solo puede gastar una quinta parte del global por hora (20): ninguna IP agota sola.
    for (let ip = 1; ip <= 10; ip++)
      for (let i = 0; i < 10; i++) await requestPasswordResetCore(deps(g.admin, `198.51.100.${ip}`, junk, (s, k) => allowAccess(s, k, { RATE_LIMIT_AUTH_EMAIL_PER_HOUR: "100" } as unknown as NodeJS.ProcessEnv, Date.parse("2026-12-05T10:00:00Z"))), { email: `x${ip}-${i}@junk.example` });
    const inbox: Mail[] = [];
    const legit = { email: "new.client@company.example", password: "a long and safe passphrase", consent: true, terms: true, business: true, companyName: "Real GmbH", country: "DE" };
    const r = await signUpWithEmailCore(deps(g.admin, "192.0.2.200", inbox, (s, k) => allowAccess(s, k, { RATE_LIMIT_AUTH_EMAIL_PER_HOUR: "100" } as unknown as NodeJS.ProcessEnv, Date.parse("2026-12-05T10:00:00Z"))), legit);
    expect(r).toMatchObject({ ok: false, message: expect.stringMatching(/temporarily unavailable/i) });
    expect(inbox).toHaveLength(0);
  });

  it("una sola IP se queda en una quinta parte del presupuesto global y deja pasar a las demás", async () => {
    const g = fakeGoTrue();
    const env = { RATE_LIMIT_AUTH_EMAIL_PER_HOUR: "100" } as unknown as NodeJS.ProcessEnv;
    const t = Date.parse("2026-12-05T11:00:00Z");
    const allow: AccessDeps["allow"] = (s, k) => allowAccess(s, k, env, t);
    const inbox: Mail[] = [];
    const results: string[] = [];
    // El límite corto por IP (10 cada 15 min) ya frena antes; con relojes distintos se ve el tope horario: se llama al limitador directamente.
    for (let i = 0; i < 25; i++) results.push(allowAccess("ip_hour", "203.0.113.9", env, t + i) ? "ok" : "no");
    expect(results.filter((r) => r === "ok")).toHaveLength(20);
    // Otra IP sigue pudiendo registrarse.
    const r = await signUpWithEmailCore(deps(g.admin, "203.0.113.10", inbox, allow), { email: "ok@company.example", password: "a long and safe passphrase", consent: true, terms: true, business: true, companyName: "Real GmbH", country: "DE" });
    expect(r).toEqual({ ok: true });
    expect(inbox).toHaveLength(1);
  });
});
