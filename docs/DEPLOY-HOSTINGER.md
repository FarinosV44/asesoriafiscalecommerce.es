# Despliegue en Hostinger (Node.js Web App)

Estado: **listo para desplegar** desde la rama `main` (versión 0.3.0). Compila con el mismo script que usa Hostinger y pasa las pruebas unitarias y E2E.

## Qué necesita la app
- Node.js 22 (`.nvmrc`). Mínimo 22.6: el `prebuild` (puerta de lanzamiento) lee `.ts` con `--experimental-strip-types`. **Comprueba la versión en el panel**: en Mobility el builder de Hostinger venía en Node 20 aunque el proyecto pedía otra (L-014 de Mobility).
- Comandos: instalación `npm ci`, compilación `npm run build` (ya es `next build --webpack`), arranque `npm start` (escucha en `PORT`).
- Solicitudes web (D-087): el almacén principal es **Supabase** (tabla `web_leads`, migración `20261207220000_web_leads.sql`, que aplica el propietario antes de desplegar). Con `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY` puestas no se pierde ninguna solicitud en un despliegue. Comprueba `/api/health/`: `leadsDb` debe ser `true`.
- Una carpeta persistente para la copia de respaldo de las solicitudes **fuera** del directorio de la app (`LEADS_DIR`). Recomendada; es opcional si Supabase está configurado, y obligatoria si no lo está (sin ella las solicitudes se pierden en cada despliegue).

## Por qué webpack y 4 CPUs (aprendido en Mobility)
- Con Turbopack, el build de Hostinger revienta en `globals.css` (`TurbopackInternalError … node process exited`): Turbopack lanza PostCSS en un proceso aparte y Hostinger no deja conectarlo. Por eso `npm run build` usa `--webpack` (L-002 de Mobility).
- El builder dice tener unos 60 CPUs pero limita los hilos por proceso: con 60 workers aborta con `os error 11`. `next.config.ts` fija 4; si hiciera falta, se cambia con la variable `NEXT_BUILD_CPUS`.

## Pasos en hPanel
1. Sitios web → Añadir sitio web → **Node.js Web App**. Elige el dominio (`staging.asesoriafiscalecommerce.es` para pruebas o `asesoriafiscalecommerce.es` para producción).
2. Conecta GitHub y elige el repositorio `FarinosV44/asesoriafiscalecommerce.es`, rama **`main`**. Cada push a `main` vuelve a desplegar.
3. Framework: Next.js. Node 22. Compilación `npm run build`. Arranque `npm start`.
4. Variables de entorno:

| Variable | Staging | Producción |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | `https://staging.asesoriafiscalecommerce.es` | `https://asesoriafiscalecommerce.es` |
| `SITE_ENV` | `staging` (todo `noindex`) | `production` |
| `HOLD_UNREVIEWED` | vacío (staging ya es `noindex`) | vacío: todo se indexa (D-039). `true` vuelve a cerrar lo no revisado. `INDEX_UNREVIEWED` ya no se usa |
| `STAGING_USER` / `STAGING_PASSWORD` | usuario y contraseña para ver la web | vacíos |
| `ADMIN_USER` / `ADMIN_PASSWORD` | acceso a `/interno/solicitudes/` | igual, distintos de los de staging |
| `LEADS_DIR` | copia de respaldo de las solicitudes: ruta absoluta fuera de la app, p. ej. `/home/<usuario>/ecc-data/leads` (opcional con Supabase configurado, D-087) | igual |
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` | proyecto de Supabase de ECC (nunca el de AFD). Con las tres, las solicitudes web se guardan en la tabla `web_leads` (D-087); la clave de servicio solo se usa en el servidor | igual |
| `RESEND_API_KEY` | clave de Resend con permiso solo de envío | igual |
| `EMAIL_FROM` | `European Commerce Compliance <solicitudes@asesoriafiscalecommerce.es>` | igual |
| `EMAIL_TEAM_TO` / `EMAIL_REPLY_TO` | `comercial@asesoriafiscalecommerce.es` | igual |
| `SEND_CLIENT_CONFIRMATION` | `false` hasta comprobar el primer envío | `true` |
| `NEXT_PUBLIC_SISTER_LIVE` | `false` | `false` hasta que asesoriafiscaldigital.es responda; entonces `true` y recompilar (es de compilación). Enciende la derivación a Asesoría Fiscal Digital (D-044) |
| `TRUSTED_PROXY_HOPS` | `1` (un dígito de 0 a 5): proxies de confianza delante de la app. Se usa la entrada de `X-Forwarded-For` que está a esa distancia desde la derecha; `0` = solo `X-Real-IP`. **Verifica la cadena de Hostinger en staging antes de producción** (ver debajo) | igual, tras verificarlo |
| `TEAM_INVITE_TOKEN_SECRET` | secreto aleatorio de 32 caracteres o más, distinto del de producción (`node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`). **Obligatorio**: sin él no se crean, consultan ni aceptan invitaciones de equipo (falla cerrado y lo registra una vez en el log, sin el valor). El valor de desarrollo del repositorio solo se usa con `NODE_ENV` development/test y `SITE_ENV` distinto de `production`. Cambiarlo invalida las invitaciones pendientes | igual, otro valor; guárdalo solo en las variables de Hostinger (nunca en el repositorio) |
| `MCP_ALLOWED_ORIGINS` | vacío (solo desarrollo: orígenes de navegador, separados por comas, que pueden llamar a `/api/mcp/` además del propio sitio) | vacío |
| `NEXT_PUBLIC_GA_ID` | `off` | vacío: usa G-LGXYJQYT6K (D-055). `off` la desactiva |
| `PDF_INSPECT_TIMEOUT_MS` | vacío (4000 ms) | vacío. Plazo de reloj del hilo que revisa y reescribe cada PDF subido (D-078; entero entre 1000 y 10000, otro valor se ignora). Súbelo solo si el servidor está tan cargado que PDF legítimos se rechazan por plazo (`reason: timeout`). Ese hilo carga `@cantoo/pdf-lib` desde `node_modules` con `process.cwd()` como raíz: arranca la app (`npm start`) desde la carpeta del proyecto y deja `node_modules` instalado (`npm ci`) |

5. SSL: activa el certificado gratuito. La web envía HSTS, así que no la sirvas por HTTP.

## Verificar la IP del cliente (límites de uso)

`/api/leads` (5 solicitudes cada 10 min por IP) y `/api/mcp` (60/min, 1.000 llamadas/día y 20 enlaces cada 10 min por IP) toman la IP de `X-Forwarded-For` (`src/lib/client-ip.ts`). **No está verificado cómo encadena Hostinger sus proxies.** En staging, antes de producción:

1. Envía varias peticiones al formulario con `X-Forwarded-For: 6.6.6.6` inventada y comprueba que el límite sigue contando por tu IP real (la inventada va a la izquierda y se ignora).
2. Si ves en el registro `rate_limit_skipped`, la IP que llega es privada, de loopback o no válida: la cadena no es la supuesta y **no se limita por IP** (el formulario conserva honeypot y tiempo mínimo; el MCP aplica un techo compartido). Ajusta `TRUSTED_PROXY_HOPS` (p. ej. `2` con CDN y proxy) hasta que desaparezca.
3. Un valor que no sea un dígito de 0 a 5 se ignora con un aviso al arrancar y vale `1`.
4. **Prueba desde dos IP públicas distintas** (por ejemplo, la red de casa y los datos del móvil): agota el límite desde la primera (6 envíos seguidos del formulario) y comprueba que la segunda puede enviar. Si la segunda también recibe el error de demasiados envíos, todos comparten contador porque delante hay un proxy o CDN con IP pública: sube `TRUSTED_PROXY_HOPS` (p. ej. `2`) y repite. El aviso `rate_limit_skipped` no salta en este caso, porque la IP del proxy es pública.

## Límites de intentos en el borde (R1, D-077)
Los límites de la app están en memoria (por instancia, uno por ámbito) y el tope diario por dirección de los correos de acceso es además persistente (RPC `auth_access_sends_today`, migración `20261207180000`). Frenan el abuso desde pocas IP, pero **un atacante distribuido** (muchas IP, cada una dentro de su cupo) sigue pudiendo gastar el cupo de una dirección concreta. Recomendación de despliegue, fuera del alcance de la app:
- **Nginx `client_max_body_size 25m`** (si hay Nginx delante) en las rutas de subida (`/api/app/upload/ventas/` y `/api/app/upload/documentos/`). El valor por defecto de Nginx es 1 MB y cortaría con un 413 del propio Nginx cualquier archivo de Amazon o Shopify (hasta 20 MB más la sobrecarga del multipart, 64 KB) antes de llegar a la aplicación; el CSV genérico (5 MB) y los documentos (10 MB) también. Pon el tope en 25 MB solo en esas rutas; la aplicación vuelve a limitar el cuerpo por fuente y cuenta las partes del multipart antes de leerlo.
- **Nginx `limit_req`** (si hay Nginx delante) sobre `/registro/`, `/recuperar/` y `/acceso/`, p. ej. `limit_req_zone $binary_remote_addr zone=auth:10m rate=30r/m;` con `limit_req zone=auth burst=10 nodelay;`, y una zona aparte, más estricta, para los POST (acciones de servidor). Comprueba que la IP que ve Nginx es la del cliente (`TRUSTED_PROXY_HOPS`, apartado anterior).
- **CAPTCHA** (Turnstile o equivalente) en registro y recuperación si se observan abusos distribuidos: la validación debe hacerse en el servidor antes de `limited()`. No se activa sin decisión del propietario (servicio externo y política de privacidad).
- Aplicar la migración `20261207180000_auth_rate_persist.sql` ANTES de desplegar el código que la usa; sin ella la consulta persistente falla y la app sigue solo con los límites en memoria (aviso `auth_access_persist_unavailable` en el registro).

## Verificar `X-Forwarded-Host` (acciones de servidor)

Las acciones de servidor, y la comprobación de origen del panel y de la aceptación de condiciones (`src/server/request-origin.ts`), comparan la cabecera `Origin` con el primer valor de `X-Forwarded-Host` y, solo si falta, con `Host` (la regla de Next). **No está verificado qué cabeceras pone Hostinger delante de la app.** En staging, antes de producción, haz una acción de servidor real (por ejemplo, cerrar sesión o aceptar condiciones, y con un administrador de prueba una acción de `/admin/`) desde el dominio público. Si falla con 404 o con «Invalid Server Actions request», el proxy no reenvía el dominio público en `X-Forwarded-Host` (o lo cambia): corrígelo en el proxy (la comprobación del panel no consulta `allowedOrigins`). No se debe desactivar la comprobación.

## Orden de despliegue de las condiciones (LEGAL-2, D-072)
La versión vigente de las condiciones vive en dos sitios que deben cambiar a la vez: `TERMS_VERSION` (`src/content/site.ts`, la usa la aplicación) y `app_private.current_terms_version()` (la usa la base de datos: `accept_terms` y las políticas `terms_required_*` que exigen la aceptación vigente para escribir). Una prueba (`tests/unit/terms-migration.test.ts`) impide fusionar una sin la otra. Al publicar una versión nueva:
1. Una migración nueva redefine `app_private.current_terms_version()` con la fecha nueva. Se aplica **en el mismo despliegue** que el código con el `TERMS_VERSION` nuevo: primero la migración (`supabase db push` contra el proyecto de ECC, nunca el de AFD) y, en cuanto termina, el despliegue de la aplicación en Hostinger.
2. Entre los dos pasos hay una ventana corta: con la base ya en la versión nueva y la aplicación todavía en la anterior, nadie puede aceptar (la aplicación ofrece la versión vieja y la base la rechaza) ni escribir. Por eso se hace con poco tráfico y sin pausas. Al revés (aplicación nueva con la base vieja) también se bloquea todo, así que no se despliega la aplicación antes que la migración.
3. Tras el despliegue, todos (también los usuarios existentes) vuelven a pasar por `/aceptar-condiciones/`. Mientras no aceptan pueden leer y exportar sus datos, pero no escribir.
4. Reversión: aplicar `supabase/rollback/<migración>.down.sql` de la migración de versión y volver a desplegar el código anterior.

La primera migración de condiciones (`20261206170000_terms.sql`) va después de todas las que crean tablas del cliente; las tablas nuevas en las que el cliente escriba necesitan su política `terms_required_*` (lo exige `tests/unit/terms-rls.test.ts`).

## Comprobar el despliegue
1. Abre `https://<dominio>/api/health/`. No pide contraseña y solo devuelve booleanos. Debe dar `"ok": true` y `"missing": []`. Si algo falta, `missing` dice el **nombre** de la variable.
2. Abre la web (con la contraseña de staging) y envía una solicitud de prueba desde `/presupuesto/`.
3. En `/interno/solicitudes/` comprueba que «correo equipo» pone `enviado`. Si pone pendiente, se puede reenviar desde ahí.

## Resend
1. Añade el dominio `asesoriafiscalecommerce.es` en Resend y crea en Hostinger los registros DNS que indique: SPF, **DKIM (`resend._domainkey`)** y DMARC. En Mobility, uno de los dominios no tenía el DKIM de Resend y los correos acababan en spam de Microsoft 365.
2. Prueba también con una dirección de Gmail, no solo con `comercial@asesoriafiscalecommerce.es`.
3. Correo de contacto (D-067): el propietario debe **crear el buzón `comercial@asesoriafiscalecommerce.es`** en Hostinger (correo del dominio) antes de publicar. En las variables de Hostinger (staging y producción), `EMAIL_TEAM_TO` y `EMAIL_REPLY_TO` hoy valen `info@praetoriaabogados.es`: hay que **sustituirlas por `comercial@asesoriafiscalecommerce.es`**. No las dejes vacías: el envío seguiría funcionando con esa dirección por defecto, pero `/api/health` y el panel mostrarían el correo al equipo como «sin configurar». Dejar el valor antiguo desviaría los avisos y las respuestas al buzón anterior. Resend necesita el dominio `asesoriafiscalecommerce.es` **verificado** (paso 1) para enviar desde `EMAIL_FROM`; el buzón que recibe es aparte y Resend no lo crea. Comprueba que los registros **MX del dominio apuntan al proveedor del buzón** (Hostinger): el MX que pide Resend es solo para los rebotes (subdominio `send`) y no debe sustituir al del correo entrante. Antes de publicar, **envía un mensaje de prueba** a `comercial@asesoriafiscalecommerce.es` desde una cuenta externa (Gmail) y comprueba que llega, y que una solicitud de prueba de `/presupuesto/` también llega a ese buzón.

## Opción B: VPS de Hostinger
Node 22, PM2 y Nginx como proxy inverso con TLS (Let's Encrypt). `npm ci && npm run build`, `pm2 start npm --name ecc -- start`, variables en `.env.local` con permisos 600 y `LEADS_DIR=/var/lib/ecc/leads`.

## Producción
Mismo proceso con `SITE_ENV=production`, sin `STAGING_USER` y con `NEXT_PUBLIC_SITE_URL=https://asesoriafiscalecommerce.es`. Antes, la revisión jurídica (docs/LEGAL-REVIEW.md): el contenido no aprobado sigue con `noindex` aunque la web sea pública.

Antes de abrir la plataforma (`NEXT_PUBLIC_PLATFORM_OPEN`), ajustes del proyecto de Supabase de ECC en `docs/AUTH-GOOGLE.md` (apartado 2): confirmación de correo, duración del OTP, **«Require current password when updating» activado**, notificaciones de seguridad `password_changed_enabled`, `mfa_factor_enrolled_enabled` y `mfa_factor_unenrolled_enabled`, y ningún hook «Before User Created» lento. Valorar un CAPTCHA en el alta y la recuperación (docs/PLATFORM-PORT.md, U4).

## Lista de salida a producción (go-live)
Antes de abrir la plataforma al público (propietario, no automatizable):
1. **Puerta de lanzamiento**: `NEXT_PUBLIC_PLATFORM_OPEN=true npm run release:gate` debe terminar con código 0 (D-069). Necesita Node 22.6 o superior (usa `--experimental-strip-types`; la 22.12 de Hostinger vale), igual que el `prebuild`. Además `next.config.ts` hace fallar la compilación con el interruptor encendido y funciones sin construir, y `platformOpen` y `billingEnabled()` lo comprueban en ejecución (docs/BILLING.md). Si lista funciones sin construir o textos legales sin aprobar (`legal.documents-approved`: `LEGAL_DOCS_REVIEW_STATUS` en `src/content/legal/types.ts` solo pasa a `approved` con el visto bueno del letrado, docs/LEGAL-REVIEW.md), no se abre: se construyen y se marcan en `src/content/feature-build.ts`, o se deja `NEXT_PUBLIC_PLATFORM_OPEN` en `false`. Se ejecuta con el mismo entorno con el que se compila (la variable se incrusta al compilar).
2. Cobro (docs/BILLING.md): Stripe Tax activado, Prices de Control de 29 €/290 € con todo lo que exige (D-070), `STRIPE_PORTAL_CONFIGURATION`, webhook con barra final, cupones restringidos con `applies_to`, probado todo en modo de prueba antes del modo real.
3. `npm run typecheck && npm test && npm run build` en verde y E2E si se tocaron formularios.
4. Revisión jurídica y fiscal pendiente (docs/LEGAL-REVIEW.md) y orden expresa del propietario para el cobro real.

## Comprobar la visibilidad en buscadores e IA (solo en producción)
- `https://asesoriafiscalecommerce.es/robots.txt` debe mostrar `Content-Signal: search=yes, ai-input=yes, ai-train=no`. En staging muestra `Disallow: /` a propósito.
- `/llms.txt`, `/llms-full.txt` y `/.well-known/mcp/server-card.json` responden 200.
- Un agente puede conectarse al MCP en `https://asesoriafiscalecommerce.es/api/mcp/` (solo lectura).
- Mientras el contenido jurídico no esté aprobado, estas vías solo muestran las páginas comerciales. Desde D-039 están abiertas por defecto; `HOLD_UNREVIEWED=true` las vuelve a cerrar.
- Después de publicar: dar de alta el sitemap en Google Search Console y Bing Webmaster Tools. Bing alimenta a ChatGPT y Copilot.
