import "server-only";
import { AUTO_VARIABLES, CATEGORY_LABEL, REPLY_CATEGORIES, REPLY_FRAME, REPLY_TEMPLATES, REPLY_VARIABLES } from "@/content/admin/reply-templates";
import type { ReplyLibrary } from "@/lib/reply-fill";
import { sisterLive, sisterUrl } from "@/lib/sister";

/**
 * Biblioteca de respuestas tipo para el panel (D-088). Solo servidor: la llaman la página y la acción de /admin/respuestas, ambas tras
 * requireAdmin(), de modo que los textos internos no viajan en ningún JavaScript estático ni a quien no es administrador.
 * El enlace a Asesoría Fiscal Digital sale de sisterUrl (UTM de origen y lugar, nunca datos personales) y solo si la derivación está
 * encendida (NEXT_PUBLIC_SISTER_LIVE); apagada, la variable queda sin valor.
 */
export function loadReplyLibrary(): ReplyLibrary {
  return {
    templates: REPLY_TEMPLATES.map((t) => ({ ...t, sources: [...t.sources] })),
    categories: REPLY_CATEGORIES.map((id) => ({ id, label: CATEGORY_LABEL[id] })),
    variables: REPLY_VARIABLES,
    autoVariables: [...AUTO_VARIABLES],
    autoValues: sisterLive ? { enlace_afd: sisterUrl("presupuesto") } : {},
    referralOff: !sisterLive,
    frame: REPLY_FRAME,
  };
}
