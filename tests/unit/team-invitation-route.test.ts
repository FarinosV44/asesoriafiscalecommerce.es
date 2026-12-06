/**
 * `/invitacion/<token>/` (src/app/(plataforma)/(acceso)/invitacion/[token]/route.ts): el GET NO escribe en la base de datos ni acepta nada
 * (los escáneres de correo abren los enlaces); cambia el token del camino por la cookie `ecc_invite` (httpOnly, SameSite=Lax, de vida
 * corta, limitada a /invitacion/) y redirige a una ruta SIN secreto. Contrato de docs/TEAM.md (M2, I5).
 */
import { describe, expect, it } from "vitest";
import { generateLinkToken } from "@/lib/security/link-token";
import { INVITATION_CONTINUE_PATH, INVITATION_COOKIE, INVITATION_COOKIE_HOST, invitationCookieName } from "@/server/team/links";

const { GET } = await import("@/app/(plataforma)/(acceso)/invitacion/[token]/route");
const call = (token: string) => GET(new Request(`https://ecc.test/invitacion/${token}/`) as never, { params: Promise.resolve({ token }) });
const cookieHeader = (res: Response) => res.headers.get("set-cookie") ?? "";

describe("GET /invitacion/<token>/", () => {
  it("fija la cookie con el token y redirige (303) a una ruta sin el token, sin caché y sin Referer", async () => {
    const { token } = generateLinkToken();
    const res = await call(token);
    expect(res.status).toBe(303);
    const location = res.headers.get("location")!;
    expect(location).toBe(INVITATION_CONTINUE_PATH);
    expect(location).not.toContain(token);
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    expect(res.headers.get("cache-control")).toMatch(/no-store/);
    expect(res.headers.get("x-robots-tag")).toMatch(/noindex/);
    const c = cookieHeader(res);
    // site.url por defecto es https: la cookie lleva el prefijo __Host- (Secure, Path=/, sin Domain; L1).
    expect(invitationCookieName()).toBe(INVITATION_COOKIE_HOST);
    expect(c).toContain(`${INVITATION_COOKIE_HOST}=${token}`);
    expect(c).not.toMatch(/Domain=/i);
    expect(c).toMatch(/HttpOnly/i);
    expect(c).toMatch(/SameSite=lax/i);
    expect(c).toMatch(/Path=\/(;|$)/);
    expect(c).toMatch(/Max-Age=7200/);
    // Secure solo con https (site.url por defecto lo es).
    expect(c).toMatch(/Secure/i);
  });

  it("un token mal formado no guarda nada: borra una cookie anterior y sigue al mismo destino", async () => {
    for (const bad of ["x", "../../etc/passwd", "a".repeat(80), "%00"]) {
      const res = await call(bad);
      expect(res.status).toBe(303);
      expect(res.headers.get("location")).toBe(INVITATION_CONTINUE_PATH);
      const c = cookieHeader(res);
      // Borra TODAS las variantes (los dos nombres), no solo la propia.
      expect(c).toMatch(new RegExp(`${INVITATION_COOKIE_HOST}=;`));
      expect(c).toMatch(new RegExp(`(^|, )${INVITATION_COOKIE}=;`));
      expect(c).toMatch(/Max-Age=0/);
      expect(c).not.toContain(`=${bad}`);
    }
  });

  it("no toca la base de datos: el módulo no importa clientes de Supabase ni el servicio de equipo", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/app/(plataforma)/(acceso)/invitacion/[token]/route.ts", "utf8");
    expect(src).not.toMatch(/supabase|team\/service|lookupInvitation|acceptInvitation/i);
    expect(src).not.toMatch(/export (async )?function (POST|PUT|PATCH|DELETE)/);
  });
});

describe("vuelta de aceptar condiciones a la invitación (LEGAL-2)", () => {
  it("la acción no usa redirect() hacia la invitación (la cookie ecc_invite no viaja en la acción): devuelve el destino y el formulario navega entero", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/app/(plataforma)/(acceso)/aceptar-condiciones/actions.ts", "utf8");
    expect(src).toMatch(/if \(dest === INVITATION_RETURN_PATH\) return \{ error: null, hardNavigateTo: INVITATION_RETURN_PATH \};/);
    const form = readFileSync("src/components/auth/AcceptTermsForm.tsx", "utf8");
    expect(form).toMatch(/window\.location\.assign\(state\.hardNavigateTo\)/);
    const { INVITATION_RETURN_PATH } = await import("@/lib/auth/terms");
    expect(INVITATION_RETURN_PATH).toBe(INVITATION_CONTINUE_PATH);
  });
});
