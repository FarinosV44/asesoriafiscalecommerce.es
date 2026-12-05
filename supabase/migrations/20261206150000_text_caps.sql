-- =====================================================================
-- European Commerce Compliance · topes de longitud de texto sobre el texto sin recortar (auditoría de EPR y GPSR, F1)
--
-- `check (length(btrim(x)) between 1 and 160)` limita el texto RECORTADO: «a» seguido de megabytes de espacios cumple el check,
-- se guarda entero (hasta el límite de 1 GB de un campo de Postgres) y viaja completo en cada lectura de la lista (amplificación
-- de lectura: 200 filas de 660 KB son más de 130 MB de respuesta). El patrón correcto, ya usado en `sku`, limita la longitud real
-- y exige que el texto ya venga recortado: `length(x) between 1 and N and x = btrim(x)`.
--
-- Esta migración corrige el mismo patrón en tres columnas de D1 (20261203230000_app_domain.sql): entities.legal_name (160),
-- custom_deadlines.title (120) y documents.title (160). products.name se corrige en su propia migración (20261206140000).
-- Las aplicaciones ya recortan antes de escribir (create_entity hace btrim; los servicios de la aplicación también), así que
-- el cambio no rechaza nada que hoy se envíe bien.
--
-- Datos previos: antes de añadir el check se recorta lo que ya hubiera con espacios en los extremos (el texto recortado siempre
-- cabe en el tope, porque el check anterior ya limitaba su longitud recortada). Sin filas fuera de ese caso no cambia nada.
--
-- NO aplicada en ningún proyecto. Reversión: supabase/rollback/20261206150000_text_caps.down.sql.
-- =====================================================================

update public.entities set legal_name = btrim(legal_name) where legal_name <> btrim(legal_name);
update public.custom_deadlines set title = btrim(title) where title <> btrim(title);
update public.documents set title = btrim(title) where title <> btrim(title);

alter table public.entities drop constraint entities_legal_name_check;
alter table public.entities add constraint entities_legal_name_check
  check (length(legal_name) between 1 and 160 and legal_name = btrim(legal_name));

alter table public.custom_deadlines drop constraint custom_deadlines_title_check;
alter table public.custom_deadlines add constraint custom_deadlines_title_check
  check (length(title) between 1 and 120 and title = btrim(title));

alter table public.documents drop constraint documents_title_check;
alter table public.documents add constraint documents_title_check
  check (length(title) between 1 and 160 and title = btrim(title));
