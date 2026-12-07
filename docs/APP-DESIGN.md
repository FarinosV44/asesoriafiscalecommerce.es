# Diseño del área privada /app/ (dominio de ECC)

Fecha: 03/12/2026 · Rama: `feat/plataforma` · Estado: propuesta de arquitectura. El propietario tiene que decidir los puntos marcados como **[Pregunta]**. Las premisas sin confirmar van marcadas como **[Supuesto]**.

He leído CLAUDE.md, docs/DECISIONS.md (D-029, D-044 a D-053, D-062 y D-063), COMPETITIVE-FEATURES §4 y §5, PLATFORM-PORT, LEGAL-MATRIX, PROGRESS, LESSONS-LEARNED, `src/rules/{engine,dispatch,calendar,inputs,i18n/core,i18n/disclaimer}.ts`, `src/content/{fees,prices,site,catalog,tariffs,tools}.ts`. También la migración de cimientos de U2 (`20261203220000_foundations.sql`, worktree `agent-a59e5f00dfbd8e8f7`), el kit de UI de U1 (`agent-ae9d76c0f8fd86f45`, iconos) y, de AFD, `nav-config.ts`, `billing/{features,entitlements,limits}.ts`, `plan-matrix.ts`, `alerts.ts`, `lib/alerts.ts`, `documents/{upload,store}.ts`, `lib/import/csv-parse.ts` y las migraciones `core`, `plan_config` y `document_ai_hardening`.

---

## 0. Decisiones estructurales (resumen)

| # | Decisión | Opciones | Recomendación |
|---|---|---|---|
| E1 | Tenencia (multiempresa) | **A.** La suscripción sigue siendo por usuario (`subscriptions.user_id`, como en U2). Las empresas (`entities`) cuelgan de un propietario de facturación (`billing_owner_id`) y los miembros acceden por `entity_members`. **B.** La suscripción pasa a ser por entidad: hay que cambiar U2, y «Control: 2 entidades» exigiría dos suscripciones. | **A.** No toca los cimientos y encaja con D-063: una cuota cubre 2 entidades y 3 usuarios. |
| E2 | Entidad activa en la URL | **A.** Rutas de §4.1 (`/app/paises/`). La entidad activa va en una cookie validada contra la pertenencia y cada mutación lleva `entityId` explícito, que se comprueba. **B.** Segmento en la ruta (`/app/e/<id>/paises/`). | **A.** Las rutas y `nav-config` siguen siendo estáticas y la mayoría de cuentas tendrá una sola entidad. El riesgo de dos pestañas con entidades distintas se cubre porque la mutación no se fía de la cookie (lo comprueba una prueba). |
| E3 | Gestión incluye Control | **A.** Un encargo activo con `includes_app` en cualquier entidad del propietario sube **la cuenta** a Control. **B.** Solo sube la entidad gestionada. | **A.** Es una sola regla, igual en SQL y en TS. Que un cliente de Gestión pueda abrir una segunda entidad con Control coincide con lo que Control ya da. **[Pregunta 5]** |
| E4 | Encargos | **A.** Tabla `engagements` (relación contractual: alcance, requisitos de aceptación, cuota, vigencia), con `cases` como trabajo y conversación. **B.** Columnas nuevas en `cases`. | **A.** Los requisitos de LEGAL-MATRIX §3 (KYC, conflicto, hoja de encargo, mandato, seguro) y la subida a Control necesitan un registro contractual claro. Un encargo recurrente dura años y tiene muchos expedientes. |
| E5 | Criterio del estado por país | Módulo puro nuevo `src/rules/status.ts` con `STATUS_VERSION` propio, como `quick-tools.ts` con `QUICK_RULES_VERSION`. No toca `engine.ts` ni `RULES_VERSION`. | Sí. Relacionar hallazgos con registros es criterio nuevo y debe ir versionado y revisarse por separado. |
| E6 | Dependencias | Ninguna nueva. El CSV usa el lector portado de AFD (`lib/import/csv-parse.ts`), ampliado a lectura incremental en Fase 2. La ficha exportable es una página con hoja de impresión («Guardar como PDF»), como los resultados de las herramientas públicas. | Sin cambios de licencia. |

**Pasos irreversibles o caros de deshacer (marcados):**
1. Tenencia por entidad (E1). Pasar después de `owner_id` a `entity_id` sería una migración de datos, así que se decide ahora.
2. Esquema de rutas del bucket `<entity_id>/<uuid>.<ext>`. Mover objetos después es caro.
3. Claves que se guardan en la base de datos y pasan a ser contrato: `Deadline.key` de `calendar.ts` (en `deadline_marks`), alcances de encargo (`check` SQL), claves de `PlanLimits` (JSON de `plan_config` de U7) e ids del catálogo de cobro (Price de Stripe `ecc-svc-<id>`).
4. Cobro real (Stripe live) y aceptación de mandatos: los decide solo el propietario (D-062, LEGAL-MATRIX §3.1).

---

## 1. Pestañas y navegación

### 1.1 `nav-config.ts` (contrato para U6)
Se extiende la forma de AFD: más grupos y visibilidad según el encargo. Los bloqueos por plan se resuelven en la página con `UpgradeNotice`, como en AFD, no en el menú.

```ts
// src/components/app/nav-config.ts (ECC)
export type AppNavGroup = "resumen" | "cumplimiento" | "gestion" | "cuenta";
export const APP_NAV_GROUPS: readonly { id: AppNavGroup; label: string | null }[] = [
  { id: "resumen", label: null },
  { id: "cumplimiento", label: "Cumplimiento" },
  { id: "gestion", label: "Con ECC" },
  { id: "cuenta", label: "Cuenta" },
];
export interface AppNavItem {
  href: string;
  label: string;
  icon: AppIconName;            // nombres del kit de U1
  also?: readonly string[];
  group: AppNavGroup;
  /** Solo visible si la entidad activa tiene un encargo activo con alguno de estos alcances. */
  requiresScope?: readonly EngagementScope[] | "any";
}
// Fase 1
export const APP_NAV: readonly AppNavItem[] = [
  { href: "/app/", label: "Inicio", icon: "dashboard", group: "resumen" },
  { href: "/app/paises/", label: "Países y registros", icon: "globe", group: "cumplimiento" },
  { href: "/app/calendario/", label: "Calendario", icon: "calendar", group: "cumplimiento" },
  { href: "/app/ventas/", label: "Ventas y umbrales", icon: "chart", group: "cumplimiento" },
  { href: "/app/documentos/", label: "Documentos", icon: "folder", group: "cumplimiento" },
  { href: "/app/servicios/", label: "Servicios y encargos", icon: "briefcase", group: "gestion" },
  { href: "/app/equipo/", label: "Empresas", icon: "building", group: "cuenta" },
  { href: "/app/plan/", label: "Plan y facturas", icon: "card", also: ["/app/suscripcion/"], group: "cuenta" },
  { href: "/app/ajustes/", label: "Ajustes", icon: "sliders", also: ["/app/seguridad/"], group: "cuenta" },
];
export function visibleNav(nav: readonly AppNavItem[], ctx: { scopes: readonly EngagementScope[] }): AppNavItem[];
```
`isNavActive` se porta sin cambios. Regla de AFD que se mantiene: el orden del array es el orden en pantalla y una ruta no listada sigue existiendo. **En el menú solo entra una ruta que ya existe** (prueba: cada `href` tiene `page.tsx`).

Fase 2 añade: `/app/declaraciones/` (checklist, grupo «gestion», `requiresScope` de declaraciones), `/app/pagos/` (euro, ídem), `/app/buzon/` (inbox, `"any"`), `/app/epr/` (box, «cumplimiento»), `/app/productos/` (tag, «cumplimiento») y «Usuarios» dentro de `/app/equipo/`. Fase 3 añade: `/app/asistente/` (chat, «gestion») y `/app/integraciones/` (plug, «cuenta»).

**Coordinación con U6:** PLATFORM-PORT dice que U6 porta las pestañas `documentos` y `alertas` de AFD. **No deben portarse con el modelo `owner_id` de AFD.** Los documentos son de la entidad (D8) y los avisos van por entidad (D10). U6 entrega el shell, `ajustes`, `seguridad`, `plan` y `suscripcion`.

### 1.2 Pantallas de Fase 1 (MVP)

| Ruta | Qué muestra | Estado vacío | Acciones principales | Plan |
|---|---|---|---|---|
| `/app/bienvenida/` | Alta de la empresa: razón social, país de establecimiento, NIF-IVA y el perfil de cumplimiento (pasos `markets`, `stock`, `channels`, `volume`, `products`, `brand` del evaluador integral; `establishment` se deriva del país). | — | Guardar y seguir. Saltar el perfil (Inicio queda en gris). | Gratis |
| `/app/` Inicio | Cabecera de la entidad. **Estado por país** en tarjetas con píldora de texto (no solo color): «Sin pendientes según tus datos», «Revisar», «Acción necesaria» o «Sin datos», con los 3 primeros motivos y el próximo plazo. Debajo: **próximos plazos** (45 días), **tareas** calculadas (registros que faltan, plazos sin confirmar, documentos que caducan, perfil incompleto), **umbral OSS** si aplica, **tus encargos** y un pie con versiones (reglas, estado, calendario) y el aviso de `disclaimerEs`. | Sin perfil: tarjeta «Cuéntanos dónde y cómo vendes» con botón «Empezar». Sin países: «Añade tus mercados». | Completar perfil. Añadir registro (prerrellenado desde la regla). Marcar plazo. Pedir presupuesto (`/app/servicios/?servicio=<Finding.service>`, mismo parámetro que D-051). | Gratis |
| `/app/paises/` | Tabla por país con el tipo de registro y su etiqueta local (LUCID, RII-AEE, IDU, Registro de Productores), identificador, estado (planificado, solicitado, en trámite, concedido, suspendido, baja, no necesario), fechas, quién lo gestiona y representante. Encima: «Obligaciones según tus datos», con nivel (identificada, posible, revisión profesional). | «Aún no has añadido registros. Según tus respuestas necesitarías:» y la lista con «Añadir» en estado «planificado». | Añadir o editar (solo filas que gestiona el cliente). Marcar «No necesario» con motivo. Filtrar por país. «Exportar ficha». Las filas que gestiona ECC salen con candado: «Lo gestiona ECC · encargo ECC-E-…». | Gratis |
| `/app/paises/[pais]/` | Detalle: explicación del estado, hallazgos con enlace y fuente, registros, plazos y documentos de ese país. | Ídem. | Ídem. | Gratis |
| `/app/paises/ficha/` | **Ficha de cumplimiento** para imprimir o guardar en PDF (hoja de impresión): entidad, NIF-IVA y, por país, NIF-IVA, OSS/IOSS, EORI, números EPR por flujo, persona responsable GPSR, quién lo gestiona, fechas, fecha de generación, versiones y aviso: «Ficha generada con los datos que has introducido. No es un certificado ni acredita el cumplimiento.» | Sin registros concedidos: «Todavía no hay registros concedidos que mostrar». | Imprimir o guardar como PDF. | **Control** |
| `/app/calendario/` | Plazos del año (cambio al siguiente) agrupados por mes: fecha, modelo, título, periodo, país, estado (pendiente, presentada, no aplica, vencida sin confirmar) y quién lo gestiona. Recordatorios propios. Notas fijas de `calendar.ts`: días inhábiles; 303 mensual, REDEME y gran empresa no cubiertos; el 369 no se traslada. | «Con tus registros actuales no calculamos plazos. Cubrimos OSS, IOSS, 349, Intrastat y el 303/390 de empresas no establecidas con NIF-IVA español.» Botones «Añade tus registros» y «Añade un recordatorio». | Marcar como presentada o deshacer (solo plazos del cliente). Añadir recordatorio. Descargar .ics. Ir a avisos por correo (Control). | Gratis (avisos: Control) |
| `/app/ventas/` | **Contador OSS**: año en curso y anterior, barra con texto, tabla mes × país de destino, mensaje del estado (§4.6) y aviso «Estimación orientativa, no es una declaración». Historial de importaciones. | Entidad UE: «Añade tus ventas a consumidores de otros países de la UE para vigilar el umbral de 10.000 €». Fuera de la UE: «El umbral no se aplica a empresas no establecidas en la UE» y enlace a la regla. | Añadir o editar importe (mes, país, base sin IVA). Importar CSV genérico (Control) y descargar plantilla. Borrar importación. | Gratis (CSV: Control) |
| `/app/documentos/` | Lista con categoría, país, registro enlazado, caducidad («caduca en N días», «caducado»), «subido por ti» o «por ECC». | «Guarda aquí certificados de alta, mandatos y justificantes. Te avisamos antes de que caduquen.» Aviso: «No subas documentos de identidad ni datos de tus clientes.» | Subir (PDF, JPG, PNG o WebP; 10 MB). Descargar. Editar datos. Borrar (salvo lo probatorio o lo subido por ECC). | Gratis (cuota por plan) |
| `/app/servicios/` | **Tus encargos**: referencia, estado, alcance, países, modo (directo o con colaborador nombrado), vigencia, cuota, enlace de pago si el admin lo pegó, hoja de encargo. **Expedientes** (de `cases`). **Contratar**: catálogo de precio cerrado con importe de `fees.ts`/`prices.ts` y «Pagar» o «Pedir presupuesto». **Pagos de servicios** con su estado de aceptación. **Tu contacto**: nombre y credencial verificada del profesional asignado. | «Aún no tienes encargos con ECC.» Debajo, los servicios que sugieren tus hallazgos. | Pedir presupuesto (abre expediente). Pagar servicio (Checkout). Escribir en un expediente. | Gratis (contratar está abierto a todos) |
| `/app/servicios/expedientes/[id]/` | Hilo de mensajes de `case_messages`. | — | Responder. | — |
| `/app/servicios/pago/` | Vuelta de Stripe: «Hemos recibido tu pago. Queda sujeto a la aceptación del encargo.» **Esta página no marca nada como pagado.** | — | Volver. | — |
| `/app/equipo/` | Empresas de la cuenta. Selector de entidad activa. | Una sola empresa. | Añadir empresa (límite `entities`). Renombrar. Borrar (sin encargos ni pagos). | Gratis 1 · Control 2 |
| `/app/plan/` | Port de U7 con la matriz de ECC. Si el origen es un encargo: «Control incluido en tu encargo ECC-E-…». | — | Cambiar de plan. Facturas. | — |
| `/app/ajustes/` | Empresa (datos y perfil de cumplimiento, operaciones intracomunitarias, obligación de Intrastat), Avisos (Control), Seguridad (U4/U6), Privacidad y cuenta (U10). | — | Guardar. | — |

El selector de entidad va en la cabecera del shell y solo aparece con más de una entidad.

### 1.3 Fase 2
- **Ventas y umbrales:** CSV de Amazon y Shopify (§5), países con stock FBA, estimación de IVA por país. Control.
- **Declaraciones** (`/app/declaraciones/`): por país y periodo, borrador de ECC → pendiente de tu aprobación → aprobada → presentada, con justificante. «Presenta ECC» solo en modelos españoles directos; en el resto, «Mediante colaborador: <nombre>». Vacío: «Aquí verás las declaraciones que presentamos por ti». Acción: aprobar. Solo con encargo.
- **Pagos** (`/app/pagos/`): importe, plazo, instrucciones y subida de justificante. «Pagas tú directamente a la Administración.» Solo con encargo.
- **EPR** (`/app/epr/`): obligaciones por país y flujo, kilos por material y categoría (España: MITECO y SCRAP), números para el marketplace. Control.
- **Productos** (`/app/productos/`): fichas por tipo con fabricante, operador responsable, mercados, documentos e incidentes. Nunca dice «conforme». Control.
- **Buzón** (`/app/buzon/`): cartas y requerimientos con resumen en español, plazo y siguiente paso (los redacta el personal). Con encargo. **[Pregunta 14]**
- **Equipo:** invitaciones y roles (owner, admin, member, viewer). Notificaciones dentro de la app. Avisos por correo de eventos.

### 1.4 Fase 3
App de Shopify (OAuth), SP-API de Amazon (rol restringido «Tax Invoicing», COMPETITIVE-FEATURES §4.3), asistente con fuentes sobre las herramientas MCP (D-048), traducción de cartas, API o MCP privado (Empresa), eBay, Etsy y Zalando.

---

### 1.5 Implementación de D4: empresas del área privada (05/12/2026)
Rama `d4` sobre `feat/plataforma` y U6. Lo de aquí es el contrato que usan D5 a D9.

**Empresa activa (E2, opción A).**
- `src/server/app/entity.ts`: `requireEntity(next, { minRole? })` devuelve lo de `requireAppUser` más `{ entity, role, entities, canManage, canEdit }`. Sin ninguna empresa redirige a `/app/bienvenida/?next=…`; con `minRole` y rol inferior en la empresa activa, 404. `loadEntityState` (sin redirigir) lo usa el marco para el selector; `listMyEntities`, `loadEntityDetail` (perfil de cumplimiento y datos intracomunitarios) y `requireEntityAccess(entityId, minRole)` completan el módulo.
- La empresa activa sale de la cookie `ecc_entity` (httpOnly, `SameSite=Lax`, solo bajo `/app`, un año) **solo si es una de las empresas de las que la persona es miembro**. Las empresas se leen de `entity_members` con la empresa incrustada y con la sesión de la persona (no de `entities` a secas: su política de lectura también deja ver las de un expediente abierto asignado al personal). Cookie ausente, mal formada o con el id de otra cuenta: se ignora y se usa la primera empresa por antigüedad. Una cookie es una preferencia, nunca una autorización. Un error de lectura no es «sin empresas»: se propaga a `error.tsx` en lugar de ofrecer crear una duplicada.
- Las acciones de servidor no leen la cookie: reciben `entityId` explícito y llaman a `requireEntityAccess` (o, en `updateEntity`, comprueban el rol contra la lista de pertenencias). Dos pestañas con empresas distintas no se pisan. Una consulta de datos de la empresa filtra siempre por `entity.id`; RLS lo exige igualmente.
- La lógica pura (roles, elección de la empresa activa, validación, errores de la base de datos) está en `entity-core.ts` y se prueba con dobles; `entity-actions.ts` solo la cablea.

**Alta (`/app/bienvenida/` y `/app/equipo/nueva/`).** Un solo formulario (`EntityForm`): razón social, país de establecimiento, NIF-IVA opcional y las preguntas del perfil de cumplimiento. `createEntity` valida de nuevo, aplica el límite por titular y llama a `create_entity` (el propietario de facturación sale de `auth.uid()`, nunca del formulario). Los límites del plan los aplica el disparador `entities_limits`: `plan_limit:entities` llega como `code: "plan_limit"` y la pantalla ofrece «Ver planes» (`plansHref`, hoy el adelanto de la portada hasta que PLANUI aporte la página) en lugar de un error genérico; `hard_limit:entities` (50) tiene su texto. `app_private.plan_limit` es real desde U7 (`20261204100000_billing.sql`, lee `enforce_limits` y el plan efectivo) y D3 la hace fallar cerrada ante un plan desconocido (§2.13): con `enforce_limits` encendido el aviso del plan sale de verdad; la prueba E2E lo comprueba con un simulado que lanza el mismo error. La primera empresa completa `profiles.company_*` si faltaban (quien entró con Google) y cierra la incorporación; después, cuenta y empresa son independientes (D1). Con empresa ya creada, la bienvenida no pide nada y sigue al destino.

**Perfil de cumplimiento (mínimo y documentado).** Seis preguntas, las del evaluador integral con su mismo texto y opciones (`toolLabels*` y `localiseOption`): países de venta (`markets`, al menos uno), países con stock (`stockMarkets`), canales, tramo de venta a distancia (`crossBorderB2C`), importaciones de bajo valor (`importsLowValue`), tipos de producto (`products`, al menos uno) y marca propia y fabricante fuera de la UE (`ownBrand`, `manufacturerOutsideEU`). Se guardan las **ocho** claves, sin `establishment` (se deriva del país con `establishmentFor`), con valores explícitos: es lo que exige `answersForEntity` (D2), que una prueba comprueba con la salida real. Se puede saltar (la empresa queda con `{}` y Inicio la trata como «sin perfil»); sin contestar y sin tocar no se envía. El servidor valida con `answersInputFor("evaluador-obligaciones-ecommerce").omit({ establishment: true })`; no hay texto libre.

**Selector.** Solo con más de una empresa, en la barra lateral (escritorio) y en una barra bajo la cabecera (móvil, a 320 px sin desbordar). Es `PremiumSelect` (combobox de solo selección con lista; Intro, flechas, Inicio, Fin, Esc y escritura) dentro de un formulario con acción de servidor: al elegir se envía solo y la acción comprueba la pertenencia. Enlace «Todas las empresas».

**`/app/equipo/` («Empresas»).** Una tarjeta por empresa (país, NIF-IVA, rol, «Activa»), de la misma altura en cada fila y con las acciones pegadas al pie: «Trabajar con esta empresa» (formulario con acción de servidor, sin JavaScript) y «Datos de la empresa» (solo owner y admin; si no es la activa, la activa y abre sus ajustes). El destino tras elegir sale de una lista cerrada. Fuera de este alcance, a propósito: **borrar** una empresa (la RPC `delete_entity` rechaza si hay documentos y el borrado del objeto del bucket es de D8) y **usuarios e invitaciones** (unidad TEAM): ninguno de los dos se muestra mientras no exista.

**`/app/ajustes/empresa/`.** Razón social, NIF-IVA, perfil, y operaciones intracomunitarias e Intrastat (sí, no o «todavía no lo sé» = null). El **país no se edita**: no está en el GRANT por columna de `entities` y el disparador lo bloquea con un encargo vigente; se muestra bloqueado con la razón. Solo owner y admin; viewer y member ven los datos en solo lectura y el servidor rechaza aunque se fuerce (`forbidden`). `/app/ajustes/` enlaza a esta pantalla y renombra la tarjeta de `profiles` como «Titular de la cuenta».

**Contrato para D5 a D9 (ronda de auditoría de D4, 05/12/2026).**
- `requireEntity` y `requireEntityAccess` no cambian. Una acción nueva sigue el mismo patrón: sesión verificada, limitador **antes** de leer pertenencias, `entityId` explícito comprobado contra `entity_members` y rol mínimo; escribe con la sesión de la persona bajo RLS.
- **`compliance_profile` se vuelve a validar al leerlo.** La base de datos no es una frontera de confianza para ese jsonb: quien lo lea (D5 y siguientes) pasa por `profileInputFromStored` (`compliance-profile.ts`), que lo valida con el mismo esquema que la escritura y devuelve null («sin perfil») si no valida, nunca respuestas a medias; `answersForEntity` (D2) exige además las ocho claves.
- **Datos de la cuenta (`profiles.company_*`) a partir de una empresa.** Solo sale de una empresa de la que la persona es `owner` (un asiento de visor en la de otro no aporta nada), solo con el perfil leído sin error, solo se rellenan los campos vacíos y la escritura lleva la condición «sigue vacío» (`.is(col, null)`); nunca se sobrescribe una empresa ya escrita. Los valores salen de la empresa validada por `createEntityCore` (`account`), no de la entrada del formulario. Código: `accountFillPlan` (`entity-core.ts`) y `applyAccountFill` (`account-fill.ts`).
- Limitadores: `updateEntity` y las acciones de elegir empresa (`allowEntitySwitch`, 60 por minuto y titular) comprueban el límite antes de tocar la base de datos. El borrado de `ecc_entity` al cerrar sesión lo hace LEGAL-2, no D4.

**Pruebas.** `tests/unit/entity-core.test.ts`, `entity-guard.test.ts`, `entity-actions.test.ts`, `entity-copy.test.ts`; E2E en `tests/e2e/app-shell.spec.ts` (simulado ampliado con `entity_members`, `entities` y `create_entity`). Cambios a pruebas de U6 por requisito nuevo de D4: el menú lleva «Empresas», una pestaña puede llamar a `requireEntity` (que incluye `requireAppUser`) y la bienvenida monta `EntityForm`. Los textos están en `src/content/platform/entity-copy.ts` (inglés y español).

### 1.6 Implementación de D8: documentos del área privada (05/12/2026, revisada tras la auditoría de seguridad del 06/12/2026)
Rama `d8` sobre `d4`. Lista, subida, descarga, edición de datos y borrado de los documentos de la empresa activa. Sin OCR ni lectura del contenido (D-062: no se porta el OCR de AFD).

**Modelo: el servidor es el ÚNICO escritor del bucket (auditoría F3, D-074).** Una versión anterior abría INSERT y DELETE de storage a la sesión de la persona; la auditoría mostró que así `sha256`, `size_bytes` y `verified_at` eran afirmaciones del cliente (quien llama a Storage a mano sube otros bytes que los que registró). Ahora **el cliente no tiene INSERT, DELETE ni SELECT en el bucket** (H3: la migración retira con `drop policy` la política permisiva de lectura `entity_documents_select` de D1; las restrictivas siguen intactas). Lo que se comprueba con la sesión de la persona (mismo origen, sesión con 2FA y condiciones, pertenencia, rol, límites, tipo real de los bytes) decide, y **después** `src/server/documents/storage-writer.ts` escribe con la clave de servicio. Ese módulo está en `SERVICE_CLIENT_ALLOWED` de `tests/unit/admin-surface.test.ts` con su justificación; hace cuatro cosas (guardar un objeto nuevo sin sobrescribir, quitarlo, firmar el enlace de descarga y dar de alta la fila) y no recibe nunca una ruta, un tipo ni una empresa del navegador. La migración `20261207190000_documents_client.sql` (con su reversión) deja:
- `public.document_register(p_entity, p_user, p_path, p_title, p_category, p_mime, p_size, p_sha256, p_country, p_issued_on, p_expires_on) returns uuid`, SECURITY DEFINER, **solo `service_role`** (`require_service_role()`): comprueba que `p_user` es miembro con rol `member` o más, valida la ruta (`<entidad>/<uuid>.<ext>` con la extensión que corresponde al MIME), el título (1 a 160), el tamaño (1 a 10 MB), el hash, la categoría **de cliente** (no `mandate`, `engagement_letter` ni `payment_receipt`, que son de ECC) y las fechas, y **que el objeto existe en `storage.objects` con `metadata.size` igual al declarado** (el tamaño sale de lo que escribió el servidor). Fija `uploaded_by = p_user`, `uploaded_by_staff = false`, `evidence = false`, `verified_at = now()`. Errores: `document_forbidden`, `document_invalid`, `document_object_missing`, `document_duplicate` (único `entity_id, sha256`); los topes duros (2.000 por empresa, 10 GB por propietario) y el de plan (`storageMb`) siguen siendo los disparadores de D1.
- `public.document_delete_begin(p_document) returns text` (H4), SECURITY DEFINER, con la sesión de la persona (2FA, no anónima y `terms_ok()`): **bloquea la fila** (`for update`) con el predicado de lo que el cliente puede gestionar, la **marca** (`documents.delete_started_at = now()`, columna nueva que el cliente no puede escribir) y devuelve la ruta del objeto. Mientras la marca tenga menos de 10 minutos, `admin_document_retention_set` rechaza cualquier cambio (`document_delete_in_progress`): el personal ya no puede convertir el documento en prueba entre la comprobación y la retirada del objeto. Si falla la retirada del objeto no hace falta desmarcar: la marca caduca sola y el reintento vuelve a reservar. Auxiliar `app_private.document_for_client_delete` (sin ejecutable para nadie), compartido con `document_delete`.
- `public.document_delete(p_document) returns void`, SECURITY DEFINER, con la sesión de la persona (y, desde LEGAL-2, `if not app_private.terms_ok() then raise exception 'terms_not_accepted'`, que exige `tests/unit/terms-rls.test.ts`; `document_register` no es ejecutable por `authenticated`, pero H6 le exige a la base de datos que `p_user` tenga las condiciones vigentes con el mismo predicado que `terms_ok()` — versión vigente, declaración empresarial y política de privacidad —, porque `service_role` no tiene sesión: `terms_not_accepted`): mismo predicado que la política `documents_update` (rol `member`, no de ECC, no evidencia, sin encargo y categoría no reservada; un `admin` puede además los de categoría reservada o de encargo; `document_not_found` si no existe o no se puede) y **se niega (`document_object_exists`) mientras el objeto siga en el bucket** (F2): nunca queda un objeto vivo sin su fila.
- `documents_title_safe` (F7): CHECK de `documents.title` con el mismo conjunto prohibido que `safeDisplayName` (control, direccionales/bidi, saltos de línea y los caracteres que cierran un atributo o rompen un contexto: comilla doble, menor y mayor que, acento grave y barra invertida; el apóstrofo U+0027 **se permite** en la ronda de arreglos del 07/12/2026, porque el título solo se pinta con el escape de React y el nombre de descarga es ASCII saneado; `tests/unit/documents-client-migration.test.ts` comprueba la paridad con `UNSAFE_TITLE_CHARS` carácter a carácter). La política `documents_update` deja a un miembro cambiar el título por PostgREST, así que la regla vive también en la base de datos.
- `admin_document_retention_set` (F6 y H4, función de D1 con `create or replace`): no pasa a probatorio un documento cuyo objeto ya no está (`document_object_missing`) ni cambia nada con un borrado en curso (`document_delete_in_progress`); quien ya era probatorio conserva sus opciones.
- Retirada de `entity_documents_select` (H3, `drop policy` en `storage.objects`): ni INSERT, ni DELETE ni SELECT de cliente. El servidor firma las descargas con la clave de servicio, **después** de leer la fila con la sesión (la RLS de `documents` decide). Las restrictivas (`entity_documents_select_guard`, `no_anon_select`, `mfa_required`) quedan: ninguna política permisiva futura abre el bucket a quien no ve la fila (`tests/unit/app-domain-rls.test.ts` las sigue probando con una política permisiva de prueba). Las funciones SECURITY DEFINER leen `storage.objects` con los privilegios de su propietario, no con la política de lectura: **probar contra Supabase real** que `document_delete` y `document_register` siguen viendo el objeto.

**Subida.** `POST /api/app/upload/documentos/?entity=<uuid>` (multipart) en `src/app/api/app/upload/documentos/route.ts` y `src/server/documents/upload.ts`. Es una ruta y no una acción de servidor porque `proxyClientMaxBodySize` (128 KB) truncaría el archivo; por eso el matcher de `src/proxy.ts` excluye `api/app/upload/` y **la guarda es entera de la ruta** (`tests/unit/upload-routes-coverage.test.ts` exige que toda ruta de esa carpeta haga, en este orden, mismo origen, sesión con rol y límite antes de leer el cuerpo): mismo origen (403) → sesión con 2FA y condiciones + pertenencia con rol `member` o más (403) → límite por titular, 10 por minuto (429) → multipart (415) → `Content-Length` (413) → sin clave de servicio, 503 → **subidas simultáneas: 2 por persona y 2 por IP (429; la IP sale de `limitIp`, y sin IP identificable solo valen los otros topes), tomadas antes de las 4 del proceso (503)** (H5) → cuerpo leído en streaming con tope de bytes y **plazos** (10 s sin recibir nada, 60 s en total; 408, y la ranura se libera) → archivo: vacío, tamaño, **tipo real por los primeros bytes** (PDF, JPEG, PNG o WebP) y PDF por dentro **en un hilo con plazo, que además lo reescribe (D-078: solo se guarda la copia reconstruida)** (cifrado, JavaScript, acciones automáticas, formularios, adjuntos, lo que no se puede revisar: falla cerrado) → datos del formulario → almacenamiento del plan (402) → hash SHA-256 → duplicado por hash (409, antes de subir diez megas) → **el servidor escribe el objeto** → **alta de la fila** (`document_register`) → si el alta falla, **antes de retirar el objeto se comprueba si la fila con esa ruta ya existe** (H7: el alta pudo hacerse y perderse la respuesta; si existe, la subida cuenta como hecha; si no se puede comprobar, el objeto se deja: un huérfano invisible es mejor que una fila sin archivo) y, si no hay fila, se retira (con un reintento). El escritor (clave de servicio) se construye con una fábrica **después** de las comprobaciones de origen, sesión, rol, límites y cabeceras. La ruta del objeto la construye el servidor, el tipo guardado es el verificado y el nombre original solo se usa, saneado, como título propuesto. Respuestas `private, no-store` y `nosniff`; ningún texto de base de datos ni de storage sale al navegador (códigos propios `DocErrorCode` y copy en `src/content/platform/documents-copy.ts`).

**Revisión del PDF (F1, F4, H1 y H1-bis).** `src/lib/documents/pdf-scan.ts` (`scanPdf`, sin dependencias y autocontenida) corre en un `worker_threads` (`src/server/documents/pdf-inspect.ts`: copia de los bytes, entorno vacío, memoria acotada, plazo de 4 s; si no acaba, falla o se queda sin memoria, el archivo se rechaza). **Está anclada en la xref (H1-bis):** un lector (pdf.js, Acrobat, MuPDF) parte de `startxref` y llega a cada objeto por su desplazamiento, y un recorrido hacia delante puede desincronizarse con comentarios, cadenas o un `endstream` falso y dejar sin ver un ObjStm que el lector sí lee. Por eso `startxref` tiene que estar en el último kilobyte; se lee la cadena de secciones (tablas clásicas, flujos de referencias, `/Prev`, `/XRefStm`); cada desplazamiento en uso tiene que coincidir con una cabecera `N G obj`; cada objeto comprimido apunta a un flujo de objetos leído que lo contiene; y todos los objetos que la xref señala se leen desde su desplazamiento, además de un recorrido hacia delante del primer nivel en el que los comentarios no son cabeceras. Sin xref, rota o que no cuadra: no inspeccionable (efecto aceptado: un PDF con la xref rota que un lector abre reconstruyéndola se rechaza). Los datos de cada flujo se acotan por `/Length` (directo o resuelto por la xref) y tras ellos solo puede haber blancos hasta `endstream`. Una cadena (literal o hexadecimal) o los datos crudos de un flujo que contengan algo que un lector leería como cabecera de objeto (`N G obj`, `2 0obj`, separadas por blancos o comentarios; comparador lineal escrito a mano) son no inspeccionables; la palabra `stream` suelta ya no lo es («waste stream» en el XMP de un PDF/A de LibreOffice pasa). Filtro: ninguno, solo de imagen (sin `/N`, `/First` ni `/Extends`) o exactamente `FlateDecode` (indirecto, abreviado, `/F` `/DP` `/FFilter` `/FDecodeParms`, claves repetidas o más de un paso: no inspeccionable), consumido entero por el inflado (`engine.bytesWritten`, que si no es un número falla cerrado); se deshace el predictor PNG (10-15) y TIFF 2 de 8 bits y se revisa la salida con y sin predictor; topes de 300 flujos, 6 MB descomprimidos por flujo, 24 MB en total, profundidad 24 y un combustible global que acota el trabajo (10 MB hostiles en menos de 1 s). Los nombres se decodifican (`#xx`) antes de buscar `/JavaScript`, `/JS`, `/AA`, `/Launch`, `/SubmitForm`, `/ImportData`, `/EmbeddedFile(s)`, `/EF`, `/FileAttachment`, `/XFA`, `/RichMedia`, `/GoToR`, `/GoToE`. `/OpenAction` con una lista es un destino (limpio); con un diccionario o una referencia (resuelta por la xref, también dentro de un flujo de objetos) solo `/GoTo` es inocua; si no se puede resolver, no inspeccionable. El contenido activo se informa como tal aunque haya otras razones de rechazo. Pruebas: `documents-pdf*.test.ts` (las 4 PoC del auditor como regresión en `documents-pdf-xref.test.ts`, variantes cerradas, denegación de servicio con xref válida, PDF reales de LibreOffice, PDF/A y Chromium en `tests/fixtures/pdf/`); los PDF de prueba sintéticos llevan su xref (`tests/unit/helpers/pdf-xref.ts`).

**Reescritura del PDF (ronda 6, D-078).** Desde la ronda 6 la garantía no es que el escáner entienda el archivo como un lector, sino que el lector solo vea un PDF que escribió el servidor. `src/lib/documents/pdf-rewrite.ts` (`rewritePdf` e `installDecodeGuard`, autocontenidas y serializadas al hilo como `scanPdf`) corre en el MISMO hilo con plazo (4 s, entorno vacío, memoria acotada): primero `scanPdf` sobre la entrada (puerta que se mantiene: cifrado, activo y no inspeccionable con los mensajes de siempre), después `@cantoo/pdf-lib` 2.11.1 (exacta, MIT; se carga dentro del hilo con `require` desde `process.cwd()`, así que el empaquetador de Next no la ve y el despliegue necesita `node_modules`, como ya hacía `npm ci`) con el tope de descompresión instalado; carga sin contraseña y con `throwOnInvalidObject`, rechaza sin páginas, con más de 500 o sin raíz o árbol de páginas, deja cada página en una lista blanca (Type, MediaBox, CropBox, Rotate, Resources, Contents, UserUnit) con lo heredado escrito en ella, las copia a un documento nuevo (sin Info ni metadatos), recorre ese documento desde la raíz borrando las claves de acciones, formularios, adjuntos, enlaces y metadatos (AA, A, AF, JS, OpenAction, Launch, URI, XFA, AcroForm, Names, EF, FS, RichMedia, Rendition, PieceInfo, OPI, Ref, Dest, Annots, Metadata, Thumb, B) a cualquier profundidad, retira lo que queda sin alcanzar y rechaza si hay un flujo /EmbeddedFile, /ObjStm o /XRef, un /Filespec, una /Annot o una acción peligrosa; guarda con tabla clásica (sin flujos de objetos), exige una sola `startxref` y un solo `%%EOF` sin nada detrás y vuelve a pasar `scanPdf` sobre la salida. **Lo único que se guarda es `output`** (`inspectPdf` lo devuelve; `checkFile` lo entrega como `bytes` y `upload.ts` calcula con él el SHA-256, el tamaño, el objeto del bucket y `document_register`; una respuesta limpia sin `output`, o de más de 10 MB, se rechaza). Es determinista (mismo sha256 para la misma entrada). **Tope de descompresión:** 64 MiB por flujo y 192 MiB en total por revisión, en `DecodeStream.prototype.ensureBuffer` de la biblioteca (los búferes del inflado viven fuera del montón y `resourceLimits` no los acota); el hilo carga el módulo por ruta absoluta (el `exports` del paquete no deja importar `core/streams/`), falla cerrado si una versión nueva quita o redefine el método y marca el disparo aparte para el caso de que el lector de objetos se trague el error. **Efectos para la persona** (aviso en la pantalla de subida, `upload.resaved`): la copia guardada no conserva firmas digitales, campos de formulario, enlaces ni comentarios, un PDF con adjuntos (también el XML de una factura electrónica Factur-X o ZUGFeRD) se rechaza, y quien necesite un original firmado tal cual contacta con el equipo; la huella de la ficha es la de la copia guardada. Pruebas: `tests/unit/documents-pdf-rewrite.test.ts` (legítimos con las mismas páginas, MediaBox, fuentes, imágenes y contenido; heredados; hostiles de catálogo, página, formulario, Form XObject con /AF y nombres codificados; las PoC de las rondas 3, 4 y 5 por la reescritura sola; más de 500 páginas; rendimiento; determinismo; tres bombas de descompresión con rechazo en menos de 1,5 s y el tope probado por separado) y los cambios de `documents-upload.test.ts`.

**Descarga, edición y borrado.** Acciones de servidor en `src/app/(plataforma)/app/documents-actions.ts`, con `entityId` explícito y `requireEntityAccess` (descarga `viewer`; edición y borrado `member`); la lógica, sin Next, en `src/server/documents/core.ts`. La descarga lee la fila con la sesión de la persona (RLS) y el **servidor** firma con la clave de servicio un enlace de 60 segundos (`DocumentWriter.sign`, H3; la fábrica del escritor se llama después de leer la fila) con `download=<nombre seguro>` (ASCII derivado del título y de la extensión del tipo guardado, nunca del nombre original) para que el navegador reciba `Content-Disposition: attachment`. **Límite conocido (F10):** el cliente de Supabase añade `&download=<nombre>` a la URL ya firmada y la firma no lo cubre, así que quien tenga un enlace vigente (60 s) puede cambiar el nombre sugerido de la descarga; el contenido y el tipo siguen siendo los guardados y siempre es un adjunto, así que no se considera un riesgo. Borrar es **reserva, objeto y fila** (H4): `document_delete_begin` bloquea y marca la fila y devuelve la ruta, el escritor del servidor quita ESE objeto (y comprueba que ya no está: `remove` devuelve una lista vacía y no un error cuando no borra) y `document_delete` borra la fila (se niega mientras el objeto exista); si la fila falla tras quitar el objeto se avisa y el reintento termina el trabajo (el objeto ausente no impide borrar la fila).

**Huérfanos y borrado de empresas (F2, pendiente fuera de D8).** Si el servidor cae entre escribir el objeto y dar de alta la fila, o falla el retiro tras un alta fallida, queda un objeto sin fila (invisible, ocupa espacio). **Pendiente en CRON** (docs/LAUNCH-PLAN.md): barrido de huérfanos con clave de servicio (objetos del bucket sin fila de más de una hora). **U10 y `delete_entity` deben barrer el prefijo `<entity_id>/`** del bucket y no solo los objetos con fila: `delete_entity` rechaza una empresa con documentos, pero no ve los huérfanos.

**Pantallas.** `/app/documentos/` (lista con nombre, tipo, tamaño, fecha, quién lo añadió y caducidad; **paginación en el servidor de 20 por página con el total exacto**, sin altura máxima en la tabla, de modo que no recorta filas; tabla desde 1536 px y tarjetas por debajo; estado vacío; resumen y uso de almacenamiento; subida para `member` o más y aviso de solo lectura para `viewer`) y `/app/documentos/[id]/` (datos, huella SHA-256, descarga, edición de nombre, categoría y caducidad, y borrado con confirmación en la página). Un documento de ECC o de un encargo se ve pero no se cambia desde el cliente. Entrada de menú `documentos` en `nav-config.ts`, grupo «Cumplimiento». El botón de «Subir un documento» de la cabecera es secundario (el único primario de la pantalla es el de enviar el formulario).

**Privacidad y conservación.** Los documentos son datos del cliente (ECC actúa como encargada, docs/LEGAL-REVIEW.md): los ven las personas de la empresa y, con un expediente o encargo abierto, el personal asignado; ECC no abre los archivos de otro modo y no hay OCR. Se conservan hasta que la persona los borra o se borra la empresa. **U10 (exportar y borrar la cuenta) debe incluir el bucket `entity-documents`** y sus objetos huérfanos.

**Límites conocidos.** El cliente ya no puede escribir ni borrar objetos, de modo que tipo, tamaño y hash los fija siempre el servidor. Lo que un miembro sí puede cambiar por PostgREST es lo que permite `documents_update`: título (con el CHECK de F7), categoría de cliente y caducidad. El uso de almacenamiento que se muestra es el de la empresa (hasta 1.000 filas: es el tope de PostgREST), mientras que el tope del plan cuenta todas las empresas del propietario y lo aplica la base de datos. El hilo de revisión del PDF y la descompresión no sustituyen a un antivirus: no hay antivirus (el servidor nunca abre ni interpreta los archivos y se sirven siempre como adjunto).

## 2. Modelo de datos

### 2.1 Principios (los de U2, ampliados)
- RLS en todas las tablas, `mfa_required` restrictiva en todas, GRANT mínimo por columna, funciones SECURITY DEFINER con `search_path` fijo y `revoke` propio, y `require_service_role()` en las del servidor.
- El acceso del cliente pasa por la **pertenencia a la entidad**. El admin necesita aal2 (`is_admin()`). Un profesional solo entra con un expediente abierto y asignado **de esa entidad**.
- El personal escribe con funciones `service_role` auditadas en `admin_audit_log` dentro de la misma transacción, igual que `admin_update_advisory_request`.
- Los límites legales que se pueden expresar en datos van como `check` o disparador, no solo en la interfaz (§6).
- Importes en céntimos (`bigint`/`integer`) y en EUR. Fechas `date` en hora de Madrid, calculadas en el servidor (port de `lib/madrid-date` de AFD).

### 2.2 Funciones de pertenencia (contrato)
```sql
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

create function app_private.entity_role(p_entity uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select m.role from public.entity_members m where m.entity_id = p_entity and m.user_id = auth.uid() $$;

create function app_private.can_access_entity(p_entity uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select app_private.entity_role(p_entity) is not null
      or app_private.is_admin()
      or (app_private.aal2() and app_private.staff_role() = 'professional' and exists (
            select 1 from public.cases c where c.entity_id = p_entity and c.assigned_to = auth.uid()
               and c.status not in ('closed', 'cancelled'))) $$;

create function app_private.can_edit_entity(p_entity uuid) returns boolean   -- owner, admin, member
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(app_private.entity_role(p_entity) in ('owner', 'admin', 'member'), false) $$;

create function app_private.can_manage_entity(p_entity uuid) returns boolean -- owner, admin
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(app_private.entity_role(p_entity) in ('owner', 'admin'), false) $$;
```
En Fase 1 cada entidad tiene solo su fila `owner`, que crea `public.create_entity(p_legal_name, p_country, p_vat_number) returns uuid`. Es SECURITY DEFINER y comprueba `auth.uid()`, `mfa_ok()` y la política de privacidad aceptada. Normaliza el NIF-IVA como U2 e inserta la entidad y la fila owner en la misma transacción. El disparador de límite de entidades actúa en el `insert`. Las invitaciones (`entity_invitations`) son de Fase 2.

### 2.3 Tablas de Fase 1 (bocetos de contrato; la migración real la escribe D1)

```sql
-- Empresa cuyo cumplimiento se sigue. profiles.company_* (U2) quedan como «datos de la cuenta que paga»; la primera
-- entidad se crea con ellos y desde entonces son independientes.
create table public.entities (
  id uuid primary key default gen_random_uuid(),
  billing_owner_id uuid not null references public.profiles (id) on delete restrict,
  legal_name text not null check (length(legal_name) between 1 and 160),
  country_of_establishment text not null check (country_of_establishment ~ '^[A-Z]{2}$'),
  vat_number text check (vat_number ~ '^[A-Z0-9]{2,20}$'),
  -- Respuestas del evaluador integral sin `establishment` (se deriva del país). La BD solo valida forma y tamaño; el
  -- servidor valida con answersInputFor("evaluador-obligaciones-ecommerce") al escribir Y al leer (safeParse → vacío).
  compliance_profile jsonb not null default '{}'::jsonb
    check (jsonb_typeof(compliance_profile) = 'object' and pg_column_size(compliance_profile) <= 4096),
  profile_updated_at timestamptz,
  intra_eu_operations boolean,   -- null = sin confirmar (se propone desde el hallazgo stock-transfers)
  intrastat_obliged boolean,     -- lo declara el cliente (umbral 2026 a verificar, LEGAL-MATRIX fila 2)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Disparador: no se cambia country_of_establishment con un encargo activo.

-- Capacidad del despacho para representar (LEGAL-MATRIX §3.1, D-023, D-035). Solo admin, auditado. Sembrada en false.
create table public.provider_capabilities (
  capability text primary key check (capability in ('fiscal_rep_es', 'epr_authorised_rep_es', 'gpsr_responsible_person')),
  confirmed boolean not null default false,
  insurance_confirmed_at timestamptz,
  confirmed_by uuid,
  note text check (length(note) <= 500),
  updated_at timestamptz not null default now(),
  constraint cap_confirmed_needs_insurance check (not confirmed or insurance_confirmed_at is not null)
);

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
  collaborator_names text[] not null default '{}' check (cardinality(collaborator_names) <= 10),
  includes_app boolean not null default true,
  conflict_checked_at timestamptz,
  kyc_completed_at timestamptz,
  engagement_letter_signed_at timestamptz,
  mandate_signed_at timestamptz,
  accepted_at timestamptz,
  accepted_by uuid references public.staff (user_id),
  starts_on date, ends_on date,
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
  constraint eng_dates check (ends_on is null or starts_on is null or ends_on >= starts_on)
);
-- Disparador al pasar a 'active': si scopes incluye un alcance de representación ('fiscal-representation',
-- 'epr-authorised-rep', 'gpsr-responsible-person') exige mandate_signed_at y provider_capabilities.confirmed.

create table public.country_registrations (
  id uuid primary key default gen_random_uuid(),
  entity_id uuid not null references public.entities (id) on delete cascade,
  country text not null check (country ~ '^[A-Z]{2}$'),   -- OSS/IOSS: Estado de identificación; gpsr_rp: Estado del operador
  kind text not null check (kind in ('vat', 'oss_union', 'oss_non_union', 'ioss', 'eori', 'epr', 'gpsr_rp')),
  stream text check (stream in ('packaging', 'weee', 'batteries', 'textiles', 'other')),
  identifier text check (length(identifier) between 1 and 64),
  status text not null default 'planned'
    check (status in ('planned', 'requested', 'in_progress', 'granted', 'suspended', 'deregistered', 'not_required')),
  not_required_reason text check (length(not_required_reason) <= 300),
  requested_on date, granted_on date, valid_until date, deregistered_on date,
  managed_by text not null default 'client' check (managed_by in ('client', 'third_party', 'ecc', 'ecc_collaborator')),
  managed_by_name text check (length(managed_by_name) between 1 and 120),
  representative text not null default 'none' check (representative in ('none', 'ecc', 'ecc_collaborator', 'third_party')),
  representative_name text check (length(representative_name) between 1 and 160),
  engagement_id uuid references public.engagements (id) on delete restrict,
  notes text check (length(notes) <= 1000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reg_stream_only_epr check ((kind = 'epr') = (stream is not null)),
  constraint reg_ecc_direct_only_es check (managed_by <> 'ecc' or country = 'ES'),
  constraint reg_named check ((managed_by not in ('third_party', 'ecc_collaborator') or managed_by_name is not null)
                          and (representative not in ('third_party', 'ecc_collaborator') or representative_name is not null)),
  constraint reg_ecc_needs_engagement check (engagement_id is not null
    or (managed_by not in ('ecc', 'ecc_collaborator') and representative not in ('ecc', 'ecc_collaborator'))),
  constraint reg_no_ioss_intermediary check (not (kind = 'ioss' and representative = 'ecc')),              -- D-029, LM 3b
  constraint reg_no_direct_weee_batt_rep check (not (kind = 'epr' and stream in ('weee', 'batteries') and representative = 'ecc')), -- LM 5-6, D-048
  constraint reg_ecc_rep_scope check (representative <> 'ecc' or (country = 'ES' and kind in ('vat', 'epr', 'gpsr_rp'))),
  constraint reg_not_required_reason check (status <> 'not_required' or not_required_reason is not null),
  unique nulls not distinct (entity_id, country, kind, stream)
);
-- Disparador: engagement_id pertenece a la misma entidad y, si alguna columna pasa a ecc*, el encargo está 'active';
-- representative='ecc' exige la capacidad confirmada (vat→fiscal_rep_es, epr/packaging→epr_authorised_rep_es,
-- gpsr_rp→gpsr_responsible_person). Tope duro: 200 filas por entidad.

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

create table public.custom_deadlines (
  id uuid primary key default gen_random_uuid(),
  entity_id uuid not null references public.entities (id) on delete cascade,
  due_on date not null,
  title text not null check (length(title) between 1 and 120),
  country text check (country ~ '^[A-Z]{2}$'),
  registration_id uuid references public.country_registrations (id) on delete set null,
  done_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);  -- tope 200 por entidad

create table public.sales_imports (            -- Fase 1 para el CSV genérico; Fase 2 para Amazon y Shopify
  id uuid primary key default gen_random_uuid(),
  entity_id uuid not null references public.entities (id) on delete cascade,
  source text not null check (source in ('csv_generic', 'amazon_vtr', 'shopify_orders')),
  parser_version text not null check (parser_version ~ '^[a-z0-9._-]{1,32}$'),
  file_sha256 text not null check (file_sha256 ~ '^[0-9a-f]{64}$'),
  file_bytes integer not null check (file_bytes between 1 and 104857600),
  periods text[] not null check (cardinality(periods) between 1 and 36),    -- 'AAAA-MM'
  rows_read integer not null check (rows_read >= 0),
  rows_used integer not null check (rows_used >= 0),
  skipped jsonb not null default '{}'::jsonb check (pg_column_size(skipped) <= 2048),  -- recuento por motivo, nunca valores
  status text not null default 'completed' check (status in ('completed', 'superseded')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (entity_id, file_sha256)
);  -- sin nombre de archivo (minimización)

create table public.oss_sales (
  id uuid primary key default gen_random_uuid(),
  entity_id uuid not null references public.entities (id) on delete cascade,
  year smallint not null check (year between 2021 and 2100),
  month smallint check (month between 1 and 12),        -- null = total anual introducido a mano
  destination_country text not null check (destination_country ~ '^[A-Z]{2}$'),
  net_amount_cents bigint not null check (net_amount_cents between 0 and 100000000000),
  source text not null check (source in ('manual', 'csv_generic')),
  import_id uuid references public.sales_imports (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint oss_import_link check ((source = 'manual') = (import_id is null)),
  unique nulls not distinct (entity_id, year, month, destination_country, source)
);  -- tope 5.000 por entidad

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  entity_id uuid not null references public.entities (id) on delete restrict,
  storage_path text not null unique check (storage_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$'),
  title text not null check (length(title) between 1 and 160),
  category text not null check (category in ('registration_certificate', 'vat_certificate', 'tax_residence_certificate',
    'power_of_attorney', 'mandate', 'engagement_letter', 'filing_receipt', 'payment_receipt', 'authority_letter',
    'product_technical', 'declaration_of_conformity', 'contract', 'other')),   -- sin 'kyc' en Fase 1 [Pregunta 8]
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  country text check (country ~ '^[A-Z]{2}$'),
  registration_id uuid references public.country_registrations (id) on delete set null,
  engagement_id uuid references public.engagements (id) on delete set null,
  case_id uuid references public.cases (id) on delete set null,
  issued_on date, expires_on date,
  uploaded_by uuid references public.profiles (id) on delete set null,
  uploaded_by_staff boolean not null default false,
  evidence boolean not null default false,      -- lo fija el servidor
  retain_until date,                            -- conservación legal de lo probatorio
  verified_at timestamptz not null,             -- comprobado por bytes en servidor (patrón AFD)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (entity_id, sha256),
  constraint doc_path_in_entity check (storage_path like entity_id::text || '/%'),
  constraint doc_dates check (expires_on is null or issued_on is null or expires_on >= issued_on)
);  -- tope 2.000 por entidad

create table public.service_payments (         -- D-045: cobro de servicios de precio cerrado
  id uuid primary key default gen_random_uuid(),
  entity_id uuid references public.entities (id) on delete set null,
  payer_id uuid references public.profiles (id) on delete set null,
  item_id text not null check (item_id ~ '^[a-z0-9-]{1,60}$'),
  price_ref text not null check (price_ref ~ '^[A-Za-z0-9._#:@-]{1,80}$'),   -- p. ej. 'prices:oss-ioss#0@D-047'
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
  paid_at timestamptz, decided_at timestamptz, refunded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sp_declined_means_refund check (acceptance <> 'declined' or status in ('refund_pending', 'refunded')),
  constraint sp_accept_only_paid check (acceptance = 'pending' or status in ('paid', 'refund_pending', 'refunded'))
);

-- Solo si D10 (avisos por correo) entra en Fase 1:
create table public.deadline_alert_prefs (
  entity_id uuid not null references public.entities (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  topic text not null check (topic in ('303', '349', 'oss', 'ioss', 'intrastat', '390', 'custom', 'document_expiry', 'registration_expiry')),
  days_before smallint not null check (days_before between 0 and 60),
  primary key (entity_id, user_id, topic)
);
```
Los temas de aviso usan el **prefijo de la clave** (`DeadlinePrefix` de `src/rules/i18n/core.ts`) y no el modelo: en `calendar.ts` OSS e IOSS llevan los dos `model: "369"`.

### 2.4 Cambios en tablas de los cimientos (migración nueva; no se edita la de U2)
- `cases`: se añaden `entity_id uuid references entities on delete restrict` y `engagement_id uuid references engagements on delete set null`. `open_client_case` se sustituye (drop y create) por `open_client_case(p_entity uuid, p_service_id text, p_title text, p_body text)`, que exige `can_edit_entity`. `cases_select` añade `or (entity_id is not null and app_private.can_manage_entity(entity_id))`. Mientras U2 no esté aplicada en ningún proyecto, puede plegarse en la migración de cimientos si los revisores de U2 lo prefieren.
- `email_log.kind`: se añaden `deadline_reminder`, `document_expiry`, `service_payment_received` y `service_payment_refunded` (Fase 2: `entity_invite`). Va en la misma migración de D1 para no abrir otra.
- `usage_counters.metric` (TODO de U7 en la línea 290): lista cerrada `sales_imports`, contada por **propietario de facturación**.
- `admin_overview` y `admin_user_detail`: los recuentos de entidades, registros y encargos los añade D11.

### 2.5 RLS y GRANT por tabla (Fase 1)

| Tabla | SELECT cliente | Escritura cliente | Servidor / personal |
|---|---|---|---|
| entities | `can_access_entity(id)` | Alta solo con `create_entity`. UPDATE (legal_name, vat_number, compliance_profile, profile_updated_at, intra_eu_operations, intrastat_obliged) si `can_manage_entity`. Borrado con RPC `delete_entity` (owner, sin encargos ni pagos). | admin lee con aal2 |
| entity_members | Filas de mis entidades | Ninguna en Fase 1 | `create_entity`; invitaciones en Fase 2 |
| provider_capabilities | Ninguna | Ninguna | Solo `service_role` con función auditada |
| engagements | `can_manage_entity(entity_id)` | Ninguna | `admin_engagement_save` y `admin_engagement_transition` (auditadas) |
| country_registrations | `can_access_entity` | INSERT, UPDATE y DELETE si `can_edit_entity` **y** la fila (antes y después) tiene `managed_by in ('client','third_party')`, `representative in ('none','third_party')` y `engagement_id is null`. Las filas que gestiona ECC son de solo lectura para el cliente. | `staff_upsert_registration` (admin o profesional asignado, auditada) |
| deadline_marks | `can_access_entity` | INSERT y DELETE si `can_edit_entity` y `not marked_by_staff` | Personal con función auditada |
| custom_deadlines, oss_sales | `can_access_entity` | CRUD si `can_edit_entity`. En `oss_sales` solo `source='manual'`; lo importado se escribe con la función de importación. | `sales_import_commit` (service_role) |
| sales_imports | `can_access_entity` | DELETE si `can_edit_entity` (borra en cascada sus filas) | Alta solo con `sales_import_commit` |
| documents | `can_access_entity` | UPDATE (title, category, country, registration_id, issued_on, expires_on) si `can_edit_entity` y `not uploaded_by_staff`. Sin INSERT ni DELETE de cliente: subida y borrado pasan por rutas de servidor (patrón de AFD tras `document_ai_hardening`). | Ruta de servidor con service_role |
| service_payments | `can_manage_entity(entity_id)` | Ninguna | Alta antes de Checkout; pagado solo por webhook firmado; aceptación y devolución por el admin |
| deadline_alert_prefs | Las propias (`user_id = auth.uid()` y `can_access_entity`) | CRUD de las propias | Lectura por la tarea de avisos |

Todas llevan `create policy mfa_required ... as restrictive for all to authenticated using ((select app_private.mfa_ok()))`. La prueba «cubre todas las tablas» de `rls-isolation.test.ts` obliga a añadir cada tabla a `OWNED` o `SERVER_ONLY`.

Para mostrar «Tu contacto» sin abrir `staff` (su política solo deja leer la propia fila) se crea `public.entity_contacts(p_entity) returns table(display_name text, verified_credentials text)`. Es SECURITY DEFINER, exige `can_access_entity` y devuelve solo el personal asignado a expedientes abiertos de esa entidad.

### 2.6 Storage
Bucket privado `entity-documents`, con `file_size_limit` de 10 MB y MIME PDF, JPEG, PNG o WebP. Ruta `<entity_id>/<uuid>.<ext>`. `app_private.storage_entity(name)` devuelve un uuid o null, como `storage_owner` de AFD. Política SELECT `can_access_entity(storage_entity(name))` (en el texto de D1; la migración aplicada usa la subconsulta sobre `documents`, y **D8 la retira** con `drop policy entity_documents_select` en `20261207190000_documents_client.sql`: el cliente no lee el bucket y el servidor firma las descargas, H3). D1 dejó sin INSERT ni DELETE para `authenticated` y **así se queda** (D-074, §1.6): el servidor es el único que escribe objetos, con la clave de servicio y tras comprobar con la sesión de la persona y con los bytes; la fila se da de alta con `document_register` (solo `service_role`), que exige que el objeto exista con el tamaño declarado. Política restrictiva `mfa_required` sobre `storage.objects` para este bucket.

### 2.7 Límites en la base de datos
- **Por plan**, solo con `billing_config.enforce_limits` (U7), con bloqueo consultivo por propietario y errores `plan_limit:<clave>` (traducidos por `planLimitMessage`):
  - entidades: `count(entities where billing_owner_id = owner)`;
  - usuarios (Fase 2): usuarios distintos en las entidades del propietario;
  - almacenamiento: suma del tamaño real en `storage.objects` de las entidades del propietario;
  - importaciones: `usage_counters(owner, 'AAAA-MM', 'sales_imports')`, que se incrementa en `sales_import_commit`. Así, borrar una importación no devuelve cupo.
- **Topes duros siempre activos** (abuso): 50 entidades por propietario, 200 registros, 200 recordatorios, 5.000 filas de `oss_sales`, 2.000 documentos y 100 miembros por entidad.
- **Funciones de pago** (D3, §2.13), solo con `enforce_limits`: altas en `epr_quantities`, `products`, `deadline_alert_prefs` y `sales_imports` exigen el plan mínimo de `FEATURE_MIN_PLAN` (`plan_limit:<función>`). Los topes por empresa y estas guardas corren después de la RLS.

### 2.8 Tablas de Fase 2 y 3 (columnas principales)
- `entity_invitations`: entity_id, email_key (sha-256 como en U2), role, token_hash, expires_at, accepted_at, invited_by. Solo servidor.
- `sales_aggregates`: entity_id, import_id (cascade), source, period, departure_country, arrival_country, scheme (`domestic`, `intra_eu_b2c_distance`, `intra_eu_b2b`, `export`, `import`, `stock_transfer`, `deemed_supplier`, `unknown`), customer (`b2c`, `b2b`, `unknown`), supply (`goods`, `services`, `tbe_services`), collected_by (`seller`, `marketplace`, `unknown`), currency (ISO 4217, `EUR` por defecto; otras monedas se guardan y VATEST las excluye), goods_category (opcional, `^[a-z0-9_.-]{1,64}$`), net_cents (**con signo**: los reembolsos restan), vat_cents (con el mismo signo), tx_count. Única por clave; se reemplaza por periodo (§5).
- `filings`: entity_id, engagement_id (obligatorio), country, model, period, deadline_key, status (`draft`, `pending_approval`, `approved`, `filed`, `rejected`, `cancelled`), filed_by (`ecc`, `ecc_collaborator`), collaborator_name, draft_document_id, receipt_document_id, approved_by, approved_at, filed_at, amount_due_cents, due_on. `check`: `filed_by='ecc'` solo con `country='ES'` y modelo en (035, 369, 036, 303, 349, 390, intrastat); con colaborador, nombre obligatorio. Aprobación por RPC `approve_filing` (owner o admin, de `pending_approval` a `approved`).
- `tax_payments`: filing_id, amount_cents, due_on, instructions (personal), proof_document_id, status (`pending`, `proof_uploaded`, `confirmed`). **Sin ninguna columna de cobro por ECC.**
- `authority_letters`: entity_id, country, authority, reference, received_on, response_due_on, summary (personal), next_step, status, document_id, case_id.
- `products`: entity_id, sku, name, product_type (códigos de `productTypes`), own_brand, manufacturer_name, manufacturer_country, operator_kind (`manufacturer_eu`, `importer`, `authorised_rep`, `fulfilment_provider`, `none_yet`), operator_registration_id (→ fila `gpsr_rp`), markets[], status (`draft`, `documents_pending`, `ready_for_review`, `reviewed_by_ecc`). El `check` impide cualquier valor tipo «compliant». `product_incidents` en Fase 3.
- `epr_quantities`: entity_id, registration_id (epr), year, period (`Y`, `Q1`–`Q4`, `M01`–`M12`), material, packaging_category (`household`, `commercial`, `industrial`), reusable, weight_grams bigint, units. Única por registro, periodo, material, categoría y reutilizable. Materiales por país: a verificar con la declaración del MITECO y del SCRAP.
- `notifications` y `notification_reads`: aviso dentro de la app con referencia a la fila. Se purgan a los 12 meses.
- Fase 3: `integrations` (tokens cifrados), `api_keys` y tablas del asistente.

### 2.9 Conservación

| Datos | Plazo propuesto | Base | Estado |
|---|---|---|---|
| Entidades, registros, plazos, recordatorios, ventas e importaciones | Mientras exista la entidad. Las importaciones son borrables. Propuesta: purgar agregados de más de 5 años. | Necesidad del servicio | **[Pregunta 7]** |
| Cantidades de EPR (`epr_quantities`) y productos (`products`) | Mientras exista la entidad; borrables por quien escribe. Se borran en cascada con la entidad. Propuesta: el mismo plazo que los registros (no hay obligación de conservación propia de estos datos declarados) | Necesidad del servicio | **[Pregunta 7]** |
| Documentos del cliente | Hasta que los borre o se borre la entidad | — | — |
| Documentos probatorios (hoja de encargo, mandato, justificantes de ECC) | `retain_until` = fin del encargo + 6 años | CCom art. 30 / prescripción LGT art. 66 | A verificar por el letrado |
| Encargos | Fin + 6 años | Ídem | A verificar |
| `service_payments` | 6 años desde el pago. Al borrar la cuenta, `payer_id` y `entity_id` pasan a null. | CCom art. 30 | A verificar |
| KYC (Fase 2, canal aparte) | 10 años | Ley 10/2010 art. 25, si aplica a ECC | A verificar |
| Notificaciones | 12 meses | — | — |
| email_log | 12 meses (U2) | — | — |

U10 (derechos de datos) tiene que incluir todas estas tablas en la exportación y el borrado, y reescribir `tests/unit/helpers/seed-user.ts`, que hoy apunta a tablas de AFD.

### 2.10 Migración y reversión
- D1 escribe `supabase/migrations/<ts>_app_domain.sql`, sin aplicar en ningún proyecto, y `supabase/rollback/<ts>_app_domain.down.sql`, probada en PGlite y válida solo para proyectos sin datos. D3 escribe `<ts>_app_entitlements.sql`, que depende de U7.
- Con datos reales, la reversión se hace con migraciones correctoras hacia delante. Ninguna migración de dominio borra datos de los cimientos.
- `unique nulls not distinct` exige PostgreSQL 15 o posterior. Hay que comprobar la versión del proyecto Supabase de ECC y la de PGlite 0.6 (**no verificado**).

### 2.11 Implementación de D1 (03/12/2026)
`supabase/migrations/20261203230000_app_domain.sql` y su reversión `supabase/rollback/20261203230000_app_domain.down.sql`, **sin aplicar en ningún proyecto**. Pruebas en PGlite (0.6.1 admite `nulls not distinct`): `app-domain-rls.test.ts`, `app-domain-migration.test.ts` y las listas de `rls-isolation`, `mfa-rls` y `foundations-migration`. Diferencias con los bocetos de §2.2–§2.10:
- **Sin `is_admin()`**: no existe desde U2. `can_access_entity` es miembro o profesional activo con aal2 y expediente abierto asignado a la entidad. El admin del despacho no lee nada del dominio por RLS; escribe con funciones de service_role auditadas.
- **Funciones del backoffice ya incluidas**: `admin_set_provider_capability`, `admin_engagement_create` (referencia `ECC-E-AAAA-NNNN` correlativa), `admin_engagement_update` (parche con lista cerrada de claves) y `admin_engagement_transition` (ciclo cerrado). Sustituyen a `admin_engagement_save`. Quedan para D11/D9 `staff_upsert_registration`, las de pagos y los recuentos de `admin_overview`; mientras, service_role escribe directamente en registros y pagos (como en `cases`), pero **no** en encargos ni capacidades.
- **Límites por plan**: los disparadores llaman a `app_private.plan_limit(owner, clave)`, un stub que devuelve null (sin límite). D3/U7 lo redefine con la misma firma (hecho en U7; D3 añade las funciones de pago y el tope después de la RLS, §2.13). El almacenamiento suma `documents.size_bytes` (bytes comprobados por el servidor), no `storage.objects`.
- **Regla 3 de §3.4** como contrato para D3: `app_private.account_has_app_engagement(owner)`.
- **Topes duros añadidos**: 2.000 marcas de plazo y 1.000 importaciones por empresa (el formato de `deadline_key` admite cientos de miles de claves).
- **`accepted_by` y `confirmed_by` sin clave foránea**: el borrado de la cuenta de un miembro del personal no se bloquea ni borra quién aceptó o confirmó. Lo comprueban un disparador y la función del admin.
- **Checks añadidos**: cuota y unidad van juntas (`eng_fee_unit`), fechas de registro, `sp_paid_at`, `sp_refunded_at`, capacidad confirmada con `confirmed_by`, nombres de colaborador de 1 a 160 caracteres, uuid estricto en las rutas del bucket.
- **`delete_entity`** rechaza también empresas con expedientes o documentos: los documentos se borran antes por la ruta del servidor, que quita el objeto del bucket.
- **Lo probatorio no se borra** (`evidence`) antes de `retain_until`, ni sin esa fecha, tampoco con service_role.
- **`deadline_alert_prefs`** con clave foránea a `entity_members`: dejar de ser miembro borra las preferencias.
- **`oss_sales.source`** vale `manual` por defecto y el cliente no la puede escribir.
- **`sales_import_commit`** solo admite `csv_generic` en la Fase 1. Pasa a `superseded` la importación cuyos meses quedan todos cubiertos.
- **`deadline_marks`** sin UPDATE de cliente (alta y borrado, como en §2.5): D6 no puede hacer upsert.
- **`usage_counters.metric`** pasa a lista cerrada `sales_imports`. U7 añadirá sus métricas con otra migración.
- **`open_client_case`** de tres argumentos desaparece. El cliente aún puede insertar expedientes sin entidad (como en U2). Los mensajes de un expediente de la entidad solo los ve su cliente y el personal asignado; el owner o admin de la entidad ve el expediente, no sus mensajes (§2.4 solo amplía `cases_select`).
- **Purgas** (service_role, por PostgREST): `service_payments_purge` y `engagements_purge`, a 6 años, plazos **a verificar** por el letrado. La purga de agregados de más de 5 años sigue pendiente (pregunta 7).
- **No verificado**: versión de PostgreSQL del proyecto de ECC; crear políticas sobre `storage.objects` desde la migración con el rol `postgres` en el Supabase real (mismo patrón que AFD); coste de los topes por fila en una importación de 2.000 filas en el servidor real.

**Tras la auditoría de seguridad del commit 13548f4** (misma migración, aún sin aplicar; cada punto con su prueba en PGlite):
- **RLS evaluada una vez por consulta**: las políticas ya no llaman por fila a `can_*_entity` (SECURITY DEFINER, coste lineal en el tamaño de la tabla aunque el usuario no tenga filas). Usan `entity_id = any (array(select app_private.my_entity_ids(rol)))` o `my_accessible_entity_ids()` (miembro o profesional asignado), que el planificador calcula una vez (InitPlan) y que además usan el índice. Una prueba lee el plan de cada tabla y de `storage.objects`. `entity_role`, `can_access_entity` y `can_manage_entity` ya no se conceden a `authenticated` (solo las usan otras funciones SECURITY DEFINER); `storage_entity` desaparece: el objeto del bucket se ve si se ve su fila de `documents`.
- **Representación por ECC**: además de la capacidad confirmada, el encargo tiene que incluir el alcance correspondiente (IVA → `fiscal-representation`, EPR → `epr-authorised-rep`, GPSR → `gpsr-responsible-person`) y el mandato firmado. EPR solo en envases (D-029, `reg_ecc_epr_rep_packaging`). Un encargo activo o suspendido con representación no puede perder el mandato (`eng_rep_mandate`).
- **Ciclo del encargo**: no pasa a `ended`, `cancelled` ni `declined` mientras haya registros que ECC gestiona o representa con él; antes se devuelven al cliente con `admin_registrations_hand_back` (auditada: lo de ECC pasa a `client` o `none` y se quita el enlace). Retirar una capacidad con encargos vigentes o registros que dependen de ella exige `p_force`, que queda en la auditoría con los recuentos.
- **Tope duro de almacenamiento**: 10 GB por propietario, aunque el cobro esté apagado. Una prueba falla si una migración posterior habla de planes o cobro de U7 (`plan_config`, `billing_config`, `user_plan_overrides`…) sin redefinir `app_private.plan_limit`. **Nota para U7/D3**: redefinir `plan_limit(owner, clave)` con la misma firma en la migración que crea la configuración de planes (o antes); el tope duro de 10 GB se queda.
- **Lo probatorio no se desarma en dos pasos**: `evidence` no vuelve a false ni `retain_until` se adelanta o se vacía, ni siquiera con service_role, salvo con `admin_document_retention_set` (motivo obligatorio; la auditoría guarda solo metadatos). El cliente no edita los datos de un documento probatorio.
- **Visibilidad**: los encargos en borrador no los ve nadie de la entidad. Los documentos enlazados a un encargo, las hojas de encargo, los mandatos y los justificantes de pago solo los ven owner y admin (también en storage).
- **`includes_app`** es false por defecto y `admin_engagement_create` exige el valor.
- **Nombres**: un tercero (`managed_by_name`, `representative_name`) no puede llamarse ECC, European Commerce Compliance ni Praetoria (sin distinguir mayúsculas ni acentos).
- **Storage**: políticas RESTRICTIVAS que niegan INSERT, UPDATE y DELETE en `entity-documents` a `anon` y `authenticated`, aunque una migración posterior añada una política permisiva genérica.
- **Pagos**: solo transiciones permitidas (`pending` → `paid` | `expired` | `failed`; `paid` → `refund_pending` | `refunded`; `refund_pending` → `refunded` | `paid`; aceptación solo desde `pending`), y artículo, precio e importe no cambian fuera de `pending`. La purga cuenta 6 años desde `coalesce(refunded_at, paid_at, created_at)`.
- **Reversión** en una sola transacción; se detiene si el bucket sigue existiendo (vaciarlo y borrarlo antes con la API de Storage).
- **Acceso del profesional**: empieza cuando el expediente asignado está en `requested` (cualquier estado salvo `closed` y `cancelled`), antes de aceptar el encargo. Ver pregunta 18 de §8.

**Tras la segunda auditoría de seguridad del commit 38d3d94** (misma migración, aún sin aplicar; cada punto con su prueba en PGlite, bloque «segunda auditoría de D1» de las dos pruebas):
- **F1 · representación en uso**: `engagements_guard` impide, en cualquier estado del encargo, quitarle el alcance (`fiscal-representation`, `epr-authorised-rep`, `gpsr-responsible-person`) o vaciar `mandate_signed_at` mientras un registro con `representative = 'ecc'` lo cite (`engagement_representation_in_use`). Antes se devuelven los registros con `admin_registrations_hand_back`. `country_registrations_guard` lee el encargo con `FOR SHARE`, para que un cambio simultáneo del encargo espere (concurrencia **no verificada**: PGlite tiene una sola conexión). La garantía supone **READ COMMITTED** (el nivel por defecto de Supabase y PostgREST): con REPEATABLE READ o SERIALIZABLE el conflicto acaba en error de serialización y hay que reintentar.
- **F2 · nombres reservados**: `is_reserved_provider_name` compara un esqueleto: NFKD sin marcas combinantes ni caracteres invisibles o de formato; æ/œ/ß desplegadas; homoglifos cirílicos y griegos frecuentes, ø/đ/ł/ı… a su letra latina; 0→o, 1 y l→i, 3→e, 4→a, 5→s, 7→t. «european commerce compliance» y «praetoria» se buscan en cualquier parte sin separadores (| y ! como i y como separador). **Regla de «ecc»**: solo como palabra suelta, con sus letras juntas o separadas por espacios o signos (`E C C`, `E-C-C`, `E / C / C`, `Grupo ECC`); dentro de otra palabra no cuenta (`Ecco Shoes`, `Deccan Ltd`, `Ecc1` se admiten). Sigue sin cubrir un nombre truncado («European Commerce Complianc»).
- **F3 · purga**: `engagements_purge` no borra encargos con documentos enlazados (con `engagement_id` a null, un documento reservado a owner y admin pasaría a verlo cualquier miembro). Esos documentos se borran o conservan antes por su vía.
- **F4 · bucket**: si `entity-documents` ya existía, la migración lo deja privado y con el límite y los tipos (`on conflict do update`). **No verificado**: que el rol `postgres` pueda hacer UPDATE en `storage.buckets` en el Supabase real.
- **Lectura de storage**: políticas RESTRICTIVAS de SELECT en `entity-documents` (`anon`: nada; `authenticated`: solo rutas de filas de `documents` que ve), para que una política permisiva genérica posterior (`using (true)`) no exponga objetos de otra entidad, huérfanos ni reservados. La reversión las borra.

**Tras la tercera auditoría (sobre 30c1084)** (misma migración, aún sin aplicar; pruebas en los mismos ficheros, marcadas N1–N7):
- **N1 · coste de la lectura de storage**: `entity_documents_select` y `entity_documents_select_guard` usaban `name = any (array(select storage_path from documents))`, que compara cada objeto con todas las rutas visibles: O(objetos × documentos). Con 20.000 documentos visibles, listar una carpeta de 2.000 objetos tardaba unos 8 s en PGlite. Ahora son `exists (select 1 from public.documents d where d.storage_path = objects.name)`: búsqueda en el índice único `documents_storage_path_key` (o, si el planificador lo prefiere en un listado, un subplan hash de una pasada), con la RLS de `documents` en InitPlans. Mismo listado: unos 55 ms; un objeto: de 72 ms a unos 4 ms. El acceso no cambia (owner, admin, member, viewer, profesional con y sin expediente abierto, soporte, admin del despacho, anon, sesión anónima, aal1 con factor, otro cliente, huérfanos, service_role). Una prueba del plan admite solo ese SubPlan sobre `documents` y rechaza el array y las funciones de `app_private`; otra, con 3.000 documentos, exige el índice en la lectura de un objeto.
- **N2 · confusables**: el esqueleto de `is_reserved_provider_name` añade versalitas latinas (ᴇ ᴄ ʀ…), cheroqui (Ꭼ Ꮯ…), lisu (ꓰ ꓚ…), copto (Ⲉ Ⲥ…), Є, г, ɑ, Ɛ, ɩ, letras en círculo o cuadrado negativos e indicadores regionales (🅴, 🇪), y las barras │ ∣ ￨ ǀ ¦ se tratan como |. Sigue siendo una lista de los homoglifos más comunes, no la tabla completa de Unicode. El mapa largo solo se aplica si tras NFKD queda algo fuera de ASCII.
- **N6 · falsos positivos de «ecc»**: la regla de la palabra suelta ya no cambia cifras («3CC Logistics», «Studio 3CC» se admiten). La coma, el punto y coma y & separan nombres y no unen letras («E, C & C Partners LLP» se admite). Las iniciales con punto forman una palabra: «E.C.C.» y «E. C. C.» siguen bloqueadas, «J. E. C. C. Holdings» se admite. «E C C», «E-C-C», «E_C_C» y «E / C / C» siguen bloqueadas.
- **N7 · tamaño**: más de 200 caracteres devuelve false sin calcular nada (los nombres admiten 160 y el check de longitud los rechaza aparte).
- **N3 · orden de bloqueo**: `admin_registrations_hand_back` bloquea primero los registros que citan el encargo (por id) y después el encargo, el mismo orden que `country_registrations_guard`; antes un UPDATE simultáneo de un registro podía interbloquearse con ella. Concurrencia **no verificada** en PGlite (se prueba el orden en el cuerpo de la función).
- **N5 · documentos del encargo**: `documents.engagement_id` pasa a `on delete restrict` (era `set null`): borrar el encargo por cualquier vía dejaría un documento reservado a owner y admin visible para cualquier miembro.

**Tras la cuarta revisión (sobre ed7f89e)** (misma migración, aún sin aplicar; pruebas en el bloque «segunda auditoría de D1», F2):
- **Iniciales con punto**: la unión de iniciales de N6 convertía «E.C.C. S.L.» en «eccsl» y dejaba pasar «E.C.C.» seguido de cualquier forma jurídica con punto (S.A., S.L.U., B.V., N.V., S.p.A., S.r.l., S.E., L.L.C., S.A.S., S.A.R.L., G.m.b.H., e.K.), «E.C.C.S.L.», «E. C. C. S. L.», «E.C.C.1.» o «A. E.C.C.». La unión se mantiene y se añade una regla sobre la cadena sin unir: e, c y c sueltas (sin letra ni cifra pegada, con cualquier separación salvo coma, punto y coma o & seguidos de espacio) son reservadas **salvo** que sean la cola de una serie uniforme de iniciales: justo antes, otra inicial de una letra con punto y la misma separación que entre e., c. y c (sin espacios: «J.E.C.C.»; con espacios: «J. E. C. C. Holdings», y entonces esa inicial no va pegada a un punto anterior). Por eso «A. E.C.C.», «S.L. E.C.C.», «S.L. E. C. C.», «J. E.C.C.», «1.E.C.C.» y las separaciones mixtas («E-C-C. S.L.», «E.C. C. S.L.») se bloquean, y «J.E.C.C.» y «J.E.C.C. S.L.» se admiten. Las iniciales que van **detrás** nunca salvan: no se distinguen de una forma jurídica. Coste: un falso positivo posible en siglas que empiecen por E.C.C. («E.C.C.D.»).
- **Sigma lunada**: NFKD convertía ϲ/Ϲ en σ/Σ antes del mapa; ahora se traducen a c antes de NFKD. El mapa ya no lleva ninguna entrada que NFKD cambie (salía ￨, que NFKD convierte en │, ya en el mapa); lo comprueba una prueba, junto con que el mapa sea 1:1, sin ASCII ni repetidos. «ΕΣΣ Σύμβουλοι» se sigue admitiendo.
- **Coma, punto y coma y &**: solo separan nombres seguidos de espacio; pegados a la letra siguiente valen como un punto («E,C,C», «E;C;C», «E&C&C», «E,C.C.», también con el signo de interrogación griego U+037E y la coma pequeña U+FE50, que NFKD convierte). «E, C & C Partners LLP» y «E C, C» se siguen admitiendo.
- **Más confusables**: mapa, `lower()` y mapa otra vez (con una colación que pase a minúsculas fuera de ASCII, la mayúscula de una letra del mapa se recoge en la segunda pasada; en orden inverso, Ν o Μ griegas pasarían a ν o μ, que no se parecen a n y m); Ɩ y Ɑ en el mapa para la colación C; ⴹ ⋿ ℮ ҽ ꬲ ɇ ᗴ como e, ƈ ȼ ꞓ Ͼ ᑕ como c, օ, ɾ, ⍴, η y ս; «rn» cuenta como «m» en «european commerce compliance» y «praetoria» (ninguno contiene «rn», así que no quita coincidencias).
- **N7 · tamaño**: más de 200 caracteres devuelve **true** (antes false), del lado seguro para quien llame a la función directamente. (Corregido en la quinta revisión: el check de longitud de las columnas NO recorta los extremos, así que «ECC» con 198 espacios ya lo rechazaba.) El peor caso que se analiza (200 × U+FDFA, 3.600 caracteres tras NFKD) cuesta unos 40 ms en PGlite, lineal (25: 5 ms, 50: 9, 100: 18, 200: 32); la segunda pasada del mapa lo duplica frente a ed7f89e (17 ms).
- **N3 · comentario corregido**: una transacción que haga que un registro pase a citar el encargo y quede en cola tras el `FOR UPDATE` de `admin_registrations_hand_back` confirma después del UPDATE y ese registro no se devuelve. Falla del lado seguro: `engagements_guard` no deja terminar, cancelar ni rechazar el encargo mientras un registro de ECC lo cite, y se vuelve a llamar a la función.
**Tras la quinta revisión (sobre ba16af7)** (misma migración, aún sin aplicar; pruebas en el bloque «segunda auditoría de D1», F2 y F5):
- **Rescate de iniciales cerrado**: el rescate de una serie de iniciales («J.E.C.C.», «J. E. C. C. Holdings») se abría con invisibles que la función no quitaba (U+E0080–E0FFF, incluidos los selectores de variante U+E0100–E01EF; U+1BCA0–1BCA3; U+1D173–1D17A), con «iniciales» decorativas (ⓘ, ℹ, 🅸, ᴶ…) y con saltos de línea antes de la forma con espacios. Ahora solo vale si la entrada es ASCII (los espacios Unicode cuentan como espacio), con UNA sola inicial delante y espacios ASCII; con dos («S.L.E.C.C.», «S. L. E. C. C.») se bloquea. La coma, el punto y coma y & valen como punto salvo seguidos de espacio o al final («E,⠀C.C.» se bloquea; «E﹐ C﹐ C» se admite).
- **Caracteres de compatibilidad**: NFKD convierte ™ ℠ Ⓡ ¹ ª º № en letras y pegaba «ECC™ Spain SL» en la palabra «eccTM» (pasaba de punta a punta). Antes de NFKD se rodean de espacios los caracteres cuya forma NFKD tiene letras, cifras o algo fuera de ASCII; los que NFKD deja en signos o espacios ASCII (espacio duro, coma pequeña) no se tocan. «ECCO™» y «Deccan™ Ltd» se siguen admitiendo.
- **Coste**: más de 480 caracteres tras NFKD es reservado sin calcular el resto (27 × U+FDFA). El peor caso que se analiza (26 × U+FDFA) cuesta unos 10 ms en PGlite.
- **Más confusables**: Ɪ → i, Ս → u, Օ → o, ͼ → c en las dos pasadas del mapa; en ASCII, A-Z a a-z con `translate` en lugar de `lower()` (que depende de la colación); una prueba comprueba la segunda pasada (Г no está en el mapa, г sí).
- **Nombres de terceros**: `managed_by_name` y `representative_name` exigen al menos un carácter que no sea espacio (`length(btrim(...)) >= 1`; antes «   » se admitía) y el check `reg_names_single_line` rechaza caracteres de control (C0, DEL, U+0085), U+2028/U+2029 y los caracteres por defecto ignorables, salvo ZWNJ y ZWJ, que necesitan el persa y las escrituras índicas (la función los quita). Las longitudes reales son 1–120 y 1–160 caracteres SIN recortar, así que un nombre de más de 200 ya lo rechaza el check de longitud; el true de la función por encima de 200 es defensa para quien la llama directamente (authenticated).
- **Antes de aplicar en un proyecto real**: comprobar `select version()`, `select unicode_version()` y `select datctype from pg_database where datname = current_database()`. NFKD y `lower()` dependen de la versión de Unicode del servidor y de la colación: las pruebas corren en PGlite (PostgreSQL 19, Unicode 17, C.UTF-8). Con otra versión o colación, repetir las listas de nombres bloqueados y admitidos de la prueba F2 contra el proyecto.
- **Riesgo residual**: es una lista de los confusables más comunes, no la tabla completa de Unicode. El personal de ECC revisa todo registro que nombre a ECC como representante (`representative` o `managed_by` en `ecc` o `ecc_collaborator`) y cualquier nombre de tercero que se le parezca.
- **Reversión probada con CRON**: la prueba de reversión compara con los cimientos más las migraciones independientes de esta (hoy, `20261205130000_cron.sql`), no solo con los cimientos.

### 2.12 Control EPR y GPSR: backend (unidades EPR y GPSR, 06/12/2026)
Sin pantallas: `/app/epr/` y `/app/productos/` se construyen después del shell. **Sin aplicar en ningún proyecto.** Las dos migraciones dependen de D1 (`entities`, `country_registrations` y las funciones de `app_private`) y se revierten **antes** que ella. Una tercera, `20261206150000_text_caps.sql` (auditoría F1), corrige tres topes de texto de D1 (§2.12.1) y también se revierte antes que D1.

**Migraciones** (`supabase/migrations/20261206130000_epr.sql` y `…140000_products.sql`, reversiones en `supabase/rollback/`; pruebas `epr-migration.test.ts` y `products-migration.test.ts` en PGlite):
- **Mismo patrón que D1**: RLS, política restrictiva `mfa_required` (`mfa_ok` y `not_anonymous`), lectura con `my_accessible_entity_ids()` (miembros y profesional activo con aal2 y expediente abierto asignado) y GRANT por columna (`entity_id` y `created_by` no se pueden escribir desde el cliente). El administrador del despacho no lee nada por RLS.
- **Escritura solo owner y admin de la empresa** (`my_entity_ids('admin')`), como se pidió para estas dos unidades. **Diferencia con D1**: `custom_deadlines`, `oss_sales` y `country_registrations` dejan escribir también a `member`. Si el propietario prefiere la misma regla, el cambio es `'admin'` por `'member'` en cuatro políticas por tabla (pregunta nueva, §8.19).
- **`epr_quantities`** (diferencia con el boceto de §2.8, que la colgaba de `registration_id`): empresa, `country`, `stream` (`packaging`, `weee`, `batteries`, `textiles`, `other`), `category` (código en minúsculas, `^[a-z0-9][a-z0-9_-]{0,39}$`), `year` (2021–2100), `period` (`Y`, `Q1`–`Q4`, `M01`–`M12`), `unit` (`kg` o `units`) y `quantity numeric(14,3)` entre 0 y mil millones. Se enlaza con el registro por (país, flujo), que ya es único (`reg_unique`), así que una cantidad puede existir sin registro y el resumen lo señala. Integridad en la base: una cantidad por clave y periodo (`epr_q_unique`); **un año no convive con trimestres ni meses de la misma clave, ni un trimestre con sus meses** (`epr_period_overlap`, disparador con bloqueo consultivo por clave, para no contar dos veces); unidades enteras; envase siempre en kilos; tope de 5.000 filas por empresa. El disparador es **AFTER ROW** (auditoría F3): corre cuando la fila ya pasó la RLS y la política restrictiva `mfa_required`, así que otra empresa, `member`, `viewer`, el profesional, una sesión `aal1` con factor o una sesión anónima reciben el error de la RLS y nunca `epr_period_overlap` (que habría revelado si una empresa ajena tiene datos). **La misma clave y el mismo periodo no cuentan como solape** (F5): los rechaza el índice único `epr_q_unique` con SQLSTATE **23505**, que es lo que activa el reintento de `saveEprQuantity`; el disparador solo mira periodos distintos. Hay pruebas contra PGlite de la alta repetida, del cambio de periodo a otro ya existente (23505) y del solape real (P0001).
- **La lista de categorías por país y flujo NO está verificada** con las declaraciones oficiales. La base solo comprueba la forma del código. Los envases tienen sugerencia (`EPR_PACKAGING_CATEGORIES`, los materiales del formulario de presupuesto: paper, plastic, glass, metal, wood, composite); RAEE, pilas, textiles y otros, ninguna: la pantalla no debe inventarla.
- **`products`** (boceto de §2.8 reducido a lo que pide el control GPSR): `name`, `sku` (único por empresa), `category` (`productTypes` sin `digital`), `countries_sold[]` (ISO, sin repetidos, máximo 40), `own_brand`, `manufacturer_in_eu`, `has_eu_responsible_person`, `responsible_person_registration_id` (de la misma empresa y de tipo `gpsr_rp`, solo con «sí tiene»; `on delete set null` solo de esa columna) con `rp_kind` fijo `'gpsr_rp'` que el cliente no escribe, `manufacturer_identified`, `safety_information`, `traceability`, `technical_documentation`, `listing_information` y `notes`. Cada dato es un booleano de **tres valores** (`true` consta, `false` falta, `null` sin responder). **No hay ninguna columna de estado, conformidad ni «revisado por ECC»** (una prueba lo fija): ECC no revisa fichas sin encargo. Tope de 2.000 productos por empresa. **Enlace al registro por clave foránea compuesta** (auditoría F4): `(responsible_person_registration_id, entity_id, rp_kind) → country_registrations (id, entity_id, kind)`, con la restricción única `country_registrations_id_entity_kind_key` que esta migración añade a D1 (`id` ya era único, no cambia nada para D1). Sustituye al disparador anterior: la comprobación la hace la clave foránea **después de la RLS**, así que quien no puede escribir recibe el error de la RLS y no averigua si un uuid ajeno existe ni de qué tipo es; y, mientras un producto use un registro, el registro no cambia de tipo ni de empresa (el miembro que lo intente recibe un error de clave foránea, SQLSTATE 23503, que el servicio devuelve como `invalid` con detalle `reference`). **Nombre**: `length(name) between 1 and 160 and name = btrim(name)` (tope sobre el texto sin recortar, F1). El check de países es una expresión, no una función: la prueba cerrada de `authenticated` (`foundations-migration.test.ts`) no admite funciones nuevas de `app_private` para el cliente.

**Módulos puros** (sin React, Next, Supabase ni E/S; `today` inyectado; prueba de grafo `epr-gpsr-graph.test.ts` y de huella `epr-gpsr-fingerprint.test.ts`, que obliga a subir la versión si cambia el criterio o un texto):
- `src/rules/epr-summary.ts`, `EPR_SUMMARY_VERSION 2026.12-e1`, revisión **pendiente**. `summariseEpr({ registrations, quantities, expectations?, periodicity?, years?, today, lang? })` devuelve una fila por país y flujo con: registro (`missing`, `planned`, `in_progress`, `granted`, `expired`, `suspended`, `deregistered`, `not_required`), `expected` y `expectedLevel` (si `status.ts` lo identifica), periodicidad (`periodicityAssumed`), periodos (`recorded`, `partial`, `missing`, `open`) y los que faltan, totales por año y unidad (en milésimas enteras), avisos (`overlapping_periods`, `mixed_units`, `quantities_without_registration`) y pasos genéricos. **Nunca importes**: ni tasas, ni contribuciones ni cuotas (una prueba lo vigila en todos los textos y en la salida real). La **periodicidad de la declaración no está verificada** por país y flujo: manda la indicada, después la que se deduce de las cantidades (la granularidad más fina usada) y, sin datos, la anual **supuesta**. Un periodo cuenta como cerrado el día siguiente a su fin; los abiertos nunca se reclaman.
- `src/rules/gpsr-checklist.ts`, `GPSR_CHECKLIST_VERSION 2026.12-g1`, revisión **pendiente**. `gpsrChecklist({ product, registrations?, lang? })` da seis puntos (`eu_operator`, `manufacturer_identified`, `safety_information`, `traceability`, `technical_documentation`, `listing_information`) con estado `present`, `missing`, `unanswered` o `not_applicable`, el paso genérico de cada uno que no consta, un resumen neutro, los hallazgos relacionados del motor (`evaluateProduct` de `engine.ts`: electrónica, juguetes, cosmética, alimentación, marca propia, fabricante fuera de la UE, sin duplicar reglas) y el aviso. **Nunca dice que un producto sea conforme, seguro, certificado ni aprobado**: refleja «marcado por ti como presente», y con los seis puntos marcados dice que eso «no es una valoración del producto». La prueba recorre todos los textos y salidas, en inglés y español, con una lista de palabras prohibidas (conforme, cumple, seguro, certificado, compliant, conforms, safe, certified…), con control positivo. El nombre del producto y las notas no se repiten en la salida.
- **Artículos citados**, comprobados con el texto oficial del Reglamento (UE) 2023/988 en EUR-Lex (CELEX 32023R0988, 05/12/2026): art. 9 apartados 2, 5, 6 y 7; art. 16 apartados 1 y 3; art. 19 letras a) a d). No se cita plazo de conservación ni ningún otro apartado sin comprobar.

**Servicios** (`src/server/epr/*`, `src/server/products/*`, `src/server/db-errors.ts`; pruebas `epr-service.test.ts` y `products-service.test.ts`). Dependencias inyectadas (`EprDeps`: repositorio, `today()` y `log`; `ProductsDeps`: repositorio y `log`); el repositorio de producción (`supabase-repo.ts`) usa el **cliente de sesión** del usuario, nunca el de service role, así que la RLS es la autorización.
- Resultado cerrado: `{ ok: true, data }` o `{ ok: false, error, detail?, fields? }` con `error` en `forbidden`, `not_found`, `conflict`, `invalid`, `limit` y `unavailable`. `fields` lleva solo nombres de campo; el mensaje original de la base no sale ni se registra (solo operación, tipo y SQLSTATE).
- EPR: `saveEprQuantity` (**idempotente por clave**: repetir deja la misma fila; si dos reintentos chocan en el alta, el perdedor actualiza), `deleteEprQuantity` (repetido: `deleted: false`), `listEprQuantities`, `getEprSummary` (usa `planForEntity` de `status.ts` para los requisitos EPR identificados o posibles; sin empresa visible, `not_found`; perfil incompleto: resumen sin requisitos y `profileComplete: false`). Las cantidades aceptan texto con coma o punto, hasta tres decimales, y números JSON. **Un texto con un separador y exactamente tres cifras detrás (`1,234`, `1.234`) es ambiguo** (millares en inglés, decimales en español): no se adivina; el servicio devuelve `invalid` con `fields: ["quantity"]` y `detail: "ambiguous_separator"` y la pantalla debe preguntar («¿1,234 o 1234?») y reenviar el número sin ambigüedad (F2). La comprobación de decimales no usa coma flotante para los textos (con `33681466.549` rechazaba un valor válido).
- Productos: `createProduct`, `updateProduct` (reemplaza los campos editables; idempotente), `deleteProduct`, `listProducts`, `getProductChecklists` (uno o todos; con `productId` ajeno, `not_found`). Esquema estricto: un campo de estado o conformidad se rechaza. **`createProduct` no es idempotente sin SKU** (con SKU, el reintento da `conflict`): la pantalla evita el doble envío.
- Los repositorios paginan hasta una página **vacía** o el tope duro (5.000 cantidades, 2.000 productos), avanzando por las filas recibidas: con `db-max-rows` de PostgREST por debajo del tamaño de página una página corta no es el final (F8).
- Todas las lecturas y escrituras filtran por empresa **y** por id; el cambio o borrado de una fila que no se ve no revela si existe.

**Contrato para las pantallas**: `/app/epr/` llama a `getEprSummary` (una fila por país y flujo; botón de cantidades que llama a `saveEprQuantity`; «Quitar» a `deleteEprQuantity`) y pide al usuario la periodicidad cuando `periodicityAssumed` es true (no se guarda: es un parámetro). `/app/productos/` llama a `listProducts` y `getProductChecklists`, y muestra los textos de `relatedFindings` con `engine.ts`/`i18n`. Las dos pantallas solo escriben si la entidad activa es del usuario como owner o admin (la RLS lo impone; la interfaz debería ocultar los botones a member y viewer). Mostrar siempre `notice`. Plan: Control (`epr`, `productos` en `FeatureId`, §3.2); el servicio no mira el plan. **Las acciones de servidor de las pantallas (`/app/epr/` y `/app/productos/`) tienen que comprobar el derecho del plan en el servidor** (`entity_entitlements`, D3) **antes de llamar a estas funciones**, en cada acción de lectura y de escritura: ocultar el menú o el botón no es una comprobación, y la RLS de estas tablas decide quién es de la empresa, no qué plan paga. Una prueba de la pantalla debe cubrir «plan sin derecho → `forbidden` sin tocar el repositorio» (F6).

**No verificado**: nada contra un Supabase real (PGlite, sin concurrencia real: el bloqueo consultivo del disparador de solapes no se ejercita con dos transacciones simultáneas; la carrera del alta de `saveEprQuantity` sí se prueba contra PGlite simulando la búsqueda desactualizada, `epr-service-db.test.ts`); **residual de D1, no corregido aquí**: el disparador `entity_row_cap` (tope duro por empresa) sigue respondiendo `hard_limit:<tabla>` antes que la RLS a quien no pertenece a la empresa, en todas las tablas con tope (también las de D1), así que un no miembro con el uuid de una empresa puede saber si está en su tope; no revela datos y requiere conocer el uuid, pero conviene pasarlo a AFTER ROW en una migración de D1; el coste de 5.000 filas por empresa en una importación grande; que PostgREST devuelva `numeric` como número (se convierte con `Number`); el límite de 1.000 filas por petición (el repositorio pagina).

#### 2.12.1 Ronda de correcciones de la auditoría (06/12/2026)
Auditoría de seguridad de d414f1d: sin fallo de autorización, con estos hallazgos corregidos (cada uno con su prueba escrita antes y vista fallar):
- **F1 (media)**: `check (length(btrim(x)) between 1 and N)` limita el texto recortado y permitía guardar `a` seguido de megabytes de espacios (200 filas de 660 KB son más de 130 MB en cada lectura). `products.name` pasa a `length(name) between 1 and 160 and name = btrim(name)`; las notas ya limitaban la longitud real. La migración nueva `20261206150000_text_caps.sql` (con reversión) corrige el mismo patrón en D1: `entities.legal_name` (160), `custom_deadlines.title` (120) y `documents.title` (160), recortando antes los datos que ya tuvieran espacios en los extremos. `create_entity` ya recortaba, así que no rechaza nada que hoy se envíe bien. Prueba: `text-caps-migration.test.ts`.
- **F2**: cantidades con separador ambiguo y falsos rechazos de coma flotante (ver Servicios).
- **F3**: el disparador de solapes pasa a AFTER ROW (ver `epr_quantities`).
- **F4**: clave foránea compuesta en lugar del disparador `products_refs` (ver `products`).
- **F5**: la misma clave y el mismo periodo da 23505 (ver `epr_quantities`); el reintento está probado contra PGlite.
- **F6**: las pantallas comprueban el plan en el servidor (ver Contrato para las pantallas).
- **F7**: `tests/unit/helpers/seed-user.ts` siembra también `epr_quantities`, `products`, `sales_imports` y `engagements` (además de un registro `gpsr_rp`) y `foundations-migration.test.ts` comprueba que **toda tabla pública con `entity_id` o `created_by` tiene filas en el sembrado**: una tabla nueva sin sembrar rompe la prueba. U10 debe incluir `epr_quantities` y `products` en la exportación y el borrado (§2.9).
- **F8**: paginación hasta página vacía (ver Servicios).

### 2.13 Derechos por plan en la base de datos (unidad D3, 06/12/2026)
Migración `supabase/migrations/20261207120000_app_entitlements.sql` y su reversión, **sin aplicar en ningún proyecto**. Pruebas en PGlite: `tests/unit/entitlements-migration.test.ts` (vistas fallar antes de escribir la migración); del lado TypeScript, `tests/unit/plan-limit-errors.test.ts`.

**Punto de partida.** `app_private.plan_limit(owner, clave)` ya no era el stub de D1: U7 la redefinió en `20261204100000_billing.sql` (lee `enforce_limits` y `account_limits`: suscripción al corriente, excepción vigente, encargo activo con la app incluida y `plan_config`). D3 solo le cambia una cosa: un plan efectivo sin `plan_rank` o sin `plan_default_limits` da 0 (cerrado) en lugar de null (abierto). Lo que faltaba era que las **funciones** de pago se cumplieran en la base, y el residual de D1 en `entity_row_cap`.

**Inventario de claves** (fuente: `src/content/plan-limits.ts`; en SQL, `plan_default_limits`, `feature_min_plan`; paridad probada clave por clave en ocho casos de plan efectivo, con y sin `enforce_limits`):

| Clave | Tipo | Quién la consulta | Gratis | Control (y Gestión con app) | Empresa | Cuenta |
|---|---|---|---|---|---|---|
| `entities` | límite | `entities_limits` (D4, `create_entity`) | 1 | 2 | sin límite | empresas del propietario de facturación |
| `seats` | límite | `entity_members_guard` y `team_*` (TEAM, cuenta pendientes) | 1 | 3 | sin límite | usuarios distintos en todas sus empresas |
| `storageMb` | límite | `documents_limits` (D8) | 100 | 2.048 **[Supuesto]** | 10.240 **[Supuesto]** | `size_bytes` de todas sus empresas |
| `importsPerMonth` | límite | `sales_import_commit` | 0 | 20 **[Supuesto]** | 200 **[Supuesto]** | `usage_counters` del propietario, mes de Madrid |
| `apiPrivate` | límite (booleano) | nadie en la base (Fase 3) | no | no | sí | — |
| `epr` | función | `epr_quantities_plan` | no | sí | sí | plan del propietario |
| `productos` | función | `products_plan` | no | sí | sí | plan del propietario |
| `avisos_correo` | función | `deadline_alert_prefs_plan` (D6/D10) | no | sí | sí | plan del propietario |
| `csv_generico`, `csv_marketplaces` | función | `sales_imports_plan` (según `source`) | no | sí | sí | plan del propietario |
| `calendario` (recordatorios propios, `custom_deadlines`), `registros`, `oss_manual`, `documentos`, `diagnostico` | función | sin guarda: son de Gratis | sí | sí | sí | — (solo topes duros) |
| `ficha_exportable` (informes, REPORTS: §4.9), `estimacion_iva`, `api_privada` | función | sin guarda en la base: no dan de alta filas propias; el servidor usa `featureAccess` | — | — | — | — |

Los valores marcados **[Supuesto]** están en el código desde U7 (§3.1) pero el propietario no los ha confirmado: ninguna tarjeta (D-068) ni decisión los fija. Las tarjetas solo fijan «Hasta 3 usuarios» de Control; 1 empresa de Gratis y 2 de Control vienen de D-063.

**Funciones de pago** (`feature_min_plan`, `plan_allows`, `plan_feature_guard`, `sales_imports_plan_guard`): solo con `enforce_limits`; miran las ALTAS (§3.4: al bajar de plan los datos se conservan, se editan y se borran) y, en EPR y productos, que no se reidentifiquen filas antiguas (D-073, ver la ronda de 3caad48) y una fila no se puede mover a otra empresa: nadie tiene UPDATE de `entity_id` en las tablas con tope o guarda ni en `documents`, tampoco `service_role` (auditoría de D3). Valen para cualquier escritor, también `service_role` (el derecho es de la cuenta); un admin de la empresa opera con el plan del propietario. Una cuenta Gratis a la que `plan_config` dé cupo de importaciones sigue sin poder importar (`plan_limit:csv_generico`). Sin propietario, `plan_allows` falla cerrado; nunca devuelve null: un plan que la base no conoce (añadido a un CHECK sin `plan_rank` ni `plan_default_limits`) da false, y `plan_limit` da 0. Errores `plan_limit:<clave>`; `classifyDbError` los devuelve como `{ error: "plan_limit", detail: clave }` (EPR y productos) y `planLimitMessage` tiene texto en inglés y español para las nueve claves; el enlace de mejora es `plansHref` (`/planes/`, `/en/plans/`). `featureAccess` pasa a seguir a `enforced` como `plan_allows`.

**Residual de D1 corregido**: `entity_row_cap` era BEFORE INSERT FOR EACH ROW y en PostgreSQL esos disparadores corren antes de la comprobación WITH CHECK de la RLS: quien no podía escribir en una empresa ajena recibía `hard_limit:<tabla>` si estaba llena y tomaba su bloqueo consultivo. Ahora el tope y las guardas de plan son **AFTER INSERT FOR EACH STATEMENT** con tabla de transición (`new_rows`): corren cuando todas las filas ya pasaron la RLS, cuentan incluidas las nuevas (`> tope`), bloquean las empresas en orden de id y se niegan a funcionar como BEFORE o FOR EACH ROW (`after_statement_only`). Pruebas: mismo error de la RLS con la empresa llena o vacía; sonda con espía (la función del tope sustituida por una que falla con su propio mensaje: quien no es de la empresa nunca la alcanza en las siete tablas y el propietario sí); un INSERT de muchas filas repartido entre dos empresas. Las altas por sentencia cuestan ahora un recuento por empresa, no uno por fila.

**Auditoría de seguridad de 7d204f6** (misma migración; pruebas en el bloque «auditoría de seguridad de D3» de `entitlements-migration.test.ts`, vistas fallar antes): (1) plan desconocido falla cerrado y una prueba exige que todo plan de los CHECK (`subscriptions.plan`, `pending_plan`, `user_plan_overrides.plan_override`, `plan_config.plan_id`, `offers.grants_plan`, `subscription_events.plan`) tenga rango y límites; (2) sin UPDATE de `entity_id` para `service_role` en `country_registrations`, `deadline_marks`, `custom_deadlines`, `oss_sales`, `epr_quantities`, `products`, `deadline_alert_prefs` y `documents` (GRANT por columnas; `sales_imports` no tenía UPDATE; una columna nueva en esas tablas necesita su GRANT); (3) `same_entity_refs`, `cases_domain_guard` y `country_registrations_guard` pasan a AFTER ROW y `case_messages_client_limit` sale antes de bloquear y contar si el autor no es quien escribe: quien no puede escribir recibe el error de la RLS y no averigua de quién es un registro, si alguien es miembro ni cuántos mensajes escribió otro (ni toma el bloqueo 7002). Efecto secundario: con una referencia que no existe, quien sí escribe recibe ahora la clave foránea (23503) antes que `cross_entity_reference`. El coste de un INSERT masivo por encima del tope lo corrige la ronda de 3caad48 (contador rápido).

**Ronda de arreglos de 3caad48** (auditoría de seguridad y revisión de código; misma migración y reversión; reglas en D-073; pruebas en el bloque «ronda de arreglos de D3» de `entitlements-migration.test.ts`, en `entitlements-services-db.test.ts` y en `plan-limit-errors.test.ts`, todas vistas fallar antes):
- **Inserción masiva**: `entity_row_cap_fast` (BEFORE INSERT, sin leer tablas ni bloquear) corta la sentencia en la fila tope+1 con `hard_limit:<tabla>`, exista o no la empresa. Cuenta en variables locales de la transacción (`ecc_cap.<tabla>_<empresa>`) con la marca de sentencia que sube un disparador FOR EACH STATEMENT de la misma función (no `statement_timestamp()`, que comparten todas las sentencias de una función): dos sentencias de una transacción no suman en el mismo contador. El AFTER STATEMENT sigue siendo la comprobación válida. Medido con la sonda del auditor (`dos.mjs`, 100.000 filas de `custom_deadlines` como cliente en PGlite): antes 4,3 s y 26,3 MB de WAL; ahora 0,3 s y 0,0 MB (falla en la fila 201). Las guardas de plan no llevan contador (tendrían que leer el plan antes de la RLS); su coste lo acota el tope. `statement_timeout = 8s` para `authenticated` si el rol no tiene uno (Supabase ya lo trae; la reversión no lo quita).
- **Bajar de plan**: `plan_identity_guard` (AFTER UPDATE FOR EACH STATEMENT con `old_rows`/`new_rows`, también en `insert … on conflict do update`) en `epr_quantities` (país, flujo, categoría, año, periodo, unidad) y `products` (nombre, SKU, categoría): sin el plan, `plan_limit:epr` o `plan_limit:productos` si una fila queda con una identidad que no tenía ninguna fila de la sentencia. Cantidades, notas y demás campos, y borrar, libres. Pendiente del propietario (D-073).
- **service_role**: sin UPDATE de `entities.id` ni `entities.billing_owner_id` (no mueve una empresa a otra cuenta) ni de `documents.size_bytes`, `sha256`, `storage_path` y `verified_at` (D8 no los actualiza: `documents_limits` sigue mirando solo altas).
- **Referencias**: `custom_deadlines` y `documents` referencian el registro con `(registration_id, entity_id)` → `country_registrations (id, entity_id)`, `on delete set null (registration_id)`: un registro de otra empresa y uno inexistente dan el mismo 23503 (la clave foránea corre antes que `same_entity_refs`). `classifyDbError` devuelve `cross_entity_reference` como `{ invalid, reference }`, igual que la clave foránea.
- **Fallo cerrado**: las guardas de plan buscan la empresa con LEFT JOIN (sin empresa, `plan_allows(null)` = false). `sales_import_commit` comprueba `plan_allows` al principio: Gratis recibe `plan_limit:csv_generico` sin gastar cupo.
- **Pantallas**: `planLimitText(clave, idioma)` de `src/content/plan-limits.ts` con el `detail` de `classifyDbError` (no fabricar `plan_limit:${detail}`); los textos de `entities` y `seats` ya no mandan a Control.
- **Escrituras del servidor con `entity_id`** (nota para D6, D10 y cualquier tarea): `service_role` no tiene UPDATE de `entity_id` en las tablas con tope o guarda ni en `documents`, así que un `.upsert()` de supabase-js que incluya `entity_id` falla por permisos en cuanto hay conflicto. Usar `insert … on conflict (…) do update set <columnas sin entity_id>` (en una función SQL o con `ignoreDuplicates` y una actualización aparte). Y **no** se crean automáticamente filas de `deadline_alert_prefs` en `create_entity` ni al aceptar una invitación: la guarda `avisos_correo` rechazaría el alta entera de una cuenta Gratis con `enforce_limits` encendido; las preferencias se crean cuando la persona las activa.

**Pendiente o no verificado**: concurrencia con dos conexiones (PGlite tiene una; el razonamiento está en la cabecera de la migración); D10 debe comprobar `avisos_correo` también al ENVIAR (las preferencias de una cuenta que baja de plan se conservan); IMPORTS v2: `sales_aggregates` debe colgar de `sales_imports` (cuya alta ya vigila la guarda) o llevar su propia guarda, y cualquier UPDATE futuro de `sales_imports.source` necesita guarda; decisión del propietario sobre reescribir filas antiguas tras bajar de plan (D-073: hoy no se puede; si lo permite, se retira `plan_identity_guard`); aplicar la migración en Supabase real.

### 2.14 Control EPR: interfaz (unidad EPR (interfaz), 06/12/2026)
Pantalla `/app/epr/`, rama `epr-ui`, sin migraciones. Reutiliza el backend de §2.12 (`src/server/epr/*`, `epr_quantities`) y los derechos de §2.13.

**Acceso.** `requireEntity("/app/epr/")`; después `featureAccess(await loadEntityEntitlements(...), "epr")`. Sin derecho se pinta `EprUpsell` (texto de `planLimitText("epr")`, enlace `plansHref`, enlace a Países y registros) y se vuelve antes de leer nada: ni una consulta a `epr_quantities`. Con el cobro cerrado todo está abierto. Escribir exige owner o admin (RLS); un member o viewer lee, sin formulario ni «Quitar».

**Bloques.** (1) cifras; (2) «Por país y flujo»: una tarjeta por país y flujo que señalan las respuestas del perfil o donde hay registro o cantidades, con estado, nivel esperado, frecuencia (supuesta o elegida con `?per=<PAÍS>-<flujo>-<frecuencia>`, nunca guardada), totales por año y unidad, periodos cerrados sin cifras y próximos pasos; (3) «España: kilos por material» (papel y cartón, plástico, vidrio, metal, madera, compuesto; año y periodo Y, Q1 a Q4 o M01 a M12; solo se envía lo cambiado; vacío conserva lo guardado; 0 es una cifra); (4) cantidades guardadas; (5) números de registro, con `RegistrationsTable` (editar y borrar en `/app/paises/`); (6) «Qué hace ECC y qué no» (LEGAL-MATRIX, D-029); (7) `EstimateNote` y la versión `EPR_SUMMARY_VERSION`.

**Acciones.** `saveEprMaterials` y `removeEprQuantity` (`src/app/(plataforma)/app/epr-actions.ts`) delegan en `src/server/epr/actions-core.ts`, con dependencias inyectadas. Orden de guardas: sesión verificada y condiciones aceptadas, `allowEprWrite` (60 por minuto y titular), UUID de empresa, rol owner o admin, derecho `epr`; solo después se crean los servicios. Antes de guardar ninguna línea se validan TODAS y se comprueba (con `listQuantities` del año) que ninguna solape por meses con un periodo ya guardado de ese material: si algo falla se rechaza el lote entero, sin escribir, con `field` = el material. Después se escribe línea a línea (una escritura por línea, NO una transacción): un fallo a mitad (tope de filas, carrera con otro solape, plan) devuelve `field` = la línea que falló y un mensaje con cuántas se guardaron y la causa, que el formulario enseña. **Pendiente:** el todo o nada real exige una RPC transaccional en la base de datos (migración nueva, fuera de esta unidad); mientras tanto repetir es seguro porque cada línea es idempotente. Errores: `plan` (con el texto de `planLimitText` y enlace a planes), `overlap` (un año no se mezcla con sus trimestres), `limit`, `invalid` y el caso de «1,234», que no se adivina y se pregunta (`ambiguous_separator`).

**Límites deliberados.** La página no presenta nada ante MITECO ni ante un sistema colectivo (SCRAP), no calcula tasas ni contribuciones y no afirma que la empresa cumpla. Otros países y flujos no tienen formulario de cantidades porque el repositorio no tiene una lista de categorías verificada. La frecuencia de declaración de cada país no se conoce: se deduce o se elige para revisar. Los textos (`src/content/platform/epr-copy.ts`, inglés y español) están pendientes de revisión jurídica.

**Pruebas.** Unidad: `epr-ui-input`, `epr-ui-actions`, `epr-ui-render`, `epr-ui-guards`; E2E `tests/e2e/epr.spec.ts` con Supabase simulado (dos modos: cobro cerrado y `E2E_BILLING_OPEN=1`); capturas en `docs/screenshots/epr/`.
### 2.15 Control GPSR: interfaz (unidad GPSR (interfaz), 06/12/2026)
Pantalla `/app/productos/`, rama `gpsr-ui`, sin migraciones. Reutiliza el backend de §2.12 (`src/server/products/*`, `gpsrChecklist`, tabla `products`) y los derechos de §2.13 (función `productos`, plan Control).

**Acceso.** `requireEntity("/app/productos/")`; después `featureAccess(await loadEntityEntitlements(...), "productos")`. Sin derecho se pinta `ProductsUpsell` (texto de `planLimitText("productos")`, `plansHref`) y se vuelve antes de leer productos. `nuevo` y `[id]` devuelven a la lista a quien no es owner o admin o no tiene el derecho. Un member o viewer lee sin ver alta, edición ni «Quitar».

**Bloques.** Cifras; aviso del módulo; una tarjeta por producto (estado, SKU, tipo, países, lista de seis puntos o nota de alcance si ningún país es de la UE, avisos relacionados, notas); ayuda con tres tarjetas (qué hace la página, asesoramiento jurídico, persona responsable) y versión de la lista.

**Acciones.** `saveProduct` y `removeProduct` (`src/app/(plataforma)/app/product-actions.ts`) delegan en `src/server/products/actions-core.ts` con dependencias inyectadas. Orden: origen, sesión verificada, `allowProductWrite` (60 por minuto), UUID, rol owner o admin, derecho `productos` (falla cerrado); el servidor pone empresa e id después de lo recibido. El registro de persona responsable solo viaja con «sí hay persona responsable». Errores por código con textos del catálogo.

**Límites deliberados.** La página no dice nunca que un producto sea conforme, seguro ni certificado; no calcula importes ni nombra colaboradores. Textos pendientes de revisión jurídica (LEGAL-REVIEW). **Pruebas.** Unidad: `products-ui-input`, `-actions`, `-guards`, `-render`; E2E `tests/e2e/productos.spec.ts` (dos modos como EPR); capturas en `docs/screenshots/gpsr/`.

### 2.16 Control incluido en el encargo (unidad CONTROL-INCLUDED, 06/12/2026, D-081)
El cálculo del plan no cambia (la migración `20261207200000_account_manager.sql` añade el gestor de cuenta, la vista de grupo y amplía la auditoría de los encargos). El plan Control por encargo (decisión E3, D-065) se resuelve donde ya se resolvía: `app_private.account_entitlement(owner)` (SQL) y `resolveEntitlements` (`src/content/plan-limits.ts`) toman el mayor de suscripción al corriente, excepción vigente y Control si `app_private.account_has_app_engagement(owner)`: un encargo con `status = 'active'`, `includes_app` y la fecha de hoy en Madrid dentro de `[starts_on, ends_on]` en cualquier empresa del propietario. Los disparadores de topes y guardas, `my_entitlements` / `entity_entitlements` y las pantallas (`featureAccess`) leen ese mismo plan, así que no pueden discrepar. Suspender, terminar, vencer o quitar `includes_app` devuelve la cuenta a su plan propio; los datos no se borran (D-073: solo se cierran las altas de lo que el plan propio no incluye).

**Quién lo fija.** El personal, en `/admin/gestion/` (lista con filtro por estado, alta en borrador, ficha `/admin/gestion/[id]/`): casilla «Incluye la app (plan Control)» en el alta y en la ficha (siempre booleano explícito: `admin_engagement_create` lo exige y un encargo puntual no debe darlo por defecto), hitos (conflicto, KYC, hoja de encargo, mandato; marcar fija la hora, desmarcar la borra), fechas de inicio y fin y cambio de estado con motivo de cierre. Las escrituras son `admin_engagement_create`, `_update` y `_transition` (solo service_role, administrador activo, auditoría en la misma transacción); las lecturas, un `select` de service_role tras `requireAdmin()`. Los rechazos de la base (aceptación incompleta, mandato, capacidad, registros gestionados) vuelven como claves cerradas con aviso propio. Las ofertas (O2) no crean encargos y no llevan la casilla.

**Cliente.** `/app/plan/`: con `source = 'engagement'` la tarjeta del plan dice que Control está incluido mientras el encargo siga activo y que, al terminar, la cuenta vuelve a su plan y conserva los datos; la tarjeta de Control muestra «Control incluido en tu encargo» en lugar del botón de compra. `/app/servicios/` ya mostraba «app incluida» en cada encargo vigente.

**Auditoría de quién concede Control.** `admin_engagement_create` y `admin_engagement_update` (redefinidas en `20261207200000_account_manager.sql`; la reversión las devuelve a app_domain) registran `includes_app` en `engagement.create` y escriben una fila `engagement.app_toggle` (anterior, nuevo y estado) cuando el parche cambia el valor. La ficha envía `includes_app`, `starts_on` y `ends_on` solo si cambian (`*_was`). Rutas: las escrituras de encargos auditan `/admin/encargos/<id>/` (nombre heredado de app_domain); las lecturas del panel (`engagements.list`, `engagement.view`, `companies.search`), `/admin/gestion/...`; el gestor (`account_manager.set` y `.clear`), `/admin/gestion/`.

**Elegir la empresa.** La ficha del usuario lista sus empresas (nombre legal, identificador, rol) con un enlace `/admin/gestion/?entity=<uuid>` que preselecciona el alta; `/admin/gestion/` busca empresas por nombre legal o por correo o nombre del propietario (`src/server/admin/companies.ts`: 3 a 100 caracteres, 10 resultados, solo tras `requireAdmin()`, auditada como `companies.search` con la longitud). El alta y la ficha del encargo enseñan la cuenta propietaria (correo) que recibirá Control.

**Plan Empresa (decisión del propietario, D-081).** `empresa.contact` y `empresa.multinational` se construyen aquí; `entity_contacts` sigue devolviendo el personal asignado a los expedientes abiertos y es lo que ven los demás planes («Tu contacto»).

- *Gestor de cuenta.* `entity_account_managers(entity_id pk, staff_user_id, assigned_by, assigned_at)`, sin políticas ni privilegios de cliente. Escribe solo `admin_set_account_manager` (service_role, SECURITY DEFINER, `search_path = ''`, administrador activo, gestor activo con rol admin o professional, auditoría `account_manager.set`/`.clear`). Lee el cliente con `entity_account_manager(p_entity)` (propietario o miembro): nombre y credencial verificada, nunca teléfono ni correo. Con el plan Empresa (`onEmpresaPlan`: plan Empresa con cobro activo) Inicio y `/app/servicios/` enseñan SIEMPRE «Tu gestor de cuenta», o «Te asignaremos tu gestor de cuenta en un día laborable». El personal lo asigna en la ficha del usuario propietario; `/admin/gestion/` lista las empresas Empresa sin gestor (`admin_empresa_without_manager`).
- *Vista de grupo.* `/app/grupo/`: por empresa propia (rol `owner`, hasta 24, de cuatro en cuatro): países, registros por estado, tres plazos próximos y estado del umbral, con `loadStatusView` (D5, D6, D7; sesión de la persona, RLS). Función de plan `grupo` (mínimo Empresa) comprobada en el servidor antes de leer datos; sin ella, oferta del plan. Menú: `requiresGroup` con `NavContext.hasGroup` (dos o más empresas propias o plan Empresa). Una empresa que falla se marca no disponible sin tirar la pantalla.

---

## 3. Planes y acceso por plan

### 3.1 Planes y límites (contrato con U7)
```ts
export type PlanId = "free" | "control" | "empresa";               // = check SQL de U2
export const PLAN_ORDER: readonly PlanId[] = ["free", "control", "empresa"];
export interface PlanLimits {
  entities: number | null;      // null = sin límite
  seats: number | null;
  storageMb: number;
  importsPerMonth: number;
  apiPrivate: boolean;
}
export const LIMIT_KEYS = ["entities", "seats", "storageMb", "importsPerMonth", "apiPrivate"] as const;
```

| | Gratis | Control | Gestión (encargo) | Empresa |
|---|---|---|---|---|
| Precio | 0 € | 19 €/mes o 190 €/año sin IVA (D-063) | Honorarios de `fees.ts`/`prices.ts`, sin cuota de app | Presupuesto |
| entities | 1 | 2 (D-063) | = Control | sin límite (excepción por cliente) |
| seats | 1 | 3 (D-063) | = Control | sin límite |
| Precio | 0 € | 29 €/mes o 290 €/año sin IVA (D-070; D-055 decía 19/190) | Honorarios de `fees.ts`/`prices.ts`, sin cuota de app | Presupuesto |
| entities | 1 | 2 (D-055) | = Control | sin límite (excepción por cliente) |
| seats | 1 | 3 (D-055) | = Control | sin límite |
| Precio | 0 € | 29 €/mes o 290 €/año sin IVA (D-070; D-063 decía 19/190) | Honorarios de `fees.ts`/`prices.ts`, sin cuota de app | Presupuesto |
| entities | 1 | 2 (D-063) | = Control | sin límite (excepción por cliente) |
| seats | 1 | 3 (D-063) | = Control | sin límite |
| storageMb | 100 (§5) | 2.048 **[Supuesto]** | = Control | 10.240 **[Supuesto]** |
| importsPerMonth | 0 | 20 **[Supuesto]** | = Control | 200 **[Supuesto]** |
| apiPrivate | no | no | no | sí (Fase 3) |

`app_private.plan_default_limits` y `valid_plan_limits` de U7 duplican estos valores con estas claves. Una prueba de paridad TS ↔ SQL, como la de AFD, falla si se desalinean. A un cliente de Gestión grande se le amplía con `user_plan_overrides.limits` (U7).

### 3.2 FeatureId
```ts
export type FeatureId =
  | "diagnostico" | "registros" | "calendario" | "oss_manual" | "documentos"        // Gratis · Fase 1
  | "ficha_exportable" | "csv_generico" | "avisos_correo"                            // Control · Fase 1
  | "csv_marketplaces" | "estimacion_iva" | "epr" | "productos"                      // Control · Fase 2
  | "api_privada";                                                                   // Empresa · Fase 3
export const FEATURE_MIN_PLAN: Record<FeatureId, PlanId> = {
  diagnostico: "free", registros: "free", calendario: "free", oss_manual: "free", documentos: "free",
  ficha_exportable: "control", csv_generico: "control", avisos_correo: "control",
  csv_marketplaces: "control", estimacion_iva: "control", epr: "control", productos: "control",
  api_privada: "empresa",
};
```
Las empresas y los usuarios no son funciones: los controlan los límites `entities` y `seats`. El asistente (Fase 3) queda sin plan hasta que se decida. `csv_generico` va en Control: D-063 solo pone en Gratis el contador manual **[Pregunta 2]**.

### 3.3 Funciones de servicio (Gestión): no dependen del plan
```ts
export type EngagementScope =
  | "vat-registration" | "vat-returns" | "fiscal-representation" | "oss-registration" | "oss-returns"
  | "ioss-registration" | "ioss-returns" | "roi-registration" | "ec-sales-list" | "intrastat" | "eori"
  | "epr-packaging" | "epr-authorised-rep" | "epr-returns" | "weee-registration" | "batteries-registration"
  | "textiles-registration" | "lucid-assistance" | "gpsr-advice" | "gpsr-responsible-person" | "labelling-review"
  | "legal" | "tax-audit-defence" | "refund-360" | "marketplace-dispute" | "other";
// Ausentes A PROPÓSITO (prueba): intermediario IOSS, representante RAEE, representante de pilas (D-029, D-048, LM 3b/5/6).
export const CAPABILITY_BY_SCOPE = {
  "fiscal-representation": "fiscal_rep_es",
  "epr-authorised-rep": "epr_authorised_rep_es",
  "gpsr-responsible-person": "gpsr_responsible_person",
} as const;
export type ServiceFeatureId = "declaraciones" | "pagos" | "buzon" | "contacto";
export const SERVICE_FEATURE_SCOPES: Record<ServiceFeatureId, readonly EngagementScope[] | "any"> = {
  declaraciones: ["vat-returns", "oss-returns", "ioss-returns", "ec-sales-list", "intrastat", "epr-returns"],
  pagos: ["vat-returns", "oss-returns", "ioss-returns"],
  buzon: "any",
  contacto: "any",
};
```
La misma lista va en `app_private.valid_engagement_scopes`. Para añadir un alcance hace falta una migración, de forma deliberada.

### 3.4 Cómo se resuelven los derechos
**Plan de cuenta** del propietario de facturación = el mayor entre:
1. la suscripción al corriente (`active` o `trialing`);
2. la excepción de `user_plan_overrides` no caducada (U7);
3. `control`, si existe un encargo con `status='active'`, `includes_app` y fecha de hoy (Madrid) dentro de `[starts_on, ends_on]` en cualquier entidad del propietario.

Una entidad tiene el plan de su propietario. Un miembro opera con el plan de la entidad, no con el suyo.

- **SQL, fuente en tiempo de ejecución:** `app_private.account_plan(owner)`, `app_private.account_limits(owner)` (defectos ← `plan_config` ← excepción) y `public.entity_entitlements(p_entity) returns jsonb`. Esta última es SECURITY DEFINER, exige `can_access_entity` y `mfa_ok` y devuelve `{plan, source: 'subscription'|'override'|'engagement'|'free', limits, scopes[], enforced}`. Es necesaria porque un miembro no puede leer la fila `subscriptions` del propietario (`subscriptions_select` en U2).
- **TS:** `resolveEntitlements` de AFD con una entrada nueva, `engagementActive: boolean`. Es pura y sirve para `/planes/`, `/app/plan/` y las pruebas. `loadEntityEntitlements(supabase, entityId)` llama al RPC y va cacheada por petición (React `cache`). Con `BILLING_ENABLED` apagado está todo abierto, como en AFD.
- **Fallo de lectura:** se aplica Gratis (cerrado respecto a lo de pago). Las funciones de servicio sin encargo legible quedan ocultas.
- **Al terminar un encargo** se vuelve al plan de la suscripción o a Gratis. Los datos que excedan los límites se conservan: los disparadores solo bloquean altas nuevas. Periodo de gracia **[Pregunta 5]**.

### 3.5 Matriz de planes (regla `built` de AFD, adaptada)
```ts
export type MatrixColumn = PlanId | "gestion";
export const MATRIX_COLUMNS: readonly MatrixColumn[] = ["free", "control", "gestion", "empresa"];
export type MatrixGroup = "basicos" | "ventas" | "producto" | "equipo" | "integraciones" | "servicio";
export interface MatrixRow {
  id: string; label: string; hint?: string; group: MatrixGroup;
  kind: "software" | "service";
  feature?: FeatureId;
  built: boolean;
  evidence: string;
  /** Software: celdas por PlanId; «gestion» se DERIVA (= control). Servicio: celdas por columna. */
  cells: (l: Limits) => Record<PlanId, RawCell> | Record<MatrixColumn, RawCell>;
}
```

| id | Fila | Grupo | Desde | built al cerrar la Fase 1 |
|---|---|---|---|---|
| diagnostico | Estado por país según tus datos | basicos | Gratis | true (D5) |
| registros | Países y registros | basicos | Gratis | true (D5) |
| calendario | Calendario personal y .ics | basicos | Gratis | true (D6) |
| almacenamiento | Documentos con aviso de caducidad (100 MB / 2 GB / 10 GB) | basicos | límite | true (D8) |
| oss_manual | Contador del umbral OSS | ventas | Gratis | true (D7) |
| csv_generico | Importación CSV genérica | ventas | Control | true (D7) |
| ficha_exportable | Ficha de cumplimiento exportable | basicos | Control | true (REPORTS: `/app/informes/`, ficha imprimible y CSV) |
| avisos_correo | Avisos por correo de plazos y caducidades | basicos | Control | true solo si se hace D10 |
| csv_marketplaces | CSV de Amazon y Shopify | ventas | Control | false |
| estimacion_iva | Estimación de IVA por país | ventas | Control | false |
| epr | Ficha EPR y cantidades | producto | Control | false |
| productos | Fichas GPSR de producto | producto | Control | false |
| entidades | Empresas (1 / 2 / a medida) | equipo | límite | true (D4) |
| usuarios | Usuarios (1 / 3 / a medida) | equipo | límite | false |
| mcp_publico | MCP público de cumplimiento | integraciones | Gratis | true (D-048, `/api/mcp`) |
| api_privada | API o MCP privado | integraciones | Empresa | false |
| encargos | Encargos, expedientes y persona de contacto | servicio | Gestión | true (D9) |
| declaraciones | Declaraciones con tu aprobación | servicio | Gestión | false |
| pagos | Instrucciones de pago y justificantes | servicio | Gestión | false |
| buzon | Cartas de la Administración | servicio | Gestión | false |

Reglas que comprueba `tests/unit/plan-matrix.test.ts`:
1. Sin marcas «Próximamente» (D-069): la matriz no enseña filas sin construir ni con texto de estado por fila. El estado de construcción (`built`) solo alimenta la puerta de lanzamiento (`npm run release:gate`, `src/content/feature-build.ts`): con la plataforma abierta, ninguna función anunciada puede estar sin construir.
2. En filas de software, la columna Gestión es igual a Control.
3. Cada `FeatureId` tiene su fila, y su primer plan con tic coincide con `FEATURE_MIN_PLAN`.
4. Ninguna fila ofrece intermediación IOSS ni representación de RAEE o pilas (guarda por expresión regular sobre id y texto).
5. Ningún importe de las filas de servicio sale de fuera de `fees.ts`/`prices.ts`.

---

## 4. Reutilización del motor de reglas

### 4.1 Flujo (determinista; `today` inyectado)
```
entities.country_of_establishment ──► establishment (ES | EU | GB | NON_EU)  [EU-27 en src/content/app/countries.ts]
entities.compliance_profile ──(answersInputFor("evaluador-obligaciones-ecommerce") sin establishment)──► Answers
Answers ──► evaluateAll()  [engine.ts · RULES_VERSION 2026.11-r2]                     ──► Finding[]
Finding[] ──► requirementsFromFindings()  [status.ts · STATUS_VERSION]                 ──► Requirement[]
Requirement[] + country_registrations + deadline_marks + documents + umbral OSS
           ──► countryStatuses()                                                       ──► CountryStatus[] (semáforo)
entidad + registros ──► calendarInputFor() ──► buildCalendar(año) [calendar.ts · CALENDAR_VERSION 2026.11-c3] ──► Deadline[]
oss_sales (+ sales_aggregates en Fase 2) ──► ossThreshold()                              ──► ThresholdStatus
```
Mercados del perfil fuera del catálogo: los países de registro que no están en `markets` se tratan como `OTHER_EU` en las reglas (hallazgos de nivel «revisión»). El estado por país muestra la unión de establecimiento, mercados, stock y países con registros. `NON_EU` aparece como «Fuera de la UE: no lo seguimos aquí».

### 4.2 Contrato de `src/rules/status.ts` (puro: sin React, Next ni E/S; prueba de grafo de imports)
```ts
export const STATUS_VERSION = "2026.12-s2";
export const STATUS_REVIEW_STATUS: "pending" | "approved" = "pending";   // como RULES_REVIEW_STATUS; no se muestra (D-005)
export type RegistrationKind = "vat" | "oss_union" | "oss_non_union" | "ioss" | "eori" | "epr" | "gpsr_rp";
export type EprStream = "packaging" | "weee" | "batteries" | "textiles" | "other";
export type Requirement = {
  findingId: string; level: Level; country: string | "EU" | "OTHER_EU";
  kind: RegistrationKind; stream?: EprStream; needsRepresentative?: boolean; service?: string; link?: string;
  notes?: ("ioss_intermediary_not_offered" | "epr_rep_not_offered_directly")[];
};
export type CountryLight = "green" | "amber" | "red" | "grey";
export type StatusReasonCode =
  | "missing_identified" | "missing_possible" | "pending_registration" | "registration_expired" | "representative_missing"
  | "document_expired" | "document_expiring" | "deadline_soon" | "deadline_unconfirmed"
  | "threshold_near" | "threshold_exceeded_without_oss" | "profile_incomplete";
export type StatusReason = { code: StatusReasonCode; ref?: string; severity: "red" | "amber" | "grey"; count?: number };
export type CountryStatus = { country: string; light: CountryLight; reasons: StatusReason[];
  requirements: { req: Requirement; registration?: RegistrationSnapshot; satisfied: boolean | "user_says_not_required";
                  via?: "entity_vat_number"; info?: "below_threshold" }[];
  nextDeadline?: Deadline; registrations: RegistrationSnapshot[]; tracked: boolean };
export type EntitySnapshot = { country_of_establishment: string; compliance_profile: unknown;
  intra_eu_operations: boolean | null; intrastat_obliged: boolean | null; vat_number?: string | null; created_at?: string | null };
export type Versions = { rules: string; status: string; calendar: string; vatRates?: string };
export function answersForEntity(e: EntitySnapshot): Answers | null;          // null = perfil incompleto
export function planForEntity(e: EntitySnapshot): StatusPlan;                 // requisitos y mercados; null = perfil incompleto
export function requirementsFromFindings(f: readonly Finding[], ctx: { establishmentCountry: string; markets: readonly string[] }): Requirement[];
export function findingItems(f: readonly Finding[]): FindingItem[];          // revisión, informativos y propuestas
export function countryStatuses(input: StatusInput): CountryStatus[];
export function statusesFromPlan(input: StatusInput, plan: StatusPlan): CountryStatus[];
export function calendarInputFor(e: EntitySnapshot, regs: readonly RegistrationSnapshot[]): CalendarInput;
export function personalCalendar(year: number, e: EntitySnapshot, regs, marks, today: string, lang?: Lang): PersonalDeadline[];
export function ossThreshold(input: ThresholdInput): ThresholdStatus;
export const versions: () => Versions;
```

Implementación (D2, 2026.12-s1):
- Ficheros en `src/rules/` (no en `src/content/app/`, porque son criterio y entran en la huella): `status.ts`, `status-text.ts` (textos visibles en inglés y español, D-066), `countries.ts` (UE-27, GB, CH, NO y los países de origen habituales de vendedores extranjeros, etiquetas fijas, D-025), `registrations.ts` (enumeraciones de la migración y etiquetas locales) y `today.ts` (`todayInMadrid(now)`, el único sitio que convierte un instante en el día de Madrid).
- `status.ts` es puro pero solo de servidor: arrastra el catálogo inglés de reglas y el esquema de las herramientas. La interfaz recibe el resultado.
- `ctx.markets` (mercados del perfil) hace falta para `ppwr-ar`, `weee` y `batt`, que se piden por mercado.
- El perfil solo cuenta como completo si trae todas las respuestas del evaluador integral (salvo `establishment`, que sale del país). No se rellenan huecos con los valores por defecto de la herramienta, que suponen stock en España.
- Filas `tracked: false`: países fuera de la UE y del Reino Unido (también el establecimiento de una empresa extranjera) y `NON_EU`. Van al final, en gris: «no lo seguimos aquí». Solo conservan el aviso de perfil incompleto (con una empresa de fuera de la UE sin mercados es la única fila) y la caducidad de documentos, que sí la colorean (un mandato o poder caducado, rojo). `EL` se normaliza a `GR`.
- **Para D4/D5, gris «Sin datos» con perfil completo:** una fila sin motivos ni requisitos cubiertos sale en gris con la píldora «Sin datos» aunque el perfil esté completo (p. ej. un país con solo requisitos informativos o sin ninguno cubierto). El texto «Sin datos» solo describe bien el perfil incompleto: D4/D5 deben decidir una etiqueta distinta para el gris con perfil completo (p. ej. «Nada que seguir aquí»); el estado devuelve `light: "grey"` en ambos casos y se distinguen por el motivo `profile_incomplete`.
- **Para D4/D5:** el atajo del NIF-IVA de la ficha no es solo español: una empresa establecida en un Estado de la UE con `vat_number` con el prefijo de su país (`EL` para Grecia) cubre el IVA de ese país sin fila de registro. Para España se mantiene la forma española, con prefijo `ES` opcional.
- **Para D4/D5:** una empresa establecida en España con `vat_number` de forma española (`isSpanishVatNumber`: prefijo `ES` opcional y NIF, NIE o NIF de persona jurídica, sin dígito de control) cuenta como «IVA español» aunque no tenga fila (ES, `vat`) (`via: "entity_vat_number"`). Solo sin fila: una fila (ES, `vat`) planificada, suspendida o dada de baja manda sobre la ficha. Al dar de alta la entidad, conviene proponer crear esa fila (concedida, sin fecha) para que el calendario y la ficha la vean; el estado no la crea.

### 4.3 Hallazgo → registro (criterio nuevo, versionado y pendiente de revisión)

| Hallazgo (`engine.ts`) | Requisito |
|---|---|
| `vat-{M}`, `vat-gb` | (M o GB, `vat`) con el nivel del hallazgo |
| `vat-es` | (ES, `vat`). Empresa establecida en España |
| `vat-other`, `pack-OTHER_EU` | Tarjeta «Otros países de la UE», nivel revisión |
| `oss` | (país de establecimiento, `oss_union`), con su nivel |
| `non-eu-seller` | Revisión sin registro concreto |
| `rep-es` | (ES, `vat`, `needsRepresentative`) |
| `ioss` | (establecimiento si es UE; si no, «Estado del intermediario», `ioss`) |
| `eori` | (establecimiento UE o ES, `eori`) y (GB, `eori`) |
| `pack-es`, `pack-de`, `pack-fr`, `pack-it`, `pack-nl`, `pack-{M}` | (M, `epr`, `packaging`) con etiqueta local (Registro de Productores, LUCID, IDU…) |
| `ppwr-ar` | Cada mercado UE extranjero: (M, `epr`, `packaging`, `needsRepresentative`), posible |
| `weee`, `batt` | Cada mercado UE: (M, `epr`, `weee` o `batteries`) |
| `textile` | (FR, `epr`, `textiles`) o revisión |
| `gpsr-operator` | (UE, `gpsr_rp`) |
| `stock-transfers` | Propone `intra_eu_operations = true` (sin registro) |
| `dac7`, `paneu`, `paneu-storage`, `efn`, `gpsr-listing`, `gpsr-manufacturer`, `ce-elec`, `toys`, `cosm`, `food`, `legal-shop`, `*-na` | Informativos: salen en el detalle del país y en Productos (Fase 2) con enlace a servicio |

Prueba de exhaustividad: todo id que emite `evaluateAll` y `evaluateAmazon` sobre `tests/unit/answers-matrix.ts` tiene que estar en la tabla. Así una regla nueva del motor no desaparece en silencio de la app.

### 4.4 Semáforo (por país)
- **Gris, «Sin datos»:** perfil incompleto.
- **Rojo, «Acción necesaria»:** un requisito de nivel `identified` sin registro, o con registro en estado planificado, suspendido o baja; un registro concedido con `valid_until` vencido (también en la fila del requisito cuando este es `EU` u `OTHER_EU` y el único candidato está vencido; un concedido vencido queda por detrás de uno solicitado o vigente); un requisito identificado que pide representante con el registro hecho y `representative = 'none'` (`representative_missing`); un mandato o poder de una representación caducado.
- **Ámbar, «Revisar»:**
  - un requisito identificado con registro solicitado o en trámite;
  - un requisito posible o de revisión sin registro (salvo la OSS posible con ventas por debajo del 80 % del umbral, ventas de este año que cuentan, el año anterior introducido y sin stock en otros Estados: queda como información, `info: "below_threshold"`);
  - un requisito posible que pide representante con el registro hecho y sin representante;
  - un plazo a 14 días o menos sin marcar;
  - un plazo pasado sin marcar, que se muestra como «Vencido sin confirmar»: la app no sabe si se presentó. Para el semáforo solo cuentan los vencidos desde el más tardío de (hoy − 365 días, `entities.created_at`), y salen en un único motivo por fila con `count` y el más reciente como `ref`;
  - un documento que caduca en 30 días o menos;
  - el umbral OSS al 80 % o más, o superado sin registro OSS.
- **Verde, «Sin pendientes según tus datos»:** nada de lo anterior y al menos un requisito cubierto. Un «No necesario» marcado por el cliente cuenta como cubierto, pero se ve como «Marcado por ti como no necesario».
- Siempre con texto e icono, nunca solo con color (WCAG).

### 4.5 Calendario personal
`calendarInputFor`:
- `esVatNonResident` = establecimiento distinto de ES y registro (ES, vat) concedido;
- `oss` = registro (ES, `oss_union` u `oss_non_union`) concedido;
- `ioss` = registro (ES, ioss) concedido;
- `intraEu` = `entities.intra_eu_operations` **y** IVA español;
- `intrastat` = `entities.intrastat_obliged` **y** IVA español.

Desviación aplicada en D2 (pendiente de revisión): el 349 e Intrastat españoles exigen IVA español (empresa establecida en España o registro (ES, `vat`) concedido). Una empresa alemana sin NIF-IVA español los presenta en Alemania, no aquí. Los periodos que terminaron antes de que aplicara el registro que los origina no salen. La OSS aplica desde el trimestre que contiene `granted_on` (se lee como fecha de efecto), sea o no su primer día. Es el lado seguro: por la regla general (art. 57 quinquies del Reglamento de Ejecución (UE) 282/2011) solo obligaría desde el trimestre siguiente, pero un plazo de más el cliente puede marcarlo «no aplica» y uno oculto no se ve; pendiente de confirmación jurídica (docs/LEGAL-REVIEW.md). El inicio anticipado no se modela.

Solo se calculan modelos españoles, porque `calendar.ts` calcula los de la AEAT. Para registros en otros países, la app dice «Plazos en <país>: los gestiona <quién>» y ofrece recordatorios propios. Para Fase 2 se propone `CALENDAR_VERSION` c4 con:
- OSS e IOSS en cualquier Estado de identificación (fecha armonizada en la UE);
- plazos EPR (declaración anual de envases en España; R23 es de un tercero, **a verificar** con el RD 1055/2022, art. 16, y con el MITECO).

Las claves de `Deadline.key` pasan a ser contrato: una prueba fija su formato. Plazos nacionales de empresas establecidas en España: **[Pregunta 10]**.

### 4.6 Umbral OSS (`ossThreshold`)
- Umbral de 10.000 € como constante con fuente, sumando año en curso y anterior, como el texto de `evaluateFiscal`. Fuentes: art. 59 quater de la Directiva 2006/112/CE y art. 73 LIVA; para empresas establecidas fuera de España se cita primero la Directiva. Las ventas excluidas (propio país, fuera de la UE) se informan por año.
- Solo para establecidos en la UE.
- Si hay stock en otro Estado de la UE, se avisa: «el umbral no se aplica si envías desde almacenes de otros países». **A verificar con el fiscalista.**
- Estados posibles: por debajo; cerca (80 % o más); superado este año («desde la venta que lo supera, IVA del país de destino»); superado el año anterior («IVA de destino desde el 1 de enero»); no aplica.
- No cuentan las ventas B2B, las de régimen de proveedor presunto (`collected_by='marketplace'`, Fase 2, **a verificar**) ni las ventas a su propio país.

### 4.7 Qué es «estimación, no declaración» (texto obligatorio y versiones visibles)
- Estado por país, obligaciones y ficha: «según los datos que has introducido».
- Calendario: «Último día orientativo», festivos autonómicos y regímenes no cubiertos.
- Contador OSS y estimación de IVA por país (Fase 2). Se suma el IVA que informa Amazon («IVA según tu informe de Amazon»). Solo se recalcula con `vatRates` (tipo general, `VAT_RATES_CHECKED`) si falta, y se dice.
- Ficha: «no es un certificado».
- Nada de lo anterior genera ni presenta una declaración. Lo único «presentado» son las filas de `filings` que marca el personal con justificante (Fase 2).
- La marca de revisión jurídica no se muestra (D-005); sí las versiones.

### 4.8 Estimación de IVA por país (VATEST, `src/rules/vat-estimate.ts`, módulo puro; la pantalla viene después del marco `/app/`)
`estimateVat({ today, establishmentCountry, aggregates, ossRegistered?, stockCountries?, reducedRates? })` → `VatEstimate`. Sin E/S ni reloj (`today` inyectado; un test fija que no alcanza React, Next, Supabase ni el servidor). `VAT_ESTIMATE_VERSION = "2026.12-v4"` (cualquier cambio de criterio la sube; `tests/unit/vat-estimate-fingerprint.test.ts` lo exige, también si cambian los tipos de `vat-rates.ts` o las constantes `OSS_*` de `status.ts`) y `VAT_ESTIMATE_REVIEW_STATUS = "pending"`. Siempre `estimate: true`, con `caveats` (códigos estables) y sus textos en inglés `VAT_ESTIMATE_TEXT_EN`; las demás lenguas llegan con la pantalla.

**Contrato de entrada para IMPORTS** (`SalesAggregate`, idéntico al de `src/lib/import/types.ts` de la rama IMPORTS; espejo en camelCase de `sales_aggregates` de §2.8): `period` (`AAAA-MM`), `arrivalCountry` (ISO-2 mayúsculas; `EL` vale como `GR`; `MC` cuenta como `FR`, la misma regla que `status.ts`, ahora en `countries.ts`), `departureCountry?`, `source` (`manual`, `csv_generic`, `amazon_vtr`, `shopify_orders`), `scheme?`, `customer?` (`b2c`, `b2b`, `unknown`), `supply?` (`goods`, `services`, `tbe_services`), `collectedBy?` (`seller`, `marketplace`, `unknown`), `netCents` (entero con signo, sin IVA, reembolsos en negativo), `vatCents?` (el IVA que informa la fuente), `currency?` (EUR por defecto), `goodsCategory?` (`^[a-z0-9_.-]{1,64}$`), `txCount?` (informativo, la estimación lo ignora). IMPORTS escribe `sales_aggregates` con esas columnas y la pantalla pasa las filas tal cual. **Diferencia a resolver al integrar:** el tipo de IMPORTS declara `supply` como `goods | services`; VATEST añade `tbe_services` (servicios electrónicos, de telecomunicaciones y de radiodifusión), que suman al umbral. Hay que añadir ese valor al tipo de IMPORTS y a la columna `supply` (§2.8). **Canarias, Ceuta y Melilla:** están fuera del territorio del IVA de la UE y llegan como `ES`; IMPORTS debe sacarlas de `ES` por código postal antes de escribir el agregado (VATEST solo avisa con `spain_special_territories`). Las filas de `oss_sales` se adaptan igual (`year`/`month` → `period`; `destination_country` → `arrivalCountry`; `net_amount_cents` → `netCents`, `customer: 'b2c'`). **Limitación:** una fila de `oss_sales` con `month = null` (total anual manual) no tiene periodo mensual y se descarta con el aviso `invalid_rows_ignored`; la pantalla debe pedir el desglose mensual o avisar.

**Qué hace, por orden**
1. Valida cada fila (periodo, países ISO, importes enteros seguros, enumeraciones) y descarta las no válidas y las de meses posteriores a `today`; ambas se cuentan y se avisan. Las filas en otra moneda se excluyen sin convertir y **no** cuentan como «año con datos» (`threshold_may_be_understated`).
2. Excluye, contando filas y céntimos por motivo (`excluded.*`): otra moneda, `stock_transfer`, `import` y las que salen de fuera de la UE hacia la UE (importación; IOSS ≤ 150 €), `export` y destinos fuera de la UE, proveedor presunto (`scheme = deemed_supplier` o `collectedBy = marketplace`), servicios que no son TBE y B2B transfronterizo. La B2B nacional (o a un país con venta local) sí lleva IVA y entra. Irlanda del Norte (`XI`) cuenta como UE para el umbral, como en `status.ts`, pero no tiene tipo en el repositorio.
3. Umbral de 10.000 € por año natural, solo para establecidos en la UE (art. 59 quater de la Directiva; art. 73 LIVA). Cuenta **el total** de las ventas de bienes a distancia a consumidores (salida dentro de la UE y llegada en otro Estado, **salga de donde salga**; sin país de salida, las que llegan a un Estado distinto del de establecimiento; la venta que sale de otro Estado hacia el propio país NO cuenta: art. 59 quater solo suma bienes enviados a un Estado distinto del de establecimiento), más los servicios TBE a consumidores de otros Estados de la UE (art. 59 quater cuenta bienes y TBE juntos; su IVA no se estima y se informa en `excluded.tbeServices`; los TBE a Irlanda del Norte no cuentan: el Marco de Windsor solo cubre bienes). No cuentan las ventas nacionales (salida = llegada = establecimiento), B2B, fuera de la UE, proveedor presunto ni las locales. Cuando alguna venta del año sale de otro Estado, el total sigue contando (y se arrastra al año siguiente como «superado» si pasa de 10.000 €), pero se desactiva el límite ese año con `applicable = false`: son dos interruptores distintos. Se supera con más de 10.000,00 € acumulados (estricto, como `ossThreshold`). **Si en un año alguna venta a distancia sale de un Estado distinto del de establecimiento, el límite no se aplica ese año** (art. 73.Uno LIVA, último párrafo: incluso si la salida es solo en parte): `ThresholdYear.applicable = false`, destino desde el mes 1 y `threshold_not_applicable_foreign_dispatch`. Salida por año: `crossBorderCents`, `crossedInMonth`, `previousYearExceeded` (`null` si no hay datos del año anterior: se supone no superado y se avisa) y `destinationFromMonth` (1 si se superó el año anterior, hay OSS o no se aplica el límite; si no, el mes del cruce). **El año en curso siempre figura**, aunque no tenga filas, para que el año anterior superado se refleje. `threshold.current.state` reutiliza `ThresholdState`, `OSS_THRESHOLD_CENTS` y `OSS_NEAR_PERCENT` de `status.ts`; un test comprueba que coincide con `ossThreshold` en los casos de cruce, cercanía y año anterior. En un año sin límite aplicable el estado es `not_applicable`, y `threshold.current.reason` dice por qué (`non_eu`: vendedor de fuera de la UE; `foreign_dispatch`: salida desde otro Estado; `null` en los demás estados). **La pantalla oculta `current.percent` cuando el motivo es `foreign_dispatch` y no puede reutilizar el mensaje `not_applicable` de `status-text.ts`**, que habla de empresas no establecidas en la UE, cuando el motivo es `foreign_dispatch`.
4. Régimen de cada venta de bienes: `domestic` (al país de establecimiento, tipo local), `local_stock` (venta local: salida = llegada; sin país de salida, `scheme = domestic` o stock declarado en `stockCountries` salvo que el `scheme` sea `intra_eu_b2c_distance`; IVA local desde el primer euro y fuera del umbral), `origin` (venta a distancia por debajo del umbral: IVA del país de establecimiento) y `destination` (desde `destinationFromMonth`, o siempre si el vendedor está fuera de la UE: IVA del país de destino). El mes del cruce se grava entero en destino porque el dato mensual no dice qué venta lo supera (`crossing_month_not_split`).
5. Tipo: el general de `vat-rates.ts` (los 27, `GR` y no `EL`). El reducido solo cuando la fila trae categoría Y el tipo está en la tabla `reducedRates` que pasa quien llama (o en `REDUCED_RATES`, **vacía**: no hay tipos reducidos contrastados en el repositorio y no se inventan). Categoría sin tipo conocido: tipo general y aviso `reduced_rate_unknown`.
6. IVA por línea (país de IVA, mes, régimen, tipo): el informado por la fuente si lo trae (`vat_reported_used`; si mezcla filas, suma el informado y calcula el resto) o `base × tipo`. Si el informado difiere más de un 0,5 % de la base de lo que daría el tipo del régimen aplicado (la fuente pudo cobrar con otro régimen), la línea queda marcada (`reportedVatMismatch`, aviso `reported_vat_differs_from_regime`). Redondeo: céntimos enteros, aritmética entera exacta, medio hacia arriba en valor absoluto. Los periodos (trimestre `2026-Q1`), los países y los totales suman líneas ya redondeadas.
7. Indicación de registro por año (`hints`): `below_threshold_origin_vat` (solo si ese año hay ventas a distancia), `oss_union_or_local_registration` (umbral superado o no aplicable: OSS de la Unión o registro en cada país), `oss_union_registered`, `local_registration_stock` (con los países de las ventas locales y de `stockCountries`) y, para vendedores de fuera de la UE, `non_eu_union_oss_or_local_registration` (OSS de la Unión para las ventas a distancia intracomunitarias, art. 369b de la Directiva; registro local para las ventas desde stock en la UE; IOSS solo para importaciones de hasta 150 €). `stockCountries` no válidos (no UE o en minúsculas) se ignoran con `invalid_stock_countries_ignored`.

**Más reglas.** La B2B local desde un país con stock se incluye con IVA local y el aviso `b2b_local_reverse_charge_possible` (en ES, FR, IT y NL puede proceder inversión del sujeto pasivo; en DE difiere). Vendedor de fuera de la UE con filas B2C de Amazon sin cobrador informado (las B2B no: art. 14a(2) cubre clientes no sujetos): van a `excluded.likelyDeemedSupplier` (proveedor presunto probable, art. 14a(2) de la Directiva), fuera del total, con `non_eu_marketplace_deemed_supplier_likely`; en un vendedor de la UE esas filas se incluyen y solo se avisa (`marketplace_deemed_supplier_unknown`, por si fueran importaciones de hasta 150 €). Servicios TBE de un vendedor de fuera de la UE: `tbe_services_not_estimated`, sin hablar del umbral. **Puntos ciegos de la comprobación del IVA informado** (`reportedVatMismatch`): no distingue el mismo tipo en otro país (21 % de NL frente a 21 % de ES) y una diferencia de medio punto (FI 25,5 % frente a 25 %) cae dentro de la tolerancia (0,5 % de la base más 1 céntimo).

**Antes de construir la pantalla (Fase 2):** VATEST y `ossThreshold` de `status.ts` calculan hoy el umbral por separado (VATEST con salidas, TBE y año anterior; `ossThreshold` con `oss_sales` y manual/CSV) y un test solo comprueba que el estado coincide en unos casos. Hay que extraer un único ayudante de umbral que compartan los dos, para que el contador de `/app/ventas/` y la estimación no puedan discrepar.

**Avisos fijos de la pantalla:** «estimación, no declaración» (`estimate_not_a_filing`), tipos pendientes de revisión mientras `VAT_RATES_REVIEW` sea `pending`, solo tipo general, exclusiones y proveedor presunto. El proveedor presunto (art. 14a de la Directiva 2006/112/CE) es obligatorio para las ventas B2C de bienes en la UE de vendedores de fuera de la UE y para importaciones de hasta 150 €; en Amazon con `collectedBy` desconocido la fila se incluye pero se avisa (en un vendedor de fuera de la UE, el aviso lo da por aplicable). El mercado declara el IVA de esas ventas, pero la entrega del vendedor al mercado puede tener que declararse.

**Preguntas abiertas para el fiscalista (no reabren decisiones; también en LEGAL-REVIEW):** (a) la versión que cada otro Estado miembro da a la regla del art. 73 LIVA (el límite no rige si la salida es de otro Estado): este módulo la aplica de forma uniforme a quien se establece en la UE; (b) reembolsos frente a superación: el cruce se fija con el acumulado mensual y no se deshace si un reembolso posterior lo baja de 10.000 €, mientras `ossThreshold` compara el total anual; (c) fecha de alta en el OSS: no se conoce y se aplica destino desde el mes 1; (d) venta B2B desde un país con stock: aquí se trata como nacional de ese país con IVA local; falta confirmar si procede inversión del sujeto pasivo; (e) Canarias, Ceuta y Melilla: llegan como `ES` y deben salir de `ES` por código postal en IMPORTS; (f) vendedor establecido en Irlanda del Norte (`XI`): no se trata como establecido en la UE; (g) proveedor presunto: qué debe declarar el vendedor por su entrega al mercado; (h) la venta que sale de otro Estado hacia el propio país (por ejemplo DE → ES para un vendedor español): aquí no suma al total pero desactiva el límite ese año; falta confirmar si lo desactiva; (i) las ventas con salida desde otro Estado cuentan en el total del año anterior (lectura aplicada: sí). Siguen abiertas las de la primera versión: el mes del cruce gravado entero en destino es prudente pero la norma dice destino desde la entrega que supera el umbral; ningún tipo reducido está verificado; los 27 tipos generales se compararon de memoria con `vat-rates.ts` (revisión `pending`, comprobada el 28/11/2026), **no** contra TEDB. Cerrada: el artículo del umbral en la LIVA es el 73 (no el 14, que regula las adquisiciones intracomunitarias).

**Pantalla `/app/iva/` (unidad VATEST-UI, 06/12/2026, rama `vatest-ui`, sin migraciones).** Pestaña «VAT by country / IVA por país» del grupo Cumplimiento (`nav-config.ts`). Función de plan `estimacion_iva` (Control, D3; no la hace cumplir la base de datos porque la pantalla no da de alta filas): `requireEntity("/app/iva/")` (sesión, 2FA, condiciones y empresa activa de la cookie verificada contra `entity_members`), `featureAccess(…, "estimacion_iva")` y, sin derecho, se pinta `VatUpsell` y se vuelve ANTES de leer ninguna venta. Es de solo lectura (sin acciones de servidor ni limitador de escritura; ver «Qué no hace»). Lee con la sesión de la persona, por `entity_id`: `oss_sales`, el registro OSS (`country_registrations`, kind `oss_union`) y el perfil de la empresa.
- **Fuente de datos (provisional hasta D7).** Hoy solo existe `oss_sales` (año, mes, país de destino, base sin IVA, origen manual o CSV). `src/lib/app/vat-input.ts` la pasa a `SalesAggregate` (bienes, B2C, sin país de salida) y `src/server/vat/core.ts` llama a `estimateVat`. Los totales anuales (`month` nulo) no entran: se cuentan y se avisa de que hay que dar el desglose mensual. Las filas ilegibles se cuentan y se descartan. Si el mismo mes y país tiene importes manuales y de archivo, se suman (como el contador del umbral) y se avisa. Cuando D7 traiga `sales_aggregates`, solo cambia `salesRows` y `aggregatesFromOssSales` en `src/server/vat/`.
- **Qué se le pasa al módulo.** `ossRegistered`: un registro `oss_union` en estado `granted` (los pendientes no cuentan) o lo que elija la persona con `?oss=yes|no` (`auto` por defecto). `stockCountries`: `stockMarkets` del perfil de cumplimiento, solo países de la UE distintos del de establecimiento (`OTHER_EU` no se puede convertir en un país); con el perfil incompleto, ninguno y un aviso. `?year=` (solo años con estimación en el módulo) y `?oss=` no se guardan.
- **Qué enseña.** Cifras (base, IVA estimado, países), «Por país del IVA» (los países cuyo IVA se aplica: el de destino o, con IVA de origen, el propio; base, régimen e IVA, con total y leyenda de los regímenes presentes), «Por trimestre» (totales por trimestre y una fila por trimestre, país y régimen con el tipo; en español `1T 2026`; solo las filas de Destino pueden ir en la declaración del OSS), umbral de 10.000 € del año elegido (del año en curso, además estado y barra con texto; con `reason = foreign_dispatch` ni porcentaje ni el mensaje de `status-text.ts`), indicaciones de registro (`hints`), lo que el módulo deja fuera (todos los años, solo si algo queda fuera), los avisos del módulo en inglés (`VAT_ESTIMATE_TEXT_EN`) y español (`vat-copy.ts`, tipado con `CaveatCode | HintCode`), `EstimateNote` y la versión `VAT_ESTIMATE_VERSION` con la fecha de los tipos. Los totales de un año suman las líneas ya redondeadas del módulo (`buildVatYearView`): la pantalla no calcula ningún IVA ni importa tipos (una prueba lo vigila).
- **Qué no hace.** No guarda nada ni presenta nada. No hay limitador porque no hay escritura ni coste fuera de lo que ya paga cualquier pestaña (una lectura acotada a 6.000 filas con la sesión de la persona); si algún día se añade una descarga o una acción, llevará `requireEntityAccessLimited`. El enlace a `/app/ventas/` (D7) solo se pinta con `SALES_ROUTE_READY`, como en Inicio: no se enlaza a una 404.
- **Pendiente.** El ayudante único de umbral que compartan `ossThreshold` y VATEST (arriba) NO se ha extraído: esta pantalla enseña el umbral de VATEST y `/app/ventas/` (D7) mostrará el de `ossThreshold`; con totales anuales, o con salidas desde otro Estado, pueden discrepar. `FEATURE_BUILT["control.vat-estimate"]` es `true` (la pantalla existe, con pruebas y E2E; los datos de archivos de Amazon y Shopify llegan con IMPORTS, `control.import`, que sigue en `false`).
- **Stock y umbral.** El módulo excluye de la cifra del umbral las ventas a un país donde hay stock (son locales); el contador de Ventas (`ossThreshold`, `status.ts`) no, así que con stock en un país de la UE las dos cifras pueden diferir y `VatThreshold` lo dice. `OTHER_EU` en `stockMarkets` no se puede convertir en un país: no entra en el cálculo y `VatDataNotes` lo avisa (con el matiz del art. 73 LIVA del módulo, `stock_in_other_state_threshold_nuance`). Caso anotado en LEGAL-REVIEW (VATEST, d).
- **Pruebas.** Unidad: `vat-ui-input` (parámetros, filas, estimación de un año con un vendedor alemán calculada a mano), `vat-ui-render` (textos en los dos idiomas, componentes), `vat-ui-guards` (plan antes de leer, solo lectura, sin clave de servicio, PremiumSelect, enlace a Ventas); E2E `tests/e2e/vatest.spec.ts` (Supabase simulado; servidor compilado con las funciones de Control en `true` y `BILLING_ENABLED=true`, clave de Stripe falsa: una sola compilación cubre plan Control y Gratis); capturas en `docs/screenshots/vatest/`.

---

### 4.9 Calendario implementado (D6, `/app/calendario/`)
- Datos: `calendar_bundle` (empresa, registros, marcas y plazos propios) alimenta `personalCalendar`; `src/server/calendar/items.ts` valida la salida con zod y mezcla plazos de modelo y propios en un único modelo con estado (`overdue`, `soon`, `upcoming`, `filed`, `not_applicable`, `done`). Los plazos vencidos hace más de `OVERDUE_LOOKBACK_DAYS` siguen apareciendo como «Vencido sin confirmar».
- Marcas: borrar y volver a insertar (no es atómico; el caso de error deja el plazo abierto). La clave se valida contra los plazos calculados. Los plazos propios admiten título recortado de 1 a 120 caracteres, fecha real entre 2020 y 2100 y país opcional.
- Recordatorios: temas de plazos de `deadline_alert_prefs` más «mis plazos propios», antelación elegible; guardar temas exige `avisos_correo` en servidor (Control); quitar todos los temas borra solo los de plazos.
- `.ics`: `GET /api/calendar/<secreto>.ics`, secreto de 256 bits en base64url mostrado una sola vez; solo se guarda el resumen sha256 (`calendar_feed_tokens`). Respuesta `text/calendar` con escape y plegado por octetos de RFC 5545, `noindex`, `Cache-Control: private, no-store`, `Referrer-Policy: no-referrer`; 404 idéntico para secreto desconocido, desactivado o mal formado. Límites: por resumen (120 descargas/h); por IP, 30 fallos/h con secretos bien formados y un cubo aparte de 30/h para los mal formados (no se bloquean entre sí); un cupo global de 600 búsquedas frías por minuto y por proceso, y como mucho 3 búsquedas frías en vuelo por IP (clave `ip ?? "no-ip"`, tomado antes de esperar a la base). Un enlace que la base reconoció se recuerda 7 días por proceso (solo decide si se consulta la base; el archivo nunca sale de la memoria). Sin IP identificable no hay cubo de fallos para las bien formadas. Sustituir o desactivar invalida el anterior. Cada evento lleva la nota de estimación y nunca asesoramiento.
- Interfaz: tarjeta con vista de lista o mes (tabla accesible, leyenda con texto y marcador único de hoy), filtro de país, «mostrar cerrados», acciones por plazo alineadas, y tres tarjetas de herramientas apiladas en UNA columna a todos los anchos (el contenido de cada una va en dos columnas desde 768 px: título a todo el ancho y Fecha y País en dos columnas; temas en dos columnas y «Cuántos días antes» con Guardar en una fila; botones del enlace en fila), con el mismo criterio de ancho del botón (`w-full md:w-auto`) y el enlace .ics en un textarea de solo lectura que ajusta el texto. La tarjeta huérfana de la lista ocupa las dos columnas pero con las acciones debajo y a la izquierda. Coral solo en «Añadir plazo». Bajo el calendario van las notas de D2 de §4.7 (último día orientativo, festivos autonómicos y regímenes no cubiertos, solo modelos españoles, nada se presenta) y, si las hay, el aviso de filas ilegibles con borrado de las propias.
- Robustez (auditoría de seguridad): `parseBundle` valida fila a fila y omite la mala (`rejected`), así que una fila corrupta no deja sin calendario, .ics ni avisos a toda la empresa; la base impide escribirlas (`custom_deadlines_title_plain`, `custom_deadlines_due_range`, `reg_date_range`, mismos criterios que el lector). Recordatorios: `deadline_reminder_sources` devuelve por destinatario las claves ya reservadas (`claimed`), la tarea reserva como mucho 25 avisos nuevos por persona y ejecución, para en `suppressed` y recorre las empresas desde un punto distinto cada día con vuelta; lo que no cabe se avisa en la siguiente ejecución. Los plazos propios en el correo llevan quién los añadió, con título, nombre y razón social neutralizados. Una marca puesta por el personal de ECC no se puede deshacer con la sesión y se dice.

### 4.9 Informes exportables (REPORTS, `/app/informes/`)

**Unidad REPORTS (06/12/2026, rama `worktree-agent-adcc8dd7f2c91c91f` sobre feat/plataforma c95f304, sin migraciones, sin integrar).** Función del plan Control (`control.reports`, clave de plan `ficha_exportable`, que ya existía en `FEATURE_MIN_PLAN` y en `app_private.feature_min_plan`: no se añade ninguna clave ni migración). Solo lectura: no guarda nada, así que no hay acciones de servidor, ni limitador de escritura, ni rol mínimo más allá de ser miembro (RLS decide qué lee cada uno; un `viewer` descarga).
- **Pantallas.** `/app/informes/` (entrada «Reports / Informes» en Cumplimiento): una tarjeta por informe, de la misma altura, con su número de filas y la descarga CSV (secundaria); el filtro de año (`PremiumSelect`, GET) solo cambia la estimación de IVA. Una sola acción principal: «Abrir la ficha imprimible». `/app/informes/ficha/`: todos los informes en una página, una sección por hoja al imprimir (`print:break-before-page`), sin el marco de la aplicación (el layout oculta menú, barra y selector con `print:hidden`) y con el botón de imprimir (`window.print()`, sirve también para «Guardar como PDF»). Sin derecho, las dos enseñan la oferta del plan (`ReportsUpsell`) y el servidor no lee nada.
- **Informes (siete).** `countries` (estado por país y requisitos cubiertos y abiertos), `registrations` (con número, fechas y quién lo lleva), `deadlines` (abiertos de los próximos doce meses y vencidos sin confirmar, incluidos los propios), `threshold` (ventas por país de destino y umbral de 10.000 €), `vat` (país × trimestre del año elegido, con total), `epr` (cantidades por país, flujo y año) y `gpsr` (recuentos por producto). Los tres de pago exigen además la función de su pantalla (`estimacion_iva`, `epr`, `productos`): el que el plan no incluya se omite y se avisa. Todos salen de los cargadores de las pantallas hermanas (`loadStatusView`, calendario, `loadVatView`, `loadEprView`, `loadProductsView`): ninguna consulta ni criterio nuevo; `src/server/reports/build.ts` solo proyecta lo que devuelven (`buildVatYearView`, `summariseEpr`, `gpsrChecklist`…) a una tabla genérica (`Report`) que alimenta la pantalla, la ficha y el CSV.
- **Qué entra y qué no.** Solo lo que la empresa introdujo y lo que los módulos derivan (países, registros con su número, plazos, importes por país, cantidades, nombre y SKU de producto). No salen correos ni nombres de personas, ni quién añadió un plazo propio, ni datos de facturación, ni las notas libres de registros y productos.
- **CSV.** `GET /app/informes/csv/?entity=<uuid>&report=<id>[&year=AAAA]` (`src/server/reports/csv-route.ts`, guarda con dependencias inyectadas). Orden: petición `Sec-Fetch-Site: cross-site` → 404; parámetros mal formados → 404; sesión verificada con 2FA y condiciones vigentes, limitador `report-export` (20 por minuto y titular, falla cerrado) y pertenencia a ESA empresa (`requireEntityAccessLimited`; la cookie de empresa no se usa) → 404 si no es miembro, 429 con `Retry-After` si se pasa el límite; plan (`ficha_exportable` y la función del informe) → 404; lectura con la sesión de la persona (RLS). Un fallo de lectura es un 500 sin detalle. Respuesta: adjunto, `text/csv; charset=utf-8`, UTF-8 con BOM, CRLF, `Cache-Control: private, no-store`, `nosniff`, `noindex`. Inglés: «,» y «.»; español: «;» y coma decimal. Las celdas de texto que empiezan por `= + - @` tabulador o retorno de carro (también tras espacios y tras un separador o salto interno) llevan una comilla simple delante; los números se escriben desde un `number` finito y no pasan por esa protección (un importe negativo sigue siendo un número). Al pie, tras una fila en blanco: título, empresa, fecha y los avisos de estimación del informe.
- **Avisos.** La ficha y la lista llevan la nota de estimación (`EstimateNote`, claves `status`/`sheet`/`noFiling`); el informe de IVA añade los avisos de `VAT_ESTIMATE_TEXT_EN`/español (primero «no es una declaración») y la versión de las reglas. Ningún texto dice que la empresa cumpla.
- **Descarga y precarga.** Los enlaces de descarga son `<a>` normales y no `next/link`: un `Link` precargaría la ruta y dispararía la descarga y el limitador sin que nadie pulse.
- **Pruebas.** Unidad: `reports-csv` (inyección de fórmulas, entrecomillado, BOM, formato por idioma, nombre de archivo), `reports-build` (ensamblado de los siete informes desde datos de ejemplo, en inglés y español), `reports-route` (orden de la guarda, 404/429/500, otra empresa, parámetros, plan), `reports-guards` (plan antes de leer, solo lectura, sin clave de servicio, ámbito del limitador, menú, impresión, una acción principal) y `app-nav` actualizada. E2E: `tests/e2e/informes.spec.ts` (simulado de Supabase, puertos 3720 y 54720), pendiente de ejecutar por quien integra.
- **Pendiente.** Revisión jurídica de los textos de `src/content/platform/reports-copy.ts` (LEGAL-REVIEW). Nada probado contra un Supabase real. Sin PDF generado en el servidor (la ficha se guarda como PDF desde el diálogo de impresión del navegador). La ficha no lleva la lista completa de plazos de otros países (el calendario solo calcula los modelos españoles).

## 5. Importación CSV

### 5.1 Común
- **Solo en el servidor**, en una ruta (`POST /api/app/ventas/importar/`, multipart), no en una acción de servidor, por el límite de 1 MB. Hay que excluirla del límite de 128 KB de `src/proxy.ts` (fichero compartido; se serializa con U3), como la subida de documentos.
- Orden de comprobaciones, como el upload de AFD: sesión y MFA (401) → mismo origen (403) → límite por usuario de 5 por minuto (429) → función del plan y cupo `importsPerMonth` (403 con mensaje) → **aviso de tratamiento aceptado en el servidor** (Fase 2, `profiles.sales_import_notice_accepted_at`) → tamaño (413) → lectura.
- **Lector:** el `parseCsv` de AFD (`lib/import/csv-parse.ts`: UTF-8 o Windows-1252, BOM, separador detectado, `neutraliseFormula`) sirve tal cual para el genérico (400 KB, 1.000 filas). En Fase 2 se amplía con una versión incremental por líneas sobre `ReadableStream`, de código propio y sin dependencia nueva.
- **Columnas por lista blanca, por nombre de cabecera.** Las demás celdas se descartan al leer: no se convierten en objetos, no se registran y no se guardan. Los errores citan fila y columna, **nunca el valor**.
- **No se guarda el archivo.** Se guarda su sha-256 (evita importar dos veces el mismo), el tamaño, los periodos, los recuentos y los motivos de descarte por código, y los **agregados mensuales**.
- **Sustitución por periodo:** una importación de la fuente S que cubre los meses M sustituye en una transacción los agregados de S en M, y las importaciones anteriores pasan a `superseded`. Los meses parciales (el primer o último día no aparecen en el archivo) se avisan y el usuario los confirma.
- **Atomicidad:** `sales_import_commit(p_entity, p_source, p_periods, p_rows jsonb, ...)` con service_role, bloqueo por entidad (una importación en curso por entidad), incremento de `usage_counters` y alta de `sales_imports` en la misma transacción.

Límites técnicos (en código, no por plan):

| | Genérico | Amazon / Shopify (Fase 2) |
|---|---|---|
| Tamaño del archivo | 400 KB | 30 MB **[Supuesto]** |
| Filas | 1.000 | 300.000 |
| Columnas | 60 | 150 |
| Tiempo | — | 20 s |
| Celda | 1.000 caracteres | 1.000 caracteres |

Si un informe real supera los límites, se pide dividirlo por mes. La memoria y el tiempo máximo de Hostinger **no están verificados**.

### 5.2 Genérico (Fase 1, Control)
Plantilla descargable con columnas `mes` (AAAA-MM) o `fecha` (dd/mm/aaaa), `pais_destino` (ISO-2), `base_imponible` (EUR, con coma o punto) y, opcionales, `tipo_cliente` (B2C/B2B) y `pais_origen`. Las filas B2B, las de destino igual al país de establecimiento y las que no están en EUR se descartan con motivo. El resultado se agrega a `oss_sales` con `source='csv_generic'`.

### 5.2 bis Implementado en D7 (`/app/ventas/`, rama `d7`)
- Lector: `src/lib/import/generic-sales.ts` (`readGenericSales`, cabeceras en inglés y en español de `GENERIC_HEADER_MAP`; lista blanca; solo EUR; B2B y destino propio descartados con motivo), `commit-rows.ts` (agregados → filas de `sales_import_commit`, suma por mes y país, suelo en cero) y `sales-template.ts` (solo la cabecera, sin filas de ejemplo; la española con `;` y BOM).
- Ruta `app/api/app/upload/ventas/route.ts` + `src/server/sales/upload.ts`: mismo origen → empresa y rol member+ de la URL (nunca la cookie) → límite por persona → plan (`csv_generico`, antes de leer el cuerpo) → ranuras (una por persona, tope global y por IP) → cuerpo en streaming con tope y plazo → aviso `notice=accepted` → lector con límites duros → meses a medias (409, reenvío con `confirmPartial=1`) → `sales_import_commit` con la clave de servicio (`src/server/sales/commit.ts`, único escritor). Errores de la base clasificados, nunca su texto.
- Entrada manual: acciones de servidor `sales-actions.ts` (`saveSale`, `deleteSale`, `deleteSalesImport`), con la sesión de la persona bajo RLS; el cliente no puede fabricar filas de archivo (políticas de `oss_sales`).
- Pantalla: contador (`ThresholdCard`, el mismo cálculo `ossThreshold` de Inicio), por país de destino, formulario e importación a la misma altura, entradas y importaciones paginadas de 10 en 10 y en tarjetas por debajo de 1280 px, viewer de solo lectura, empresas fuera de la UE sin contador, Gratis con mensaje de plan y enlace a `plansHref`.
- Pendiente para IMPORTS: tabla `sales_aggregates` (moneda e importe con signo), `sales_import_commit` v2 (fuentes `amazon_vtr` y `shopify_orders`), detección de formato, aceptación del aviso guardada con versión, y unir la lectura limitada del cuerpo de esta ruta con la de documentos (D8) en un módulo común.

### 5.3 Informe de transacciones de IVA de Amazon (Fase 2)
Nombres de columna **a verificar con un informe real del cliente**; Seller Central no es accesible sin cuenta.
- **Se leen:** `TRANSACTION_TYPE` (SALE, REFUND en negativo, FC_TRANSFER para stock; el resto se descarta con motivo), `TAX_CALCULATION_DATE` o `TRANSACTION_COMPLETE_DATE` (periodo), `SALE_DEPART_COUNTRY`, `SALE_ARRIVAL_COUNTRY`, `TAX_REPORTING_SCHEME`, `TAX_COLLECTION_RESPONSIBILITY`, `TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL`, `TOTAL_ACTIVITY_VALUE_VAT_AMT`, `TRANSACTION_CURRENCY_CODE`, `VAT_INV_CONVERTED_AMT` y `VAT_INV_CURRENCY_CODE` (conversión a EUR si la trae), `PRODUCT_TAX_CODE` (bien o servicio), `TRANSACTION_EVENT_ID` (solo en memoria, para quitar duplicados dentro del archivo), `BUYER_VAT_NUMBER` (**solo** para fijar `customer='b2b'`; el valor se descarta).
- **Nunca se leen ni se guardan:** `BUYER_NAME`, `ARRIVAL_ADDRESS`, `ARRIVAL_CITY`, `ARRIVAL_POST_CODE`, `INVOICE_URL`, `VAT_INV_NUMBER`, nombres de proveedor, descripciones ni ningún otro campo fuera de la lista.
- Las filas en moneda distinta del EUR y sin conversión se excluyen del umbral con aviso visible.

### 5.4 Pedidos de Shopify (Fase 2)
Exportación de pedidos; columnas **a verificar con una exportación real**. Una fila por línea, con los datos del pedido en la primera.
- **Se leen:** `Name` (en memoria, para agrupar), `Created at` o `Paid at`, `Financial Status`, `Cancelled at`, `Currency`, `Subtotal`, `Shipping`, `Taxes`, `Discount Amount`, `Refunded Amount`, `Shipping Country` (si falta, `Billing Country`), `Lineitem requires shipping` (bien o servicio).
- **Se preguntan una vez por entidad:** si los precios incluyen IVA (`entities.prices_include_vat`, Fase 2) y desde qué país se envía (por defecto, el de establecimiento).
- Sin número de IVA del comprador, `customer='unknown'`, que cuenta como B2C para el umbral (prudente) con aviso.
- **Se descartan siempre:** `Email`, `Billing Name`, `Shipping Name`, direcciones, teléfonos, `Notes`, `Note Attributes`, `Billing Company`, `Payment Reference`, `Device ID`, `Employee`, `Tags`.

### 5.4 bis Núcleo de lectura implementado (IMPORTS, `src/lib/import/`; sin subida ni escritura en base de datos todavía)
- `stream-csv.ts`: `streamCsv(input, opts)` → `AsyncGenerator<string[]>` (primer registro = cabecera). Entrada: texto, bytes, `ArrayBuffer`, `ReadableStream` o iterable asíncrono. BOM de UTF-8, UTF-16 con BOM, separador `,` `;` `\t` detectado en la primera línea, comillas con `""`, CRLF/LF/CR, líneas en blanco ignoradas. Límites aplicados **mientras se lee**: 30 MB, 300.000 filas de datos, 150 columnas, 1.000 caracteres por celda y 20 s (reloj inyectable); al saltar uno se lanza `ImportError` y se cancela el flujo. Memoria acotada por el trozo y la celda, no por el archivo. Windows-1252 se decodifica sin error (los bytes no UTF-8 pasan a U+FFFD, que solo afecta a columnas que no se leen).
- `values.ts`: importes a céntimos enteros sin coma flotante (`1234.56`, `1234,56`, `1,234.56`, `1.234,56`, espacios y apóstrofos de millar, `(12.50)`); **`1,234` y `1.234` se rechazan por ambiguos** (equivocarse por 1.000 es peor que descartar la fila). Fechas ISO o `x-y-aaaa` (orden decidido por archivo, ver más abajo), país ISO-2 (`EL`→`GR`, `UK`→`GB`) o nombre inglés, moneda ISO-4217.
- `amazon-vtr.ts` y `shopify-orders.ts`: un **mapa de cabeceras por fuente** (`AMAZON_HEADER_MAP`, `SHOPIFY_HEADER_MAP`, con `VERIFIED = false`) es la única lista de columnas que se leen; la cabecera se compara sin distinguir mayúsculas. `sales-import.ts` (`importSalesCsv`) detecta la fuente por sus cabeceras obligatorias; un archivo que no es de ninguna → `unknown_format`, reconocido pero incompleto → `missing_columns` (se nombran columnas propias, nunca las del archivo). Cada lector calcula el sha-256 y el tamaño al leer.
- Salida: `SalesAggregate[]` de `src/lib/import/types.ts`, **idéntico** al de `src/rules/vat-estimate.ts` (VATEST, §4.8): `period`, `arrivalCountry`, `departureCountry?`, `source`, `scheme?`, `customer?`, `supply?`, `collectedBy?`, `netCents` (con signo: reembolsos en negativo), `vatCents?`, `currency?`, `goodsCategory?`, `txCount?`. Un grupo por periodo, países, esquema, cliente, cobrador y moneda. Las divergencias con `sales_aggregates` (§2.8) que hay que cerrar en la migración `…130000_sales_aggregates`: columna `currency` (las filas en otra moneda se exportan y VATEST las excluye con aviso) y `net_cents` con signo.
- **Se lee (lista blanca)**
  - Amazon: `transaction_type` (`SALE`, `REFUND`; `FC_TRANSFER` sale con `scheme='stock_transfer'`; `RETURN` y el resto se descartan por `transaction_type_other`: hasta ver un informe real no se sabe si `RETURN` repite el `REFUND`, y restar dos veces dejaría las ventas por debajo de lo real), fecha (`tax_calculation_date`, si falta `transaction_complete_date`, si falta `transaction_depart_date`), `total_activity_value_amt_vat_excl`, `total_activity_value_vat_amt`, `transaction_currency_code`, `sale_arrival_country`/`arrival_country`, `sale_depart_country`/`departure_country`, `buyer_vat_number` (solo su presencia → `customer`), `tax_collection_responsibility` (→ `collectedBy`), `tax_reporting_scheme` (solo para detectar `DEEMED…`). `scheme` por geografía: llegada fuera de la UE `export`, salida fuera y llegada en la UE `import`, mismo país `domestic`, resto `intra_eu_b2b`/`intra_eu_b2c_distance`.
  - Shopify: `Name` (solo para reconocer el formato; el valor de una fila nunca se lee), `Financial Status`, `Paid at` o `Created at`, `Currency`, `Subtotal`, `Shipping`, `Taxes`, `Total`, `Refunded Amount`, `Canceled at`/`Cancelled at`, `Shipping Country` o `Billing Country`. Base = `Subtotal` + `Shipping` (menos `Taxes` con `pricesIncludeVat`). Una fila sin `Subtotal` es una línea adicional del pedido y se descarta (`line_item_row`); cancelados y no pagados se descartan; el reembolso se imputa al mes del pedido y se reparte en proporción (aviso `refund_month_approximate`). `customer='unknown'`, `collectedBy='seller'`.
- **Se descarta siempre, sin conservarlo ni en memoria más allá de la fila:** todo lo que no está arriba: nombres, direcciones, códigos postales, correos, teléfonos, `Notes`, `Note Attributes`, `Tags`, `Payment Reference`, `Employee`, `Discount Code`, líneas de producto, SKU, ASIN, descripciones, números de pedido o de evento, números de factura y URL, y el número de IVA del comprador. No se leen `supply` (`PRODUCT_TAX_CODE`, `Lineitem requires shipping`): son datos de línea, no de pedido, y marcar un pedido mixto como servicio lo excluiría de la estimación; VATEST usa bienes por defecto.
- Los descartes son recuentos por código (`skipped`), sin valores; los errores llevan texto fijo y código. La salida solo contiene enumeraciones, países, monedas y números validados, de modo que no puede llevar una fórmula de hoja de cálculo. Sin deduplicar pedidos dentro del archivo (exigiría conservar el número de pedido); el sha-256 evita importar dos veces el mismo archivo.
- **No verificado:** los nombres de columna de Amazon (solo la lista de la SP-API, sin valores de `transaction_type`, `tax_reporting_scheme` ni `tax_collection_responsibility`, ni formato de fechas) y de Shopify (tabla de la ayuda oficial; sin formato de países ni de fechas, ni si `Subtotal` descuenta ya los descuentos). Hacen falta los informes reales anonimizados del propietario.

**Endurecimiento tras la revisión de seguridad del núcleo de lectura**
- **Memoria:** todo lo que entra (un `Uint8Array` de 30 MB, el `File.stream()` de una petición o un `arrayBuffer()`) se trocea en porciones de 64 KB con `subarray` antes de decodificar o analizar; las filas se cuentan y el reloj se mira dentro del analizador, de modo que 30 MB de «1\n» acaban en `too_many_rows` tras leer unos 600 KB. El sha-256 no cambia.
- **Límites duros:** los límites solo se pueden bajar (`Math.min`); el reloj y los límites bajos son un parámetro de pruebas (`ImportTestHooks`) que no forma parte de `SalesImportOptions`. El plazo (20 s) es real: compite con cada lectura del flujo y un flujo parado acaba en `timeout`; `AbortSignal` acaba en `aborted`.
- **Cabecera:** la primera línea se recorre una sola vez (sin reescanear con cada porción) con las mismas reglas de comillas que el analizador; en un empate de separadores gana el tabulador, luego `;` y por último `,`. Un BOM de UTF-16 partido entre porciones se reconoce.
- **Topes de `sales_import_commit`** (prueba que lee la migración): años 2021–2099 (patrón de periodos `20[2-9][0-9]` y check de `oss_sales` desde 2021), 36 periodos y 2.000 grupos por llamada (`too_many_groups` / `too_many_periods`; el de periodos también se corta al leer, a las 1.116 fechas distintas). **Pendiente para la migración `…130000_sales_aggregates`:** `net_cents` con signo (hoy `net_amount_cents >= 0` en `oss_sales`) y la columna `currency`.
- **Fechas no ISO:** `dd-mm-aaaa` frente a `mm-dd-aaaa` se decide **por archivo**: algún primer número mayor que 12 indica día primero; algún segundo, mes primero; pruebas contradictorias, o ninguna con fechas de números distintos, dan `date_format_ambiguous` (se pide exportar en ISO). Las fechas ISO no dudan. Una fecha que no existe con el orden elegido (31-02) se descuenta como `bad_date`.
- **Meses parciales (§5.1):** el primer mes del archivo si el primer día visto no es el 1, y el último si el último día visto no es el último del mes; `partialPeriods` y el aviso `partial_period` para que la interfaz pida confirmación.
- **Importes:** los espacios, espacios duros y apóstrofos de millares solo valen en grupos exactos de tres y en la parte entera (`12 50`, `1 2,5`, `1 234 5`, `12'5` y `(-12.50)` se rechazan). Amazon: si el IVA y la base tienen signos contrarios la fila es `bad_amount` (no se fuerza el signo del IVA); un reembolso o devolución siempre resta. Shopify: un reembolso, IVA, envío, subtotal o total negativos son `bad_amount`.
- **Códigos:** el país debe ser un ISO 3166-1 alfa-2 asignado (más `XI`) y la moneda una de la lista ISO 4217 en uso; otro valor descarta la fila (`bad_country`, `bad_currency`). `SalesSupply` admite `tbe_services` como en VATEST.

### 5.4 ter Importación de Amazon y Shopify en `/app/ventas/` (unidad IMPORT-UI, 06/12/2026, rama `worktree-agent-ae0e0628687845d8b`, sin integrar)
- **Un solo flujo, no uno paralelo.** La tarjeta «Importar ventas desde un archivo» de D7 pasa a ofrecer tres fuentes (botones de opción): CSV genérico, «Amazon VAT Transactions Report» (informe de transacciones de IVA de Amazon) y «Shopify orders export» (exportación de pedidos). La ruta es la misma, `POST /api/app/upload/ventas/?entity=<uuid>&source=<csv_generic|amazon_vtr|shopify_orders>&mode=<save|preview>`: sin `source` es el CSV genérico y sin `mode` guarda, así que nada de D7 cambia. No hay ruta nueva: la prueba que recorre los `route.ts` de `api/app/upload/`, el matcher del proxy y los ámbitos del limitador siguen igual. Fuente y modo salen de la dirección y no del cuerpo para que el plan y el tope de tamaño se apliquen antes de leer un solo byte.
- **Dos pasos solo en Amazon y Shopify.** `mode=preview` hace la misma guarda (origen, sesión con 2FA y condiciones, limitador por titular, pertenencia con rol member o superior, función del plan, subidas simultáneas, lectura con tope y plazo, aviso de encargado) y la misma lectura, pero NO escribe y no pide el escritor de servicio. Devuelve recuentos, importes y códigos: filas leídas y contadas, descartes por motivo, meses parciales y totales por país y por mes de lo que quedaría en el contador. El archivo se queda en el navegador; si la persona confirma, se reenvía con `mode=save` (el servidor vuelve a leerlo y comprobarlo todo: el resumen del navegador no es de fiar). El CSV genérico se guarda en un paso, como en D7 (la plantilla ya viene en el formato final). Si el archivo deja un mes a medias, la vista previa lo enseña y el botón pasa a «Guardar de todos modos»; el servidor sigue respondiendo 409 `partial_period` al guardar sin confirmar.
- **Mismo modelo que D7, sin migración de tablas (D-076).** `toCommitPayload(read, { ownCountry })` (`src/lib/import/commit-rows.ts`) reduce el agregado del lector a un importe no negativo en euros por año, mes y país de destino (`oss_sales`), sumando ventas y restando devoluciones y con el mismo suelo en cero. De Amazon y Shopify se dejan fuera, contando las FILAS por motivo (`sales_imports.skipped`): otra moneda (`currency_not_eur`), venta con número de IVA del comprador (`b2b_excluded`), destino igual al país de establecimiento (`own_country`), proveedor presunto (`deemed_supplier`) y lo que no es venta a distancia entre Estados (`not_distance_sale`: nacional, exportación, importación, traspaso entre almacenes propios). Los dos motivos nuevos son exclusiones deliberadas y no entran en el aviso permanente «lo que no se cuenta». Shopify no distingue B2B: se avisa (`b2b_unknown`) y la ayuda dice que hay que quitar antes esos pedidos. La opción «los precios incluyen IVA» (`pricesIncludeVat`, solo Shopify) resta el IVA del archivo.
- **Migración `20261207195000_sales_import_sources.sql`** (con reversión en `supabase/rollback/`): `oss_sales.source` admite `amazon_vtr` y `shopify_orders` (la unicidad y el reemplazo por periodo son POR FUENTE: un informe de Amazon no borra un CSV genérico ni un archivo de Shopify; manual y archivos se suman y el contador ya avisa con `manual_and_csv_same_period`) y `sales_import_commit` admite las tres fuentes con la función de pago de cada una (`csv_generico` o `csv_marketplaces`, la clave que ya creó D3 y que `plan_allows` y la guarda `sales_imports_plan_guard` ya vigilaban). Misma firma, propietario y GRANT (solo `service_role`). `sales_aggregates` (moneda, importe con signo, esquema y país de salida) sigue pendiente: VATEST-UI sigue leyendo `oss_sales` como B2C y bienes sin país de salida, y por eso la estimación de IVA con datos de Amazon queda más gruesa que la del lector.
- **Plan.** `csv_generico` y `csv_marketplaces` son claves distintas, las dos de Control: la ruta comprueba la de la fuente elegida ANTES de leer el cuerpo (402 `plan_limit` o `plan_limit_marketplaces`) y la base la vuelve a exigir; la dependencia `marketplacesAllowed` de `handleSalesUpload` cierra por omisión (sin ella, esas fuentes se rechazan). La pantalla enseña las tres fuentes siempre; una fuente que el plan no incluye muestra el aviso de plan con el enlace a los planes en lugar del formulario, y sin ninguna abierta se ve el aviso de siempre. `FEATURE_BUILT["control.import"]` pasa a `true`.
- **Topes.** Amazon y Shopify: 20 MB y 100.000 filas (`MARKETPLACE_SALES_LIMITS`, por debajo de los 30 MB y 300.000 del lector); CSV genérico: 5 MB y 50.000. Un informe mayor se exporta por trimestre o mes. El mismo reparto de memoria de D7 (una persona, dos por IP, tres en el proceso; lectura por porciones de 64 KB que ceden el bucle). Como cada importación son ahora dos envíos, el limitador por titular sube de 5 a 10 por minuto (`allowSalesUpload`, mismo ámbito `sales-upload:`).
- **Privacidad.** Los lectores solo leen las columnas de su lista blanca; nombre, dirección, correo, teléfono, número de pedido y número de IVA del comprador no se leen (el número de IVA solo decide `b2b` y se descarta en la misma fila). Pruebas con fixtures sintéticos con prefijo `FAKEPII_` comprueban que no aparece ni en la carga útil de la base, ni en la vista previa, ni en la respuesta, ni en la pantalla. Aviso de encargado propio de Amazon y Shopify (sus informes traen datos de compradores): se exige `notice=accepted` en el servidor en cada envío.
- **Textos de ayuda.** Qué informe descargar y de dónde se dice en genérico (el nombre del informe, sin rutas de menú inventadas): las columnas y menús de Seller Central y del panel de Shopify no están verificados con un informe real, igual que los lectores (`AMAZON_VERIFIED` y `SHOPIFY_VERIFIED` siguen en `false`). Hacen falta informes reales anonimizados para cerrarlo.
- **Pruebas.** `tests/unit/import-marketplace-commit.test.ts` (del lector al modelo con fixtures de Amazon y Shopify), `sales-upload-sources.test.ts` (fuente y modo, plan, archivos que no son lo elegido, topes, sin datos personales), `sales-import-sources-migration.test.ts` (PGlite: tres fuentes, reemplazo por fuente, plan en la base, RLS), `sales-uploader-sources.test.ts` (tarjeta); E2E en `tests/e2e/sales.spec.ts` (Amazon, Shopify, error, ruta y plan, acabado visual y axe a seis anchos en los dos idiomas; no ejecutado en esta rama, lo corre el coordinador).
- **Revisión de seguridad (07/12/2026).** (H1) Antes de `formData()` se cuentan las partes del multipart con `tooManyParts` (`src/lib/http/multipart-guard.ts`, la misma guarda que la subida de documentos de D8): más de 4 partes (file, notice, confirmPartial, pricesIncludeVat) o un `boundary` ilegible dan 422 `bad_input` sin analizar el cuerpo. (M1) Si el informe de Amazon trae filas con salida desde un Estado de la UE distinto del de establecimiento, `toCommitPayload` las cuenta y devuelve `notes.departure_other_eu`; el escritor lo guarda en `sales_imports.skipped` (mismo jsonb de recuentos, `parseSkipped` lo ignora y `parseImportNotes` lo lee) y se avisa en la vista previa, en `/app/ventas/` y en `/app/iva/` con el matiz del art. 73 LIVA. (M2) `RETURN` no se lee. (L2) Orden de exclusiones: empresa, propio país, proveedor presunto (esquema o IVA cobrado por el mercado), no venta a distancia y, al final, moneda. (L4) En Amazon, `notes.collection_unknown` cuenta las filas guardadas sin saber quién cobra el IVA; si ninguna importación vigente lo tiene, `/app/iva/` pasa `collectedBy: seller` a la estimación. (L6) La huella del archivo incluye `pricesIncludeVat`.

### 5.5 Privacidad
- ECC trata datos de los clientes finales del vendedor como **encargado del tratamiento** (art. 28 RGPD). Antes de abrir Fase 2 hace falta la cláusula de encargo en las condiciones de la plataforma y el aviso aceptado en el servidor (COMPETITIVE-FEATURES §4.2, «fuera del código»).
- Minimización: lista blanca y agregados mensuales, sin datos del comprador ni el archivo.
- Las pruebas usan **fixtures sintéticos**, sin datos reales.

---

## 6. Límites legales en la interfaz y reglas de redacción

| Límite | Fuente | Dónde se hace cumplir |
|---|---|---|
| Pagar no activa el servicio: «Sujeto a la aceptación del encargo. Si no lo aceptamos, te devolvemos el importe íntegro.» Se ve en el botón, en Checkout (descripción del Price), en la página de vuelta y en el correo. | D-045 | Texto. `service_payments.acceptance`. Pagado solo por webhook firmado. `sp_declined_means_refund`. |
| Encargo activo solo con conflicto revisado, KYC, hoja de encargo firmada y aceptación del personal. Las representaciones exigen además mandato y capacidad confirmada (seguro). | LM §2, §3.1; D-023, D-035 | `eng_acceptance`, disparador y `provider_capabilities`. |
| «Presenta ECC» solo en modelos españoles directos (035/369, 036, 303, 349, 390, Intrastat). Fuera de España, «Mediante colaborador: <nombre>». | COMPETITIVE-FEATURES §4.4 | `reg_ecc_direct_only_es`, `reg_named`, `check` de `filings` (Fase 2). |
| Pagos: solo instrucciones y justificante. ECC no cobra ni adelanta el IVA del cliente: «Pagas tú directamente a la Administración». | LM 1b | No hay columnas para ello (Fase 2). Texto. |
| No se ofrece intermediación IOSS: «Normalmente necesitarás un intermediario establecido en la UE; nosotros no actuamos como tal». Sin colaborador confirmado, no se promete ponerle en contacto con uno. El alta en IOSS por Checkout solo para entidades establecidas en ES o la UE. | D-029, LM 3b | `reg_no_ioss_intermediary`, alcance ausente y elegibilidad en el catálogo de cobro. |
| RAEE y pilas: inscripción como gestión solo para entidades españolas. La representación autorizada «hoy no la ofrecemos directamente». | LM 5-6, D-048 | `reg_no_direct_weee_batt_rep`, alcance ausente y elegibilidad. |
| GPSR: la app nunca dice que un producto «es conforme». ECC no figura como persona responsable antes del mandato y el seguro: «Nuestro nombre solo puede figurar en tus productos tras firmar el mandato». | LM 7-8 | `check` de estados de `products` (Fase 2), capacidad y prueba de textos (lista de palabras prohibidas: «conforme», «certificado», «homologado», «cumples»). |
| Representaciones: «Se acepta tras estudiar el caso y con mandato escrito». | D-023 | Texto. Sin Checkout para artículos que exigen capacidad mientras no esté confirmada. |
| Importes solo de `fees.ts`/`prices.ts`, «sin IVA, sin tasas, contribuciones a SCRAP ni costes de terceros». | D-037, D-040, D-047 | Catálogo de cobro que referencia `(slug, índice)` y prueba de importe y de «precio cerrado». |
| Toda estimación lleva «orientativa» y versiones, sin marca de revisión. | §4.7, D-005 | Componente `<EstimateNote versions>` obligatorio, con prueba. |
| No subir documentos de identidad ni datos de clientes finales. | Minimización RGPD | Texto. Sin categoría `kyc`. Lista blanca CSV. |
| No inventar clientes, testimonios, cifras ni credenciales. La credencial del contacto solo si `staff.verified_credentials` existe. | CLAUDE.md | Texto y RPC `entity_contacts`. |
| Español de España, natural y sin muletillas. Plataforma solo en español en Fase 1. | CLAUDE.md, PLATFORM-PORT | Revisión lingüística en D12. **[Pregunta 9]** |
| Sin venta cruzada a AFD dentro de `/app/`. | D-044 («tres puntos y ninguno más») | **[Pregunta 11]** |

**Catálogo de cobro (D9):** `src/content/checkout.ts` lista artículos `{ id, slug, index, label, eligibleEstablishments?, requiresCapability? }`. Un artículo es de precio cerrado si su `Fee` cumple `fee !== null && !fee.to && !fee.startingAt && (unit === "once" || unit === "each")`.

Candidatos, todos de `prices.ts` o `fees.ts`:

| Artículo | Importe | Condición |
|---|---|---|
| Alta OSS | 150 € | — |
| Alta IOSS | 210 € | Solo ES o UE |
| Alta ROI | 110 € | — |
| EORI | 75 € | — |
| Registro de envases | 230 € | — |
| Declaración de envases | 180 € | — |
| RII-AEE | 240 € | Solo ES |
| Pilas | 240 € | Solo ES |
| Textil | 240 € | — |
| LUCID | 180 € | **[Pregunta 12]** |
| Consulta jurídica | 110 € | — |
| Diagnóstico de IVA | 230 € | — |
| Primera revisión de inspección | 230 € | — |
| Alta de la representación EPR | 230 € | Exige capacidad |

Los rangos y los «desde» van siempre por presupuesto.

---

## 7. Unidades de implementación de la Fase 1

Dependencias externas: **U2** cimientos, **U4** acceso e incorporación, **U6** shell `/app/`, **U7** cobro (plan_config, user_plan_overrides, billing_config, webhook), **U8** superadmin, **U3** proxy, **U5** correo. Cuellos compartidos que se serializan: `supabase/migrations/*`, `src/proxy.ts`, `nav-config.ts` (una línea por unidad, la integra `code-integrator`) y el despachador del webhook de U7.

| Unidad | Qué | Depende de | Lote |
|---|---|---|---|
| D1 | Migración de dominio Fase 1 y pruebas RLS | U2 | 1 |
| D2 | `src/rules/status.ts` y catálogos puros | — | 1 |
| D3 | Derechos y matriz de ECC (TS y SQL) | U7, D1 | 2 |
| D4 | Entidad activa, alta de empresa y Empresas | D1, U4, U6 | 2 |
| D5 | Inicio, Países y registros y ficha | D2, D4 (D3 para el bloqueo; con el cobro apagado está todo abierto) | 3 |
| D6 | Calendario personal | D2, D4 | 3 |
| D7 | Ventas y umbrales (manual y CSV genérico) | D2, D4 (D3) | 3 |
| D8 | Documentos con caducidad | D1, D4, U3 (proxy) | 4 |
| D9 | Servicios, encargos y cobro de precio cerrado | D1, D4, U7 (webhook), U8 | 4 |
| D11 | Backoffice de dominio | D1, U8 | 4 |
| D10 | Avisos por correo (opcional en Fase 1) | D6, D8, U5 | 5 |
| D12 | E2E, axe, auditorías de seguridad y privacidad, revisión lingüística | todo | 6 |

Concurrencia: como mucho 3 escritores a la vez. En el lote 1, D1 y D2 pueden ir en paralelo con las unidades U que estén en marcha. Las migraciones de D1 y D3 son de un solo escritor cada vez.

**D1 · Migración de dominio**
- Ficheros: `supabase/migrations/<ts>_app_domain.sql`, `supabase/rollback/<ts>_app_domain.down.sql`, `tests/unit/app-domain-rls.test.ts`, `tests/unit/app-domain-migration.test.ts`, y la ampliación de `OWNED` y `SERVER_ONLY` en `rls-isolation.test.ts`.
- Aceptación:
  - todas las tablas de §2.3 y los cambios de §2.4, con RLS, `mfa_required`, GRANT por columna y `check` legales;
  - bucket y políticas de storage;
  - topes duros;
  - no referencia objetos de U7.
- Pruebas (PGlite):
  - B no lee ni escribe nada de la entidad de A, con aal1 y aal2; el anónimo no ve nada;
  - el profesional solo entra con un expediente abierto asignado a la entidad;
  - el cliente no puede poner `managed_by='ecc'` ni editar filas gestionadas por ECC;
  - `ioss` + `representative='ecc'` falla, igual que `weee`/`batteries` + `ecc`, `ecc` fuera de ES y un colaborador sin nombre;
  - un encargo no pasa a `active` sin sus requisitos, ni una representación sin capacidad;
  - `create_entity` crea el owner y exige privacidad y MFA;
  - con MFA verificado y aal1, todo queda denegado;
  - la reversión deja el esquema de U2 intacto.

**D2 · Reglas de estado (puras)**
- Ficheros: `src/rules/status.ts`, `src/rules/status-text.ts`, `src/rules/registrations.ts` (etiquetas locales por país, tipo y flujo), `src/rules/countries.ts` (etiquetas fijas en inglés y español, sin `Intl.DisplayNames`, D-025), `src/rules/today.ts`, `tests/unit/status*.test.ts` y entrada en docs/LEGAL-REVIEW.md. Se movieron de `src/content/app/` a `src/rules/` porque son criterio versionado (ver §4.2).
- Aceptación: §4 completo; sin E/S; `today` inyectado.
- Pruebas:
  - exhaustividad de ids sobre `answerMatrix`;
  - casos guía del semáforo (rojo, ámbar, verde, gris);
  - `calendarInputFor`;
  - umbral (por debajo, cerca, superado este año, superado el anterior, no aplica, stock fuera);
  - formato de `Deadline.key`;
  - grafo de imports;
  - `STATUS_VERSION` exportada en el pie.

**D3 · Derechos y matriz**
- Ficheros: planes de ECC (fichero de U7), `src/server/billing/{features,entitlements,limits}.ts`, `src/content/plan-matrix.ts`, migración `<ts>_app_entitlements.sql` (`account_plan`, `account_limits`, `entity_entitlements`, disparadores de límites).
- Aceptación: §3.
- Pruebas:
  - paridad TS ↔ SQL de límites y plan efectivo sobre una matriz de casos (suscripción, excepción, encargo, caducidad, estado `past_due`);
  - un miembro obtiene el plan del propietario;
  - un encargo `ended` ya no sube el plan;
  - cinco reglas de la matriz (§3.5);
  - con `BILLING_ENABLED` apagado, todo abierto.
- Si U7 aún no ha empezado, esta sección es su especificación y D3 desaparece.

**D4 · Entidad activa y alta**
- Ficheros: `src/server/app/entity.ts` (`requireEntity(next)`, `listMyEntities`, `setActiveEntity`), `/app/bienvenida/`, `/app/ajustes/empresa/` y `/app/equipo/`.
- Aceptación:
  - sin entidad, se redirige al alta;
  - la cookie se valida contra la pertenencia y un id ajeno da 404;
  - toda acción de servidor recibe `entityId` y lo vuelve a comprobar;
  - el perfil reutiliza los pasos del evaluador y su esquema (`answersInputFor`);
  - `establishment` se deriva del país.
- Pruebas: unitarias de `requireEntity` con `fake-supabase.ts`; prueba de «mutación con cookie de otra entidad rechazada»; E2E de alta, Inicio y cambio de entidad.

**D5 · Inicio, Países y ficha**
- Aceptación: pantallas de §1.2. Las filas de ECC son de solo lectura. La ficha bloqueada para Gratis cuando el cobro está activo. Texto de §6.
- Pruebas: componentes con datos fijos; axe en `/app/` y `/app/paises/`; E2E «añadir registro prerrellenado → semáforo cambia» y «ficha imprimible con versiones».

**D6 · Calendario**
- Aceptación: marcas por entidad que solo puede tocar quien tiene permiso; .ics de descarga (sin URL de suscripción con token en Fase 1); recordatorios propios.
- Pruebas: unitarias de agrupación y estado; PGlite de marcas del personal no editables; E2E de marcar y desmarcar.

**D7 · Ventas y umbrales**
- Aceptación: alta manual, CSV genérico con plantilla, sustitución por periodo, cupo mensual y mensajes de `planLimitMessage`.
- Pruebas:
  - lector con fixtures sintéticos (comas, Windows-1252, fórmulas, B2B, destino propio, moneda);
  - `sales_import_commit` atómico y sin doble importación (sha);
  - un borrado no devuelve cupo;
  - E2E de importar y ver el contador.

**D8 · Documentos**
- Aceptación:
  - ruta de subida con el orden de AFD sin OCR (bytes reales, PDF sin contenido activo, duplicado por sha);
  - ruta de borrado que respeta `evidence` y lo subido por ECC;
  - descarga solo con acceso;
  - avisos de caducidad.
- Pruebas: unitarias de la ruta con dependencias inyectadas (`UploadDeps`); PGlite de storage (otra entidad no lee, nadie inserta desde el cliente); E2E de subir, editar la caducidad y ver el aviso en Inicio.

**D9 · Servicios y cobro**
- Aceptación:
  - catálogo de precio cerrado (§6);
  - `service_payments` en estado pendiente antes de Checkout, con `metadata.service_payment_id`;
  - webhook `checkout.session.completed` (modo pago) que comprueba importe y moneda y marca pagado de forma idempotente con el registro de U2;
  - la página de vuelta no escribe nada;
  - la decisión de aceptar o devolver la toma el admin (D11) y el reembolso se confirma con `charge.refunded`;
  - encargos de solo lectura; expedientes con el RPC nuevo; contacto con `entity_contacts`.
- Pruebas: unitarias del catálogo (importe igual al de `fees.ts`/`prices.ts`, solo precio cerrado, elegibilidad); webhook con eventos firmados de prueba (pagado, repetido, importe distinto); PGlite de `sp_*`; E2E con Stripe simulado.
- El cobro real queda bloqueado por la **[Pregunta 4]**.

**D10 · Avisos por correo (opcional)**
- Aceptación: ruta de tarea programada con `Authorization: Bearer <CRON_SECRET>` (patrón de AFD); un correo por plazo y antelación con `email_log_claim` y clave `deadline:<entidad>:<clave>:<días>`; plantillas de U5; preferencias en Ajustes.
- Pruebas: unitarias de selección (`dueAlerts` de AFD adaptado al prefijo) e idempotencia.
- **No verificado:** que Hostinger tenga planificador de tareas.

**D11 · Backoffice de dominio**
- Aceptación: entidades, registros gestionados por ECC, ciclo del encargo con sus requisitos, capacidades (solo admin), pagos con aceptación y reembolso. Todo con service_role y auditado.
- Pruebas: PGlite de las funciones admin (rechazan a quien no es admin, auditan en la misma transacción, no saltan los `check`).

**D12 · Cierre**
- E2E completos con `CHROME_PATH` (L-12), axe WCAG 2.2 AA en todas las pantallas nuevas, auditoría de seguridad (RLS, rutas de subida e importación, webhook), auditoría de privacidad (CSV y documentos), revisión lingüística, y actualizar PROGRESS, CHANGELOG y DECISIONS.
- Entorno de E2E con Supabase: proyecto de pruebas o local, a definir con U11 (**no verificado**).

Antes de cada commit: `npm run typecheck && npm test && npm run build`, y E2E si se tocan formularios (CLAUDE.md).

---

## 8. Supuestos y preguntas para el propietario
1. **[Pregunta]** ¿Se vende Control (29 €/mes, D-070) al cerrar la Fase 1? Con D5, D7 y D10 tendría ficha, CSV genérico, avisos por correo y 2 empresas. Resuelta por D-069: no hay «Próximamente»; no se abre la plataforma ni el Checkout de Control hasta que todo lo anunciado esté construido (la puerta de lanzamiento lo comprueba).
2. **[Pregunta]** CSV genérico para el contador: ¿Control (propuesta) o Gratis?
3. **[Pregunta]** ¿El cobro de servicios exige cuenta? Propuesta: sí, desde `/app/servicios/`; las páginas públicas llevan a `/registro/?next=…`. Cambia el flujo público de D-045.
4. **[Pregunta, bloquea el cobro real]** IVA de los honorarios y de la suscripción a empresas extranjeras: lugar de realización del art. 69.Uno.1.º LIVA, inversión del sujeto pasivo y comprobación del NIF-IVA en VIES. El tipo fijo `STRIPE_TAX_RATE_IVA` de AFD no sirve para clientes B2B de fuera de España. Necesita fiscalista y ajuste en U7.
5. **[Pregunta]** Gestión: ¿sube a Control toda la cuenta (propuesta) o solo la entidad gestionada? ¿Periodo de gracia al terminar el encargo?
6. **[Supuesto]** Almacenamiento: 100 MB, 2 GB y 10 GB. Importaciones: 0, 20 y 200 al mes. Gratis con 1 empresa y 1 usuario (COMPETITIVE-FEATURES §5).
7. **[Pregunta al letrado]** Plazos de conservación de §2.9.
8. **[Pregunta]** KYC fuera de la app en Fase 1 (sin documentos de identidad en el almacén). ¿De acuerdo?
9. **[Pregunta]** La plataforma es solo en español (PLATFORM-PORT) y los clientes son sobre todo extranjeros. ¿Inglés en Fase 2? Las reglas ya tienen catálogo inglés (`src/rules/i18n/en.ts`).
10. **[Pregunta]** ¿El calendario de la app calcula el 303 nacional de empresas establecidas en España clientes de «asesoría fiscal ecommerce»? Sería una enmienda a D-044 y c2.
11. **[Pregunta]** ¿Ningún enlace a AFD dentro de `/app/` (propuesta, por D-044)?
12. **[Pregunta jurídica]** LUCID: el registro parece obligación personalísima del productor (a verificar). ¿El servicio es «asistencia» y no «alta por ECC»?
13. **[Pregunta]** ¿Quién marca una capacidad como confirmada y con qué prueba (póliza escrita, LEGAL-MATRIX §3.1)?
14. **[Pregunta]** Buzón de cartas: ¿incluido en Gestión o por carta, como Marosa con 30 €?
15. **[Pregunta]** Cuota recurrente de Gestión: con el enlace que pega el admin, Stripe no devuelve a qué encargo corresponde el pago. ¿Se marca a mano en Fase 1 y se generan enlaces con metadatos por API en Fase 2?
16. **[Supuesto]** Una entidad exige país de establecimiento. Quien aún no tiene empresa usa las herramientas públicas.
17. **[Supuesto]** Los nombres de columna de Amazon y Shopify están sin verificar. Hace falta un informe real del propietario, anonimizado, antes de D-Fase 2.
18. **[Pregunta]** El profesional asignado lee los datos de la empresa (registros, plazos, ventas, documentos no reservados) desde que el expediente está en `requested`, antes de que el cliente acepte presupuesto o encargo. ¿Se mantiene (propuesta: sí, para poder presupuestar con datos) o se limita a partir de `accepted`? Cambiarlo es una línea en `my_accessible_entity_ids` y `can_access_entity`.
19. **[Pregunta]** Control EPR y GPSR (§2.12): ¿solo owner y admin escriben cantidades de EPR y fichas de producto (como se pidió, implementado), o también `member`, como en `custom_deadlines`, `oss_sales` y `country_registrations`? Cambiarlo es sustituir `'admin'` por `'member'` en cuatro políticas por tabla. Además, para la pantalla de EPR faltan datos verificables que no se han inventado: lista de categorías por país y flujo (RAEE, pilas, textiles) y periodicidad de declaración por país y flujo. Hoy la pantalla pide la periodicidad al usuario y, sin dato, supone la anual.

## 9. Riesgos abiertos
- **Dinero:**
  - IVA de los honorarios (pregunta 4);
  - el webhook supera 128 KB y hay que excluirlo del proxy (PLATFORM-PORT);
  - un cobro antes de confirmar la capacidad generaría devoluciones: el catálogo lo impide.
- **Jurídico:**
  - las reglas del motor y las nuevas de estado siguen pendientes de revisión (`RULES_REVIEW_STATUS`, `STATUS_REVIEW_STATUS`);
  - umbral OSS con stock fuera, proveedor presunto y LUCID: a verificar.
- **Datos:**
  - datos de compradores en los CSV (encargo del tratamiento antes de la Fase 2);
  - conservación pendiente del letrado.
- **Producto:** Control con pocas filas construidas en la Fase 1 (pregunta 1).
- **Técnico:**
  - memoria y tiempo de Hostinger para CSV grandes y existencia de planificador de tareas (no verificado);
  - PostgreSQL 15 o posterior para `nulls not distinct` (no verificado);
  - U6 no debe portar `documentos` ni `alertas` con el modelo de AFD;
  - los cambios a `cases`, `open_client_case` y `email_log.kind` tocan objetos de U2 que siguen en revisión.

---

## Anexo PLANUI: Plan y facturas (05/12/2026)
- Rutas: `/app/plan/`, `/app/plan/cambiar/`, `/app/suscripcion/` (todas `force-dynamic`, `requireAppUser`, en inglés y español). Entrada «Plan y facturas» en el grupo Cuenta.
- `/app/plan/`: dos tarjetas de igual altura (Tu plan: nombre, estado, precio, renovación o fin, funciones y acciones al pie; Uso: empresas, usuarios, almacenamiento e importaciones con `role="progressbar"`; sin barra si no hay tope). Con el cobro abierto, tarjeta «Planes» con Gratis y Control (mismo alto, acción alineada abajo, mensual o anual sin preseleccionar el anual). La baja es un enlace de texto subrayado bajo las tarjetas, nunca un botón relleno.
- Baja en tres pasos sin salir de la página: abrir, motivo (radios, obligatorio, comentario opcional) y confirmar (aviso, alternativas, fecha exacta, «Mantener mi plan» tan visible como confirmar). El foco va al título al abrir y vuelve al enlace al cerrar. Sin urgencia ni culpa en los textos (prueba en `plan-copy.test.ts`).
- Cobro cerrado: plan vigente sin ninguna acción de compra y sin «próximamente».
