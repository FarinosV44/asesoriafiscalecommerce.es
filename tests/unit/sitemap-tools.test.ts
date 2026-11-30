import { afterEach, describe, expect, it, vi } from "vitest";

/** hreflang de las herramientas: solo equivalentes reales (D-024) y solo si las herramientas se indexan (misma puerta que el catálogo). */
async function loadSitemap() {
  vi.resetModules();
  const mod = await import("@/app/sitemap");
  return mod.default();
}

afterEach(() => vi.unstubAllEnvs());

describe("sitemap: herramientas inglesas y hreflang", () => {
  it("con HOLD_UNREVIEWED=true no anuncia las inglesas y /herramientas/ no apunta a /en/tools/", async () => {
    vi.stubEnv("HOLD_UNREVIEWED", "true");
    const entries = await loadSitemap();
    expect(entries.filter((e) => e.url.includes("/en/tools/"))).toEqual([]);
    const hub = entries.find((e) => e.url.endsWith("/herramientas/"));
    expect(hub).toBeDefined();
    expect(hub!.alternates).toBeUndefined();
    for (const e of entries) expect(JSON.stringify(e.alternates ?? {}), e.url).not.toContain("/en/tools/");
  });

  it("indexado: índice y herramientas con hreflang recíproco y x-default inglés", async () => {
    vi.stubEnv("HOLD_UNREVIEWED", "false");
    const entries = await loadSitemap();
    const en = entries.filter((e) => e.url.includes("/en/tools/"));
    expect(en).toHaveLength(9);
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
  });
});
