"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { limitIp } from "@/lib/client-ip";
import { mfaChallengeUrl } from "@/lib/mfa-gate";
import { createSessionClient } from "@/lib/supabase/server";
import { billingDeps } from "@/server/billing/deps";
import { billingEnabled } from "@/server/billing/stripe";
import { liveDeliverDeps, runAfterResponse } from "@/server/email/account-emails";
import { offerPublicDeps } from "@/server/offers/deps";
import { clearOfferCookies, OFFER_CONTINUE_PATH, offerCookieName, singleOfferCookie } from "@/server/offers/links";
import { notifyTeamOffer } from "@/server/offers/notify";
import { acceptOfferCore, markViewedCore, payOfferCore, type OfferSession } from "@/server/offers/public-flow";
import { allowOfferAction, allowOfferViewMark } from "@/server/offers/rate-limits";
import { assertSameOrigin } from "@/server/request-origin";
import { requireSessionUser } from "@/server/session";

/**
 * Acciones de la página pública de una oferta (docs/OFFERS.md, O3). Son las ÚNICAS que cambian algo: abrir la página no marca, no acepta
 * ni paga nada. Todas empiezan por `assertSameOrigin()`. El token sale SOLO de la cookie httpOnly `ecc_offer` (con dos cookies con ese
 * nombre se trata como «no encontrada»); los formularios no llevan ni leen ningún id. Aceptar y pagar exigen la sesión del servidor
 * (`requireSessionUser`: sin sesión → acceso; con segundo factor y sesión aal1 → desafío; sin condiciones vigentes → aceptarlas, siempre con
 * vuelta a /oferta/continuar/) y además la guarda pura de L6 de `public-flow.ts`. Nunca devuelven texto de la base ni de Stripe: códigos
 * cerrados que la página traduce. `redirect()` lanza una excepción de Next: va fuera de cualquier try/catch.
 */
export type OfferActionState = { code: string | null };

async function tokenFromCookie(): Promise<string | null> {
  const store = await cookies();
  return singleOfferCookie((await headers()).get("cookie"), store.get(offerCookieName())?.value);
}

async function offerSession(): Promise<OfferSession | "limited"> {
  const s = await requireSessionUser(OFFER_CONTINUE_PATH);
  if (!allowOfferAction(s.user.id)) return "limited";
  return { userId: s.user.id, email: s.user.email ?? null, aal: s.aal, factors: s.user.factors };
}

/** Marca de «vista» (POST del navegador al abrir la página). Sin sesión; con limitador por IP. No devuelve nada. */
export async function markOfferViewedAction(): Promise<void> {
  await assertSameOrigin();
  const ip = limitIp(await headers());
  await markViewedCore(offerPublicDeps(), await tokenFromCookie(), () => allowOfferViewMark(ip));
}

/** Aceptar la oferta (POST explícito). Con éxito vuelve a la página, que ya enseña el pago. Avisa al equipo tras responder. */
export async function acceptOfferAction(_prev: OfferActionState, _form: FormData): Promise<OfferActionState> {
  await assertSameOrigin();
  const result = await acceptOfferCore({
    session: offerSession,
    token: tokenFromCookie,
    deps: offerPublicDeps(),
    onAccepted: (offer, userId) =>
      runAfterResponse(() => notifyTeamOffer(liveDeliverDeps(), "accepted", { offerId: offer.id, reference: offer.reference, amountCents: offer.amount_cents, userId })),
  });
  if (!result.ok && result.code === "mfa_required") redirect(mfaChallengeUrl(OFFER_CONTINUE_PATH));
  if (!result.ok) {
    if (result.clearToken) {
      const store = await cookies();
      clearOfferCookies((name, value, options) => store.set(name, value, options));
    }
    return { code: result.code };
  }
  redirect(OFFER_CONTINUE_PATH);
}

/** Pagar: abre (o reutiliza) el Checkout de Stripe de la oferta aceptada por esta cuenta y lleva allí. */
export async function payOfferAction(_prev: OfferActionState, form: FormData): Promise<OfferActionState> {
  await assertSameOrigin();
  // Solo decide el idioma de la página de Stripe: lo que no sea es/en cae al inglés.
  const locale = form.get("locale") === "es" ? "es" : "en";
  const result = await payOfferCore({ session: offerSession, token: tokenFromCookie, deps: offerPublicDeps(), checkout: billingDeps(), locale, billingOpen: billingEnabled() });
  if (!result.ok && result.code === "mfa_required") redirect(mfaChallengeUrl(OFFER_CONTINUE_PATH));
  if (!result.ok) return { code: result.code };
  redirect(result.url);
}

/**
 * Borra la cookie de la oferta (las dos variantes). La llama la página cuando ya no hace falta: estado final o vuelta de un pago (L2). Una
 * página de servidor no puede escribir cookies al pintarse, así que va como acción del navegador. Sin sesión ni limitador: solo borra.
 */
export async function clearOfferCookieAction(): Promise<void> {
  await assertSameOrigin();
  const store = await cookies();
  clearOfferCookies((name, value, options) => store.set(name, value, options));
}

/** «¿No es tu cuenta?»: cierra la sesión y vuelve a entrar con destino de nuevo en la oferta (la cookie se conserva y caduca sola a las 2 h). */
export async function signOutForOffer(): Promise<void> {
  await assertSameOrigin();
  const supabase = await createSessionClient();
  await supabase?.auth.signOut();
  redirect(`/acceso/?next=${encodeURIComponent(OFFER_CONTINUE_PATH)}`);
}
