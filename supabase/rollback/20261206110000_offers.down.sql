-- =====================================================================
-- Reversión de supabase/migrations/20261206110000_offers.sql
--
-- SOLO para un proyecto sin ofertas reales: borra la tabla offers y con ella toda oferta, enlace y vínculo. Quita antes las
-- columnas offer_id de service_payments y user_plan_overrides. Las filas de admin_audit_log (solo inserción) se conservan.
-- No está en supabase/migrations a propósito: el CLI nunca la ejecuta. Se ejecuta a mano en el editor SQL del proyecto y se
-- borra la fila de la migración de supabase_migrations.schema_migrations si se va a volver a aplicar.
-- Probada en PGlite: tests/unit/offers-migration.test.ts.
-- =====================================================================

drop function if exists public.offer_mark_paid(uuid, text, text, text, timestamptz);
drop function if exists public.offer_set_checkout_session(uuid, text, text);
drop function if exists public.offer_checkout_data(uuid, uuid);
drop function if exists public.offer_accept(text, uuid, uuid, timestamptz);
drop function if exists public.offer_mark_viewed(text, timestamptz);
drop function if exists public.offer_lookup(text, timestamptz);
drop function if exists public.offers_expire_due(timestamptz);
drop function if exists public.admin_offer_detail(uuid, text, uuid, timestamptz);
drop function if exists public.admin_offer_list(text, text, timestamptz, uuid, integer, timestamptz);
drop function if exists public.admin_offer_cancel(uuid, text, uuid, text, timestamptz);
drop function if exists public.admin_offer_send(uuid, text, uuid, text, text, timestamptz);
drop function if exists public.admin_offer_update(uuid, text, uuid, jsonb);
drop function if exists public.admin_offer_create(uuid, text, jsonb);

drop function if exists app_private.offer_merge(public.offers, jsonb);
drop function if exists app_private.offer_public_json(public.offers, timestamptz);

drop index if exists public.service_payments_offer_idx;
drop index if exists public.user_plan_overrides_offer_idx;
alter table public.service_payments drop column if exists offer_id;
alter table public.user_plan_overrides drop column if exists offer_id;

drop table if exists public.offers;

drop function if exists app_private.require_token_hash(text);
drop function if exists app_private.offer_str(jsonb, text);
drop function if exists app_private.offers_guard();
drop function if exists app_private.next_offer_reference(timestamptz);
drop table if exists app_private.offer_counters;
drop function if exists app_private.offer_items_total(jsonb);
drop function if exists app_private.valid_offer_items(jsonb);
