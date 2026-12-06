/**
 * Errores `plan_limit:<clave>` (D3) en el lado TypeScript: la clave se reconoce solo si es conocida, los servicios del área
 * privada (EPR, productos…) la devuelven como resultado cerrado `plan_limit`, cada clave tiene mensaje en los dos idiomas y
 * `featureAccess` sigue a `enforce_limits` igual que `app_private.plan_allows`.
 */
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { DB_FEATURE_GATES, FEATURE_MIN_PLAN, NUMERIC_LIMIT_KEYS, PLAN_LIMIT_ERROR_KEYS, planLimitKey, planLimitMessage, type FeatureId } from "@/content/plan-limits";
import { classifyDbError, DbError, failure } from "@/server/db-errors";
import { featureAccess } from "@/server/billing/entitlements";

describe("planLimitKey", () => {
  it("todas las claves conocidas, con o sin texto alrededor", () => {
    expect([...PLAN_LIMIT_ERROR_KEYS]).toEqual([...NUMERIC_LIMIT_KEYS, ...DB_FEATURE_GATES]);
    for (const k of PLAN_LIMIT_ERROR_KEYS) {
      expect(planLimitKey({ message: `plan_limit:${k}` })).toBe(k);
      expect(planLimitKey({ message: `ERROR: plan_limit:${k} (P0001)` })).toBe(k);
    }
  });
  it("una clave desconocida, otro error o nada: null", () => {
    expect(planLimitKey({ message: "plan_limit:asistente" })).toBeNull();
    expect(planLimitKey({ message: "plan_limit_key_invalid" })).toBeNull();
    expect(planLimitKey({ message: "hard_limit:products" })).toBeNull();
    expect(planLimitKey(null)).toBeNull();
    expect(planLimitKey({})).toBeNull();
  });
  it("cada clave tiene mensaje en español y en inglés, distintos y con «plan»", () => {
    for (const k of PLAN_LIMIT_ERROR_KEYS) {
      const es = planLimitMessage({ message: `plan_limit:${k}` }, "es");
      const en = planLimitMessage({ message: `plan_limit:${k}` }, "en");
      expect(es, k).toMatch(/plan/);
      expect(en, k).toMatch(/plan/);
      expect(es).not.toBe(en);
    }
  });
});

describe("classifyDbError con plan_limit", () => {
  it("las funciones vigiladas y los límites llegan como plan_limit con la clave en detail", () => {
    for (const k of PLAN_LIMIT_ERROR_KEYS) {
      expect(classifyDbError(new DbError("P0001", `plan_limit:${k}`))).toEqual({ error: "plan_limit", detail: k, code: "P0001" });
    }
    expect(failure("epr.save", new DbError("P0001", "plan_limit:epr"))).toEqual({ ok: false, error: "plan_limit", detail: "epr" });
  });
  it("lo demás no cambia: hard_limit sigue siendo limit y una clave desconocida no se cuela en detail", () => {
    expect(classifyDbError(new DbError("P0001", "hard_limit:products"))).toEqual({ error: "limit", detail: "products", code: "P0001" });
    expect(classifyDbError(new DbError("P0001", "plan_limit:asistente"))).toEqual({ error: "unavailable", code: "P0001" });
    expect(classifyDbError(new DbError("42501", "plan_limit:epr"))).toEqual({ error: "forbidden", code: "42501" });
  });
});

describe("featureAccess sigue a enforce_limits (como app_private.plan_allows)", () => {
  it("con enforce_limits apagado todo está abierto; encendido, manda el plan", () => {
    for (const f of Object.keys(FEATURE_MIN_PLAN) as FeatureId[]) {
      expect(featureAccess({ plan: "free", enforced: false }, f).allowed, f).toBe(true);
      expect(featureAccess({ plan: "free", enforced: true }, f).allowed, f).toBe(FEATURE_MIN_PLAN[f] === "free");
      expect(featureAccess({ plan: "empresa", enforced: true }, f).allowed, f).toBe(true);
    }
    expect(featureAccess({ plan: "control", enforced: true }, "epr")).toEqual({ allowed: true, requiredPlan: "control" });
    expect(featureAccess({ plan: "control", enforced: true }, "api_privada")).toEqual({ allowed: false, requiredPlan: "empresa" });
  });
});
