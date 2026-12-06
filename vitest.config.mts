import { defineConfig } from "vitest/config";
import path from "node:path";

const r = (p: string) => path.resolve(import.meta.dirname, p);

export default defineConfig({
  resolve: { alias: { "@": r("src"), "server-only": r("tests/unit/empty.ts") } },
  // PDF_INSPECT_TIMEOUT_MS: el plazo del hilo de revisión de PDF es de reloj y la suite corre muchos ficheros en paralelo (src/server/documents/pdf-inspect.ts).
  test: { include: ["tests/unit/**/*.test.ts"], env: { HOLD_UNREVIEWED: "true", PDF_INSPECT_TIMEOUT_MS: "10000" } },
});
