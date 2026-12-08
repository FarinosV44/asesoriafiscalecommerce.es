/**
 * Red de seguridad de la superficie de /admin en TODO src (U8, auditoría F1): no basta con recorrer src/app/admin, porque un
 * punto de entrada sin guarda puede estar fuera de esa carpeta. Cuatro comprobaciones:
 *  (a) toda ruta que se sirva en /admin o debajo (con grupos «(x)» y ranuras «@x» quitados de la URL) vive bajo
 *      src/app/admin/(panel)/, cuyo layout llama a requireAdmin(); fuera de ahí solo la raíz neutra de la 404;
 *  (b) lista cerrada de quién puede importar el cliente de service_role, @/server/admin/*, @/lib/leads/store y @/lib/admin/*;
 *  (c) el conjunto de módulos «use server» de src es una lista revisada, y ninguno vive en src/server/admin;
 *  (d) una página del panel exporta solo default, generateMetadata = adminMetadata(...) y configuración de segmento.
 * Las listas son constantes REVISADAS: añadir un módulo nuevo obliga a editar este archivo, es decir, a que alguien lo revise.
 */
import { describe, expect, it, vi } from "vitest";
import {
  ADMIN_ROOT_FILES,
  CODE,
  PANEL_PREFIX,
  SEGMENT_CONFIG,
  appServesAdmin,
  appUrlSegments,
  hasDynamicSpecifier,
  hasUseServer,
  importSpecifiers,
  importsOf,
  importsSupabaseFactory,
  isUnder,
  mentionsServiceRoleKey,
  moduleExports,
  pagesServeAdmin,
  readSrc,
  resolveSpecifier,
  srcFiles,
  stripComments,
  usesServiceClient,
} from "./helpers/admin-coverage-scan";

// Pruebas que recorren todo src o importan módulos en frío: con la suite completa en paralelo superaban los 5 s por defecto (R2-4).
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const all = srcFiles();
const code = all.filter((f) => CODE.test(f));
const inPanel = (f: string) => f.startsWith(PANEL_PREFIX);

// ---------------------------------------------------------------------------------------------------------------------
// Listas revisadas
// ---------------------------------------------------------------------------------------------------------------------

/** Archivos que pueden crear o usar el cliente de service_role. Ninguna página, acción ni ruta fuera de esta lista. */
const SERVICE_CLIENT_ALLOWED = [
  "lib/supabase/server.ts", // define createServiceClient
  "server/admin/guard.ts", // lo crea DESPUÉS de superar requireAdmin()
  "server/admin/system.ts", // solo comprueba si la clave existe (booleano), nunca la lee
  "server/auth/access-live.ts", // enlaces de acceso por Resend (auth.admin.generateLink)
  "server/email/service-db.ts", // registro de envíos (email_log)
  // Solicitudes web (D-087): almacén principal en la tabla web_leads (RLS sin políticas, solo service_role) con el disco como respaldo.
  // Lo importan solo las rutas de LEADS_STORE_ALLOWED y el panel. Alta pública (POST /api/leads/): el visitante no manda nada que no
  // haya validado ya leadSchema; el almacén solo inserta una fila con la referencia generada por el servidor. Lecturas y cambios de estado: solo
  // tras requireAdmin() (panel) o Basic Auth (/interno). La referencia se valida (^ECC-\d{8}-[0-9A-F]{6}$) antes de usarla en cualquier
  // consulta o ruta de disco. Plazo de 8 s por petición, errores registrados solo con etiqueta y código (nunca el contenido). Pruebas: tests/unit/leads-store.test.ts.
  "lib/leads/store.ts",
  // Solo comprueba si hay URL, clave pública y clave de servicio (booleano para /api/health/ y el panel): no crea ningún cliente ni devuelve el valor.
  "lib/supabase/service-config.ts",
  // Sonda de la tabla web_leads para /api/health/ (pública) y el panel de ajustes: una consulta solo de cabeceras (head, limit 1, ninguna fila
  // viaja ni se devuelve), plazo de 3 s, resultado de tres valores ("ok" | "unconfigured" | "failed") y, si falla, solo el código del error en el
  // registro. La ruta pública la memoriza 60 s y comparte la petición en vuelo: no se puede usar para golpear la base. Pruebas: tests/unit/leads-api-health.test.ts.
  "lib/leads/db-probe.ts",
  "server/email/account-emails.ts", // usa service-db
  // Cron (integrado en feat/plataforma). Revisada en la fusión con U8: ruta de SERVIDOR sin sesión de usuario; lo primero que hace
  // es cronAuthorised() (Authorization: Bearer <CRON_SECRET>, mínimo 24 caracteres, resúmenes SHA-256 con timingSafeEqual; sin
  // secreto válido responde 401 a todos y NO crea el cliente de servicio), solo POST sin cuerpo (GET responde 405), una única
  // ejecución a la vez por concesión en la base de datos (409 busy) y salida sin datos personales. No lee ni escribe nada de
  // /admin ni de server/admin: usa service_role solo para las purgas del registro de correo y de solicitudes y la concesión.
  "app/api/cron/housekeeping/route.ts",
  // Calendario (D6): enlace .ics personal. Ruta de SERVIDOR sin sesión: el secreto de 256 bits del enlace es la autorización (solo se
  // guarda su resumen SHA-256, revocable y sustituible desde el calendario). Un secreto mal formado ni toca la base de datos (cubo propio, 30/h por IP, que no bloquea a las bien formadas);
  // service_role solo llama a `calendar_feed_resolve(hash)`, que devuelve los datos de UNA empresa (la del enlace) y null para
  // cualquier otro caso (404 uniforme). Un secreto válido y conocido (memoria de 7 días) se sirve siempre (cupo por resumen, contado solo en aciertos); los
  // fallos con secretos bien formados cuentan contra la IP (sin IP no hay cubo: los limitan el cupo global y 3 búsquedas frías en vuelo por IP); salida sin datos de otras empresas y sin caché (no-store).
  "app/api/calendar/[token]/route.ts",
  // Cobro (U7), revisadas en la fusión con U8 tras tres auditorías de seguridad de U7. Rutas de SERVIDOR sin sesión de visitante:
  // el webhook solo actúa tras verificar la firma de Stripe (constructEvent) con el cuerpo crudo y tope de 512 KB; la conciliación
  // exige Authorization: Bearer <BILLING_CRON_SECRET> (24+ caracteres, tiempo constante) antes de crear el cliente.
  "app/api/stripe/webhook/route.ts",
  "app/api/stripe/reconcile/route.ts",
  // Dependencias de las acciones de cobro: el usuario sale siempre de la sesión (nunca del formulario) y solo escribe estado de cobro.
  "server/billing/deps.ts",
  // Documentos (D8, auditoría F3): ÚNICO escritor de objetos del bucket entity-documents (guardar, quitar y dar de alta la fila con
  // document_register, que solo admite service_role). No es una puerta: no lee nada del navegador. Solo lo construyen
  // createDocumentWriter() desde dos sitios, ambos DESPUÉS de comprobar con la sesión de la persona origen, 2FA y condiciones,
  // pertenencia, rol y límites: la ruta app/api/app/upload/documentos/route.ts (vía handleDocumentUpload) y la acción de borrado de
  // app/(plataforma)/app/documents-actions.ts (solo con withWriter). Ruta, empresa y tipo los fija el servidor, nunca el cliente.
  // Pruebas: tests/unit/documents-writer.test.ts, documents-upload.test.ts, documents-core.test.ts, documents-client-migration.test.ts.
  "server/documents/storage-writer.ts",
  // Usuarios de la empresa (TEAM UI): `teamServiceDeps()` solo la usa la página previa al inicio de sesión de la invitación
  // (/invitacion/continuar/) para `team_invitation_lookup`: función que solo ejecuta service_role, no escribe y devuelve lo mínimo
  // (empresa y nombre de quien invita saneados con cleanUserText, rol, estado), nunca identificadores ni correos. Va tras el
  // limitador por IP y global (allowInvitationLookup). Todo lo demás (invitar, aceptar, listar…) usa el cliente de la SESIÓN.
  "server/team/deps.ts",
  // Ofertas personalizadas O3 (docs/OFFERS.md): `offerPublicDeps()` solo la usan la página pública /oferta/continuar/, sus acciones y la
  // precarga del correo en /acceso/ y /registro/, para las funciones `offer_*` que solo ejecuta service_role (la tabla no tiene acceso
  // directo). El token sale de la cookie httpOnly, va tras el limitador, y el usuario de aceptar y pagar sale de la sesión del servidor.
  "server/offers/deps.ts",
  // Importación de ventas (D7): ÚNICO escritor de sales_import_commit (función solo para service_role, que vuelve a comprobar dentro
  // pertenencia, rol, plan y cupo). Solo lo construye app/api/app/upload/ventas/route.ts, DESPUÉS de handleSalesUpload comprobar origen,
  // sesión con 2FA y condiciones, pertenencia con rol member o superior y la función csv_generico del plan; la empresa y el usuario
  // salen de esa comprobación, nunca del cuerpo. Hace una sola llamada con agregados ya validados y no devuelve el error de la base.
  "server/sales/commit.ts",
  // Contraseña de emergencia del segundo factor de /admin (D-085). Acción de ACCESO, no del panel: no usa requireAdmin (a quien no es
  // administrador pendiente del segundo factor le contesta lo mismo que a quien se equivoca). Orden fijo antes de crear el cliente de
  // servicio: origen propio, opción configurada (ADMIN_BACKUP_PASSWORD ≥ 16 y clave HMAC), sesión verificada y la MISMA decisión pura que la
  // guarda y el proxy (pendingStrongAuth: administrador activo, correo confirmado, en ADMIN_EMAILS, al que solo le falta el segundo
  // factor). El cliente de servicio solo llama a admin_backup_reserve y admin_backup_record (funciones que solo ejecuta service_role,
  // que reciben el id de la SESIÓN, nunca uno del formulario; admin_backup_record comprueba además en SQL que es personal admin
  // activo, admin_backup_reserve solo cuenta intentos y no concede nada); la contraseña se compara en tiempo constante y no se registra ni se devuelve. Pruebas: tests/unit/admin-backup.test.ts.
  "app/(plataforma)/(acceso)/acceso/mfa/backup-actions.ts",
];
/**
 * Rutas de unidades que aún no están en esta rama (vistas en la rama de U7; la ruta del cron ya se integró y está revisada arriba). NO son una exención: ninguna
 * regla las admite, y una prueba exige que NO existan. El día que una llegue por una fusión, esa prueba falla («fusionada:
 * revísala y muévela a la lista revisada») y quien integra comprueba que es una ruta de servidor sin acceso de visitantes
 * y la pasa a SERVICE_CLIENT_ALLOWED con su justificación.
 */
const SERVICE_CLIENT_PENDING_MERGE: string[] = [];

/** Quién puede importar @/server/admin/* además de app/admin/(panel), server/admin y components/admin. */
const SERVER_ADMIN_EXCEPTIONS: { file: string; module: string }[] = [
  // La pantalla del desafío MFA lee solo la constante de vigencia (módulo puro, sin Next ni Supabase).
  { file: "app/(plataforma)/(acceso)/acceso/mfa/page.tsx", module: "server/admin/access" },
  // El proxy decide con la MISMA función pura que la guarda (paridad de la 404, F2): decisión y hechos, sin service_role.
  { file: "lib/supabase/proxy.ts", module: "server/admin/access" },
  { file: "lib/supabase/proxy.ts", module: "server/admin/facts" },
  // Contraseña de emergencia (D-085): el proxy lee la cookie con la constante de su nombre (módulo puro, solo node:crypto).
  { file: "lib/supabase/proxy.ts", module: "server/admin/backup" },
  // La pantalla del desafío MFA ofrece la opción solo si está configurada y la sesión es de un administrador pendiente del segundo factor:
  // la misma decisión pura (pendingStrongAuth, en access) con los mismos hechos que la guarda y el proxy (facts). Sin service_role.
  { file: "app/(plataforma)/(acceso)/acceso/mfa/page.tsx", module: "server/admin/backup" },
  { file: "app/(plataforma)/(acceso)/acceso/mfa/page.tsx", module: "server/admin/facts" },
  // Los textos de la opción viven en un módulo solo de servidor (no en auth-copy, que va al navegador de todos); solo los lee la pantalla del desafío.
  { file: "app/(plataforma)/(acceso)/acceso/mfa/page.tsx", module: "server/admin/backup-copy" },
  // «Volver al superadmin» del área privada (D-094): componente de SERVIDOR que solo emite el enlace si isAdminViewer() dice que es un
  // administrador verificado. OJO: viewer NO es un módulo puro como access o facts: lee la sesión del usuario (getUser, getClaims) y su fila de staff por RLS, y aplica la MISMA decisión pura
  // decideAdminAccess; nunca redirige, nunca lanza, sin service_role ni «server-only». A un no-admin no se le entrega nada (tests/unit/admin-back-link.test.ts).
  { file: "components/app/AdminBackLink.tsx", module: "server/admin/viewer" },
  // La acción de la contraseña de emergencia (revisada en SERVICE_CLIENT_ALLOWED) decide con las mismas piezas puras y compara la contraseña.
  { file: "app/(plataforma)/(acceso)/acceso/mfa/backup-actions.ts", module: "server/admin/access" },
  { file: "app/(plataforma)/(acceso)/acceso/mfa/backup-actions.ts", module: "server/admin/backup" },
  { file: "app/(plataforma)/(acceso)/acceso/mfa/backup-actions.ts", module: "server/admin/facts" },
];
/** Quién puede importar el almacén de solicitudes web (tabla web_leads y ficheros de respaldo: datos personales). Además de app/admin/(panel). */
const LEADS_STORE_ALLOWED = [
  "app/(es)/interno/reenviar/route.ts", // Basic Auth
  "app/(es)/interno/solicitudes/page.tsx", // Basic Auth
  "app/api/leads/route.ts", // alta pública (solo escribe)
  "lib/admin/overview.ts", // solo tipos
  "lib/leads/format.ts", // solo tipos
  "lib/leads/notify.ts", // solo tipos
  "server/cron/jobs/leads-purge.ts", // cron (CRON_SECRET): purga de 12 meses de la copia de disco (purgeDiskLeads); la tabla se purga con web_leads_purge()
];
/** Quién puede importar @/lib/admin/* (cifras del panel). Además de app/admin/(panel). */
const LIB_ADMIN_ALLOWED: string[] = [];

/** Módulos «use server» de src: lista revisada. Cada uno se invoca por POST desde fuera, así que cada acción es una puerta. */
const USE_SERVER_REVIEWED = [
  // Plataforma pública (acceso): validan su entrada y no usan administración ni el cliente de servicio salvo access-live.
  "app/(plataforma)/(acceso)/acceso/mfa/activar/actions.ts",
  // Contraseña de emergencia del segundo factor (D-085): ver la justificación en SERVICE_CLIENT_ALLOWED. Solo acepta la contraseña del formulario.
  "app/(plataforma)/(acceso)/acceso/mfa/backup-actions.ts",
  "app/(plataforma)/(acceso)/aceptar-condiciones/actions.ts",
  "app/(plataforma)/(acceso)/recuperar/actions.ts",
  "app/(plataforma)/(acceso)/recuperar/nueva/actions.ts",
  "app/(plataforma)/(acceso)/registro/actions.ts",
  "app/(plataforma)/actions.ts",
  // Panel: cada acción llama a assertSameOrigin() y requireAdmin() (admin-coverage.test.ts).
  "app/admin/(panel)/actions.ts",
  "app/admin/(panel)/encargos/actions.ts",
  "app/admin/(panel)/expedientes/actions.ts",
  "app/admin/(panel)/planes/actions.ts", // U8b: límites por plan, cortesías, interruptor de límites, comprobación en seco y reprocesado de eventos
  "app/admin/(panel)/gestion/actions.ts", // CONTROL-INCLUDED (D-081): alta, ficha y ciclo de los encargos de gestión por las funciones admin_engagement_*
  "app/admin/(panel)/respuestas/actions.ts", // Respuestas tipo (D-088): solo lee contenido estático para el selector de la oferta; origen propio y requireAdmin(); sin base, sin cliente de servicio
  "app/admin/(panel)/ofertas/actions.ts", // OFFERS O2: crear, editar, enviar, cancelar, rechazar y anonimizar ofertas; todo por src/server/offers/service.ts
  // Área privada (U6), revisadas en cuatro rondas de seguridad: usuario y segundo factor de la sesión (requireAppSession), sin
  // administración ni cliente de servicio; los enlaces de contraseña reservan el envío antes de generarse (G2).
  "app/(plataforma)/app/(shell)/seguridad/actions.ts",
  "app/(plataforma)/app/actions.ts",
  // Documentos (D8): cada acción recibe entityId explícito y llama a requireEntityAccess (descarga: viewer; borrado y edición: member),
  // límite por titular, sin administración ni cliente de servicio propio (RLS autoriza lo que lee y edita; quitar el objeto al borrar lo
  // hace el escritor de servidor storage-writer.ts, revisado arriba, tras esas comprobaciones); ver tests/unit/documents-core.test.ts.
  "app/(plataforma)/app/documents-actions.ts",
  // Empresas (D4): sesión verificada con 2FA y condiciones, sin administración ni cliente de servicio; cada acción comprueba
  // pertenencia y rol de un entityId explícito (nunca la cookie) y escribe con la sesión de la persona bajo RLS, tras el limitador.
  "app/(plataforma)/app/entity-actions.ts",
  // Registros por país (D5): mismo contrato que D4. Sesión verificada con 2FA y condiciones, sin administración ni cliente de servicio;
  // limitador propio antes de leer pertenencias; el rol (member o superior) se comprueba sobre un entityId explícito y se escribe con
  // la sesión de la persona bajo RLS, GRANT por columna y disparadores (una fila de ECC no se toca desde aquí).
  "app/(plataforma)/app/registration-actions.ts",
  // EPR (interfaz): mismo contrato que D4 y D5. Sesión verificada con 2FA y condiciones, sin administración ni cliente de servicio;
  // limitador propio, rol owner o admin sobre un entityId explícito y derecho `epr` del plan leído en el servidor ANTES de llamar a
  // los servicios de EPR; la escritura va con la sesión de la persona bajo RLS (epr-ui-actions.test.ts, epr-ui-guards.test.ts).
  "app/(plataforma)/app/epr-actions.ts",
  // Ventas (D7): mismo contrato que D5. Escribe oss_sales con la sesión de la persona bajo RLS y GRANT por columna (solo filas manuales,
  // nunca import_id ni source); la importación de archivos NO pasa por aquí (va por la ruta de subida).
  "app/(plataforma)/app/sales-actions.ts",
  // Servicios (D9): pedir un servicio y escribir en un expediente propio; origen, sesión con 2FA y condiciones, limitador antes de leer pertenencias,
  // pertenencia y rol de un entityId explícito, sesión de la persona bajo RLS (sin service_role; el aviso al equipo va por el registro de envíos).
  "app/(plataforma)/app/(shell)/servicios/actions.ts",
  // Calendario (D6): sesión verificada con 2FA y condiciones, limitador del titular, pertenencia y rol de un entityId explícito
  // (requireCalendarAccess), validación en el servicio y escritura con la sesión de la persona bajo RLS; sin administración ni service_role.
  "app/(plataforma)/app/(shell)/calendario/actions.ts",
  // Productos GPSR (interfaz): mismo contrato que EPR. Sesión verificada con 2FA y condiciones, sin administración ni cliente de servicio;
  // limitador propio, rol owner o admin sobre un entityId explícito y derecho `productos` del plan leído en el servidor ANTES de llamar a
  // los servicios de productos; la escritura va con la sesión de la persona bajo RLS (products-ui-actions.test.ts, products-ui-guards.test.ts).
  "app/(plataforma)/app/product-actions.ts",
  // Vigilancia VIES (D-097): mismo contrato que EPR. Origen (assertSameOrigin), sesión verificada con 2FA y condiciones, limitador del titular
  // ANTES de leer pertenencias, rol owner o admin sobre un entityId explícito (requireEntityAccessLimited), derecho `vigilancia_vies` del plan
  // leído en el servidor y validación de la forma del número; escribe con la sesión de la persona (funciones vies_watch_add / _remove, que la
  // base vuelve a comprobar); sin administración ni service_role (vies-watch-service.test.ts).
  "app/(plataforma)/app/(shell)/vies/actions.ts",
  // Cobro (U7): Checkout de Control, de servicios y portal; usuario de la sesión, puerta de lanzamiento antes de tocar Stripe.
  "server/billing/actions.ts",
  // Usuarios de la empresa (TEAM UI): cada acción comprueba el origen (assertSameOrigin), la sesión verificada, el limitador ANTES de leer
  // pertenencias, la pertenencia y el rol mínimo de un entityId explícito (requireEntityAccess; nunca la cookie) y llama a las funciones
  // team_* con el cliente de la SESIÓN (la base vuelve a decidir con el JWT); el autor sale de la sesión, nunca del formulario; sin
  // administración ni cliente de servicio; devuelve códigos cerrados.
  "app/(plataforma)/app/(shell)/ajustes/usuarios/actions.ts",
  // Aceptar una invitación (TEAM UI): POST explícito con origen, sesión verificada y limitador; el token sale solo de la cookie ecc_invite
  // (el formulario no aporta nada); team_accept con el cliente de la sesión; cierra sesión y vuelve a la invitación sin tocar datos.
  "app/(plataforma)/(acceso)/invitacion/actions.ts",
  // Oferta personalizada (O3): origen propio en cada acción; el token sale solo de la cookie ecc_offer (el formulario no aporta ningún id);
  // aceptar y pagar exigen requireSessionUser (sesión, segundo factor, condiciones) más la guarda pura de aal2 (L6) y el limitador; la
  // marca de vista va con limitador por IP. Solo funciones offer_* (service_role, offerPublicDeps) y el Checkout; códigos cerrados.
  "app/(plataforma)/(acceso)/oferta/actions.ts",
];
/** Idem (sin exención): «use server» de unidades aún no integradas en esta rama. */
const USE_SERVER_PENDING_MERGE: string[] = [];

/**
 * Los únicos archivos que pueden importar un paquete de Supabase con algo más que tipos (fábrica de clientes). Quien cree su
 * propio cliente con la clave de servicio sin pasar por createServiceClient se atrapa aquí aunque no use ese nombre.
 */
const SUPABASE_FACTORY_IMPORTERS = [
  "lib/supabase/browser.ts", // cliente del navegador (clave anónima)
  "lib/supabase/proxy.ts", // sesión en el proxy (clave anónima)
  "lib/supabase/server.ts", // cliente de sesión y createServiceClient
  "server/email/service-db.ts", // registro de envíos con service_role
];
/** Archivos que pueden nombrar SUPABASE_SERVICE_ROLE_KEY en código o cadenas (los comentarios no cuentan). */
const SERVICE_KEY_MENTIONS = [
  ...SERVICE_CLIENT_ALLOWED,
  "server/email/deliver.ts", // solo la cita en un mensaje de registro («sin registro de envíos (SUPABASE_SERVICE_ROLE_KEY)»)
  // Solo el NOMBRE de la variable en un texto (lista «faltan» de /api/health/ y consejo del panel de ajustes): la lectura va por serviceClientConfigured().
  "app/api/health/route.ts",
  "lib/admin/overview.ts",
  // Contraseña de emergencia (D-085): módulo PURO (solo node:crypto; lo importan el proxy, la pantalla del desafío y la acción de acceso). Lee la
  // clave de servicio solo como material para derivar la clave HMAC de la cookie cuando falta ADMIN_BACKUP_HMAC_KEY (como Asesoría Fiscal Digital);
  // no crea ningún cliente, no la envía ni la registra, y una HMAC con etiqueta propia no la revela.
  "server/admin/backup.ts",
];

// ---------------------------------------------------------------------------------------------------------------------
// (a) rutas en /admin
// ---------------------------------------------------------------------------------------------------------------------

describe("(a) todo lo que se sirve en /admin vive bajo app/admin/(panel)", () => {
  it("el cálculo de la URL quita grupos y ranuras y reconoce rutas interceptoras (controles)", () => {
    expect(appUrlSegments("(es)/admin/fuga/page.tsx")).toEqual(["admin", "fuga"]);
    expect(appUrlSegments("(es)/(a)/(b)/admin/page.tsx")).toEqual(["admin"]);
    expect(appUrlSegments("@modal/(.)admin/x/page.tsx")).toEqual(["admin", "x"]);
    expect(appUrlSegments("(es)/@slot/(..)admin/page.tsx")).toEqual(["admin"]);
    expect(appUrlSegments("(es)/Admin/page.tsx")).toEqual(["admin"]);
    expect(appUrlSegments("(es)/%61dmin/page.tsx")).toEqual(["admin"]);
    expect(appUrlSegments("(plataforma)/(acceso)/acceso/page.tsx")).toEqual(["acceso"]);
    expect(appUrlSegments("page.tsx")).toEqual([]);
    expect(appServesAdmin("(es)/admin/fuga/page.tsx")).toBe(true);
    expect(appServesAdmin("admin/(panel)/page.tsx")).toBe(true);
    // Rutas interceptoras hacia admin colgando de otra carpeta (R2, I2/I3): la URL real es /admin o debajo.
    expect(appServesAdmin("(es)/blog/(..)admin/page.tsx")).toBe(true);
    expect(appServesAdmin("(es)/blog/(...)admin/usuarios/page.tsx")).toBe(true);
    expect(appServesAdmin("(es)/a/b/(..)(..)admin/page.tsx")).toBe(true);
    expect(appServesAdmin("(es)/blog/(..)%41dmin/page.tsx")).toBe(true);
    expect(appServesAdmin("(es)/blog/(..)administracion/page.tsx")).toBe(false);
    expect(appServesAdmin("(es)/blog/(..)noadmin/page.tsx")).toBe(false);
    expect(appServesAdmin("(es)/administracion/page.tsx")).toBe(false);
    expect(appServesAdmin("api/admin-x/route.ts")).toBe(false);
    expect(appServesAdmin("(es)/interno/solicitudes/page.tsx")).toBe(false);
    expect(pagesServeAdmin("admin/index.tsx")).toBe(true);
    expect(pagesServeAdmin("admin.tsx")).toBe(true);
    expect(pagesServeAdmin("api/x.ts")).toBe(false);
  });

  it("control positivo: el recorrido ve las páginas del panel", () => {
    expect(all.filter((f) => f.startsWith("app/") && appServesAdmin(f.slice("app/".length))).length).toBeGreaterThanOrEqual(20);
  });

  it("ningún archivo de src/app que se sirva en /admin queda fuera de app/admin/(panel), salvo la raíz neutra", () => {
    const outside = all.filter((f) => f.startsWith("app/") && appServesAdmin(f.slice("app/".length)) && !inPanel(f) && !ADMIN_ROOT_FILES.includes(f));
    expect(outside, "una ruta de /admin fuera de (panel) no pasa por el layout guardado ni por el recorrido de requireAdmin()").toEqual([]);
  });

  it("src/pages, si existe, no sirve nada en /admin", () => {
    const pages = all.filter((f) => f.startsWith("pages/")).map((f) => f.slice("pages/".length));
    expect(pages.filter(pagesServeAdmin)).toEqual([]);
  });

  it("de la raíz neutra de /admin solo hay layout, 404 y estilos (y existen)", () => {
    for (const f of ADMIN_ROOT_FILES) expect(all, f).toContain(f);
    expect(all.filter((f) => f.startsWith("app/admin/") && !inPanel(f)).sort()).toEqual([...ADMIN_ROOT_FILES].sort());
  });

  it("bajo (panel) solo hay código (nada de iconos, imágenes ni otros archivos estáticos que se servirían sin guarda)", () => {
    const nonCode = all.filter((f) => inPanel(f) && !CODE.test(f));
    expect(nonCode).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// (b) importaciones privilegiadas
// ---------------------------------------------------------------------------------------------------------------------

describe("(b) lista cerrada de quién importa el cliente de servicio, la administración y los datos de solicitudes", () => {
  it("el análisis de importaciones resuelve alias y rutas relativas (controles)", () => {
    expect(resolveSpecifier("app/api/fuga/route.ts", "@/server/admin/data")).toBe("server/admin/data");
    expect(resolveSpecifier("app/api/fuga/route.ts", "../../../server/admin")).toBe("server/admin");
    expect(resolveSpecifier("app/api/fuga/route.ts", "@/server/admin/index.ts")).toBe("server/admin");
    expect(resolveSpecifier("app/x/page.tsx", "react")).toBeNull();
    expect(importSpecifiers(`import a from "@/a"; import type { B } from '@/b'; export * from "./c"; export { d } from "./d"; import "./e"; const f = await import("@/f"); const g = require("./g");`).sort()).toEqual(["./c", "./d", "./e", "./g", "@/a", "@/b", "@/f"]);
    expect(importSpecifiers(`import {\n  a,\n  b,\n} from "@/multi";`)).toEqual(["@/multi"]);
    expect(usesServiceClient(`import { createServiceClient } from "@/lib/supabase/server";`)).toBe(true);
    expect(usesServiceClient(`const k = process.env.SUPABASE_SERVICE_ROLE_KEY;`)).toBe(true);
    expect(usesServiceClient(`import { createEmailServiceClient } from "./service-db";`)).toBe(true);
    expect(usesServiceClient(`import { x } from "../email/service-db";`)).toBe(true);
    expect(usesServiceClient(`// createServiceClient solo en comentarios\nconst s = "SUPABASE_SERVICE_ROLE_KEY";`)).toBe(false);
    expect(hasDynamicSpecifier(`const m = await import(name);`)).toBe(true);
    expect(hasDynamicSpecifier(`const m = await import("./x"); // import(otra)`)).toBe(false);
    expect(stripComments(`const u = "https://x.test"; // c\n/* d */ const v = 1;`)).toContain("https://x.test");
  });

  it("import() y require() solo con UN literal completo: concatenaciones, plantillas con ${} y variables se marcan (controles)", () => {
    expect(hasDynamicSpecifier(`await import("@/lib/leads/" + "store")`)).toBe(true);
    expect(hasDynamicSpecifier("await import(`@/lib/leads/${\"store\"}`)")).toBe(true);
    expect(hasDynamicSpecifier(`await import(\n  name\n)`)).toBe(true);
    expect(hasDynamicSpecifier("require(`./${x}`)")).toBe(true);
    expect(hasDynamicSpecifier(`require("./a" + b)`)).toBe(true);
    expect(hasDynamicSpecifier(`await import("./a", { with: x })`)).toBe(true);
    expect(hasDynamicSpecifier(`await import("@/lib/leads/store")`)).toBe(false);
    expect(hasDynamicSpecifier(`await import('./x');\nconst a = require("./y");`)).toBe(false);
    expect(hasDynamicSpecifier("await import(`./sin-interpolacion`)")).toBe(false);
    expect(hasDynamicSpecifier(`await import(\n  "./x"\n)`)).toBe(false);
  });

  it("ningún import() o require() con argumento dinámico (el análisis no podría seguirlo)", () => {
    expect(code.filter((f) => hasDynamicSpecifier(readSrc(f)))).toEqual([]);
  });

  it("detecta quien construye su propio cliente de Supabase o nombra la clave de servicio (controles)", () => {
    expect(mentionsServiceRoleKey(`const { SUPABASE_SERVICE_ROLE_KEY: key } = process.env;`)).toBe(true);
    expect(mentionsServiceRoleKey(`const k = process.env["SUPABASE_SERVICE_ROLE_KEY"];`)).toBe(true);
    expect(mentionsServiceRoleKey(`// SUPABASE_SERVICE_ROLE_KEY solo en un comentario\nconst a = 1;`)).toBe(false);
    expect(importsSupabaseFactory(`import { createClient } from "@supabase/supabase-js";`)).toBe(true);
    expect(importsSupabaseFactory(`import { createClient, type SupabaseClient } from "@supabase/supabase-js"`)).toBe(true);
    expect(importsSupabaseFactory(`import { createServerClient } from '@supabase/ssr';`)).toBe(true);
    expect(importsSupabaseFactory(`export type X = 1\nimport { createClient } from "@supabase/supabase-js"`)).toBe(true);
    expect(importsSupabaseFactory(`const m = await import("@supabase/supabase-js");`)).toBe(true);
    expect(importsSupabaseFactory(`const m = require("@supabase/ssr");`)).toBe(true);
    expect(importsSupabaseFactory(`import type { SupabaseClient, User } from "@supabase/supabase-js";`)).toBe(false);
    expect(importsSupabaseFactory(`import type { A } from "@supabase/supabase-js"\nimport type { B } from "@supabase/ssr"`)).toBe(false);
    expect(importsSupabaseFactory(`import { x } from "./local";`)).toBe(false);
  });

  it("solo cuatro archivos importan una fábrica de clientes de Supabase, y la clave de servicio solo se nombra en la lista revisada", () => {
    expect(code.filter((f) => importsSupabaseFactory(readSrc(f))).sort(), "un cliente propio con la clave de servicio se salta createServiceClient y su lista").toEqual([...SUPABASE_FACTORY_IMPORTERS].sort());
    expect(code.filter((f) => mentionsServiceRoleKey(readSrc(f)) && !SERVICE_KEY_MENTIONS.includes(f))).toEqual([]);
    for (const f of SERVICE_KEY_MENTIONS) expect(mentionsServiceRoleKey(readSrc(f)) || SERVICE_CLIENT_ALLOWED.includes(f), `${f}: entrada que ya no nombra la clave`).toBe(true);
  });

  it("las listas «pendiente de fusionar» no son una exención: ninguna de sus entradas existe en esta rama", () => {
    for (const f of [...SERVICE_CLIENT_PENDING_MERGE, ...USE_SERVER_PENDING_MERGE]) {
      expect(all.includes(f), `${f}: fusionada: revísala y muévela a la lista revisada (SERVICE_CLIENT_ALLOWED / USE_SERVER_REVIEWED)`).toBe(false);
    }
  });

  it("control positivo: encuentra a los importadores reales", () => {
    expect(code.filter((f) => usesServiceClient(readSrc(f)))).toEqual(expect.arrayContaining(["server/admin/guard.ts", "lib/supabase/server.ts"]));
    expect(code.filter((f) => importsOf(f).some((m) => isUnder(m, "server/admin"))).length).toBeGreaterThan(10);
    expect(code.filter((f) => importsOf(f).includes("lib/leads/store"))).toEqual(expect.arrayContaining(["app/api/leads/route.ts", "app/admin/(panel)/actions.ts"]));
  });

  it("el cliente de service_role solo en la lista revisada (y la lista no tiene entradas muertas)", () => {
    const users = code.filter((f) => usesServiceClient(readSrc(f)));
    const allowed = new Set(SERVICE_CLIENT_ALLOWED);
    expect(users.filter((f) => !allowed.has(f)), "una página, acción o ruta con service_role se salta RLS: pasa por server/admin tras requireAdmin()").toEqual([]);
    for (const f of SERVICE_CLIENT_ALLOWED) expect(all, `${f}: entrada de la lista que ya no existe`).toContain(f);
  });

  it("la ruta del cron (service_role sin sesión de usuario) autoriza con CRON_SECRET ANTES de crear el cliente y no expone otros verbos", () => {
    // La lista revisada admite la ruta por su camino, no por su contenido: esto fija lo que se revisó (PM1 tras la fusión).
    const route = stripComments(readSrc("app/api/cron/housekeeping/route.ts"));
    const auth = route.indexOf("cronAuthorised(");
    const client = route.indexOf("createServiceClient(");
    expect(auth, "falta cronAuthorised()").toBeGreaterThan(-1);
    expect(client, "falta createServiceClient()").toBeGreaterThan(-1);
    expect(auth, "el cliente de servicio se crea antes de comprobar el secreto").toBeLessThan(client);
    expect(route).toMatch(/cronAuthorised\(req\.headers\.get\("authorization"\), process\.env\.CRON_SECRET\)\)\s*\{\s*return json\(\{ error: "No autorizado" \}, 401/);
    expect(moduleExports(route).map((e) => e.name).sort()).toEqual(["GET", "POST", "dynamic", "maxDuration", "runtime"]);
  });

  it("@/server/admin/* solo desde app/admin/(panel), server/admin y components/admin (más las excepciones revisadas)", () => {
    const offenders: string[] = [];
    for (const f of code) {
      if (inPanel(f) || f.startsWith("server/admin/") || f.startsWith("components/admin/")) continue;
      for (const m of importsOf(f)) {
        if (!isUnder(m, "server/admin")) continue;
        if (SERVER_ADMIN_EXCEPTIONS.some((e) => e.file === f && e.module === m)) continue;
        offenders.push(`${f} → ${m}`);
      }
    }
    expect(offenders).toEqual([]);
    for (const e of SERVER_ADMIN_EXCEPTIONS) expect(importsOf(e.file), e.file).toContain(e.module);
  });

  it("los módulos de administración que se importan fuera del panel (puros, o con solo la sesión del usuario) no usan el cliente de servicio ni «server-only»", () => {
    for (const e of SERVER_ADMIN_EXCEPTIONS) {
      const src = readSrc(`${e.module}.ts`);
      expect(usesServiceClient(src), e.module).toBe(false);
      expect(stripComments(src), e.module).not.toMatch(/server-only/);
      expect(importsOf(`${e.module}.ts`).filter((m) => m.startsWith("server/") && !SERVER_ADMIN_EXCEPTIONS.some((x) => x.module === m)), e.module).toEqual([]);
    }
  });

  it("la raíz neutra de /admin (layout y 404) no importa administración ni el cliente de servicio", () => {
    for (const f of ADMIN_ROOT_FILES.filter((x) => CODE.test(x))) {
      expect(importsOf(f).filter((m) => isUnder(m, "server") || isUnder(m, "lib/leads") || isUnder(m, "lib/admin")), f).toEqual([]);
      expect(usesServiceClient(readSrc(f)), f).toBe(false);
    }
  });

  it("@/lib/leads/store solo desde su lista revisada y app/admin/(panel)", () => {
    const offenders = code.filter((f) => importsOf(f).includes("lib/leads/store") && !inPanel(f) && !LEADS_STORE_ALLOWED.includes(f));
    expect(offenders, "las solicitudes web son datos personales en disco: solo el panel guardado y /interno (Basic Auth)").toEqual([]);
    for (const f of LEADS_STORE_ALLOWED) expect(importsOf(f), f).toContain("lib/leads/store");
  });

  it("@/lib/admin/* solo desde app/admin/(panel) (más su lista revisada)", () => {
    const offenders = code.filter((f) => importsOf(f).some((m) => isUnder(m, "lib/admin")) && !inPanel(f) && !f.startsWith("lib/admin/") && !LIB_ADMIN_ALLOWED.includes(f));
    expect(offenders).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// (c) módulos «use server»
// ---------------------------------------------------------------------------------------------------------------------

describe("(c) los módulos «use server» de src son una lista revisada", () => {
  it("detecta la directiva de módulo y la en línea, no un comentario ni una cadena (controles)", () => {
    expect(hasUseServer(`"use server";\nexport async function a() {}`)).toBe(true);
    expect(hasUseServer(`/* nota */\n'use server'\nexport async function a() {}`)).toBe(true);
    expect(hasUseServer(`export default function P() {\n  async function act() {\n    "use server";\n  }\n}`)).toBe(true);
    expect(hasUseServer(`// un fichero "use server" solo exporta funciones\nexport const a = 1;`)).toBe(false);
    expect(hasUseServer(`const s = "use server";`)).toBe(false);
  });

  const found = code.filter((f) => hasUseServer(readSrc(f))).sort();

  it("el conjunto encontrado es exactamente la lista revisada (lo pendiente de fusionar no cuenta)", () => {
    const extra = found.filter((f) => !USE_SERVER_REVIEWED.includes(f));
    expect(extra, "un módulo «use server» nuevo se invoca por POST desde cualquier sitio: revísalo y añádelo a la lista").toEqual([]);
    expect(USE_SERVER_REVIEWED.filter((f) => !found.includes(f)), "entrada de la lista que ya no es «use server» o no existe").toEqual([]);
  });

  it("ninguno vive en src/server/admin (datos de administración devueltos por una acción pública)", () => {
    expect(found.filter((f) => f.startsWith("server/admin/"))).toEqual([]);
  });

  it("ninguno fuera de app/admin/(panel) importa administración, el almacén de solicitudes ni el cliente de servicio", () => {
    const offenders = found.filter(
      (f) => !inPanel(f) && !SERVICE_CLIENT_ALLOWED.includes(f) && (usesServiceClient(readSrc(f)) || importsOf(f).some((m) => isUnder(m, "server/admin") || m === "lib/leads/store" || isUnder(m, "lib/admin"))),
    );
    expect(offenders).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// (d) exportaciones de las páginas del panel
// ---------------------------------------------------------------------------------------------------------------------

describe("(d) una página del panel exporta solo default, generateMetadata = adminMetadata(...) y configuración de segmento", () => {
  it("el análisis de exportaciones (controles)", () => {
    const names = (t: string) => moduleExports(t).map((e) => e.name);
    expect(names(`export default async function P() {}\nexport const generateMetadata = adminMetadata("X");\nexport const dynamic = "force-dynamic";`)).toEqual(["default", "generateMetadata", "dynamic"]);
    expect(names(`export async function generateViewport() { return {}; }`)).toEqual(["generateViewport"]);
    expect(names(`export const metadata = {};\nexport { a } from "./a";\nexport * from "./b";`)[0]).toBe("metadata");
    expect(moduleExports(`export { a } from "./a";`)[0].name).toMatch(/^export \{/);
    expect(names(`export type Props = {};\nexport interface I {}\n// export const x = 1;`)).toEqual([]);
  });

  const panelPages = code.filter((f) => inPanel(f) && /(^|\/)page\.[a-z]+$/.test(f));
  it("control positivo", () => expect(panelPages.length).toBeGreaterThanOrEqual(14));

  for (const f of panelPages) {
    it(f, () => {
      const src = readSrc(f);
      const ex = moduleExports(src);
      const bad = ex.filter((e) => e.name !== "default" && e.name !== "generateMetadata" && !SEGMENT_CONFIG.includes(e.name));
      expect(bad.map((e) => e.line), "una exportación como generateViewport, generateStaticParams o metadata se evalúa aunque la página acabe en 404: solo default, generateMetadata y configuración de segmento").toEqual([]);
      expect(ex.filter((e) => e.name === "default")).toHaveLength(1);
      const gm = ex.filter((e) => e.name === "generateMetadata");
      expect(gm).toHaveLength(1);
      expect(gm[0].line).toMatch(/^export const generateMetadata = adminMetadata\(/);
    });
  }

  it("el layout del panel exporta solo default y generateMetadata = adminLayoutMetadata", () => {
    const ex = moduleExports(readSrc("app/admin/(panel)/layout.tsx"));
    expect(ex.map((e) => e.name).sort()).toEqual(["default", "generateMetadata"]);
    expect(ex.find((e) => e.name === "generateMetadata")!.line).toMatch(/^export const generateMetadata = adminLayoutMetadata;?$/);
  });
});
