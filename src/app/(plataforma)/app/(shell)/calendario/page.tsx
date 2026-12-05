import type { Metadata } from "next";
import { AddDeadlineForm } from "@/components/app/calendar/AddDeadlineForm";
import { CalendarBoard } from "@/components/app/calendar/CalendarBoard";
import { FeedCard } from "@/components/app/calendar/FeedCard";
import { ReminderSettings } from "@/components/app/calendar/ReminderSettings";
import { PageHeader } from "@/components/app/ui";
import { calendarCopy } from "@/content/platform/calendar-copy";
import { platformLang } from "@/lib/platform-i18n";
import { todayInMadrid } from "@/rules/today";
import { requireEntity } from "@/server/app/entity";
import { featureAccess, loadEntityEntitlements } from "@/server/billing/entitlements";
import { buildItems, parseBundle } from "@/server/calendar/items";
import { loadFeedStatus, loadPrefs, supabaseCalendarRepo } from "@/server/calendar/supabase-repo";

export async function generateMetadata(): Promise<Metadata> {
  return { title: calendarCopy(await platformLang()).page.title };
}

export const dynamic = "force-dynamic";

/**
 * Calendario de la empresa activa (unidad D6, docs/APP-DESIGN.md §1.2): los plazos de los modelos que le corresponden (D2,
 * `personalCalendar`) y los suyos propios, con marcas, recordatorios por correo y enlace .ics personal. Todo se lee con la sesión
 * de la persona (RLS) y se valida al leer (`parseBundle`): la base de datos no es un límite de confianza. Un error de lectura se
 * propaga a `error.tsx` (no se pinta un calendario vacío que parezca «sin plazos»). Las notas de «estimación» salen del catálogo de
 * D2 y del texto del calendario; nada de esto es asesoramiento ni una presentación.
 */
export default async function Page() {
  const lang = await platformLang();
  const c = calendarCopy(lang);
  const { supabase, user, entity, canEdit } = await requireEntity("/app/calendario/");
  const today = todayInMadrid(new Date());
  const [raw, prefs, feed, ent] = await Promise.all([supabaseCalendarRepo(supabase).loadBundle(entity.id), loadPrefs(supabase, entity.id, user.id), loadFeedStatus(supabase, entity.id, user.id), loadEntityEntitlements(supabase, entity.id)]);
  const bundle = parseBundle(raw);
  if (!bundle) throw new Error("calendar_unavailable");
  const items = buildItems(bundle, today, lang);
  const planAllowed = featureAccess(ent, "avisos_correo").allowed;
  return (
    <div className="space-y-6">
      <PageHeader title={c.page.title} description={c.page.lead(entity.legalName)} eyebrow={entity.legalName} />
      <a href="#herramientas" className="bg-ink-900 text-cream-50 sr-only rounded-md px-4 py-2 focus:not-sr-only focus:inline-block">
        {c.page.skipToTools}
      </a>
      <CalendarBoard lang={lang} entityId={entity.id} today={today} items={items} canEdit={canEdit} />
      <div id="herramientas" className="grid gap-6 md:grid-cols-2 xl:grid-cols-3" data-testid="calendar-tools">
        <AddDeadlineForm lang={lang} entityId={entity.id} canEdit={canEdit} />
        <ReminderSettings lang={lang} entityId={entity.id} email={user.email ?? ""} initial={{ topics: prefs.topics, days: prefs.days }} planAllowed={planAllowed} />
        <FeedCard lang={lang} entityId={entity.id} status={feed} />
      </div>
    </div>
  );
}
