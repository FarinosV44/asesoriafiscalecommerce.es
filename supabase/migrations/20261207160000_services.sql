-- =====================================================================
-- European Commerce Compliance · D9 (servicios y expedientes en /app/servicios/): texto de expedientes y aviso al equipo
-- =====================================================================
-- 1. `cases.title` y `case_messages.body` con el mismo criterio que aplica la aplicación (src/lib/app/case-text.ts, APP-DESIGN
--    §2.12.1): el tope limita el texto SIN recortar y el texto ya viene recortado (`x = btrim(x)`), sin caracteres de control ni de
--    dirección de texto (bidi). Vale para cualquier camino que escriba esas tablas, también `admin_reply_case` (que ya recorta). El
--    título es de una sola línea; el mensaje admite saltos de línea, tabulaciones y retornos. Datos previos: se recortan y se
--    sustituyen los caracteres prohibidos por un espacio antes de añadir los checks.
-- 2. `email_log.kind` admite `case_opened` (aviso al equipo de una solicitud nueva). Se AÑADE al check vigente leyendo su definición,
--    en lugar de reescribir la lista: otras unidades amplían ese mismo check en sus migraciones y no hay que pisarlas.
-- NO aplicada en ningún proyecto. Reversión: supabase/rollback/20261207160000_services.down.sql.

update public.cases
   set title = coalesce(nullif(btrim(regexp_replace(title, '[\u0001-\u001f\u007f-\u009f\u200e\u200f\u061c\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]', ' ', 'g')), ''), 'Solicitud')
 where title <> btrim(title) or title ~ '[\u0001-\u001f\u007f-\u009f\u200e\u200f\u061c\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]';
update public.case_messages
   set body = coalesce(nullif(btrim(regexp_replace(body, '[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200e\u200f\u061c\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]', ' ', 'g')), ''), '(sin texto)')
 where body <> btrim(body) or body ~ '[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200e\u200f\u061c\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]';

alter table public.cases drop constraint cases_title_check;
alter table public.cases add constraint cases_title_check
  check (length(title) between 1 and 200 and title = btrim(title)
         and title !~ '[\u0001-\u001f\u007f-\u009f\u200e\u200f\u061c\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]');

alter table public.case_messages drop constraint case_messages_body_check;
alter table public.case_messages add constraint case_messages_body_check
  check (length(body) between 1 and 10000 and body = btrim(body)
         and body !~ '[\u0001-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200e\u200f\u061c\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]');

do $$
declare
  v_def text;
begin
  select pg_get_constraintdef(c.oid) into v_def
    from pg_constraint c where c.conrelid = 'public.email_log'::regclass and c.conname = 'email_log_kind_check';
  if v_def is null then
    raise exception 'email_log_kind_check no existe';
  end if;
  if position('case_opened' in v_def) = 0 then
    v_def := replace(v_def, 'ARRAY[', 'ARRAY[''case_opened''::text, ');
    alter table public.email_log drop constraint email_log_kind_check;
    execute format('alter table public.email_log add constraint email_log_kind_check %s', v_def);
  end if;
end $$;
