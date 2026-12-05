/**
 * Puerta de lanzamiento (D-069): la plataforma no se abre con funciones anunciadas sin construir. Función pura
 * (src/lib/release-gate.ts), mapa de construcción (src/content/feature-build.ts) y el script real (scripts/release-gate.mjs).
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FEATURE_BUILT } from "@/content/feature-build";
import { LEGAL_DOCS_REVIEW_STATUS } from "@/content/legal/types";
import { formatGate, isOpenValue, releaseGate } from "@/lib/release-gate";
import { parsePlatformOpen } from "@/lib/platform";

const root = path.resolve(import.meta.dirname, "../..");

describe("releaseGate", () => {
  it("abierta y con alguna función sin construir: bloquea y las nombra", () => {
    const r = releaseGate("true", { "a.done": true, "b.todo": false, "c.todo": false });
    expect(r).toEqual({ open: true, unbuilt: ["b.todo", "c.todo"], ok: false });
    expect(formatGate(r)).toMatch(/BLOQUEADO/);
    expect(formatGate(r)).toContain("b.todo");
  });

  it("abierta y todo construido: pasa", () => {
    const r = releaseGate("true", { "a.done": true, "b.done": true });
    expect(r).toEqual({ open: true, unbuilt: [], ok: true });
    expect(formatGate(r)).toMatch(/OK/);
  });

  it("cerrada no bloquea aunque falte todo: solo informa", () => {
    for (const v of [undefined, "", "false", "TRUE", "1", "yes"]) {
      const r = releaseGate(v, { "a.todo": false });
      expect(r.open, String(v)).toBe(false);
      expect(r.ok, String(v)).toBe(true);
      expect(r.unbuilt).toEqual(["a.todo"]);
    }
  });

  it("solo «true» cuenta como abierta, igual que el interruptor de la plataforma", () => {
    for (const v of [undefined, "", "true", "false", "TRUE", "1", " true"]) expect(isOpenValue(v), String(v)).toBe(parsePlatformOpen(v));
  });

  it("un valor distinto de true en el mapa (por descuido) cuenta como sin construir", () => {
    expect(releaseGate("true", { "a.x": undefined as unknown as boolean }).ok).toBe(false);
  });

  it("estado real hoy: hay funciones anunciadas sin construir, así que abrir la plataforma estaría bloqueado", () => {
    const r = releaseGate("true", FEATURE_BUILT);
    expect(Object.keys(FEATURE_BUILT).length).toBeGreaterThan(10);
    // Cuando se construya todo, este test se actualiza a la par que feature-build.ts: la puerta pasa y el lanzamiento se puede decidir.
    expect(r.ok).toBe(Object.values(FEATURE_BUILT).every(Boolean));
  });
});

// Mismos flags que `npm run release:gate`: con ellos el script corre desde Node 22.6 (Hostinger usa la 22.12).
const [major, minor] = process.versions.node.split(".").map(Number);
describe.skipIf(major < 22 || (major === 22 && minor < 6))("scripts/release-gate.mjs", () => {
  const run = (env: Record<string, string>, args: string[] = []) =>
    spawnSync(process.execPath, ["--experimental-strip-types", "--disable-warning=ExperimentalWarning", "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "scripts/release-gate.mjs", ...args], {
      cwd: root,
      encoding: "utf8",
      env: { ...process.env, NEXT_PUBLIC_PLATFORM_OPEN: "", ...env },
    });

  it("cerrada: sale con 0; con el interruptor encendido y funciones sin construir, con 1", () => {
    const closed = run({});
    expect(closed.status).toBe(0);
    const open = run({ NEXT_PUBLIC_PLATFORM_OPEN: "true" });
    const allBuilt = Object.values(FEATURE_BUILT).every(Boolean) && LEGAL_DOCS_REVIEW_STATUS === "approved"; // funciones construidas Y textos legales aprobados
    expect(open.status).toBe(allBuilt ? 0 : 1);
    if (!allBuilt) expect(open.stdout).toMatch(/BLOQUEADO/);
    expect(run({}, ["--open"]).status).toBe(allBuilt ? 0 : 1);
  }, 120_000);
});
