/**
 * Constantes de la concesión que impide dos ejecuciones del mantenimiento a la vez (tabla app_private.cron_runs, migración
 * 20261205130000_cron.sql). Viven aquí, y no en la ruta, para que una prueba compruebe que el TTL cubre el peor caso.
 */

/** Nombre de la concesión. */
export const LEASE_NAME = "housekeeping";
/** Tope de cada llamada a las funciones de la concesión (reserva y liberación): una base colgada no cuelga la ruta. */
export const LEASE_RPC_TIMEOUT_MS = 10_000;
/**
 * Caducidad de la concesión. Debe cubrir el peor caso de una ejecución: la suma de los topes de todos los trabajos, las dos
 * llamadas de la concesión y un margen de 60 s (`tests/unit/cron-housekeeping.test.ts` lo comprueba). Si caduca antes de que
 * acabe, otra ejecución puede empezar mientras la primera sigue.
 */
export const LEASE_TTL_SECONDS = 540;
