# Portado de la plataforma de AFD a ECC (D-054)

Fuente: `C:\Users\afarp\autonomos` (Asesoría Fiscal Digital). Destino: esta rama `feat/plataforma`. Mapa elaborado el 03/12/2026 leyendo los dos repositorios; nada probado aún contra Supabase o Stripe reales.

## Decisiones de partida (técnicas, dentro de D-054)
- **Raíz de layout propia**: grupo `src/app/(plataforma)/` para `/acceso`, `/registro`, `/recuperar`, `/aceptar-condiciones`, `/auth/*` y `/app/**`, fuera de `(es)` (sin cabecera comercial, banner de cookies ni analítica). La plataforma, de momento, solo en español.
- **`/admin/`**: pasa a Supabase (`staff` + TOTP + `admin_audit_log`), como en AFD. Durante la transición se mantiene Basic Auth delante (doble guarda). Los leads en ficheros JSON (D-008, D-028) migran a una tabla en la unidad de superadmin; hasta entonces `/interno/*` sigue igual. Se conserva el shell del admin de ECC, con la paleta nueva, y se le añaden las secciones de AFD (usuarios, suscripciones, planes, cortesías, consultas, auditoría, sistema).
- **Diseño**: paleta azul tinta + cobre (D-054) en `globals.css`; el logotipo y `public/brand/*` no cambian. Los componentes de AFD se mapean a los tokens de ECC (no se crean alias con los nombres de AFD). Fuentes self-hosted (CSP `font-src 'self'`).
- **`site`**: se mantiene el `site` de ECC y se añade `PRIVACY_POLICY_VERSION`; el código portado se reescribe contra él. Ojo: en ECC un build sin `SITE_ENV` es producción (D-027); en AFD es staging.
- **Correo**: un único emisor. `src/server/email/` de AFD (plantilla base, `email_log`, idempotencia) pasa a ser el de la plataforma; `src/lib/email/send.ts` conserva su contrato (D-013, `tests/unit/notify.test.ts`). Remitentes de ECC, nunca los de AFD.
- **Migraciones**: una migración de fundamentos consolidada con el estado final (no se encadenan las 27 de AFD, que mezclan dominio autónomo). RLS en todo, `mfa_required` restrictiva en cada tabla de cliente, funciones SECURITY DEFINER con `revoke` propio, prueba PGlite por migración (`tests/db/supabase-stub.sql`).
- **Planes**: los define el estudio de competencia (docs/COMPETITIVE-FEATURES.md). Los planes de suscripción van en `/planes/`; `/tarifas/` sigue siendo de honorarios (D-037, D-040). `BILLING_ENABLED` y `billing_config.enforce_limits` como en AFD.
- **Fuera de esta fase**: PWA, `/vista-previa`, MCP privado, motor fiscal, VeriFactu, facturas, conciliación y demás pestañas del autónomo.

## Qué se porta
| Bloque | AFD | Notas para ECC |
|---|---|---|
| Supabase | `src/lib/supabase/*`, `src/server/session.ts`, `src/lib/safe-next.ts`, `mfa*.ts`, `form-validation.ts` | Genérico, casi tal cual |
| Auth | `(public)/acceso`, `registro`, `recuperar`, `aceptar-condiciones`, `auth/confirm`, `auth/callback`, `src/lib/auth/*`, `src/server/auth/*`, `src/components/auth/*` | `signOut` se extrae de `app/actions.ts`; incorporación propia (empresa, país, NIF-IVA, canales); textos legales con PRAETORIA SL; `/privacidad/` en vez de `/legal/privacidad/` |
| Google | `docs/AUTH-GOOGLE.md`, `NEXT_PUBLIC_AUTH_GOOGLE_ENABLED` | Cliente OAuth propio de ECC; «Confirm email» activado en Supabase |
| Cobro | `src/server/billing/*`, `api/stripe/{webhook,reconcile}`, `app/billing-actions.ts`, `scripts/stripe-setup.mjs` | `features.ts`, `limits.ts` y los `check` SQL de planes se reescriben; prefijo `ecc-` |
| Correo | `src/server/email/*`, `supabase/templates/*` | Sin las plantillas de VeriFactu |
| App | `app/layout.tsx`, `nav-config.ts`, `AppNav`, `src/components/app/ui/*`, `ui/Form.tsx`; pestañas `ajustes`, `seguridad`, `plan`, `suscripcion`, `alertas` (patrón), `documentos` (sin OCR), `integraciones`, `asistente` (fase posterior) | Pestañas de dominio ECC según el estudio de competencia |
| Admin | `src/server/admin/*`, `admin/(protected)/*` | Lógica y guardas; no el shell visual |
| Derechos | `src/server/privacy/*`, `api/cuenta/{exportar,borrado}` | Al final, con todas las tablas definitivas |

## Proxy, CSP y rutas (puntos delicados)
- `src/proxy.ts` se fusiona: se conserva Markdown por `Accept`, `/api/health`, staging y `/embed/`; se añade sesión, CSP con nonce en rutas estrictas y 404 en `/admin` al anónimo.
- Staging con Basic Auth debe exentar `/auth/callback`, `/auth/confirm`, `/api/stripe/webhook` y `/api/stripe/reconcile`.
- `proxyClientMaxBodySize` es 128 KB; el webhook de Stripe necesita más (AFD: 512 KB): excluirlo del matcher o subir el límite.
- No se toca `trailingSlash: true` de ECC sin prueba (SEO y hreflang).
- CSP: `connect-src` al origen de Supabase y `form-action` a Stripe; `frame-ancestors *` solo en `/embed/`.
- `robots`, `sitemap` y `llms.txt` excluyen `/app`, `/admin`, `/acceso`, `/auth`. Analítica: el sistema de ECC, excluido de esas rutas.

## Orden de unidades
- **U0** (hecho en esta rama): dependencias `@supabase/ssr`, `@supabase/supabase-js`, `stripe`, `@electric-sql/pglite`; stub SQL y helpers de prueba; vitest con `STRIPE_TAX_RATE_IVA`.
- **Lote A** (paralelo): U1 diseño y kit UI · U2 cimientos Supabase + migración consolidada · U5 correo.
- **Lote B**: U3 proxy y CSP (solo) · U9 landing (paralelo con U3).
- **Lote C**: U4 auth y Google · U7 cobro.
- **Lote D**: U6 shell `/app/` y pestañas · U8 superadmin.
- **Lote E**: U10 derechos de datos · U11 E2E, axe, CSP y auditoría de seguridad.
Cuellos compartidos (se serializan): `src/proxy.ts`, `next.config.ts`, `csp.ts`, `package.json`, `src/content/site.ts`, `globals.css`, `supabase/migrations/*`.

## PostgREST: límite de filas por respuesta (recomendación, D1)
Antes de abrir el área privada, fijar `db-max-rows` en el proyecto de Supabase de ECC (Settings → API → Max rows; propuesta: 1000). Las políticas del dominio ya se evalúan una vez por consulta (InitPlan, auditoría de 13548f4), pero sin tope una sola petición de un cliente con muchas filas propias (5.000 ventas, 2.000 documentos por empresa) devuelve todo de golpe. Las pantallas paginan con `range()`. No se ha aplicado en ningún proyecto.

## No verificado
Node ≥ 22.12 en Hostinger; cadena de proxies de Hostinger; tamaño real de los eventos de Stripe frente al límite de cuerpo; configuración de Google y Supabase; contraste de la paleta nueva; las migraciones de AFD solo se han probado en PGlite.

## U2 · cimientos Supabase (hecho en la rama de la unidad, 03/12/2026; endurecido tras la auditoría de seguridad)
- Migración única `supabase/migrations/20261203220000_foundations.sql`, **sin aplicar en ningún proyecto**. Reversión probada en PGlite: `supabase/rollback/20261203220000_foundations.down.sql` (solo para un proyecto sin datos; fuera de `migrations/` para que el CLI no la ejecute). Sin extensiones. Las funciones que se creen después ya no nacen ejecutables por PUBLIC: cada una lleva su GRANT.
- Tablas: `staff`, `profiles` (empresa: `company_name`, `country_of_establishment` ISO alfa-2, `vat_number` normalizado), `cases`, `case_messages`, `subscriptions`, `usage_counters`, `stripe_webhook_events`, `email_log`, `admin_audit_log`, `admin_backup_attempts`, `advisory_requests`. RLS en todas; `mfa_required` restrictiva en todas salvo `staff` (la guarda de `/admin` lee su fila con aal1): con factor verificado solo aal2, y **nunca una sesión anónima** de Supabase (`is_anonymous`), que tampoco puede usar `open_client_case`, `set_marketing_consent` ni `accept_privacy_policy`.
- **El administrador no lee datos de clientes por RLS** (no hay `is_admin()` en ninguna política): el backoffice lee solo con las funciones `admin_*` de service_role, tras `requireAdmin()` y dejando fila en `admin_audit_log`. Cada miembro del personal ve solo su propia fila de `staff`.
- Personal asignado a un expediente abierto, activo y con aal2: ve el expediente y sus mensajes y puede responder. El **profesional** ve además el perfil de empresa del cliente; el de **soporte**, no (mínimo dato; diferencia deliberada entre `can_access_client` e `is_assigned_staff`).
- Límites atómicos de escritura del cliente: 3 expedientes en 24 h y **20 mensajes por hora y 100 al día por autor** (también en un INSERT de muchas filas); no cuentan el personal ni el servidor.
- Planes de suscripción cerrados en la base de datos: `free`, `control`, `empresa` (`pending_plan`: `control` o `empresa`; también en `admin_list_users`). «Gestión» no es una suscripción: se paga por encargo. `usage_counters.metric` solo valida formato: la lista cerrada de métricas la pone U7 (TODO en la migración).
- `email_log.kind`: `welcome`, `login_alert`, `password_changed`, `mfa_enabled`, `mfa_disabled`, `auth_signup`, `auth_recovery`. **Contrato para U5**: por encima del tope diario, `email_log_claim` devuelve `suppressed` con `id` null y sin escribir fila; las supresiones por ventana sí dejan fila (como mucho 50 por titular, tipo y día).
- Política de privacidad: versión vigente en una sola función SQL, `app_private.current_privacy_version()`, igual a `PRIVACY_POLICY_VERSION` de `src/content/site.ts` (lo comprueba una prueba). El alta solo registra la aceptación si el metadato trae esa versión exacta; si no, la pide `/aceptar-condiciones/`. Publicar otra versión exige migración. El texto de privacidad para la plataforma sigue pendiente de revisión jurídica.
- `advisory_requests` conserva el nombre de AFD (menos cambios al portar el servidor) para las solicitudes de encargo de ECC: sin `tier` ni NIF español; con empresa, país, NIF-IVA e idioma. Nueva firma de `advisory_request_create` (ver la migración).
- Más estricto que AFD: `claim_stripe_event`, `email_log_claim` y `email_log_purge` exigen también el rol `service_role` del JWT.
- **`vat_number` lo edita el cliente**: es un dato declarado. Antes de usarlo para cualquier efecto fiscal (inversión del sujeto pasivo, facturas sin IVA) hay que validarlo con VIES o Stripe Tax y guardar el resultado aparte.
- **Purgas** (`email_log_purge`, `advisory_requests_purge`): exigen el rol `service_role` en el JWT, así que se lanzan por PostgREST con la clave de servicio (tarea programada del servidor). Un `pg_cron` dentro de la base no lleva JWT y fallaría.
- **Borrado de cuentas**: `case_messages.author_id` y `cases.assigned_to` pasan a null al borrarse la cuenta del autor o del miembro del personal (el mensaje se conserva; U8: `author_id` puede ser null en la ficha del expediente). `cases.client_id` es RESTRICT a propósito: borrar una cuenta con expedientes falla. Procedimiento para U10: (1) no se suprime con encargos abiertos (`quoted`, `accepted`, `in_progress`, `waiting_client`: se cierran o cancelan antes) y se cancela antes la suscripción en Stripe; (2) lo que deba conservarse del encargo por obligación legal pasa al expediente profesional de PRAETORIA SL fuera de la plataforma, o a una tabla de retención mínima de solo servidor; (3) se borran los expedientes del cliente con service_role (los mensajes caen en cascada); (4) se borra el usuario de Auth, y el perfil, la suscripción, el uso y `email_log` caen en cascada.
- Pendiente para otras unidades: RPC de expedientes del backoffice y `admin_list_subscriptions` (U8), conciliación y métricas (U7), derechos de datos (U10; `tests/unit/helpers/seed-user.ts` ya siembra las tablas de ECC), página `/nf-404/` y cableado de `privateAreaProxy` en `src/proxy.ts` (U3).
- `PRIVACY_POLICY_VERSION = "2026-12-03"` en `src/content/site.ts`.
