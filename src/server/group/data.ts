import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildGroupRow, GROUP_COMPANY_CAP, type GroupEntry } from "@/lib/app/group-view";
import type { PlatformLang } from "@/lib/platform-lang";
import { todayInMadrid } from "@/rules/today";
import type { EntityRef } from "@/server/app/entity-core";
import { loadStatusView } from "@/server/app/status-data";
import { displayRegistrations } from "@/server/app/status-core";

/**
 * Datos de la vista de grupo (D-081): para cada empresa de la que la persona es PROPIETARIA (rol `owner` en `entity_members`, ya leído
 * con su sesión), el mismo `loadStatusView` que usan Inicio y Países y registros (cliente de sesión, RLS; nunca la clave de servicio).
 * Como mucho `GROUP_COMPANY_CAP` empresas y de cuatro en cuatro, para no abrir cientos de consultas a la vez. Una empresa que falla se
 * marca como no disponible en lugar de tirar la pantalla entera ni de pintarla en verde; el motivo va al registro sin datos personales.
 */
const BATCH = 4;

export async function loadGroup(supabase: SupabaseClient, entities: readonly EntityRef[], lang: PlatformLang, now: Date = new Date()): Promise<{ entries: GroupEntry[]; total: number }> {
  const owned = entities.filter((e) => e.role === "owner");
  const shown = owned.slice(0, GROUP_COMPANY_CAP);
  const today = todayInMadrid(now);
  const entries: GroupEntry[] = [];
  for (let i = 0; i < shown.length; i += BATCH) {
    entries.push(
      ...(await Promise.all(
        shown.slice(i, i + BATCH).map(async (entity): Promise<GroupEntry> => {
          try {
            const { view, data } = await loadStatusView({ supabase, entity }, lang, now);
            return { ok: true, row: buildGroupRow({ entity, view, registrations: displayRegistrations(data.registrations, today, lang), lang }) };
          } catch (e) {
            console.error("[group:company]", e instanceof Error ? e.message.slice(0, 80) : "error");
            return { ok: false, id: entity.id, name: entity.legalName };
          }
        }),
      )),
    );
  }
  return { entries, total: owned.length };
}
