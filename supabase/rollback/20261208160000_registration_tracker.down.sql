-- =====================================================================
-- Reversión de supabase/migrations/20261208160000_registration_tracker.sql (seguimiento del alta y lista de documentos, D-095)
--
-- Quita las tres funciones, las tres tablas (SE PIERDEN las fases y los estados de la lista: copia de seguridad antes si importan) y la
-- función de orden de fases, y devuelve el check de email_log.kind a como estaba (sin `registration_phase`; se borran antes las filas de
-- ese tipo). No toca `engagements` ni `documents`. No está en supabase/migrations a propósito: el CLI nunca la ejecuta. Idempotente.
-- Probada en PGlite: tests/unit/registration-tracker-migration.test.ts.
-- =====================================================================
begin;

drop function if exists public.admin_registration_item_set(uuid, text, uuid, text, text);
drop function if exists public.admin_registration_phase_set(uuid, text, uuid, text, text, date, text);
drop function if exists public.admin_registration_type_set(uuid, text, uuid, text);
drop table if exists public.registration_checklist;
drop table if exists public.registration_phases;
drop table if exists public.registration_trackers;
drop function if exists app_private.registration_phase_ids();

delete from public.email_log where kind = 'registration_phase';
do $$
declare
  v_def text;
begin
  select pg_get_constraintdef(c.oid) into v_def
    from pg_constraint c where c.conrelid = 'public.email_log'::regclass and c.conname = 'email_log_kind_check';
  if v_def is not null and position('registration_phase' in v_def) > 0 then
    v_def := replace(v_def, '''registration_phase''::text, ', '');
    alter table public.email_log drop constraint email_log_kind_check;
    execute format('alter table public.email_log add constraint email_log_kind_check %s', v_def);
  end if;
end $$;

commit;
