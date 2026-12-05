#!/usr/bin/env node
/**
 * Puerta de lanzamiento (D-069): falla (código 1) si NEXT_PUBLIC_PLATFORM_OPEN sería «true» mientras alguna función anunciada en las
 * tarjetas de plan o en la portada no esté construida (src/content/feature-build.ts) o los textos legales sigan sin aprobar (`LEGAL_DOCS_REVIEW_STATUS` distinto de «approved», src/content/legal/types.ts). Con la plataforma cerrada, solo informa.
 *   npm run release:gate                          con el entorno actual
 *   NEXT_PUBLIC_PLATFORM_OPEN=true npm run release:gate   simula el entorno de producción
 *   npm run release:gate -- --open                lo mismo, sin tocar el entorno
 *   npm run release:gate -- --quiet               una sola línea si no bloquea (lo usa `prebuild`)
 * Lee los .ts directamente con `--experimental-strip-types` (package.json): funciona desde Node 22.6, incluida la 22.12 de
 * Hostinger. En Node 24 el flag es redundante pero válido. Además, `next.config.ts` aplica la misma regla al compilar.
 * Se ejecuta antes de cada `npm run build` (script `prebuild`) y en la lista de salida a producción (docs/DEPLOY-HOSTINGER.md).
 */
import { FEATURE_BUILT } from "../src/content/feature-build.ts";
import { LEGAL_DOCS_REVIEW_STATUS } from "../src/content/legal/types.ts";
import { formatGate, legalBlockers, releaseGate } from "../src/lib/release-gate.ts";

const value = process.argv.includes("--open") ? "true" : process.env.NEXT_PUBLIC_PLATFORM_OPEN;
const result = releaseGate(value, FEATURE_BUILT, legalBlockers(LEGAL_DOCS_REVIEW_STATUS));
console.log(process.argv.includes("--quiet") && result.ok ? "release gate: OK" : formatGate(result));
// exitCode y no process.exit(): en Windows con Node 24, salir a la fuerza con la salida aún en una tubería dispara una aserción de libuv
// (UV_HANDLE_CLOSING, código 127) y rompía `prebuild` de forma intermitente.
process.exitCode = result.ok ? 0 : 1;
