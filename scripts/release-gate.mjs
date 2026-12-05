#!/usr/bin/env node
/**
 * Puerta de lanzamiento (D-069): falla (código 1) si NEXT_PUBLIC_PLATFORM_OPEN sería «true» mientras alguna función anunciada en las
 * tarjetas de plan o en la portada no esté construida (src/content/feature-build.ts). Con la plataforma cerrada, solo informa.
 *   npm run release:gate                          con el entorno actual
 *   NEXT_PUBLIC_PLATFORM_OPEN=true npm run release:gate   simula el entorno de producción
 *   npm run release:gate -- --open                lo mismo, sin tocar el entorno
 * Lee los .ts directamente: necesita Node 22.18 o superior (el desarrollo y el CI de este proyecto usan una versión que lo trae).
 * Se ejecuta en la lista de salida a producción (docs/DEPLOY-HOSTINGER.md) antes de compilar con la plataforma abierta.
 */
import { FEATURE_BUILT } from "../src/content/feature-build.ts";
import { formatGate, releaseGate } from "../src/lib/release-gate.ts";

const value = process.argv.includes("--open") ? "true" : process.env.NEXT_PUBLIC_PLATFORM_OPEN;
const result = releaseGate(value, FEATURE_BUILT);
console.log(formatGate(result));
process.exit(result.ok ? 0 : 1);
