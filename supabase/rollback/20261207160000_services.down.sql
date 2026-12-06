-- Reversión de 20261207160000_services.sql: vuelve a los checks de la cimentación (sin recorte ni caracteres) y quita `case_opened`
-- del check de `email_log.kind`. Antes hay que borrar o cambiar las filas de email_log con kind = 'case_opened'.
alter table public.cases drop constraint cases_title_check;
alter table public.cases add constraint cases_title_check check (length(title) between 1 and 200);
alter table public.case_messages drop constraint case_messages_body_check;
alter table public.case_messages add constraint case_messages_body_check check (length(body) between 1 and 10000);

delete from public.email_log where kind = 'case_opened';
do $$
declare
  v_def text;
begin
  select pg_get_constraintdef(c.oid) into v_def
    from pg_constraint c where c.conrelid = 'public.email_log'::regclass and c.conname = 'email_log_kind_check';
  if v_def is not null and position('case_opened' in v_def) > 0 then
    v_def := replace(v_def, '''case_opened''::text, ', '');
    alter table public.email_log drop constraint email_log_kind_check;
    execute format('alter table public.email_log add constraint email_log_kind_check %s', v_def);
  end if;
end $$;
