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
  await db.query("insert into public.usage_counters (user_id, period, metric, value) values ($1, '2026-12', 'sales_imports', 1)", [u]);
  await db.query("insert into public.email_log (user_id, kind, dedupe_key, status, provider_id, sent_at) values ($1, 'welcome', 'welcome', 'sent', 're_test', now())", [u]);
  // Dominio del área privada (D1): una empresa con su owner y una fila en cada tabla que cuelga de ella.
  const e = (await db.query<{ id: string }>("insert into public.entities (billing_owner_id, legal_name, country_of_establishment, vat_number) values ($1, $2, 'DE', $3) returning id", [u, "Empresa " + short + " GmbH", vatNumber])).rows[0].id;
  await db.query("insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')", [e, u]);
  await db.query("update public.cases set entity_id = $1 where id = $2", [e, c]);
  await db.query("insert into public.country_registrations (entity_id, country, kind, status, identifier, created_by) values ($1, 'DE', 'vat', 'granted', $2, $3)", [e, vatNumber, u]);
  await db.query("insert into public.deadline_marks (entity_id, deadline_key, state, calendar_version, marked_by) values ($1, 'oss-2026-1', 'filed', '2026.11-c3', $2)", [e, u]);
  await db.query("insert into public.custom_deadlines (entity_id, due_on, title, created_by) values ($1, '2026-12-31', 'Renovar poder', $2)", [e, u]);
  await db.query("insert into public.oss_sales (entity_id, year, month, destination_country, net_amount_cents, created_by) values ($1, 2026, 1, 'FR', 120000, $2)", [e, u]);
  await db.query(
    "insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at, uploaded_by) values ($1::uuid, $1::text || '/' || gen_random_uuid() || '.pdf', 'Certificado', 'vat_certificate', 'application/pdf', 10, $2, now(), $3)",
    [e, "a".repeat(64), u],
  );
  await db.query("insert into public.service_payments (entity_id, payer_id, item_id, price_ref, amount_cents) values ($1, $2, 'alta-oss', 'prices:oss-ioss#0@D-047', 15000)", [e, u]);
  await db.query("insert into public.deadline_alert_prefs (entity_id, user_id, topic, days_before) values ($1, $2, 'oss', 7)", [e, u]);
  // Calendario (D6): enlace .ics personal (solo el resumen del secreto).
  await db.query("insert into public.calendar_feed_tokens (entity_id, user_id, token_hash) values ($1, $2, $3)", [e, u, "d".repeat(64)]);
  // Unidades EPR y GPSR: cantidades por periodo y un producto con su registro de persona responsable.
  await db.query("insert into public.epr_quantities (entity_id, country, stream, category, year, period, unit, quantity, created_by) values ($1, 'ES', 'packaging', 'plastic', 2026, 'Q1', 'kg', 1250.5, $2)", [e, u]);
  const rp = (await db.query<{ id: string }>("insert into public.country_registrations (entity_id, country, kind, created_by) values ($1, 'FR', 'gpsr_rp', $2) returning id", [e, u])).rows[0].id;
  await db.query(
    "insert into public.products (entity_id, name, sku, category, countries_sold, has_eu_responsible_person, responsible_person_registration_id, created_by) values ($1, 'Lámpara', 'SKU-1', 'electronics', '{ES,FR}', true, $2, $3)",
    [e, rp, u],
  );
  // Oferta personalizada en borrador, vinculada a la empresa (OFFERS: entity_id se anula al borrar la empresa; created_by no tiene clave foránea).
  await db.query(
    `insert into public.offers (reference, recipient_email, title, items, amount_cents, created_by, entity_id)
     values ('ECC-O-2026-0001', 'ana@acme.test', 'Oferta', '[{"description":"x","quantity":1,"unit_amount_cents":100}]', 100, $1, $2)`,
    [u, e],
  );
  // Importación de ventas y encargo en borrador (también cuelgan de la empresa).
  await db.query("insert into public.sales_imports (entity_id, source, parser_version, file_sha256, file_bytes, periods, rows_read, rows_used, created_by) values ($1, 'csv_generic', 'generic-1', $2, 100, '{2026-01}', 3, 3, $3)", [e, "e".repeat(64), u]);
  await db.query("insert into public.engagements (entity_id, reference, scopes, mode) values ($1, 'ECC-E-2026-' || lpad((abs(hashtext($2)) % 100000)::text, 5, '0'), '{vat-registration}', 'direct')", [e, u]);
  // Gestor de cuenta del plan Empresa (CONTROL-INCLUDED, D-081): una persona DISTINTA del cliente sembrado (el cliente no es personal) figura como
  // personal y gestora de su empresa. Su id sale del del cliente para que cada sembrado tenga el suyo.
  const mgr = (await db.query<{ id: string }>("select md5($1::text || 'account-manager')::uuid as id", [u])).rows[0].id;
  await db.query("insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing", [mgr, mgr + "@example.test"]);
  await db.query("insert into public.staff (user_id, role, display_name) values ($1, 'professional', $2) on conflict (user_id) do nothing", [mgr, "Gestor " + short]);
  await db.query("insert into public.entity_account_managers (entity_id, staff_user_id, assigned_by) values ($1, $2, $2)", [e, mgr]);
  // Usuarios de la empresa (TEAM): una invitación pendiente con su huella y pista del correo, y un evento de la traza.
  await db.query(
    "insert into public.entity_invitations (entity_id, email_key, email_hint, role, token_hash, invited_by, expires_at) values ($1, $2, app_private.team_email_hint('guest@example.test'), 'member', $3, $4, now() + interval '7 days')",
    [e, "d".repeat(64), "f".repeat(64), u],
  );
  await db.query("insert into public.entity_team_events (entity_id, actor_id, action, role) values ($1, $2, 'invite', 'member')", [e, u]);
  // Vigilancia de números de IVA en el VIES (*_vies_watch.sql): un número vigilado de la empresa.
  await db.query("insert into public.vies_watches (entity_id, country, vat_number, added_by) values ($1, 'DE', '123456789', $2)", [e, u]);
  // Ofertas personalizadas (OFFERS): una oferta enviada a la empresa (created_by es personal del personal, sin clave foránea).
  await db.query(
    "insert into public.offers (reference, recipient_email, title, items, amount_cents, created_by, entity_id) values ('ECC-O-2026-' || lpad((abs(hashtext($1)) % 100000)::text, 5, '0'), 'ana@acme.test', 'Oferta', '[{\"description\":\"x\",\"quantity\":1,\"unit_amount_cents\":100}]', 100, $2, $3)",
    [u, u, e],
  );
}
