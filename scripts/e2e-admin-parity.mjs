// Paridad de la 404 de /admin (tests/e2e/admin-404-parity.spec.ts) contra un servidor compilado y un Supabase simulado.
// Uso: npm run build && npm run test:e2e:admin404   (puertos libres propios; no toca ningún otro proceso)
import { spawn } from "node:child_process";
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
const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const server = spawn(npx, ["next", "start", "-p", String(appPort)], { env, stdio: "inherit", shell: process.platform === "win32" });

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
  code = await new Promise((resolve) => spawn(npx, ["playwright", "test", "tests/e2e/admin-404-parity.spec.ts"], { env, stdio: "inherit", shell: process.platform === "win32" }).on("exit", (c) => resolve(c ?? 1)));
} catch (e) {
  console.error(String(e instanceof Error ? e.message : e));
} finally {
  if (process.platform === "win32") spawn("taskkill", ["/pid", String(server.pid), "/T", "/F"], { stdio: "ignore" });
  else server.kill("SIGTERM");
}
process.exit(code);
