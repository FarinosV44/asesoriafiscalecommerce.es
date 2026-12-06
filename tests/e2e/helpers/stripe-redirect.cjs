/**
 * Solo para las pruebas E2E con el cobro abierto (tests/e2e/plan.spec.ts): redirige las llamadas del SDK de Stripe (https://api.stripe.com)
 * a un Stripe SIMULADO en 127.0.0.1:E2E_STRIPE_PORT, para que el servidor de Next pinte `/app/plan/cambiar/` sin tocar la red. Se carga con
 * `NODE_OPTIONS=--require <este fichero>` al arrancar `next start`; no forma parte de la aplicación y no hace nada sin E2E_STRIPE_PORT
 * ni si STRIPE_SECRET_KEY no es una clave de pruebas (sk_test_): con una clave real jamás redirige nada.
 */
const testKey = String(process.env.STRIPE_SECRET_KEY || "").startsWith("sk_test_");
const port = testKey ? Number(process.env.E2E_STRIPE_PORT || 0) : 0;
if (port) {
  const http = require("node:http");
  const https = require("node:https");
  const original = https.request;
  https.request = function request(options, ...rest) {
    const host = options && (options.hostname || options.host);
    if (typeof options === "object" && host === "api.stripe.com") {
      const { agent: _agent, ...plain } = options;
      return http.request({ ...plain, protocol: "http:", host: "127.0.0.1", hostname: "127.0.0.1", port }, ...rest);
    }
    return original.call(this, options, ...rest);
  };
}
