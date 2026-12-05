-- =====================================================================
-- European Commerce Compliance · dominio del área privada, Fase 1 (unidad D1, docs/APP-DESIGN.md §2)
--
-- Empresas (entities) con pertenencia por entity_members, países y registros, marcas de plazos, recordatorios, contador
-- OSS (manual y CSV genérico), documentos con caducidad y bucket privado, encargos (engagements) ligados a expedientes y
-- cobro de servicios de precio cerrado (service_payments), más los cambios de §2.4 sobre tablas de los cimientos.
--
-- Mismos principios que 20261203220000_foundations.sql:
--  * RLS en todas las tablas y política RESTRICTIVA mfa_required (mfa_ok() y not_anonymous()) en todas.
--  * El acceso del cliente pasa por la PERTENENCIA a la entidad (app_private.entity_role y derivadas, contrato §2.2).
--  * Sin is_admin() en ninguna política: el administrador no lee datos de clientes por RLS; el backoffice usa funciones
--    de service_role que dejan fila en admin_audit_log en la misma transacción.
--  * Un profesional activo, con aal2 y un expediente ABIERTO y asignado de esa entidad, la puede leer (no escribir).
--  * GRANT por columna; las columnas reservadas (gestión por ECC, marcas del personal, autoría) no se conceden.
--  * Límites legales como check o disparador (§6): ninguna fila del cliente puede decir «lo gestiona ECC»; sin
--    intermediación IOSS (D-029) ni representación de RAEE o pilas (LM 5-6, D-048); representaciones solo con mandato y
--    capacidad confirmada (LEGAL-MATRIX §3.1).
--  * Topes duros por disparador con bloqueo consultivo (también en un INSERT de muchas filas). Los límites por plan leen
--    app_private.plan_limit(), un STUB que hoy devuelve null (sin límite): D3/U7 lo redefine con billing_config y
--    plan_config. Esta migración no referencia ningún objeto de U7.
--  * Cada función SECURITY DEFINER fija search_path y lleva su propio REVOKE; las de servidor exigen además el rol
--    service_role del JWT (app_private.require_service_role).
--
-- NO aplicada en ningún proyecto. Requiere PostgreSQL ≥ 15 (unique nulls not distinct). Reversión (solo sin datos
-- reales): supabase/rollback/20261203230000_app_domain.down.sql. Con datos reales, migraciones correctoras hacia delante.
-- =====================================================================

-- =====================================================================
-- 1. Validadores puros (los usan los check)
-- =====================================================================

-- Alcances de encargo (APP-DESIGN §3.3, misma lista que EngagementScope en TS). AUSENTES A PROPÓSITO: intermediario IOSS
-- (D-029, LM 3b), representante autorizado de RAEE y de pilas (LM 5-6, D-048). Un alcance nuevo exige migración.
create or replace function app_private.valid_engagement_scopes(p text[]) returns boolean
language sql immutable set search_path = '' as $$
  select p is not null
     and cardinality(p) = (select count(distinct x) from unnest(p) x)
     and p <@ array[
       'vat-registration', 'vat-returns', 'fiscal-representation', 'oss-registration', 'oss-returns',
       'ioss-registration', 'ioss-returns', 'roi-registration', 'ec-sales-list', 'intrastat', 'eori',
       'epr-packaging', 'epr-authorised-rep', 'epr-returns', 'weee-registration', 'batteries-registration',
       'textiles-registration', 'lucid-assistance', 'gpsr-advice', 'gpsr-responsible-person', 'labelling-review',
       'legal', 'tax-audit-defence', 'refund-360', 'marketplace-dispute', 'other']::text[]
$$;

-- Lista de países ISO 3166-1 alfa-2 en mayúsculas, sin repetir (la lista cerrada la valida la aplicación, como en U2).
create or replace function app_private.valid_countries(p text[]) returns boolean
language sql immutable set search_path = '' as $$
  select p is not null
     and cardinality(p) = (select count(distinct x) from unnest(p) x)
     and not exists (select 1 from unnest(p) x where x is null or x !~ '^[A-Z]{2}$')
$$;

-- ¿Es un nombre del propio despacho (ECC, European Commerce Compliance, PRAETORIA)? Un tercero declarado por el cliente
-- no puede llamarse así: ECC solo figura con managed_by/representative = 'ecc'. Más de 200 caracteres, o más de 480
-- tras NFKD: TRUE sin calcular el resto (falla del lado seguro y acota el coste). En country_registrations no se llega
-- ahí: managed_by_name admite de 1 a 120 caracteres y representative_name de 1 a 160, contados SIN recortar (y al menos
-- uno que no sea espacio); la función también la puede llamar authenticated. Forma de comparación («esqueleto»):
--  0. Los caracteres de compatibilidad cuya forma NFKD tiene letras, cifras o algo fuera de ASCII (™ ℠ Ⓡ ¹ ª º №, ligaduras,
--     ancho completo…) se rodean de espacios antes de NFKD, para que «ECC™» no se convierta en la palabra «eccTM». Los que
--     NFKD deja en signos o espacios ASCII (espacio duro, coma pequeña U+FE50, punto de ancho completo) no se tocan.
--  1. ϲ y Ϲ (sigma lunada) a c ANTES de NFKD, que las convertiría en σ/Σ. NFKD (letras de ancho completo, matemáticas,
--     en círculo… pasan a su forma básica; los acentos se separan) y fuera las marcas combinantes y los caracteres
--     invisibles o de formato (espacio de ancho cero, marcas de dirección, guion blando, selectores de variante,
--     etiquetas). Los caracteres de la izquierda del mapa no cambian con NFKD (lo comprueba una prueba).
--  2. Esqueleto de letras (w): en ASCII, A-Z a a-z con translate (sin depender de la colación); si no, æ → ae, œ → oe,
--     ß → ss y homoglifos de las letras de los nombres reservados a su letra latina: cirílicos y griegos frecuentes
--     (también Є, г, η, ͼ), versalitas latinas (ᴇ ᴄ ʀ ᴀ ᴘ Ɪ…), cheroqui (Ꭼ Ꮯ…), lisu (ꓰ ꓚ…), copto (Ⲉ Ⲥ…), armenios
--     (օ Օ ս Ս), latinas sin descomposición (ɑ Ɑ Ɛ ɩ Ɩ ɇ ƈ ȼ ꞓ ɾ ø đ ł ı…), símbolos (℮ ⋿ ⍴), letras en cuadrado o círculo
--     negativos y regionales (🅴, 🅒, 🇪); barras verticales (│ ∣ ǀ ¦…) a |. Mapa, lower() y mapa otra vez: la mayúscula
--     de una letra del mapa que no esté en él se recoge en la segunda pasada si la colación pasa a minúsculas fuera de
--     ASCII (C.UTF-8 y las de libc o ICU lo hacen; la colación C, no).
--  3. Esqueleto con cifras (v): w con 0 → o, 1 y l → i, 3 → e, 4 → a, 5 → s, 7 → t.
-- Es una lista de los homoglifos más comunes, no la tabla completa de confusables de Unicode: el personal de ECC revisa
-- todo registro que nombre a ECC como representante.
-- Reglas:
--  * «european commerce compliance» o «praetoria» EN CUALQUIER PARTE de v, quitando todo lo que no sea letra o cifra
--    (| y ! se prueban de las dos maneras: como i y como separador; «rn» cuenta como «m»).
--  * «ecc» como PALABRA SUELTA de w (sin cambiar cifras: «3CC Logistics» se admite), cuyas letras pueden ir separadas
--    por espacios o signos («E C C», «E-C-C», «E_C_C», «E / C / C», «Grupo ECC»). La coma, el punto y coma y & seguidos
--    de espacio (o al final) separan nombres y no unen letras («E, C & C Partners LLP», «E C, C» se admiten); si no,
--    valen como un punto («E,C,C», «E&C&C», «E,C.C.», «E,⠀C.C.» se bloquean). No cuenta dentro de otra palabra: «Ecco
--    Shoes», «Deccan Ltd» o «Ecc1» se admiten.
--  * Iniciales: e, c y c sueltas (cada una sin letra ni cifra pegada; «E.C.C. S.L.», «E.C.C.S.L.», «E. C. C. S. L.»,
--    «E.C.C.1.») se bloquean SALVO que la entrada sea ASCII (los espacios Unicode cuentan como espacio) y sean la cola
--    de una serie de iniciales con UNA sola inicial delante, con la misma separación: sin espacio, «J.E.C.C.» (la
--    inicial precedida de espacio o al principio); con espacios ASCII, «J. E. C. C. Holdings» (y no «S. L. E. C. C.»).
--    Así «A. E.C.C.», «S.L. E.C.C.», «S.L.E.C.C.», «J. E.C.C.», «1.E.C.C.», «ⓘ.E.C.C.», «J.\nE. C. C.» o una inicial
--    con un invisible en medio se bloquean. Las iniciales que siguen a e.c.c. nunca lo salvan: no se distinguen de una
--    forma jurídica (S.L., S.A., B.V., S.p.A., G.m.b.H.…). Se mantiene la unión de iniciales en una palabra para la
--    regla anterior; esta regla mira la cadena sin unir.
create or replace function app_private.is_reserved_provider_name(p text) returns boolean
language sql immutable set search_path = '' as $$
  select case when p is null then false when length(p) > 200 or length(normalize(p, nfkd)) > 480 then true else (
    with n as (
      select replace(replace(replace(replace(replace(replace(
               regexp_replace(normalize(translate(coalesce((select string_agg(case when octet_length(c) = 1 or normalize(c, nfkd) = normalize(c, nfd)
                                              or (octet_length(normalize(c, nfkd)) = length(normalize(c, nfkd))
                                                  and normalize(c, nfkd) !~ '[A-Za-z0-9]') then c
                                         else ' ' || c || ' ' end, '' order by i)
                         from regexp_split_to_table(p, '') with ordinality as t(c, i)), ''), 'ϲϹ', 'cc'), nfkd),
                 '[̀-ͯ᪰-᫿᷀-᷿⃐-⃿︠-︯­؜ᅟᅠ឴឵᠋-᠏​-‏‪-‮⁠-⁯ㅤ︀-️﻿ﾠ\U000E0000-\U000E007F]',
                 '', 'g'),
               'Æ', 'ae'), 'æ', 'ae'), 'Œ', 'oe'), 'œ', 'oe'), 'ẞ', 'ss'), 'ß', 'ss') as x
    ), l as (
      -- El mapa de homoglifos es largo y translate lo recorre por carácter: solo si queda algo fuera de ASCII. Dos
      -- pasadas con lower() en medio: la mayúscula de una letra del mapa que no esté en él (con una colación que pase
      -- a minúsculas fuera de ASCII) se recoge en la segunda.
      select case when octet_length(x) = length(x) then translate(x, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz') else translate(lower(translate(x,
               'АаВвЕеКкМмНнОоРрСсТтУуХхІіЈјЅѕԀԁҺһҮүԚԛԜԝӀӏΑαΒβΕεΖΗΙιΚκΜΝνΟοΡρΤτΥυΧχØøĐđŁłıĦħŦŧᎬꭼꓰⲈⲉᴇЄєƐɛᏟꮯꓚⲤⲥᴄʀƦгꓣᎡꭱɑ⍺ᴀꓮᎪꭺⲀⲁᴘꓑᏢꮲⲢⲣᴛꓔᎢꭲⲦⲧᴏꓳⲞⲟɩɪꓲⲒⲓʟꓡᏞꮮᴍꓟᎷꮇⲘⲙɴꓠⲚⲛᴜꓴ│┃∣ǀ¦❘⏐🅐🅑🅒🅓🅔🅕🅖🅗🅘🅙🅚🅛🅜🅝🅞🅟🅠🅡🅢🅣🅤🅥🅦🅧🅨🅩🅰🅱🅲🅳🅴🅵🅶🅷🅸🅹🅺🅻🅼🅽🅾🅿🆀🆁🆂🆃🆄🆅🆆🆇🆈🆉🇦🇧🇨🇩🇪🇫🇬🇭🇮🇯🇰🇱🇲🇳🇴🇵🇶🇷🇸🇹🇺🇻🇼🇽🇾🇿ⴹ⋿℮ҽҼꬲɇɆᗴƈƇȼȻꞓꞒϾᑕօɾ⍴ηսƖⱭꞮՍՕͼ',
               'aabbeekkmmhhooppccttyyxxiijjssddhhyyqqwwiiaabbeezhiikkmnvooppttyuxxooddllihhtteeeeeeeeeeccccccrrrrrraaaaaaaappppppttttttooooiiiiillllmmmmmmnnnnuu|||||||abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyzeeeeeeeeeccccccccorpnuiaiuoc')),
               'АаВвЕеКкМмНнОоРрСсТтУуХхІіЈјЅѕԀԁҺһҮүԚԛԜԝӀӏΑαΒβΕεΖΗΙιΚκΜΝνΟοΡρΤτΥυΧχØøĐđŁłıĦħŦŧᎬꭼꓰⲈⲉᴇЄєƐɛᏟꮯꓚⲤⲥᴄʀƦгꓣᎡꭱɑ⍺ᴀꓮᎪꭺⲀⲁᴘꓑᏢꮲⲢⲣᴛꓔᎢꭲⲦⲧᴏꓳⲞⲟɩɪꓲⲒⲓʟꓡᏞꮮᴍꓟᎷꮇⲘⲙɴꓠⲚⲛᴜꓴ│┃∣ǀ¦❘⏐🅐🅑🅒🅓🅔🅕🅖🅗🅘🅙🅚🅛🅜🅝🅞🅟🅠🅡🅢🅣🅤🅥🅦🅧🅨🅩🅰🅱🅲🅳🅴🅵🅶🅷🅸🅹🅺🅻🅼🅽🅾🅿🆀🆁🆂🆃🆄🆅🆆🆇🆈🆉🇦🇧🇨🇩🇪🇫🇬🇭🇮🇯🇰🇱🇲🇳🇴🇵🇶🇷🇸🇹🇺🇻🇼🇽🇾🇿ⴹ⋿℮ҽҼꬲɇɆᗴƈƇȼȻꞓꞒϾᑕօɾ⍴ηսƖⱭꞮՍՕͼ',
               'aabbeekkmmhhooppccttyyxxiijjssddhhyyqqwwiiaabbeezhiikkmnvooppttyuxxooddllihhtteeeeeeeeeeccccccrrrrrraaaaaaaappppppttttttooooiiiiillllmmmmmmnnnnuu|||||||abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyzeeeeeeeeeccccccccorpnuiaiuoc') end as w
        from n
    ), s as (
      select w, translate(w, '01l3457', 'oiieast') as v,
             -- , ; & separan nombres solo seguidos de espacio (o al final); si no, valen como un punto («E,C,C»).
             ' ' || regexp_replace(w, '[,;&](?! |$)', '.', 'g') as d
        from l
    )
    select
      (select replace(regexp_replace(translate(v, '|!', 'ii'), '[^a-z0-9]', '', 'g') || ' ' || regexp_replace(v, '[^a-z0-9]', '', 'g'), 'rn', 'm') from s)
        ~ '(praetoria|europeancommercecompiiance)'
      or (select regexp_replace(regexp_replace(d, '(?<![a-z0-9])([a-z0-9])\.\s*(?=[a-z0-9]\.)', '\1', 'g'), '[^a-z0-9,;&]+', ' ', 'g') from s)
        ~ '(^|[^a-z0-9])e ?c ?c($|[^a-z0-9])'
      -- El rescate de una serie de iniciales solo vale si la entrada es ASCII (los espacios Unicode cuentan como espacio).
      or (select d ~ case when octet_length(translate(p, '              　', '               ')) = length(p)
                          then '(?<![a-z0-9])(?!e\.c\.c(?![a-z0-9]))(?!e\. +c\. +c(?![a-z0-9]))e[^a-z0-9,;&]*c[^a-z0-9,;&]*c(?![a-z0-9])|(?<! [a-z]\.)(?<![a-z0-9])e\.c\.c(?![a-z0-9])|(?<![a-z0-9])(?:(?<! [a-z]\. +)|(?<=[a-z]\. +[a-z]\. +))e\. +c\. +c(?![a-z0-9])'
                          else '(?<![a-z0-9])(?!e\.c\.c(?![a-z0-9]))(?!e\. +c\. +c(?![a-z0-9]))e[^a-z0-9,;&]*c[^a-z0-9,;&]*c(?![a-z0-9])|(?<![a-z0-9])e\.c\.c(?![a-z0-9])|(?<![a-z0-9])e\. +c\. +c(?![a-z0-9])' end from s)
  ) end
$$;

-- Nombres (colaboradores): de 1 a 160 caracteres, sin nulos.
create or replace function app_private.valid_names(p text[]) returns boolean
language sql immutable set search_path = '' as $$
  select p is not null and not exists (select 1 from unnest(p) x where x is null or length(btrim(x)) not between 1 and 160)
$$;

-- =====================================================================
-- 2. Entidades y pertenencia (§2.2, §2.3)
-- =====================================================================

-- Empresa cuyo cumplimiento se sigue. profiles.company_* (U2) son los datos de la cuenta que paga; la primera entidad se
-- crea con ellos y desde entonces son independientes. El país de establecimiento es obligatorio (§8, supuesto 16).
create table public.entities (
  id uuid primary key default gen_random_uuid(),
  -- RESTRICT: una cuenta con empresas no se borra sin el procedimiento de supresión (U10).
  billing_owner_id uuid not null references public.profiles (id) on delete restrict,
  legal_name text not null check (length(btrim(legal_name)) between 1 and 160),
  country_of_establishment text not null check (country_of_establishment ~ '^[A-Z]{2}$'),
  -- Normalizado como en U2: mayúsculas, sin espacios, puntos ni guiones. Dato declarado: validar en VIES antes de usarlo.
  vat_number text check (vat_number ~ '^[A-Z0-9]{2,20}$'),
  -- Respuestas del evaluador integral sin `establishment` (se deriva del país). La BD solo valida forma y tamaño; el
  -- servidor valida con answersInputFor("evaluador-obligaciones-ecommerce") al escribir Y al leer.
  compliance_profile jsonb not null default '{}'::jsonb
    check (jsonb_typeof(compliance_profile) = 'object' and pg_column_size(compliance_profile) <= 4096),
  profile_updated_at timestamptz,
  intra_eu_operations boolean,   -- null = sin confirmar
  intrastat_obliged boolean,     -- lo declara el cliente
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index entities_owner_idx on public.entities (billing_owner_id);
create trigger entities_updated before update on public.entities for each row execute function public.set_updated_at();

create table public.entity_members (
  entity_id uuid not null references public.entities (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'member', 'viewer')),
  invited_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (entity_id, user_id)
);
create unique index entity_members_one_owner on public.entity_members (entity_id) where role = 'owner';
create index entity_members_user_idx on public.entity_members (user_id);

-- §2.4 (primera parte): expediente de una entidad. Va aquí porque can_access_entity lo consulta.
alter table public.cases add column entity_id uuid references public.entities (id) on delete restrict;
create index cases_entity_idx on public.cases (entity_id) where entity_id is not null;

-- Funciones de pertenencia (CONTRATO §2.2). Diferencia con el boceto: sin is_admin() (no existe desde U2; el admin no
-- lee datos de clientes por RLS).
create or replace function app_private.entity_role(p_entity uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select m.role from public.entity_members m where m.entity_id = p_entity and m.user_id = auth.uid()
$$;

create or replace function app_private.can_access_entity(p_entity uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select app_private.entity_role(p_entity) is not null
      or (app_private.aal2() and app_private.staff_role() = 'professional' and exists (
            select 1 from public.cases c
             where c.entity_id = p_entity and c.assigned_to = auth.uid()
               and c.status not in ('closed', 'cancelled')))
$$;

create or replace function app_private.can_edit_entity(p_entity uuid) returns boolean   -- owner, admin, member
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(app_private.entity_role(p_entity) in ('owner', 'admin', 'member'), false)
$$;

create or replace function app_private.can_manage_entity(p_entity uuid) returns boolean -- owner, admin
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(app_private.entity_role(p_entity) in ('owner', 'admin'), false)
$$;

-- Conjuntos de entidades del usuario actual, para las POLÍTICAS: se evalúan una vez por consulta (InitPlan) con
-- `entity_id = any (array(select …))`, en lugar de una llamada SECURITY DEFINER por fila (coste lineal en el tamaño de
-- la tabla aunque el usuario no tenga filas: denegación de servicio barata). Las RPC siguen usando can_*_entity.
-- p_min_role: 'viewer' (cualquier miembro), 'member' (puede editar), 'admin' (owner o admin) u 'owner'.
create or replace function app_private.my_entity_ids(p_min_role text) returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select m.entity_id from public.entity_members m
   where m.user_id = auth.uid()
     and case p_min_role
           when 'viewer' then true
           when 'member' then m.role in ('owner', 'admin', 'member')
           when 'admin' then m.role in ('owner', 'admin')
           when 'owner' then m.role = 'owner'
           else false
         end
$$;

-- Lectura: miembros y profesional activo con aal2 y expediente abierto asignado a la entidad (igual que can_access_entity).
create or replace function app_private.my_accessible_entity_ids() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select m.entity_id from public.entity_members m where m.user_id = auth.uid()
  union
  select c.entity_id from public.cases c
   where c.entity_id is not null and c.assigned_to = auth.uid() and c.status not in ('closed', 'cancelled')
     and app_private.aal2() and app_private.staff_role() = 'professional'
$$;

-- Límites que dependen del plan (§2.7). STUB: null = sin límite (como con el cobro apagado). D3/U7 lo redefine con
-- `create or replace` (misma firma) para leer billing_config.enforce_limits y account_limits(owner). Claves: entities,
-- seats, storageMb, importsPerMonth (PlanLimits de §3.1). Los disparadores de esta migración ya lo consultan.
create or replace function app_private.plan_limit(p_owner uuid, p_key text) returns bigint
language sql stable security definer set search_path = public, pg_temp as $$
  select null::bigint where p_owner is not null and p_key is not null
$$;

-- =====================================================================
-- 3. Capacidades del despacho y encargos (§2.3; LEGAL-MATRIX §3.1, D-023, D-035)
-- =====================================================================
create table public.provider_capabilities (
  capability text primary key check (capability in ('fiscal_rep_es', 'epr_authorised_rep_es', 'gpsr_responsible_person')),
  confirmed boolean not null default false,
  insurance_confirmed_at timestamptz,
  -- Sin clave foránea: el dato sobrevive al borrado de la cuenta del admin (como admin_audit_log.admin_id).
  confirmed_by uuid,
  note text check (length(note) <= 500),
  updated_at timestamptz not null default now(),
  constraint cap_confirmed_needs_insurance check (not confirmed or (insurance_confirmed_at is not null and confirmed_by is not null))
);
insert into public.provider_capabilities (capability) values ('fiscal_rep_es'), ('epr_authorised_rep_es'), ('gpsr_responsible_person')
on conflict (capability) do nothing;

create table public.engagements (
  id uuid primary key default gen_random_uuid(),
  entity_id uuid not null references public.entities (id) on delete restrict,
  reference text not null unique check (reference ~ '^ECC-E-[0-9]{4}-[0-9]{4,6}$'),
  advisory_request_id uuid references public.advisory_requests (id) on delete set null,
  status text not null default 'draft'
    check (status in ('draft', 'sent', 'accepted', 'active', 'suspended', 'ended', 'declined', 'cancelled')),
  scopes text[] not null check (cardinality(scopes) between 1 and 20 and app_private.valid_engagement_scopes(scopes)),
  countries text[] not null default '{}' check (cardinality(countries) <= 30 and app_private.valid_countries(countries)),
  mode text not null check (mode in ('direct', 'collaborator', 'mixed')),
  collaborator_names text[] not null default '{}' check (cardinality(collaborator_names) <= 10 and app_private.valid_names(collaborator_names)),
  -- Gestión incluye Control para TODA la cuenta del propietario (D-057; app_private.account_has_app_engagement). Por
  -- defecto NO: un encargo puntual (p. ej. 'legal') no debe dar Control sin que el admin lo decida
  -- (admin_engagement_create exige el valor explícito).
  includes_app boolean not null default false,
  conflict_checked_at timestamptz,
  kyc_completed_at timestamptz,
  engagement_letter_signed_at timestamptz,
  mandate_signed_at timestamptz,
  accepted_at timestamptz,
  -- Miembro del personal que acepta (lo comprueba el disparador). Sin clave foránea, para que el borrado de su cuenta no
  -- se bloquee ni borre el rastro de quién aceptó el encargo.
  accepted_by uuid,
  starts_on date,
  ends_on date,
  recurring_fee_cents integer check (recurring_fee_cents between 0 and 10000000),
  recurring_unit text check (recurring_unit in ('month', 'quarter', 'year')),
  payment_link text check (payment_link ~ '^https://(buy|checkout)\.stripe\.com/[A-Za-z0-9_/=-]{1,200}$'),
  ended_at timestamptz,
  end_reason text check (end_reason in ('client', 'ecc_withdrawal', 'completed', 'non_payment', 'other')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint eng_acceptance check (status not in ('accepted', 'active', 'suspended', 'ended') or (
    conflict_checked_at is not null and kyc_completed_at is not null
    and engagement_letter_signed_at is not null and accepted_at is not null and accepted_by is not null)),
  constraint eng_collaborator_named check (mode = 'direct' or cardinality(collaborator_names) >= 1),
  constraint eng_dates check (ends_on is null or starts_on is null or ends_on >= starts_on),
  constraint eng_fee_unit check ((recurring_fee_cents is null) = (recurring_unit is null)),
  -- Una representación vigente (activa o suspendida) siempre tiene el mandato firmado: no se puede quitar después.
  constraint eng_rep_mandate check (status not in ('active', 'suspended') or mandate_signed_at is not null
    or not (scopes && array['fiscal-representation', 'epr-authorised-rep', 'gpsr-responsible-person']::text[]))
);
create index engagements_entity_idx on public.engagements (entity_id, status);
create index engagements_advisory_idx on public.engagements (advisory_request_id) where advisory_request_id is not null;
create index engagements_closed_idx on public.engagements (ended_at) where status in ('ended', 'declined', 'cancelled');
create trigger engagements_updated before update on public.engagements for each row execute function public.set_updated_at();

-- Representaciones (§3.3 CAPABILITY_BY_SCOPE): al pasar a 'active' exigen mandato firmado y la capacidad confirmada.
-- Quien acepta debe ser personal activo (admin o profesional).
create or replace function app_private.engagements_guard() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_scope text;
  v_cap text;
begin
  if new.accepted_by is not null and (tg_op = 'INSERT' or new.accepted_by is distinct from old.accepted_by) then
    if not exists (select 1 from public.staff s where s.user_id = new.accepted_by and s.active and s.role in ('admin', 'professional')) then
      raise exception 'engagement_acceptor_not_staff' using errcode = 'P0001';
    end if;
  end if;
  if new.status = 'active' and (tg_op = 'INSERT' or old.status is distinct from 'active' or new.scopes is distinct from old.scopes) then
    foreach v_scope in array new.scopes loop
      v_cap := case v_scope
                 when 'fiscal-representation' then 'fiscal_rep_es'
                 when 'epr-authorised-rep' then 'epr_authorised_rep_es'
                 when 'gpsr-responsible-person' then 'gpsr_responsible_person'
               end;
      if v_cap is not null then
        if new.mandate_signed_at is null then
          raise exception 'engagement_mandate_required' using errcode = 'P0001', hint = v_scope;
        end if;
        if not exists (select 1 from public.provider_capabilities c where c.capability = v_cap and c.confirmed) then
          raise exception 'engagement_capability_not_confirmed' using errcode = 'P0001', hint = v_cap;
        end if;
      end if;
    end loop;
  end if;
  -- Un encargo no se cierra mientras haya registros que digan que ECC los gestiona o representa con él: antes se
  -- devuelven al cliente con admin_registrations_hand_back (auditada).
  if tg_op = 'UPDATE' and new.status in ('ended', 'cancelled', 'declined') and old.status is distinct from new.status
     and exists (select 1 from public.country_registrations r
                  where r.engagement_id = new.id
                    and (r.managed_by in ('ecc', 'ecc_collaborator') or r.representative in ('ecc', 'ecc_collaborator'))) then
    raise exception 'engagement_has_ecc_registrations' using errcode = 'P0001';
  end if;
  -- El otro lado de country_registrations_guard: mientras un registro diga que ECC representa con este encargo, el
  -- encargo no pierde el alcance de esa representación ni el mandato (en ningún estado). Antes, hand_back.
  if tg_op = 'UPDATE'
     and (new.scopes is distinct from old.scopes or new.mandate_signed_at is distinct from old.mandate_signed_at)
     and exists (select 1 from public.country_registrations r
                  where r.engagement_id = new.id and r.representative = 'ecc'
                    and (new.mandate_signed_at is null
                         or not coalesce((case r.kind when 'vat' then 'fiscal-representation'
                                                      when 'epr' then 'epr-authorised-rep'
                                                      when 'gpsr_rp' then 'gpsr-responsible-person' end) = any (new.scopes), false))) then
    raise exception 'engagement_representation_in_use' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger engagements_guard before insert or update on public.engagements
  for each row execute function app_private.engagements_guard();

-- Regla 3 de §3.4 (contrato para D3): ¿tiene el propietario un encargo ACTIVO con la app incluida y vigente hoy (Madrid)
-- en cualquiera de sus entidades? Si es así, la cuenta entera sube a Control (D-057). Fechas nulas = sin límite.
create or replace function app_private.account_has_app_engagement(p_owner uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.engagements e join public.entities n on n.id = e.entity_id
     where n.billing_owner_id = p_owner and e.status = 'active' and e.includes_app
       and (e.starts_on is null or e.starts_on <= (now() at time zone 'Europe/Madrid')::date)
       and (e.ends_on is null or e.ends_on >= (now() at time zone 'Europe/Madrid')::date))
$$;

-- No se cambia el país de establecimiento con un encargo vigente (aceptado, activo o suspendido).
create or replace function app_private.entities_guard_update() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if new.country_of_establishment is distinct from old.country_of_establishment and exists (
       select 1 from public.engagements e where e.entity_id = new.id and e.status in ('accepted', 'active', 'suspended')) then
    raise exception 'entity_country_locked_by_engagement' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger entities_guard_update before update of country_of_establishment on public.entities
  for each row execute function app_private.entities_guard_update();

-- Límite de entidades por propietario: tope duro de 50 (abuso) y el del plan (stub), bajo bloqueo consultivo por
-- propietario. Cubre también un INSERT de muchas filas: el disparador BEFORE de cada fila ve las anteriores.
create or replace function app_private.entities_limits() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_n bigint;
  v_limit bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('entities:' || new.billing_owner_id::text, 7101));
  select count(*) into v_n from public.entities where billing_owner_id = new.billing_owner_id;
  if v_n >= 50 then
    raise exception 'hard_limit:entities' using errcode = 'P0001', hint = 'Como mucho 50 empresas por cuenta';
  end if;
  v_limit := app_private.plan_limit(new.billing_owner_id, 'entities');
  if v_limit is not null and v_n >= v_limit then
    raise exception 'plan_limit:entities' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger entities_limits before insert on public.entities
  for each row execute function app_private.entities_limits();

-- Miembros: el owner es el propietario de facturación; tope duro de 100 por entidad y plazas del plan (usuarios distintos
-- en las entidades del propietario; Fase 2) con el stub.
create or replace function app_private.entity_members_guard() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_owner uuid;
  v_n bigint;
  v_limit bigint;
begin
  select e.billing_owner_id into v_owner from public.entities e where e.id = new.entity_id;
  if new.role = 'owner' and new.user_id is distinct from v_owner then
    raise exception 'entity_owner_must_be_billing_owner' using errcode = 'P0001';
  end if;
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended('seats:' || v_owner::text, 7102));
    select count(*) into v_n from public.entity_members where entity_id = new.entity_id;
    if v_n >= 100 then
      raise exception 'hard_limit:entity_members' using errcode = 'P0001', hint = 'Como mucho 100 usuarios por empresa';
    end if;
    v_limit := app_private.plan_limit(v_owner, 'seats');
    if v_limit is not null and not exists (
         select 1 from public.entity_members m join public.entities e on e.id = m.entity_id
          where e.billing_owner_id = v_owner and m.user_id = new.user_id) then
      select count(distinct m.user_id) into v_n
        from public.entity_members m join public.entities e on e.id = m.entity_id
       where e.billing_owner_id = v_owner;
      if v_n >= v_limit then
        raise exception 'plan_limit:seats' using errcode = 'P0001';
      end if;
    end if;
  end if;
  return new;
end $$;
create trigger entity_members_guard before insert or update on public.entity_members
  for each row execute function app_private.entity_members_guard();

-- Tope duro genérico de filas por entidad (TG_ARGV[0]), bajo bloqueo consultivo por tabla y entidad.
create or replace function app_private.entity_row_cap() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_n bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended(tg_table_name || ':' || new.entity_id::text, 7100));
  execute format('select count(*) from public.%I where entity_id = $1', tg_table_name) into v_n using new.entity_id;
  if v_n >= tg_argv[0]::bigint then
    raise exception 'hard_limit:%', tg_table_name using errcode = 'P0001', hint = 'Como mucho ' || tg_argv[0] || ' por empresa';
  end if;
  return new;
end $$;

-- Referencias a filas de OTRA entidad: para cada par (columna, tabla) de TG_ARGV, si la columna tiene valor, la fila
-- referida debe ser de la misma entidad (evita enlazar un registro, encargo, expediente o importación ajenos).
create or replace function app_private.same_entity_refs() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_row jsonb := to_jsonb(new);
  v_ref text;
  v_entity uuid;
  i integer := 0;
begin
  while i < tg_nargs loop
    v_ref := v_row ->> tg_argv[i];
    if v_ref is not null then
      execute format('select entity_id from public.%I where id = $1', tg_argv[i + 1]) into v_entity using v_ref::uuid;
      if v_entity is distinct from (v_row ->> 'entity_id')::uuid then
        raise exception 'cross_entity_reference:%', tg_argv[i] using errcode = 'P0001';
      end if;
    end if;
    i := i + 2;
  end loop;
  return new;
end $$;

-- Autoría: en una escritura del cliente (hay auth.uid()), la columna TG_ARGV[0] es siempre el propio usuario; el
-- servidor (service_role, sin sub) puede fijarla.
create or replace function app_private.set_author() returns trigger
language plpgsql volatile set search_path = '' as $$
begin
  if auth.uid() is not null then
    new := jsonb_populate_record(new, jsonb_build_object(tg_argv[0], auth.uid()));
  end if;
  return new;
end $$;

-- =====================================================================
-- 4. Cambios en tablas de los cimientos (§2.4)
-- =====================================================================
alter table public.cases add column engagement_id uuid references public.engagements (id) on delete set null;
create index cases_engagement_idx on public.cases (engagement_id) where engagement_id is not null;

-- Un expediente de una entidad es de uno de sus miembros, y su encargo es de esa misma entidad. La pertenencia se mira al
-- crear o al cambiar entidad o cliente, no en cada cambio (una purga que pone engagement_id a null no debe fallar porque
-- el cliente ya no sea miembro).
create or replace function app_private.cases_domain_guard() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if new.entity_id is not null
     and (tg_op = 'INSERT' or new.entity_id is distinct from old.entity_id or new.client_id is distinct from old.client_id)
     and not exists (
       select 1 from public.entity_members m where m.entity_id = new.entity_id and m.user_id = new.client_id) then
    raise exception 'case_client_not_member' using errcode = 'P0001';
  end if;
  if new.engagement_id is not null and not exists (
       select 1 from public.engagements e where e.id = new.engagement_id and e.entity_id is not distinct from new.entity_id) then
    raise exception 'cross_entity_reference:engagement_id' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger cases_domain_guard before insert or update of entity_id, engagement_id, client_id on public.cases
  for each row execute function app_private.cases_domain_guard();

drop policy cases_select on public.cases;
create policy cases_select on public.cases for select to authenticated
  using (client_id = auth.uid()
      or (assigned_to = auth.uid() and app_private.is_assigned_staff(id))
      or entity_id = any (array(select app_private.my_entity_ids('admin'))));
drop policy cases_insert_client on public.cases;
create policy cases_insert_client on public.cases for insert to authenticated
  with check (client_id = auth.uid() and status = 'requested' and assigned_to is null and engagement_id is null
              and (entity_id is null or entity_id = any (array(select app_private.my_entity_ids('member')))));

-- open_client_case pasa a ser por entidad (drop y create; la firma de tres argumentos desaparece). SECURITY INVOKER:
-- se aplican RLS (también mfa_required), los GRANT por columna, el límite diario y la pertenencia.
drop function public.open_client_case(text, text, text);
create function public.open_client_case(p_entity uuid, p_service_id text, p_title text, p_body text) returns uuid
language plpgsql volatile security invoker set search_path = public, pg_temp as $$
declare
  v_case uuid;
begin
  if auth.uid() is null or not app_private.not_anonymous() then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if p_entity is null or not app_private.can_edit_entity(p_entity) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  insert into public.cases (client_id, entity_id, service_id, title) values (auth.uid(), p_entity, p_service_id, p_title) returning id into v_case;
  insert into public.case_messages (case_id, author_id, body) values (v_case, auth.uid(), p_body);
  return v_case;
end $$;

-- Correos del dominio (D6, D8, D9, D10). Fase 2: entity_invite.
alter table public.email_log drop constraint email_log_kind_check;
alter table public.email_log add constraint email_log_kind_check check (kind in (
  'welcome', 'login_alert', 'password_changed', 'mfa_enabled', 'mfa_disabled', 'auth_signup', 'auth_recovery',
  'deadline_reminder', 'document_expiry', 'service_payment_received', 'service_payment_refunded'
));

-- Métricas de uso: lista cerrada (resuelve el TODO de U2). sales_imports se cuenta por PROPIETARIO de facturación y no se
-- devuelve al borrar una importación. U7 añade las suyas con otra migración.
alter table public.usage_counters drop constraint usage_counters_metric_check;
alter table public.usage_counters add constraint usage_counters_metric_check check (metric in ('sales_imports'));

-- =====================================================================
-- 5. Países y registros, plazos y recordatorios (§2.3)
-- =====================================================================
create table public.country_registrations (
  id uuid primary key default gen_random_uuid(),
  entity_id uuid not null references public.entities (id) on delete cascade,
  country text not null check (country ~ '^[A-Z]{2}$'),   -- OSS/IOSS: Estado de identificación; gpsr_rp: Estado del operador
  kind text not null check (kind in ('vat', 'oss_union', 'oss_non_union', 'ioss', 'eori', 'epr', 'gpsr_rp')),
  stream text check (stream in ('packaging', 'weee', 'batteries', 'textiles', 'other')),
  identifier text check (length(identifier) between 1 and 64),
  status text not null default 'planned'
    check (status in ('planned', 'requested', 'in_progress', 'granted', 'suspended', 'deregistered', 'not_required')),
  not_required_reason text check (length(not_required_reason) between 1 and 300),
  requested_on date,
  granted_on date,
  valid_until date,
  deregistered_on date,
  managed_by text not null default 'client' check (managed_by in ('client', 'third_party', 'ecc', 'ecc_collaborator')),
  managed_by_name text check (length(managed_by_name) between 1 and 120 and length(btrim(managed_by_name)) >= 1),
  representative text not null default 'none' check (representative in ('none', 'ecc', 'ecc_collaborator', 'third_party')),
  representative_name text check (length(representative_name) between 1 and 160 and length(btrim(representative_name)) >= 1),
  engagement_id uuid references public.engagements (id) on delete restrict,
  notes text check (length(notes) <= 1000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reg_stream_only_epr check ((kind = 'epr') = (stream is not null)),
  -- «Presenta ECC» directamente solo en España (COMPETITIVE-FEATURES §4.4); fuera, mediante colaborador nombrado.
  constraint reg_ecc_direct_only_es check (managed_by <> 'ecc' or country = 'ES'),
  constraint reg_named check ((managed_by not in ('third_party', 'ecc_collaborator') or managed_by_name is not null)
                          and (representative not in ('third_party', 'ecc_collaborator') or representative_name is not null)),
  constraint reg_ecc_needs_engagement check (engagement_id is not null
    or (managed_by not in ('ecc', 'ecc_collaborator') and representative not in ('ecc', 'ecc_collaborator'))),
  constraint reg_no_ioss_intermediary check (not (kind = 'ioss' and representative = 'ecc')),                              -- D-029, LM 3b
  constraint reg_no_direct_weee_batt_rep check (not (kind = 'epr' and stream in ('weee', 'batteries') and representative = 'ecc')), -- LM 5-6, D-048
  constraint reg_ecc_rep_scope check (representative <> 'ecc' or (country = 'ES' and kind in ('vat', 'epr', 'gpsr_rp'))),
  -- EPR: ECC solo representa en envases (D-029); textil, RAEE, pilas u otros, no.
  constraint reg_ecc_epr_rep_packaging check (not (kind = 'epr' and representative = 'ecc') or stream = 'packaging'),
  -- Un tercero no puede llevar el nombre del despacho (ECC, PRAETORIA): «lo gestiona ECC» solo con los valores 'ecc*'.
  constraint reg_names_not_ecc check (not app_private.is_reserved_provider_name(managed_by_name)
                                      and not app_private.is_reserved_provider_name(representative_name)),
  -- Nombres de una línea: sin caracteres de control (C0, DEL, U+0085), separadores de línea o párrafo (U+2028/9) ni
  -- caracteres por defecto ignorables (invisibles), salvo ZWNJ y ZWJ (U+200C/D), que necesitan el persa y las escrituras
  -- índicas y que is_reserved_provider_name ya quita. Defensa en profundidad para la regla de iniciales.
  constraint reg_names_single_line check (managed_by_name !~ '[\x01-\x1F\x7F\u0085  ­͏؜ᅟᅠ឴឵᠋-᠏​‎‏‪-‮⁠-⁯ㅤ︀-️﻿ﾠ￰-￸\U0001BCA0-\U0001BCA3\U0001D173-\U0001D17A\U000E0000-\U000E0FFF]'
                                          and representative_name !~ '[\x01-\x1F\x7F\u0085  ­͏؜ᅟᅠ឴឵᠋-᠏​‎‏‪-‮⁠-⁯ㅤ︀-️﻿ﾠ￰-￸\U0001BCA0-\U0001BCA3\U0001D173-\U0001D17A\U000E0000-\U000E0FFF]'),
  constraint reg_not_required_reason check (status <> 'not_required' or not_required_reason is not null),
  constraint reg_dates check (granted_on is null or requested_on is null or granted_on >= requested_on),
  constraint reg_unique unique nulls not distinct (entity_id, country, kind, stream)
);
create index country_registrations_engagement_idx on public.country_registrations (engagement_id) where engagement_id is not null;
create index country_registrations_valid_until_idx on public.country_registrations (valid_until) where valid_until is not null;
create trigger country_registrations_updated before update on public.country_registrations for each row execute function public.set_updated_at();
create trigger country_registrations_author before insert on public.country_registrations
  for each row execute function app_private.set_author('created_by');
create trigger country_registrations_cap before insert on public.country_registrations
  for each row execute function app_private.entity_row_cap('200');

-- El encargo es de la misma entidad; si alguna columna pasa a ECC, el encargo está activo; representative = 'ecc' exige la
-- capacidad confirmada (vat → fiscal_rep_es, epr → epr_authorised_rep_es, gpsr_rp → gpsr_responsible_person).
create or replace function app_private.country_registrations_guard() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_eng_entity uuid;
  v_eng_status text;
  v_eng_scopes text[];
  v_eng_mandate timestamptz;
  v_cap text;
  v_scope text;
begin
  if new.engagement_id is not null then
    -- FOR SHARE: un cambio concurrente del encargo (alcances, mandato, cierre; engagements_guard mira los registros)
    -- espera a esta transacción, y esta lee la última versión si el encargo se estaba cambiando (garantía de READ
    -- COMMITTED, el nivel por defecto de Supabase y de PostgREST; con REPEATABLE READ o SERIALIZABLE el conflicto acaba
    -- en error de serialización, que la aplicación tendría que reintentar).
    select e.entity_id, e.status, e.scopes, e.mandate_signed_at into v_eng_entity, v_eng_status, v_eng_scopes, v_eng_mandate
      from public.engagements e where e.id = new.engagement_id for share;
    if v_eng_entity is distinct from new.entity_id then
      raise exception 'cross_entity_reference:engagement_id' using errcode = 'P0001';
    end if;
  end if;
  -- Sin encargo lo rechaza el check reg_ecc_needs_engagement.
  if new.engagement_id is not null
     and (new.managed_by in ('ecc', 'ecc_collaborator') or new.representative in ('ecc', 'ecc_collaborator'))
     and (tg_op = 'INSERT' or new.managed_by is distinct from old.managed_by or new.representative is distinct from old.representative
          or new.engagement_id is distinct from old.engagement_id) then
    if v_eng_status is distinct from 'active' then
      raise exception 'registration_engagement_not_active' using errcode = 'P0001';
    end if;
  end if;
  if new.representative = 'ecc'
     and (tg_op = 'INSERT' or old.representative is distinct from 'ecc' or new.kind is distinct from old.kind) then
    -- Otros tipos (ioss, oss, eori…) no admiten representación de ECC: los rechazan reg_ecc_rep_scope y
    -- reg_no_ioss_intermediary, con su propio nombre.
    v_cap := case new.kind when 'vat' then 'fiscal_rep_es' when 'epr' then 'epr_authorised_rep_es' when 'gpsr_rp' then 'gpsr_responsible_person' end;
    if v_cap is not null and not exists (select 1 from public.provider_capabilities c where c.capability = v_cap and c.confirmed) then
      raise exception 'registration_capability_not_confirmed' using errcode = 'P0001', hint = v_cap;
    end if;
  end if;
  -- La representación por ECC exige que el encargo la incluya (alcance correspondiente) y el mandato firmado.
  if new.representative = 'ecc' and new.engagement_id is not null
     and (tg_op = 'INSERT' or old.representative is distinct from 'ecc' or new.kind is distinct from old.kind
          or new.engagement_id is distinct from old.engagement_id) then
    v_scope := case new.kind when 'vat' then 'fiscal-representation' when 'epr' then 'epr-authorised-rep'
                             when 'gpsr_rp' then 'gpsr-responsible-person' end;
    if v_scope is not null and not (v_scope = any (coalesce(v_eng_scopes, '{}'))) then
      raise exception 'registration_engagement_scope_missing' using errcode = 'P0001', hint = v_scope;
    end if;
    if v_scope is not null and v_eng_mandate is null then
      raise exception 'registration_mandate_required' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger country_registrations_guard before insert or update on public.country_registrations
  for each row execute function app_private.country_registrations_guard();

-- Marcas de plazos del calendario (las claves de Deadline.key de calendar.ts son contrato, §0 punto 3).
create table public.deadline_marks (
  entity_id uuid not null references public.entities (id) on delete cascade,
  deadline_key text not null check (deadline_key ~ '^(303|349|oss|ioss|intrastat|390)-[0-9]{4}(-[0-9]{1,2})?$'),
  state text not null check (state in ('filed', 'not_applicable')),
  calendar_version text not null check (calendar_version ~ '^[0-9]{4}\.[0-9]{2}-c[0-9]+$'),
  marked_by uuid references public.profiles (id) on delete set null,
  marked_by_staff boolean not null default false,
  marked_at timestamptz not null default now(),
  primary key (entity_id, deadline_key)
);
create trigger deadline_marks_author before insert on public.deadline_marks
  for each row execute function app_private.set_author('marked_by');
create trigger deadline_marks_cap before insert on public.deadline_marks
  for each row execute function app_private.entity_row_cap('2000');

create table public.custom_deadlines (
  id uuid primary key default gen_random_uuid(),
  entity_id uuid not null references public.entities (id) on delete cascade,
  due_on date not null,
  title text not null check (length(btrim(title)) between 1 and 120),
  country text check (country ~ '^[A-Z]{2}$'),
  registration_id uuid references public.country_registrations (id) on delete set null,
  done_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index custom_deadlines_entity_idx on public.custom_deadlines (entity_id, due_on);
create index custom_deadlines_registration_idx on public.custom_deadlines (registration_id) where registration_id is not null;
create trigger custom_deadlines_updated before update on public.custom_deadlines for each row execute function public.set_updated_at();
create trigger custom_deadlines_author before insert on public.custom_deadlines
  for each row execute function app_private.set_author('created_by');
create trigger custom_deadlines_cap before insert on public.custom_deadlines
  for each row execute function app_private.entity_row_cap('200');
create trigger custom_deadlines_refs before insert or update of registration_id, entity_id on public.custom_deadlines
  for each row execute function app_private.same_entity_refs('registration_id', 'country_registrations');

-- =====================================================================
-- 6. Ventas y umbral OSS (§2.3, §5): manual y CSV genérico. Sin el archivo ni datos de compradores.
-- =====================================================================
create table public.sales_imports (
  id uuid primary key default gen_random_uuid(),
  entity_id uuid not null references public.entities (id) on delete cascade,
  source text not null check (source in ('csv_generic', 'amazon_vtr', 'shopify_orders')),
  parser_version text not null check (parser_version ~ '^[a-z0-9._-]{1,32}$'),
  file_sha256 text not null check (file_sha256 ~ '^[0-9a-f]{64}$'),
  file_bytes integer not null check (file_bytes between 1 and 104857600),
  periods text[] not null check (cardinality(periods) between 1 and 36),    -- 'AAAA-MM'
  rows_read integer not null check (rows_read >= 0),
  rows_used integer not null check (rows_used >= 0),
  skipped jsonb not null default '{}'::jsonb check (jsonb_typeof(skipped) = 'object' and pg_column_size(skipped) <= 2048),
  status text not null default 'completed' check (status in ('completed', 'superseded')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (entity_id, file_sha256)
);
create trigger sales_imports_cap before insert on public.sales_imports
  for each row execute function app_private.entity_row_cap('1000');

create table public.oss_sales (
  id uuid primary key default gen_random_uuid(),
  entity_id uuid not null references public.entities (id) on delete cascade,
  year smallint not null check (year between 2021 and 2100),
  month smallint check (month between 1 and 12),        -- null = total anual introducido a mano
  destination_country text not null check (destination_country ~ '^[A-Z]{2}$'),
  net_amount_cents bigint not null check (net_amount_cents between 0 and 100000000000),
  source text not null default 'manual' check (source in ('manual', 'csv_generic')),
  import_id uuid references public.sales_imports (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint oss_import_link check ((source = 'manual') = (import_id is null)),
  constraint oss_sales_unique unique nulls not distinct (entity_id, year, month, destination_country, source)
);
create index oss_sales_import_idx on public.oss_sales (import_id) where import_id is not null;
create trigger oss_sales_updated before update on public.oss_sales for each row execute function public.set_updated_at();
create trigger oss_sales_author before insert on public.oss_sales
  for each row execute function app_private.set_author('created_by');
create trigger oss_sales_cap before insert on public.oss_sales
  for each row execute function app_private.entity_row_cap('5000');
create trigger oss_sales_refs before insert or update of import_id, entity_id on public.oss_sales
  for each row execute function app_private.same_entity_refs('import_id', 'sales_imports');

-- Importación atómica (solo servidor, §5.1): una importación en curso por entidad; misma huella = 'duplicate'; cupo
-- mensual por PROPIETARIO (usage_counters 'sales_imports', mes de Madrid; borrar una importación no devuelve cupo; el
-- límite lo da app_private.plan_limit). Sustituye los agregados de la misma fuente en los meses cubiertos y marca como
-- 'superseded' las importaciones anteriores cuyos meses quedan todos cubiertos. p_rows: [{year, month,
-- destination_country, net_amount_cents}] ya agregados por el servidor (se vuelven a sumar por clave). Fase 1: solo
-- csv_generic.
create or replace function public.sales_import_commit(
  p_entity uuid,
  p_user uuid,
  p_source text,
  p_parser_version text,
  p_file_sha256 text,
  p_file_bytes integer,
  p_periods text[],
  p_rows_read integer,
  p_rows_used integer,
  p_skipped jsonb,
  p_rows jsonb
) returns table (import_id uuid, outcome text)
language plpgsql volatile security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_owner uuid;
  v_id uuid;
  v_period text := to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM');
  v_limit bigint;
  v_used bigint;
begin
  perform app_private.require_service_role();
  if p_source is distinct from 'csv_generic' then
    raise exception 'sales_import_source_not_supported' using errcode = '22023';
  end if;
  if p_user is null or not exists (
       select 1 from public.entity_members m where m.entity_id = p_entity and m.user_id = p_user and m.role in ('owner', 'admin', 'member')) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if p_periods is null or cardinality(p_periods) not between 1 and 36
     or cardinality(p_periods) <> (select count(distinct x) from unnest(p_periods) x)
     or exists (select 1 from unnest(p_periods) x where x is null or x !~ '^20[2-9][0-9]-(0[1-9]|1[0-2])$') then
    raise exception 'sales_import_invalid_periods' using errcode = '22023';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then
    raise exception 'sales_import_invalid_rows' using errcode = '22023';
  end if;
  if exists (
       select 1 from jsonb_to_recordset(p_rows) r(year integer, month integer, destination_country text, net_amount_cents bigint)
        where r.year is null or r.month is null
           or not (to_char(r.year, 'FM0000') || '-' || lpad(r.month::text, 2, '0') = any (p_periods))) then
    raise exception 'sales_import_row_outside_periods' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('sales_import:' || p_entity::text, 7110));
  select s.id into v_id from public.sales_imports s where s.entity_id = p_entity and s.file_sha256 = p_file_sha256;
  if found then
    return query select v_id, 'duplicate'::text;
    return;
  end if;

  select e.billing_owner_id into v_owner from public.entities e where e.id = p_entity;
  perform pg_advisory_xact_lock(hashtextextended('usage:' || v_owner::text, 7111));
  v_limit := app_private.plan_limit(v_owner, 'importsPerMonth');
  select coalesce((select u.value from public.usage_counters u where u.user_id = v_owner and u.period = v_period and u.metric = 'sales_imports'), 0)
    into v_used;
  if v_limit is not null and v_used >= v_limit then
    raise exception 'plan_limit:importsPerMonth' using errcode = 'P0001';
  end if;
  insert into public.usage_counters (user_id, period, metric, value) values (v_owner, v_period, 'sales_imports', 1)
  on conflict (user_id, period, metric) do update set value = public.usage_counters.value + 1;

  delete from public.oss_sales o
   where o.entity_id = p_entity and o.source = p_source and o.month is not null
     and (to_char(o.year, 'FM0000') || '-' || lpad(o.month::text, 2, '0')) = any (p_periods);

  insert into public.sales_imports (entity_id, source, parser_version, file_sha256, file_bytes, periods, rows_read, rows_used, skipped, created_by)
  values (p_entity, p_source, p_parser_version, p_file_sha256, p_file_bytes, p_periods, p_rows_read, p_rows_used, coalesce(p_skipped, '{}'::jsonb), p_user)
  returning id into v_id;

  update public.sales_imports s set status = 'superseded'
   where s.entity_id = p_entity and s.source = p_source and s.id <> v_id and s.status = 'completed' and s.periods <@ p_periods;

  insert into public.oss_sales (entity_id, year, month, destination_country, net_amount_cents, source, import_id, created_by)
  select p_entity, r.year::smallint, r.month::smallint, r.destination_country, sum(r.net_amount_cents), p_source, v_id, p_user
    from jsonb_to_recordset(p_rows) r(year integer, month integer, destination_country text, net_amount_cents bigint)
   group by r.year, r.month, r.destination_country;

  return query select v_id, 'created'::text;
end $$;

-- =====================================================================
-- 7. Documentos (§2.3, §2.6): de la entidad, subidos y borrados solo por el servidor tras comprobar los bytes.
-- =====================================================================
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  entity_id uuid not null references public.entities (id) on delete restrict,
  -- Ruta en el bucket entity-documents: <entity_id>/<uuid>.<ext> (contrato; mover objetos después es caro).
  storage_path text not null unique
    check (storage_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|png|webp)$'),
  title text not null check (length(btrim(title)) between 1 and 160),
  -- Sin 'kyc' en Fase 1 (D-057: KYC fuera de la app; no se suben documentos de identidad).
  category text not null check (category in ('registration_certificate', 'vat_certificate', 'tax_residence_certificate',
    'power_of_attorney', 'mandate', 'engagement_letter', 'filing_receipt', 'payment_receipt', 'authority_letter',
    'product_technical', 'declaration_of_conformity', 'contract', 'other')),
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  country text check (country ~ '^[A-Z]{2}$'),
  registration_id uuid references public.country_registrations (id) on delete set null,
  -- RESTRICT: con engagement_id a null, un documento reservado a owner y admin (documents_select) pasaría a verlo
  -- cualquier miembro. El encargo no se borra mientras tenga documentos (también la purga, engagements_purge).
  engagement_id uuid references public.engagements (id) on delete restrict,
  case_id uuid references public.cases (id) on delete set null,
  issued_on date,
  expires_on date,
  uploaded_by uuid references public.profiles (id) on delete set null,
  uploaded_by_staff boolean not null default false,
  evidence boolean not null default false,      -- lo fija el servidor
  retain_until date,                            -- conservación legal de lo probatorio (fin del encargo + 6 años, a verificar)
  verified_at timestamptz not null,             -- comprobado por bytes en el servidor
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (entity_id, sha256),
  constraint doc_path_in_entity check (storage_path like entity_id::text || '/%'),
  constraint doc_dates check (expires_on is null or issued_on is null or expires_on >= issued_on)
);
create index documents_expires_idx on public.documents (expires_on) where expires_on is not null;
create index documents_registration_idx on public.documents (registration_id) where registration_id is not null;
create index documents_engagement_idx on public.documents (engagement_id) where engagement_id is not null;
create index documents_case_idx on public.documents (case_id) where case_id is not null;
create trigger documents_updated before update on public.documents for each row execute function public.set_updated_at();
create trigger documents_refs before insert or update of registration_id, engagement_id, case_id, entity_id on public.documents
  for each row execute function app_private.same_entity_refs('registration_id', 'country_registrations', 'engagement_id', 'engagements', 'case_id', 'cases');

-- Topes de documentos, bajo un bloqueo consultivo por propietario: 2.000 por entidad y 10 GB por propietario (duros,
-- valen aunque el cobro esté apagado) y el almacenamiento del plan (stub, en MB), sumando size_bytes de las entidades
-- del propietario.
create or replace function app_private.documents_limits() returns trigger
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_owner uuid;
  v_n bigint;
  v_limit bigint;
  v_bytes bigint;
begin
  select e.billing_owner_id into v_owner from public.entities e where e.id = new.entity_id;
  perform pg_advisory_xact_lock(hashtextextended('documents:' || v_owner::text, 7103));
  select count(*) into v_n from public.documents where entity_id = new.entity_id;
  if v_n >= 2000 then
    raise exception 'hard_limit:documents' using errcode = 'P0001', hint = 'Como mucho 2.000 documentos por empresa';
  end if;
  select coalesce(sum(d.size_bytes), 0) into v_bytes
    from public.documents d join public.entities e on e.id = d.entity_id
   where e.billing_owner_id = v_owner;
  if v_bytes + new.size_bytes > 10737418240 then
    raise exception 'hard_limit:storage' using errcode = 'P0001', hint = 'Como mucho 10 GB por cuenta';
  end if;
  v_limit := app_private.plan_limit(v_owner, 'storageMb');
  if v_limit is not null and v_bytes + new.size_bytes > v_limit * 1048576 then
    raise exception 'plan_limit:storageMb' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger documents_limits before insert on public.documents
  for each row execute function app_private.documents_limits();

-- Lo probatorio no se borra antes de retain_until (ni sin fecha fijada), tampoco con service_role.
create or replace function app_private.documents_retention_hold() returns trigger
language plpgsql volatile set search_path = '' as $$
begin
  if old.evidence and (old.retain_until is null or old.retain_until >= current_date) then
    raise exception 'document_retention_hold' using errcode = 'P0001';
  end if;
  return old;
end $$;
create trigger documents_retention_hold before delete on public.documents
  for each row execute function app_private.documents_retention_hold();

-- Y no se desarma en dos pasos: evidence no pasa de true a false ni retain_until se adelanta (o se vacía) salvo con
-- admin_document_retention_set, que deja rastro. Esa función activa app_private.retention_override solo dentro de su
-- transacción; PostgREST no expone set_config, así que ni el cliente ni el servidor la fijan por otra vía.
create or replace function app_private.documents_retention_lock() returns trigger
language plpgsql volatile set search_path = '' as $$
begin
  if coalesce(current_setting('app_private.retention_override', true), '') <> 'on' then
    if old.evidence and not new.evidence then
      raise exception 'document_evidence_locked' using errcode = 'P0001';
    end if;
    if old.retain_until is not null and (new.retain_until is null or new.retain_until < old.retain_until) then
      raise exception 'document_retention_locked' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger documents_retention_lock before update of evidence, retain_until on public.documents
  for each row execute function app_private.documents_retention_lock();

-- Bucket privado (§2.6): 10 MB y PDF, JPEG, PNG o WebP. Si ya existía uno con ese id (creado a mano en el panel, quizá
-- público), se fuerza a privado y con estos límites: un bucket público sirve sus objetos por URL sin pasar por la RLS.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('entity-documents', 'entity-documents', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Lectura: un objeto se ve si su fila de documents se ve (la subconsulta aplica la RLS de documents, también los
-- documentos reservados a owner y admin, y documents.storage_path siempre está dentro de su entidad). Objetos sin fila
-- (huérfanos o rutas raras): nadie desde el cliente. Coste: una búsqueda por objeto en el índice único de
-- documents.storage_path (documents_storage_path_key), con la RLS de documents en InitPlans que se calculan una vez por
-- consulta; nada de SECURITY DEFINER por fila. NO usar `name = any (array(select …))`: compara cada objeto con el array
-- entero de rutas visibles (O(objetos × documentos): 20.000 documentos, segundos por listado).
create policy entity_documents_select on storage.objects for select to authenticated
  using (bucket_id = 'entity-documents'
         and exists (select 1 from public.documents d where d.storage_path = objects.name));
create policy entity_documents_mfa_required on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'entity-documents' or ((select app_private.mfa_ok()) and (select app_private.not_anonymous())))
  with check (bucket_id <> 'entity-documents' or ((select app_private.mfa_ok()) and (select app_private.not_anonymous())));
-- Sin INSERT, UPDATE ni DELETE del cliente en este bucket, aunque otra migración añada después una política permisiva
-- genérica (p. ej. «cada usuario en su carpeta») sin filtrar por bucket: sube y borra solo el servidor (service_role).
create policy entity_documents_no_client_insert on storage.objects as restrictive for insert to anon, authenticated
  with check (bucket_id <> 'entity-documents');
create policy entity_documents_no_client_update on storage.objects as restrictive for update to anon, authenticated
  using (bucket_id <> 'entity-documents') with check (bucket_id <> 'entity-documents');
create policy entity_documents_no_client_delete on storage.objects as restrictive for delete to anon, authenticated
  using (bucket_id <> 'entity-documents');
-- Y la lectura, igual: aunque otra migración añada una política permisiva de SELECT sin filtrar por bucket (p. ej.
-- `using (true)` o «cada usuario en su carpeta»), en este bucket solo se ve lo que entity_documents_select deja ver.
create policy entity_documents_no_anon_select on storage.objects as restrictive for select to anon
  using (bucket_id <> 'entity-documents');
create policy entity_documents_select_guard on storage.objects as restrictive for select to authenticated
  using (bucket_id <> 'entity-documents'
         or exists (select 1 from public.documents d where d.storage_path = objects.name));

-- =====================================================================
-- 8. Cobro de servicios de precio cerrado (D-045, D-057): el pago no activa el servicio.
-- =====================================================================
create table public.service_payments (
  id uuid primary key default gen_random_uuid(),
  entity_id uuid references public.entities (id) on delete set null,
  payer_id uuid references public.profiles (id) on delete set null,
  item_id text not null check (item_id ~ '^[a-z0-9-]{1,60}$'),
  price_ref text not null check (price_ref ~ '^[A-Za-z0-9._#:@-]{1,80}$'),
  quantity smallint not null default 1 check (quantity between 1 and 20),
  amount_cents integer not null check (amount_cents > 0),                  -- sin IVA
  tax_cents integer check (tax_cents >= 0),
  currency text not null default 'eur' check (currency = 'eur'),
  status text not null default 'pending' check (status in ('pending', 'paid', 'refund_pending', 'refunded', 'expired', 'failed')),
  acceptance text not null default 'pending' check (acceptance in ('pending', 'accepted', 'declined')),
  stripe_checkout_session_id text unique check (length(stripe_checkout_session_id) <= 255),
  stripe_payment_intent_id text unique check (length(stripe_payment_intent_id) <= 255),
  stripe_refund_id text check (length(stripe_refund_id) <= 255),
  case_id uuid references public.cases (id) on delete set null,
  engagement_id uuid references public.engagements (id) on delete set null,
  paid_at timestamptz,
  decided_at timestamptz,
  refunded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sp_declined_means_refund check (acceptance <> 'declined' or status in ('refund_pending', 'refunded')),
  constraint sp_accept_only_paid check (acceptance = 'pending' or status in ('paid', 'refund_pending', 'refunded')),
  constraint sp_paid_at check (status not in ('paid', 'refund_pending', 'refunded') or paid_at is not null),
  constraint sp_refunded_at check (status <> 'refunded' or refunded_at is not null)
);
create index service_payments_entity_idx on public.service_payments (entity_id, created_at desc) where entity_id is not null;
create index service_payments_payer_idx on public.service_payments (payer_id) where payer_id is not null;
create index service_payments_case_idx on public.service_payments (case_id) where case_id is not null;
create index service_payments_engagement_idx on public.service_payments (engagement_id) where engagement_id is not null;
create index service_payments_created_idx on public.service_payments (created_at);
create trigger service_payments_updated before update on public.service_payments for each row execute function public.set_updated_at();
create trigger service_payments_refs before insert or update of case_id, engagement_id, entity_id on public.service_payments
  for each row execute function app_private.same_entity_refs('engagement_id', 'engagements', 'case_id', 'cases');

-- Solo transiciones permitidas (cualquier camino del servidor): cobro pending → paid | expired | failed; paid →
-- refund_pending | refunded; refund_pending → refunded | paid (devolución fallida). Aceptación: pending → accepted |
-- declined. Lo cobrado (artículo, precio, cantidad, importe, moneda) no cambia una vez fuera de 'pending'.
create or replace function app_private.service_payments_transition() returns trigger
language plpgsql volatile set search_path = '' as $$
begin
  if new.status is distinct from old.status and not (
       (old.status = 'pending' and new.status in ('paid', 'expired', 'failed'))
    or (old.status = 'paid' and new.status in ('refund_pending', 'refunded'))
    or (old.status = 'refund_pending' and new.status in ('refunded', 'paid'))) then
    raise exception 'service_payment_transition_invalid' using errcode = 'P0001', hint = old.status || ' -> ' || new.status;
  end if;
  if new.acceptance is distinct from old.acceptance and not (old.acceptance = 'pending' and new.acceptance in ('accepted', 'declined')) then
    raise exception 'service_payment_acceptance_invalid' using errcode = 'P0001', hint = old.acceptance || ' -> ' || new.acceptance;
  end if;
  if old.status <> 'pending' and (new.item_id, new.price_ref, new.quantity, new.amount_cents, new.currency)
       is distinct from (old.item_id, old.price_ref, old.quantity, old.amount_cents, old.currency) then
    raise exception 'service_payment_immutable' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger service_payments_transition before update on public.service_payments
  for each row execute function app_private.service_payments_transition();

-- =====================================================================
-- 9. Preferencias de avisos (D10, opcional en Fase 1): por miembro y entidad. La clave foránea a entity_members borra las
-- preferencias al dejar de ser miembro.
-- =====================================================================
create table public.deadline_alert_prefs (
  entity_id uuid not null,
  user_id uuid not null,
  topic text not null check (topic in ('303', '349', 'oss', 'ioss', 'intrastat', '390', 'custom', 'document_expiry', 'registration_expiry')),
  days_before smallint not null check (days_before between 0 and 60),
  primary key (entity_id, user_id, topic),
  foreign key (entity_id, user_id) references public.entity_members (entity_id, user_id) on delete cascade
);
create index deadline_alert_prefs_user_idx on public.deadline_alert_prefs (user_id);

-- =====================================================================
-- 10. RPC del cliente
-- =====================================================================

-- Alta de una empresa con su fila owner en la misma transacción (§2.2). Exige sesión no anónima, MFA si hay factor y la
-- política de privacidad aceptada. Normaliza el país y el NIF-IVA como U2. Los límites los aplica el disparador.
create or replace function public.create_entity(p_legal_name text, p_country text, p_vat_number text) returns uuid
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null or not app_private.not_anonymous() or not app_private.mfa_ok() then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles p where p.id = v_uid and p.privacy_accepted_at is not null) then
    raise exception 'privacy_not_accepted' using errcode = '42501';
  end if;
  insert into public.entities (billing_owner_id, legal_name, country_of_establishment, vat_number)
  values (v_uid, btrim(coalesce(p_legal_name, '')), upper(btrim(coalesce(p_country, ''))),
          nullif(upper(regexp_replace(coalesce(p_vat_number, ''), '[[:space:].-]', '', 'g')), ''))
  returning id into v_id;
  insert into public.entity_members (entity_id, user_id, role) values (v_id, v_uid, 'owner');
  return v_id;
end $$;

-- Borrado de una empresa por su owner (§2.5): sin encargos, pagos, expedientes ni documentos (los documentos se borran
-- antes por la ruta del servidor, que quita también el objeto del bucket). En cascada: miembros, registros, marcas,
-- recordatorios, ventas e importaciones.
create or replace function public.delete_entity(p_entity uuid) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not app_private.not_anonymous() or not app_private.mfa_ok()
     or app_private.entity_role(p_entity) is distinct from 'owner' then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  perform 1 from public.entities e where e.id = p_entity for update;
  if exists (select 1 from public.engagements e where e.entity_id = p_entity) then
    raise exception 'entity_has_engagements' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.service_payments s where s.entity_id = p_entity) then
    raise exception 'entity_has_payments' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.cases c where c.entity_id = p_entity) then
    raise exception 'entity_has_cases' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.documents d where d.entity_id = p_entity) then
    raise exception 'entity_has_documents' using errcode = 'P0001';
  end if;
  delete from public.entities e where e.id = p_entity;
  return true;
end $$;

-- «Tu contacto» (§2.5) sin abrir staff: personal activo asignado a expedientes abiertos de la entidad. La credencial solo
-- si está verificada (null si no).
create or replace function public.entity_contacts(p_entity uuid) returns table (display_name text, verified_credentials text)
language sql stable security definer set search_path = public, pg_temp as $$
  select distinct s.display_name, s.verified_credentials
    from public.cases c join public.staff s on s.user_id = c.assigned_to
   where c.entity_id = p_entity and c.status not in ('closed', 'cancelled') and s.active
     and app_private.not_anonymous() and app_private.mfa_ok() and app_private.can_access_entity(p_entity)
$$;

-- =====================================================================
-- 11. Backoffice (solo service_role, tras requireAdmin(); auditado en la misma transacción)
-- =====================================================================
create or replace function app_private.assert_admin(p_admin uuid) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if p_admin is null or not exists (select 1 from public.staff s where s.user_id = p_admin and s.role = 'admin' and s.active) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
end $$;

-- Capacidad del despacho para representar: solo el admin, con la fecha de confirmación del seguro (LEGAL-MATRIX §3.1).
-- Retirar una capacidad con encargos vigentes (activos o suspendidos) que la usan, o con registros que ECC representa
-- con ella, exige p_force = true, que queda en la auditoría con los recuentos (el admin tendrá que gestionarlos).
create or replace function public.admin_set_provider_capability(
  p_admin uuid, p_admin_email text, p_capability text, p_confirmed boolean, p_insurance_confirmed_at timestamptz, p_note text,
  p_force boolean default false
) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_before boolean;
  v_scope text := case p_capability when 'fiscal_rep_es' then 'fiscal-representation'
                                    when 'epr_authorised_rep_es' then 'epr-authorised-rep'
                                    when 'gpsr_responsible_person' then 'gpsr-responsible-person' end;
  v_kind text := case p_capability when 'fiscal_rep_es' then 'vat' when 'epr_authorised_rep_es' then 'epr'
                                   when 'gpsr_responsible_person' then 'gpsr_rp' end;
  v_engagements integer := 0;
  v_registrations integer := 0;
begin
  perform app_private.require_service_role();
  perform app_private.assert_admin(p_admin);
  select c.confirmed into v_before from public.provider_capabilities c where c.capability = p_capability for update;
  if not found then
    return false;
  end if;
  if v_before and not coalesce(p_confirmed, false) then
    select count(*) into v_engagements from public.engagements e where e.status in ('active', 'suspended') and v_scope = any (e.scopes);
    select count(*) into v_registrations from public.country_registrations r where r.representative = 'ecc' and r.kind = v_kind;
    if (v_engagements > 0 or v_registrations > 0) and not coalesce(p_force, false) then
      raise exception 'capability_in_use' using errcode = 'P0001',
        hint = v_engagements || ' encargos y ' || v_registrations || ' registros dependen de ella';
    end if;
  end if;
  update public.provider_capabilities
     set confirmed = coalesce(p_confirmed, false),
         insurance_confirmed_at = p_insurance_confirmed_at,
         confirmed_by = case when coalesce(p_confirmed, false) then p_admin end,
         note = nullif(btrim(coalesce(p_note, '')), ''),
         updated_at = now()
   where capability = p_capability;
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'capability.set', '/admin/capacidades/', p_capability,
          jsonb_build_object('from', v_before, 'to', coalesce(p_confirmed, false), 'insurance', p_insurance_confirmed_at is not null,
                             'forced', coalesce(p_force, false) and (v_engagements > 0 or v_registrations > 0),
                             'dependent_engagements', v_engagements, 'dependent_registrations', v_registrations));
  return true;
end $$;

-- Devuelve al cliente los registros que cita un encargo: lo que ECC gestionaba pasa a 'client', lo que representaba a
-- 'none', y se quita el enlace al encargo. Paso previo obligatorio para terminar, cancelar o rechazar el encargo.
create or replace function public.admin_registrations_hand_back(p_admin uuid, p_admin_email text, p_engagement uuid) returns integer
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v integer;
begin
  perform app_private.require_service_role();
  perform app_private.assert_admin(p_admin);
  -- Mismo orden de bloqueo que country_registrations_guard (la fila del registro y luego el encargo FOR SHARE): primero
  -- los registros que lo citan, por id, y después el encargo. En el orden inverso, un UPDATE simultáneo de uno de esos
  -- registros podía cruzarse con esta función en un interbloqueo. Una transacción que haga que un registro pase a
  -- citar el encargo y quede en cola tras el FOR UPDATE del encargo (country_registrations_guard lo lee FOR SHARE)
  -- confirma DESPUÉS del UPDATE de abajo y ese registro NO se devuelve. Falla del lado seguro: engagements_guard no
  -- deja terminar, cancelar ni rechazar el encargo mientras un registro de ECC lo cite; se vuelve a llamar a esta función.
  perform 1 from public.country_registrations r where r.engagement_id = p_engagement order by r.id for update;
  perform 1 from public.engagements e where e.id = p_engagement for update;
  update public.country_registrations r set
    managed_by = case when r.managed_by in ('ecc', 'ecc_collaborator') then 'client' else r.managed_by end,
    managed_by_name = case when r.managed_by in ('ecc', 'ecc_collaborator') then null else r.managed_by_name end,
    representative = case when r.representative in ('ecc', 'ecc_collaborator') then 'none' else r.representative end,
    representative_name = case when r.representative in ('ecc', 'ecc_collaborator') then null else r.representative_name end,
    engagement_id = null
  where r.engagement_id = p_engagement;
  get diagnostics v = row_count;
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'registration.hand_back', '/admin/encargos/' || p_engagement::text || '/', p_engagement::text,
          jsonb_build_object('registrations', v));
  return v;
end $$;

-- Única vía para desmarcar lo probatorio o adelantar su conservación (documents_retention_lock), con motivo y auditoría.
create or replace function public.admin_document_retention_set(
  p_admin uuid, p_admin_email text, p_document uuid, p_evidence boolean, p_retain_until date, p_reason text
) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_old public.documents%rowtype;
begin
  perform app_private.require_service_role();
  perform app_private.assert_admin(p_admin);
  if p_evidence is null or length(btrim(coalesce(p_reason, ''))) not between 5 and 500 then
    raise exception 'document_retention_reason_required' using errcode = '22023';
  end if;
  select * into v_old from public.documents d where d.id = p_document for update;
  if not found then
    return false;
  end if;
  perform set_config('app_private.retention_override', 'on', true);
  update public.documents d set evidence = p_evidence, retain_until = p_retain_until where d.id = p_document;
  perform set_config('app_private.retention_override', 'off', true);
  -- Solo metadatos: nunca el texto del motivo.
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'document.retention', '/admin/documentos/' || p_document::text || '/', p_document::text,
          jsonb_build_object('evidence_from', v_old.evidence, 'evidence_to', p_evidence,
                             'retain_until_earlier', v_old.retain_until is not null and (p_retain_until is null or p_retain_until < v_old.retain_until),
                             'reason_chars', length(btrim(p_reason))));
  return true;
end $$;

-- Alta de un encargo en borrador con referencia ECC-E-AAAA-NNNN (correlativa por año, bajo bloqueo).
create or replace function public.admin_engagement_create(
  p_admin uuid, p_admin_email text, p_entity uuid, p_scopes text[], p_countries text[], p_mode text,
  p_collaborator_names text[], p_includes_app boolean, p_advisory_request_id uuid
) returns table (id uuid, reference text)
language plpgsql volatile security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
declare
  v_year text := to_char(now() at time zone 'Europe/Madrid', 'YYYY');
  v_n integer;
  v_ref text;
  v_id uuid;
begin
  perform app_private.require_service_role();
  perform app_private.assert_admin(p_admin);
  if p_includes_app is null then
    raise exception 'engagement_includes_app_required' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('engagements:reference', 7120));
  select coalesce(max(split_part(e.reference, '-', 4)::integer), 0) + 1 into v_n
    from public.engagements e where e.reference like 'ECC-E-' || v_year || '-%';
  v_ref := 'ECC-E-' || v_year || '-' || lpad(v_n::text, 4, '0');
  insert into public.engagements (entity_id, reference, advisory_request_id, scopes, countries, mode, collaborator_names, includes_app)
  values (p_entity, v_ref, p_advisory_request_id, p_scopes, coalesce(p_countries, '{}'), p_mode, coalesce(p_collaborator_names, '{}'),
          p_includes_app)
  returning engagements.id into v_id;
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'engagement.create', '/admin/encargos/' || v_id::text || '/', v_id::text,
          jsonb_build_object('entity', p_entity, 'scopes', to_jsonb(p_scopes), 'mode', p_mode));
  return query select v_id, v_ref;
end $$;

-- Cambio de datos de un encargo no cerrado. p_patch solo admite las claves de la lista; las ausentes no cambian y un
-- null las vacía. El estado cambia solo con admin_engagement_transition.
create or replace function public.admin_engagement_update(p_admin uuid, p_admin_email text, p_id uuid, p_patch jsonb) returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_status text;
  v_keys text[];
  p jsonb := coalesce(p_patch, '{}'::jsonb);
begin
  perform app_private.require_service_role();
  perform app_private.assert_admin(p_admin);
  if jsonb_typeof(p) <> 'object' then
    raise exception 'engagement_patch_invalid' using errcode = '22023';
  end if;
  select array_agg(k order by k) into v_keys from jsonb_object_keys(p) k;
  if exists (select 1 from unnest(coalesce(v_keys, '{}')) k where k not in (
       'scopes', 'countries', 'mode', 'collaborator_names', 'includes_app', 'conflict_checked_at', 'kyc_completed_at',
       'engagement_letter_signed_at', 'mandate_signed_at', 'starts_on', 'ends_on', 'recurring_fee_cents', 'recurring_unit',
       'payment_link')) then
    raise exception 'engagement_patch_invalid' using errcode = '22023';
  end if;
  select e.status into v_status from public.engagements e where e.id = p_id for update;
  if v_status is null then
    return false;
  end if;
  if v_status in ('ended', 'declined', 'cancelled') then
    raise exception 'engagement_closed' using errcode = 'P0001';
  end if;
  update public.engagements e set
    scopes = case when p ? 'scopes' then array(select jsonb_array_elements_text(p -> 'scopes')) else e.scopes end,
    countries = case when p ? 'countries' then array(select jsonb_array_elements_text(p -> 'countries')) else e.countries end,
    mode = case when p ? 'mode' then p ->> 'mode' else e.mode end,
    collaborator_names = case when p ? 'collaborator_names' then array(select jsonb_array_elements_text(p -> 'collaborator_names')) else e.collaborator_names end,
    includes_app = case when p ? 'includes_app' then (p ->> 'includes_app')::boolean else e.includes_app end,
    conflict_checked_at = case when p ? 'conflict_checked_at' then (p ->> 'conflict_checked_at')::timestamptz else e.conflict_checked_at end,
    kyc_completed_at = case when p ? 'kyc_completed_at' then (p ->> 'kyc_completed_at')::timestamptz else e.kyc_completed_at end,
    engagement_letter_signed_at = case when p ? 'engagement_letter_signed_at' then (p ->> 'engagement_letter_signed_at')::timestamptz else e.engagement_letter_signed_at end,
    mandate_signed_at = case when p ? 'mandate_signed_at' then (p ->> 'mandate_signed_at')::timestamptz else e.mandate_signed_at end,
    starts_on = case when p ? 'starts_on' then (p ->> 'starts_on')::date else e.starts_on end,
    ends_on = case when p ? 'ends_on' then (p ->> 'ends_on')::date else e.ends_on end,
    recurring_fee_cents = case when p ? 'recurring_fee_cents' then (p ->> 'recurring_fee_cents')::integer else e.recurring_fee_cents end,
    recurring_unit = case when p ? 'recurring_unit' then p ->> 'recurring_unit' else e.recurring_unit end,
    payment_link = case when p ? 'payment_link' then nullif(btrim(p ->> 'payment_link'), '') else e.payment_link end
  where e.id = p_id;
  -- Solo metadatos: qué claves cambiaron, nunca los valores (enlace de pago, cuota).
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'engagement.update', '/admin/encargos/' || p_id::text || '/', p_id::text,
          jsonb_build_object('keys', to_jsonb(coalesce(v_keys, '{}'))));
  return true;
end $$;

-- Ciclo del encargo: draft → sent → accepted → active ⇄ suspended → ended; declined desde sent; cancelled antes de
-- active. Aceptar fija accepted_at y accepted_by (el admin) y exige conflicto, KYC y hoja de encargo (eng_acceptance);
-- activar exige además mandato y capacidad en las representaciones (engagements_guard).
create or replace function public.admin_engagement_transition(p_admin uuid, p_admin_email text, p_id uuid, p_to text, p_end_reason text default null)
returns boolean
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v_from text;
begin
  perform app_private.require_service_role();
  perform app_private.assert_admin(p_admin);
  select e.status into v_from from public.engagements e where e.id = p_id for update;
  if v_from is null then
    return false;
  end if;
  if not ((v_from = 'draft' and p_to in ('sent', 'cancelled'))
       or (v_from = 'sent' and p_to in ('draft', 'accepted', 'declined', 'cancelled'))
       or (v_from = 'accepted' and p_to in ('active', 'cancelled'))
       or (v_from = 'active' and p_to in ('suspended', 'ended'))
       or (v_from = 'suspended' and p_to in ('active', 'ended'))) then
    raise exception 'engagement_transition_invalid' using errcode = 'P0001', hint = v_from || ' -> ' || coalesce(p_to, 'null');
  end if;
  if p_to = 'ended' and p_end_reason is null then
    raise exception 'engagement_end_reason_required' using errcode = 'P0001';
  end if;
  update public.engagements e set
    status = p_to,
    accepted_at = case when p_to = 'accepted' then now() else e.accepted_at end,
    accepted_by = case when p_to = 'accepted' then p_admin else e.accepted_by end,
    starts_on = case when p_to = 'active' then coalesce(e.starts_on, (now() at time zone 'Europe/Madrid')::date) else e.starts_on end,
    ended_at = case when p_to in ('ended', 'declined', 'cancelled') then now() else e.ended_at end,
    end_reason = case when p_to in ('ended', 'declined', 'cancelled') then p_end_reason else e.end_reason end
  where e.id = p_id;
  insert into public.admin_audit_log (admin_id, admin_email, action, path, target_id, meta)
  values (p_admin, left(p_admin_email, 320), 'engagement.transition', '/admin/encargos/' || p_id::text || '/', p_id::text,
          jsonb_build_object('from', v_from, 'to', p_to));
  return true;
end $$;

-- =====================================================================
-- 12. Conservación (§2.9; plazos A VERIFICAR por el letrado, pregunta 7). Solo service_role: se lanzan por PostgREST con
-- la clave de servicio desde una tarea programada del servidor (un pg_cron no lleva JWT y fallaría).
-- Lo demás del dominio se conserva mientras exista la entidad; la purga de agregados de más de 5 años sigue pendiente.
-- =====================================================================

-- Pagos de servicios: 6 años desde el pago (o desde el alta si no llegó a pagarse). Nunca los que esperan devolución.
create or replace function public.service_payments_purge() returns integer
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v integer;
begin
  perform app_private.require_service_role();
  delete from public.service_payments s
   where s.status <> 'refund_pending' and coalesce(s.refunded_at, s.paid_at, s.created_at) < now() - interval '6 years';
  get diagnostics v = row_count;
  return v;
end $$;

-- Encargos cerrados: 6 años desde el fin, si ningún registro los cita todavía (RESTRICT) y sin documentos enlazados: con
-- documents.engagement_id a null, un documento reservado a owner y admin (documents_select) pasaría a verlo cualquier
-- miembro. Esos documentos se borran o se conservan antes por su propia vía (servidor y admin_document_retention_set).
create or replace function public.engagements_purge() returns integer
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  v integer;
begin
  perform app_private.require_service_role();
  delete from public.engagements e
   where e.status in ('ended', 'declined', 'cancelled')
     and coalesce(e.ended_at, e.updated_at) < now() - interval '6 years'
     and not exists (select 1 from public.country_registrations r where r.engagement_id = e.id)
     and not exists (select 1 from public.documents d where d.engagement_id = e.id);
  get diagnostics v = row_count;
  return v;
end $$;

-- =====================================================================
-- 13. RLS
-- =====================================================================
alter table public.entities enable row level security;
alter table public.entity_members enable row level security;
alter table public.provider_capabilities enable row level security;
alter table public.engagements enable row level security;
alter table public.country_registrations enable row level security;
alter table public.deadline_marks enable row level security;
alter table public.custom_deadlines enable row level security;
alter table public.sales_imports enable row level security;
alter table public.oss_sales enable row level security;
alter table public.documents enable row level security;
alter table public.service_payments enable row level security;
alter table public.deadline_alert_prefs enable row level security;

-- Ninguna política da acceso al administrador ni a soporte: solo a los miembros y al profesional asignado (lectura).
-- Patrón: `entity_id = any (array(select app_private.my_*()))`, que el planificador evalúa una sola vez (InitPlan).
create policy entities_select on public.entities for select to authenticated
  using (id = any (array(select app_private.my_accessible_entity_ids())));
create policy entities_update on public.entities for update to authenticated
  using (id = any (array(select app_private.my_entity_ids('admin'))))
  with check (id = any (array(select app_private.my_entity_ids('admin'))));

create policy entity_members_select on public.entity_members for select to authenticated
  using (entity_id = any (array(select app_private.my_entity_ids('viewer'))));

-- provider_capabilities: sin políticas (solo service_role, con función auditada).

-- Encargos: owner y admin de la entidad, y nunca un borrador (precios internos antes de enviarlo).
create policy engagements_select on public.engagements for select to authenticated
  using (status <> 'draft' and entity_id = any (array(select app_private.my_entity_ids('admin'))));

-- Registros: el cliente solo escribe filas suyas o de terceros, nunca las que gestiona o representa ECC (antes y después).
create policy registrations_select on public.country_registrations for select to authenticated
  using (entity_id = any (array(select app_private.my_accessible_entity_ids())));
create policy registrations_insert on public.country_registrations for insert to authenticated
  with check (entity_id = any (array(select app_private.my_entity_ids('member'))) and managed_by in ('client', 'third_party')
              and representative in ('none', 'third_party') and engagement_id is null);
create policy registrations_update on public.country_registrations for update to authenticated
  using (entity_id = any (array(select app_private.my_entity_ids('member'))) and managed_by in ('client', 'third_party')
         and representative in ('none', 'third_party') and engagement_id is null)
  with check (entity_id = any (array(select app_private.my_entity_ids('member'))) and managed_by in ('client', 'third_party')
              and representative in ('none', 'third_party') and engagement_id is null);
create policy registrations_delete on public.country_registrations for delete to authenticated
  using (entity_id = any (array(select app_private.my_entity_ids('member'))) and managed_by in ('client', 'third_party')
         and representative in ('none', 'third_party') and engagement_id is null);

create policy deadline_marks_select on public.deadline_marks for select to authenticated
  using (entity_id = any (array(select app_private.my_accessible_entity_ids())));
create policy deadline_marks_insert on public.deadline_marks for insert to authenticated
  with check (entity_id = any (array(select app_private.my_entity_ids('member'))) and not marked_by_staff);
create policy deadline_marks_delete on public.deadline_marks for delete to authenticated
  using (entity_id = any (array(select app_private.my_entity_ids('member'))) and not marked_by_staff);

create policy custom_deadlines_select on public.custom_deadlines for select to authenticated
  using (entity_id = any (array(select app_private.my_accessible_entity_ids())));
create policy custom_deadlines_insert on public.custom_deadlines for insert to authenticated
  with check (entity_id = any (array(select app_private.my_entity_ids('member'))));
create policy custom_deadlines_update on public.custom_deadlines for update to authenticated
  using (entity_id = any (array(select app_private.my_entity_ids('member'))))
  with check (entity_id = any (array(select app_private.my_entity_ids('member'))));
create policy custom_deadlines_delete on public.custom_deadlines for delete to authenticated
  using (entity_id = any (array(select app_private.my_entity_ids('member'))));

create policy sales_imports_select on public.sales_imports for select to authenticated
  using (entity_id = any (array(select app_private.my_accessible_entity_ids())));
create policy sales_imports_delete on public.sales_imports for delete to authenticated
  using (entity_id = any (array(select app_private.my_entity_ids('member'))));

-- Ventas: el cliente solo toca las manuales; lo importado se escribe con sales_import_commit y se borra con su importación.
create policy oss_sales_select on public.oss_sales for select to authenticated
  using (entity_id = any (array(select app_private.my_accessible_entity_ids())));
create policy oss_sales_insert on public.oss_sales for insert to authenticated
  with check (entity_id = any (array(select app_private.my_entity_ids('member'))) and source = 'manual' and import_id is null);
create policy oss_sales_update on public.oss_sales for update to authenticated
  using (entity_id = any (array(select app_private.my_entity_ids('member'))) and source = 'manual' and import_id is null)
  with check (entity_id = any (array(select app_private.my_entity_ids('member'))) and source = 'manual' and import_id is null);
create policy oss_sales_delete on public.oss_sales for delete to authenticated
  using (entity_id = any (array(select app_private.my_entity_ids('member'))) and source = 'manual' and import_id is null);

-- Documentos: lectura por acceso, salvo los del encargo (enlazados a uno, hoja de encargo, mandato o justificante de
-- pago), que solo ven owner y admin. El cliente edita los datos de lo que ni subió ECC ni es probatorio.
-- Alta y borrado: servidor.
create policy documents_select on public.documents for select to authenticated
  using (entity_id = any (array(select app_private.my_accessible_entity_ids()))
         and ((engagement_id is null and category not in ('engagement_letter', 'payment_receipt', 'mandate'))
              or entity_id = any (array(select app_private.my_entity_ids('admin')))));
create policy documents_update on public.documents for update to authenticated
  using (entity_id = any (array(select app_private.my_entity_ids('member'))) and not uploaded_by_staff and not evidence
         and ((engagement_id is null and category not in ('engagement_letter', 'payment_receipt', 'mandate'))
              or entity_id = any (array(select app_private.my_entity_ids('admin')))))
  with check (entity_id = any (array(select app_private.my_entity_ids('member'))) and not uploaded_by_staff and not evidence
              and ((engagement_id is null and category not in ('engagement_letter', 'payment_receipt', 'mandate'))
                   or entity_id = any (array(select app_private.my_entity_ids('admin')))));

create policy service_payments_select on public.service_payments for select to authenticated
  using (entity_id = any (array(select app_private.my_entity_ids('admin'))));

create policy deadline_alert_prefs_own on public.deadline_alert_prefs for all to authenticated
  using (user_id = (select auth.uid()) and entity_id = any (array(select app_private.my_accessible_entity_ids())))
  with check (user_id = (select auth.uid()) and entity_id = any (array(select app_private.my_accessible_entity_ids())));

-- Segundo factor y sesiones anónimas: RESTRICTIVA en todas las tablas nuevas (también en las de solo servidor).
do $$
declare
  t text;
begin
  foreach t in array array['entities', 'entity_members', 'provider_capabilities', 'engagements', 'country_registrations',
                           'deadline_marks', 'custom_deadlines', 'sales_imports', 'oss_sales', 'documents',
                           'service_payments', 'deadline_alert_prefs']
  loop
    execute format('create policy mfa_required on public.%I as restrictive for all to authenticated'
                   ' using ((select app_private.mfa_ok()) and (select app_private.not_anonymous()))'
                   ' with check ((select app_private.mfa_ok()) and (select app_private.not_anonymous()))', t);
  end loop;
end $$;

-- =====================================================================
-- 14. GRANTs explícitos (revocar primero; por columna donde el cliente escribe)
-- =====================================================================
revoke all on public.entities, public.entity_members, public.provider_capabilities, public.engagements,
  public.country_registrations, public.deadline_marks, public.custom_deadlines, public.sales_imports, public.oss_sales,
  public.documents, public.service_payments, public.deadline_alert_prefs
  from public, anon, authenticated, service_role;

revoke all on function
  app_private.valid_engagement_scopes(text[]), app_private.valid_countries(text[]), app_private.valid_names(text[]),
  app_private.entity_role(uuid), app_private.can_access_entity(uuid), app_private.can_edit_entity(uuid),
  app_private.can_manage_entity(uuid), app_private.plan_limit(uuid, text), app_private.engagements_guard(),
  app_private.account_has_app_engagement(uuid), app_private.entities_guard_update(), app_private.entities_limits(),
  app_private.entity_members_guard(), app_private.entity_row_cap(), app_private.same_entity_refs(), app_private.set_author(),
  app_private.cases_domain_guard(), app_private.country_registrations_guard(), app_private.documents_limits(),
  app_private.documents_retention_hold(), app_private.assert_admin(uuid),
  app_private.my_entity_ids(text), app_private.my_accessible_entity_ids(), app_private.is_reserved_provider_name(text),
  app_private.documents_retention_lock(), app_private.service_payments_transition(),
  public.open_client_case(uuid, text, text, text), public.sales_import_commit(uuid, uuid, text, text, text, integer, text[], integer, integer, jsonb, jsonb),
  public.create_entity(text, text, text), public.delete_entity(uuid), public.entity_contacts(uuid),
  public.admin_set_provider_capability(uuid, text, text, boolean, timestamptz, text, boolean),
  public.admin_engagement_create(uuid, text, uuid, text[], text[], text, text[], boolean, uuid),
  public.admin_engagement_update(uuid, text, uuid, jsonb),
  public.admin_engagement_transition(uuid, text, uuid, text, text),
  public.admin_registrations_hand_back(uuid, text, uuid),
  public.admin_document_retention_set(uuid, text, uuid, boolean, date, text),
  public.service_payments_purge(), public.engagements_purge()
  from public, anon, authenticated;

-- authenticated: los conjuntos que evalúan las políticas, can_edit_entity (la usa open_client_case, que es SECURITY
-- INVOKER), el validador de un check que el cliente dispara al escribir registros y las RPC del propio usuario.
-- entity_role, can_access_entity y can_manage_entity solo las usan otras funciones SECURITY DEFINER.
grant execute on function app_private.my_entity_ids(text), app_private.my_accessible_entity_ids(), app_private.can_edit_entity(uuid),
  app_private.is_reserved_provider_name(text) to authenticated;
grant execute on function public.open_client_case(uuid, text, text, text), public.create_entity(text, text, text),
  public.delete_entity(uuid), public.entity_contacts(uuid) to authenticated;

grant select on public.entities to authenticated;
grant update (legal_name, vat_number, compliance_profile, profile_updated_at, intra_eu_operations, intrastat_obliged) on public.entities to authenticated;
grant select on public.entity_members to authenticated;
grant select on public.engagements to authenticated;
grant select, delete on public.country_registrations to authenticated;
grant insert (entity_id, country, kind, stream, identifier, status, not_required_reason, requested_on, granted_on, valid_until,
  deregistered_on, managed_by, managed_by_name, representative, representative_name, notes) on public.country_registrations to authenticated;
grant update (country, kind, stream, identifier, status, not_required_reason, requested_on, granted_on, valid_until,
  deregistered_on, managed_by, managed_by_name, representative, representative_name, notes) on public.country_registrations to authenticated;
grant select, delete on public.deadline_marks to authenticated;
grant insert (entity_id, deadline_key, state, calendar_version) on public.deadline_marks to authenticated;
grant select, delete on public.custom_deadlines to authenticated;
grant insert (entity_id, due_on, title, country, registration_id, done_at) on public.custom_deadlines to authenticated;
grant update (due_on, title, country, registration_id, done_at) on public.custom_deadlines to authenticated;
grant select, delete on public.sales_imports to authenticated;
grant select, delete on public.oss_sales to authenticated;
grant insert (entity_id, year, month, destination_country, net_amount_cents) on public.oss_sales to authenticated;
grant update (year, month, destination_country, net_amount_cents) on public.oss_sales to authenticated;
grant select on public.documents to authenticated;
grant update (title, category, country, registration_id, issued_on, expires_on) on public.documents to authenticated;
-- Pagos: sin los identificadores de Stripe.
grant select (id, entity_id, payer_id, item_id, price_ref, quantity, amount_cents, tax_cents, currency, status, acceptance,
  case_id, engagement_id, paid_at, decided_at, refunded_at, created_at, updated_at) on public.service_payments to authenticated;
grant select, delete on public.deadline_alert_prefs to authenticated;
grant insert (entity_id, user_id, topic, days_before) on public.deadline_alert_prefs to authenticated;
grant update (days_before) on public.deadline_alert_prefs to authenticated;
-- Expedientes por entidad (open_client_case es SECURITY INVOKER).
grant insert (entity_id) on public.cases to authenticated;

-- service_role: lo que necesita el servidor. Encargos y capacidades solo por funciones auditadas; importaciones con
-- sales_import_commit; pagos sin DELETE (purga por función).
grant select, insert, update, delete on public.entities, public.entity_members, public.country_registrations,
  public.deadline_marks, public.custom_deadlines, public.oss_sales, public.documents, public.deadline_alert_prefs to service_role;
grant select on public.provider_capabilities, public.engagements to service_role;
grant select, delete on public.sales_imports to service_role;
grant select, insert, update on public.service_payments to service_role;

-- El validador del check reg_names_not_ecc se ejecuta con el rol que escribe (el EXECUTE se comprueba al evaluarlo).
grant execute on function app_private.is_reserved_provider_name(text) to service_role;
grant execute on function public.sales_import_commit(uuid, uuid, text, text, text, integer, text[], integer, integer, jsonb, jsonb),
  public.admin_set_provider_capability(uuid, text, text, boolean, timestamptz, text, boolean),
  public.admin_registrations_hand_back(uuid, text, uuid),
  public.admin_document_retention_set(uuid, text, uuid, boolean, date, text),
  public.admin_engagement_create(uuid, text, uuid, text[], text[], text, text[], boolean, uuid),
  public.admin_engagement_update(uuid, text, uuid, jsonb),
  public.admin_engagement_transition(uuid, text, uuid, text, text),
  public.service_payments_purge(), public.engagements_purge()
  to service_role;
