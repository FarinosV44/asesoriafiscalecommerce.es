# Despliegue en Hostinger (Node.js Web App)

Estado: **listo para desplegar** desde la rama `main` (versión 0.3.0). Compila con el mismo script que usa Hostinger y pasa las pruebas unitarias y E2E.

## Qué necesita la app
- Node.js 22 (`.nvmrc`). Mínimo 20.9. **Comprueba la versión en el panel**: en Mobility el builder de Hostinger venía en Node 20 aunque el proyecto pedía otra (L-014 de Mobility).
- Comandos: instalación `npm ci`, compilación `npm run build` (ya es `next build --webpack`), arranque `npm start` (escucha en `PORT`).
- Una carpeta persistente para las solicitudes **fuera** del directorio de la app (`LEADS_DIR`), para que sobreviva a cada despliegue.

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
| `LEADS_DIR` | ruta absoluta fuera de la app, p. ej. `/home/<usuario>/ecc-data/leads` | igual |
| `RESEND_API_KEY` | clave de Resend con permiso solo de envío | igual |
| `EMAIL_FROM` | `European Commerce Compliance <solicitudes@asesoriafiscalecommerce.es>` | igual |
| `EMAIL_TEAM_TO` / `EMAIL_REPLY_TO` | `info@praetoriaabogados.es` | igual |
| `SEND_CLIENT_CONFIRMATION` | `false` hasta comprobar el primer envío | `true` |
| `NEXT_PUBLIC_GA_ID` | vacío | ID de GA4 cuando se autorice la analítica |

5. SSL: activa el certificado gratuito. La web envía HSTS, así que no la sirvas por HTTP.

## Comprobar el despliegue
1. Abre `https://<dominio>/api/health/`. No pide contraseña y solo devuelve booleanos. Debe dar `"ok": true` y `"missing": []`. Si algo falta, `missing` dice el **nombre** de la variable.
2. Abre la web (con la contraseña de staging) y envía una solicitud de prueba desde `/presupuesto/`.
3. En `/interno/solicitudes/` comprueba que «correo equipo» pone `enviado`. Si pone pendiente, se puede reenviar desde ahí.

## Resend
1. Añade el dominio `asesoriafiscalecommerce.es` en Resend y crea en Hostinger los registros DNS que indique: SPF, **DKIM (`resend._domainkey`)** y DMARC. En Mobility, uno de los dominios no tenía el DKIM de Resend y los correos acababan en spam de Microsoft 365.
2. Prueba también con una dirección de Gmail, no solo con la del despacho.

## Opción B: VPS de Hostinger
Node 22, PM2 y Nginx como proxy inverso con TLS (Let's Encrypt). `npm ci && npm run build`, `pm2 start npm --name ecc -- start`, variables en `.env.local` con permisos 600 y `LEADS_DIR=/var/lib/ecc/leads`.

## Producción
Mismo proceso con `SITE_ENV=production`, sin `STAGING_USER` y con `NEXT_PUBLIC_SITE_URL=https://asesoriafiscalecommerce.es`. Antes, la revisión jurídica (docs/LEGAL-REVIEW.md): el contenido no aprobado sigue con `noindex` aunque la web sea pública.

## Comprobar la visibilidad en buscadores e IA (solo en producción)
- `https://asesoriafiscalecommerce.es/robots.txt` debe mostrar `Content-Signal: search=yes, ai-input=yes, ai-train=no`. En staging muestra `Disallow: /` a propósito.
- `/llms.txt`, `/llms-full.txt` y `/.well-known/mcp/server-card.json` responden 200.
- Un agente puede conectarse al MCP en `https://asesoriafiscalecommerce.es/api/mcp/` (solo lectura).
- Mientras el contenido jurídico no esté aprobado, estas vías solo muestran las páginas comerciales. Desde D-039 están abiertas por defecto; `HOLD_UNREVIEWED=true` las vuelve a cerrar.
- Después de publicar: dar de alta el sitemap en Google Search Console y Bing Webmaster Tools. Bing alimenta a ChatGPT y Copilot.
