-- =====================================================================
-- Reversión de supabase/migrations/20261206110000_offers.sql
--
-- SOLO para un proyecto sin ofertas reales: borra la tabla offers (y con ella toda oferta, enlace, sesión del historial y vínculo).
-- Quita antes las columnas offer_id de service_payments y user_plan_overrides. Las filas de admin_audit_log (solo inserción) se
-- conservan. No está en supabase/migrations a propósito: el CLI nunca la ejecuta. Se ejecuta a mano en el editor SQL del proyecto y
-- se borra la fila de la migración de supabase_migrations.schema_migrations si se va a volver a aplicar.
-- Probada en PGlite: tests/unit/offers-migration.test.ts.
-- =====================================================================

drop function if exists public.offer_subscription_cancel_marked(text);
drop function if exists public.admin_offer_mark_subscription_cancel(uuid, text, uuid);
drop function if exists public.offer_lookup_by_stripe(text, text, text);
drop function if exists public.offer_bind_payment_intent(uuid, text, text);
drop function if exists public.offer_mark_refunded(uuid, text, text, boolean);
drop function if exists public.offer_mark_paid(uuid, text, text, text, bigint, text, uuid, text);
drop function if exists public.offer_record_session(uuid, text, text);
drop function if exists public.offer_set_checkout_session(uuid, uuid, text, text);
drop function if exists public.offer_checkout_data(uuid, uuid);
drop function if exists public.offer_accept(text, uuid, uuid);
drop function if exists public.offer_mark_viewed(text);
drop function if exists public.offer_recipient_email(text);
drop function if exists public.offer_lookup(text);
drop function if exists public.offers_purge_due();
drop function if exists public.offers_expire_due();
drop function if exists public.admin_offer_anonymise(uuid, text, uuid);
drop function if exists public.admin_offer_detail(uuid, text, uuid);
drop function if exists public.admin_offer_list(uuid, text, text, text, timestamptz, uuid, integer);
drop function if exists public.admin_offer_decline(uuid, text, uuid, text);
drop function if exists public.admin_offer_cancel(uuid, text, uuid, text);
drop function if exists public.admin_offer_send(uuid, text, uuid, text, text);
drop function if exists public.admin_offer_update(uuid, text, uuid, jsonb);
drop function if exists public.admin_offer_create(uuid, text, jsonb);

-- Las funciones con la fila de offers en su firma se borran antes que la tabla.
drop function if exists app_private.offers_erase(uuid);
drop function if exists app_private.offer_erasable(public.offers);
drop function if exists app_private.offer_merge(public.offers, jsonb);
drop function if exists app_private.offer_public_json(public.offers);

drop index if exists public.service_payments_offer_idx;
drop index if exists public.user_plan_overrides_offer_idx;
alter table public.service_payments drop column if exists offer_id;
alter table public.user_plan_overrides drop column if exists offer_id;

drop table if exists app_private.offer_refunds;
drop table if exists app_private.offer_sessions;
drop table if exists public.offers;

drop function if exists app_private.require_session_id(text);
drop function if exists app_private.require_token_hash(text);
drop function if exists app_private.offer_str(jsonb, text);
drop function if exists app_private.offers_guard();
drop function if exists app_private.next_offer_reference(timestamptz);
drop table if exists app_private.offer_counters;
drop function if exists app_private.mask_email(text);
drop function if exists app_private.norm_email(text);
drop function if exists app_private.offer_items_erased(jsonb);
drop function if exists app_private.offer_draft_stale_days();
drop function if exists app_private.offer_accepted_unpaid_days();
drop function if exists app_private.offer_paid_retention_days();
drop function if exists app_private.offer_unpaid_retention_days();
drop function if exists app_private.offer_items_total(jsonb);
drop function if exists app_private.valid_offer_items(jsonb);
