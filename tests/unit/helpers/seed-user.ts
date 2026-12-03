import type { PGlite } from "@electric-sql/pglite";

/**
 * Datos de un titular en TODAS las tablas de ECC con titular (como propietario: salta RLS y los disparadores de límite).
 * El usuario debe existir en auth.users (el disparador de alta crea el perfil). Lo usarán las pruebas de derechos de datos
 * (exportación y supresión, U10); tests/unit/foundations-migration.test.ts comprueba que sigue encajando con el esquema.
 */
export async function seedUserData(db: PGlite, u: string, vatNumber: string): Promise<void> {
  const short = u.replace(/-/g, "").slice(0, 8);
  await db.query(
    "update public.profiles set full_name = $2, company_name = $3, country_of_establishment = 'DE', vat_number = $4, onboarding_step = 'done', marketing_consent_at = now() where id = $1",
    [u, "Nombre " + short, "Empresa " + short + " GmbH", vatNumber],
  );
  const c = (await db.query<{ id: string }>("insert into public.cases (client_id, service_id, title, status) values ($1, 'oss', 'Alta OSS', 'closed') returning id", [u])).rows[0].id;
  await db.query("insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'mensaje')", [c, u]);
  await db.query(
    "insert into public.subscriptions (user_id, plan, status, billing_interval, stripe_customer_id, stripe_subscription_id) values ($1, 'control', 'active', 'month', $2, $3) on conflict (user_id) do update set plan = excluded.plan, stripe_customer_id = excluded.stripe_customer_id, stripe_subscription_id = excluded.stripe_subscription_id",
    [u, "cus_" + short, "sub_" + short],
  );
  await db.query("insert into public.usage_counters (user_id, period, metric, value) values ($1, '2026-12', 'cases_opened', 1)", [u]);
  await db.query("insert into public.email_log (user_id, kind, dedupe_key, status, provider_id, sent_at) values ($1, 'welcome', 'welcome', 'sent', 're_test', now())", [u]);
}
