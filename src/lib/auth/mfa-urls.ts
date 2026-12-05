/** Pantalla de activación del segundo factor (TOTP), con el destino codificado (se vuelve a validar con safeNext en el servidor). */
export function mfaEnrolUrl(next: string): string {
  return `/acceso/mfa/activar/?next=${encodeURIComponent(next)}`;
}
