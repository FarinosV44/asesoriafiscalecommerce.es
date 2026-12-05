// Paridad de la 404 de /admin (tests/e2e/admin-404-parity.spec.ts) contra un servidor compilado y un Supabase simulado.
// Uso: npm run build && npm run test:e2e:admin404   (puertos libres propios; no toca ningún otro proceso)
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import net from "node:net";

const freePort = () =>
  new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
    s.on("error", reject);
  });

const [appPort, mockPort] = [await freePort(), await freePort()];
const env = {
  ...process.env,
  NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${mockPort}`,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "valor-de-prueba",
  ADMIN_USER: "t",
  ADMIN_PASSWORD: "t",
  E2E_ADMIN_MOCK: "1",
  E2E_MOCK_SUPABASE_PORT: String(mockPort),
  E2E_BASE_URL: `http://localhost:${appPort}`,
};
// Se lanzan los ficheros de node directamente (sin npx ni shell): así el proceso del servidor es el nuestro y se puede cerrar sin dejar huérfanos.
const require = createRequire(import.meta.url);
const server = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "start", "-p", String(appPort)], { env, stdio: "inherit" });

const ready = async () => {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://localhost:${appPort}/nf-404/`, { headers: { Authorization: "Basic " + Buffer.from("t:t").toString("base64") } });
      if (r.status > 0) return true;
    } catch {
      /* aún no */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
};

let code = 1;
try {
  if (!(await ready())) throw new Error("el servidor no arrancó (¿falta npm run build?)");
  code = await new Promise((resolve) => spawn(process.execPath, [require.resolve("@playwright/test/cli"), "test", "tests/e2e/admin-404-parity.spec.ts"], { env, stdio: "inherit" }).on("exit", (c) => resolve(c ?? 1)));
} catch (e) {
  console.error(String(e instanceof Error ? e.message : e));
} finally {
  server.kill();
}
process.exit(code);
