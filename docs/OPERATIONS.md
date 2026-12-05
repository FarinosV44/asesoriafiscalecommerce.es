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

- `CRON_SECRET`: cadena aleatoria de al menos 24 caracteres, distinta de `BILLING_CRON_SECRET`. Para generarla: `openssl rand -hex 32`.
- `SUPABASE_SERVICE_ROLE_KEY` y `NEXT_PUBLIC_SUPABASE_URL`: ya necesarias para el resto del servidor. Sin ellas, cada purga falla con `not_configured`.

**Programación.** Una vez al día, mejor de madrugada y fuera de la hora punta de los envíos de correo. Ejemplo para un cron de Linux o el «Cron Jobs» de hPanel (03:30 todos los días):

```
30 3 * * * curl --fail --silent --show-error --max-time 300 -X POST -H "Authorization: Bearer $CRON_SECRET" https://asesoriafiscalecommerce.es/api/cron/housekeeping/
```

- La URL lleva la **barra final** (el sitio usa `trailingSlash`); sin ella Next responde 308 y `curl` no sigue redirecciones por defecto.
- `--fail` hace que `curl` salga con error si la ruta responde 4xx o 5xx (401 por secreto equivocado, 500 si algún trabajo falla), y así el planificador lo registra como fallo.
- No está verificado que el cron de hPanel vea las variables de entorno de la aplicación: en el ejemplo, `$CRON_SECRET` debe sustituirse por el valor, escrito en el comando del cron (o definido en él). Quien tenga acceso a hPanel lo ve; no lo copies a tickets, correos ni al repositorio. Si se filtra, se cambia `CRON_SECRET` en la aplicación y en el comando del cron.
- Si el cron corre en otra máquina, guarda el secreto en un archivo con permisos solo del usuario y léelo desde ahí (`-H "Authorization: Bearer $(cat /ruta/secreto)"`).
- Es seguro llamar a la ruta más de una vez al día o a mano: las purgas son idempotentes.

**Qué hace cada trabajo** (en orden; cada uno es independiente y, si uno falla, los demás se ejecutan igualmente):

| Trabajo | Qué borra |
|---|---|
| `email_log_purge` | Filas de `email_log` de más de 12 meses. |
| `advisory_requests_purge` | Solicitudes de encargo cerradas o descartadas hace más de 12 meses, y abiertas (`nueva`, `contactada`, `encargo_enviado`) sin movimiento en 12 meses. |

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
  - `timeout`: el trabajo tardó más de 90 s y se abandonó.
  - `unexpected`: error no previsto; el tipo queda en el registro.
- HTTP 401: secreto equivocado, ausente o de menos de 24 caracteres (o `CRON_SECRET` sin configurar en el servidor). HTTP 405: se llamó con `GET`.
- En el registro de la aplicación, los fallos aparecen como `[cron] <trabajo> failed code=<código>`, sin mensajes de la base de datos ni datos de filas.
- Una llamada manual para probar (con el secreto en una variable de tu terminal, no en el historial compartido): el mismo `curl` sin `--silent`, y se lee el JSON.
- Si el cron no deja rastro ninguna mañana, el fallo está en el planificador (la llamada no llega), no en la ruta: la ruta siempre contesta algo.

### Cómo añadir un trabajo (para el equipo de desarrollo)

1. Crear un `CronJob` (`name` en minúsculas con guiones bajos, `run(ctx)` que devuelve `{ count }`) en `src/server/cron/jobs/`. Los errores esperados se lanzan con `CronJobError(código)`; el resto se registra como `unexpected`.
2. Añadir **una línea** a `HOUSEKEEPING_JOBS` en `src/server/cron/registry.ts`.
3. Una prueba en `tests/unit/` y una fila en la tabla de arriba.

Previstos: reanudar borrados de cuenta a medias (U10) y avisos de plazos (D10). Los borrados a medias conviene reanudarlos con más frecuencia que una vez al día: como las purgas son idempotentes, al incorporarlos se puede añadir una segunda entrada del cron (p. ej. cada 15 minutos) que llame a la misma ruta, o decidir entonces una ruta aparte.
