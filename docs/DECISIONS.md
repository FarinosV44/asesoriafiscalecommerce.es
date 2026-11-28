# Decisiones

- **D-001 (propietario, 2026-11-28)** Prioridad absoluta a la captación: se ejecuta solo la Fase 1. Lo aplazado mantiene sus issues abiertos.
- **D-002** Stack igual que Work European Mobility: Next.js 16 (App Router), React 19, TypeScript estricto, Tailwind 4, Zod 4. Fuentes Outfit e Inter autoalojadas con @fontsource (sin dependencia de Google Fonts en compilación).
- **D-003** Tokens de diseño, botones, iconos y mapa de Europa reutilizados de Mobility (mismo titular). El mapa se adaptó con origen en Valencia. Ningún dato, credencial, configuración ni regla jurídica de Mobility se ha copiado. *Confirmar que el propietario autoriza publicar ese código en este repositorio público.*
- **D-004** Contenido tipado en `src/content/` validado con Zod; una plantilla para todas las páginas comerciales, sin páginas puerta.
- **D-005** Contenido jurídico con ficha de revisión; sin aprobar ⇒ `noindex` (salvo `INDEX_UNREVIEWED=true`). La marca de revisión no se muestra al visitante; el seguimiento está en docs/LEGAL-REVIEW.md.
- **D-006** Reglas de herramientas en `src/rules/engine.ts`, versión `2026.11-r1`, con cuatro niveles: identificada, posible, no aplicable, revisión profesional.
- **D-007** Solicitudes: se guardan antes de enviar el correo. Sin SMTP no se simula el envío. Confirmación al cliente desactivada hasta autorización.
- **D-008** Almacenamiento de respaldo en ficheros JSON (permisos 600). Válido en servidor propio o VPS; en Vercel habrá que pasar a una base de datos (Supabase u otra) — Fase 1, antes del lanzamiento.
- **D-009** URLs: `/servicios/`, `/paises/`, `/marketplaces/`, `/soluciones/`, `/herramientas/`, barra final.
- **D-010** Sin división de guiones automática en español (`hyphens: manual`): los titulares partidos se leían mal.
- **D-011** Logotipo: geometría redibujada sobre la referencia raster; textos en Helvetica Neue/Helvetica. Para imprenta, convertir textos a trazados con licencia válida.
- **D-012** Teléfono de cabecera visible solo en pantallas ≥1536 px para que la navegación no se parta; siempre visible en páginas, pie, CTA y menú móvil.
