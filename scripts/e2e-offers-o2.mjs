// E2E de /admin/ofertas/ (OFFERS O2) contra un servidor compilado y un Supabase simulado (tests/e2e/helpers/mock-offers.ts).
// Uso: npm run build && npm run test:e2e:offers   (puertos libres propios; solo cierra el servidor que lanza)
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
  // Cliente de servicio de la guarda: apunta al simulado; no es una clave real.
  SUPABASE_SERVICE_ROLE_KEY: "valor-de-prueba-servicio",
  ADMIN_USER: "t",
  ADMIN_PASSWORD: "t",
  E2E_ADMIN_MOCK: "1",
  E2E_MOCK_SUPABASE_PORT: String(mockPort),
  E2E_BASE_URL: `http://localhost:${appPort}`,
};
// Sin pasarelas reales: ni Stripe ni Resend (la oferta se envía y la pantalla avisa de que el correo no está configurado).
delete env.STRIPE_SECRET_KEY;
delete env.RESEND_API_KEY;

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
  code = await new Promise((resolve) => spawn(process.execPath, [require.resolve("@playwright/test/cli"), "test", "tests/e2e/admin-offers.spec.ts", "--workers=1", ...process.argv.slice(2)], { env, stdio: "inherit" }).on("exit", (c) => resolve(c ?? 1)));
} catch (e) {
  console.error(String(e instanceof Error ? e.message : e));
} finally {
  server.kill();
}
process.exit(code);
