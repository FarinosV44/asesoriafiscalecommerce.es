import http from "node:http";

/**
 * Supabase simulado para los E2E que necesitan una SESIÓN en el servidor (el proxy y la guarda de /admin hablan con Auth y
 * PostgREST desde el servidor, no desde el navegador, así que page.route no sirve): GoTrue (`GET /auth/v1/user`) y
 * PostgREST (`GET /rest/v1/staff`, la fila propia por RLS). La persona es la del `sub` del JWT de la cabecera
 * Authorization; el JWT lo fabrica `sessionCookie` (la firma no se comprueba: `getClaims` con HS256 cae a `getUser`).
 * El servidor de la aplicación se arranca con NEXT_PUBLIC_SUPABASE_URL apuntando a este puerto (ver el spec que lo usa).
 */
const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();

export interface MockPerson {
  email: string;
  factors: { id: string; factor_type: "totp"; status: "verified" | "unverified" }[];
  staff: { role: string; active: boolean; totp_factor_id: string | null } | null;
}

const F1 = "f0000000-0000-4000-8000-000000000001";
const F2 = "f0000000-0000-4000-8000-000000000002";
const verified = (id: string) => ({ id, factor_type: "totp" as const, status: "verified" as const });

/** Clave del caso → persona (su `sub` se deriva de la posición). */
export const PEOPLE: Record<string, MockPerson> = {
  client: { email: "cliente@example.test", factors: [], staff: null },
  support: { email: "soporte@example.test", factors: [verified(F1)], staff: { role: "support", active: true, totp_factor_id: F1 } },
  professional: { email: "pro@example.test", factors: [verified(F1)], staff: { role: "professional", active: true, totp_factor_id: F1 } },
  "admin-inactive": { email: "baja@example.test", factors: [verified(F1)], staff: { role: "admin", active: false, totp_factor_id: F1 } },
  "admin-extra-factor": { email: "extra@example.test", factors: [verified(F1), verified(F2)], staff: { role: "admin", active: true, totp_factor_id: F1 } },
  "admin-unbound": { email: "sinvinculo@example.test", factors: [verified(F1)], staff: { role: "admin", active: true, totp_factor_id: null } },
  /** Administrador verificado: solo le falta el segundo factor reciente (el proxy lo redirige al desafío con destino fijo). */
  "admin-stale-totp": { email: "admin@example.test", factors: [verified(F1)], staff: { role: "admin", active: true, totp_factor_id: F1 } },
};

const subId = (key: string) => `00000000-0000-4000-8000-${String(Object.keys(PEOPLE).indexOf(key) + 1).padStart(12, "0")}`;
const SUBS = Object.fromEntries(Object.keys(PEOPLE).map((k) => [subId(k), k]));

const b64u = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");

/** Valor de la cabecera Cookie de @supabase/ssr para esa persona (proyecto 127.0.0.1 → sb-127-auth-token). */
export function sessionCookie(key: keyof typeof PEOPLE, opts: { aal?: "aal1" | "aal2"; totpAgeH?: number | null } = {}): string {
  const nowS = Math.floor(Date.now() / 1000);
  const sub = subId(key);
  const amr: { method: string; timestamp: number }[] = [{ method: "password", timestamp: nowS - 60 }];
  if (opts.totpAgeH !== null && opts.totpAgeH !== undefined) amr.push({ method: "totp", timestamp: nowS - Math.round(opts.totpAgeH * 3600) });
  const payload = { sub, aud: "authenticated", role: "authenticated", exp: nowS + 3600, iat: nowS - 60, aal: opts.aal ?? "aal1", amr, session_id: `s-${key}`, is_anonymous: false };
  const jwt = `${b64u({ alg: "HS256", typ: "JWT" })}.${b64u(payload)}.c2ln`;
  const session = { access_token: jwt, token_type: "bearer", expires_in: 3600, expires_at: nowS + 3600, refresh_token: `r-${key}`, user: { id: sub, aud: "authenticated", role: "authenticated" } };
  return `sb-127-auth-token=base64-${b64u(session)}`;
}

const subOf = (authorization: string | undefined): string | null => {
  const m = /^Bearer\s+(.+)$/.exec(authorization ?? "");
  if (!m) return null;
  try {
    return (JSON.parse(Buffer.from(m[1].split(".")[1], "base64url").toString()) as { sub?: string }).sub ?? null;
  } catch {
    return null;
  }
};

/** Gancho opcional de un spec: atiende rutas propias (PostgREST rpc, tablas) con el cuerpo ya leído; devuelve true si respondió. */
export type MockExtra = (req: http.IncomingMessage, url: URL, body: unknown, send: (status: number, body: unknown) => void) => boolean;

export function startMockSupabase(port: number, extra?: MockExtra): Promise<http.Server> {
  const now = Date.now();
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    const key = SUBS[subOf(req.headers.authorization) ?? ""];
    const person = key ? PEOPLE[key] : null;
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (url.pathname === "/auth/v1/user" && req.method === "GET") {
      if (!person) return send(401, { code: 401, error_code: "bad_jwt", msg: "invalid JWT" });
      return send(200, {
        id: subId(key), aud: "authenticated", role: "authenticated", email: person.email, email_confirmed_at: iso(now - 60 * DAY),
        app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, identities: [], created_at: iso(now - 60 * DAY),
        updated_at: iso(now - DAY), is_anonymous: false,
        factors: person.factors.map((f) => ({ ...f, friendly_name: "TOTP", created_at: iso(now - 30 * DAY), updated_at: iso(now - 30 * DAY) })),
      });
    }
    if (url.pathname === "/rest/v1/staff" && req.method === "GET") return send(200, person?.staff ? [person.staff] : []);
    if (!extra) return send(404, { message: "mock: not handled" });
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      let body: unknown = null;
      try {
        body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : null;
      } catch {
        /* cuerpo no JSON */
      }
      if (!extra(req, url, body, send)) send(404, { message: "mock: not handled" });
    });
    return undefined;
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}
