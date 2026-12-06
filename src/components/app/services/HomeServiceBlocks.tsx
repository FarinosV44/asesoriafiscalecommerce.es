import type { SupabaseClient } from "@supabase/supabase-js";
import { Alert, AppLink, Card } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { servicesCopy } from "@/content/platform/services-copy";
import { serviceById } from "@/content/service-catalog";
import type { PlatformLang } from "@/lib/platform-lang";
import { loadEntityDetail } from "@/server/app/entity";
import { profileInputFromStored } from "@/server/app/compliance-profile";
import { loadEngagements, loadWaitingCases } from "@/server/services/data";
import { buildServiceTasks, formatDay, madridToday, type EngagementView, type HomeTask } from "@/server/services/views";
import { EngagementList } from "./EngagementList";

const SHOWN_ENGAGEMENTS = 3;
const IN_FORCE = ["sent", "accepted", "active", "suspended"];

/**
 * Bloques de Inicio de servicios (docs/APP-DESIGN.md §1.2, unidad D9): «Tareas» y «Tus encargos». Un solo componente de servidor para
 * montarlo en la página de Inicio con una línea:
 *
 *   <HomeServiceBlocks lang={lang} supabase={supabase} userId={user.id} entityId={entity.id} canManage={canManage} />
 *
 * Tareas propias: solicitudes que esperan tu respuesta, encargos propuestos, encargos que terminan en 30 días y perfil de cumplimiento
 * vacío. Las demás tareas (registros que faltan, plazos sin confirmar, documentos que caducan) las aportan sus unidades por `extraTasks`
 * (ids únicos; si Inicio ya calcula el perfil, pasa `profileMissing={false}` para no duplicar esa tarea). Solo lectura, con la sesión de
 * la persona (RLS). Un error de lectura se enseña como aviso en lugar de «sin tareas» o «sin encargos».
 */
export async function HomeServiceBlocks({ lang, supabase, userId, entityId, canManage, extraTasks = [], profileMissing }: { lang: PlatformLang; supabase: SupabaseClient; userId: string; entityId: string; canManage: boolean; extraTasks?: readonly HomeTask[]; profileMissing?: boolean }) {
  const c = servicesCopy(lang).home;
  let engagements: EngagementView[] = [];
  let tasks: HomeTask[] = [];
  try {
    const [eng, waiting, detail] = await Promise.all([
      canManage ? loadEngagements(supabase, entityId) : Promise.resolve([]),
      loadWaitingCases(supabase, entityId, userId),
      profileMissing === undefined ? loadEntityDetail(supabase, entityId) : Promise.resolve(null),
    ]);
    engagements = eng;
    tasks = buildServiceTasks(
      {
        // El título guardado en el expediente está en español (lo lee el equipo): aquí se muestra en el idioma de la persona.
        cases: waiting.map((k) => ({ ...k, title: serviceById(k.serviceId)?.title[lang] ?? (k.serviceId === "general" ? servicesCopy(lang).request.general.title : k.title) })),
        engagements: eng,
        profileMissing: profileMissing ?? (detail ? profileInputFromStored(detail.complianceProfile) === null : false),
        today: madridToday(new Date()),
      },
      { waiting: c.taskWaiting, waitingHint: c.taskWaitingHint, proposed: c.taskProposed, proposedHint: c.taskProposedHint, ending: c.taskEnding, endingHint: c.taskEndingHint, profile: c.taskProfile, profileHint: c.taskProfileHint, date: (d) => formatDay(d, lang) },
    );
  } catch {
    return (
      <Alert tone="warn" testId="home-services-unavailable">
        {c.unavailable}
      </Alert>
    );
  }
  tasks = [...tasks, ...extraTasks];
  const live = engagements.filter((e) => IN_FORCE.includes(e.status));

  return (
    <div className="grid gap-6 lg:grid-cols-2" data-testid="home-service-blocks">
      <Card id="tareas" title={c.tasksTitle} fill>
        {tasks.length === 0 ? (
          <div data-testid="tasks-empty">
            <p className="font-semibold">{c.tasksEmpty}</p>
            <p className="text-ink-700 mt-1">{c.tasksEmptyHint}</p>
          </div>
        ) : (
          <ul className="space-y-3" data-testid="task-list">
            {tasks.map((t) => (
              <li key={t.id} className="border-sand-300 flex flex-col gap-3 rounded-card border p-4 sm:flex-row sm:items-center sm:justify-between" data-testid="task">
                <div className="min-w-0">
                  <p className="wrap-anywhere font-semibold">
                    <TaskTitle title={t.title} keep={t.keepTogether} />
                  </p>
                  <p className="text-ink-700 mt-0.5 text-sm">{t.hint}</p>
                </div>
                <AppLink href={t.href} className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto sm:shrink-0" })}>
                  {c.openTask}
                  <span className="sr-only">: {t.title}</span>
                </AppLink>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card id="encargos-inicio" title={c.engagementsTitle} fill>
        {!canManage ? (
          <p className="text-ink-700">{c.engagementsRestricted}</p>
        ) : live.length === 0 ? (
          <div data-testid="engagements-empty">
            <p className="font-semibold">{c.engagementsEmpty}</p>
            <p className="text-ink-700 mt-1">{c.engagementsEmptyHint}</p>
          </div>
        ) : (
          <>
            <EngagementList lang={lang} engagements={live} variant="compact" limit={SHOWN_ENGAGEMENTS} />
            {live.length > SHOWN_ENGAGEMENTS && <p className="text-ink-700 mt-3 text-sm">{c.moreEngagements(live.length - SHOWN_ENGAGEMENTS)}</p>}
          </>
        )}
        <div className="mt-auto flex flex-col gap-3 pt-6 sm:flex-row sm:flex-wrap">
          <AppLink href="/app/servicios/" className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })}>
            {c.viewServices}
          </AppLink>
        </div>
      </Card>
    </div>
  );
}

/** Título de una tarea con el trozo `keep` (la referencia de un encargo) sin cortar al pasar de línea (verificación visual D9, m-B). */
function TaskTitle({ title, keep }: { title: string; keep?: string }) {
  const at = keep ? title.indexOf(keep) : -1;
  if (!keep || at < 0) return <>{title}</>;
  return (
    <>
      {title.slice(0, at)}
      <span className="whitespace-nowrap">{keep}</span>
      {title.slice(at + keep.length)}
    </>
  );
}
