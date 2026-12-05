/**
 * D-069/D-070 aplicados en código, no solo en el script: con alguna función anunciada sin construir, la plataforma no se
 * presenta abierta, el cobro de Control no se activa y la compilación con el interruptor encendido falla con un mensaje claro.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { FEATURE_BUILT } from "@/content/feature-build";
import { assertReleaseGate, unbuiltControl } from "@/lib/release-gate";
import { resolvePlatformOpen } from "@/lib/platform";
import { billingEnabled, billingRequested } from "@/server/billing/stripe";

const ALL = Object.fromEntries(Object.keys(FEATURE_BUILT).map((k) => [k, true]));
const noControl = { ...ALL, "control.import": false };
const noModule = { ...ALL, "module.paises": false };

afterEach(() => vi.unstubAllEnvs());

describe("platformOpen", () => {
  it("abierta solo si el interruptor está en true Y todo está construido", () => {
    expect(resolvePlatformOpen("true", ALL)).toBe(true);
    expect(resolvePlatformOpen("true", noModule)).toBe(false);
    expect(resolvePlatformOpen("true", noControl)).toBe(false);
    expect(resolvePlatformOpen("false", ALL)).toBe(false);
    expect(resolvePlatformOpen(undefined, ALL)).toBe(false);
  });
  it("con el mapa real de hoy (funciones sin construir) pedir la apertura no la abre", () => {
    expect(resolvePlatformOpen("true", FEATURE_BUILT)).toBe(Object.values(FEATURE_BUILT).every(Boolean));
  });
});

describe("billingEnabled", () => {
  const on = () => {
    vi.stubEnv("BILLING_ENABLED", "true");
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_unit_tests_only_0000000000");
  };
  it("pedido y con alguna función de Control sin construir: no se activa el cobro", () => {
    on();
    expect(billingRequested()).toBe(true);
    expect(billingEnabled(noControl)).toBe(false);
    expect(billingEnabled(ALL)).toBe(true);
  });
  it("una función que no es de Control no bloquea el cobro de Control (sí bloquea la apertura)", () => {
    on();
    expect(billingEnabled(noModule)).toBe(true);
  });
  it("sin BILLING_ENABLED o sin clave sigue apagado", () => {
    vi.stubEnv("BILLING_ENABLED", "true");
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    expect(billingEnabled(ALL)).toBe(false);
    vi.stubEnv("BILLING_ENABLED", "false");
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_unit_tests_only_0000000000");
    expect(billingEnabled(ALL)).toBe(false);
  });
  it("unbuiltControl solo mira las claves control.*", () => {
    expect(unbuiltControl(noModule)).toEqual([]);
    expect(unbuiltControl(noControl)).toEqual(["control.import"]);
  });
});

describe("assertReleaseGate (next.config.ts)", () => {
  it("apertura pedida con funciones sin construir: lanza y las enumera", () => {
    expect(() => assertReleaseGate({ NEXT_PUBLIC_PLATFORM_OPEN: "true" }, noModule)).toThrow(/module\.paises/);
    expect(() => assertReleaseGate({ NEXT_PUBLIC_PLATFORM_OPEN: "true" }, FEATURE_BUILT)).toThrow(/release gate/i);
  });
  it("cobro pedido con Control sin construir: lanza; con solo módulos sin construir no", () => {
    expect(() => assertReleaseGate({ BILLING_ENABLED: "true" }, noControl)).toThrow(/control\.import/);
    expect(() => assertReleaseGate({ BILLING_ENABLED: "true" }, noModule)).not.toThrow();
  });
  it("cerrada (o todo construido) no lanza", () => {
    expect(() => assertReleaseGate({}, FEATURE_BUILT)).not.toThrow();
    expect(() => assertReleaseGate({ NEXT_PUBLIC_PLATFORM_OPEN: "false", BILLING_ENABLED: "false" }, FEATURE_BUILT)).not.toThrow();
    expect(() => assertReleaseGate({ NEXT_PUBLIC_PLATFORM_OPEN: "true", BILLING_ENABLED: "true" }, ALL)).not.toThrow();
  });
});

describe("next.config.ts y package.json", () => {
  it("compilar con NEXT_PUBLIC_PLATFORM_OPEN=true y funciones sin construir lanza al cargar la configuración", async () => {
    if (Object.values(FEATURE_BUILT).every(Boolean)) return; // con todo construido la puerta pasa por diseño
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_PLATFORM_OPEN", "true");
    await expect(import("../../next.config")).rejects.toThrow(/Release gate[\s\S]*free\.diagnosis/);
    vi.resetModules();
    vi.unstubAllEnvs();
    vi.stubEnv("NEXT_PUBLIC_PLATFORM_OPEN", "");
    vi.stubEnv("BILLING_ENABLED", "true");
    await expect(import("../../next.config")).rejects.toThrow(/control\.import/);
    vi.resetModules();
    vi.unstubAllEnvs();
    vi.stubEnv("NEXT_PUBLIC_PLATFORM_OPEN", "");
    vi.stubEnv("BILLING_ENABLED", "");
    await expect(import("../../next.config")).resolves.toHaveProperty("default");
  });
  it("prebuild ejecuta la puerta y el script usa el flag de Node 22", async () => {
    const pkg = (await import("../../package.json")).default as { scripts: Record<string, string> };
    expect(pkg.scripts.prebuild).toMatch(/release:gate/);
    expect(pkg.scripts["release:gate"]).toContain("--experimental-strip-types");
  });
});
