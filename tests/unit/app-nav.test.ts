import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { APP_NAV, APP_NAV_GROUPS, NO_NAV_CONTEXT, PLAN_TAB_ENABLED, currentNavLabel, isNavActive, navByGroup, visibleNav, type AppNavItem } from "@/components/app/nav-config";
import { accountInitial } from "@/components/app/initial";
import { PLATFORM_LANGS } from "@/lib/platform-lang";

const ROOT = path.resolve(import.meta.dirname, "../..");
const APP_DIR = path.join(ROOT, "src/app/(plataforma)/app");

/** `/app/ajustes/` → candidatos de `page.tsx` (dentro o fuera del grupo `(shell)`). */
function pageFor(href: string): string | null {
  const rel = href.replace(/^\/app\/?/, "").replace(/\/$/, "");
  for (const base of [path.join(APP_DIR, "(shell)"), APP_DIR]) {
    const p = path.join(base, rel, "page.tsx");
    if (existsSync(p)) return p;
  }
  return null;
}

describe("nav-config: contrato del menú", () => {
  it("cada entrada tiene id único, ruta de /app/ con barra final, icono, grupo conocido y texto en los dos idiomas", () => {
    const ids = new Set<string>();
    const hrefs = new Set<string>();
    for (const n of APP_NAV) {
      expect(ids.has(n.id), `id repetido ${n.id}`).toBe(false);
      expect(hrefs.has(n.href), `href repetido ${n.href}`).toBe(false);
      ids.add(n.id);
      hrefs.add(n.href);
      expect(n.href).toMatch(/^\/app\/([a-z0-9-]+\/)*$/);
      for (const a of n.also ?? []) expect(a).toMatch(/^\/app\/([a-z0-9-]+\/)+$/);
      expect(APP_NAV_GROUPS.some((g) => g.id === n.group)).toBe(true);
      for (const lang of PLATFORM_LANGS) expect(n.label[lang].trim().length, `${n.id} ${lang}`).toBeGreaterThan(0);
    }
    for (const g of APP_NAV_GROUPS) if (g.label) for (const lang of PLATFORM_LANGS) expect(g.label[lang].trim()).not.toBe("");
  });

  it("en el menú solo entra una ruta que existe: cada entrada habilitada tiene su page.tsx", () => {
    for (const n of visibleNav()) expect(pageFor(n.href), `${n.id} (${n.href}) sin page.tsx`).not.toBeNull();
  });

  it("el marco de /app/ y la incorporación existen; las pestañas son Inicio, Países y registros (D5), IVA por país (VATEST), EPR, Productos GPSR, Calendario (D6), Ventas (D7), Informes, Documentos (D8), Servicios (D9), Plan y facturas (PLANUI), Empresas (D4), Usuarios (TEAM), Ajustes y Seguridad", () => {
    expect(visibleNav().map((n) => n.id)).toEqual(["inicio", "paises", "iva", "epr", "productos", "vies", "calendario", "ventas", "informes", "documentos", "servicios", "plan", "equipo", "usuarios", "ajustes", "seguridad"]);
    expect(existsSync(path.join(APP_DIR, "bienvenida/page.tsx"))).toBe(true);
    expect(existsSync(path.join(APP_DIR, "(shell)/layout.tsx"))).toBe(true);
  });

  it("la vista de grupo (D-081) solo sale con `hasGroup` (dos o más empresas propias o plan Empresa), en el grupo Resumen y con su página", () => {
    const grupo = APP_NAV.find((n) => n.id === "grupo");
    expect(grupo).toBeDefined();
    expect(grupo!.requiresGroup).toBe(true);
    expect(grupo!.group).toBe("resumen");
    expect(pageFor("/app/grupo/")).not.toBeNull();
    expect(visibleNav().some((n) => n.id === "grupo")).toBe(false);
    expect(visibleNav(APP_NAV, { scopes: [], hasGroup: false }).some((n) => n.id === "grupo")).toBe(false);
    expect(visibleNav(APP_NAV, { scopes: [], hasGroup: true }).some((n) => n.id === "grupo")).toBe(true);
    expect(navByGroup(APP_NAV, { scopes: [], hasGroup: true })[0]!.items.map((n) => n.id)).toEqual(["inicio", "grupo"]);
    expect(isNavActive(grupo!, "/app/grupo/")).toBe(true);
  });

  it("la pestaña Plan y facturas (PLANUI) está habilitada, visible en el grupo Cuenta y con sus tres páginas", () => {
    const plan = APP_NAV.find((n) => n.id === "plan");
    expect(plan).toBeDefined();
    expect(PLAN_TAB_ENABLED).toBe(true);
    expect(plan!.enabled).toBe(PLAN_TAB_ENABLED);
    expect(plan!.group).toBe("cuenta");
    expect(visibleNav().some((n) => n.id === "plan")).toBe(true);
    expect(navByGroup().find((g) => g.group.id === "cuenta")!.items.map((n) => n.id)).toEqual(["plan", "equipo", "usuarios", "ajustes", "seguridad"]);
    for (const href of ["/app/plan/", "/app/plan/cambiar/", "/app/suscripcion/"]) expect(pageFor(href), href).not.toBeNull();
    // La vuelta de Stripe y el cambio de periodo mantienen marcada la pestaña Plan.
    for (const path of ["/app/plan/", "/app/plan/cambiar/", "/app/suscripcion/"]) expect(isNavActive(plan!, path)).toBe(true);
  });

  it("añadir una pestaña es añadir una línea: aparece en su grupo y respeta el orden del array", () => {
    const extra: AppNavItem = { id: "extra", href: "/app/extra/", label: { en: "Extra", es: "Extra" }, icon: "briefcase", group: "gestion" };
    const nav = [...APP_NAV, extra];
    const groups = navByGroup(nav);
    expect(groups.map((g) => g.group.id)).toEqual(["resumen", "cumplimiento", "gestion", "cuenta"]);
    expect(groups[1]!.items.map((n) => n.id)).toEqual(["paises", "iva", "epr", "productos", "vies", "calendario", "ventas", "informes", "documentos"]);
    expect(groups[2]!.items.map((n) => n.id)).toEqual(["servicios", "extra"]);
    // Una entrada con `enabled: false` no sale aunque esté en la lista.
    expect(visibleNav([...nav, { ...extra, id: "x", href: "/app/x/", enabled: false }]).some((n) => n.id === "x")).toBe(false);
  });

  it("los grupos salen en el orden de APP_NAV_GROUPS y sin grupos vacíos", () => {
    const groups = navByGroup();
    expect(groups.map((g) => g.group.id)).toEqual(["resumen", "cumplimiento", "gestion", "cuenta"]);
    expect(groups[0]!.group.label).toBeNull();
    expect(groups.every((g) => g.items.length > 0)).toBe(true);
  });
});

describe("isNavActive", () => {
  const active = (p: string) => visibleNav().filter((n) => isNavActive(n, p)).map((n) => n.id);

  it("Inicio solo en /app/ exacto; el resto por prefijo de segmento; una sola entrada activa por ruta", () => {
    expect(active("/app/")).toEqual(["inicio"]);
    expect(active("/app")).toEqual(["inicio"]);
    expect(active("/app/ajustes/")).toEqual(["ajustes"]);
    expect(active("/app/ajustes")).toEqual(["ajustes"]);
    expect(active("/app/ajustes/empresa/")).toEqual(["ajustes"]);
    expect(active("/app/ajustes/usuarios/")).toEqual(["usuarios"]);
    expect(active("/app/equipo/nueva/")).toEqual(["equipo"]);
    expect(active("/app/seguridad/")).toEqual(["seguridad"]);
    expect(active("/app/calendario/")).toEqual(["calendario"]);
    expect(active("/app/ajustes/?x=1#a")).toEqual(["ajustes"]);
  });

  it("no hay coincidencias por prefijo parcial ni en rutas desconocidas", () => {
    expect(active("/app/ajustes-de-otra-cosa/")).toEqual([]);
    expect(active("/app/desconocida/")).toEqual([]);
    expect(active("/applet/")).toEqual([]);
  });

  it("gana la entrada más concreta y `also` mantiene activa la entrada principal", () => {
    const nav: AppNavItem[] = [
      { id: "a", href: "/app/facturas/", label: { en: "A", es: "A" }, icon: "document", also: ["/app/importar/"], group: "cuenta" },
      { id: "b", href: "/app/facturas/emitir/", label: { en: "B", es: "B" }, icon: "plus", group: "cuenta" },
    ];
    const ids = (p: string) => nav.filter((n) => isNavActive(n, p, nav)).map((n) => n.id);
    expect(ids("/app/facturas/")).toEqual(["a"]);
    expect(ids("/app/facturas/emitir/")).toEqual(["b"]);
    expect(ids("/app/importar/csv/")).toEqual(["a"]);
  });
});

describe("currentNavLabel", () => {
  it("etiqueta de la sección actual en el idioma de la persona, o el texto de reserva", () => {
    expect(currentNavLabel("/app/ajustes/", "en", "Menu")).toBe("Settings");
    expect(currentNavLabel("/app/ajustes/", "es", "Menú")).toBe("Ajustes");
    expect(currentNavLabel("/app/", "es", "Menú")).toBe("Inicio");
    expect(currentNavLabel("/app/nada/", "en", "Menu")).toBe("Menu");
  });
});

describe("guardas de las páginas de /app/", () => {
  /** Todas las page.tsx bajo (shell), salvo el comodín del 404. */
  function shellPages(dir: string): string[] {
    const out: string[] = [];
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) out.push(...shellPages(p));
      else if (e.name === "page.tsx" && !p.includes("[...rest]")) out.push(p);
    }
    return out;
  }

  it("toda pestaña llama a requireAppUser o a requireEntity, que lo incluye (el layout no se vuelve a ejecutar al navegar) y se renderiza por petición", () => {
    const pages = shellPages(path.join(APP_DIR, "(shell)"));
    expect(pages.length).toBeGreaterThanOrEqual(3);
    for (const p of pages) {
      const src = readFileSync(p, "utf8");
      expect(src, p).toMatch(/await require(AppUser|Entity)\(["'`]\/app\//);
      expect(src, p).toContain('export const dynamic = "force-dynamic"');
      expect(src, p).toContain("generateMetadata");
    }
  });

  it("el layout del marco usa la guarda y la incorporación queda fuera de él (sin bucle)", () => {
    const layout = readFileSync(path.join(APP_DIR, "(shell)/layout.tsx"), "utf8");
    expect(layout).toContain("requireAppSession");
    expect(layout).toContain("force-dynamic");
    const onboarding = readFileSync(path.join(APP_DIR, "bienvenida/page.tsx"), "utf8");
    expect(onboarding).not.toContain("requireAppUser(");
    expect(onboarding).toContain("requireSessionUser");
    expect(onboarding).toContain("force-dynamic");
  });

  it("el 404 de /app/ y el comodín existen dentro del marco", () => {
    expect(existsSync(path.join(APP_DIR, "(shell)/[...rest]/page.tsx"))).toBe(true);
    expect(existsSync(path.join(APP_DIR, "(shell)/not-found.tsx"))).toBe(true);
  });

  it("ninguna pestaña tiene loading.tsx: su límite de Suspense llevaría la redirección de la guarda (y el 404) a un 200 en streaming", () => {
    const found: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name === "loading.tsx") found.push(p);
      }
    };
    walk(APP_DIR);
    expect(found).toEqual([]);
  });

  it("el layout no redirige a la incorporación (no conoce la ruta y perdería el destino): lo hace la guarda de cada página", () => {
    const layout = readFileSync(path.join(APP_DIR, "(shell)/layout.tsx"), "utf8");
    expect(layout).toContain("requireAppSession");
    expect(layout).not.toContain("requireAppUser");
  });
});

describe("nav-config: requiresScope y visibleNav(nav, ctx) (docs/APP-DESIGN.md §1.1)", () => {
  const item = (id: string, over: Partial<AppNavItem> = {}): AppNavItem => ({ id, href: `/app/${id}/`, label: { en: id, es: id }, icon: "globe", group: "gestion", ...over });
  const nav = [item("libre"), item("decl", { requiresScope: ["declaraciones"] }), item("buzon", { requiresScope: "any" }), item("varios", { requiresScope: ["a", "b"] })];
  const ids = (scopes: string[]) => visibleNav(nav, { scopes }).map((n) => n.id);
  it("sin alcances solo se ve lo que no pide ninguno", () => {
    expect(ids([])).toEqual(["libre"]);
    expect(visibleNav(nav).map((n) => n.id)).toEqual(["libre"]);
  });
  it("un alcance concreto muestra las entradas que lo piden; \"any\" basta con cualquiera", () => {
    expect(ids(["declaraciones"])).toEqual(["libre", "decl", "buzon"]);
    expect(ids(["b"])).toEqual(["libre", "buzon", "varios"]);
    expect(ids(["otro"])).toEqual(["libre", "buzon"]);
  });
  it("sigue ocultando las entradas deshabilitadas y navByGroup respeta el contexto", () => {
    expect(visibleNav([item("x", { enabled: false })], { scopes: ["a"] })).toEqual([]);
    expect(navByGroup(nav, { scopes: [] }).flatMap((g) => g.items.map((n) => n.id))).toEqual(["libre"]);
    expect(navByGroup(nav, { scopes: ["declaraciones"] }).flatMap((g) => g.items.map((n) => n.id))).toContain("decl");
  });
  it("la Fase 1 no usa requiresScope: con el contexto vacío se ve todo lo habilitado", () => {
    expect(APP_NAV.some((n) => n.requiresScope !== undefined)).toBe(false);
    expect(visibleNav(APP_NAV, NO_NAV_CONTEXT)).toEqual(visibleNav());
  });
});

describe("accountInitial (avatar de la cuenta)", () => {
  it("primer grafema en mayúscula, sin partir emojis ni letras fuera del plano básico", () => {
    expect(accountInitial("acme co.", "a@b.es")).toBe("A");
    expect(accountInitial("  élan", null)).toBe("É");
    expect(accountInitial("🚀 Cohete SL", null)).toBe("🚀");
    expect(accountInitial("\u{1D49C}cme", null)).toBe("\u{1D49C}");
    expect(accountInitial("👩‍💻 Dev", null)).toBe("👩‍💻");
  });
  it("sin empresa usa el correo; sin nada, «?»", () => {
    expect(accountInitial(null, "ana@acme.example")).toBe("A");
    expect(accountInitial("  ", "")).toBe("?");
  });
});
