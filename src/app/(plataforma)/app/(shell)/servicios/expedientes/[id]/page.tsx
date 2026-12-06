import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReplyForm } from "@/components/app/services/ReplyForm";
import { Alert, Card, PageHeader, Pill, type PillTone } from "@/components/app/ui";
import { servicesCopy, type CaseStatus } from "@/content/platform/services-copy";
import { serviceById } from "@/content/service-catalog";
import { platformLang } from "@/lib/platform-i18n";
import { requireEntity } from "@/server/app/entity";
import { isCaseId } from "@/server/services/core";
import { loadThread } from "@/server/services/data";
import { formatDateTime, formatDay, type MessageFrom } from "@/server/services/views";

export async function generateMetadata(): Promise<Metadata> {
  return { title: servicesCopy(await platformLang()).thread.titleFallback };
}

export const dynamic = "force-dynamic";

/** Mensajes a ancho completo de la tarjeta (centrada en la columna del área privada): ningún mensaje ni el formulario fijan su propio ancho. */
const MESSAGE_TONE: Record<MessageFrom, string> = {
  you: "border-sand-300 bg-cream-100",
  team: "border-ink-700/25 bg-cream-50",
  requester: "border-sand-300 bg-cream-50",
  notice: "border-ink-700/25 border-dashed bg-transparent text-ink-700",
};

const TONE: Record<CaseStatus, PillTone> = { requested: "info", quoted: "info", accepted: "ok", in_progress: "info", waiting_client: "warn", closed: "neutral", cancelled: "neutral" };

/**
 * Conversación de una solicitud (`case_messages`). Solo la abre quien la creó (la RLS ya impide leer los mensajes de un compañero; aquí
 * además se filtra por empresa activa y cliente, y cualquier otro caso es 404). Los mensajes son TEXTO PLANO: se pintan como texto de
 * React (escapado), con los saltos de línea conservados, nunca como HTML ni como texto con formato. El equipo se muestra como «Equipo de ECC» sin nombres;
 * en un expediente traspasado al owner, los mensajes de quien lo abrió salen como «Quien abrió la solicitud» y el aviso de traspaso, traducido.
 */
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const lang = await platformLang();
  const c = servicesCopy(lang);
  if (!isCaseId(id)) notFound();
  const { supabase, user, entity, canEdit } = await requireEntity(`/app/servicios/expedientes/${id}/`);
  const thread = await loadThread(supabase, entity.id, user.id, id.toLowerCase());
  if (!thread) notFound();
  const sp = await searchParams;
  const k = thread.case;
  const known = serviceById(k.serviceId);
  const title = known ? known.title[lang] : k.serviceId === "general" ? c.request.general.title : k.title;
  const open = k.status !== "closed" && k.status !== "cancelled";

  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        description={
          <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
            <Pill tone={TONE[k.status]}>{c.overview.requests.status[k.status]}</Pill>
            <span>{c.thread.opened(formatDay(k.createdAt, lang))}</span>
          </span>
        }
        back={{ href: "/app/servicios/", label: c.thread.back }}
      />
      {sp.nuevo === "1" && (
        <Alert tone="success" testId="request-created">
          {c.thread.created}
        </Alert>
      )}
      {k.status === "waiting_client" && (
        <Alert tone="warn" testId="thread-waiting">
          {c.thread.waiting}
        </Alert>
      )}
      <Card title={c.thread.messages} id="mensajes">
        {thread.hidden > 0 && <p className="text-ink-700 mb-4 text-sm">{c.thread.older(thread.hidden)}</p>}
        {thread.messages.length === 0 ? (
          <p className="text-ink-700">{c.thread.empty}</p>
        ) : (
          <ol className="space-y-4" data-testid="message-list">
            {thread.messages.map((m) => (
              <li key={m.id} className={`rounded-card border p-4 ${MESSAGE_TONE[m.from]}`} data-testid="message" data-from={m.from}>
                <p className="text-ink-700 flex flex-wrap items-baseline justify-between gap-x-4 text-sm">
                  <span className="font-semibold">{c.thread[m.from]}</span>
                  <time dateTime={m.createdAt}>{c.thread.at(formatDateTime(m.createdAt, lang))}</time>
                </p>
                {m.notice === "transferred" ? <p className="mt-2 max-w-[75ch]">{c.thread.transferred}</p> : <p className="wrap-anywhere mt-2 max-w-[75ch] whitespace-pre-wrap">{m.body}</p>}
              </li>
            ))}
          </ol>
        )}
      </Card>
      {!open ? (
        <Alert tone="info" testId="thread-closed">
          {c.thread.closed}
        </Alert>
      ) : canEdit ? (
        <Card id="responder">
          <ReplyForm lang={lang} entityId={entity.id} caseId={k.id} />
        </Card>
      ) : null}
    </div>
  );
}
