# SEO

## Implementado
- Título, descripción, H1 y canonical únicos por página (test automático).
- hreflang `es-ES` + `x-default` (sitio monolingüe por ahora).
- JSON-LD: ProfessionalService (con LegalService como organización matriz), Service, FAQPage, BreadcrumbList, WebApplication.
- `sitemap.xml` solo con páginas indexables; `robots.txt` bloquea todo fuera de producción.
- `llms.txt` con el mapa de páginas para asistentes de IA (sin promesas de posicionamiento).
- Enlazado interno: mega menú, pie, «También te puede interesar», herramientas relacionadas y migas.
- Fuentes oficiales y fecha de actualización visibles en cada página.

## Estudio de palabras clave y competidores (DinoRANK, España, datos de octubre-noviembre 2026)

### Conclusión
La búsqueda **comercial** del nicho es pequeña: decenas de búsquedas al mes por término. La **informativa** por país y por trámite es grande y la dominan Marosa y Hellotax con guías. La estrategia es doble: páginas de servicio que conviertan en las consultas comerciales, que casi nadie trabaja bien, y fichas de país y trámite que capten la búsqueda informativa y lleven a herramienta o presupuesto.

### Demanda comercial (volumen mensual, CPC)
| Palabra clave | Volumen | CPC | Página |
| --- | --- | --- | --- |
| cuenta amazon suspendida / amazon cuenta suspendida | 110 + 110 | 1,34 € | /soluciones/cuenta-amazon-suspendida/ |
| cuenta de amazon suspendida por actividad inusual | 70 | 1,42 € | ídem |
| normativa gpsr / gpsr amazon | 90 + 90 | — | /servicios/gpsr-seguridad-productos/ |
| gestoría amazon (+ variantes) | 70 + 30 + 30 | 3,05–4,89 € | /marketplaces/amazon-fba/ |
| ventanilla única iva / oss iva | 40–70 + 40 | 0,52–0,95 € | /servicios/oss-ioss/ |
| representante fiscal (+ en España, no residente, AEAT) | 50 + 20 + 20 + 20 | — | /servicios/representacion-fiscal/ |
| asesoría amazon | 40 | 3,29 € | /marketplaces/amazon-fba/ |
| lucid alemania | 40 | — | /soluciones/registro-lucid-alemania/ |
| registro de productores de producto (sección envases), variantes | ~20–40 cada una | — | /servicios/epr-registro-envases/ |
| asesoría fiscal ecommerce | sin volumen medible | — | /servicios/asesoria-fiscal-ecommerce/ |

«Asesoría fiscal» (27.100) y «cómo vender en Amazon» (6.600) tienen mucho volumen pero intención genérica o de aprendizaje; no son objetivo principal.

### Lo que posicionan los competidores (contentgap)
| Competidor | Palabras clave | Tráfico/mes | Qué le trae tráfico |
| --- | --- | --- | --- |
| Hellotax | 81 | ~2.050 | «número iva» (40.500, pos. 5), «vat number spain» y variantes en inglés |
| Marosa | 101 | ~1.330 | Manuales de IVA por país: «iva en francia» (1.300, pos. 1), «iva alemania» (880, pos. 1), «iva italiano» (1.300, pos. 1), «iva portugues» (1.600); «intrastat» (8.100), «inversión del sujeto pasivo» (2.900), «iva intracomunitario» (1.900), «vies eu» (720), «consulta operador intracomunitario» (720) |
| DPL Asesores | 4 | ~96 | Marca y «iva bulgaria» (70): su web ecommerce apenas posiciona |
| Fiscaliti | 0 | — | Sin visibilidad medible en DinoRANK |

### Cambios aplicados con estos datos
- Fichas de Alemania, Francia e Italia retituladas como «IVA en <país>».
- Nueva ficha de Portugal («iva portugues», 1.600).
- Nueva página Intrastat, ROI y VIES («intrastat» 8.100, «registro de operadores intracomunitarios» 210, «vies eu» 720).

### Próximas páginas por orden de prioridad
1. Guía «Número de IVA intracomunitario: qué es y cómo obtenerlo» (búsqueda de 40.500 al mes, la gana Hellotax) enlazada a ROI/VIES.
2. Fichas de Polonia, Bélgica, Austria y Chequia (países Pan-EU).
3. Guía «Inversión del sujeto pasivo en ventas intracomunitarias».
4. Páginas de modelo de negocio: dropshipping, vendedores de fuera de la UE, Miravia, WooCommerce.
5. Versión inglesa de las fichas de IVA de España para vendedores extranjeros («vat number spain» 2.400 y variantes).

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
