"use server";

import type { ReplyLibrary } from "@/lib/reply-fill";
import { requireAdmin } from "@/server/admin/guard";
import { loadReplyLibrary } from "@/server/admin/reply-library";
import { assertSameOrigin } from "@/server/admin/request-guard";

/**
 * Entrega las respuestas tipo al selector «Insertar respuesta tipo» del formulario de ofertas (D-088). Los textos no se incluyen en el
 * JavaScript del navegador: se piden a esta acción al abrir el selector, y una acción se invoca por POST sin pasar por el layout, así que
 * comprueba por su cuenta origen propio y requireAdmin(). Solo lee contenido estático: no toca la base ni escribe nada.
 */
export async function loadReplyLibraryAction(): Promise<ReplyLibrary> {
  await assertSameOrigin();
  await requireAdmin();
  return loadReplyLibrary();
}
