/**
 * L1 (auditoría TEAM-UI, reproducción de seguridad): el control de cookie de invitación duplicada (singleInvitationCookie) se anulaba cuando el
 * ramal refreshOnly del proxy refrescaba la sesión, porque RequestCookies.set reescribe la cabecera Cookie desde un Map (duplicados colapsados,
 * gana el último) y NextResponse.next({ request }) reenvía esa cabecera a la página y a la acción. Requisito: con más de una cookie de invitación
 * en la cabecera ORIGINAL, el proxy la quita antes de reenviar, con y sin refresco, para las dos variantes del nombre.
 */
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const state = { refresh: false };
vi.mock("@supabase/ssr", () => ({
  createServerClient: (_u: string, _k: string, opts: { cookies: { setAll(c: { name: string; value: string; options?: object }[], h?: Record<string, string>): void } }) => ({
    auth: {
      getUser: async () => {
        // Lo que hace supabase-js cuando el access token ha caducado: refresca y llama a setAll con las cookies nuevas.
        if (state.refresh) opts.cookies.setAll([{ name: "sb-proyecto-auth-token", value: "refrescado", options: { path: "/" } }], {});
        return { data: { user: { id: "u1", factors: [] } } };
      },
      getClaims: async () => ({ data: { claims: { aal: "aal1", session_id: "s1" } } }),
    },
    from: () => {
      throw new Error("no debe leer tablas");
    },
  }),
}));
vi.spyOn(console, "warn").mockImplementation(() => {});

const { proxy } = await import("@/proxy");
const { singleInvitationCookie, INVITATION_COOKIE, INVITATION_COOKIE_HOST } = await import("@/server/team/links");

const LEGIT = "L".repeat(43);
const TOSSED = "T".repeat(43);
const VARIANTS = [INVITATION_COOKIE, INVITATION_COOKIE_HOST];
const req = (name: string, header = `${name}=${LEGIT}; sb-proyecto-auth-token=viejo; ${name}=${TOSSED}`) =>
  new NextRequest(new URL("https://ecc.test/invitacion/continuar/"), { headers: { cookie: header, host: "ecc.test" } });

/** Lo que verían la página y la acción: la cabecera Cookie que reenvía el proxy y el valor que elige cookies().get. */
function downstream(res: Response, name: string) {
  const fwd = res.headers.get("x-middleware-request-cookie");
  const chosen = new NextRequest("https://ecc.test/", { headers: fwd ? { cookie: fwd } : {} }).cookies.get(name)?.value;
  return { fwd, token: singleInvitationCookie(fwd, chosen, name) };
}

describe("cookie de invitación duplicada y refresco de sesión en /invitacion/continuar/", () => {
  for (const name of VARIANTS) {
    for (const refresh of [false, true]) {
      it(`${name}, ${refresh ? "con" : "sin"} refresco: la cabecera reenviada no lleva NINGUNA y el control da «no encontrada»`, async () => {
        vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proyecto.supabase.co");
        vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-publica-de-prueba");
        state.refresh = refresh;
        const r = downstream(await proxy(req(name)), name);
        expect(r.fwd ?? "").not.toContain(`${name}=`);
        expect(r.fwd ?? "").toContain(refresh ? "sb-proyecto-auth-token=refrescado" : "sb-proyecto-auth-token=viejo");
        expect(r.token).toBeNull();
      });
    }
  }

  // Ronda 3 (L1 residual): String#trim cuenta «	<nombre>» o «NBSP<nombre>» como el nombre (countCookies), pero RequestCookies guarda la clave con
  // ese carácter, así que `delete(nombre)` no la quitaba y Headers.set recortaba el espacio inicial: la plantada pasaba a llamarse como la nuestra.
  for (const name of VARIANTS) {
    for (const [label, sep] of [["tabulador", "	"], ["NBSP", " "], ["espacio y tabulador", " 	"]] as const) {
      for (const refresh of [false, true]) {
        it(`${name}, ${label} delante del duplicado, ${refresh ? "con" : "sin"} refresco: no llega ninguna a la página y el control da «no encontrada»`, async () => {
          vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proyecto.supabase.co");
          vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-publica-de-prueba");
          state.refresh = refresh;
          // La plantada va PRIMERA y la legítima segunda, y al revés: ninguna debe sobrevivir.
          for (const header of [`${name}=${LEGIT};${sep}${name}=${TOSSED}`, `${name}=${TOSSED};${sep}${name}=${LEGIT}`]) {
            const r = downstream(await proxy(req(name, header)), name);
            expect((r.fwd ?? "").replace(/[s ]/g, "")).not.toContain(`${name}=`);
            expect(r.token).toBeNull();
          }
        });
      }
    }
  }
  // Ronda final: la clave con espacio inicial se quita aunque la cabecera no traiga ninguna repetida del mismo nombre recortado.
  for (const refresh of [false, true]) {
    it(`cabecera «ecc_invite=a; ecc_invite=b;<tab>__Host-ecc_invite=X», ${refresh ? "con" : "sin"} refresco: no llega ninguna cookie de invitación a la página`, async () => {
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proyecto.supabase.co");
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-publica-de-prueba");
      state.refresh = refresh;
      const res = await proxy(req(INVITATION_COOKIE, `${INVITATION_COOKIE}=a; ${INVITATION_COOKIE}=b;	${INVITATION_COOKIE_HOST}=X`));
      const fwd = res.headers.get("x-middleware-request-cookie") ?? "";
      expect(fwd).not.toContain("ecc_invite");
      for (const name of VARIANTS) expect(downstream(res, name).token).toBeNull();
    });
    it(`una sola clave con tabulador delante (sin repetidas), ${refresh ? "con" : "sin"} refresco: tampoco llega`, async () => {
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proyecto.supabase.co");
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-publica-de-prueba");
      state.refresh = refresh;
      const res = await proxy(req(INVITATION_COOKIE_HOST, `sb-proyecto-auth-token=viejo;	${INVITATION_COOKIE_HOST}=${TOSSED}`));
      expect(res.headers.get("x-middleware-request-cookie") ?? "").not.toContain("ecc_invite");
      expect(downstream(res, INVITATION_COOKIE_HOST).token).toBeNull();
    });
  }
  it("con UNA sola cookie de invitación el proxy no la toca (con refresco)", async () => {
    state.refresh = true;
    for (const name of VARIANTS) {
      const r = downstream(await proxy(req(name, `${name}=${LEGIT}; sb-proyecto-auth-token=viejo`)), name);
      expect(r.token).toBe(LEGIT);
    }
  });
});
