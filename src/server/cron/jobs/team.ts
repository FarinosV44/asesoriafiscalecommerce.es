import type { CronJob } from "../housekeeping";
import { callPurge } from "./purge";

/**
 * Invitaciones a una empresa (TEAM): las pendientes con el enlace vencido pasan a «caducada» y las decididas hace más de 90 días se
 * borran (su huella de correo es dato personal). Misma llamada que las purgas: función SQL que exige service_role, devuelve cuántas
 * caducó y es idempotente. Este trabajo NO está registrado todavía: el integrador añade UNA línea a `HOUSEKEEPING_JOBS`
 * (src/server/cron/registry.ts), fichero compartido (docs/TEAM.md).
 */
export const teamInvitationsExpire: CronJob = { name: "team_invitations_expire", run: (ctx) => callPurge(ctx, "team_invitations_expire_due") };
