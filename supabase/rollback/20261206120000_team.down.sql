-- =====================================================================
-- Reversión de supabase/migrations/20261206120000_team.sql (unidad TEAM)
--
-- SOLO para un proyecto sin invitaciones reales: borra entity_invitations y entity_team_events con todo su contenido, devuelve a
-- service_role el INSERT, UPDATE y DELETE sobre entity_members que le daba el dominio y deja email_log.kind como en
-- 20261203230000_app_domain.sql (borrando antes los registros de tipo entity_invite). Los miembros que entraron por invitación SE
-- CONSERVAN (son filas normales de entity_members).
-- No está en supabase/migrations a propósito: el CLI nunca la ejecuta. Se ejecuta a mano en el editor SQL del proyecto, ANTES
-- de la reversión del dominio, y se borra la fila de la migración de supabase_migrations.schema_migrations si se va a volver a aplicar.
-- Una sola transacción. Probada en PGlite: tests/unit/team-migration.test.ts.
-- =====================================================================
begin;

drop function if exists public.team_invitations_expire_due(timestamptz);
drop function if exists public.team_invitation_lookup(text, timestamptz);
drop function if exists public.team_leave(uuid);
drop function if exists public.team_remove_member(uuid, uuid);
drop function if exists public.team_change_role(uuid, uuid, text);
drop function if exists public.team_accept(text);
drop function if exists public.team_revoke_invitation(uuid, uuid);
drop function if exists public.team_list(uuid);
drop function if exists public.team_invite(uuid, text, text, text);

drop table if exists public.entity_team_events;
drop table if exists public.entity_invitations;
drop table if exists app_private.team_invite_sends;

drop function if exists app_private.entity_invitations_erase_accepted();
drop function if exists app_private.entity_invitations_guard();
drop function if exists app_private.team_seat_keys(uuid);
drop function if exists app_private.team_revoke_by(uuid, uuid, uuid);
drop function if exists app_private.team_lock_entity(uuid, boolean);
drop function if exists app_private.team_require_user();
drop function if exists app_private.team_role_rank(text);
drop function if exists app_private.team_normalise_email(text);
drop function if exists app_private.team_email_hint(text);
drop function if exists app_private.team_email_key(text);

grant insert, update, delete on public.entity_members to service_role;

delete from public.email_log where kind = 'entity_invite';
alter table public.email_log drop constraint email_log_kind_check;
alter table public.email_log add constraint email_log_kind_check check (kind in (
  'welcome', 'login_alert', 'password_changed', 'mfa_enabled', 'mfa_disabled', 'auth_signup', 'auth_recovery',
  'deadline_reminder', 'document_expiry', 'service_payment_received', 'service_payment_refunded'
));

commit;
