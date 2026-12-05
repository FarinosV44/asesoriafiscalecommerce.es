/**
 * Para las pruebas del cobro: simula el estado de después del lanzamiento (todas las funciones construidas) y así se prueba el
 * flujo de pago. La puerta real (con funciones sin construir) se prueba en release-gate-enforced.test.ts.
 *   vi.mock("@/content/feature-build", async (orig) => (await import("./helpers/all-built")).allBuiltFactory(orig as never));
 */
export async function allBuiltFactory(importOriginal: () => Promise<{ FEATURE_BUILT: Record<string, boolean> }>) {
  const real = await importOriginal();
  return { ...real, FEATURE_BUILT: Object.fromEntries(Object.keys(real.FEATURE_BUILT).map((k) => [k, true])) };
}
