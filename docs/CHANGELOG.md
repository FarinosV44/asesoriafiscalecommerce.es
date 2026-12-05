# Changelog

## Sin publicar — plataforma (D-062)
<<<<<<< HEAD
- Ofertas personalizadas, O1 (docs/OFFERS.md), sin aplicar en ningún proyecto: migración `20261206110000_offers.sql` con `public.offers` (referencia `ECC-O-AAAA-NNNN`, estados `draft → sent → viewed → accepted → paid`, más `expired` y `cancelled`, máquina de estados y contenido inmutable tras enviar por disparador, token solo como sha256, términos y huella congelados al enviar), acceso solo por funciones `SECURITY DEFINER` de `service_role` (sin política ni GRANT sobre la tabla), auditoría de cada acción del personal en la misma transacción, `offer_id` en `service_payments` y `user_plan_overrides`; `src/lib/security/link-token.ts` (token de 32 bytes en base64url, sha256, comparación en tiempo constante; reutilizable por TEAM); `src/server/offers/*` (validación con zod, crear y editar borrador, enviar y reenviar con rotación del enlace, ver por token sin marcar «vista», marcar vista, aceptar de un solo uso, cancelar, caducar, datos del Checkout y marca de pago) y `buildOfferCheckout`, función pura de parámetros de Stripe con `price_data` (pago único o suscripción mensual, trimestral o anual con `metadata.ecc_offer_id` y clave de idempotencia del esquema de U7). Pruebas: `offers-migration` (90), `offers-service`, `offers-checkout-params`, `link-token`; `rls-isolation` incluye `offers` entre las tablas solo de servidor. Faltan O2 (admin y correo) y O3 (página pública, Checkout y webhook).
=======
- Estimación de IVA por país (VATEST, módulo puro `src/rules/vat-estimate.ts`, `VAT_ESTIMATE_VERSION 2026.12-v4`, revisión jurídica pendiente; sin pantalla todavía): a partir de agregados de ventas (`SalesAggregate`, contrato de `sales_aggregates`), base imponible e IVA estimado por país, trimestre y régimen (nacional, origen, destino, stock local), umbral de 10.000 € por año natural con el mes del cruce, indicación OSS o registro local y avisos de «estimación, no declaración». Tipo general de `vat-rates.ts`; reducido solo con categoría y tipo verificado (la tabla del repositorio está vacía). Excluye B2B transfronterizo, proveedor presunto, importaciones, fuera de la UE, servicios y otras monedas, y lo cuenta. Redondeo en céntimos enteros, medio hacia arriba. Contrato y preguntas abiertas en docs/APP-DESIGN.md §4.8; `tests/unit/vat-estimate.test.ts` y huella `tests/unit/vat-estimate-fingerprint.test.ts`. Revisión independiente (v2): el año en curso siempre figura (año anterior superado sin filas nuevas), `departureCountry` y `scheme` mandan (venta local desde stock propio, y el límite no se aplica en un año con salidas desde otro Estado, art. 73 LIVA), los servicios TBE suman al umbral, Mónaco como Francia con la regla compartida de `countries.ts` (`ossDestination`, `NORTHERN_IRELAND`), años solo en otra moneda no cuentan, IVA informado que no concuerda con el régimen se marca, textos de proveedor presunto, OSS de la Unión y stock corregidos. Segunda revisión (v3): el total del umbral cuenta toda venta a distancia salga de donde salga (el año anterior superado con salidas desde otro Estado se arrastra), `threshold.current.reason`, aviso de B2B local con posible inversión del sujeto pasivo, TBE a Irlanda del Norte fuera, filas de Amazon sin cobrador de un vendedor de fuera de la UE como proveedor presunto probable (fuera del total) y huella con escenarios de B2B local y del patrón DE → FR y luego ES → FR.
- Condiciones y encargo de tratamiento (unidad LEGAL, pendientes de letrado): `/condiciones/` y `/en/terms/` (cuenta, planes con el precio de `CONTROL_PRICE`, suscripción, cancelación de Control desde el portal de Stripe, ofertas personalizadas, pagar no inicia el encargo (D-045), cuotas de ofertas solo canceladas por ECC, alcance del software, uso aceptable, cambios, ley española) y `/encargo-tratamiento/` y `/en/dpa/` (art. 28 RGPD con cinco subencargados «a verificar»). Contenido en `src/content/legal/`, `TERMS_VERSION` (2026-12-05) en `src/content/site.ts`, aviso de revisión pendiente y marca en cada cláusula que necesita al letrado. Enlaces en los pies y en la privacidad, sitemap con hreflang español-inglés, selector de idioma. Prueba unitaria `tests/unit/legal-docs.test.ts` y E2E `tests/e2e/legal-docs.spec.ts` (sin desbordes ni descentrado a 320, 768 y 1280 px). `LegalPage` admite migas de pan en inglés.
- Condiciones, encargo de tratamiento y privacidad, ronda de correcciones (pendientes de letrado): los cuatro documentos pasan a noindex, fuera del sitemap y sin enlaces hasta abrir la plataforma o aprobarse; la privacidad (es y en) cubre la plataforma; el encargo lista solo Supabase, Hostinger y Resend y completa el art. 28.3; las condiciones no llevan importes y recogen reembolsos proporcionales, plazos del encargo (D-045) y definición de ECC; hash del texto atado a `TERMS_VERSION`. Detalle en docs/LEGAL-REVIEW.md.
>>>>>>> feat/plataforma
- Correo de contacto único (D-067): comercial@asesoriafiscalecommerce.es sustituye a info@praetoriaabogados.es en contacto, aviso legal, privacidad, datos estructurados, llms.txt, MCP, errores del formulario en seis lenguas, respuesta y destino por defecto de los correos, plantillas de Supabase Auth y `.env.example`. Meta description de /contacto/ ajustada a 155 caracteres. Pruebas actualizadas.
- Estado por país del área privada (D2, `STATUS_VERSION 2026.12-s1`, revisión jurídica pendiente): semáforo por país, calendario personal sobre `calendar.ts` y contador del umbral OSS de 10.000 €, en inglés y español. Módulo puro en `src/rules/status.ts` con prueba de grafo de imports y huella de criterio.
- Mantenimiento periódico (unidad CRON): `POST /api/cron/housekeeping/` con `Authorization: Bearer <CRON_SECRET>` (24 caracteres o más; sin secreto, 401; `GET`, 405) ejecuta, aislados y en orden, los trabajos de `src/server/cron/registry.ts`. Hoy: purga de `email_log` y de `advisory_requests` (más de 12 meses) con la clave de servicio de Supabase. Respuesta con estado y contadores por trabajo, sin datos personales; `noindex` y `no-store`. Exenta de la contraseña de staging. Programación y comprobación en `docs/OPERATIONS.md` (nuevo). La conciliación de Stripe conserva su ruta y su secreto.
- Mantenimiento periódico, revisión de seguridad: una sola ejecución a la vez (concesión en la base de datos, migración `20261205130000_cron.sql`; `409 busy` si está ocupada), trabajos abortables (`ctx.signal`), detalle de error de forma cerrada, secreto recortado y sin espacios internos, `WWW-Authenticate: Bearer` en el 401 y booleano `cron` en `/api/health`.
- Mantenimiento periódico, segunda revisión: la concesión lleva un titular (uuid por ejecución; `cron_lease_acquire(p_name, p_ttl_seconds, p_holder)` y `cron_lease_release(p_name, p_holder)` devuelve `boolean`), de modo que una ejecución lenta cuya concesión caducó no borra la de otra; tope de 10 s en las dos llamadas de la concesión; `createServiceClient()` dentro del `try` (500 cerrado con una URL mal escrita); constantes en `src/server/cron/lease.ts` con prueba de que el TTL cubre el peor caso; etiquetas de error de la reserva (`sqlstate`, `db_error`, `bad_result`) y nombre de error filtrado en el registro; `docs/OPERATIONS.md` corregido (el salto de línea del `printf` va como `\n` y la contraseña se pide con `read -rs`). La migración `20261205130000_cron.sql` sigue sin aplicarse en ningún proyecto, así que se edita en su sitio.
- Acceso a la plataforma (U4, sin abrir): `/acceso/`, `/registro/` (con empresa, país y NIF-IVA), `/recuperar/`, `/aceptar-condiciones/`, segundo factor, `/auth/confirm/`, `/auth/callback/` y Google (apagado por defecto), en inglés y español (D-066), con raíz de layout propia, noindex y CSP con nonce. Correos de confirmación y recuperación también en inglés. `REGISTER_ROUTE_READY = true`; `NEXT_PUBLIC_PLATFORM_OPEN` sigue apagado. Instrucciones de Google y Supabase en `docs/AUTH-GOOGLE.md`.
- Correcciones de la revisión de U4: un alta sobre una cuenta sin confirmar ya no fija la contraseña ni los datos de empresa de quien escribe (cuenta con contraseña aleatoria y enlace a «elegir contraseña»); la pantalla de contraseña nueva solo acepta una sesión nacida de un enlace del correo en los últimos 15 minutos y cierra las demás sesiones; el tope global de correos de acceso responde «no disponible ahora» y una IP no puede gastar más de una quinta parte; el alta respeta `?next=`; correos de cuenta también en inglés; cookies de sesión con `Secure` en producción; textos sin afirmaciones no respaldadas. Ver docs/PLATFORM-PORT.md (U4).
- Re-auditoría de U4: «Reenviar el correo» del alta ya no deja un enlace muerto (el enlace se genera después de poner la contraseña aleatoria, con una segunda `generateLink`; también se borran los datos de empresa del pre-registro) y la pantalla avisa de que pedirá elegir contraseña; el tope diario por correo se comprueba antes de tocar el token; E2E sin puerto fijo. Documentados los ajustes de Supabase pendientes (contraseña actual al cambiarla, notificaciones de seguridad, sin hook lento) y el CAPTCHA previo a abrir. Ver docs/PLATFORM-PORT.md (U4).
- Diseño (D-066): se mantienen los colores y el aspecto del sitio (coral, crema y tinta; Outfit e Inter; botones en píldora). La paleta azul tinta y cobre de D-064 se probó y se retiró antes de publicarse. El panel /admin conserva su aspecto.
<<<<<<< HEAD
## Sin publicar — plataforma (D-054)
=======
>>>>>>> feat/plataforma
- Migración de dominio del área privada, Fase 1 (D1, docs/APP-DESIGN.md §2.11), sin aplicar en ningún proyecto: empresas y pertenencia por roles, países y registros con los límites legales en la base de datos (sin intermediación IOSS ni representación de RAEE o pilas; ECC directo solo en España; representaciones con mandato y capacidad confirmada), marcas de plazos, recordatorios, contador OSS manual y CSV genérico, documentos con caducidad y bucket privado por empresa, encargos y cobro de servicios. RLS y segundo factor en todas las tablas, topes por empresa y reversión probada en PGlite.
- Migración de dominio endurecida tras la auditoría de seguridad (APP-DESIGN §2.11): RLS evaluada una vez por consulta, representación por ECC solo con el alcance y el mandato del encargo, EPR de ECC solo en envases, encargos que no se cierran con registros de ECC, tope duro de 10 GB, lo probatorio protegido, encargos en borrador y documentos del encargo ocultos a quien no es owner o admin, escrituras en el bucket cerradas al cliente, transiciones de pagos y reversión en una transacción.
- Segunda auditoría de la migración de dominio (APP-DESIGN §2.11, último bloque): el encargo no pierde el alcance ni el mandato de una representación de ECC en uso, los nombres reservados resisten separadores, caracteres invisibles, ancho completo, los homoglifos más comunes y cifras, la purga respeta los encargos con documentos, un bucket previo queda privado y la lectura del bucket se cierra también frente a políticas genéricas.
- Tercera auditoría de la migración de dominio (APP-DESIGN §2.11, bloque N1–N7): la lectura del bucket de documentos busca cada objeto en el índice de rutas en lugar de compararlo con todas (listar 2.000 objetos con 20.000 documentos pasa de unos 8 s a unos 55 ms en PGlite); más confusables de Unicode en los nombres reservados y menos falsos positivos («3CC Logistics», «E, C & C Partners LLP»); la devolución de registros bloquea en el mismo orden que el disparador, y un encargo con documentos no se puede borrar.
- Cuarta revisión de la migración de dominio (APP-DESIGN §2.11, último bloque): los nombres reservados ya no se saltan con una forma jurídica con punto detrás de «E.C.C.» («E.C.C. S.L.»), con iniciales delante que no forman una serie uniforme («A. E.C.C.»), con la sigma lunada (ϹϹ), con comas, punto y coma o & pegados («E,C,C»), con «rn» por «m» ni con otra docena de homoglifos; un nombre de más de 200 caracteres cuenta como reservado. Se corrige el comentario sobre la concurrencia de la devolución de registros.
<<<<<<< HEAD
- Sistema de diseño «firma europea B2B» (U1, D-056): papel neutro, azul tinta y acento cobre; Newsreader (titulares) e IBM Plex Sans (texto), autoalojadas. El logotipo aprobado no cambia. Los nombres coral-* y cream-* quedan como alias de copper-* y paper-*. El panel /admin pasa a la paleta nueva. Botones con radio contenido en lugar de píldora.
- Contenido de las tarjetas de los cuatro planes fijado por el propietario (D-068), en español e inglés: Gratis, Control, Gestión («Según país») y Empresa; una prueba exige texto inglés propio en cada campo (D-069 retira después las marcas «Próximamente» por función).
- Cobro con Stripe (U7, D-063, D-065), apagado por defecto (`BILLING_ENABLED`): suscripción Control (29 €/mes o 290 €/año sin IVA por D-070, IVA con Stripe Tax), portal del cliente, cobro de servicios de precio cerrado, webhook firmado e idempotente con tope de 512 KB, conciliación periódica, derechos por plan y límites en la base de datos (migración `20261204100000_billing.sql`, sin aplicar), `scripts/stripe-setup.mjs` y `docs/BILLING.md`. Cuenta Stripe propia de ECC, nunca la de AFD.
- Revisión y auditoría de seguridad del cobro (U7): la sincronización ignora y registra las suscripciones sin `ecc_plan` (cuotas de Gestión) y los clientes sin usuario, y no pisa una fila que apunta a otra suscripción viva (`duplicate_live`); un solo Checkout de Control abierto por usuario, con caducidad y clave de idempotencia; cobros de servicios con comparación y cambio de la sesión; tope por usuario; reintentos sin inanición; la conciliación lista siempre las suscripciones del cliente; aviso del orden de `BILLING_ENABLED` y `enforce_limits` en `loadBillingHealth`; la tabla de límites de /planes/ no enseña cifras de funciones que no existen (usuarios: «Próximamente»); «Control incluido» solo si el encargo incluye la app; pendientes de revisión jurídica en docs/LEGAL-REVIEW.md. Se retira `confirm.ts`.
- D-069: sin «Próximamente» en ningún sitio (tarjetas, portadas, `/planes/`, tabla de límites con su cifra, preguntas frecuentes y JSON-LD); el estado de construcción de cada función queda solo en `src/content/feature-build.ts` y alimenta la puerta de lanzamiento `npm run release:gate` (falla si `NEXT_PUBLIC_PLATFORM_OPEN` sería `true` con funciones anunciadas sin construir; lista de salida en docs/DEPLOY-HOSTINGER.md). La prueba de «sin restos de español en el texto inglés» no comprobaba nada (barras invertidas mal escritas) y ahora sí.
- D-070: Control pasa a 29 €/mes o 290 €/año sin IVA (`CONTROL_PRICE`, `scripts/stripe-setup.mjs`, pruebas y documentación). docs/BILLING.md detalla lo que debe llevar cada Price creado a mano. La descripción del producto de Stripe repite exactamente las funciones de la tarjeta de Control.
- Maquetación y textos de las tarjetas de plan: el botón es lo último de cada pie (la nota «Contratar Control exige una cuenta» va encima), así que los botones de cada fila quedan alineados (antes 28-48 px de diferencia); los botones centran su texto si se parte en varias líneas; inglés natural en las tarjetas («Compliance check», «OSS threshold tracker (manual)», «Priced per country», «Fiscal representation, where engaged»…), subtítulo corto de Control y «Plan Control incluido en los encargos con app». Comprobaciones E2E de alineación a 1280 px y de desbordamiento a 320 px en `/planes/` y `/en/plans/`.
- Segunda revisión del cobro (U7, A1-A11): no se abre otro Checkout si Stripe ya tiene una suscripción de plan viva aunque la fila local vaya por detrás; la clave de idempotencia lleva idioma y sesiones cerradas y la sesión creada se relee (nunca se entrega ni se guarda una cerrada); sesión reutilizable solo con el Price vigente (`ecc_price`); caducidad de 35-65 minutos; `duplicate_live` no se cierra solo; una devolución anterior al pago reintenta el evento; `pause_collection` no da acceso; el portal exige `STRIPE_PORTAL_CONFIGURATION` y no permite pausar ni cambiar de plan; `unlinked_customer` y `riskEvents` en el estado de facturación; el doble de Stripe de las pruebas sigue la regla de idempotencia.
- Páginas públicas `/planes/` y `/en/plans/` con CSP estricta y render por petición, hreflang recíproco y entradas en sitemap, llms.txt y Markdown; las portadas enlazan ya a ellas.
- Migración de dominio del área privada, Fase 1 (D1, docs/APP-DESIGN.md §2.11), sin aplicar en ningún proyecto: empresas y pertenencia por roles, países y registros con los límites legales en la base de datos (sin intermediación IOSS ni representación de RAEE o pilas; ECC directo solo en España; representaciones con mandato y capacidad confirmada), marcas de plazos, recordatorios, contador OSS manual y CSV genérico, documentos con caducidad y bucket privado por empresa, encargos y cobro de servicios. RLS y segundo factor en todas las tablas, topes por empresa y reversión probada en PGlite.
- Migración de dominio endurecida tras la auditoría de seguridad (APP-DESIGN §2.11): RLS evaluada una vez por consulta, representación por ECC solo con el alcance y el mandato del encargo, EPR de ECC solo en envases, encargos que no se cierran con registros de ECC, tope duro de 10 GB, lo probatorio protegido, encargos en borrador y documentos del encargo ocultos a quien no es owner o admin, escrituras en el bucket cerradas al cliente, transiciones de pagos y reversión en una transacción.
- Segunda auditoría de la migración de dominio (APP-DESIGN §2.11, último bloque): el encargo no pierde el alcance ni el mandato de una representación de ECC en uso, los nombres reservados resisten separadores, caracteres invisibles, ancho completo, homoglifos y cifras, la purga respeta los encargos con documentos, un bucket previo queda privado y la lectura del bucket se cierra también frente a políticas genéricas.
- Diseño (D-058): se mantienen los colores y el aspecto del sitio (coral, crema y tinta; Outfit e Inter; botones en píldora). La paleta azul tinta y cobre de D-056 se probó y se retiró antes de publicarse. El panel /admin conserva su aspecto.
=======
- Quinta revisión de la migración de dominio (APP-DESIGN §2.11, último bloque): el rescate de iniciales («J.E.C.C.») ya no se abre con caracteres invisibles, iniciales decorativas ni saltos de línea; «ECC™ Spain SL», «ECCⓇ» o «№ECC» se bloquean; el cálculo se acota a 480 caracteres tras NFKD; cuatro homoglifos más. Los nombres de terceros exigen algo más que espacios y una sola línea sin caracteres invisibles. La prueba de reversión tiene en cuenta la migración de CRON.
>>>>>>> feat/plataforma
- Kit de interfaz de la plataforma (`src/components/app/ui/*`, `src/components/ui/form.tsx`) con pruebas de contraste de la paleta (`tests/unit/design-tokens.test.ts`).
- Correo de la plataforma (U5): `src/server/email/` con plantilla base de ECC con los colores de marca, correos de cuenta (bienvenida, aviso de inicio de sesión, contraseña cambiada, 2FA activada y desactivada), plantillas de Supabase Auth en `supabase/templates/` y envío con registro idempotente (`email_log_claim`). Un solo emisor: `src/lib/email/send.ts` delega en `src/server/email/resend.ts` sin cambiar su contrato. Sin `EMAIL_FROM` no hay remitente por defecto. Ver docs/EMAIL.md.
- Proxy y CSP de la plataforma (U3): `/app/` exige sesión (redirige a `/acceso/?next=` o al segundo factor); `/admin/` pide Basic Auth y además sesión, y al anónimo le responde una 404 fija (`/nf-404/`). CSP con nonce en `/app`, `/admin`, `/acceso`, `/registro`, `/recuperar`, `/aceptar-condiciones`, `/auth/confirm` y `/planes`; CSP completa (antes solo `frame-ancestors`) en el resto del sitio. Las rutas de la plataforma llevan siempre noindex y `Cache-Control: private, no-store`, salen de robots.txt, sitemap y llms.txt y no cargan analítica. Staging deja pasar sin contraseña las vueltas de Supabase y Stripe. El webhook de Stripe queda fuera del proxy (sin el tope de 128 KB); su URL lleva barra final. Tras la auditoría de seguridad: `/interno` también con CSP estricta y sin analítica; Basic Auth comparada en tiempo constante y con 429 tras 10 fallos por IP en 10 minutos; `Vary: Accept` en la versión Markdown; el origen de Supabase de la CSP se lee en tiempo de ejecución. Ver docs/PLATFORM-PORT.md.
- Portada (U9): por decisión del propietario se mantiene la anterior y se mejora sin rediseño: hero con el presupuesto en tres pasos, franja de confianza con datos comprobables (n.º de colegiado, tarifas publicadas → /tarifas/, seis idiomas, herramientas → /herramientas/), adelanto de plataforma y planes, «Lo que nunca hacemos», preguntas frecuentes nuevas (fuera de España, representante fiscal, quién presenta fuera, plataforma) con el JSON-LD del mismo array, textos corregidos (respaldo de Praetoria Abogados, revisión del caso sin coste frente al diagnóstico de pago). Al integrar main 0.12.9 se quedan el title y la meta description de portada de main (153 caracteres).
- Portada inglesa /en/: adelanto de planes en euros sin IVA, «What we never do», número de colegiado en la franja de confianza y meta description de 149 caracteres. Las demás lenguas no cambian.
- SEO: 31 meta descriptions que pasaban de 160 caracteres reescritas a 155 como máximo, sin tocar title, H1 ni slug (español 13, inglés 4, francés 5, alemán 4, italiano 3, neerlandés 2; incluye las portadas /fr/, /de/, /it/ y /nl/). Prueba nueva `tests/unit/meta-descriptions.test.ts`: falla si alguna descripción de las fuentes de contenido o de las páginas fijas pasa de 160.
- Integración de main 0.12.2–0.12.9 en la rama de la plataforma: dos meta descriptions nuevas de main que pasaban de 160 caracteres se recortan sin cambiar su intención («Envíos dañados o perdidos», 156; «¿Es rentable vender en Amazon?», 158). El enlace al presupuesto de las herramientas rápidas conserva el botón de la plataforma y el `rel="nofollow"` de main (D-057 de main).
- Decisiones de la plataforma renumeradas de D-054…D-058 a D-062…D-066 para no chocar con las publicadas en `main` (tabla en docs/DECISIONS.md y docs/PLATFORM-PORT.md).
- Planes en `src/content/plans.ts` (D-063): `free`, `control` y `empresa`, más Gestión como nivel de servicio con la cuota de `fees.ts`. Cada función lleva su fase; nada sale incluido antes de existir.
- Interruptor `NEXT_PUBLIC_PLATFORM_OPEN` (`src/lib/platform.ts`, apagado por defecto): cerrada, Gratis, Control y Empresa salen «En preparación» y hay un formulario «Avísame cuando abra» (`funnel: "notify"`, sin urgencia ni llamada, correo de confirmación propio en español e inglés); abierta y con /registro/ construida (`REGISTER_ROUTE_READY`), «Crear cuenta gratis». «Ver planes» apunta a `#h-planes` de la portada hasta que exista /planes/ (`PLANS_PAGE`). Las funciones sin construir no llevan tic.

## 0.12.9 — 2026-12-05
- Datos estructurados: se retira `sameAs` hacia praetoriaabogados.es (es otra entidad, no otra URL de ECC) y `parentOrganization` apunta al despacho por su `@id` estable (D-061).

## 0.12.8 — 2026-12-05
- Arreglado el menú móvil, que se abría vacío y bloqueaba la pantalla (D-060).

## 0.12.7 — 2026-12-05
- Enlaces a Praetoria Abogados en el pie y en «Quiénes somos»; artículo sobre envíos dañados o perdidos y cómo reclamar al transportista (D-059).

## 0.12.1 — 2026-12-04
- Seguridad: el panel (/admin) y el listado interno (/interno) piden contraseña también con rutas codificadas (/%61dmin/, /%69nterno/), mayúsculas o barras repetidas. Antes Next enrutaba la ruta decodificada y el proxy solo miraba la ruta en bruto. Comprobado en local antes y después; sin datos expuestos en las pruebas.

## 0.12.6 — 2026-12-05
- Artículos: plazos de OSS, IOSS, 349 e Intrastat en 2027; etiquetado en castellano (D-058).

## 0.12.5 — 2026-12-05
- Enlazado interno automático entre artículos y con los servicios; `nofollow` en enlaces con parámetros; meta de portada (D-057).

## 0.12.4 — 2026-12-05
- Artículos: Intrastat (umbral y subida prevista para 2027) y ¿es rentable vender en Amazon? (D-056).

## 0.12.3 — 2026-12-05
- Google Analytics 4 (G-LGXYJQYT6K) con consentimiento previo (D-055).

## 0.12.2 — 2026-12-05
- Ajustes SEO con datos de Search Console: portada, partita IVA spagnola, Amazon Spain, número EPR y enlaces al artículo de Amazon Alemania (D-054).

## 0.12.0 — 2026-12-02
- Los cinco artículos nuevos, revisados y aprobados por el letrado responsable (D-053).
- Cinco artículos SEO: número de IVA intracomunitario, IOSS, vender en Amazon sin ser autónomo, facturas de Amazon e IVA e inversión del sujeto pasivo en ventas a la UE (D-052).
- Dropshipping: derecho de aduana de 3 € por artículo desde el 1 de julio de 2026.
- DinoRANK: 30 palabras clave en seguimiento y primer rastreo on page.

## 0.11.0 — 2026-11-30
- Servidor MCP de cumplimiento con once herramientas para vendedores internacionales, en inglés y español (D-048).
- Ocho herramientas gratuitas en inglés en /en/tools/ (D-049).
- Límites de uso con IP fiable y a prueba de fallos, tope de memoria y cuerpos de 128 KB; la trampa antispam del formulario vuelve a funcionar (D-050).
- Los enlaces de presupuesto prellenados (MCP y herramientas) se aplican en los formularios, con el diagnóstico evaluado en servidor (D-051).
- Lógica de las herramientas en un módulo común (`src/rules/dispatch.ts`) para la web y el MCP, sin cambio de criterio.
- Especialización de ECC (D-046): delimitación permanente con Asesoría Fiscal Digital en CLAUDE.md, reparto de palabras clave (docs/SEO-SEGMENTATION.md) y matriz jurídica de servicios (docs/LEGAL-MATRIX.md). Titles que dejan de competir con AFD: asesoría fiscal ecommerce, tipos de IVA de la UE, Etsy; «responsible person» en la página GPSR en inglés.
- Derivación a Asesoría Fiscal Digital (D-044, PR #66) con los arreglos de su revisión: apagada hasta que el dominio funcione (`NEXT_PUBLIC_SISTER_LIVE`); el IVA solo cuenta como servicio de ECC si hay ventas fuera de España.
- Calendario (reglas 2026.11-c3): el modelo 369 de la OSS y el IOSS vence el último día del mes aunque sea inhábil; antes se trasladaba al lunes.
- Representación fiscal: corregida la cita del art. 47 LGT.
- Honorarios publicados un 20–25 % más altos (D-047).

## Incluido en 0.11.0 (antes rama feat/delimitacion-asesoria-fiscal-digital, PR #66)
Los importes citados abajo como «sin cambio» subieron después por D-047.
- Delimitación con Asesoría Fiscal Digital (D-044): ECC deja de competir por las búsquedas de autónomos en España y deriva solo cuando hay necesidad real.
- Asesoría fiscal ecommerce: meta, destacado y FAQ con el ángulo de venta internacional, OSS y marketplaces; bloque contextual hacia Asesoría Fiscal Digital para IRPF, IVA nacional, cuota y renta. La fila de 49 €/mes cambia solo la etiqueta, no el importe.
- Calendario fiscal: solo OSS, IOSS, 349, Intrastat y el 303/390 de empresas no establecidas (reglas 2026.11-c2); los plazos nacionales enlazan al calendario de Asesoría Fiscal Digital. Nuevo title, H1 y meta sin «autónomos».
- Presupuesto: aviso de derivación si la empresa está en España y vende menos de 10.000 € fuera, o si solo vende en España; no con urgencias, stock fuera ni servicios exclusivos de ECC.
- Pruebas: unitarias de la condición de derivación y de los enlaces UTM, calendario reescrito; tres E2E nuevas.

## 0.10.1 — 2026-11-30
- Revisión visual de todo el sitemap a 320, 375, 768, 1024, 1280, 1366, 1536 y 1920 px con `scripts/visual-audit.mjs` (solapes, desbordes, texto recortado y palabras partidas).
- Corregido: antetítulos de varias líneas, numeración del bloque Amazon del blog, etiquetas de novedades normativas, buscador del panel en móvil, cabeceras a 320 px, enlaces de herramientas en la columna oscura, llamadas a la acción de los artículos (el enlace pasa a su propia línea), correo de contacto partido, cabecera de los formularios de presupuesto y resultados de la calculadora de IVA en móviles pequeños.
- Títulos en alemán y neerlandés: si llevan una palabra compuesta muy larga, el cuerpo del H1 baja lo justo para que quepa (`src/lib/fit-words.ts`); separación silábica en neerlandés como ya tenía el alemán. Modalidades a cuatro columnas solo desde 1280 px.
- Portada: la FAQ «¿Publicáis precios?» remite a la página de tarifas (D-037/D-040); el botón de herramientas indica cuántas hay y la columna de texto acompaña al desplazarse en escritorio.
- Interlineado algo más abierto en los titulares grandes.
- Favicon rehecho (D-043): ya no se ve cortado por arriba.
- SEO con DinoRANK: titles de OSS-IOSS (modelo 369), asesoría fiscal online, GPSR, EPR y Amazon FBA; sección sobre los plazos del modelo 369; dos canibalizaciones resueltas; « | ECC» duplicado corregido. Detalle en docs/SEO.md.

## 0.10.0 — 2026-11-30
- Cinco páginas de canal: Amazon FBM, Etsy, eBay, dropshipping y productos digitales o SaaS (D-042).
- Cuatro herramientas gratuitas: DAC7, representante fiscal, margen en marketplaces y etiquetado y marcado CE (D-041), enlazadas desde sus páginas.
- Accesibilidad: contraste corregido en la portada y en el banner de cookies; prueba E2E con axe.

## 0.9.0 — 2026-11-30
- Todo el contenido se indexa (D-039): sitemap con las páginas en español y en los cinco idiomas, con hreflang.
- Precios orientativos en el resto de servicios, soluciones, países y marketplaces, igualados a la competencia (D-040), y nueva página /tarifas/ con FAQ.
- «Quiénes somos»: ficha del letrado responsable con datos estructurados `Person`.
- Cabecera: «Tarifas» en el menú; «Quiénes somos» pasa al pie.

## 0.8.0 — 2026-11-30
- Honorarios orientativos publicados en las modalidades de representación EPR, fiscal y GPSR, en español y en los cinco idiomas extranjeros, con el IVA aparte (D-037).
- Diez páginas nuevas: RAEE, pilas y baterías, EPR textil, etiquetado y marcado CE, importaciones y EORI, regularizar IVA atrasado, Bélgica, Polonia, WooCommerce y Miravia (D-038). Menú de servicios ampliado.
- Plan editorial en docs/EDITORIAL.md.

## 0.7.2 — 2026-11-30
- Cabecera: menú, idioma y presupuesto en una sola línea sin solapes de 1280 a 1920 px (D-036). Prueba E2E de regresión.

## 0.7.1 — 2026-11-30
- Aviso legal: nombre comercial Praetoria División Jurídica, administrador y responsable del ejercicio profesional, seguro de responsabilidad civil profesional del letrado y aviso de que PRAETORIA SL está contratando su póliza (D-035). Se retira el marcador «PENDIENTE DE VALIDAR» del dato registral, que no se muestra hasta tenerlo.
- Menú: «Representante autorizado EPR» en Producto y medio ambiente.

## 0.7.0 — 2026-11-30
- Ofertas comerciales (#61–#63): nueva página `/servicios/representante-autorizado-epr/`; `/servicios/representacion-fiscal/` y `/servicios/gpsr-seguridad-productos/` rehechas con bloque comercial (para quién, cuándo es obligatorio, modalidades, qué obtienes, documentación, contratación, complementarios), sin precios y con honorarios separados de costes externos.
- Embudo EPR: preguntas de materiales, toneladas, destino de los envases y SCRAP; formulario de representación también en español.
- Italiano y neerlandés (#64): 14 páginas nuevas, portadas `/it/` y `/nl/`, privacidad, correos y formularios localizados; hreflang de cinco idiomas con equivalentes españoles en EPR, fiscal y GPSR.
- Las 21 páginas EN/FR/DE se actualizan con la prestación directa, modalidades, resultados, nota MITECO de julio de 2026, excepción de Noruega y exclusión de IOSS, aduanas e importador.
- Atención en seis idiomas visible en portadas, páginas, pies y formularios.
- Blog: doce guías para vendedores de Amazon (#49–#60), índice del clúster en `/blog/`, tablas y llamadas a la acción dentro del artículo.
- Todo el contenido nuevo en `noindex` hasta revisión.

## 0.6.0 — 2026-11-29
- Panel de superadmin en `/admin/` con el estilo del back office de Mobility (barra lateral por grupos, cabeceras, paneles, tarjetas de cifras): resumen, solicitudes con búsqueda, filtro por estado y ficha con cambio de estado y reintento de correos, contenido y revisión jurídica, SEO e IA, y ajustes del servidor. Protegido con `ADMIN_USER`/`ADMIN_PASSWORD`, `noindex` y fuera de robots.
- Producción por defecto en un servidor compilado (D-027) y verificación de Search Console; sitemap enviado y 10 URL con indexación solicitada el 29/11/2026.

## 0.5.0 — 2026-11-28
- Captación internacional (#40–#47): 21 páginas en inglés, francés y alemán (representante EPR, registro de envases, IVA español, representante fiscal, GPSR, abogado ecommerce, Amazon España), portada por idioma y aviso de privacidad localizado.
- Presupuesto internacional en 3 pasos y devolución de llamada, con la necesidad precargada desde cada página y confirmación al cliente en su idioma.
- Selector de idioma en todas las cabeceras (equivalente real o portada del idioma, sin redirecciones automáticas), enlaces de idioma en el pie.
- SEO: `<html lang>` por idioma, hreflang recíproco solo donde hay equivalente, `og:locale`, Service con `inLanguage`, sitemap condicionado a la revisión, 404 global multilingüe (`experimental.globalNotFound`).
- Todo `noindex` hasta revisión jurídica, lingüística y de capacidad.

## 0.4.0 — 2026-11-28
- Calendario fiscal del vendedor online (#24): plazos de 303, 390, 130/202/200, 349, OSS, IOSS, Intrastat, 111/190 y renta según la situación; traslado a día hábil con festivos nacionales; descarga .ics (reglas `2026.11-c1`).
- Calculadora de IVA de los 27 países (#23): desglose y comparación del neto con un mismo precio final. Tipos generales pendientes de contraste con TEDB.
- Herramientas embebibles en webs de terceros (`/embed/<herramienta>/`) y página `/herramientas/integrar/` con el código; botón de compartir en cada herramienta.
- Novedades normativas (`/novedades-normativas/`): DAC7, GPSR, accesibilidad, PPWR y ViDA, con fuente y estado; las fechas de ViDA, pendientes de verificar.
- Visibilidad en IA: `llms.txt` y `llms-full.txt` generados desde el catálogo indexable, Markdown de cada página (`/api/md/…` o `Accept: text/markdown`), servidor MCP de solo lectura (`/api/mcp/`) con ficha en `/.well-known/mcp/server-card.json`, `robots.txt` con Content-Signal (search=yes, ai-input=yes, ai-train=no) leído en tiempo de ejecución, `sameAs` en los datos estructurados.
- El sitemap, llms.txt, Markdown y MCP comparten catálogo (`src/lib/agent/catalog.ts`). Corrige que `llms.txt` anunciara páginas sin revisar.

## 0.3.0 — 2026-11-28
- Blog en `/blog/` con tres artículos (umbral de 10.000 €, DAC7, stock de Amazon en otros países), datos estructurados `Article`, enlace en el menú y en el sitemap. Borradores pendientes de revisión jurídica: `noindex`.
- Preparado para Hostinger: `next build --webpack` y límite de CPUs del build (`NEXT_BUILD_CPUS`), aprendidos en Mobility.
- `/api/health/` para comprobar el despliegue sin entrar al panel (solo booleanos).
- Cabecera HSTS.
- CI en GitHub Actions: typecheck, pruebas unitarias, build y E2E.

## 0.2.0 — 2026-11-28
- Correo con Resend (implementación de Mobility); confirmación al cliente activable.
- Datos del prestador (PRAETORIA SL) en aviso legal y privacidad.
- Protección de todo el sitio con contraseña para staging; guía de despliegue en Hostinger.
- Tres herramientas nuevas: evaluador de fiscalidad internacional, evaluador Amazon FBA y calculadora de trámites de expansión (reglas `2026.11-r2`).
- Estudio de palabras clave y competidores con DinoRANK; fichas de país orientadas a «IVA en <país>», nueva ficha de Portugal y página Intrastat, ROI y VIES.
- Documento de revisión jurídica para el propietario.
- Home según el issue #5: nuevo H1, CTAs «Solicitar presupuesto» y «Hablar con un especialista», banda oscura de respaldo con trámites más pedidos y sección de modalidades.
- Formularios según #15: «No lo sé», «Diagnóstico integral», correo o teléfono, aviso de que el envío no crea relación profesional.
- Analítica según #18: eventos del embudo solo con consentimiento; GA4 por variable de entorno.
- Reintento de correos pendientes desde el listado interno.
- Issues conciliados en docs/ISSUES-TRACKER.md.

## 0.1.0 — 2026-11-28
Primera versión navegable de la Fase 1: marca, home, 23 páginas comerciales, 5 herramientas, tres embudos, recepción de solicitudes, SEO técnico, pruebas y capturas.
