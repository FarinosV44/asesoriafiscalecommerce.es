# Progreso

Actualizado: 2026-11-30 · Rama: `main` = `develop` · Versión: 0.11.0 (rama feat/ecc-especializacion, sin publicar)
## Plataforma, U8b `/admin/planes/` (05/12/2026, integrada en feat/plataforma tras dos rondas de seguridad; aparcados N4 a N8 de la re-auditoría y el `offer_id` de `admin_set_user_override` para cuando las ofertas concedan planes)
- Hecho: la sección deja de ser un marcador. Límites propios por plan (`plan_config`: empresas, usuarios, almacenamiento, importaciones al mes, API privada; todo vacío restablece), cortesías por cuenta (`user_plan_overrides`: plan o límites, motivo obligatorio, caducidad opcional al fin del día de Madrid, retirar), interruptor `enforce_limits` (encender con el cobro apagado exige confirmación expresa y la página avisa del desajuste con el cobro) y «Desajustes con Stripe» (estado de la facturación, comprobación en seco con `reconcileSubscriptions(repair: false, retryEvents: false)`, eventos fallidos con reprocesado por id o todos). Código en `src/app/admin/(panel)/planes/`, `src/server/admin/{plans,plans-form,billing-ops}.ts`; sin migración nueva (las funciones `admin_*` de `20261204100000_billing.sql` ya auditan en su transacción); nuevas acciones de auditoría `billing.reconcile` y `billing.events_retry` (logAdmin ANTES de actuar). Pruebas: `admin-plans-form`, `admin-plans-actions`, `admin-plans-page`, y las redes de `admin-guard`, `admin-coverage` y `admin-surface` ampliadas.
- Auditoría de seguridad de 9933ced corregida (sin hallazgos altos ni medios; migración nueva `20261206160000_admin_planes.sql` con reversión y 18 pruebas PGlite): `resolveDiscrepancyAction` y `discardEventAction` (funciones SQL `admin_resolve_discrepancy` y `admin_discard_event`, con `require_admin_user` y la fila de auditoría en la misma transacción, solo la longitud del motivo), ids de suscripción en los `duplicate_live`, «Reprocesar todos» de los más recientes a los más antiguos (ya no se queda en eventos imposibles de arreglar), `admin_set_user_override` rechaza la propia cuenta, las de personal y los correos sin confirmar, `last_error` se guarda y se pinta como etiqueta cerrada (`src/server/billing/error-code.ts`), la comprobación en seco dice lo que escribe de verdad, fecha mínima en hora de Madrid, cortesía «Gratis» sin límites rechazada, motivo de solo invisibles = vacío, `?r=` de límites solo si el estado coincide, y un reproceso tardío (más de 24 h) de `checkout.session.completed` ya no cierra el Checkout de Control abierto ahora.
- Pendiente: el listado de cancelaciones desde la app (`admin_list_cancellations` llega con PLANUI, no está en esta rama); comprobar la pantalla en un navegador con sesión de personal y Stripe de prueba (no verificado); los importes no se editan aquí (salen de `plans.ts` y del Price de Stripe).


## Plataforma, OFFERS O1 ofertas personalizadas: esquema y servidor (06/12/2026, integrada en feat/plataforma)
- Hecho: migración `20261206110000_offers.sql` (+ reversión), `src/lib/security/link-token.ts`, `src/server/offers/*`, docs/OFFERS.md y pruebas (PGlite: máquina de estados, inmutabilidad tras enviar, RLS, búsqueda por token, vista una vez, aceptación de un solo uso, caducidad, auditoría, reversión; servicio contra la base real de PGlite; parámetros de Checkout). La rama parte de feat/plataforma con D1 (`worktree-agent-ab7e0fb1f5e7f2faf`) y U7 (`worktree-agent-aa9ab1b88420ec8ba`) fusionadas; en la fusión se conservaron ambos lados de los documentos y de `.env.example`, y de `platform.ts` se tomó `REGISTER_ROUTE_READY = true` (U4) con las rutas de planes de U7.
- Para el integrador: ficheros de prueba compartidos tocados con cambios mínimos: `rls-isolation.test.ts` (`offers` en SERVER_ONLY y una fila de ejemplo), `mfa-rls.test.ts` (`offers` en MFA_TABLES), `billing-migration.test.ts` y `app-domain-migration.test.ts` (la reversión revierte antes las ofertas; esta además quita y reaplica `*_cron.sql`, que ya fallaba al comparar «solo cimientos» desde que CRON está en la rama); queda pendiente añadir `expireDueOffers` a `src/server/cron/registry.ts`.
- Pendiente: O2 (admin y correo) y O3 (página pública, Checkout y webhook; ojo con la suscripción de oferta frente a `syncSubscription`, docs/OFFERS.md); `TERMS_VERSION` cuando se integre la unidad de términos; auditoría de seguridad y de privacidad de OFFERS; aplicar la migración y probar contra Supabase real (no verificado).
## Plataforma, OFFERS O1 tercera ronda de la auditoría de seguridad (06/12/2026, rama offers-o1, sin integrar)
- Hecho (prueba primero, `offers-hardening-r3` y las de la puerta en rojo antes): R3-1 el barrido respeta el pago en curso y la cancelación lo avisa; R3-2 contrato de enrutado y de devoluciones reescrito (fallar el evento si la base aún no confirma la oferta, confirmar por el historial de sesiones de Stripe, PaymentIntent de la primera factura al marcar el pago, toda devolución a `offer_refunds`); R3-3 marca de baja de suscripción por el personal; R3-4 `OFFER_RECURRING_PORTAL_READY` y corrección del texto sobre el portal (depende de PLANUI, rama `planui`); detalles menores (id de devolución con otro PaymentIntent, borrador por `updated_at`, `offer_lookup_by_stripe` solo del webhook, desacuerdo metadata/base como alerta).
- Fusión de feat/plataforma (EPR, GPSR, text_caps): `app-domain-migration.test.ts` toma la versión genérica de la rama (revierte en orden inverso todas las migraciones posteriores que dependen del dominio, entre ellas ofertas) y se comprueba que ofertas está entre ellas.
- Pendiente: O2 y O3 con el contrato actualizado; integrar PLANUI y entonces poner `OFFER_RECURRING_PORTAL_READY = true`; decisión de plazos.
## Plataforma, OFFERS O1 segunda ronda de la auditoría de seguridad (06/12/2026, rama offers-o1, sin integrar)
- Hecho (prueba primero, `offers-hardening` 21 de 21 en rojo antes): F1 devolución por PaymentIntent y solo total (`offer_mark_refunded`, tabla `offer_refunds`); F2 solo `payment_status = paid`; F4 sesión `failed`; F5 tabla de enrutado de eventos y `offer_lookup_by_stripe` / `offer_bind_payment_intent`; F6 `createServiceCheckout` rechaza filas con `offer_id` (la fila de la oferta solo nace del webhook ya pagada); F7 sal por oferta en la huella; F8 cancelación automática de aceptadas sin pagar (14 días) y borradores (90), plazos provisionales; N1 a N5 (INSERT limpio, expiración acotada, pagador no nulo, todas las sesiones abiertas al cancelar, 22007 como dato no válido, rutas y notas del documento, título y partidas borrados al anonimizar). F3 queda documentado como dependencia de PLANUI con la regla del webhook sobre bajas de cuotas de oferta no iniciadas por ECC.
- Fusión de feat/plataforma (U7, U8, IMPORTS, arreglo de build): `app-domain-migration.test.ts` revierte ahora billing, cron y ofertas en el orden inverso y los reaplica en el directo.
- Pendiente: O2 y O3 con el contrato actualizado de docs/OFFERS.md; PLANUI (portal sin `subscription_cancel`); decisión de plazos.
## Plataforma, OFFERS O1 ronda de correcciones tras la auditoría de seguridad y privacidad (06/12/2026, rama offers-o1, sin integrar)
- Hecho: todos los hallazgos del informe, con la prueba primero. M3 anonimización auditada y purga programada (plazos provisionales, funciones `offer_unpaid_retention_days` y `offer_paid_retention_days`). M4 historial de sesiones, `reusableSession` obligatoria documentada, segundo cobro y cobro de oferta cancelada devueltos por el webhook. L1 sin hora del llamante. L2 correo en minúsculas ASCII. L3 listado con administrador y auditoría. L4 enlace con correo enmascarado y estados finales mínimos. L5 y L6 documentados para O2 y O3 (caducar la sesión al cancelar; aal2 antes de aceptar y pagar). L7 disparador más estricto. L8 sin parámetro de origen. L9 usuario en `offer_set_checkout_session` y validación del pago. Detalles menores: errores específicos, topes de importe, clave de idempotencia acotada, sesión nula rechazada, reenvío de oferta vencida rechazado, estados `declined` y `refunded`. Referencia correlativa: aceptada (nada se autoriza por ella), anotado en docs/OFFERS.md. Se fusionó feat/plataforma (D1, LEGAL, CRON, VATEST) conservando ambos lados de los documentos.
- Contrato nuevo para O2 y O3 (docs/OFFERS.md): `cancelOffer` devuelve la sesión abierta que hay que caducar en Stripe; `declineOffer` va con la devolución íntegra; `listOffers` y el resto reciben el administrador; el webhook llama a `recordOfferSession` y después a `markOfferPaid` con subtotal, moneda y `client_reference_id`, y devuelve el cobro si el resultado es `duplicate` o `not_payable` o si salta `payment_mismatch`; `purgeDueOffers` va al registro de cron tras `expireDueOffers`.
- Pendiente: O2 y O3; decisión del propietario y del letrado sobre los plazos de conservación; `TERMS_VERSION`; aplicar la migración y probar contra Supabase real (no verificado).
## Plataforma, unidad TEAM usuarios de la empresa: backend (06/12/2026, integrada en feat/plataforma)
- Hecho: migración `20261206120000_team.sql` (+ reversión), `entity_invitations` y `entity_team_events`, funciones `team_*`, `src/server/team/*`, correo `entity_invite` (es y en), trabajo de caducidad `src/server/cron/jobs/team.ts` y docs/TEAM.md. Pruebas PGlite del esquema (RLS, plazas con pendientes, rotación del enlace, aceptar con otro correo, protecciones del propietario, caducidad, reversión), del servicio y del correo.
- Para el integrador: ficheros compartidos tocados con cambios mínimos: `rls-isolation.test.ts` y `mfa-rls.test.ts` (tablas nuevas), `foundations-migration.test.ts` (7 funciones `team_*` ejecutables por `authenticated`), `app-domain-migration.test.ts` y `app-domain-rls.test.ts` (escrituras en `entity_members` como propietario de la base, porque `service_role` ya no puede; reversión y reaplicado con TEAM), `src/server/email/deliver.ts` (tipo `ExternalEmailKind`) y `src/server/cron/jobs/purge.ts` (`callPurge` exportada). Falta registrar `teamInvitationsExpire` en `src/server/cron/registry.ts`.
- Pendiente: pantallas `/app/equipo/` y `/invitacion/[token]/` con la cookie `ecc_invite` (contrato en docs/TEAM.md), ratificar las decisiones de docs/TEAM.md (aal2 = `mfa_ok`, el admin no concede admin; la pista del correo ya la decidió el propietario), segunda revisión de seguridad y de privacidad tras la ronda de correcciones, aplicar la migración y probar contra un Supabase de pruebas.
- Segunda ronda (06/12/2026, N1, N2, L4, lista, registro del trabajo, supresión, `resent_by`, dirección alineada con `isValidAddress`, `inviter_name`): ver docs/TEAM.md y docs/CHANGELOG.md. Pendiente de integrar: el fallo de `admin-helpers.test.ts` (acciones `offer.*` fuera del filtro de auditoría) viene de la rama de ofertas, no de TEAM.
- Ronda de correcciones de la auditoría (06/12/2026): M1 (sin origen en el enlace), M2 (contrato de aceptación con POST), M3 (revocar al dejar de ser admin, pista del correo, `invited_by`, `invitation_id`), L1 a L6 (bloqueo de plazas, reloj del barrido, tope por dirección y enfriamiento, saneado de nombres desde la base, solo ASCII, `email_key` como dato personal), I1, I2, I4, I5 (traza 90 días, token en la ruta). Detalle en docs/TEAM.md y docs/CHANGELOG.md.
## Plataforma, IMPORTS núcleo de lectura (05/12/2026, rama `imports` sobre feat/plataforma)
## Plataforma, PLANUI plan, suscripción y baja (05/12/2026, integrada en feat/plataforma tras tres rondas de seguridad)
- Pendiente antes de abrir el cobro (re-auditoría de f28ceeb, N1-N3 bajos): atar la marca `ecc_cancel` a la cancelación concreta guardando `canceled_at` de Stripe y exigiendo que coincida al reactivar, y que el webhook borre la marca cuando la suscripción deje de estar cancelándose; mientras tanto rige la regla del manual en docs/BILLING.md. Informativo: `admin_list_subscriptions` no devuelve `cancel_at`.
- Hecho: `/app/plan/`, `/app/plan/cambiar/`, `/app/suscripcion/`, flujo de baja en la app y reactivar, cambio mensual a anual con vista previa, `PLAN_TAB_ENABLED = true`, URLs de vuelta de Stripe a `/app/suscripcion/`, portal sin `subscription_cancel`, migración `20261205140000_subscription_events.sql` + reversión, pruebas unitarias (acciones, baja y validación del motivo, idempotencia, cambio de periodo, migración en PGlite, copy) y E2E `tests/e2e/plan.spec.ts` (cobro cerrado y, con `E2E_BILLING_OPEN=1`, abierto; axe, teclado, anchos 320 a 1920, tarjetas de igual altura). Detalle y decisiones en docs/BILLING.md.
- Ronda de auditoría (seguridad y visual) aplicada: ver docs/BILLING.md («Ronda de auditoría») y docs/LEGAL-REVIEW.md (comentario de baja y cláusula de contacto). Pruebas nuevas: `tests/unit/plan-audit-fixes.test.ts`, `tests/unit/plan-usage-meters.test.ts`. Pendiente: purga a los 24 meses de `subscription_events.comment` (hoy a mano) y confirmar el plazo con el letrado.
- Segunda ronda de auditoría (R1, R3 a R6) aplicada sobre `feat/plataforma` fusionada (D4, EPR y GPSR, text_caps): detalle en docs/BILLING.md («Ronda de auditoría»). La migración `20261205140000_subscription_events` añade ahora `subscriptions.cancel_at` (sigue sin aplicar en ningún proyecto). Pruebas: `tests/unit/plan-audit-r2.test.ts` y E2E de `plan.spec.ts` (R3 y R5).
- Decisión de diseño (sin preguntar): con la puerta cerrada se oculta toda compra y se muestra el plan vigente (Gratis) con el uso sin topes y el enlace a comparar planes.
- Pendiente (propietario/operaciones): volver a ejecutar `scripts/stripe-setup.mjs` al desplegar (quita la baja del portal), aplicar la migración, comprobar en modo de prueba los permisos de la clave restringida para `subscriptions.update` e `invoices.createPreview`, y mostrar `admin_list_cancellations` en el panel (U8). Anual a mensual no se ofrece en la app.
## Plataforma, unidades EPR y GPSR backend (06/12/2026, integrada en feat/plataforma)
- Hecho: migraciones `epr_quantities` y `products` con reversiones y pruebas RLS en PGlite, módulos puros `epr-summary` y `gpsr-checklist` (versiones `2026.12-e1` y `2026.12-g1`, revisión pendiente), servicios con dependencias inyectadas y pruebas. Detalle y contrato para las pantallas en docs/APP-DESIGN.md §2.12.
- Auditoría de seguridad de d414f1d corregida (F1 a F8 y menores; detalle en docs/APP-DESIGN.md §2.12.1): sin fallo de autorización; topes de texto sin recortar (migración nueva `20261206150000_text_caps.sql`), disparador AFTER ROW, clave foránea compuesta, cantidades ambiguas, paginación, sembrado completo. Rama fusionada con feat/plataforma (U7, U8, IMPORTS).
- Pendiente: pantallas `/app/epr/` y `/app/productos/`; derecho por plan (D3); decisión del propietario sobre quién escribe (APP-DESIGN §8.19); lista de categorías EPR y periodicidad por país, verificadas por el letrado; revisión de los textos (docs/LEGAL-REVIEW.md); aplicar y probar las migraciones contra un Supabase real (no verificado).

## Plataforma, D4 empresas del área privada (05/12/2026, integrada en feat/plataforma)
## Plataforma, D8 documentos del área privada (05/12/2026, revisada el 06/12/2026 tras la auditoría de seguridad; rama `d8` sobre `d4`, fusionada con feat/plataforma, sin integrar)
- Hecho: `/app/documentos/` (lista paginada de 20 en 20 en el servidor, estado vacío, subida con progreso, aviso de solo lectura para `viewer`) y `/app/documentos/[id]/` (datos, descarga, edición de nombre, categoría y caducidad, borrado con confirmación), entrada de menú «Documents/Documentos». Subida por `POST /api/app/upload/documentos/?entity=` (fuera del proxy por su tope de 128 KB; la guarda es entera de la ruta y una prueba lo exige para toda ruta de `api/app/upload/`): mismo origen, sesión con 2FA, rol `member`, límite por titular, 2 subidas simultáneas por persona antes de las 4 del proceso, cuerpo con plazos (10 s sin datos, 60 s en total), tipo real por los bytes (PDF, JPEG, PNG, WebP), PDF revisado por dentro en un hilo con plazo (lector hacia delante de coste lineal, F1 y F4), nombre de objeto `<empresa>/<uuid>.<ext>` hecho en el servidor y almacenamiento del plan. **El servidor es el único escritor del bucket** (F3, D-073): `storage-writer.ts` guarda el objeto y da de alta la fila con `document_register` (solo `service_role`, exige el objeto con su tamaño); `document_delete` se niega mientras el objeto exista (F2); CHECK del título (F7); `admin_document_retention_set` no marca como probatorio un documento sin objeto (F6). Descarga con enlace firmado de 60 s como adjunto. Pruebas: `documents-pdf` (con presupuesto de tiempo), `documents-client-migration`, `documents-writer`, `documents-upload`, `documents-core`, `documents-lib`, `upload-routes-coverage`, E2E de la lista, la subida, la paginación y el borrado. Contrato y límites en docs/APP-DESIGN.md §1.6; decisión D-073.
- Pendiente: probar contra Supabase real (migración, `metadata.size` de `storage.objects`, `exists` y `remove` de storage-js; el tope de filas de PostgREST); **barrido de objetos huérfanos con clave de servicio (CRON; añadido a docs/LAUNCH-PLAN.md)**; **U10 y `delete_entity` deben barrer el prefijo `<entity_id>/` del bucket `entity-documents`**, no solo los objetos con fila; el integrador debe poner `module.documentos` a construido en `src/content/feature-build.ts` y fijar el número de decisión (D-073 elegido porque D-072 es de LEGAL-2); aviso de caducidades en Inicio y calendario (D5/D10); textos en fr, de, it y nl; el uso de almacenamiento de la pantalla es el de la empresa y el tope de plan cuenta todas las del propietario; revisión jurídica de qué datos personales llevan los documentos; el enlace firmado deja cambiar el nombre sugerido de la descarga durante 60 s (F10, sin impacto).
## Plataforma, D4 empresas del área privada (05/12/2026, rama `d4` sobre feat/plataforma y U6, sin integrar)
- Hecho: `requireEntity`/`requireEntityAccess`/`loadEntityState` (`src/server/app/entity.ts`), lógica pura en `entity-core.ts`, perfil de cumplimiento en `compliance-profile.ts`, acciones `createEntity`, `updateEntity`, `selectEntity`, alta en `/app/bienvenida/` y `/app/equipo/nueva/`, `/app/equipo/`, selector del marco, `/app/ajustes/empresa/`. Contrato y decisiones en docs/APP-DESIGN.md §1.5.
- Con las páginas públicas de planes de U7, «Ver planes» del aviso de límite apunta a `/planes/` y `/en/plans/` (`plansHref`).
- Ronda de auditoría de D4 (seguridad y visual) aplicada: ver docs/APP-DESIGN.md §1.5, «Contrato para D5 a D9».
- Pendiente: probar contra Supabase real (`create_entity`, RLS de `entities`/`entity_members`, el disparador `plan_limit:entities`, que hoy no limita porque `plan_limit` es el stub de D1 hasta D3/U7); `plansHref` apunta al adelanto de la portada hasta que PLANUI cree la página; borrar empresas (`delete_entity` y los documentos, con D8) y usuarios (TEAM); textos en fr, de, it y nl; D5 a D9 usan `requireEntity`.
## Plataforma, IMPORTS núcleo de lectura (05/12/2026, integrada en feat/plataforma)
- Hecho: `src/lib/import/` con lector CSV por flujo (30 MB y 300.000 filas aplicados al leer, BOM, separador detectado, comillas, CRLF), lectores de Amazon (informe de transacciones de IVA) y Shopify (pedidos) por lista blanca de columnas, detección de formato por cabeceras y salida `SalesAggregate` idéntica a la de VATEST. Pruebas con fixtures sintéticos (inyección de fórmulas, columnas personales descartadas, límites). Detalle en docs/APP-DESIGN.md §5.4 bis.
- Pendiente: ruta de subida, aviso de encargado, `sales_import_commit` v2 y migración `sales_aggregates` (columna `currency`, `net_cents` con signo), tras el marco `/app/` y D7. Los nombres de columna no están verificados: hacen falta informes reales anonimizados de Amazon y Shopify. Al integrar, `types.ts` y `vat-estimate.ts` deben quedar con un solo origen del tipo.
## Plataforma, U8 superadmin sobre Supabase (05/12/2026, integrada en feat/plataforma)
- Revisión (05/12/2026): corregidos los hallazgos de la auditoría de U8 (bucle MFA, cobertura, auditoría de leads y de asignaciones, 404 neutra, origen detrás de proxy, CSV); detalle en docs/PLATFORM-PORT.md. Sin aplicar la migración ni tocar un Supabase real.
- Segunda revisión de U8 (05/12/2026): red de seguridad de la guarda en todo `src` (rutas servidas en `/admin` fuera de `(panel)`, listas cerradas de importadores del cliente de servicio y de módulos `"use server"`, exportaciones de las páginas), la 404 de un no-admin sale del proxy y es idéntica a la del anónimo (E2E con Supabase simulado), comprobación de origen con la regla exacta de Next, factor TOTP vinculado a la fila de staff (`staff.totp_factor_id`) y procedimiento del primer administrador endurecido, asignación sin cambio no se audita. Typecheck, 1568 unitarias y build en verde; sin aplicar migraciones ni tocar un Supabase real. Detalle y nota para el integrador en docs/PLATFORM-PORT.md (U8).
- Tercera revisión de U8 (05/12/2026) y fusión de feat/plataforma: listas «pendiente de fusionar» sin exención, análisis de importaciones más estricto, proxy con redirección fija al desafío MFA para el administrador verificado, pruebas sin flaky, ruta del cron revisada (CRON_SECRET + concesión) y pasada a la lista revisada; conflicto de `acceso/mfa/page.tsx` resuelto conservando el desafío de U8 (TOTP reciente hacia /admin, cerrar sesión) y «Has entrado como» de U4. Decisión D-071 (vinculación del factor TOTP; U7 reserva D-068 a D-070 en su rama).
- Hecho: `requireAdmin()` (staff `admin` activo, aal2 con TOTP de menos de 12 h, factor anterior al rol) en layout, páginas, acciones y handlers de `/admin`; secciones de usuarios, suscripciones, expedientes, encargos, auditoría y sistema; migración `20261205120000_admin.sql` con reversión; pruebas de rechazo a no-staff y aal1 en cada punto de entrada y 39 sobre PGlite. Typecheck, 1441 unitarias y build en verde. Detalle en docs/PLATFORM-PORT.md (U8).
- Pendiente: aplicar las dos migraciones en el proyecto Supabase de ECC y dar de alta al primer administrador (procedimiento en PLATFORM-PORT); sección Planes y cortesías al integrar U7; envío de correo al responder un expediente; retirar la Basic Auth de `/admin` cuando el propietario lo decida; E2E con sesión de personal (U11); migrar los leads en ficheros a una tabla.

## Plataforma, unidad LEGAL condiciones y encargo de tratamiento (05/12/2026, ronda de correcciones)
- Hecho: `/condiciones/`, `/en/terms/`, `/encargo-tratamiento/` y `/en/dpa/` (`TERMS_VERSION` 2026-12-05), borradores para el letrado: **noindex, fuera del sitemap y sin enlaces en el pie ni en la privacidad** mientras la plataforma esté cerrada y el texto sin aprobar (`legalDocsPublished()`, `src/content/legal/visibility.ts`); accesibles por URL. Política de privacidad (es) y aviso (en) ampliados con la plataforma (`src/content/legal/privacy-platform.ts`); `PRIVACY_POLICY_VERSION` sin subir. Encargo: subencargados reducidos a Supabase, Hostinger y Resend (Stripe y Google, en la privacidad), art. 28.3 completado, garantías del cliente, transferencias, bloqueo y copias. Condiciones: sin importes, ECC definida, plazos [X] para el encargo (D-045), reembolsos proporcionales, idioma sin decidir. Test que ata el hash del texto a `TERMS_VERSION`.
- Pendiente (otras ramas): LEGAL-2 (docs/LAUNCH-PLAN.md §2.7): aceptación con `TERMS_VERSION` en el alta y en las ofertas, migración `terms`, enlace en Stripe Checkout; obligatorio antes de abrir.
- Pendiente (propietario y letrado): región, entidad contratante y acuerdo de tratamiento de cada proveedor; plazos entre corchetes; reembolsos y responsabilidad; dato registral; contraparte del encargo profesional; prevalencia de idioma; Ley de Datos (cap. VI); plazo del registro de auditoría; subir `PRIVACY_POLICY_VERSION` (con la migración de aceptación). Detalle en docs/LEGAL-REVIEW.md.

## Plataforma, VATEST módulo de estimación de IVA (05/12/2026, rama de la unidad sobre feat/plataforma + D1)
- Hecho: `src/rules/vat-estimate.ts` (puro, `VAT_ESTIMATE_VERSION 2026.12-v4`, con huella en `tests/unit/vat-estimate-fingerprint.test.ts` tras la revisión independiente) y `tests/unit/vat-estimate.test.ts`; contrato de entrada `SalesAggregate` para IMPORTS y descripción en docs/APP-DESIGN.md §4.8. Sin pantalla ni base de datos.
- Pendiente: la pantalla (tras el marco `/app/` y IMPORTS); textos en fr, de, it y nl; preguntas de §4.8 ya anotadas en LEGAL-REVIEW (artículo del umbral en la LIVA, mes del cruce, stock en otro Estado, tipos reducidos, contraste de los 27 tipos con TEDB).
- Integración: fusionada con feat/plataforma (D1, LEGAL y CRON incluidas): typecheck limpio y 1682 pruebas unitarias en verde, incluida la reversión de D1.

## Plataforma, U6 marco de /app/ y pestañas genéricas (05/12/2026, rama de la unidad, construida sobre U4, sin integrar)
## Plataforma, U6 marco de /app/ y pestañas genéricas (05/12/2026, integrada en feat/plataforma tras cuatro rondas de seguridad)
- Hecho: marco de `/app/` (barra lateral y menú móvil), Inicio, Ajustes (perfil de empresa), Seguridad (enlace por correo para poner una contraseña nueva, 2FA con todos los factores, último acceso, cierre global con aviso si falla), incorporación para quien entra con Google (`/app/bienvenida/`, contrato `onboarding_step = 'done'` con U4) y 404 propio, en inglés y español, con `nav-config.ts` tipado (una línea por pestaña) y la pestaña de plan oculta tras `PLAN_TAB_ENABLED` (U7). Detalle y decisiones técnicas en docs/PLATFORM-PORT.md (U6). Revisión de seguridad y de código corregida (05/12/2026; U4 fusionada con c52d87b). Typecheck, 1184 unitarias y build en verde; E2E `app-shell.spec.ts` 39/39 con un Supabase simulado (axe sin violaciones a 390 y 1280 px; sin desbordes a 320, 375, 768, 1024 y 1280 px) y `auth-platform.spec.ts` 33/33.
- Ronda final (05/12/2026): fusionada `feat/plataforma` (5780e30); maquetación medida (D1 a D8 y objetivos táctiles), R1 (código contra cada factor TOTP), R2 (enlace propio con presupuesto por titular), M2 (docs/EMAIL.md) y los menores de la revisión de código. Detalle y medidas en docs/PLATFORM-PORT.md (U6, «Ronda final»).
- Pendiente: probar contra Supabase real (sesión, factores, cierre global, enlace de contraseña); PLANUI (no U7) pone `PLAN_TAB_ENABLED = true` y crea `/app/plan/`; D4–D9 añaden sus pestañas con una línea en `APP_NAV` y `requireAppUser` en cada página; derechos de datos (U10) en Ajustes; listado de sesiones solo si se decide registrar accesos.

## Correo de contacto único (05/12/2026, rama feat/plataforma, D-067)
- Hecho: comercial@asesoriafiscalecommerce.es en todo el sitio, la plataforma, los correos y `.env.example`; los enlaces a la web de praetoriaabogados.es no cambian.
- Pendiente (propietario): crear el buzón en Hostinger, poner `EMAIL_TEAM_TO` y `EMAIL_REPLY_TO` en Hostinger y verificar el dominio en Resend.

## Integración de main 0.12.2–0.12.9 en la plataforma (05/12/2026, rama feat/plataforma)
- Hecho: la rama de la plataforma incorpora lo publicado en `main` (ajustes SEO, GA4 con consentimiento, artículos nuevos, enlazado interno automático, enlaces a Praetoria, menú móvil, `@id` del despacho). Versión de la rama: 0.13.0-plataforma.0. Las decisiones de la plataforma pasan de D-054…D-058 a D-062…D-066 (tabla en docs/DECISIONS.md y docs/PLATFORM-PORT.md); D-054…D-061 son las de `main`.
- Pendiente: aplicar la misma tabla a las ramas de unidades abiertas antes de la integración.

## Plataforma, unidad CRON mantenimiento periódico (05/12/2026, integrada en feat/plataforma)
- Integrada en feat/plataforma (05/12/2026) tras la segunda revisión de seguridad (titular de la concesión, topes de 10 s, errores cerrados); typecheck, unitarias y build en verde tras la fusión.
- Hecho: `POST /api/cron/housekeeping/` protegida por `CRON_SECRET`, registro tipado de trabajos aislados (`src/server/cron/`), purgas de `email_log` y `advisory_requests`, exención en staging, `.env.example`, `docs/OPERATIONS.md` y pruebas unitarias (autenticación, 405, aislamiento, sin datos personales, proxy).
- Revisión de seguridad aplicada (F1-F7): concesión `app_private.cron_runs` (migración nueva `20261205130000_cron.sql`, sin aplicar), `ctx.signal` con `.abortSignal()`, `CronJobError.detail` cerrado, `CRON_SECRET` recortado y sin espacios internos, 401 con `WWW-Authenticate`, `cron` en `/api/health`, `docs/OPERATIONS.md` corregido (reintentos, cabecera con `curl -H @archivo`).
- Pendiente: que el propietario genere `CRON_SECRET` y programe la llamada diaria en Hostinger; aplicar la migración de U2 y probar las purgas contra el Supabase real (no verificado); añadir con una línea cada uno los trabajos de U10 (borrado reanudable) y D10 (avisos de plazos); U7 mantiene `/api/stripe/reconcile/` con `BILLING_CRON_SECRET`.

## Plataforma, U4 acceso, registro, Google y recuperación (05/12/2026, integrada en feat/plataforma)
- Integrada en feat/plataforma (05/12/2026) tras la re-auditoría de seguridad: typecheck, 1427 unitarias (1 omitida), build y E2E `auth-platform.spec.ts` 33/33 en verde tras la fusión. Pendiente antes de abrir: limitador persistente y endurecido (R1 y R2 de la re-auditoría), correo propio para el reenvío sobre una cuenta pendiente (R3), prueba de la nota de reenvío (R7) y los ajustes de Supabase del propietario (docs/LAUNCH-PLAN.md, apartado 7).
- U6, re-auditoría de seguridad G1 a G3 aplicada (detalle en docs/PLATFORM-PORT.md, U6): orden de retirada de factores, tope de 3 intentos y corte ante errores que no son código incorrecto, reserva en `email_log` antes de `generateLink`. Límite residual: la recuperación pública no puede reservar antes de generar el enlace y con varias instancias el tope duradero podría rechazar después. Probado con dobles que modelan la bajada a aal1 de GoTrue; no probado contra un GoTrue real.
- Hecho: rutas de acceso, registro con datos de empresa, recuperación, segundo factor, aceptación legal, confirmación y callback, en inglés y español, con raíz de layout propia. Detalle en docs/PLATFORM-PORT.md (U4). Typecheck, 1002 unitarias y build en verde; E2E `auth-platform.spec.ts` 33/33 con un GoTrue simulado.
- Revisión de U4 corregida (auditoría de seguridad S1 a S4, H1 a H3 y revisión de código C1 a C7; detalle en docs/PLATFORM-PORT.md). Typecheck, 1064 unitarias y build en verde. E2E del navegador no repetido tras los cambios (sin navegador de Playwright instalado en este entorno); el servidor compilado se probó con curl (enlaces acceso↔registro con `?next=`, redirección de /recuperar/nueva/ sin sesión).
- Re-auditoría de U4 corregida (05/12/2026): enlace de «Reenviar» válido tras la contraseña aleatoria, datos de empresa del pre-registro borrados, tope diario antes de rotar el token, E2E sin puerto fijo y ajustes de Supabase documentados (docs/PLATFORM-PORT.md y docs/AUTH-GOOGLE.md). Pendiente del propietario: activar en el proyecto de ECC «Require current password when updating» y las tres notificaciones de seguridad; decidir un CAPTCHA antes de abrir la plataforma.
- Pendiente: probar contra Supabase y Google reales (docs/AUTH-GOOGLE.md; en especial la hipótesis de S1 sobre `created_at` y `confirmation_sent_at` de GoTrue); no encender `NEXT_PUBLIC_PLATFORM_OPEN` antes de U6; incorporación de empresa para quien entra con Google (U6); revisión jurídica de los textos de aceptación; integrar y abrir la plataforma.

## Plataforma, U1 diseño y kit de interfaz (03/12/2026, rama feat/plataforma)
- Hecho: paleta azul tinta y cobre en globals.css, tipografía editorial autoalojada, kit de interfaz y formularios portados de AFD con tokens de ECC, docs/DESIGN.md actualizado. Typecheck, unitarias y build en verde; axe sin avisos de contraste en 9 páginas a 390 y 1280 px.
- Pendiente: parámetro opcional de recorte en `Logo` si el propietario quiere eliminar el matiz del recorte en el pie; el resto de unidades de docs/PLATFORM-PORT.md.

## Plataforma, D1 migración de dominio (03/12/2026, rama de la unidad sobre feat/plataforma)
- Hecho: `supabase/migrations/20261203230000_app_domain.sql` y su reversión, con pruebas RLS y de migración en PGlite. Diferencias con el diseño en docs/APP-DESIGN.md §2.11. Sin aplicar en ningún proyecto.
- Hecho: arreglos de la auditoría de seguridad de 13548f4 en la misma migración (APP-DESIGN §2.11, último bloque), cada uno con su prueba. Recomendación de `db-max-rows` en docs/PLATFORM-PORT.md. Pregunta nueva al propietario: APP-DESIGN §8.18 (acceso del profesional desde `requested`).
- Hecho: arreglos F1–F4 y guarda de lectura del bucket de la segunda auditoría (sobre 38d3d94), en la misma migración y con su prueba (APP-DESIGN §2.11, último bloque).
- Hecho: arreglos N1–N7 de la tercera auditoría (sobre 30c1084): lectura del bucket por índice en lugar de O(n²), confusables y falsos positivos de los nombres reservados, orden de bloqueo de `admin_registrations_hand_back`, `documents.engagement_id` RESTRICT (APP-DESIGN §2.11, bloque N1–N7).
- Pendiente: D3 redefine `app_private.plan_limit`; D11 y D9, las funciones de registros y pagos del backoffice; U7, sus métricas de uso; U10, exportación y borrado de las tablas nuevas.
## Plataforma, U9 portadas / y /en/ (04/12/2026, rama feat/plataforma)
- Hecho: el propietario pidió no cambiar mucho la portada; se descartó el rediseño y se mejoró la anterior: franja de confianza con datos comprobables, adelanto de plataforma y planes (`src/components/home/plans-teaser.tsx`, `src/content/plans.ts` con versión inglesa), formulario «Avísame cuando abra» (`funnel: "notify"`), «Lo que nunca hacemos» (`src/content/commitments.ts`), preguntas frecuentes nuevas y textos corregidos. Lo mismo en /en/ (adelanto y compromisos). Pruebas `tests/unit/plans.test.ts`, `tests/unit/home.test.ts` y E2E de las dos portadas (aviso y enlaces internos).
- Pendiente: /planes/ y /registro/ (U7 y U4: cambiar `PLANS_PAGE` y `REGISTER_ROUTE_READY`; un test lo exige); encender `NEXT_PUBLIC_PLATFORM_OPEN` cuando abra la Fase 1; revisión jurídica de los textos nuevos (docs/LEGAL-REVIEW.md).

## Meta descriptions a 155 caracteres (05/12/2026, rama feat/plataforma)
- Hecho: las 31 meta descriptions que pasaban de 160 caracteres (portadas /fr/, /de/, /it/ y /nl/ incluidas) quedan en 155 o menos en las seis lenguas; title, H1 y slug sin cambios. `tests/unit/meta-descriptions.test.ts` lo vigila. Comprobado también en el HTML generado por el build: 144 páginas con descripción, ninguna de más de 160.
- Pendiente: revisión lingüística nativa de las descripciones fr/de/it/nl, junto con el resto de esas páginas.
## Plataforma, U7 cobro con Stripe y /planes/ (05/12/2026, integrada en feat/plataforma)
- Hecho: `src/server/billing/*`, `/api/stripe/{webhook,reconcile}`, migración `20261204100000_billing.sql` (exige la de D1; sin aplicar), derechos y límites por plan, `scripts/stripe-setup.mjs`, `docs/BILLING.md`, páginas `/planes/` y `/en/plans/` (CSP estricta, hreflang). Cobro apagado por defecto. Detalle y puntos de integración en docs/PLATFORM-PORT.md (U7).
- Hecho (revisión y auditoría de seguridad, mismo día): arreglos R1-R9 y S1-S4 con sus pruebas (`tests/unit/billing-hardening.test.ts` y ajustes); la rama ya incluye D1 y la prueba de reversión cubre el cobro. Detalle en docs/BILLING.md y docs/PLATFORM-PORT.md.
- Hecho (segunda revisión, 05/12/2026): A1-A11 del cobro con pruebas que fallaban antes (`tests/unit/billing-u7-fixes.test.ts`; el doble de Stripe sigue su regla de idempotencia), D-069 (sin «Próximamente»; puerta de lanzamiento `npm run release:gate`: hoy bloquea abrir la plataforma porque quedan funciones por construir, ver `src/content/feature-build.ts`), D-070 (Control 29 €/mes o 290 €/año; el propietario crea los Prices a mano según docs/BILLING.md), maquetación y textos de las tarjetas.
- Pendiente: integrar (ya sobre D1); sin verificar contra Stripe real (cuenta de prueba, Stripe Tax, webhook firmado); revisión fiscal de D-065 antes del cobro real; pantallas que llaman a las acciones (U6, U8, D9) y `plan-matrix.ts` (D3 reducido).

## Plataforma, U9 portadas / y /en/ (04/12/2026, rama feat/plataforma)
- Hecho: el propietario pidió no cambiar mucho la portada; se descartó el rediseño y se mejoró la anterior: franja de confianza con datos comprobables, adelanto de plataforma y planes (`src/components/home/plans-teaser.tsx`, `src/content/plans.ts` con versión inglesa), formulario «Avísame cuando abra» (`funnel: "notify"`), «Lo que nunca hacemos» (`src/content/commitments.ts`), preguntas frecuentes nuevas y textos corregidos. Lo mismo en /en/ (adelanto y compromisos). Pruebas `tests/unit/plans.test.ts`, `tests/unit/home.test.ts` y E2E de las dos portadas (aviso y enlaces internos).
- Pendiente: /planes/ y /registro/ (U7 y U4: cambiar `PLANS_PAGE` y `REGISTER_ROUTE_READY`; un test lo exige); encender `NEXT_PUBLIC_PLATFORM_OPEN` cuando abra la Fase 1; revisión jurídica de los textos nuevos (docs/LEGAL-REVIEW.md); las meta descriptions de /fr/, /de/, /it/ y /nl/ pasan de 160 caracteres (no tocadas).

## Plataforma, D1 migración de dominio (03/12/2026, rama de la unidad sobre feat/plataforma)
- Hecho: `supabase/migrations/20261203230000_app_domain.sql` y su reversión, con pruebas RLS y de migración en PGlite. Diferencias con el diseño en docs/APP-DESIGN.md §2.11. Sin aplicar en ningún proyecto.
- Hecho: arreglos de la auditoría de seguridad de 13548f4 en la misma migración (APP-DESIGN §2.11, último bloque), cada uno con su prueba. Recomendación de `db-max-rows` en docs/PLATFORM-PORT.md. Pregunta nueva al propietario: APP-DESIGN §8.18 (acceso del profesional desde `requested`).
- Hecho: arreglos F1–F4 y guarda de lectura del bucket de la segunda auditoría (sobre 38d3d94), en la misma migración y con su prueba (APP-DESIGN §2.11, último bloque).
- Hecho: arreglos N1–N7 de la tercera auditoría (sobre 30c1084): lectura del bucket por índice en lugar de O(n²), confusables y falsos positivos de los nombres reservados, orden de bloqueo de `admin_registrations_hand_back`, `documents.engagement_id` RESTRICT (APP-DESIGN §2.11, bloque N1–N7).
- Pendiente: D3 redefine `app_private.plan_limit`; D11 y D9, las funciones de registros y pagos del backoffice; U7, sus métricas de uso; U10, exportación y borrado de las tablas nuevas.
- Pendiente: /planes/ y /registro/ (U7 y U4: cambiar `PLANS_PAGE` y `REGISTER_ROUTE_READY`; un test lo exige); encender `NEXT_PUBLIC_PLATFORM_OPEN` cuando abra la Fase 1; revisión jurídica de los textos nuevos (docs/LEGAL-REVIEW.md).

## Meta descriptions a 155 caracteres (05/12/2026, rama feat/plataforma)
- Hecho: las 31 meta descriptions que pasaban de 160 caracteres (portadas /fr/, /de/, /it/ y /nl/ incluidas) quedan en 155 o menos en las seis lenguas; title, H1 y slug sin cambios. `tests/unit/meta-descriptions.test.ts` lo vigila. Comprobado también en el HTML generado por el build: 144 páginas con descripción, ninguna de más de 160.
- Pendiente: revisión lingüística nativa de las descripciones fr/de/it/nl, junto con el resto de esas páginas.

## Plataforma, D1 migración de dominio (03/12/2026, rama de la unidad sobre feat/plataforma)
- Hecho: `supabase/migrations/20261203230000_app_domain.sql` y su reversión, con pruebas RLS y de migración en PGlite. Diferencias con el diseño en docs/APP-DESIGN.md §2.11. Sin aplicar en ningún proyecto.
- Hecho: arreglos de la auditoría de seguridad de 13548f4 en la misma migración (APP-DESIGN §2.11, último bloque), cada uno con su prueba. Recomendación de `db-max-rows` en docs/PLATFORM-PORT.md. Pregunta nueva al propietario: APP-DESIGN §8.18 (acceso del profesional desde `requested`).
- Hecho: arreglos F1–F4 y guarda de lectura del bucket de la segunda auditoría (sobre 38d3d94), en la misma migración y con su prueba (APP-DESIGN §2.11, último bloque).
- Pendiente: D3 redefine `app_private.plan_limit`; D11 y D9, las funciones de registros y pagos del backoffice; U7, sus métricas de uso; U10, exportación y borrado de las tablas nuevas.

## Posición actual
Versión 0.7.0 en `main` y `develop`, subida a petición del usuario (30/11/2026); antes, 0.6.0 con la captación internacional 0.5.0. Publicada en asesoriafiscalecommerce.es en modo producción; Search Console verificado, sitemap leído (11 URL) y 10 indexaciones solicitadas el 29/11/2026. Lista para desplegar en Hostinger como Node.js Web App desde `main` (docs/DEPLOY-HOSTINGER.md). Pendiente: acceso a Hostinger, clave de Resend y revisión jurídica.

## Plataforma D-062, unidad U5 (correo, sin integrar ni activar)
- `src/server/email/` portado de AFD con la marca de ECC, plantillas de Supabase en `supabase/templates/` y docs/EMAIL.md. Pendiente de integrar: tabla `email_log` y `email_log_claim` (U2), rutas y acciones de acceso (U4) y de seguridad (U6); `EMAIL_FROM` y verificación del dominio en Resend (propietario).

## Hecho en 0.12.0 (02/12/2026)
- SEO (D-052): DinoRANK con 30 palabras clave en seguimiento y rastreo on page sin errores reales; cinco artículos del plan editorial y enlazado interno. Typecheck, 327 unitarias y build en verde.
- Los cinco artículos, aprobados por el letrado (D-053).
- Siguiente: pedir indexación de los cinco artículos en Search Console cuando estén publicados; revisar posiciones en DinoRANK en una semana; registro de envases en España (sin canibalizar /servicios/epr-registro-envases/), plazos 2027 y primeros enlaces externos.

## Delimitación con AFD (integrada en 0.11.0 desde el PR #66; importes posteriores en D-047)
- Delimitación con Asesoría Fiscal Digital y venta cruzada con necesidad real (D-044). Verificado en local: typecheck, 86 unitarias, build y 23 E2E en verde (1 omitida por diseño), con capturas del bloque en 390 y 1280 px.
- Pendiente del propietario: si la cuota de 49 €/mes del autónomo sigue incluyendo el IRPF o pasa a derivarse; si «asesoría fiscal online» (title actual de la página) se considera frontera; si el plan editorial incluye una pieza de calendario 2027 con otra palabra clave.

## Hecho en 0.11.0 (verificado en la rama, sin publicar)
- Especialización de ECC (D-046): delimitación con Asesoría Fiscal Digital en CLAUDE.md, docs/SEO-SEGMENTATION.md, docs/LEGAL-MATRIX.md; derivación a AFD apagada hasta que su dominio resuelva (NEXT_PUBLIC_SISTER_LIVE).
- Honorarios +20–25 % (D-047). Calendario c3: el 369 no se traslada.
- MCP de cumplimiento (D-048), herramientas en inglés (D-049) e IP de cliente a prueba de fallos (D-050). Cada unidad con revisión independiente y, el MCP, auditoría de seguridad.
- Verificado en la rama: typecheck, 307 unitarias, build y 31 E2E (3 omitidas por entorno).
- Pendiente: U3 (procedencia ?ref=afd, panel y privacidad, #70); Stripe (#67, falta autorizar la cuenta); reglas nuevas (#71); verificar la cadena de proxies de Hostinger antes de producción; revisión jurídica y lingüística del inglés; slugs ingleses con DinoRANK.

## Hecho en 0.10.1 (verificado)
- Revisión visual y favicon (D-043). Typecheck, 77 unitarias, build y 21 E2E en verde (1 omitida por diseño). `scripts/visual-audit.mjs` sin avisos en todo el sitemap de 375 a 1920 px.
- No verificado: a 320 px quedan tres palabras de 28 a 31 letras en alemán y neerlandés («Produktsicherheitsverordnung», «producentenverantwoordelijkheid») que dependen de la separación con guion del navegador; el Chrome de pruebas no trae diccionario.
- SEO con DinoRANK aplicado en titles, una sección nueva y dos canibalizaciones (docs/SEO.md). Pendiente del propietario: dar de alta el proyecto y conectar GSC en DinoRANK, y conseguir los primeros enlaces externos. Siguientes piezas: número IVA intracomunitario, IOSS y Amazon sin ser autónomo.

## Hecho en 0.10.0 (verificado)
- Canales #13 (D-042), herramientas #21–23 (D-041), auditoría axe y Lighthouse #16. 75 unitarias, build y 21 E2E en verde.
- Siguiente: revisión jurídica de las reglas rápidas y de los canales; Search Console con el sitemap nuevo; evaluadores PPWR y buscador de registros oficiales (#22) y estimación arancelaria (#23) si se priorizan.

## Hecho en 0.9.0 (verificado)
- Indexación completa (D-039), tarifas del resto de servicios y página /tarifas/ (D-040), ficha del letrado. 62 unitarias, build y 18 E2E en verde (incluida la cabecera de 1280 a 1920 px); capturas de /tarifas/, /quienes-somos/ y la caja de honorarios.
- Siguiente: canales FBM, Etsy/eBay, dropshipping y productos digitales (#13); herramientas #21–24; auditoría Lighthouse/axe (#16).

## Hecho en 0.8.0 (verificado)
- Honorarios publicados (D-037) y diez páginas nuevas (D-038); plan editorial. 59 unitarias, build, E2E y capturas del menú y de las modalidades con precio.

## Hecho en 0.7.2 (verificado)
- Cabecera sin solapes (D-036): 58 unitarias, 17 E2E y 1 omitida, capturas a 1280, 1366 y 1536 px revisadas.

## Hecho en 0.7.1 (verificado)
- Aviso legal con datos de Praetoria División Jurídica y seguro de RC del letrado (D-035); 58 unitarias y build en verde; página comprobada en local.
- Pendiente: póliza de PRAETORIA SL que cubra EPR, fiscal y GPSR; dato registral.

## Hecho en 0.7.0 (verificado)
- #61–#65 y #64: ofertas de representación EPR, fiscal y GPSR; 35 páginas internacionales (IT y NL nuevas); seis idiomas de atención; embudo EPR; 12 artículos Amazon (#49–#60).
- Verificado: typecheck, 58 unitarias, build (fuentes de Google simuladas en local, L-nueva), 16 E2E en verde y 1 omitida por diseño (incluidos embudo EPR en italiano y página de representación en español), lead `intl` en italiano guardado con materiales y toneladas, hreflang de cinco idiomas en HTML, capturas sin errores de consola en `docs/screenshots/v0.7.0/`.
- Documento privado de revisión y operativa: https://claude.ai/artifact/3qVGza7mJV7eJkPik5qACc.
- Pendiente del propietario: seguro y objeto social para representar, validar mandatos, revisión nativa de cinco idiomas, aprobación jurídica por páginas.

## Hecho en 0.6.0 (verificado)
- Panel de superadmin `/admin/` (resumen, solicitudes, contenido, SEO e IA, ajustes), estilo Mobility. Verificado: 401 sin clave, 200 con clave, cambio de estado guardado, capturas escritorio y móvil, 55 unitarias, 14 E2E.
- Pendiente en Hostinger: `LEADS_DIR`, `ADMIN_USER`/`ADMIN_PASSWORD` (sin ellas el panel responde 404) y Resend.

## Hecho en 0.5.0 (verificado)
- Captación internacional #40–#47: 21 páginas EN/FR/DE, portadas, privacidad localizada, presupuesto y devolución de llamada localizados, selector de idioma.
- Verificado: typecheck, 52 unitarias, build, 13 E2E en verde (con `ADMIN_USER` definido y sin agotar el límite de 5 envíos por IP); lead `intl` guardado con idioma; hreflang y canonical comprobados en HTML; capturas sin errores de consola en `docs/screenshots/v0.5.0/`.
- `npm run lint` no funciona: el repositorio no tiene `eslint.config.*` (ya ocurría en 0.4.0).
- Pendiente del propietario: capacidad de representación (REP, fiscal, GPSR), idiomas de trabajo, revisión nativa de los textos.

## Hecho en 0.4.0 (verificado)
- Calendario fiscal (.ics), calculadora de IVA UE, widgets embebibles con /herramientas/integrar/, compartir, novedades normativas.
- IA: llms.txt, llms-full.txt, Markdown por página, MCP de solo lectura, robots con Content-Signal; relación con el despacho por @id (D-061).
- Verificado: typecheck, 43 unitarias, build, 11 E2E en verde; robots en producción y en staging comprobados en vivo; capturas revisadas.
- Pendiente de revisión profesional: tipos de IVA (contrastar con TEDB), fechas de ViDA, calendario.

## Hecho en 0.3.0 (verificado)
- Blog `/blog/` con 3 artículos (borradores, `noindex`), portado de Mobility.
- Build `next build --webpack` y 4 CPUs para Hostinger (lecciones L-002 y L-014 de Mobility).
- `/api/health/`, HSTS y CI en GitHub Actions.
- Verificado en local: typecheck, 21 unitarias, build, 7 E2E en verde.
- No portado de Mobility por D-001 (decide el propietario): panel de administración, portal de clientes, CRM, Supabase, herramientas embebibles, IndexNow, imágenes OG por página.

## Hecho en 0.2.0 (verificado)
- Resend integrado (18 pruebas unitarias, incluida la del correo con respuesta a info@ y al cliente).
- Datos de PRAETORIA SL en aviso legal y privacidad.
- Staging con contraseña de sitio completo: verificado 401 sin clave y 200 con clave.
- 8 herramientas (3 nuevas), 25 páginas comerciales (Portugal e Intrastat/ROI/VIES nuevas).
- Estudio DinoRANK documentado en docs/SEO.md.
- E2E: 7 pruebas en verde.

## Bloqueos actuales
1. Hostinger: falta conectar el conector de Hostinger en claude.ai o dar acceso SSH/hPanel.
2. Resend: falta la API key y verificar el dominio en Resend (registros DNS).
3. Revisión jurídica (documento enlazado en docs/LEGAL-REVIEW.md).
4. Dato registral de PRAETORIA SL (tomo, folio, hoja e inscripción): no está en Mobility ni en praetoriaabogados.es; lo tiene que facilitar el propietario.
5. Si el panel de Hostinger tiene `HOLD_UNREVIEWED=true`, quitarlo (`INDEX_UNREVIEWED` ya no se usa).

## Hecho en 0.1.0
- Logotipo redibujado en vectorial y variantes: horizontal, monograma, negativo, monocromo, favicon, iconos 180/192/512, imagen social (`public/brand/`, `public/og.png`).
- Sistema de diseño (tokens de Mobility: crema, tinta, coral; Outfit + Inter autoalojadas).
- Cabecera con mega menú, menú móvil, pie, aviso de cookies sin analítica.
- Home completa con presupuesto rápido en portada.
- 23 páginas comerciales con plantilla única: 8 servicios, 6 países, 4 marketplaces, 5 soluciones; índices de cada sección.
- 5 herramientas: evaluador integral, OSS/IOSS, EPR y envases, GPSR, auditoría jurídica básica. Resultado sin registro, imprimible, convertible en solicitud sin repetir datos.
- Embudos: presupuesto rápido (3 pasos, resumen, atrás, conserva selección no personal), herramienta → presupuesto, contacto exprés con urgencia.
- Solicitudes: validación Zod, antispam (honeypot + tiempo + límite por IP), referencia única `ECC-AAAAMMDD-XXXXXX`, almacenamiento de respaldo antes del correo, correo estructurado al equipo vía SMTP, confirmación al cliente desactivable, listado privado `/interno/solicitudes/` con autenticación básica.
- SEO técnico: metadatos únicos, canonical, hreflang es-ES/x-default, Open Graph, JSON-LD (ProfessionalService, Service, FAQPage, BreadcrumbList, WebApplication), sitemap, robots, `llms.txt`, noindex global fuera de producción.
- Pruebas: 13 unitarias y 5 E2E en verde; build sin avisos; sin errores de consola en 7 páginas × 3 anchos.
- Capturas 1440/768/390 en `docs/screenshots/v0.1.0/`.

## Siguiente paso
1. Desplegar staging en Hostinger (docs/DEPLOY-HOSTINGER.md) y comprobar el primer correo de Resend.
2. Páginas SEO priorizadas en docs/SEO.md (número de IVA, Polonia, Bélgica, Austria, Chequia, inversión del sujeto pasivo).
3. Aplicar las correcciones de la revisión jurídica y marcar páginas aprobadas.
4. Analítica con consentimiento y Search Console al pasar a producción.
