# Plan de lanzamiento de la plataforma (05/12/2026)

Objetivo del propietario (05/12/2026): al terminar, la plataforma queda lista para producción. Los usuarios se registran y la usan, las funciones de pago funcionan, los correos salen, y desde el superadmin se envían ofertas personalizadas con enlace y página propia. Decisiones del mismo día: D-067 (correo comercial@), D-068 (contenido de las tarjetas), D-069 (nada de «Próximamente»: toda función de una tarjeta se construye; un bloqueo impide abrir mientras falte alguna) y D-070 (Control a 29 €/mes y 290 €/año, sin IVA). Las ofertas personalizadas se anotan como D-071 al empezar O1.

Requisito visual permanente del propietario: nada se desborda, lo centrado queda centrado y las tarjetas de una fila tienen la misma altura, con los botones alineados abajo. Cada unidad con pantallas pasa una auditoría visual con capturas a 320, 375, 768, 1024, 1280 y 1920 px.

## 0. Situación
- Lo que existe es infraestructura: acceso (U4), marco `/app/` (U6), superadmin (U8), cobro (U7), correo (U5), tarea programada (CRON, integrada), proxy y CSP (U3), tablas del dominio (D1) y reglas de estado puras (D2). No existe ninguna pantalla de las funciones de Gratis: `/app/` es un marco vacío y la bienvenida escribe en `profiles` sin crear `entities`.
- Camino crítico: INT → D4 → D5/D6/D7 → IMPORTS → VATEST → REPORTS → U10 → QA.

## 1. Qué existe y qué falta por función

| Función de la tarjeta | Existe | Falta | Unidad |
|---|---|---|---|
| Diagnóstico de cumplimiento | `src/rules/engine.ts`, `dispatch.ts`, `src/rules/status.ts` (D2), `entities.compliance_profile` (D1) | Perfil en el alta y pantalla de estado por país | D4 + D5 |
| Calendario de obligaciones | `src/rules/calendar.ts` (`buildCalendar`, `toIcs`), `deadline_marks`, `custom_deadlines` | Pantalla, marcas, recordatorios, .ics personal | D6 |
| Países y registros fiscales | `src/rules/registrations.ts`, `countries.ts`, `country_registrations` | `/app/paises/` y `/app/paises/[pais]/` | D5 |
| Contador OSS manual | `status.ts` (`ossThreshold`), `oss_sales`, `sales_imports`, `sales_import_commit` | `/app/ventas/` | D7 |
| Control: precio y contratación | `CONTROL_PRICE`, `startCheckout`, `openPortal` | 29/290; pantalla del plan (`PLAN_TAB_ENABLED=false`) | GATE + PLANUI |
| Importación Amazon y Shopify | `sales_imports.source` admite `amazon_vtr` y `shopify_orders`; lector de AFD `autonomos/src/lib/import/csv-parse.ts` | Lectores, `sales_aggregates`, commit v2, subida, aviso de encargado | D7 + IMPORTS. Interfaz hecha (IMPORT-UI, 06/12/2026, sin integrar); `sales_aggregates` pendiente |
| Estimación de IVA por país | `src/rules/vat-rates.ts` | Módulo y pantalla | VATEST |
| Control EPR y GPSR | registros `epr` y `gpsr_rp` | `/app/epr/`, `/app/productos/`, tablas `epr_quantities` y `products` | EPR, GPSR |
| Informes exportables | `toIcs` | Ficha imprimible y CSV | REPORTS |
| Hasta 3 usuarios | `entity_members`, `plan_limit(owner,'seats')`, `PLAN_LIMITS.control.seats=3` | Invitaciones, roles, pantalla (AFD no tiene equipos) | TEAM |
| Gestión: Control incluido | `account_has_app_engagement`, `account_entitlement` | Alta y ciclo de encargos desde el admin | D11 |
| Gestión: asesor e interlocutor | `entity_contacts()`, expedientes, `admin_reply_case`, `admin_assign_case` | `/app/servicios/` | D9 |
| Gestión: obligaciones, registros, declaraciones | Filas de ECC protegidas (D1) | `staff_upsert_registration` y pantalla | D11 |
| Gestión: representación fiscal | `provider_capabilities` | Pantalla de capacidades; póliza del propietario | D11 |
| Gestión: cobro | `service-checkout.ts` sin catálogo; cuota recurrente con enlace pegado a mano | Catálogo `src/content/checkout.ts`; cuotas por ofertas | D9 + OFFERS |
| Empresa: múltiples sociedades | `PLAN_LIMITS.empresa.entities=null`, trigger `entities_limits` | Alta de empresas y selector | D4 |
| Empresa: integraciones personalizadas | — | Servicio presupuestado (D-069) | GATE + OFFERS |
| Empresa: plan a medida | `user_plan_overrides`, `admin_set_user_override`; `/admin/planes/` ya concede cortesías (U8b) | Ofertas, planes y cortesías | OFFERS + U8b |
| Bloque de la portada | `platformModules` promete Documentos; fila `storageMb` | Construir D8 o quitarlo (decide el propietario) | D8 |

## 2. Unidades que quedan
Tamaños: S < 0,5 día, M ≈ 1, L ≈ 2, XL > 3 días de agente.

| Unidad | Alcance | Depende de | Tamaño |
|---|---|---|---|
| INT | Integrar U4, U6, U8, D1/U7 en `feat/plataforma`; dejar libre `api/app/upload/` en el matcher de `src/proxy.ts` | — | M |
| GATE | `src/content/feature-registry.ts` (función → `built` + evidencia), `platformOpen = env && unbuilt().length === 0`, `scripts/release-check.mjs`, `/api/health` con funciones sin construir, productos `ecc-gestion` y `ecc-empresa` en `stripe-setup.mjs`. Parte (precio 29/290, quitar «Próximamente», `release:gate`) llega con la ronda de U7 | INT | M |
| D4 | `src/server/app/entity.ts` (`requireEntity`), bienvenida con `create_entity`, `/app/equipo/` (empresas), selector, `/app/ajustes/empresa/` | INT | L |
| PLANUI | `/app/plan/` y `/app/suscripcion/` (vuelta de Checkout y portal; nunca escribe); `PLAN_TAB_ENABLED=true`; URL de `checkout.ts` a `/app/suscripcion/`; portar de AFD | INT, GATE | M |
| LEGAL | `/condiciones/`, `/en/terms/`, `/encargo-tratamiento/`, `/en/dpa/`, privacidad y cookies de la plataforma, `TERMS_VERSION`, enlace en Checkout. Todo pendiente de letrado | INT | M |
| D3 | Límites reales por plan: inventario de claves, funciones de pago cumplidas en la base (`plan_allows`, guardas de EPR, productos, avisos e importaciones), paridad TS ↔ SQL de todas las claves, errores `plan_limit:<clave>` y residual de D1 (tope por empresa después de la RLS) | U7, D4, TEAM, EPR, GPSR | M. Hecho (06/12/2026, rama `d3`, sin integrar): migración `20261207120000_app_entitlements.sql` con reversión; inventario en docs/APP-DESIGN.md §2.13. Pendiente del propietario: confirmar almacenamiento (2.048/10.240 MB) e importaciones (20/200 al mes), hoy supuestos |
| D5 | Inicio (estado por país, plazos a 45 días, umbral) y Países y registros; `EstimateNote`. **Hecha en la rama `d5` (05/12/2026, sin integrar): `/app/`, `/app/paises/`, `/app/paises/[pais]/`, `EstimateNote`; ver docs/PROGRESS.md** | D4 | L |
| LEGAL-2 | Aceptación de condiciones y declaración de uso empresarial en el alta y al aceptar una oferta, guardadas con `TERMS_VERSION` (migración `20261206170000_terms`); enlace en Stripe Checkout (`custom_text`); `TermsAcceptance`/`aceptar-condiciones`. Ver 2.7. **Estado (06/12/2026, rama `legal-2`, sin integrar):** hecho el alta (correo y Google), el inicio de sesión, la subida de `TERMS_VERSION`, la migración `20261206170000_terms`, la guarda de servidor (`requireSessionUser`) y la pantalla; **pendiente** aceptar al aceptar o pagar una oferta (O3/U6: reutilizan `requireSessionUser` y `accept_terms`) y el enlace en Checkout (`custom_text`). D-072 | INT (U4 y U6), LEGAL | M |
| D6 | Calendario, marcas, recordatorios y `.ics` personal. **Hecho en la rama `d6` (06/12/2026), integrada en feat/plataforma; migración sin aplicar**: `/app/calendario/`, migración `20261207130000_calendar`, trabajo `deadline_reminders`, `GET /api/calendar/[token]` | D4 | M |
| D7 | Contador manual, CSV genérico, plantilla y `/api/app/upload/ventas/`. **Hecha en la rama `d7` (06/12/2026, sin integrar): `/app/ventas/` con contador, entrada manual, importación con plantilla y aviso de encargado, lista de importaciones y borrado; sin migración nueva (D-076). Pendiente en IMPORTS: `sales_aggregates` con moneda e importe con signo, `sales_import_commit` v2, Amazon y Shopify.** | D4 | M–L |
| D9 | `/app/servicios/`: encargos, expedientes, catálogo de precio cerrado, pagos, ofertas recibidas | D4 | L. Hecho (06/12/2026, rama `d9`, sin integrar): encargos en solo lectura, solicitudes con conversación, catálogo con importes sin IVA y bloques de Inicio (`HomeServiceBlocks`). Pagos y ofertas recibidas quedan para OFFERS O3 |
| D11 | Backoffice: empresas, encargos (alta y ciclo con conflicto, KYC, hoja de encargo, mandato), capacidades, pagos; migración `backoffice` | INT | L |
| U8b | `/admin/planes/`: `plan_config`, cortesías, `enforce_limits`, desajustes y reprocesado | INT | M. Hecho (05/12/2026, rama `u8b`, sin integrar): límites por plan, cortesías con motivo y caducidad, interruptor con confirmación, comprobación en seco y reprocesado de eventos; el listado de cancelaciones de la app queda para cuando exista `admin_list_cancellations` (PLANUI) |
| OFFERS | O1 (migración, `src/server/offers/*`, `src/lib/security/link-token.ts`; hecha) → O2 (admin y correo; hecha el 06/12/2026 en la rama offers-o2, sin integrar) ∥ O3 (página pública, checkout y webhook; pendiente) | INT, D4, LEGAL | XL |
| TEAM | `entity_invitations`, invitar, aceptar, roles, quitar, salir; `/invitacion/[token]/` | D4, `link-token.ts` | M–L (backend y pantallas hechos en `team-ui`: `/app/ajustes/usuarios/` y `/invitacion/`; falta integrar, aplicar la migración y la segunda auditoría) |
| IMPORTS | Informe de transacciones de IVA de Amazon y exportación de pedidos de Shopify por archivo (CSV), `stream-csv.ts`, `sales_aggregates` | D7 | L. **Hecho (06/12/2026, rama `worktree-agent-ae0e0628687845d8b`, sin integrar): IMPORT-UI, importación de Amazon y Shopify en `/app/ventas/` con vista previa, mismo modelo de `oss_sales` (`sales_aggregates` sigue pendiente), migración `20261207195000_sales_import_sources`, función `csv_marketplaces` y `control.import` en `true` (D-080). Pendiente: informes reales anonimizados.** |
| VATEST | `src/rules/vat-estimate.ts` con `VAT_ESTIMATE_VERSION` y pantalla | D7, IMPORTS | M |
| EPR | `/app/epr/` y `epr_quantities` | D4 | M. Interfaz hecha (06/12/2026, rama `epr-ui`, sin integrar): obligaciones por país y flujo, kilos por material de España, números de registro, upsell de plan; sin migraciones; categorías y frecuencias por país pendientes de verificar |
| GPSR | `/app/productos/` y `products`; prohibido afirmar conformidad | D4 | M. Interfaz hecha (06/12/2026, rama `gpsr-ui`, sin integrar): lista, alta, edición y quitar, seis puntos por producto, upsell de plan; sin migraciones |
| D8 | Documentos (subida, descarga, borrado), portado de AFD sin OCR. **Hecho en la rama `d8` (05/12/2026, revisado tras la auditoría de seguridad el 06/12/2026 y tras su segunda ronda H1 a H7 el 07/12/2026; migración renumerada a `20261207190000`, sin integrar; docs/APP-DESIGN.md §1.6, D-074)** | D4 | M |
| CRON-docs | **Barrido de objetos huérfanos de `entity-documents`** con clave de servicio: objetos del bucket sin fila en `documents` de más de una hora (quedan si el servidor cae entre escribir el objeto y dar de alta la fila). **Pendiente**; se añade a la tarea programada de CRON, con la salida sin datos personales | D8, CRON | S |
| REPORTS | `/app/informes/`, ficha imprimible, CSV con protección de fórmulas | D5, D6, D7, VATEST, EPR, GPSR | M. Hecha (06/12/2026, rama `worktree-agent-adcc8dd7f2c91c91f`, integrada en feat/plataforma 07/12/2026, sin migraciones): siete informes (países, registros, plazos, umbral, IVA por país y trimestre, EPR, GPSR), ficha imprimible `/app/informes/ficha/` (una sección por hoja, sin marco) y CSV por informe en `/app/informes/csv/` (sesión, pertenencia y plan comprobados en la ruta, límite `report-export` de 20 por minuto, protección de fórmulas, BOM). Función de plan `ficha_exportable` (Control); `control.reports` en `true`. Detalle en APP-DESIGN §4.9. Pendiente: E2E sin ejecutar (lo corre quien integra), revisión jurídica de los textos |
| U10 | Exportar y borrar la cuenta (portado de AFD); cancela suscripciones vivas. **Con D8: barrer el prefijo `<entity_id>/` del bucket `entity-documents` (también `delete_entity`), no solo los objetos con fila** | todas las migraciones | L |
| QA | E2E con Supabase y Stripe de prueba, axe, seguridad, privacidad, textos, auditoría visual completa | todo | L |

D10 (avisos de plazos por correo) no está en ninguna tarjeta: después del lanzamiento.

### 2.1 Ofertas personalizadas (contrato)
- Ver la oferta: con el enlace. Aceptar y pagar: con cuenta (correo prerrellenado, Google, alta de la empresa en el mismo paso). El token no va en `?next=`: cookie `ecc_offer` httpOnly de 2 h y `next=/oferta/continuar/`.
- Token de 32 bytes aleatorios en base64url; en la base solo `sha256`. Caduca (30 días por defecto, 90 como máximo); reenviar lo rota; aceptación de un solo uso con bloqueo de fila; ligada al correo verificado o a la empresa.
- Tabla `public.offers` (migración `20261206110000_offers.sql`): referencia `ECC-O-AAAA-NNNN`, estados `draft → sent → viewed → accepted → paid`, más `expired` y `cancelled`; partidas, importe sin IVA, pago único o recurrente (mes, trimestre, año), plan Empresa opcional con límites, plantilla de encargo, condiciones y versión de términos, contenido congelado al enviar (`content_sha256`). Columnas `offer_id` en `service_payments` y `user_plan_overrides`.
- «Vista» se marca con un POST desde el navegador, no con el GET, para que los escáneres de correo no la marquen.
- Stripe con `price_data` (el importe sale del servidor). Pago único: `createServiceCheckout`. Recurrente: suscripción sobre los productos Gestión o Empresa, con `automatic_tax` y `tax_id_collection`. El webhook enruta por `metadata.ecc_offer_id`. Pagar no activa Control: lo activa el personal al aceptar el encargo (D-045).
- Admin `/admin/ofertas/` (lista, nueva, detalle con la misma vista que el cliente); correo en inglés y español con `Idempotency-Key`; página `/oferta/[token]/` con noindex, `no-store`, CSP con nonce y `Referrer-Policy: no-referrer`.

### 2.2 Usuarios (TEAM)
`entity_invitations` con correo en hash, rol `admin|member|viewer`, token en hash, 7 días, una pendiente por empresa y correo, máximo 20, miembros más pendientes ≤ `seats`. Funciones SECURITY DEFINER; nada de escritura directa en `entity_members`. Correo `entity_invite`. Transferir la propiedad queda fuera.

### 2.3 Importaciones
Versión 1 por archivo: el SP-API de Amazon exige el rol restringido «Tax Invoicing» y una app pública de Shopify exige revisión y webhooks RGPD. 30 MB y 300.000 filas como máximo, lista blanca de columnas, sustitución por periodo. Hace falta un informe real anonimizado de cada uno: las columnas no están verificadas.

### 2.4 Estimación de IVA
Módulo puro por país y trimestre (destino por encima del umbral u OSS, ventas nacionales desde stock, sin proveedor presunto, IVA de Amazon si viene). Siempre con «estimación, no declaración» y entrada en LEGAL-REVIEW.

### 2.5 Bloqueo de apertura
Registro de funciones con evidencia; pruebas: toda fila de software apunta al registro, la evidencia existe, no aparece «Próximamente»/«Coming soon» en planes, portada ni `/app/`, y `platformOpen` es falso si falta algo. `release-check` sale con 1 si falta una función, variable o migración.

### 2.6 Migraciones
`20261206170000_terms`, `…100000_backoffice`, `…110000_offers`, `…120000_team`, `…130000_sales_aggregates`, `…140000_epr`, `…150000_products`, `…160000_privacy`. Ninguna está aplicada; ninguna unidad edita la de otra. El integrador serializa los ficheros compartidos: `nav-config.ts`, navegación del admin, `private-paths.ts`, matcher del proxy, `rls-isolation.test.ts`, `feature-registry.ts`, `src/server/cron/registry.ts`, `events.ts`, `package.json`.

### 2.7 LEGAL-2 (tras integrar U6; obligatorio antes de abrir)
Las condiciones y el encargo de tratamiento (LEGAL) son páginas pendientes de letrado; LEGAL-2 las hace vinculantes: (1) casilla de aceptación de las condiciones (con el encargo) y declaración de que se usa la plataforma en el ámbito de una actividad empresarial o profesional, en la pantalla `aceptar-condiciones` (D-072: no en el formulario de alta, que solo informa); (2) lo mismo, mostrando la versión vigente, al aceptar una oferta; (3) se guardan versión (`TERMS_VERSION`, exactamente), fecha y usuario en la migración `20261206170000_terms`; (4) enlace a las condiciones en Stripe Checkout. Hace falta por el art. 5 y el art. 7 de la Ley 7/1998 (condiciones generales: conocimiento y aceptación) y por el art. 28.3 y 28.9 RGPD (contrato de encargo por escrito, también en formato electrónico). Al subir `TERMS_VERSION` se pide nueva aceptación (hay un test que ata el texto a la versión). Hasta que exista, las páginas siguen sin publicar (noindex, sin enlaces) y la plataforma no abre.

## 3. Lista para producción

Lo hacen los agentes: las unidades, `release:check` en verde, documentación, plantilla SQL del primer admin, guion de copia de Storage, pruebas contra staging cuando haya acceso, comprobación de la cadena de proxies.

Solo el propietario:
1. Supabase de ECC en la UE (plan de pago), migraciones en orden, Auth (URL, confirmar correo, SMTP de Resend, plantillas, TOTP, pedir la contraseña actual, cambio de correo seguro), avisos de seguridad (los de contraseña y 2FA los envía la plataforma), DPA, primer admin con TOTP.
2. Google OAuth de ECC.
3. Stripe de ECC: cuenta y facturación, Stripe Tax, precios 29/290 y productos Gestión y Empresa, clave restringida, webhook con barra final, Radar; consulta fiscal sobre inversión del sujeto pasivo y VeriFactu.
4. Resend: dominio, SPF/DKIM/DMARC, buzón comercial@ probado.
5. Hostinger: Node 22, variables (lista en DEPLOY-HOSTINGER), tareas programadas (limpieza diaria y conciliación cada hora), staging propio.
6. Copias de seguridad de Supabase, Storage y `LEADS_DIR`.
7. Jurídico: condiciones, DPA, privacidad, cookies, textos de pago, ofertas y estimaciones; dato registral; póliza de PRAETORIA SL antes de cualquier representación.
8. Abrir: `release:check` y E2E de staging en verde → `NEXT_PUBLIC_PLATFORM_OPEN=true` → `BILLING_ENABLED=true`. El despliegue a producción, solo con orden expresa del propietario.

## 4. Orden
- T0: INT (integrador, una rama tras otra).
- T1: D4 · GATE · PLANUI (+ LEGAL; LEGAL-2 en cuanto U6 esté integrada).
- T2: D5 · D6 · D7 (+ U8b).
- T3: O1 · D11 · D9 (+ D8).
- T4: O2 · O3 · TEAM.
- T5: IMPORTS · EPR · GPSR (+ VATEST módulo).
- T6: VATEST pantalla · REPORTS · U10.
- T7: QA y correcciones.

Cada unidad: revisión independiente; auditoría de seguridad en OFFERS, TEAM, IMPORTS, D8, D11 y U10; de privacidad en IMPORTS, D8, OFFERS y U10; axe y auditoría visual en todas las pantallas.

## 5. Preguntas abiertas para el propietario
- Cuotas recurrentes de Gestión por oferta: ¿se cancelan desde el portal de Stripe o solo a través de ECC?
- Documentos (D8): ¿se construye o se quita de la portada?
- Periodo de gracia al terminar un encargo (APP-DESIGN §8 P5) y plazos de conservación.
- Informes reales anonimizados de Amazon y Shopify para las importaciones.

## 6. Respuestas del propietario (05/12/2026)
- Documentos (D8): se construye.
- Cuotas recurrentes de Gestión contratadas por oferta: la baja solo a través de ECC (el portal de Stripe no permite cancelarlas; ECC cierra el encargo y la cuota a la vez).
- Ofertas personalizadas: para aceptar y pagar hace falta cuenta; ver la oferta basta con el enlace.
- Siguen abiertas: periodo de gracia al terminar un encargo, plazos de conservación e informes reales anonimizados de Amazon y Shopify.
- Plan y suscripción (PLANUI), por indicación del propietario: igual que en Asesoría Fiscal Digital. Se portan `autonomos/src/app/app/plan/page.tsx`, `plan/cambiar/`, `suscripcion/` y `src/components/app/plan/{CancelSubscriptionFlow,PlanChangeSummary,PlanParts}.tsx`. «Cancelar suscripción» es una acción discreta (enlace, nunca el botón principal) siempre disponible, con motivo obligatorio, comentario opcional, alternativas según el motivo (plan menor o ayuda) y cancelación al final del periodo pagado con la fecha exacta; motivos guardados para el admin. Método de pago, facturas y datos de facturación desde el portal de Stripe (configuración explícita: sin pausa ni cambio de plan, D-069/U7). La baja no se esconde más allá de eso: debe poder hacerse en pocos pasos.

## 7. Endurecimiento del acceso antes de abrir (re-auditoría de U4, 05/12/2026)
Unidad AUTHHARD, sobre `feat/plataforma` tras integrar U4 y U6:
- R1 (HECHO 06/12/2026, rama `r1-ratelimit`, D-077; la migración `20261207180000` está sin aplicar) (media, bloqueaba la apertura): los límites en memoria (`src/lib/leads/rate-limit.ts`, 50.000 claves con expulsión de las más antiguas) se vacían con una avalancha de unas 25.000 peticiones o con un reinicio. En `limited()` (`src/server/auth/email-access.ts`) se comprueban primero los ámbitos por IP y se sale sin crear claves de dirección; `email_day` cuenta solo si todo lo demás pasa; los ámbitos de alto valor (global, ip_hour, email_day) en un mapa propio; un límite persistente antes de rotar el token (RPC que lee el recuento del día en `email_log` por dirección); `limit_req` de Nginx o CAPTCHA en registro y recuperación.
- R2 (HECHO 06/12/2026 con R1, D-077): diez peticiones desde una IP bloqueaban una dirección 24 h. Ahora una IP gasta como mucho 4 envíos al día sobre una dirección y los intentos de una IP agotada no cuentan en el diario de la dirección; hacen falta al menos tres IP distintas. Queda el atacante distribuido (borde: `limit_req` o CAPTCHA, docs/DEPLOY-HOSTINGER.md).
- R3: correo propio para el reenvío sobre una cuenta pendiente («se ha pedido un nuevo registro; el enlace y la contraseña anteriores ya no sirven; si no has sido tú, ignóralo») y mensaje de enlace caducado que remita al último correo o a «He olvidado mi contraseña».
- R5: medir en staging el tiempo de cada rama y subir el mínimo de 1,2 s si hace falta.
- R6: los avisos de seguridad de Supabase solo llegan con el SMTP propio y salen con su plantilla; decidir cuáles se activan para no duplicar los de la app.
- R7: prueba de la nota de reenvío.

## 8. Lanzamiento comercial (indicación del propietario, 05/12/2026)
Al final, cuando la plataforma esté integrada, revisada y en `main`:
- MARKETING: reforzar la propuesta de la plataforma en la portada (es y en primero, luego el resto de idiomas), con argumentos verificables y sin cifras, clientes ni testimonios inventados; auditoría visual y de conversión.
- PLANS2: página de planes nueva y más comercial (comparativa, preguntas frecuentes, llamadas claras), con las funciones de las tarjetas ya construidas (D-069: la puerta de lanzamiento debe estar en verde) y precios desde `src/content/plans.ts`.
- Tras el despliegue: reenviar el sitemap en Search Console y usar el cupo diario de unas 10 solicitudes de indexación (Inspección de URLs) con las URL nuevas o cambiadas más importantes (portada es/en, planes es/en, condiciones y encargo si ya están aprobadas). La solicitud de indexación se hace a mano en Search Console o con la cuenta del propietario; la API de indexación de Google no sirve para estas páginas.
- MCP-ACCOUNT (después del lanzamiento, propuesta aceptable para el propietario): el MCP público ya existe (`src/lib/agent/mcp.ts`, 14 herramientas de cumplimiento) y es más amplio que el de AFD; las dos herramientas de AFD (normativa y regímenes de autónomos) son terreno de AFD (D-044) y no se copian. Lo nuevo sería un MCP con cuenta y OAuth 2.1 (solo lectura: estado por país, umbrales y estimación de IVA, calendario, productos GPSR, cantidades EPR), cuando existan VATEST, EPR, GPSR y REPORTS. Requiere auditoría de seguridad propia.

Indicación del propietario (05/12/2026) para LEGAL-2: la aceptación es obligatoria para todos. Al registrarse (con correo o con Google) y al iniciar sesión, cualquier usuario que no haya aceptado la versión vigente de las condiciones y del encargo de tratamiento va a la pantalla `aceptar-condiciones` y no puede usar `/app/` hasta aceptarlas; lo mismo cuando sube `TERMS_VERSION`, también para usuarios existentes. Comprobación en el servidor (guarda de `/app/` y del callback de acceso), no solo en la interfaz. Pantalla centrada con enlaces a los textos, casillas sin marcar por defecto, botón «Aceptar y continuar» y salida «Cerrar sesión».

Decisión de diseño (05/12/2026, auditoría de O1): el portal de Stripe se configura **sin** `subscription_cancel` (solo método de pago, facturas y datos de facturación). La baja de Control se hace dentro de la app con el flujo de PLANUI (como AFD: motivo, alternativas y baja al final del periodo, por la API de Stripe); las cuotas de ofertas solo las da de baja ECC. Así el portal no puede cancelar una cuota de oferta (§6). El webhook marca y avisa de cualquier cancelación de una suscripción de oferta que no haya iniciado ECC. O3 enruta los eventos con `metadata.ecc_offer_id` antes del `switch` de `handleEvent` (nunca `syncSubscription`, `markServicePayment*` ni `expireOtherControlSessions`), aplica la regla de `reusableSession` de U7 (una sesión completada impide crear otra) y exige aal2 antes de aceptar y de pagar.
