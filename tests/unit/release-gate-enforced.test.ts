/**
 * D-069/D-070 aplicados en código, no solo en el script: con alguna función anunciada sin construir, la plataforma no se
 * presenta abierta, el cobro de Control no se activa y la compilación con el interruptor encendido falla con un mensaje claro.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { FEATURE_BUILT } from "@/content/feature-build";
import { assertReleaseGate, legalBlockers, releaseGate, unbuiltControl } from "@/lib/release-gate";
import { legalDocFor } from "@/components/layout/legal-document";
import { legalKeys } from "@/content/legal/paths";
import { LEGAL_DOCS_REVIEW_STATUS } from "@/content/legal/types";
import { resolvePlatformOpen } from "@/lib/platform";
import { billingEnabled, billingRequested } from "@/server/billing/stripe";

const ALL = Object.fromEntries(Object.keys(FEATURE_BUILT).map((k) => [k, true]));
const noControl = { ...ALL, "control.import": false };
const noModule = { ...ALL, "module.paises": false };
/** Marcador de redacción entre corchetes («[X]», «[Pendiente del letrado: …]») en texto visible. */
const PLACEHOLDER = /\[[^\]]{1,300}\]/;

afterEach(() => vi.unstubAllEnvs());

describe("platformOpen", () => {
  it("abierta solo si el interruptor está en true Y todo está construido", () => {
    // Sin motivos legales ([]): solo cuenta lo construido.
    expect(resolvePlatformOpen("true", ALL, [])).toBe(true);
    expect(resolvePlatformOpen("true", noModule, [])).toBe(false);
    expect(resolvePlatformOpen("true", noControl, [])).toBe(false);
    expect(resolvePlatformOpen("false", ALL, [])).toBe(false);
    expect(resolvePlatformOpen(undefined, ALL, [])).toBe(false);
  });
  it("con el mapa real de hoy (funciones sin construir) pedir la apertura no la abre", () => {
    expect(resolvePlatformOpen("true", FEATURE_BUILT)).toBe(Object.values(FEATURE_BUILT).every(Boolean) && LEGAL_DOCS_REVIEW_STATUS === "approved");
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
    // Con el mapa real, lanza mientras quede alguna función sin construir; con todo construido (D-081 construyó las dos de Empresa) ya no hay motivo.
    const real = expect(() => assertReleaseGate({ NEXT_PUBLIC_PLATFORM_OPEN: "true" }, FEATURE_BUILT));
    if (Object.values(FEATURE_BUILT).every(Boolean)) real.not.toThrow();
    else real.toThrow(/release gate/i);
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
    // El mensaje nombra la primera función pendiente del mapa real, no una fija: cada unidad que se integra marca la suya.
    const firstPending = Object.keys(FEATURE_BUILT).find((k) => FEATURE_BUILT[k] !== true)!;
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_PLATFORM_OPEN", "true");
    await expect(import("../../next.config")).rejects.toThrow(new RegExp(`Release gate[\\s\\S]*${firstPending.replace(".", "\\.")}`));
    vi.resetModules();
    vi.unstubAllEnvs();
    vi.stubEnv("NEXT_PUBLIC_PLATFORM_OPEN", "");
    vi.stubEnv("BILLING_ENABLED", "true");
    // El cobro de Control nombra la primera función de Control pendiente del mapa real (cada unidad que se integra marca la suya).
    const firstControl = Object.keys(FEATURE_BUILT).find((k) => k.startsWith("control.") && FEATURE_BUILT[k] !== true);
    if (firstControl) await expect(import("../../next.config")).rejects.toThrow(new RegExp(firstControl.replace(".", "\\.")));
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

describe("textos legales sin aprobar bloquean la apertura (unidad LEGAL)", () => {
  const LEGAL = "legal.documents-approved";
  it("legalBlockers: solo «approved» desbloquea", () => {
    expect(legalBlockers("approved")).toEqual([]);
    expect(legalBlockers("pending")).toEqual([LEGAL]);
    expect(legalBlockers("")).toEqual([LEGAL]);
  });
  it("releaseGate y platformOpen: todo construido pero textos legales pendientes = no se abre", () => {
    expect(releaseGate("true", ALL, legalBlockers("pending"))).toEqual({ open: true, unbuilt: [LEGAL], ok: false });
    expect(releaseGate("true", ALL, legalBlockers("approved")).ok).toBe(true);
    expect(releaseGate("false", ALL, legalBlockers("pending")).ok).toBe(true); // cerrada: solo informa
    expect(resolvePlatformOpen("true", ALL, legalBlockers("pending"))).toBe(false);
    expect(resolvePlatformOpen("true", ALL, legalBlockers("approved"))).toBe(true);
  });
  it("assertReleaseGate lanza nombrando los textos legales", () => {
    expect(() => assertReleaseGate({ NEXT_PUBLIC_PLATFORM_OPEN: "true" }, ALL, legalBlockers("pending"))).toThrow(/legal\.documents-approved/);
    expect(() => assertReleaseGate({ NEXT_PUBLIC_PLATFORM_OPEN: "true" }, ALL, legalBlockers("approved"))).not.toThrow();
    expect(() => assertReleaseGate({ NEXT_PUBLIC_PLATFORM_OPEN: "" }, ALL, legalBlockers("pending"))).not.toThrow();
  });
  it("el estado real: con LEGAL_DOCS_REVIEW_STATUS pendiente, la plataforma no se abre ni con todo construido", () => {
    expect(resolvePlatformOpen("true", ALL)).toBe(LEGAL_DOCS_REVIEW_STATUS === "approved");
  });
  it("«approved» no puede convivir con marcadores [pendiente] en los textos: la puerta no los lee, esta prueba sí", () => {
    if (LEGAL_DOCS_REVIEW_STATUS !== "approved") return;
    // Cada cadena visible por separado: serializar el documento entero mete los corchetes de los propios arrays de JSON.
    const strings = (d: ReturnType<typeof legalDocFor>) => [d.title, d.lead, ...d.sections.flatMap((s) => [s.h2, ...(s.p ?? []), ...(s.bullets ?? []), ...(s.processors ?? []).flatMap((p) => Object.values(p))])];
    for (const key of legalKeys)
      for (const l of ["es", "en"] as const) for (const t of strings(legalDocFor(key, l))) expect(t, `${key}/${l}`).not.toMatch(PLACEHOLDER);
  });
  it("el detector de marcadores encuentra uno de verdad (la prueba anterior no es vacía)", () => {
    expect("Plazo de [X] días").toMatch(PLACEHOLDER);
    expect("[Pendiente del letrado: algo.]").toMatch(PLACEHOLDER);
    expect("Plazo de 30 días").not.toMatch(PLACEHOLDER);
  });
});
