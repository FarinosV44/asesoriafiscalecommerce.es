import "server-only";
import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { site } from "@/content/site";
import { limitIp } from "@/lib/client-ip";
import { platformLang } from "@/lib/platform-i18n";
import { supabaseConfig } from "@/lib/supabase/config";
import { createServiceClient } from "@/lib/supabase/server";
import { runAfterResponse } from "@/server/email/account-emails";
import { deliverAccountEmail, failOpenStore, releaseReservedEmail, reserveAccountEmail, sendReservedEmail, supabaseEmailLogStore, type DeliverDeps } from "@/server/email/deliver";
import { isEmailConfigured, sendEmail } from "@/server/email/resend";
import type { AccessDeps, AdminLinkApi } from "./email-access";
import { allowAccess } from "./limiters";

/** "app": la app envía los correos de acceso (Resend + generateLink). "supabase": los formularios llaman a Supabase desde el navegador. */
export type AccessEmailMode = "app" | "supabase";

/** Modo Resend solo con RESEND_API_KEY, SUPABASE_SERVICE_ROLE_KEY y Supabase configurado (generateLink exige service role). */
export function accessEmailMode(): AccessEmailMode {
  return isEmailConfigured() && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) && supabaseConfig() ? "app" : "supabase";
}

/** Dependencias reales de los correos de acceso (src/server/auth/email-access.ts). */
export async function liveAccessDeps(): Promise<AccessDeps> {
  const h = await headers();
  const service = accessEmailMode() === "app" ? createServiceClient() : null;
  // Si email_log no responde, el correo sale igual (failOpenStore): lo acota el tope global, que se comprueba antes.
  const deliverDeps = (): DeliverDeps | null =>
    service ? { isConfigured: () => isEmailConfigured(), store: failOpenStore(supabaseEmailLogStore(service), randomUUID), send: (msg) => sendEmail(msg) } : null;
  return {
    admin: service ? (service.auth.admin as unknown as AdminLinkApi) : null,
    queueEmail: (req) => {
      if (!service) return;
      // Si email_log no responde, el correo sale igual: lo acota el tope global, que se comprueba antes.
      runAfterResponse(() =>
        deliverAccountEmail(
          { isConfigured: () => isEmailConfigured(), store: failOpenStore(supabaseEmailLogStore(service), randomUUID), send: (msg) => sendEmail(msg) },
          req,
        ),
      );
    },
    reserveEmail: async (req) => {
      const d = deliverDeps();
      if (!d) return { ok: false, reason: "unavailable" };
      const r = await reserveAccountEmail(d, req);
      if (!r.ok) return { ok: false, reason: r.outcome === "suppressed" || r.outcome === "duplicate" ? "limit" : "unavailable" };
      return {
        ok: true,
        reservation: {
          send: (render) => runAfterResponse(() => sendReservedEmail(d, { to: req.to, kind: req.kind, render }, r.claim)),
          release: () => void releaseReservedEmail(d, r.claim),
        },
      };
    },
    allow: (scope, key) => allowAccess(scope, key),
    // Recuento persistente (email_log) de los correos de acceso de la cuenta de esa dirección en las últimas 24 h: sobrevive a reinicios.
    // Solo con modo Resend (service role). Un fallo devuelve null y el núcleo sigue (los límites en memoria y el global lo acotan).
    sentToday: service
      ? async (kind, email) => {
          const { data, error } = await service.rpc("auth_access_sends_today", { p_email: email, p_kind: kind });
          return error || typeof data !== "number" ? null : data;
        }
      : undefined,
    // Sin IP identificable (red interna, cadena de proxies distinta): el límite pasa a ser por correo y más estricto.
    ip: limitIp(h) ?? "unknown",
    siteUrl: site.url,
    lang: await platformLang(),
    now: () => Date.now(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    newId: randomUUID,
  };
}
