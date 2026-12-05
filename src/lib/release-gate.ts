/**
 * Puerta de lanzamiento (D-069). Sin imports: la ejecuta Node directamente desde scripts/release-gate.mjs.
 *
 * Regla: la plataforma no se abre (NEXT_PUBLIC_PLATFORM_OPEN=true) mientras alguna función que enseñan las tarjetas de plan o la
 * portada no esté construida (src/content/feature-build.ts). Con la plataforma cerrada no bloquea nada: solo informa de lo que falta.
 */
export interface GateResult {
  /** La plataforma se abriría con este valor del interruptor. */
  open: boolean;
  /** Claves de las funciones anunciadas que aún no están construidas. */
  unbuilt: string[];
  /** false = no se puede abrir: hay funciones sin construir y el interruptor está encendido. */
  ok: boolean;
}

/** Mismo criterio que `parsePlatformOpen` (src/lib/platform.ts): solo el texto «true» abre. */
export const isOpenValue = (value: string | undefined): boolean => value === "true";

export function releaseGate(platformOpenValue: string | undefined, built: Readonly<Record<string, boolean>>): GateResult {
  const open = isOpenValue(platformOpenValue);
  const unbuilt = Object.entries(built)
    .filter(([, done]) => done !== true)
    .map(([key]) => key);
  return { open, unbuilt, ok: !open || unbuilt.length === 0 };
}

/** Texto para la terminal. */
export function formatGate(r: GateResult): string {
  const lines: string[] = [];
  if (r.ok && r.open) lines.push("release gate: OK. NEXT_PUBLIC_PLATFORM_OPEN=true y todas las funciones anunciadas están construidas.");
  else if (r.ok) lines.push(`release gate: la plataforma está cerrada (NEXT_PUBLIC_PLATFORM_OPEN no es «true»). Sin construir todavía: ${r.unbuilt.length}.`);
  else lines.push(`release gate: BLOQUEADO. NEXT_PUBLIC_PLATFORM_OPEN=true abriría la plataforma con ${r.unbuilt.length} función(es) anunciada(s) sin construir:`);
  for (const k of r.unbuilt) lines.push(`  - ${k}`);
  if (!r.ok) lines.push("Construye las funciones (y márcalas en src/content/feature-build.ts) o deja la plataforma cerrada.");
  return lines.join("\n");
}
