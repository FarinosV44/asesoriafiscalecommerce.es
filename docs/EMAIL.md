# Correo de la plataforma

Estado: código y pruebas hechos en la unidad U5 (D-062). **Nada está activado**: no hay clave de Resend en ningún entorno, la tabla `email_log` y la función `email_log_claim` los aporta la migración de cimientos (unidad U2) y los envíos de acceso y de cuenta se conectan en las unidades de acceso (U4) y del área privada (U6).

## Un solo emisor

Todo el correo de ECC sale por **`src/server/email/resend.ts`** (API HTTP de Resend, sin SDK). `src/lib/email/send.ts`, el que usan los avisos del formulario (D-013, `src/lib/leads/notify.ts`), conserva su contrato y sus variables de entorno, pero delega la llamada HTTP en `resendRequest`. Lo único que sigue viviendo en `send.ts` es la política de reintentos de los avisos (3 intentos con espera en 5xx, 408 y 429). Las pruebas (`tests/unit/email-brand.test.ts`) comprueban que la URL de la API de Resend solo aparece en `resend.ts`, que ambos caminos mandan al mismo endpoint con la misma autorización y el mismo cuerpo base (`from`, `to`, `subject`, `html`, `text`, `reply_to`), que `send.ts` pasa su clave de idempotencia, que reintenta 5xx, 429 y fallos de red hasta 3 veces y que no reintenta 4xx.

Reglas comunes:

- **Sin `RESEND_API_KEY` no se envía nada y nada falla.** Se registra `email_disabled` (solo el tipo de correo).
- **Sin `EMAIL_FROM` tampoco.** No hay remitente por defecto: nunca se inventa una dirección que no esté verificada en Resend. La respuesta por defecto es `comercial@asesoriafiscalecommerce.es` (`site.email`, D-067: buzón de contacto único que el propietario debe crear en Hostinger antes de publicar).
- Nunca se registra destinatario, asunto, contenido ni clave. Los registros técnicos (`console.info` JSON) llevan el tipo, el id de Resend o el código HTTP.
- Los envíos de cuenta usan un intento con plazo de 8 s; el reintento lo decide el registro `email_log` (hasta 3 intentos por evento, con la misma cabecera `Idempotency-Key`).

## Qué se envía y cuándo

### Avisos del formulario (ya en producción de código, D-013)

| Correo | Cuándo | Destino |
| --- | --- | --- |
| Aviso al equipo | Entra una solicitud en `/api/leads` | `EMAIL_TEAM_TO` (por defecto `comercial@asesoriafiscalecommerce.es`); «Responder» va al cliente |
| Confirmación al cliente | Solo si `SEND_CLIENT_CONFIRMATION=true` | El cliente; respuesta a `EMAIL_REPLY_TO` |

No cambian. Las solicitudes de encargo de ECC ya tienen sus dos correos en `src/lib/leads/format.ts`, por lo que **no se ha portado `advisory-emails.ts`** de la plataforma de origen: duplicaría el aviso al equipo y el acuse al cliente.

### Correos de cuenta (plataforma)

| Tipo (`email_log.kind`) | Cuándo | Límite e idempotencia |
| --- | --- | --- |
| `welcome` | Primera aceptación de las condiciones o primera visita a `/app/` de una cuenta creada hace menos de 7 días | Una vez por titular (clave única) |
| `login_alert` | Sesión nueva (JWT con `session_id` nuevo y `amr` de los últimos 15 minutos): contraseña, Google o enlace | Una por sesión; como mucho una cada 10 minutos por titular; no se envía si hay una bienvenida reciente |
| `password_changed` | La acción del servidor cambia la contraseña y Supabase Auth confirma el cambio | Una por cambio; tope diario 10 |
| `mfa_enabled` | Auth refleja un factor TOTP verificado reciente | Una por factor; tope diario 10 |
| `mfa_disabled` | La acción del servidor retira un factor TOTP verificado del titular con un código vigente | Una por factor; tope diario 10 |
| `auth_signup` / `auth_recovery` | Alta y «¿Has olvidado tu contraseña?», solo si la acción de acceso los envía por Resend en lugar de Supabase | Tope diario 10 por titular y tipo; los límites por IP y correo los pone la acción de acceso |

Criterios:

- **Todo se decide en el servidor** con el usuario verificado (`getUser`) y las claims del JWT verificado (`getClaims`). La frescura del inicio de sesión usa solo factores primarios: un TOTP posterior no cuenta.
- **Solo si la operación sale bien**: contraseña y 2FA desactivada se avisan desde la acción que hace el cambio (`security-ops.ts`), así nadie puede provocar avisos sin un cambio real.
- **Tras responder** (`after()` de `next/server`): un fallo de correo nunca rompe ni retrasa el flujo de la persona.
- **Topes**: además de las ventanas, `email_log_claim` impone un máximo en 24 h por titular y tipo (20 por defecto, nunca más de 50).
- **Aviso de inicio de sesión**: fecha y hora en Europe/Madrid, método y navegador y sistema aproximados deducidos del User-Agent (solo textos fijos de una lista, nunca el User-Agent en bruto). **Sin IP.**
- **Idioma (D-066)**: los correos de acceso (`auth_signup`, `auth_recovery`) y los de cuenta (bienvenida, aviso de inicio de sesión, contraseña cambiada, 2FA activada y desactivada) existen en inglés y en español. El idioma es el de la petición (cookie `ecc_lang`, si no `Accept-Language`, por defecto inglés): lo decide el servidor, nunca el cuerpo del formulario. Las funciones de `account-emails.ts` reciben `lang`; sin él, español, byte a byte igual que antes. Los correos de acceso van a la dirección guardada en la cuenta (la que devuelve Auth), no a la escrita en el formulario.
- **Sin `SUPABASE_SERVICE_ROLE_KEY` no se envía** ningún correo de cuenta: sin registro no se puede garantizar «una sola vez». Los correos de acceso (`auth_*`) son la excepción prevista: si `email_log` no responde, `failOpenStore` los envía igualmente para no dejar a nadie sin enlace.
- El texto de los correos no promete funciones que el área privada no tenga. La lista de la bienvenida y las rutas de los botones (`ACCOUNT_PATHS` en `src/server/email/templates.ts`) se ajustan en un solo sitio cuando U4 y U6 fijen las URL definitivas.

### Recordatorios de plazos (plataforma, D6)
- Tipo `deadline_reminder` (`email_log`), plantilla `renderDeadlineReminderEmail` en `src/server/email/templates.ts`, en inglés y español según la preferencia guardada con el aviso (`deadline_alert_prefs.lang`).
- Los envía el trabajo diario `deadline_reminders` (`src/server/cron/jobs/deadline-reminders.ts`, ver docs/OPERATIONS.md) solo a miembros que activaron un tema y con el derecho `avisos_correo`. Un correo por persona y empresa con los plazos que tocan; cada plazo se reserva con `email_log_claim` (clave `dl:<empresa>:<plazo>:<fecha>`), así que repetir la llamada no duplica. El registro guarda contadores, nunca direcciones.
- Un plazo propio sale rotulado con quién lo añadió («Añadido por ti», «Añadido por Marta», «Añadido por un miembro»). Título, nombre de quien lo añadió, nombre del destinatario y razón social (también en el asunto) pasan por `cleanUserText` (de TEAM): sin direcciones de texto, controles ni invisibles, sin «://» ni dominios que un cliente de correo enlace.
- Cada correo recuerda que es una estimación a partir de los datos introducidos, no un aviso de ninguna Administración.

## Código

| Archivo | Para qué |
| --- | --- |
| `src/server/email/resend.ts` | Transporte (`resendRequest`), `sendEmail`, remitente y validación de direcciones |
| `src/server/email/layout.ts` | Plantilla base: tablas, botón VML de Outlook, preheader, modo oscuro, texto plano, escape |
| `src/server/email/templates.ts` | Bienvenida, aviso de inicio de sesión, contraseña cambiada, 2FA activada y desactivada; ejemplos para pruebas |
| `src/server/email/auth-templates.ts` | Las seis plantillas de Supabase Auth (en español) y `renderAccessEmail` (alta y contraseña nueva con enlace a `/auth/confirm/`, en inglés y en español según `lang`: el de la petición, cookie `ecc_lang`) |
| `src/server/email/deliver.ts` | Reservar (`email_log_claim`) → enviar → anotar resultado; dependencias inyectadas |
| `src/server/email/account-emails.ts` | Qué correo toca en cada evento y programación con `after()` |
| `src/server/email/session-events.ts`, `amr.ts`, `user-agent.ts` | Reglas puras de cuándo avisar y descripción aproximada del navegador |
| `src/server/email/security-ops.ts` | Cambio de contraseña y retirada del 2FA con aviso solo si salen bien (validación y llamadas a Auth inyectadas) |
| `src/server/email/service-db.ts` | Cliente service role solo para `email_log` (provisional, ver «Pendiente») |

Marca: nombre y buzón salen de `src/content/site.ts`. Colores de la marca (el propietario mantuvo la paleta original): tinta `#1b1512`, coral `#f2462e` y crema `#fbf5ec`; el botón lleva texto tinta sobre coral (4,90:1, el blanco no llega a 4,5:1) y los enlaces coral oscuro `#c8341f` (5,29:1 sobre blanco). Contrastes en `tests/unit/email-brand-colors.test.ts`. Logotipo: `public/brand/icon-192.png`, el aprobado, a 40 px. Una prueba falla si cualquier asunto, HTML, texto plano, plantilla de Supabase o archivo del código de correo contiene la marca, el dominio o un remitente de la plataforma de origen.

## Variables de entorno

| Variable | Valor | Notas |
| --- | --- | --- |
| `RESEND_API_KEY` | Clave de Resend con permiso **Sending access** y restringida al dominio | Secreto. Nunca en el repositorio. Sin ella no se envía nada. |
| `EMAIL_FROM` | Remitente en un dominio verificado en Resend, p. ej. el que ya figura en `.env.example`: `European Commerce Compliance <solicitudes@asesoriafiscalecommerce.es>` | Obligatoria para enviar. Sin valor por defecto. |
| `EMAIL_REPLY_TO` | `comercial@asesoriafiscalecommerce.es` | Opcional; es el valor por defecto. |
| `EMAIL_TEAM_TO` | `comercial@asesoriafiscalecommerce.es` | Solo avisos del formulario. |
| `SEND_CLIENT_CONFIRMATION` | `true` o `false` | Solo avisos del formulario (D-013). |
| `SUPABASE_SERVICE_ROLE_KEY` y `NEXT_PUBLIC_SUPABASE_URL` | Los del proyecto Supabase de ECC | Necesarias para el registro `email_log`. |
| `NEXT_PUBLIC_SITE_URL` | `https://asesoriafiscalecommerce.es` | Base de los enlaces y del logotipo. |

Decisión para el propietario: los correos de cuenta saldrían con el mismo `EMAIL_FROM` que los avisos del formulario. Si prefieres un remitente propio para ellos (por ejemplo `notificaciones@` en el mismo dominio), basta con cambiar `EMAIL_FROM`; no hace falta crear un buzón para enviar, pero sí que el dominio esté verificado, y las respuestas ya van a `EMAIL_REPLY_TO`.

## Pasos del propietario: verificar el dominio en Resend

1. Entrar en resend.com y abrir **Domains → Add Domain**. Dominio: `asesoriafiscalecommerce.es`. Región: la de la Unión Europea, para que los datos de los correos se traten allí.
2. Resend muestra los registros DNS exactos (SPF, DKIM y, opcionalmente, un MX de retorno). Copiarlos tal cual en la zona DNS del dominio (en hPanel de Hostinger, **Dominios → DNS / Servidores de nombres**). No inventar ni retocar valores.
3. Añadir también un registro DMARC (`_dmarc`), por ejemplo `v=DMARC1; p=none; rua=mailto:comercial@asesoriafiscalecommerce.es`, y endurecerlo cuando se vea que los correos pasan SPF y DKIM.
4. Volver a Resend y pulsar **Verify**. La propagación puede tardar desde minutos hasta unas horas.
5. **API Keys → Create API Key** con permiso **Sending access** y restringida a ese dominio. Si se quiere poder revocar por separado, crear una clave distinta para el SMTP de Supabase (apartado siguiente).
6. Cargar `RESEND_API_KEY` y `EMAIL_FROM` en las variables de entorno de la app Node (hPanel → Avanzado → Variables de entorno), nunca en el repositorio.
7. Aceptar el DPA de Resend en su panel. Resend actúa como encargado del tratamiento (recibe dirección, nombre si lo hay y contenido). Pendiente de revisión jurídica: reflejarlo en la política de privacidad.
8. Probar en staging con una cuenta propia antes de activar nada en producción.

## Pasos del propietario: panel de Supabase

Con el alta y la contraseña nueva enviados por la app (`auth_signup` / `auth_recovery`) no hacen falta SMTP ni plantillas en el panel para esos dos correos. Los pasos siguientes sirven para el resto de correos de Supabase Auth (enlace mágico, cambio de correo, invitación, reautenticación) y para el modo en que Supabase envía el alta y la recuperación.

1. **Authentication → Emails → SMTP Settings** → activar «Enable custom SMTP» (guía de Resend: <https://resend.com/docs/send-with-supabase-smtp>):
   - Host: `smtp.resend.com`
   - Port: `465`
   - Username: `resend`
   - Password: una clave API de Resend de solo envío
   - Sender email: la dirección de `EMAIL_FROM`
   - Sender name: `European Commerce Compliance`
2. **Authentication → Emails → Templates**: pegar el contenido de cada archivo de `supabase/templates/` con el asunto de la tabla.

| Plantilla en el panel | Archivo | Asunto |
| --- | --- | --- |
| Confirm sign up | `confirmation.html` | Confirma tu correo en European Commerce Compliance |
| Invite user | `invite.html` | Te han invitado a European Commerce Compliance |
| Magic link | `magic_link.html` | Tu enlace para entrar en European Commerce Compliance |
| Change email address | `email_change.html` | Confirma el cambio de correo |
| Reset password | `recovery.html` | Crea una contraseña nueva |
| Reauthentication | `reauthentication.html` | Tu código de confirmación |

3. **Security notifications** de Supabase (Authentication → Emails → Notifications: `password_changed_enabled`, `mfa_factor_enrolled_enabled`, `mfa_factor_unenrolled_enabled`): **ACTIVARLAS** (decisión de la revisión de seguridad de U6; coherente con `docs/AUTH-GOOGLE.md`). Las acciones de ECC envían sus propios avisos por Resend, pero quien llama directamente a la API de Supabase con su sesión (un cambio de contraseña o de factor hecho sin pasar por la plataforma) no pasa por ellas: el aviso de Supabase es la única red de seguridad para ese camino. Un aviso duplicado en el camino normal es el precio aceptado; no desactivarlas para evitarlo.
   - **Require current password when updating** (Authentication → Sign In / Providers → Email; `update_password_require_current_password`): **activado**, como en `docs/AUTH-GOOGLE.md`. La plataforma no cambia la contraseña desde la sesión abierta: manda el enlace de recuperación al correo de la cuenta (pestaña Seguridad), y las sesiones nacidas de un enlace del correo están exentas, así que ese flujo sigue funcionando.
   - **Segundo factor: solo TOTP.** La plataforma solo conoce y gestiona factores TOTP verificados ("Desactivar" prueba el código contra cada uno y los retira todos). Dejar **desactivados** los factores de teléfono y WebAuthn en Authentication → Sign In / Providers → Multi-Factor: un factor de otro tipo no se vería ni se retiraría desde la pantalla de Seguridad y dejaría la cuenta con un segundo factor invisible.
4. **Authentication → URL Configuration**: Site URL `https://asesoriafiscalecommerce.es` y, entre las Redirect URLs, `https://asesoriafiscalecommerce.es/auth/callback/`. Si el staging usa Basic Auth, `/auth/callback` y `/auth/confirm` deben quedar exentos (PLATFORM-PORT.md).
5. **Authentication → Providers → Email**: «Confirm email» activado.

Las plantillas son HTML generado, sin comentarios condicionales ni botón VML (el motor de plantillas de Supabase puede quitar los comentarios). Logotipo y enlaces fijos a producción. Variables de Supabase usadas: `{{ .ConfirmationURL }}`, `{{ .Token }}`, `{{ .Email }}` y `{{ .NewEmail }}` (<https://supabase.com/docs/guides/auth/auth-email-templates>). Para regenerarlas tras un cambio de diseño:

```sh
UPDATE_EMAIL_TEMPLATES=1 npx vitest run tests/unit/email-auth-templates.test.ts
```

Una prueba comprueba que los archivos coinciden con `auth-templates.ts`.

## Seguimiento de Resend y enlaces de Supabase

- En Resend, el seguimiento de clics y de aperturas del dominio debe quedar **desactivado**. El de clics reescribe los enlaces y rompería los de `/auth/confirm/?token_hash=…`; el de aperturas inserta un píxel que no aporta nada a un correo de seguridad.
- Las plantillas de Supabase que usan `{{ .ConfirmationURL }}` (enlace mágico, cambio de correo, invitación y el modo en que Supabase envía el alta y la recuperación) siguen el flujo PKCE por defecto: el enlace solo se canjea en el mismo navegador que lo pidió. Quien abra el correo en otro dispositivo verá un error. Los correos de alta y recuperación enviados por la app (`/auth/confirm/` con `token_hash`) no tienen esa limitación. **Tarea de U4**: decidir si las plantillas usan `{{ .TokenHash }}` con `/auth/confirm/` en lugar de `{{ .ConfirmationURL }}`.

## Pendiente

- **Tabla y función** (`email_log`, `email_log_claim`): las escribe la unidad U2; `deliver.ts` usa los mismos nombres y parámetros que la plataforma de origen (`p_user_id`, `p_kind`, `p_dedupe_key`, `p_window_seconds`, `p_quiet_kinds`, `p_max_attempts`, `p_daily_max`) y actualiza el resultado como `service_role`. Al integrar, comprobar que la migración los define igual y que `kind` admite los siete tipos de `EMAIL_KINDS`.
- **Cliente de servicio**: `service-db.ts` lee `NEXT_PUBLIC_SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` directamente; sustituirlo por el cliente común de `src/lib/supabase/` cuando exista.
- **Dependencias del acceso**: `security-ops.ts` recibe por inyección la política de contraseñas, el formato del código TOTP y las llamadas a Auth; U4 las conecta con sus módulos. `amr.ts` es una copia mínima que debe unificarse con el módulo de reautenticación cuando llegue.
- **Rutas** de los botones (`ACCOUNT_PATHS`) y contenido de la bienvenida: confirmar con U4 y U6.
- **No verificado**: envío real por Resend de punta a punta, verificación del dominio, visualización en Gmail, Outlook y Apple Mail, y que el logotipo `public/brand/icon-192.png` se sirva sin la contraseña de staging a los clientes de correo (en producción no hay Basic Auth).
