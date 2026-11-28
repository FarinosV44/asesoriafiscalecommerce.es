# Changelog

## 0.3.0 — 2026-11-28
- Blog en `/blog/` con tres artículos (umbral de 10.000 €, DAC7, stock de Amazon en otros países), datos estructurados `Article`, enlace en el menú y en el sitemap. Borradores pendientes de revisión jurídica: `noindex`.
- Preparado para Hostinger: `next build --webpack` y límite de CPUs del build (`NEXT_BUILD_CPUS`), aprendidos en Mobility.
- `/api/health/` para comprobar el despliegue sin entrar al panel (solo booleanos).
- Cabecera HSTS.
- CI en GitHub Actions: typecheck, pruebas unitarias, build y E2E.

## 0.2.0 — 2026-11-28
- Correo con Resend (implementación de Mobility); confirmación al cliente activable.
- Datos del prestador (PRAETORIA SL) en aviso legal y privacidad.
- Protección de todo el sitio con contraseña para staging; guía de despliegue en Hostinger.
- Tres herramientas nuevas: evaluador de fiscalidad internacional, evaluador Amazon FBA y calculadora de trámites de expansión (reglas `2026.11-r2`).
- Estudio de palabras clave y competidores con DinoRANK; fichas de país orientadas a «IVA en <país>», nueva ficha de Portugal y página Intrastat, ROI y VIES.
- Documento de revisión jurídica para el propietario.
- Home según el issue #5: nuevo H1, CTAs «Solicitar presupuesto» y «Hablar con un especialista», banda oscura de respaldo con trámites más pedidos y sección de modalidades.
- Formularios según #15: «No lo sé», «Diagnóstico integral», correo o teléfono, aviso de que el envío no crea relación profesional.
- Analítica según #18: eventos del embudo solo con consentimiento; GA4 por variable de entorno.
- Reintento de correos pendientes desde el listado interno.
- Issues conciliados en docs/ISSUES-TRACKER.md.

## 0.1.0 — 2026-11-28
Primera versión navegable de la Fase 1: marca, home, 23 páginas comerciales, 5 herramientas, tres embudos, recepción de solicitudes, SEO técnico, pruebas y capturas.
