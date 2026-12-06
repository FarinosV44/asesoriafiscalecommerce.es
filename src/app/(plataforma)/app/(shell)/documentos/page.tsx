import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Alert, AppIcon, AppLink, Card, DataTable, EmptyState, PageHeader, type Column } from "@/components/app/ui";
import { DocumentUploader } from "@/components/app/documents/DocumentUploader";
import { DownloadButton } from "@/components/app/documents/DownloadButton";
import { ExpiryBadge } from "@/components/app/documents/ExpiryBadge";
import { buttonClasses } from "@/components/ui/button";
import { documentsCopy } from "@/content/platform/documents-copy";
import { DOCUMENTS_PAGE_SIZE, formatBytes, formatDay, madridToday, pageCount, parsePage } from "@/lib/documents/rules";
import { platformLang } from "@/lib/platform-i18n";
import { requireEntity } from "@/server/app/entity";
import { loadEntityEntitlements } from "@/server/billing/entitlements";

export async function generateMetadata(): Promise<Metadata> {
  return { title: documentsCopy(await platformLang()).page.title };
}

export const dynamic = "force-dynamic";

/** La RLS decide qué filas ve esta persona (un miembro no ve lo reservado al encargo). El tope duro de la base de datos son 2.000 por empresa. */
const USAGE_LIMIT = 2000;
interface DocumentListRow {
  id: string;
  title: string;
  category: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
  expires_on: string | null;
  uploaded_by: string | null;
  uploaded_by_staff: boolean;
}

/**
 * Documentos de la empresa activa (D8, docs/APP-DESIGN.md §1.6): lista con nombre, tipo, tamaño, fecha, quién lo añadió y caducidad,
 * subida (miembros y superiores) y descarga. Todo se lee con la sesión de la persona: la RLS y las políticas de storage deciden qué ve.
 * Sin OCR ni lectura del contenido: ECC no abre los documentos del cliente salvo en un encargo.
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ deleted?: string | string[]; page?: string | string[] }> }) {
  const lang = await platformLang();
  const copy = documentsCopy(lang);
  const c = copy.list;
  const { supabase, user, entity, canEdit } = await requireEntity("/app/documentos/");
  const sp = await searchParams;
  const deleted = (Array.isArray(sp.deleted) ? sp.deleted[0] : sp.deleted) === "1";
  const page = parsePage(sp.page);
  const from = (page - 1) * DOCUMENTS_PAGE_SIZE;

  // Paginación en el servidor (20 por página, con el total exacto): la tabla muestra todas las filas de su página, sin altura máxima ni recorte.
  const [{ data, error, count }, sizes, ent] = await Promise.all([
    supabase
      .from("documents")
      .select("id,title,category,mime_type,size_bytes,created_at,expires_on,uploaded_by,uploaded_by_staff", { count: "exact" })
      .eq("entity_id", entity.id)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + DOCUMENTS_PAGE_SIZE - 1),
    supabase.from("documents").select("size_bytes").eq("entity_id", entity.id).limit(USAGE_LIMIT),
    loadEntityEntitlements(supabase, entity.id),
  ]);
  const rows = (Array.isArray(data) ? data : []) as DocumentListRow[];
  const total = typeof count === "number" ? count : rows.length;
  const pages = pageCount(total);
  // Una página que ya no existe (se borraron documentos) lleva a la última, no a una tabla vacía.
  if (!error && rows.length === 0 && page > 1 && total > 0) redirect(`/app/documentos/?page=${pages}`);
  const today = madridToday(new Date());
  const used = (Array.isArray(sizes.data) ? sizes.data : []).reduce((n: number, r: { size_bytes?: number }) => n + (typeof r?.size_bytes === "number" ? r.size_bytes : 0), 0);
  const limit = ent.enforced && ent.limits.storageMb ? formatBytes(ent.limits.storageMb * 1024 * 1024, lang) : null;
  const by = (r: DocumentListRow) => (r.uploaded_by_staff ? c.ecc : r.uploaded_by === user.id ? c.you : c.teammate);

  const columns: Column<DocumentListRow>[] = [
    {
      key: "name",
      header: c.cols.name,
      primary: true,
      rowHeader: true,
      className: "min-w-[12rem]",
      cell: (r) => (
        <AppLink href={`/app/documentos/${r.id}/`} className="text-ink-900 font-semibold underline-offset-4 hover:underline" data-testid="document-link">
          {r.title}
        </AppLink>
      ),
    },
    { key: "type", header: c.cols.type, className: "whitespace-nowrap", cell: (r) => <span>{(c.types as Record<string, string>)[r.mime_type] ?? r.mime_type}</span> },
    { key: "size", header: c.cols.size, align: "right", cell: (r) => formatBytes(r.size_bytes, lang) },
    { key: "added", header: c.cols.added, cell: (r) => <span className="whitespace-nowrap">{formatDay(r.created_at, lang)}</span> },
    { key: "by", header: c.cols.by, className: "whitespace-nowrap", cell: (r) => <span>{by(r)}</span> },
    { key: "expires", header: c.cols.expires, cell: (r) => <ExpiryBadge copy={c} lang={lang} expiresOn={r.expires_on} today={today} /> },
    { key: "actions", header: c.cols.actions, className: "whitespace-nowrap", cell: (r) => <DownloadButton lang={lang} entityId={entity.id} documentId={r.id} name={r.title} /> },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={entity.legalName}
        title={copy.page.title}
        description={copy.page.lead}
        actions={
          canEdit ? (
            <a href="#subir" className={buttonClasses({ variant: "secondary", className: "w-full sm:w-auto" })} data-testid="document-add">
              <AppIcon name="upload" className="size-4" />
              {copy.upload.title}
            </a>
          ) : undefined
        }
      />
      {deleted && (
        <Alert tone="success" testId="document-deleted">
          {copy.page.deleted}
        </Alert>
      )}
      {error && <Alert tone="error">{copy.errors.unavailable}</Alert>}
      <Card padded={false} className="overflow-hidden">
        <div className="text-ink-700 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-4 text-sm sm:px-6" data-testid="document-summary">
          <p className="font-semibold">{copy.page.count(total)}</p>
          <p>{copy.page.usage(formatBytes(used, lang), limit)}</p>
        </div>
      </Card>
      <DataTable
        caption={c.caption}
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        minWidth="min-w-[56rem]"
        maxHeight="max-h-none"
        cardsBelow="2xl"
        empty={
          <EmptyState icon="folder" title={c.emptyTitle} className="py-12">
            {canEdit ? c.emptyText : c.emptyViewer}
          </EmptyState>
        }
      />
      {pages > 1 && (
        <nav aria-label={copy.paging.label} className="flex flex-wrap items-center justify-between gap-3 text-sm" data-testid="document-paging">
          {page > 1 ? (
            <AppLink href={`/app/documentos/?page=${page - 1}`} className={buttonClasses({ variant: "ghost" })} rel="prev" data-testid="document-prev">
              {copy.paging.previous}
            </AppLink>
          ) : (
            <span aria-hidden="true" className="min-w-20" />
          )}
          <p className="text-ink-700 font-semibold" aria-live="polite" data-testid="document-page-of">
            {copy.paging.pageOf(Math.min(page, pages), pages)}
          </p>
          {page < pages ? (
            <AppLink href={`/app/documentos/?page=${page + 1}`} className={buttonClasses({ variant: "ghost" })} rel="next" data-testid="document-next">
              {copy.paging.next}
            </AppLink>
          ) : (
            <span aria-hidden="true" className="min-w-20" />
          )}
        </nav>
      )}
      {canEdit ? (
        <DocumentUploader lang={lang} entityId={entity.id} />
      ) : (
        <Alert tone="info" title={copy.upload.viewerTitle} testId="document-readonly">
          {copy.upload.viewerText}
        </Alert>
      )}
      <div className="text-ink-700 max-w-3xl space-y-2 text-sm" data-testid="document-privacy">
        <p>{copy.page.privacy}</p>
        <p>{copy.page.retention}</p>
      </div>
    </div>
  );
}
