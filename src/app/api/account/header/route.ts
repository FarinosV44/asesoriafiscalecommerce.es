import { NextResponse } from "next/server";
import { buildHeaderAccount, parseHeaderLang, type HeaderAccount } from "@/lib/header-account";
import { createSessionClient } from "@/lib/supabase/server";
import { loadMyEntitlements } from "@/server/billing/entitlements";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/**
 * Datos mínimos para la cabecera pública con sesión (las páginas públicas son estáticas y no saben quién mira): si hay sesión,
 * el plan efectivo (derechos de /app/, con los nombres de plans.ts), las iniciales y la foto de Google. Nunca el correo ni el
 * nombre completo. Sin sesión, `{ signedIn: false }` con 200 (no es un error). `?lang=es|en` solo elige el idioma del nombre del plan.
 * Nada personal en la URL ni en la caché: `private, no-store`.
 */
export async function GET(req: Request) {
  const lang = parseHeaderLang(new URL(req.url).searchParams.get("lang"));
  const supabase = await createSessionClient();
  const { data } = supabase ? await supabase.auth.getUser() : { data: { user: null } };
  const user = data.user;
  if (!supabase || !user) return NextResponse.json({ signedIn: false } satisfies HeaderAccount, { headers: NO_STORE });
  const ent = await loadMyEntitlements(supabase);
  return NextResponse.json(buildHeaderAccount(user, ent, lang), { headers: NO_STORE });
}
