# SEO

## Implementado
- Título, descripción, H1 y canonical únicos por página (test automático).
- hreflang `es-ES` + `x-default` (sitio monolingüe por ahora).
- JSON-LD: ProfessionalService (con LegalService como organización matriz), Service, FAQPage, BreadcrumbList, WebApplication.
- `sitemap.xml` solo con páginas indexables; `robots.txt` bloquea todo fuera de producción.
- `llms.txt` con el mapa de páginas para asistentes de IA (sin promesas de posicionamiento).
- Enlazado interno: mega menú, pie, «También te puede interesar», herramientas relacionadas y migas.
- Fuentes oficiales y fecha de actualización visibles en cada página.

## Arquitectura de palabras clave (borrador, sin datos de volumen)
| Intención | Página |
| --- | --- |
| asesoría fiscal ecommerce, gestoría tienda online | /servicios/asesoria-fiscal-ecommerce/ |
| IVA internacional, registro IVA UE | /servicios/iva-internacional/ |
| OSS IOSS, modelo 369, ventanilla única | /servicios/oss-ioss/ |
| representante fiscal España | /servicios/representacion-fiscal/ |
| registro envases, EPR ecommerce | /servicios/epr-registro-envases/ |
| GPSR | /servicios/gpsr-seguridad-productos/ |
| abogados ecommerce | /servicios/abogados-ecommerce/ |
| registro IVA Alemania, LUCID | /paises/alemania/, /soluciones/registro-lucid-alemania/ |
| registro IVA Francia, IDU | /paises/francia/ |
| asesoría Amazon FBA, gestoría Amazon | /marketplaces/amazon-fba/ |
| fiscalidad Shopify | /marketplaces/shopify/ |
| suspensión cuenta Amazon | /soluciones/cuenta-amazon-suspendida/ |
| reclamación Amazon fondos | /soluciones/fondos-retenidos-amazon/ |

## Pendiente
- Investigación real de palabras clave y SERP (DinoRANK está conectado en la cuenta; requiere autorización para usarlo).
- Análisis de competidores (DPL Asesores, Hellotax, Fiscaliti, Ponter y resto del prompt).
- Search Console y analítica con consentimiento.
- Activar indexación (`SITE_ENV=production`) solo tras revisión jurídica.
