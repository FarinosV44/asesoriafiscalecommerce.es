import { afterEach, describe, expect, it, vi } from "vitest";

// Cada prueba recarga los módulos y reconstruye el mapa del sitio (todo el contenido): con toda la batería en paralelo pasa de los 5 s por defecto.
vi.setConfig({ testTimeout: 30_000 });

/**
 * hreflang de las herramientas: solo equivalentes reales (D-024) y solo si las herramientas se indexan (misma puerta que el
 * catálogo: `toolsIndexable()` = reglas aprobadas o INDEX_UNREVIEWED). La puerta se simula explícitamente para que la prueba no
 * dependa de que hoy las reglas estén pendientes: cuando se aprueben, seguirá probando lo mismo.
 */
async function loadSitemap(opts: { holdUnreviewed: boolean; rulesApproved: boolean }) {
  vi.resetModules();
  vi.stubEnv("HOLD_UNREVIEWED", String(opts.holdUnreviewed));
  vi.doMock("@/rules/engine", async (original) => ({ ...(await original<typeof import("@/rules/engine")>()), RULES_REVIEW_STATUS: opts.rulesApproved ? "approved" : "pending" }));
  const mod = await import("@/app/sitemap");
  return mod.default();
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.doUnmock("@/rules/engine");
});

const hasEnglishTools = (entries: { url: string }[]) => entries.some((e) => e.url.includes("/en/tools/"));

function expectIndexed(entries: Awaited<ReturnType<typeof loadSitemap>>) {
  const en = entries.filter((e) => e.url.includes("/en/tools/"));
  expect(en).toHaveLength(10);
  for (const e of en) {
    const langs = e.alternates?.languages as Record<string, string>;
    expect(langs.en, e.url).toBeDefined();
    expect(langs["x-default"], e.url).toBe(langs.en);
    expect(langs["es-ES"], e.url).toContain("/herramientas/");
  }
  const hub = entries.find((e) => e.url.endsWith("/herramientas/"))!;
  expect((hub.alternates?.languages as Record<string, string>).en).toContain("/en/tools/");
  const oss = entries.find((e) => e.url.endsWith("/herramientas/evaluador-oss-ioss/"))!;
  expect((oss.alternates?.languages as Record<string, string>).en).toContain("/en/tools/oss-ioss-checker/");
  const dac7 = entries.find((e) => e.url.endsWith("/herramientas/evaluador-dac7/"))!;
  expect(dac7.alternates).toBeUndefined();
}

describe("sitemap: herramientas inglesas y hreflang", () => {
  it("con las herramientas cerradas (reglas pendientes y HOLD_UNREVIEWED=true) no anuncia las inglesas ni apunta a ellas", async () => {
    const entries = await loadSitemap({ holdUnreviewed: true, rulesApproved: false });
    expect(hasEnglishTools(entries)).toBe(false);
    const hub = entries.find((e) => e.url.endsWith("/herramientas/"));
    expect(hub).toBeDefined();
    expect(hub!.alternates).toBeUndefined();
    for (const e of entries) expect(JSON.stringify(e.alternates ?? {}), e.url).not.toContain("/en/tools/");
  });

  it("indexado sin revisión (HOLD_UNREVIEWED=false): índice y herramientas con hreflang recíproco y x-default inglés", async () => {
    expectIndexed(await loadSitemap({ holdUnreviewed: false, rulesApproved: false }));
  });

  it("con las reglas aprobadas, aunque se cierre lo no revisado, también se indexa con hreflang", async () => {
    expectIndexed(await loadSitemap({ holdUnreviewed: true, rulesApproved: true }));
  });
});
