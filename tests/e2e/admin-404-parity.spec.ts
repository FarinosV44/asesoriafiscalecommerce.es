import { expect, request as pwRequest, test, type APIRequestContext } from "@playwright/test";
import type http from "node:http";
import { PEOPLE, sessionCookie, startMockSupabase } from "./helpers/mock-supabase";

/**
 * Paridad de la 404 de /admin (U8, auditoría F2): quien tiene sesión pero no es un administrador verificado recibe EXACTAMENTE
 * la misma respuesta que un anónimo en cualquier ruta de /admin (existente o no), sin lo propio del panel: ni CSS ni
 * tipografías precargadas (cabecera Link), ni el árbol RSC del segmento admin/(panel), ni icono o color de tema distintos.
 * Si no, un no-admin podría enumerar las rutas de /admin comparando una existente con /admin/no-existe/.
 *
 * Solo se ejecuta con E2E_ADMIN_MOCK=1: necesita un servidor compilado y arrancado así (el proxy y la guarda hablan con
 * Supabase desde el SERVIDOR, por eso aquí hay un Supabase simulado de verdad en un puerto, tests/e2e/helpers/mock-supabase.ts):
 *   NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54398 NEXT_PUBLIC_SUPABASE_ANON_KEY=cualquier-valor ADMIN_USER=t ADMIN_PASSWORD=t
 *   npx next start -p <puerto libre>    y    E2E_ADMIN_MOCK=1 E2E_BASE_URL=http://localhost:<puerto> ADMIN_USER=t ADMIN_PASSWORD=t npx playwright test tests/e2e/admin-404-parity.spec.ts
 * (E2E_MOCK_SUPABASE_PORT cambia el puerto del simulado; ha de coincidir con el del servidor.)
 */
test.skip(!process.env.E2E_ADMIN_MOCK, "necesita un servidor arrancado contra el Supabase simulado (E2E_ADMIN_MOCK=1)");

const MOCK_PORT = Number(process.env.E2E_MOCK_SUPABASE_PORT ?? 54398);
const basic = { Authorization: "Basic " + Buffer.from(`${process.env.ADMIN_USER ?? "t"}:${process.env.ADMIN_PASSWORD ?? "t"}`).toString("base64") };
const PATHS = ["/admin/", "/admin/usuarios/", "/admin/zzz/", "/admin/usuarios/export/", "/admin/expedientes/00000000-0000-4000-8000-000000000000/"];
const NON_ADMINS = ["client", "support", "professional", "admin-inactive", "admin-extra-factor", "admin-unbound"] as const;

let mock: http.Server;
let api: APIRequestContext;
test.beforeAll(async ({ baseURL }) => {
  mock = await startMockSupabase(MOCK_PORT);
  api = await pwRequest.newContext({ baseURL, maxRedirects: 0 });
});
test.afterAll(async () => {
  await api?.dispose();
  await new Promise((r) => mock?.close(r));
});

/**
 * Lo que cambia legítimamente entre dos peticiones: el nonce de la CSP (atributos, datos RSC y cabecera Link) y el eco de la
 * ruta pedida en los datos RSC («"c":["","admin","usuarios",""]»). Todo lo demás debe ser idéntico.
 */
const normalize = (text: string) =>
  text
    .replace(/nonce="[^"]*"/g, 'nonce=""')
    .replace(/[A-Za-z0-9+/]{22}==/g, "NONCE")
    .replace(/\\+"c\\+":\[[^\]]*\]/g, "ECO_DE_LA_RUTA");

async function get(path: string, cookie?: string) {
  const res = await api.get(path, { headers: { ...basic, ...(cookie ? { cookie } : {}) } });
  const headers = res.headers();
  return { status: res.status(), body: normalize(await res.text()), link: headers["link"] ? normalize(headers["link"]) : null, type: headers["content-type"] ?? null, robots: headers["x-robots-tag"] ?? null, cache: headers["cache-control"] ?? null, location: headers["location"] ?? null };
}

for (const path of PATHS) {
  test(`${path}: un anónimo y cualquier no-admin con sesión reciben la misma 404 (cuerpo y cabecera Link)`, async () => {
    const anon = await get(path);
    expect(anon.status).toBe(404);
    for (const who of NON_ADMINS) {
      const cookie = sessionCookie(who, { aal: "aal2", totpAgeH: 0.01 });
      const res = await get(path, cookie);
      expect(res.status, who).toBe(404);
      expect(res.link, `${who}: la cabecera Link del panel (precarga de CSS y tipografías) distinguiría la 404`).toBe(anon.link);
      expect(res.type, who).toBe(anon.type);
      expect(res.robots, who).toBe(anon.robots);
      expect(res.cache, who).toBe(anon.cache);
      expect(res.body, `${who}: cuerpo distinto del de un anónimo`).toBe(anon.body);
    }
  });
}

test("la 404 de un no-admin no nombra lo propio del panel y es idéntica en una ruta que existe y en una que no", async () => {
  const cookie = sessionCookie("client", { aal: "aal1" });
  const real = await get("/admin/usuarios/", cookie);
  const fake = await get("/admin/no-existe/", cookie);
  expect(real.body).toBe(fake.body);
  expect(real.link).toBe(fake.link);
  for (const marker of ["(panel)", "admin.css", "adm ", "Superadmin", "Backoffice"]) expect(real.body, marker).not.toContain(marker);
  expect(real.link ?? "", "sin precarga de tipografías del panel").not.toMatch(/as="font"/);
});

test("control positivo: un administrador verificado al que solo le falta el segundo factor NO recibe la 404: el proxy lo lleva al desafío con destino fijo, igual en cualquier ruta (existente o no)", async () => {
  expect(Object.keys(PEOPLE)).toContain("admin-stale-totp");
  const locations = new Set<string>();
  for (const path of [...PATHS, "/admin/no-existe-nada/", "/admin/usuarios/?q=1"]) {
    const res = await get(path, sessionCookie("admin-stale-totp", { aal: "aal1" }));
    expect(res.status, path).toBe(307);
    const loc = new URL(res.location!, "http://x");
    expect(loc.pathname, path).toBe("/acceso/mfa/");
    expect(loc.searchParams.get("next"), path).toBe("/admin/");
    locations.add(res.location!);
  }
  expect([...locations], "la redirección no depende de la ruta pedida: no revela cuáles existen").toHaveLength(1);
});
