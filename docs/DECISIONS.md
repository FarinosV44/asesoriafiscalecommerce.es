# Decisiones

- **D-001 (propietario, 2026-11-28)** Prioridad absoluta a la captación: se ejecuta solo la Fase 1. Lo aplazado mantiene sus issues abiertos.
- **D-002** Stack igual que Work European Mobility: Next.js 16 (App Router), React 19, TypeScript estricto, Tailwind 4, Zod 4. Fuentes Outfit e Inter autoalojadas con @fontsource (sin dependencia de Google Fonts en compilación).
- **D-003** Tokens de diseño, botones, iconos y mapa de Europa reutilizados de Mobility (mismo titular). El mapa se adaptó con origen en Valencia. Ningún dato, credencial, configuración ni regla jurídica de Mobility se ha copiado. Autorizado por el propietario el 2026-11-28.
- **D-004** Contenido tipado en `src/content/` validado con Zod; una plantilla para todas las páginas comerciales, sin páginas puerta.
- **D-005** Contenido jurídico con ficha de revisión; sin aprobar ⇒ `noindex` (salvo `INDEX_UNREVIEWED=true`). La marca de revisión no se muestra al visitante; el seguimiento está en docs/LEGAL-REVIEW.md.
- **D-006** Reglas de herramientas en `src/rules/engine.ts`, versión `2026.11-r1`, con cuatro niveles: identificada, posible, no aplicable, revisión profesional.
- **D-007** Solicitudes: se guardan antes de enviar el correo. Sin credenciales no se simula el envío.
- **D-008** Almacenamiento de respaldo en ficheros JSON (permisos 600) en un directorio persistente fuera de la app (`LEADS_DIR`).
- **D-009** URLs: `/servicios/`, `/paises/`, `/marketplaces/`, `/soluciones/`, `/herramientas/`, barra final.
- **D-010** Sin división de guiones automática en español (`hyphens: manual`): los titulares partidos se leían mal.
- **D-011** Logotipo: geometría redibujada sobre la referencia raster; textos en Helvetica Neue/Helvetica. Para imprenta, convertir textos a trazados con licencia válida.
- **D-012** Teléfono de cabecera visible solo en pantallas ≥1536 px para que la navegación no se parta; siempre visible en páginas, pie, CTA y menú móvil.
- **D-013 (propietario, 2026-11-28)** Correo con Resend, implementación de Mobility (`src/lib/email/send.ts`). Destinatario y respuesta: info@praetoriaabogados.es. En el aviso al equipo, «Responder» va al cliente. Confirmación automática al cliente autorizada tras comprobar el envío (`SEND_CLIENT_CONFIRMATION`).
- **D-014 (propietario, 2026-11-28)** Datos del prestador: PRAETORIA SL, B21810452, El Puig de Santa María; letrado Juan José Farinós Ibáñez, ICAV 13981. Falta el dato registral.
- **D-015 (propietario, 2026-11-28)** Publicación en Hostinger: `staging.asesoriafiscalecommerce.es` con contraseña de sitio completo (`STAGING_USER`/`STAGING_PASSWORD` en `src/proxy.ts`) y `noindex`. Ver docs/DEPLOY-HOSTINGER.md.
- **D-016** Calculadora de expansión sin importes: calcula altas y declaraciones por país; los importes salen de `src/content/tariffs.ts`, vacío hasta que el propietario fije tarifas (no se publican precios sin aprobación).
- **D-017** Estudio DinoRANK (noviembre 2026): la demanda comercial es baja (decenas de búsquedas al mes) y la informativa por país es alta. Las fichas de país pasan a apuntar a «IVA en <país>» y se añaden Portugal e Intrastat/ROI/VIES. Ver docs/SEO.md.
- **D-018** Revisión jurídica coordinada por el propietario sobre el documento «ECC · Cuestiones para revisión jurídica y fiscal» (https://claude.ai/artifact/7xxASmCcu7CbikZ3Kb18Ww). Todo el contenido se ve en staging, aprobado o no.
