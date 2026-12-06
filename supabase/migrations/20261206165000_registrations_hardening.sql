-- =====================================================================
-- European Commerce Compliance · endurecimiento de country_registrations tras la auditoría de seguridad de D5 (L3, I1, I2)
--
-- L3. Borrar un registro del cliente (D5 lo permite) anula `documents.registration_id` (`on delete set null`, D1) aunque el
--     documento sea una prueba (`evidence`) o lo haya subido el personal de ECC, que el cliente no puede editar. Un disparador
--     BEFORE DELETE rechaza el borrado mientras algún documento así apunte al registro. Solo cuando el DELETE es directo
--     (`pg_trigger_depth() = 1`). El borrado de una empresa no pasa por aquí (la cascada llega a profundidad 2) y está protegido
--     aparte: `documents.entity_id` es ON DELETE RESTRICT y `delete_entity` comprueba `entity_has_documents`.
--     La función es SECURITY DEFINER: su EXISTS sobre `documents` tiene que ver TODOS los documentos, no los que RLS deja ver a
--     quien borra (`documents_select` oculta a un miembro los documentos de un encargo y los de categoría engagement_letter,
--     payment_receipt o mandate; tras `admin_registrations_hand_back` el registro vuelve a ser del cliente y esos documentos
--     seguirían apuntando a él).
-- I1. OSS/IOSS solo con un Estado miembro de la UE (la aplicación ya lo exigía, la base de datos no) y `EU` no es un país: es la
--     pseudofila de los requisitos de toda la UE del estado por país y una fila con ese código no se mostraría pero ocuparía el
--     tope de 200 y la unicidad.
-- I2. Texto ya recortado y sin caracteres que falsean lo que se lee: identificador y motivo (sin controles ni invisibles, mismos
--     rangos que los nombres), notas (sin controles de dirección bidireccional, que invierten el orden visual, ni controles salvo
--     saltos de línea) y motivo, identificador y nombres sin espacios en los extremos (un solo espacio no es un motivo).
--
-- Datos previos: no hay filas que incumplan en ningún proyecto (D5 aún no está aplicada). Si las hubiera, las constraints las
-- rechazarían al añadirse. Los rangos de caracteres van como escapes de expresión regular, no como caracteres literales, para que
-- ningún invisible quede escrito en el fichero.
--
-- NO aplicada en ningún proyecto. Reversión: supabase/rollback/20261206165000_registrations_hardening.down.sql.
-- =====================================================================

-- L3 ------------------------------------------------------------------
create or replace function app_private.registration_evidence_hold() returns trigger
language plpgsql volatile security definer set search_path = '' as $$
begin
  if pg_trigger_depth() = 1 and exists (
    select 1 from public.documents d where d.registration_id = old.id and (d.evidence or d.uploaded_by_staff)
  ) then
    raise exception 'registration_has_evidence_documents' using errcode = 'P0001';
  end if;
  return old;
end $$;
revoke all on function app_private.registration_evidence_hold() from public;

create trigger country_registrations_evidence_hold before delete on public.country_registrations
  for each row execute function app_private.registration_evidence_hold();

-- I1 ------------------------------------------------------------------
alter table public.country_registrations add constraint reg_country_not_pseudo check (country <> 'EU');
alter table public.country_registrations add constraint reg_oss_eu_only check (
  kind not in ('oss_union', 'oss_non_union', 'ioss')
  or country in ('AT','BE','BG','CY','CZ','DE','DK','EE','ES','FI','FR','GR','HR','HU','IE','IT','LT','LU','LV','MT','NL','PL','PT','RO','SE','SI','SK')
);

-- I2 ------------------------------------------------------------------
-- Los rangos van como escapes: ningun caracter invisible queda escrito en el fichero. Espejo exacto de src/lib/app/registration-input.ts
-- (FORBIDDEN_RANGES, BIDI_RANGES y CONTROL_EXCEPT_LINE_BREAKS), comprobado por tests/unit/registrations-hardening-migration.test.ts.
-- Identificador y motivo: controles C0 y DEL, U+0085, separadores de linea y de parrafo, bidireccionales e invisibles (los mismos que
-- `reg_names_single_line`), y sin espacios en los extremos.
alter table public.country_registrations add constraint reg_identifier_plain check (
  identifier is null or (
    identifier = btrim(identifier)
    and identifier !~ '[\x01-\x1F\x7F\u0085\u00AD\u034F\u061C\u115F-\u1160\u17B4-\u17B5\u180B-\u180F\u200B\u200E-\u200F\u2028-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF0-\uFFF8\U0001BCA0-\U0001BCA3\U0001D173-\U0001D17A\U000E0000-\U000E0FFF]'
  )
);
-- Notas (texto libre de varias lineas): sin controles de direccion (ALM, LRM, RLM, LRE a RLO, LRI a PDI), sin controles salvo tabulador,
-- salto de linea y retorno, ni separadores de linea y de parrafo Unicode.
alter table public.country_registrations add constraint reg_free_text_no_bidi check (
  (notes is null or notes !~ '[\x01-\x08\x0B-\x0C\x0E-\x1F\x7F\u0085\u2028-\u2029\u061C\u200E-\u200F\u202A-\u202E\u2066-\u2069]')
  and (not_required_reason is null or (
    not_required_reason = btrim(not_required_reason)
    and not_required_reason !~ '[\x01-\x1F\x7F\u0085\u00AD\u034F\u061C\u115F-\u1160\u17B4-\u17B5\u180B-\u180F\u200B\u200E-\u200F\u2028-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF0-\uFFF8\U0001BCA0-\U0001BCA3\U0001D173-\U0001D17A\U000E0000-\U000E0FFF]'
  ))
);
alter table public.country_registrations add constraint reg_names_trimmed check (
  (managed_by_name is null or managed_by_name = btrim(managed_by_name))
  and (representative_name is null or representative_name = btrim(representative_name))
);
