/**
 * Nombre y ruta de la cookie del paso alternativo del segundo factor del backoffice (D-085). Solo constantes, sin dependencias: las leen el
 * módulo puro de la opción (src/server/admin/backup.ts, que la firma y verifica) y la acción de cerrar sesión, que la borra y, al ser un módulo
 * «use server» de la plataforma, no puede importar nada de src/server/admin (tests/unit/admin-surface.test.ts).
 */
export const SECOND_STEP_COOKIE = "ecc_admin_bk";
/** Ruta con la que se fija (y con la que hay que borrarla): solo viaja al backoffice. */
export const SECOND_STEP_COOKIE_PATH = "/admin";
