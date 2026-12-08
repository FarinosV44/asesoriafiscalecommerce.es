import { AdminShell } from "@/components/admin/shell";
import { ReplyLibraryBrowser } from "@/components/admin/reply-library";
import { PageHeader } from "@/components/admin/ui";
import { logAdmin } from "@/server/admin/audit";
import { adminMetadata, requireAdmin } from "@/server/admin/guard";
import { loadReplyLibrary } from "@/server/admin/reply-library";

export const generateMetadata = adminMetadata("Respuestas tipo");

export default async function RepliesPage() {
  const admin = await requireAdmin();
  await logAdmin(admin, "replies.view", "/admin/respuestas/");
  return (
    <AdminShell current="replies">
      <PageHeader
        title="Respuestas tipo"
        description="Textos para contestar a las preguntas que más se repiten, en español y en inglés. Rellena los datos del caso, revisa la vista previa y copia. Ninguna está revisada todavía: compruébala contra la fuente antes de enviarla."
      />
      <ReplyLibraryBrowser library={loadReplyLibrary()} />
    </AdminShell>
  );
}
