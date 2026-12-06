/**
 * L1 / I1 (auditoría TEAM-UI): nombre y opciones de la cookie de invitación (`__Host-` con https, nombre de respaldo en local), borrado de TODAS
 * las variantes, y tipo marcado de la sesión con condiciones aceptadas.
 */
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { AcceptedSession, verifiedAcceptedSession, verifiedSession } from "@/server/app/guard";
import type { requireEntityAccessFor } from "@/server/app/entity";
import {
  INVITATION_COOKIE,
  INVITATION_COOKIE_HOST,
  clearInvitationCookies,
  dropDuplicateInvitationCookies,
  invitationCookieName,
  invitationCookieSecure,
  invitationCookieOptions,
  singleInvitationCookie,
} from "@/server/team/links";

const T = "t".repeat(43);

describe("nombre y opciones de la cookie de invitación", () => {
  it("con https (o producción) es __Host-: Secure, Path=/ y sin Domain; el prefijo lo exige el navegador", () => {
    for (const [url, prod] of [["https://asesoriafiscalecommerce.es", false], ["http://localhost:3000", true]] as const) {
      expect(invitationCookieName(url, prod)).toBe("__Host-ecc_invite");
      const o = invitationCookieOptions(url, prod);
      expect(o).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 7200 });
      expect(o).not.toHaveProperty("domain");
    }
  });
  it("en local por http usa el nombre de respaldo sin Secure y limitado a /invitacion/", () => {
    expect(invitationCookieName("http://localhost:3610", false)).toBe(INVITATION_COOKIE);
    expect(invitationCookieOptions("http://localhost:3610", false)).toEqual({ httpOnly: true, secure: false, sameSite: "lax", path: "/invitacion/", maxAge: 7200 });
  });
  it("el protocolo se lee con new URL (ronda 3): mayúsculas y espacios cuentan como https; una cadena que solo lo imita o no es una URL, no", () => {
    expect(invitationCookieSecure("HTTPS://asesoriafiscalecommerce.es", false)).toBe(true);
    expect(invitationCookieSecure("  https://asesoriafiscalecommerce.es", false)).toBe(true);
    expect(invitationCookieSecure("http://https://x", false)).toBe(false);
    expect(invitationCookieSecure("https//x", false)).toBe(false);
    expect(invitationCookieSecure("", false)).toBe(false);
    expect(invitationCookieSecure("no es una url", false)).toBe(false);
    expect(invitationCookieName("HTTPS://asesoriafiscalecommerce.es", false)).toBe(INVITATION_COOKIE_HOST);
  });
  it("la cookie plantada con el nombre de respaldo no la lee un sitio https (solo cuenta el nombre activo)", () => {
    expect(singleInvitationCookie(`${INVITATION_COOKIE}=${T}`, T, INVITATION_COOKIE_HOST)).toBeNull();
    expect(singleInvitationCookie(`${INVITATION_COOKIE_HOST}=${T}`, T, INVITATION_COOKIE_HOST)).toBe(T);
  });
});

describe("borrado de todas las variantes", () => {
  it("expira los dos nombres, cada uno con su ruta, y __Host- siempre con Secure y Path=/", () => {
    const calls: Array<[string, string, Record<string, unknown>]> = [];
    clearInvitationCookies((n, v, o) => calls.push([n, v, o]), "http://localhost:3610", false);
    expect(calls.map((c) => c[0]).sort()).toEqual([INVITATION_COOKIE, INVITATION_COOKIE_HOST].sort());
    for (const [, v, o] of calls) expect(v === "" && o.maxAge === 0).toBe(true);
    expect(calls.find((c) => c[0] === INVITATION_COOKIE_HOST)![2]).toMatchObject({ secure: true, path: "/" });
    expect(calls.find((c) => c[0] === INVITATION_COOKIE)![2]).toMatchObject({ path: "/invitacion/" });
  });
});

describe("dropDuplicateInvitationCookies (proxy)", () => {
  const fake = (cookie: string | null) => {
    const deleted: string[] = [];
    // getAll como RequestCookies: una entrada por NOMBRE (es un Map), con la clave tal cual (un espacio inicial NO se recorta salvo el que sigue a «;» y «; »).
    const getAll = () => [...new Set((cookie ?? "").split(";").filter(Boolean).map((part) => part.replace(/^ /, "").split("=")[0]!))].map((name) => ({ name }));
    return { deleted, req: { headers: { get: () => cookie }, cookies: { delete: (n: string) => void deleted.push(n), getAll } } };
  };
  it("cuenta en la cabecera ORIGINAL y quita solo el nombre repetido", () => {
    const a = fake(`${INVITATION_COOKIE}=1; x=2; ${INVITATION_COOKIE}=3; ${INVITATION_COOKIE_HOST}=4`);
    expect(dropDuplicateInvitationCookies(a.req)).toBe(1);
    expect(a.deleted).toEqual([INVITATION_COOKIE]);
    const b = fake(`${INVITATION_COOKIE_HOST}=1; ${INVITATION_COOKIE_HOST}=2`);
    expect(dropDuplicateInvitationCookies(b.req)).toBe(1);
    expect(b.deleted).toEqual([INVITATION_COOKIE_HOST]);
  });
  it("ronda final: quita también, sin repetidas, toda clave de invitación cuyo nombre en bruto no coincide (tabulador, espacio, NBSP delante)", () => {
    const a = fake(`${INVITATION_COOKIE}=a; ${INVITATION_COOKIE}=b;	${INVITATION_COOKIE_HOST}=X`);
    expect(dropDuplicateInvitationCookies(a.req)).toBe(2);
    expect(a.deleted.sort()).toEqual([INVITATION_COOKIE, `	${INVITATION_COOKIE_HOST}`].sort());
    for (const lead of ["	", " ", "		"]) {
      const b = fake(`${INVITATION_COOKIE_HOST}=ok;${lead}${INVITATION_COOKIE}=plantada`);
      expect(dropDuplicateInvitationCookies(b.req), JSON.stringify(lead)).toBe(1);
      expect(b.deleted).toEqual([`${lead}${INVITATION_COOKIE}`]);
    }
  });
  it("con cero o una no toca nada", () => {
    for (const h of [null, "", "a=1", `${INVITATION_COOKIE}=1`, `${INVITATION_COOKIE_HOST}=1; ${INVITATION_COOKIE}=2`]) {
      const f = fake(h);
      expect(dropDuplicateInvitationCookies(f.req)).toBe(0);
      expect(f.deleted).toEqual([]);
    }
  });
});

describe("I1: requireEntityAccessFor solo acepta la sesión marcada que produce verifiedAcceptedSession", () => {
  const plain = { supabase: {} as SupabaseClient, user: {} as User };
  it("el compilador rechaza un objeto armado a mano y la sesión sin condiciones (tsc --noEmit lo comprueba)", () => {
    const guard = (fn: typeof requireEntityAccessFor, ok: AcceptedSession, noTerms: Awaited<ReturnType<typeof verifiedSession>>) => {
      void fn(ok, "id");
      // @ts-expect-error objeto estructural sin la marca
      void fn(plain, "id");
      // @ts-expect-error verifiedSession no comprueba las condiciones
      void fn(noTerms!, "id");
    };
    const accepted: ReturnType<typeof verifiedAcceptedSession> = Promise.resolve(null);
    expect(typeof guard).toBe("function");
    expect(accepted).toBeInstanceOf(Promise);
  });
});
