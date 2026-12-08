"use server";

import { revalidatePath } from "next/cache";
import { viesCopy, VIES_WATCH_MAX } from "@/content/platform/vies-copy";
import { platformLang } from "@/lib/platform-i18n";
import { requireEntityAccessLimited } from "@/server/app/entity";
import { allowViesWatchWrite } from "@/server/auth/limiters";
import { featureAccess, loadEntityEntitlements } from "@/server/billing/entitlements";
import type { DomainFailure } from "@/server/db-errors";
import { assertSameOrigin } from "@/server/request-origin";
import { addWatch, removeWatch, supabaseViesWatchRepo, type ViesWatchDeps } from "@/server/vies/watch-service";

/**
 * Acciones de la Vigilancia VIES (`/app/vies/`, D-097). Una acción de servidor se puede invocar sin pasar por la página: cada una comprueba
 * aquí el origen, la sesión (con segundo factor y condiciones), el limitador del titular, la pertenencia a `entityId` (explícito, nunca la
 * cookie) y el rol owner o admin; valida la forma del número y escribe con la sesión de la persona, bajo las funciones SECURITY DEFINER de la
 * base de datos (que repiten rol, plan y tope). Sin cliente de administración. Los mensajes salen del idioma de la petición; del error de la
 * base no sale ni su texto, y el número no se registra en ningún sitio.
 */
export type ViesActionResult = { ok: true } | { ok: false; error: DomainFailure["error"]; message: string; field?: "number" };

const log = (e: { op: string; error: string; code?: string }) => console.error(`[vies] ${e.op} ${e.error}${e.code ? ` ${e.code}` : ""}`);

function messageFor(lang: Awaited<ReturnType<typeof platformLang>>, intent: "add" | "remove", f: DomainFailure): string {
  const t = viesCopy(lang).errors;
  switch (f.error) {
    case "plan_limit":
      return intent === "remove" ? t.planRemove : t.plan;
    case "limit":
      return f.detail === "vies_watch_adds" ? t.dailyLimit : t.limit(VIES_WATCH_MAX);
    case "conflict":
      return f.detail === "duplicate" ? t.duplicate : t.failed;
    case "invalid":
      return f.detail === "empty" ? t.empty : f.detail === "prefix" ? t.wrongPrefix : t.invalid;
    case "forbidden":
      return t.forbidden;
    case "not_found":
      return t.notFound;
    default:
      return t.failed;
  }
}

async function guarded(entityId: unknown) {
  const lang = await platformLang();
  const r = await requireEntityAccessLimited(entityId, "admin", allowViesWatchWrite);
  return { lang, r };
}

/** Añade un número a la vigilancia de la empresa `entityId`. */
export async function addViesWatch(input: { entityId: string; country: string; number: string }): Promise<ViesActionResult> {
  await assertSameOrigin();
  const { lang, r } = await guarded(input?.entityId);
  const t = viesCopy(lang).errors;
  if (!r.ok) return { ok: false, error: r.reason === "rate" ? "limit" : "forbidden", message: r.reason === "rate" ? t.tooMany : t.forbidden };
  const { supabase, entity } = r.access;
  // Sin poder leer el plan se aplica Gratis: falla cerrado respecto a lo de pago (la base de datos lo repite).
  const allowed = await loadEntityEntitlements(supabase, entity.id).then((e) => featureAccess(e, "vigilancia_vies").allowed).catch(() => false);
  if (!allowed) return { ok: false, error: "plan_limit", message: t.plan };
  const deps: ViesWatchDeps = { repo: supabaseViesWatchRepo(supabase), lang, log };
  const res = await addWatch(deps, { entityId: entity.id, country: input?.country, number: input?.number });
  if (res.ok) {
    revalidatePath("/app/vies/");
    return { ok: true };
  }
  return { ok: false, error: res.error, message: messageFor(lang, "add", res), ...(res.error === "invalid" ? { field: "number" as const } : {}) };
}

/** Quita un número de la vigilancia de la empresa `entityId` (no exige el plan: siempre se puede dejar de vigilar). */
export async function removeViesWatch(input: { entityId: string; id: string }): Promise<ViesActionResult> {
  await assertSameOrigin();
  const { lang, r } = await guarded(input?.entityId);
  const t = viesCopy(lang).errors;
  if (!r.ok) return { ok: false, error: r.reason === "rate" ? "limit" : "forbidden", message: r.reason === "rate" ? t.tooMany : t.forbidden };
  const deps: ViesWatchDeps = { repo: supabaseViesWatchRepo(r.access.supabase), lang, log };
  const res = await removeWatch(deps, { entityId: r.access.entity.id, id: input?.id });
  if (res.ok) {
    revalidatePath("/app/vies/");
    return { ok: true };
  }
  return { ok: false, error: res.error, message: messageFor(lang, "remove", res) };
}
