import type Stripe from "stripe";
import { createServiceClient } from "@/lib/supabase/server";
import { readBodyCapped } from "@/server/billing/body";
import { processStripeEvent } from "@/server/billing/events";
import { stripe } from "@/server/billing/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Único punto de entrada de Stripe. La firma es la única autenticación; el cuerpo se lee como texto crudo para verificarla,
 * con tope propio de 512 KB (la ruta queda fuera del proxy: ver src/proxy.ts y docs/PLATFORM-PORT.md, U3). Cada evento se
 * reclama en stripe_webhook_events (idempotente) antes de aplicar efectos; si falla queda `failed` y lo reprocesan la
 * conciliación periódica y el botón del admin (src/server/billing/events.ts).
 *
 * Con `trailingSlash: true`, la URL registrada en Stripe debe ser https://<dominio>/api/stripe/webhook/ (con barra final): sin
 * ella Next responde 308 y Stripe no sigue redirecciones (prueba E2E tests/e2e/billing-pages.spec.ts).
 */
export async function POST(req: Request) {
  const sig = req.headers.get("stripe-signature");
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const s = stripe();
  const db = createServiceClient();
  if (!secret || !s || !db) return Response.json({ error: "Webhook not configured" }, { status: 503 });
  if (!sig) return Response.json({ error: "Missing signature" }, { status: 400 });

  const body = await readBodyCapped(req);
  if (!body.ok) return Response.json({ error: body.reason === "too_large" ? "Body too large" : "Unreadable body" }, { status: body.reason === "too_large" ? 413 : 400 });

  let event: Stripe.Event;
  try {
    event = s.webhooks.constructEvent(body.text, sig, secret);
  } catch {
    return Response.json({ error: "Invalid signature" }, { status: 400 });
  }

  const result = await processStripeEvent({ stripe: s, db }, event);
  switch (result.outcome) {
    case "processed":
      return Response.json({ received: true });
    case "duplicate":
      return Response.json({ received: true, duplicate: true });
    case "in_progress":
      return Response.json({ error: "Event in progress" }, { status: 409 });
    case "claim_error":
      return Response.json({ error: "Could not record the event" }, { status: 500 });
    default:
      return Response.json({ error: "Error processing the event" }, { status: 500 });
  }
}
