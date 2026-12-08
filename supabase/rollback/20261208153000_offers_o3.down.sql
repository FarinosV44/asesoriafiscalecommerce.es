-- =====================================================================
-- Reversión de supabase/migrations/20261208153000_offers_o3.sql (OFFERS O3).
--
-- Quita public.offer_record_service_payment y saca 'offer_accepted' y 'offer_paid' de email_log_kind_check. Se niega si email_log ya
-- tiene filas de esos tipos (rollback_blocked): habría que borrarlas o conservarlas antes, a mano. Las filas de service_payments creadas
-- por la función se quedan (son cobros reales). No está en supabase/migrations a propósito: el CLI nunca la ejecuta; se lanza a mano en
-- el editor SQL y se borra la fila de la migración de supabase_migrations.schema_migrations si se va a volver a aplicar. Idempotente.
-- Probada en PGlite: tests/unit/offers-o3-migration.test.ts.
-- =====================================================================
begin;

do $$
declare
  v_def text;
begin
  if exists (select 1 from public.email_log where kind in ('offer_accepted', 'offer_paid')) then
    raise exception 'rollback_blocked: email_log tiene avisos de oferta (offer_accepted, offer_paid)';
  end if;
  select pg_get_constraintdef(c.oid) into v_def
    from pg_constraint c where c.conrelid = 'public.email_log'::regclass and c.conname = 'email_log_kind_check';
  if v_def is not null and (position('offer_accepted' in v_def) > 0 or position('offer_paid' in v_def) > 0) then
    v_def := replace(replace(v_def, '''offer_accepted''::text, ', ''), '''offer_paid''::text, ', '');
    alter table public.email_log drop constraint email_log_kind_check;
    execute format('alter table public.email_log add constraint email_log_kind_check %s', v_def);
  end if;
end $$;

drop function if exists public.offer_record_service_payment(uuid, text, integer);

commit;
