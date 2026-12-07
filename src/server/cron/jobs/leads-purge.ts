import { purgeDiskLeads } from "@/lib/leads/store";
import { CronJobError, type CronJob } from "../housekeeping";
import { callPurge } from "./purge";

/**
 * Solicitudes web (D-087): conservación de 12 meses de la política de privacidad, en las DOS copias. Borra del disco las caducadas
 * (respaldo en LEADS_DIR) y llama a `web_leads_purge()` para la tabla; la regla es la misma (lo ganado se conserva, salvo el aviso de
 * apertura). El disco se purga aunque la base falle o no esté configurada, y el error de la base se lanza después. Idempotente.
 */
export const webLeadsPurge: CronJob = {
  name: "web_leads_purge",
  timeoutMs: 30_000,
  run: async (ctx) => {
    const disk = await purgeDiskLeads(ctx.now());
    if (!ctx.db) throw new CronJobError("not_configured");
    const table = await callPurge(ctx, "web_leads_purge");
    return { count: table.count + disk };
  },
};
