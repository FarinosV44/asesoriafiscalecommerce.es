import { defineConfig } from "vitest/config";
import path from "node:path";

const r = (p: string) => path.resolve(import.meta.dirname, p);

export default defineConfig({
  resolve: { alias: { "@": r("src"), "server-only": r("tests/unit/empty.ts") } },
  test: { include: ["tests/unit/**/*.test.ts"], env: { HOLD_UNREVIEWED: "true" } },
});
