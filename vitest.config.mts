import { defineConfig } from "vitest/config";
import path from "node:path";

const r = (p: string) => path.resolve(import.meta.dirname, p);

export default defineConfig({
  resolve: { alias: { "@": r("src"), "server-only": r("tests/unit/empty.ts") } },
  // STRIPE_TAX_RATE_IVA: entorno de cobro bien configurado por defecto en las pruebas (sin tipo de IVA no se cobra).
  test: { include: ["tests/unit/**/*.test.ts"], env: { HOLD_UNREVIEWED: "true", STRIPE_TAX_RATE_IVA: "txr_test_iva" } },
});
