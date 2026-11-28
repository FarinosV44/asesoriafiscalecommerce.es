# Despliegue en Hostinger — staging.asesoriafiscalecommerce.es

Estado: **preparado, no desplegado**. Falta acceso a Hostinger (conector de Hostinger en claude.ai, o acceso SSH/hPanel) y la clave de Resend.

## Qué necesita la app
- Node.js 22 o superior. Comandos: `npm ci`, `npm run build`, `npm start` (escucha en `PORT`, por defecto 3000).
- Un directorio persistente para solicitudes **fuera** del directorio de la app (`LEADS_DIR`), para que sobreviva a cada despliegue.

## Opción A — Node.js Web App de Hostinger (planes Business/Cloud)
1. En hPanel, crear la app Node.js para el subdominio `staging.asesoriafiscalecommerce.es` y conectarla al repositorio `FarinosV44/asesoriafiscalecommerce.es`, rama `develop`.
2. Versión de Node 22, comando de compilación `npm run build`, comando de arranque `npm start`.
3. Variables de entorno (sección de la app):

| Variable | Valor en staging |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | `https://staging.asesoriafiscalecommerce.es` |
| `SITE_ENV` | `staging` (todo `noindex` y `robots.txt` bloquea) |
| `INDEX_UNREVIEWED` | `false` |
| `STAGING_USER` / `STAGING_PASSWORD` | usuario y contraseña para ver la web |
| `ADMIN_USER` / `ADMIN_PASSWORD` | acceso a `/interno/solicitudes/` (distintos de los anteriores) |
| `LEADS_DIR` | ruta absoluta fuera de la app, p. ej. `/home/<usuario>/ecc-data/leads` |
| `RESEND_API_KEY` | clave de Resend (la misma cuenta que Mobility o una nueva) |
| `EMAIL_FROM` | `European Commerce Compliance <solicitudes@asesoriafiscalecommerce.es>` (dominio verificado en Resend) |
| `EMAIL_TEAM_TO` | `info@praetoriaabogados.es` |
| `EMAIL_REPLY_TO` | `info@praetoriaabogados.es` |
| `SEND_CLIENT_CONFIRMATION` | `false` hasta comprobar el primer envío; después `true` |

4. DNS: el subdominio `staging` apunta a la app (lo crea hPanel si el dominio está en Hostinger).
5. SSL: activar el certificado gratuito del subdominio.

## Opción B — VPS de Hostinger
Node 22 + PM2 + Nginx como proxy inverso con TLS (Let's Encrypt). `pm2 start npm --name ecc-staging -- start`, variables en un `.env.local` con permisos 600 y `LEADS_DIR=/var/lib/ecc/leads`.

## Resend
1. Añadir el dominio `asesoriafiscalecommerce.es` en Resend y crear en Hostinger los registros DNS que indique (SPF, DKIM y, recomendado, DMARC).
2. Crear una API key con permiso solo de envío.
3. Probar: enviar una solicitud desde staging y comprobar en `/interno/solicitudes/` que «correo equipo» pone `enviado`.

## Producción (más adelante, con autorización)
Mismo proceso con `SITE_ENV=production`, sin `STAGING_USER`, y `NEXT_PUBLIC_SITE_URL=https://asesoriafiscalecommerce.es`. El contenido no aprobado seguirá con `noindex`.
