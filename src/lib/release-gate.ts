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

/** Clave con la que la puerta nombra los textos legales sin aprobar (unidad LEGAL). */
export const LEGAL_BLOCKER = "legal.documents-approved";

/** Bloqueos por los textos legales: mientras `LEGAL_DOCS_REVIEW_STATUS` (src/content/legal/types.ts) no sea «approved», no se abre. */
export const legalBlockers = (status: string): string[] => (status === "approved" ? [] : [LEGAL_BLOCKER]);

/**
 * `extraBlockers`: motivos adicionales que impiden abrir (p. ej. `legalBlockers(LEGAL_DOCS_REVIEW_STATUS)`); se suman a las
 * funciones sin construir.
 */
export function releaseGate(platformOpenValue: string | undefined, built: Readonly<Record<string, boolean>>, extraBlockers: readonly string[] = []): GateResult {
  const open = isOpenValue(platformOpenValue);
  const unbuilt = [
    ...Object.entries(built)
      .filter(([, done]) => done !== true)
      .map(([key]) => key),
    ...extraBlockers,
  ];
  return { open, unbuilt, ok: !open || unbuilt.length === 0 };
}

/** Funciones de Control (`control.*`) sin construir: mientras haya alguna, no se puede cobrar el plan (D-070). */
export const CONTROL_PREFIX = "control.";
export function unbuiltControl(built: Readonly<Record<string, boolean>>): string[] {
  return Object.entries(built)
    .filter(([key, done]) => key.startsWith(CONTROL_PREFIX) && done !== true)
    .map(([key]) => key);
}

/**
 * Aplicación en la compilación (next.config.ts): lanza si el entorno pide abrir la plataforma (NEXT_PUBLIC_PLATFORM_OPEN=true)
 * con funciones anunciadas sin construir, o activar el cobro (BILLING_ENABLED=true) con funciones de Control sin construir.
 * Con todo cerrado no hace nada. El mensaje nombra las funciones que faltan.
 */
export function assertReleaseGate(env: Readonly<Record<string, string | undefined>>, built: Readonly<Record<string, boolean>>, extraBlockers: readonly string[] = []): void {
  const problems: string[] = [];
  const gate = releaseGate(env.NEXT_PUBLIC_PLATFORM_OPEN, built, extraBlockers);
  if (!gate.ok) problems.push(`NEXT_PUBLIC_PLATFORM_OPEN=true abriría la plataforma con ${gate.unbuilt.length} motivo(s) pendiente(s) (funciones anunciadas sin construir o textos legales sin aprobar): ${gate.unbuilt.join(", ")}`);
  const control = unbuiltControl(built);
  if (env.BILLING_ENABLED === "true" && control.length > 0) problems.push(`BILLING_ENABLED=true cobraría Control con funciones de Control sin construir: ${control.join(", ")}`);
  if (problems.length === 0) return;
  throw new Error(
    `Release gate (D-069/D-070): compilación bloqueada.\n  - ${problems.join("\n  - ")}\n` +
      "Construye las funciones y márcalas en src/content/feature-build.ts, o deja NEXT_PUBLIC_PLATFORM_OPEN y BILLING_ENABLED sin definir (docs/DEPLOY-HOSTINGER.md).",
  );
}

/** Texto para la terminal. */
export function formatGate(r: GateResult): string {
  const lines: string[] = [];
  if (r.ok && r.open) lines.push("release gate: OK. NEXT_PUBLIC_PLATFORM_OPEN=true y todas las funciones anunciadas están construidas.");
  else if (r.ok) lines.push(`release gate: la plataforma está cerrada (NEXT_PUBLIC_PLATFORM_OPEN no es «true»). Sin construir todavía: ${r.unbuilt.length}.`);
  else lines.push(`release gate: BLOQUEADO. NEXT_PUBLIC_PLATFORM_OPEN=true abriría la plataforma con ${r.unbuilt.length} motivo(s) pendiente(s) (funciones sin construir o textos legales sin aprobar):`);
  for (const k of r.unbuilt) lines.push(`  - ${k}`);
  if (!r.ok) lines.push("Construye las funciones (y márcalas en src/content/feature-build.ts), aprueba los textos legales (LEGAL_DOCS_REVIEW_STATUS) o deja la plataforma cerrada.");
  return lines.join("\n");
}
