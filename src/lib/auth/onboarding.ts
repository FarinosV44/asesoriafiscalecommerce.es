/**
 * Contrato de la incorporación entre el acceso (U4) y el área privada (U6): una sola definición de la ruta y del valor de
 * `profiles.onboarding_step` con la incorporación terminada. Sin Next ni Supabase: lo importan el callback, el formulario de
 * alta, las plantillas de correo y el servidor del área privada, y las pruebas.
 */

/** Destino de la incorporación (fuera del marco del área privada, para no entrar en bucle con su guarda). */
export const ONBOARDING_PATH = "/app/bienvenida/";

/** Valor de `profiles.onboarding_step` con la incorporación terminada: el que espera `landAfterSession` (src/lib/auth/callback.ts). */
export const ONBOARDING_DONE = "done";
