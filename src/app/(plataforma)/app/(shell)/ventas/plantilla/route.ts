import { salesTemplateCsv, salesTemplateFileName } from "@/lib/import/sales-template";
import { platformLang } from "@/lib/platform-i18n";

export const dynamic = "force-dynamic";

/**
 * Plantilla del CSV genérico de ventas (D7): solo la fila de cabecera, en el idioma de la plataforma. No lleva datos de nadie. Está bajo
 * `/app/`, así que el proxy exige sesión como en el resto del área privada.
 */
export async function GET() {
  const lang = await platformLang();
  return new Response(salesTemplateCsv(lang), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${salesTemplateFileName(lang)}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
