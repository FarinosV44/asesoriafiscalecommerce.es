import { beforeEach, describe, expect, it, vi } from "vitest";

/** Doble de next/headers y next/navigation: cookies y cabeceras de la petición en curso, y redirect que lanza como el real. */
const state = vi.hoisted(() => ({ cookies: new Map<string, string>(), headers: new Map<string, string>(), set: [] as Array<{ name: string; value: string; opts: Record<string, unknown> }>, signedOut: 0 }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) => (state.cookies.has(n) ? { name: n, value: state.cookies.get(n)! } : undefined),
    set: (name: string, value: string, opts: Record<string, unknown>) => void state.set.push({ name, value, opts }),
    delete: () => {},
  }),
  headers: async () => ({ get: (n: string) => state.headers.get(n.toLowerCase()) ?? null }),
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { to });
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createSessionClient: async () => ({ auth: { signOut: async () => void state.signedOut++ } }),
}));

import { setLanguage, signOut } from "@/app/(plataforma)/actions";
import { DEFAULT_PLATFORM_LANG, LANG_COOKIE, bestAcceptLanguage, isPlatformLang, platformLang, resolvePlatformLang } from "@/lib/platform-i18n";

beforeEach(() => {
  state.cookies.clear();
  state.headers.clear();
  state.set.length = 0;
  state.signedOut = 0;
});

describe("idioma de la plataforma: inglés primero (D-066)", () => {
  it("por defecto, inglés", () => {
    expect(DEFAULT_PLATFORM_LANG).toBe("en");
    expect(resolvePlatformLang({})).toBe("en");
    expect(resolvePlatformLang({ cookie: null, acceptLanguage: null })).toBe("en");
    expect(resolvePlatformLang({ acceptLanguage: "fr-FR,de;q=0.8" })).toBe("en");
  });

  it("la cookie ecc_lang manda sobre Accept-Language", () => {
    expect(resolvePlatformLang({ cookie: "es", acceptLanguage: "en-US,en;q=0.9" })).toBe("es");
    expect(resolvePlatformLang({ cookie: "en", acceptLanguage: "es-ES,es;q=0.9" })).toBe("en");
  });

  it("una cookie con otro valor se ignora", () => {
    for (const cookie of ["fr", "ES", "", "es; Path=/", "<script>", "undefined"]) expect(resolvePlatformLang({ cookie, acceptLanguage: "es" })).toBe("es");
    expect(resolvePlatformLang({ cookie: "fr", acceptLanguage: null })).toBe("en");
  });

  it("Accept-Language: mejor coincidencia en o es por calidad y orden", () => {
    expect(bestAcceptLanguage("es-ES,es;q=0.9,en;q=0.8")).toBe("es");
    expect(bestAcceptLanguage("en-GB,en;q=0.9,es;q=0.8")).toBe("en");
    expect(bestAcceptLanguage("fr-FR,es;q=0.6,en;q=0.5")).toBe("es");
    expect(bestAcceptLanguage("es;q=0.3, en;q=0.7")).toBe("en");
    expect(bestAcceptLanguage("es-419")).toBe("es");
    expect(bestAcceptLanguage("*")).toBeNull();
    expect(bestAcceptLanguage("es;q=0")).toBeNull();
    // Una calidad mal escrita se ignora (vale 1): gana el orden de aparición.
    expect(bestAcceptLanguage("es;q=abc, en")).toBe("es");
    expect(bestAcceptLanguage("es;q=abc, en;q=0.5")).toBe("es");
    expect(bestAcceptLanguage("x".repeat(600))).toBeNull();
    expect(bestAcceptLanguage(null)).toBeNull();
  });

  it("isPlatformLang es una lista cerrada", () => {
    expect(isPlatformLang("en") && isPlatformLang("es")).toBe(true);
    for (const v of ["fr", "EN", "", null, undefined, 1, {}]) expect(isPlatformLang(v)).toBe(false);
  });

  it("platformLang() lee la cookie y la cabecera de la petición", async () => {
    expect(await platformLang()).toBe("en");
    state.headers.set("accept-language", "es-ES,es;q=0.9");
    expect(await platformLang()).toBe("es");
    state.cookies.set(LANG_COOKIE, "en");
    expect(await platformLang()).toBe("en");
  });
});

describe("selector de idioma (acción de servidor)", () => {
  const form = (o: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(o)) f.set(k, v);
    return f;
  };
  const run = async (f: FormData) => (await setLanguage(f).then(() => null, (e: { to?: string }) => e.to)) ?? null;

  it("fija la cookie con el idioma y vuelve a la página de origen", async () => {
    expect(await run(form({ lang: "es", next: "/registro/?next=%2Fapp%2F" }))).toBe("/registro/?next=%2Fapp%2F");
    expect(state.set).toHaveLength(1);
    expect(state.set[0]).toMatchObject({ name: "ecc_lang", value: "es", opts: { path: "/", sameSite: "lax", httpOnly: true, secure: true } });
    expect(Number(state.set[0]!.opts.maxAge)).toBeGreaterThan(60 * 60 * 24 * 300);
  });

  it("un idioma que no es en|es no escribe cookie", async () => {
    for (const lang of ["fr", "ES", "es; Path=/", ""]) {
      state.set.length = 0;
      await run(form({ lang, next: "/acceso/" }));
      expect(state.set, lang).toHaveLength(0);
    }
  });

  it.each(["https://evil.example/", "//evil.example/", "/\\evil.example", "javascript:alert(1)", ""])("el destino %j nunca sale del sitio", async (next) => {
    const to = await run(form({ lang: "en", next }));
    expect(to === "/app/" || to === "/acceso/").toBe(true);
  });

  it("sin destino vuelve a /acceso/", async () => {
    expect(await run(form({ lang: "en" }))).toBe("/acceso/");
  });
});

describe("cerrar sesión", () => {
  it("cierra la sesión de Supabase y vuelve a /acceso/", async () => {
    const to = await signOut().then(() => null, (e: { to?: string }) => e.to);
    expect(to).toBe("/acceso/");
    expect(state.signedOut).toBe(1);
  });
});
