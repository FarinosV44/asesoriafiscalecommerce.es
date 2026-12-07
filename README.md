# European Commerce Compliance

Web comercial de **European Commerce Compliance** (asesoriafiscalecommerce.es): fiscalidad, EPR, cumplimiento de productos y servicios jurídicos para ecommerce. Respaldo jurídico de Praetoria Abogados; desarrollo de Praetoria Tecnológica.

Fase actual: **Fase 1 — captación, diseño, SEO y conversión** (ver `docs/ROADMAP.md`).

## Verla en local

Requisitos: Node 22 o superior y npm.

```bash
git clone https://github.com/FarinosV44/asesoriafiscalecommerce.es
cd asesoriafiscalecommerce.es
git checkout develop
npm ci
cp .env.example .env.local      # opcional: SMTP y usuario del listado interno
npm run build && npm run start  # o: npm run dev
```

Abre http://localhost:3000.

- Listado privado de solicitudes: http://localhost:3000/interno/solicitudes/ (requiere `ADMIN_USER` y `ADMIN_PASSWORD` en `.env.local`).
- Sin `RESEND_API_KEY` y `EMAIL_FROM` las solicitudes **se guardan** (en Supabase y, como copia de respaldo, en `LEADS_DIR`; D-087) pero **no se envía correo**; el listado lo indica como `no_configurado`.
- Con `STAGING_USER` y `STAGING_PASSWORD` todo el sitio pide contraseña (staging).
- Despliegue en Hostinger: `docs/DEPLOY-HOSTINGER.md`.
- Fuera de `SITE_ENV=production` todo el sitio va con `noindex` y `robots.txt` bloquea el rastreo.

## Scripts

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo |
| `npm run build` / `npm start` | Compilación y servidor de producción |
| `npm run typecheck` | TypeScript estricto |
| `npm test` | Pruebas unitarias (reglas, contenido, validación) |
| `npx playwright test` | E2E de embudos contra `E2E_BASE_URL` (por defecto :3100). Con Chrome del sistema: `CHROME_PATH=/usr/bin/google-chrome` |
| `python3 scripts/brand.py` | Regenera las variantes del logotipo en `public/brand/` |

## Estructura

- `src/content/` contenido tipado y validado (servicios, países, marketplaces, soluciones, herramientas, catálogo de opciones).
- `src/rules/engine.ts` reglas de las herramientas, separadas de la interfaz y versionadas.
- `src/lib/leads/` recepción, almacenamiento de respaldo y correo de solicitudes.
- `src/components/` interfaz (marca, layout, formularios, herramientas, secciones).
- `docs/` estado del proyecto, decisiones, SEO, diseño, revisión jurídica y capturas.
