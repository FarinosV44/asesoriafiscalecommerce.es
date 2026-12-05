import type { CronJob } from "../housekeeping";
import { callPurge } from "./purge";

/**
 * Invitaciones a una empresa (TEAM): las pendientes con el enlace vencido pasan a «caducada»; se borran las decididas hace más de 90
 * días (su huella y su pista de correo son datos personales), la traza de la empresa de más de 90 días y los registros de envío por
 * dirección de más de 2 días. Misma llamada que las purgas: función SQL que exige service_role, devuelve cuántas
 * caducó y es idempotente. Registrado en `HOUSEKEEPING_JOBS` (src/server/cron/registry.ts): sin él la purga
 * no corre y esos datos se quedarían para siempre.
 */
export const teamInvitationsExpire: CronJob = { name: "team_invitations_expire", timeoutMs: 30_000, run: (ctx) => callPurge(ctx, "team_invitations_expire_due") };
