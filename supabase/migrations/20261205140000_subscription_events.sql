-- =====================================================================
-- Unidad PLANUI: registro de los cambios que hace la persona en su suscripción (baja, reactivación, cambio de periodo)
--
-- La baja de Control se hace dentro de la aplicación (cancel_at_period_end por la API de Stripe, docs/BILLING.md): el motivo es
-- obligatorio y el comentario opcional, y las dos cosas se guardan aquí para el admin (qué mejorar, a quién escribir). La misma
-- tabla sirve de rastro de la reactivación y del cambio de periodo. Solo escribe el servidor (service_role).
--
--  * Una fila `cancel_requested` por suscripción y periodo (índice único parcial): repetir la baja (doble clic, reintento) no
--    duplica la fila; baja, reactivación y baja otra vez en el mismo periodo dejan SOLO el último motivo.
--  * El comentario es texto libre de la persona (500 caracteres como mucho): se borra con su cuenta (cascada). La persona NO lo
--    relee por el cliente (no figura en el GRANT de columnas); lo lee el admin.
--  * La persona lee sus propias filas (RLS) con la política restrictiva mfa_required de siempre; nadie del cliente escribe.
--  * El admin lo lee con admin_list_cancellations (solo service_role, tras requireAdmin() en el servidor).
--
-- NO aplicada en ningún proyecto. Depende de 20261203220000_foundations.sql (profiles, app_private.mfa_ok, require_service_role).
-- Reversión: supabase/rollback/20261205140000_subscription_events.down.sql
-- =====================================================================

-- Fin programado de la suscripción (`cancel_at` de Stripe), el que sea. `cancel_at_period_end` solo es cierto cuando ese fin no pasa del periodo
-- pagado; un fin posterior (fijado por el equipo) se guarda aquí y la pantalla enseña su fecha real. Lo escribe solo el webhook.
alter table public.subscriptions add column cancel_at timestamptz;

create table public.subscription_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  at timestamptz not null default now(),
  kind text not null check (kind in ('cancel_requested', 'reactivated', 'interval_changed')),
  stripe_subscription_id text not null check (length(stripe_subscription_id) <= 255),
  plan text check (plan in ('free', 'control', 'empresa')),
  billing_interval text check (billing_interval in ('month', 'year')),
  -- Fin del periodo pagado en el momento del hecho (hasta cuándo sigue activo el plan al cancelar).
  period_end timestamptz,
  -- Solo con cancel_requested: motivo (lista cerrada, la misma que ofrece la pantalla) y comentario libre.
  reason text check (reason in ('too_expensive', 'low_volume', 'missing_feature', 'other_solution', 'temporary', 'technical', 'other')),
  comment text check (char_length(comment) <= 500),
  meta jsonb not null default '{}' check (pg_column_size(meta) <= 2048),
  constraint subscription_events_cancel_has_reason check (kind <> 'cancel_requested' or reason is not null),
  constraint subscription_events_reason_only_on_cancel check (kind = 'cancel_requested' or (reason is null and comment is null))
);
create index subscription_events_user_idx on public.subscription_events (user_id, at desc);
create index subscription_events_at_idx on public.subscription_events (at desc, id desc);
-- Una baja por suscripción y periodo: la repetición actualiza la fila en lugar de duplicarla.
create unique index subscription_events_one_cancel_idx on public.subscription_events (stripe_subscription_id, period_end) where kind = 'cancel_requested';

alter table public.subscription_events enable row level security;

create policy subscription_events_select on public.subscription_events for select to authenticated using (user_id = auth.uid());
create policy mfa_required on public.subscription_events as restrictive for all to authenticated
  using ((select app_private.mfa_ok()) and (select app_private.not_anonymous()))
  with check ((select app_private.mfa_ok()) and (select app_private.not_anonymous()));

revoke all on public.subscription_events from anon, authenticated, service_role;
grant select (id, user_id, at, kind, plan, billing_interval, period_end, reason) on public.subscription_events to authenticated;
grant select, insert, update on public.subscription_events to service_role;

-- Motivos de baja para el admin, los más recientes primero (con el correo de la cuenta). Solo service_role.
create or replace function public.admin_list_cancellations(p_limit integer default 200) returns table (
  at timestamptz, user_id uuid, email text, plan text, billing_interval text, period_end timestamptz, reason text, comment text
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform app_private.require_service_role();
  return query
  select e.at, e.user_id, u.email::text, e.plan, e.billing_interval, e.period_end, e.reason, e.comment
    from public.subscription_events e left join auth.users u on u.id = e.user_id
   where e.kind = 'cancel_requested'
   order by e.at desc, e.id desc
   limit least(greatest(coalesce(p_limit, 200), 1), 500);
end $$;

revoke all on function public.admin_list_cancellations(integer) from public, anon, authenticated;
grant execute on function public.admin_list_cancellations(integer) to service_role;
