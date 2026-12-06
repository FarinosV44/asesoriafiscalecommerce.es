/**
 * R1 (LAUNCH-PLAN §7, D-077): el limitador en memoria no se puede vaciar con una avalancha de claves de otro ámbito.
 *
 * Antes había UN mapa compartido de 50.000 claves que expulsaba la más antigua: unas 50.000 claves nuevas (por ejemplo
 * `lead:<IPv6 /64>` cambiando de IP) devolvían el cupo a todos los demás limitadores (registro, recuperación, correo, escrituras de la app).
 * Ahora cada ámbito (el prefijo antes de los primeros «:») tiene su mapa, y los de alto valor fallan CERRADO cuando se llenan: nunca
 * liberan el cupo de quien está limitado.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { allow, exhausted, MAX_KEYS, rateLimitSize, resetRateLimits, scopePolicy } from "@/lib/leads/rate-limit";
import { allowAccess, allowCaseMessage, allowRegistrationWrite, allowServiceRequest } from "@/server/auth/limiters";
import { billingLimited } from "@/server/billing/rate-limits";

// Hora real: `billingLimited` no admite reloj propio y mezclar relojes haría caducar el resto en el barrido.
const T0 = Date.now();
const env = {} as NodeJS.ProcessEnv;

beforeEach(() => resetRateLimits());

/** Gasta el cupo entero de una clave y comprueba que queda limitada. */
const exhaust = (fn: (i: number) => boolean, max: number) => {
  for (let i = 0; i < max; i++) expect(fn(i), `uso ${i + 1}`).toBe(true);
  expect(fn(max)).toBe(false);
};

describe("una avalancha en un ámbito no vacía los demás", () => {
  it("50.000+ claves anónimas (lead:<IPv6 /64> distintas) no devuelven el cupo a ningún otro limitador", () => {
    const uid = "11111111-1111-4111-8111-111111111111";
    exhaust(() => allowRegistrationWrite(uid, T0), 60);
    exhaust(() => allowServiceRequest(uid, T0), 6);
    exhaust(() => allowCaseMessage(uid, T0), 20);
    exhaust(() => allow(`epr-write:${uid}`, 60, 60_000, T0), 60);
    exhaust((i) => allowAccess("ip_hour", "198.51.100.9", env, T0 + i), 20);
    exhaust((i) => allowAccess("email_day", "recovery:victima@example.com", env, T0 + i), 10);
    exhaust((i) => allowAccess("user_day", `pw-link:${uid}`, env, T0 + i), 5);
    exhaust((i) => allowAccess("global", "access", env, T0 + i), 100);
    exhaust(() => !billingLimited("checkout", uid), 8);

    // Avalancha: 60.000 IPv6 /64 distintas, todas dentro de la ventana de los cupos de arriba.
    for (let i = 0; i < 60_000; i++) allow(`lead:2001:db8:${(i >> 4).toString(16)}:${(i & 15).toString(16)}::/64`, 5, 10 * 60_000, T0 + 1 + (i % 1000));

    expect(allowRegistrationWrite(uid, T0 + 2000)).toBe(false);
    expect(allowServiceRequest(uid, T0 + 2000)).toBe(false);
    expect(allowCaseMessage(uid, T0 + 2000)).toBe(false);
    expect(allow(`epr-write:${uid}`, 60, 60_000, T0 + 2000)).toBe(false);
    expect(allowAccess("ip_hour", "198.51.100.9", env, T0 + 2000)).toBe(false);
    expect(allowAccess("email_day", "recovery:victima@example.com", env, T0 + 2000)).toBe(false);
    expect(allowAccess("user_day", `pw-link:${uid}`, env, T0 + 2000)).toBe(false);
    expect(allowAccess("global", "access", env, T0 + 2000)).toBe(false);
    expect(billingLimited("checkout", uid)).toBe(true);
  });

  it("la avalancha de un ámbito de acceso (60.000 direcciones distintas) tampoco toca los otros ámbitos de acceso", () => {
    exhaust((i) => allowAccess("ip_hour", "198.51.100.9", env, T0 + i), 20);
    exhaust((i) => allowAccess("email_day", "recovery:victima@example.com", env, T0 + i), 10);
    exhaust((i) => allowAccess("global", "access", env, T0 + i), 100);
    for (let i = 0; i < 60_000; i++) allowAccess("email", `recovery:flood${i}@example.com`, env, T0 + 1 + (i % 1000));
    expect(allowAccess("ip_hour", "198.51.100.9", env, T0 + 2000)).toBe(false);
    expect(allowAccess("email_day", "recovery:victima@example.com", env, T0 + 2000)).toBe(false);
    expect(allowAccess("global", "access", env, T0 + 2000)).toBe(false);
  });

  it("un reinicio del proceso (módulos nuevos) deja los cupos en memoria a cero: por eso el límite por dirección también es persistente", async () => {
    // Documenta el límite de la memoria; la comprobación persistente se prueba en auth-rate-persist.test.ts.
    exhaust((i) => allowAccess("email_day", "recovery:ana@example.com", env, T0 + i), 10);
    resetRateLimits();
    expect(allowAccess("email_day", "recovery:ana@example.com", env, T0 + 100)).toBe(true);
  });
});

describe("un ámbito de alto valor lleno falla CERRADO y no libera a quien está limitado", () => {
  it("lleno de claves vivas: las nuevas se deniegan, las ya limitadas siguen limitadas y las que tenían cupo lo conservan", () => {
    const scope = "ip_hour";
    // Una clave limitada y otra con cupo a medias, ANTES de llenar el mapa.
    exhaust((i) => allowAccess(scope, "limitada", env, T0 + i), 20);
    expect(allowAccess(scope, "conserva", env, T0)).toBe(true);
    for (let i = 0; i < MAX_KEYS + 5000; i++) allowAccess(scope, `ip${i}`, env, T0 + 1 + (i % 1000));
    expect(rateLimitSize()).toBeLessThanOrEqual(MAX_KEYS + 1);
    // Nueva clave con el mapa lleno de claves vivas: fallo cerrado.
    expect(allowAccess(scope, "nueva-tras-la-avalancha", env, T0 + 2000)).toBe(false);
    // La limitada sigue limitada (no se la expulsó para hacer sitio) y la que ya existía sigue contando desde donde iba.
    expect(allowAccess(scope, "limitada", env, T0 + 2000)).toBe(false);
    expect(allowAccess(scope, "conserva", env, T0 + 2000)).toBe(true);
    // Al caducar la ventana (1 h) hay sitio otra vez.
    expect(allowAccess(scope, "nueva-tras-la-avalancha", env, T0 + 61 * 60_000)).toBe(true);
  });

  it("`exhausted` solo consulta: no crea claves ni consume cupo", () => {
    const before = rateLimitSize();
    for (let i = 0; i < 1000; i++) expect(exhausted(`calendar-feed-miss:k${i}`, 30, T0)).toBe(false);
    expect(rateLimitSize()).toBe(before);
  });
});

describe("política por ámbito", () => {
  it("los ámbitos de alto valor y las escrituras por usuario fallan cerrado; los anónimos públicos conservan la expulsión", () => {
    for (const p of ["auth-ip", "auth-ip_hour", "auth-global", "auth-user_day", "account-security", "registration-write", "service-request", "case-message", "epr-write", "document-write", "billing", "offers", "calendar-feed"]) {
      expect(scopePolicy(p), p).toMatchObject({ whenFull: "deny" });
    }
    for (const p of ["lead", "mcp", "mcp-day", "mcp-link"]) expect(scopePolicy(p), p).toMatchObject({ whenFull: "evict" });
    // Claves que elige el anónimo (la dirección) y contadores de fallos: expulsan dentro de su propio mapa (auditoría R1, F1 y F2).
    for (const p of ["auth-ip_email", "auth-email", "auth-email_strict", "auth-email_day", "basic-auth", "calendar-feed-miss", "calendar-feed-malformed"]) {
      expect(scopePolicy(p), p).toMatchObject({ whenFull: "evict", explicit: true });
    }
  });

  it("F1: 50.000 direcciones inventadas desde 50.000 IP no dejan sin alta ni recuperación a una persona nueva", () => {
    for (let i = 0; i < 50_000; i++) {
      const ip = `10.${(i >> 16) & 255}.${(i >> 8) & 255}.${i & 255}`;
      allowAccess("ip_email", `${ip}|recovery:x${i}@example.com`, env, T0);
      allowAccess("email_day", `recovery:x${i}@example.com`, env, T0);
    }
    const later = T0 + 2 * 60 * 60_000;
    expect(allowAccess("ip_email", "198.51.100.4|recovery:nueva@example.com", env, later)).toBe(true);
    expect(allowAccess("email_day", "recovery:nueva@example.com", env, later)).toBe(true);
  });

  it("F2: con el mapa de fallos lleno, los fallos de una IP nueva se siguen anotando y acaba bloqueada", () => {
    for (let i = 0; i < 50_000; i++) allow(`basic-auth:10.${(i >> 16) & 255}.${(i >> 8) & 255}.${i & 255}`, 10, 15 * 60_000, T0);
    for (let i = 0; i < 10; i++) allow("basic-auth:198.51.100.9", 10, 15 * 60_000, T0 + 1000);
    expect(exhausted("basic-auth:198.51.100.9", 10, T0 + 2000)).toBe(true);
  });

  it("todo `allow(\"ámbito:…\")` del código tiene su ámbito clasificado (una unidad nueva no puede olvidar el suyo)", () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((f) => {
        const p = path.join(dir, f);
        return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(f) ? [p] : [];
      });
    const root = path.resolve(import.meta.dirname, "../../src");
    const found = new Map<string, string>();
    for (const file of walk(root)) {
      if (file.endsWith(path.join("lib", "leads", "rate-limit.ts"))) continue;
      const src = readFileSync(file, "utf8");
      for (const m of src.matchAll(/(?<![.\w])allow\(\s*[`"']([a-z][a-z0-9_-]*)/g)) found.set(m[1]!, file);
    }
    expect(found.size).toBeGreaterThan(5);
    const unclassified = [...found].filter(([prefix]) => !scopePolicy(prefix).explicit).map(([p, f]) => `${p} (${path.relative(root, f)})`);
    expect(unclassified, "añade el ámbito a SCOPES en src/lib/leads/rate-limit.ts").toEqual([]);
    // Recorre todo src/ con lecturas síncronas: aislada tarda menos de 1 s, pero con la batería completa en paralelo superó los 5 s por defecto.
  }, 60_000);
});
