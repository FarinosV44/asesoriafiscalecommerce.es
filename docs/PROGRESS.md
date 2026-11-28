# Progreso

Actualizado: 2026-11-28 · Rama: `develop` · Versión: 0.1.0

## Posición actual
Hito 1 (identidad y home) y buena parte de los hitos 2 y 3 de la Fase 1 implementados y navegables en local. **No publicado en GitHub**: la sesión no obtuvo permiso de escritura sobre el repositorio (ver Bloqueos).

## Hecho (verificado)
- Logotipo redibujado en vectorial y variantes: horizontal, monograma, negativo, monocromo, favicon, iconos 180/192/512, imagen social (`public/brand/`, `public/og.png`).
- Sistema de diseño (tokens de Mobility: crema, tinta, coral; Outfit + Inter autoalojadas).
- Cabecera con mega menú, menú móvil, pie, aviso de cookies sin analítica.
- Home completa con presupuesto rápido en portada.
- 23 páginas comerciales con plantilla única: 8 servicios, 6 países, 4 marketplaces, 5 soluciones; índices de cada sección.
- 5 herramientas: evaluador integral, OSS/IOSS, EPR y envases, GPSR, auditoría jurídica básica. Resultado sin registro, imprimible, convertible en solicitud sin repetir datos.
- Embudos: presupuesto rápido (3 pasos, resumen, atrás, conserva selección no personal), herramienta → presupuesto, contacto exprés con urgencia.
- Solicitudes: validación Zod, antispam (honeypot + tiempo + límite por IP), referencia única `ECC-AAAAMMDD-XXXXXX`, almacenamiento de respaldo antes del correo, correo estructurado al equipo vía SMTP, confirmación al cliente desactivable, listado privado `/interno/solicitudes/` con autenticación básica.
- SEO técnico: metadatos únicos, canonical, hreflang es-ES/x-default, Open Graph, JSON-LD (ProfessionalService, Service, FAQPage, BreadcrumbList, WebApplication), sitemap, robots, `llms.txt`, noindex global fuera de producción.
- Pruebas: 13 unitarias y 5 E2E en verde; build sin avisos; sin errores de consola en 7 páginas × 3 anchos.
- Capturas 1440/768/390 en `docs/screenshots/v0.1.0/`.

## Bloqueos
1. **Escritura en GitHub denegada** en esta sesión: sin push, sin lectura de issues por API, sin actualizar ni cerrar issues. El trabajo está en commits locales y en el paquete git entregado.
2. **Los 39 issues no se han podido leer** (API no disponible sin acceso al repositorio). El plan se basa en el prompt maestro y en el cambio de estrategia. Hay que conciliarlo con los issues en cuanto haya acceso.
3. SMTP, Search Console, analítica y hosting/staging: requieren credenciales y autorización.
4. Revisión jurídica de todo el contenido y de las reglas (docs/LEGAL-REVIEW.md).
5. Datos del prestador para aviso legal y privacidad.

## Siguiente paso
1. Dar acceso de escritura al repo y publicar la rama `develop` (o aplicar el bundle).
2. Leer los 39 issues, rellenar `docs/ISSUES-TRACKER.md` y ajustar el plan.
3. Estudio de competidores y palabras clave con datos reales (DinoRANK / Search Console) → ampliar páginas (Polonia, Portugal, Bélgica, WooCommerce, Miravia, dropshipping, DAC7…).
4. Staging protegido (Vercel u otro) con almacenamiento persistente de solicitudes (el sistema de ficheros de Vercel es efímero).
