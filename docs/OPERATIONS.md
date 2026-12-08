# Operaciones

Tareas periódicas y comprobaciones del día a día de la plataforma. Los despliegues están en `docs/DEPLOY-HOSTINGER.md`; el correo, en `docs/EMAIL.md`.

## Tareas programadas

La plataforma no tiene planificador propio: un cron externo (el de Hostinger u otro) llama por HTTP a rutas protegidas con un secreto. Hay dos puntos de entrada y cada uno con su secreto y su frecuencia.

| Ruta | Secreto | Frecuencia | Qué hace |
|---|---|---|---|
| `POST /api/cron/housekeeping/` | `CRON_SECRET` | una vez al día | Mantenimiento: purgas de datos caducados y, más adelante, otros trabajos (ver abajo). |
| `POST /api/stripe/reconcile/` | `BILLING_CRON_SECRET` | cada hora | Conciliación con Stripe (unidad U7, aún sin integrar en esta rama). No pasa por `housekeeping`: tiene otra frecuencia y otro secreto. |

Las dos rutas comparten reglas: solo `POST` (un `GET` responde 405), `Authorization: Bearer <secreto>`, secreto de 24 caracteres o más (si falta o es más corto, la ruta responde 401 a todo el mundo), sin cuerpo, y respuestas con `Cache-Control: no-store` y `X-Robots-Tag: noindex, nofollow`. Staging las deja pasar sin la contraseña de staging (`src/lib/security/private-paths.ts`); se protegen solo por el secreto.

### Mantenimiento diario: `POST /api/cron/housekeeping/`

**Variables del servidor** (en el panel de Hostinger, nunca en el repositorio):

- `CRON_SECRET`: cadena aleatoria de al menos 24 caracteres (tras recortar espacios de los extremos) y **sin espacios ni saltos de línea dentro**; distinta de `BILLING_CRON_SECRET`. Para generarla: `openssl rand -hex 32` (64 caracteres hexadecimales). Un secreto con espacios internos o de menos de 24 caracteres hace que la ruta responda 401 a todos. `GET /api/health` informa con un booleano `cron` de si hay un `CRON_SECRET` válido (nunca el valor).
- `SUPABASE_SERVICE_ROLE_KEY` y `NEXT_PUBLIC_SUPABASE_URL`: ya necesarias para el resto del servidor. Sin ellas, cada purga falla con `not_configured`.

**Programación.** Una vez al día, mejor de madrugada y fuera de la hora punta de los envíos de correo. Ejemplo para un cron de Linux o el «Cron Jobs» de hPanel (03:30 todos los días):

```
30 3 * * * curl --fail --silent --show-error --max-time 300 -X POST -H "Authorization: Bearer $CRON_SECRET" https://asesoriafiscalecommerce.es/api/cron/housekeeping/
```

- La URL lleva la **barra final** (el sitio usa `trailingSlash`); sin ella Next responde 308 y `curl` no sigue redirecciones por defecto.
- `--fail` hace que `curl` salga con error si la ruta responde 4xx o 5xx (401 por secreto equivocado, 500 si algún trabajo falla), y así el planificador lo registra como fallo.
- No está verificado que el cron de hPanel vea las variables de entorno de la aplicación: en el ejemplo, `$CRON_SECRET` debe sustituirse por el valor, escrito en el comando del cron (o definido en él). Quien tenga acceso a hPanel lo ve; no lo copies a tickets, correos ni al repositorio. Si se filtra, se cambia `CRON_SECRET` en la aplicación y en el comando del cron.
- Si el cron corre en otra máquina, guarda la cabecera entera en un archivo con permisos `0600` (`read -rs SECRETO; umask 077; printf 'Authorization: Bearer %s\n' "$SECRETO" > /ruta/cabecera`; `read -rs` pide el valor sin mostrarlo ni dejarlo en el historial del intérprete) y pásala con `curl -H @/ruta/cabecera ...`. No uses `-H "Authorization: Bearer $(cat ...)"`: el valor queda en la línea de comandos y se ve en la lista de procesos (`ps`).
- **Una sola ejecución a la vez.** La ruta reserva una concesión en la base de datos (`app_private.cron_runs`, funciones `cron_lease_acquire` y `cron_lease_release` de la migración `20261205130000_cron.sql`) antes de ejecutar y la libera al terminar; caduca sola a los 540 s si la ejecución muere. La reserva lleva un titular (uuid nuevo en cada ejecución) y solo ese titular la libera: si una ejecución muy lenta pierde la reserva por caducidad y otra la toma, la liberación tardía de la primera no borra la de la segunda (queda anotada como `lease lost`). Las dos llamadas de la concesión tienen un tope de 10 s: si la base no responde, la ruta responde 500 sin ejecutar nada. Si la reserva llegó a la base de datos pero su respuesta se perdió (tope agotado o corte de red), la concesión queda tomada por un titular huérfano hasta que caduque (como mucho 540 s) y las llamadas de ese intervalo reciben `409` (falla cerrado: no se ejecuta nada dos veces). Si otra ejecución la tiene, responde `409 {"ok":false,"error":"busy"}` sin ejecutar nada (con `curl --fail` el planificador lo registra como fallo: si ocurre una sola vez, es un solape; si ocurre cada día, hay una ejecución colgada o dos planificadores).
- **Repetir la llamada es seguro solo porque los trabajos actuales son purgas** (borrar lo caducado dos veces deja el mismo resultado). Todo trabajo nuevo debe ser idempotente y seguro de reintentar (contrato de `CronJob`). Aun así, no programes una segunda entrada del cron para esta ruta ni llames a mano mientras corre la diaria: recibirás `409`.

**Qué hace cada trabajo** (en orden; cada uno es independiente y, si uno falla, los demás se ejecutan igualmente):

| Trabajo | Qué borra |
|---|---|
| `email_log_purge` | Filas de `email_log` de más de 12 meses. |
| `advisory_requests_purge` | Solicitudes de encargo cerradas o descartadas hace más de 12 meses, y abiertas (`nueva`, `contactada`, `encargo_enviado`) sin movimiento en 12 meses. |
| `web_leads_purge` | Solicitudes web (D-087) de la tabla `web_leads` y de las copias de `LEADS_DIR` recibidas hace más de 12 meses; se conserva lo ganado (pasa a encargo), salvo el aviso de apertura de la plataforma. El disco se purga aunque la base falle. Tope de 30 s. |
| `deadline_reminders` | No borra: envía el recordatorio por correo de los plazos del calendario (D6) a quien lo activó, un correo por persona y empresa, con `email_log_claim` por (empresa, plazo, fecha, persona) para no repetir. Sin `RESEND_API_KEY` y `EMAIL_FROM` no hace nada y no falla. Presupuesto propio de 55 s (tiempo máximo del trabajo 70 s); lo ya reservado por persona llega en `claimed` y no cuesta llamadas, como mucho 25 reservas nuevas por persona y ejecución (el resto, mañana, los más cercanos primero), para en la persona al llegar al tope diario y recorre las empresas desde un punto distinto cada día; si corta o aplaza avisos, anota `deferred` y `stopped_early` (solo contadores); con él, y los otros tres trabajos, la suma de topes más la concesión sigue dentro de los 360 s. |
| `vies_watch` | No borra: comprueba en el VIES los números de la Vigilancia VIES (D-097, `/app/vies/`) cuyo último intento tiene más de 20 horas, de uno en uno (nunca en paralelo: el VIES limita las consultas simultáneas), con el tope de 8 s por consulta. Guarda con `vies_watch_record` los resultados claros (activo o no activo) y «rechazado» (el VIES rechaza la forma del número; ya no se consulta más); «no disponible» o un fallo de red no cambian nada y se reintentan en la siguiente ejecución. Si el VIES responde `IP_BLOCKED` o `GLOBAL_MAX_*`, el trabajo se detiene ese día. Un aviso pendiente no impide comprobar el número, y un aviso de más de 7 días se descarta sin enviarlo. Si el estado cambió, envía el correo al cliente y el aviso interno al equipo (`EMAIL_TEAM_TO`, por defecto el correo comercial) y lo da por enviado (`vies_watch_ack`) solo si todo salió; si Resend falla o no está configurado, el aviso queda pendiente y se reintenta sin repetir lo ya enviado. Presupuesto propio de 55 s (tiempo máximo del trabajo 75 s); el recorrido empieza cada día en un punto distinto. El registro solo lleva contadores (`checked`, `unavailable`, `changed`, `mail_failed`, `pending`…): nunca números de IVA, correos ni nombres. |
| `vies_watch_purge` | Números vigilados que el cliente quitó hace más de 30 días (solo los que ya tenían estado; los nunca comprobados se borran al quitarlos), con su historial (`vies_watch_checks`). Una empresa o cuenta borrada se lleva sus números por cascada. Tope de 30 s. |

Las dos funciones SQL exigen el rol `service_role` en el JWT, por eso se llaman por PostgREST con la clave de servicio desde el servidor; un `pg_cron` dentro de la base no lleva JWT y fallaría (`docs/PLATFORM-PORT.md`, U2).

**Cómo comprobar el resultado.** La respuesta es JSON con el estado de cada trabajo, sin datos personales:

```json
{ "ok": true, "jobs": [
  { "job": "email_log_purge", "status": "ok", "count": 12, "durationMs": 84 },
  { "job": "advisory_requests_purge", "status": "ok", "count": 0, "durationMs": 41 }
] }
```

- HTTP 200 y `ok: true`: todo bien. `count` son las filas borradas (0 es normal).
- HTTP 500 y `ok: false`: algún trabajo ha fallado; su entrada trae `status: "error"` y un `error` de esta lista cerrada:
  - `not_configured`: falta `SUPABASE_SERVICE_ROLE_KEY` o la URL de Supabase en el servidor.
  - `db_error`: la base de datos rechazó la llamada (permisos, función sin migrar, caída). El código SQL queda en el registro del servidor.
  - `bad_result`: la función devolvió algo que no es un número de filas (migración distinta de la esperada).
  - `timeout`: el trabajo tardó más de 90 s y se abandonó. Se aborta la petición a la base de datos, pero **el trabajo de la base puede terminar igualmente** (la función SQL ya recibida sigue ejecutándose): al abandonar un trabajo, lo que hizo puede completarse después. Por eso los trabajos deben ser idempotentes.
  - `unexpected`: error no previsto; el tipo queda en el registro.
- HTTP 401 (con `WWW-Authenticate: Bearer`): secreto equivocado, ausente o de menos de 24 caracteres (o `CRON_SECRET` sin configurar o con espacios internos en el servidor). HTTP 405: se llamó con `GET`. HTTP 409 `busy`: otra ejecución tiene la concesión (ver arriba). HTTP 500 sin lista de trabajos (`{"ok":false,"error":"Error interno"}`): no se pudo reservar la concesión (migración sin aplicar o base de datos caída); no se ejecutó ningún trabajo.
- En el registro de la aplicación, los fallos aparecen como `[cron] <trabajo> failed code=<código>` y, si lo hay, `sqlstate=<código SQL>` (forma cerrada: solo caracteres de código, nunca texto libre), sin mensajes de la base de datos ni datos de filas.
- Una llamada manual para probar (con el secreto en una variable de tu terminal, no en el historial compartido): el mismo `curl` sin `--silent`, y se lee el JSON.
- Si el cron no deja rastro ninguna mañana, el fallo está en el planificador (la llamada no llega), no en la ruta: la ruta siempre contesta algo.

### Solicitudes web: dónde están, cómo se borran y cómo se comprueba (D-087)

- **Dónde están.** La tabla `public.web_leads` de Supabase es el almacén principal; en `LEADS_DIR` queda una copia de respaldo (un JSON por solicitud, permisos 600). Al guardar, si Supabase confirma la fila, la copia de disco se marca con `dbSyncedAt`: esa copia no se vuelve a subir a la tabla, y si la fila desaparece de la tabla, la copia deja de mostrarse y de actualizarse en el panel (no resucita). Las copias sin marcar (anteriores a D-087, o guardadas mientras Supabase fallaba) se validan y suben una a una al abrir `/admin/solicitudes/` (hasta 25 por apertura; una mala no bloquea a las demás y nunca se sobrescribe una fila existente).
- **Borrar una solicitud (derecho de supresión, pruebas, errores).** En la ficha, `/admin/solicitudes/<referencia>/`, panel «Borrar solicitud»: casilla de confirmación y botón. La acción `eraseWebLead` exige administrador con segundo factor y mismo origen, deja la fila `lead.erase` en `admin_audit_log` (referencia y estado, nunca datos de la solicitud) ANTES de borrar y elimina la fila de la tabla y la copia de disco. Si un almacén falla, avisa y se puede repetir. Es definitivo.
- **No borres solo la fila con SQL.** Una copia de disco ya confirmada no la resucita, pero el fichero con los datos personales sigue en `LEADS_DIR`; usa la acción de la ficha (borra las dos) o borra también `LEADS_DIR/<referencia>.json`. La conservación de 12 meses (`web_leads_purge`) sí purga las dos copias.
- **Comprobación.** `/api/health/` indica `leadsDb: true` solo si Supabase está configurado Y la tabla contesta a una consulta de cabeceras (se memoriza 60 s; no es un acceso a datos). Si es `false` con Supabase configurado, falta aplicar la migración `20261207220000_web_leads.sql` o la clave de servicio es incorrecta; mientras tanto `LEADS_DIR` sigue siendo necesario. El panel de ajustes (`/admin/ajustes/`) y el resumen repiten la comprobación al abrirse.

### Vigilancia VIES (D-097): qué vigilar en producción

- **Frecuencia.** Corre dentro del mantenimiento diario; no necesita otra entrada del cron. Cada número se comprueba como mucho una vez cada 20 horas. Con 5 números por empresa y consultas de uno en uno, 55 s alcanzan para unas decenas de comprobaciones por ejecución; lo que no cabe se retoma al día siguiente desde otro punto del recorrido. Si el número de clientes crece, hay que subir el presupuesto (y `LEASE_TTL_SECONDS`) o repartir el trabajo.
- **El VIES falla a menudo.** `MS_UNAVAILABLE` y `TIMEOUT` son normales (el Estado miembro no contesta). No son un cambio de estado: no se avisa. Si todo da «no disponible» varios días, es una incidencia del VIES o de nuestra salida de red, no de los clientes: mira la línea `[cron] vies_watch ... unavailable=` del registro.
- **Avisos pendientes.** `pending=` en el registro cuenta avisos que no se pudieron enviar (Resend sin configurar o caído); se reintentan en la siguiente ejecución. Para ver cuántos hay sin enviar: `select count(*) from public.vies_watches where alert_pending and removed_at is null;` (desde el editor SQL de Supabase: la tabla no da privilegios ni a `service_role`).
- **Datos.** `vies_watches` (el número, el estado actual y el anterior) y `vies_watch_checks` (estado y fecha de cada cambio). Al quitar un número ya comprobado se conservan 30 días; al borrar la empresa o la cuenta se borran en cascada. Reversión de la migración: `supabase/rollback/20261208170000_vies_watch.down.sql` (borra los números vigilados y el historial).

- **Capacidad.** Las consultas van de una en una y cada una tiene un tope de 8 s; el trabajo tiene 55 s de presupuesto. En el peor caso (el VIES tarda los 8 s) caben unas 7 comprobaciones por ejecución; con respuestas de 1 s, unas 55. Con 5 números por empresa, eso son entre 1 y unas 11 empresas por pasada. Lo que no cabe se retoma al día siguiente desde otro punto del recorrido, de modo que con más clientes que esa capacidad el intervalo real entre comprobaciones de un número se alarga por encima de las 20 horas y los avisos de cambio llegan con retraso. Ese es el momento de subir `BUDGET_MS` (y `LEASE_TTL_SECONDS`) o de repartir el trabajo en más de una pasada. Son cifras de diseño, no medidas en producción (no verificado).
- **Tiempo máximo del programador.** La suma de los topes de los trabajos del mantenimiento en el peor caso es de unos 415 s (90 + 90 + 30 + 30 + 70 + 75 + 30), por encima de los 300 s de `maxDuration` de `/api/cron/housekeeping/`; la concesión (`LEASE_TTL_SECONDS` = 540) cubre el peor caso para que otra ejecución no se solape. En un día normal los trabajos terminan en segundos; `vies_watch` va el sexto de la lista, así que si el alojamiento corta la petición a los 300 s, lo que quede sin hacer se retoma al día siguiente. El llamador del cron (`curl` de Hostinger o el programador que se use) debe permitir al menos 300 s de espera, mejor 540 s. No verificado en producción.
- **Comprobador público y la misma IP.** El comprobador de la web y esta tarea salen por la misma IP hacia el VIES. Para que el uso de los visitantes no la deje bloqueada, el comprobador tiene tope de 3 consultas simultáneas, 60 por minuto y 2.000 al día, y se pausa 10 minutos si el VIES contesta `IP_BLOCKED` o `GLOBAL_MAX_*` (las cuentas están en la memoria de cada instancia: con varias instancias, cada una lleva las suyas). Si ves muchas respuestas «ocupado» del comprobador (`reason":"paused"` o `"concurrency"` en el registro `vies_check`), es el síntoma.

### Después de cada despliegue de contenido: avisar a IndexNow

- Ejecuta `node scripts/indexnow.mjs` desde la raíz del repositorio (sin argumentos envía todas las URL del sitemap publicado; con un texto, por ejemplo `node scripts/indexnow.mjs /en/blog/`, solo las que lo contienen). Bing, Yandex, Seznam y Naver comparten el aviso.
- Antes comprueba que la clave está publicada (`https://asesoriafiscalecommerce.es/594a6b0382998c76ad18c37a4f170e5b.txt`); si falta, el script termina con error y hay que desplegar primero. La clave es pública por diseño, no es un secreto.
- Resultado esperado: `IndexNow: 200` o `202` y el número de URL enviadas. llms.txt, llms-full.txt, el Markdown de `/api/md/` y el sitemap salen del mismo catálogo (`src/lib/agent/catalog.ts`), así que no hay otra lista que actualizar a mano.

### Cómo añadir un trabajo (para el equipo de desarrollo)

1. Crear un `CronJob` (`name` en minúsculas con guiones bajos, `run(ctx)` que devuelve `{ count }`) en `src/server/cron/jobs/`. **Debe ser idempotente y seguro de reintentar** (puede ejecutarse dos veces seguidas, o solaparse con lo que quedó a medias de un `timeout`) y pasar `ctx.signal` a toda llamada de red o de base de datos. Los errores esperados se lanzan con `CronJobError(código, { sqlstate })`; el resto se registra como `unexpected`.
2. Añadir **una línea** a `HOUSEKEEPING_JOBS` en `src/server/cron/registry.ts`.
3. Una prueba en `tests/unit/` y una fila en la tabla de arriba.

Previstos: reanudar borrados de cuenta a medias (U10) y avisos de plazos (D10). Los borrados a medias conviene reanudarlos con más frecuencia que una vez al día, pero **no** con una segunda entrada del cron que llame a esta ruta (la concesión haría que choque con la diaria y la pasada completa de purgas no es lo que se quiere cada pocos minutos): al incorporarlos se decide entonces una ruta propia o una concesión por trabajo.
