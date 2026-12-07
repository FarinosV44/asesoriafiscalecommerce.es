import type { CronJob } from "./housekeeping";
import { deadlineReminders } from "./jobs/deadline-reminders";
import { advisoryRequestsPurge, emailLogPurge } from "./jobs/purge";
import { webLeadsPurge } from "./jobs/leads-purge";
import { teamInvitationsExpire } from "./jobs/team";

/**
 * Trabajos de mantenimiento, en orden de ejecución. Cada unidad posterior añade UNA línea:
 *  - U10: reanudar borrados de cuenta a medias (y depurar lo conservado con plazo vencido).
 *  - D-087: purga de solicitudes web a los 12 meses (tabla y copia de disco, jobs/leads-purge.ts).
 *  - D6: recordatorios de plazos por correo (`deadline_reminders`, jobs/deadline-reminders.ts).
 * La conciliación con Stripe (U7) NO está aquí: tiene su propia ruta, `/api/stripe/reconcile/`, con BILLING_CRON_SECRET y
 * una frecuencia distinta (cada hora). Se documenta en docs/OPERATIONS.md.
 */
export const HOUSEKEEPING_JOBS: readonly CronJob[] = [emailLogPurge, advisoryRequestsPurge, webLeadsPurge, teamInvitationsExpire, deadlineReminders];
