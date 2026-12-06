import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DocumentEditForm } from "@/components/app/documents/DocumentEditForm";
import { DownloadButton } from "@/components/app/documents/DownloadButton";
import { ExpiryBadge } from "@/components/app/documents/ExpiryBadge";
import { Alert, Card, PageHeader } from "@/components/app/ui";
import { documentsCopy } from "@/content/platform/documents-copy";
import { formatBytes, formatDay, isDocumentCategory, madridToday } from "@/lib/documents/rules";
import { platformLang } from "@/lib/platform-i18n";
import { requireEntity } from "@/server/app/entity";
import { UUID_RE } from "@/server/app/entity-core";
import { clientCanManage } from "@/server/documents/core";

export async function generateMetadata(): Promise<Metadata> {
  return { title: documentsCopy(await platformLang()).detail.title };
}

export const dynamic = "force-dynamic";

interface Row {
  id: string;
  title: string;
  category: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  created_at: string;
  expires_on: string | null;
  uploaded_by: string | null;
  uploaded_by_staff: boolean;
  evidence: boolean;
  engagement_id: string | null;
}

/**
 * Ficha de un documento: datos, descarga y, para quien puede (member o más, y solo lo que el cliente gestiona), edición y borrado.
 * El documento se lee con la sesión filtrando por la empresa activa: uno de otra empresa, o reservado al encargo para un miembro,
 * no existe aquí (404). Nada de lo del archivo se interpreta ni se muestra en línea: solo se descarga como adjunto.
 */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const lang = await platformLang();
  const copy = documentsCopy(lang);
  const c = copy.detail;
  const { supabase, user, entity, role, canEdit } = await requireEntity(`/app/documentos/${UUID_RE.test(id) ? id : ""}`);
  if (!UUID_RE.test(id)) notFound();
  const { data } = await supabase.from("documents").select("id,title,category,mime_type,size_bytes,sha256,created_at,expires_on,uploaded_by,uploaded_by_staff,evidence,engagement_id").eq("id", id.toLowerCase()).eq("entity_id", entity.id).maybeSingle();
  if (!data) notFound();
  const row = data as Row;
  const manageable = clientCanManage({ evidence: row.evidence, uploaded_by_staff: row.uploaded_by_staff, engagement_id: row.engagement_id, category: row.category }, role);
  const editable = manageable && isDocumentCategory(row.category);
  const by = row.uploaded_by_staff ? copy.list.ecc : row.uploaded_by === user.id ? copy.list.you : copy.list.teammate;
  const categoryLabel = (copy.categories as Record<string, string>)[row.category] ?? row.category;
  const today = madridToday(new Date());

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={entity.legalName} title={row.title} description={categoryLabel} back={{ href: "/app/documentos/", label: c.back }} actions={<DownloadButton lang={lang} entityId={entity.id} documentId={row.id} name={row.title} variant="secondary" />} />
      <Card title={c.title} id="documento">
        <dl className="grid items-baseline gap-x-6 gap-y-3 sm:grid-cols-[auto_minmax(0,1fr)]" data-testid="document-facts">
          <dt className="text-ink-700 text-sm font-semibold">{c.facts.type}</dt>
          <dd className="min-w-0">{(copy.list.types as Record<string, string>)[row.mime_type] ?? row.mime_type}</dd>
          <dt className="text-ink-700 text-sm font-semibold">{c.facts.size}</dt>
          <dd className="min-w-0">{formatBytes(row.size_bytes, lang)}</dd>
          <dt className="text-ink-700 text-sm font-semibold">{c.facts.added}</dt>
          <dd className="min-w-0">{formatDay(row.created_at, lang)}</dd>
          <dt className="text-ink-700 text-sm font-semibold">{c.facts.by}</dt>
          <dd className="min-w-0">{by}</dd>
          <dt className="text-ink-700 text-sm font-semibold">{copy.list.cols.expires}</dt>
          <dd className="min-w-0">
            <ExpiryBadge copy={copy.list} lang={lang} expiresOn={row.expires_on} today={today} />
          </dd>
          <dt className="text-ink-700 text-sm font-semibold">{c.facts.fingerprint}</dt>
          <dd className="min-w-0 font-mono text-sm break-all">{row.sha256}</dd>
        </dl>
      </Card>
      {!canEdit ? (
        <Alert tone="info" title={c.readOnlyTitle} testId="document-readonly">
          {c.readOnlyText}
        </Alert>
      ) : !manageable ? (
        <Alert tone="info" testId="document-locked">
          {c.lockedText}
        </Alert>
      ) : (
        <DocumentEditForm lang={lang} entityId={entity.id} documentId={row.id} initial={{ title: row.title, category: row.category, expiresOn: row.expires_on ?? "" }} editable={editable} canDelete />
      )}
    </div>
  );
}
