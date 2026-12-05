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

## Captación internacional (#40–#47, DinoRANK noviembre 2026)

Objetivo: empresas extranjeras que necesitan a alguien en España para vender. Contenido adaptado por mercado (Francia: IDU, Citeo, Triman; Alemania: LUCID, BZSt, Finanzamt), no traducido.

### Demanda por mercado (volumen mensual, CPC en €)
| Mercado | Búsqueda | Vol. | Nota |
|---|---|---|---|
| GB | spanish vat number / spain vat registration number | 90 / 90 | La página de IVA apunta a «Spanish VAT number» |
| GB | vat registration spain | 30 | |
| GB | gpsr responsible person | 30 | CPC 15,22 |
| GB | english speaking lawyer spain | 40 | Particulares en su mayoría: no se promete idioma sin confirmarlo |
| GB | epr spain / fiscal representative spain / selling on amazon spain | 10 cada una | EPR con CPC 5,79 |
| GB | packaging registration spain | 0 | Se mantiene por CPC e intención |
| US | spain vat / spain vat number | 320 / 170 | «spain vat refund» (480) es turista: descartada |
| FR | tva espagne | 2.400 | Informativa; ataca la página de immatriculation |
| FR | numéro tva espagne / tva intracommunautaire espagne | 110 / 110 | |
| FR | avocat en espagne / … parlant français | 880 / 210 | Mayoría particulares |
| FR | représentant fiscal espagne | 10 | CPC 3,37 |
| FR | amazon espagne | 22.200 | Consumidor: no se persigue |
| DE | umsatzsteuer spanien / spanien umsatzsteuer id | 320 / 110 | |
| DE | anwalt spanien | 480 | Mayoría particulares |
| DE | fiskalvertreter spanien / verpackungsgesetz spanien | 10 / 10 | |

Competidores: Hellotax (DE) posiciona «ust id spanien» (170, pos. 4) con un artículo de blog; Marosa (FR) «vat spain» (pos. 6); AVASK (GB) sobre todo IVA británico. Nadie cubre EPR + IVA + jurídico con abogado español en una misma web: ese es el hueco.

Conclusión: EPR y envases tienen poco volumen pero CPC alto e intención de compra. El tráfico vendrá sobre todo de IVA; las demás páginas convierten.

### Matriz palabra clave → URL → intención → idioma → estado
| Palabra clave principal | URL | Intención | Idioma | Estado |
|---|---|---|---|---|
| EPR authorised representative Spain | /en/epr-authorised-representative-spain/ | epr-rep | en | pending · noindex |
| packaging registration Spain | /en/packaging-registration-spain/ | packaging | en | pending · noindex |
| Spanish VAT number / VAT registration Spain | /en/vat-registration-spain/ | vat | en | pending · noindex |
| fiscal representative Spain | /en/fiscal-representative-spain/ | fiscal-rep | en | pending · noindex |
| GPSR compliance Spain / EU responsible person | /en/gpsr-compliance-spain/ | gpsr | en | pending · noindex |
| e-commerce lawyer Spain | /en/ecommerce-lawyer-spain/ | lawyer | en | pending · noindex |
| selling on Amazon Spain / Amazon Spain VAT | /en/selling-on-amazon-spain/ | amazon | en | pending · noindex |
| mandataire REP emballages Espagne | /fr/mandataire-rep-espagne/ | epr-rep | fr | pending · noindex |
| enregistrement emballages Espagne | /fr/enregistrement-emballages-espagne/ | packaging | fr | pending · noindex |
| numéro de TVA espagnol / immatriculation TVA Espagne | /fr/immatriculation-tva-espagne/ | vat | fr | pending · noindex |
| représentant fiscal Espagne | /fr/representant-fiscal-espagne/ | fiscal-rep | fr | pending · noindex |
| conformité RSGP Espagne | /fr/conformite-rsgp-espagne/ | gpsr | fr | pending · noindex |
| avocat e-commerce Espagne / avocat en Espagne pour entreprise | /fr/avocat-ecommerce-espagne/ | lawyer | fr | pending · noindex |
| vendre sur Amazon Espagne / TVA Amazon Espagne | /fr/vendre-sur-amazon-espagne/ | amazon | fr | pending · noindex |
| EPR-Bevollmächtigter Spanien | /de/epr-bevollmaechtigter-spanien/ | epr-rep | de | pending · noindex |
| Verpackungsregistrierung Spanien | /de/verpackungsregistrierung-spanien/ | packaging | de | pending · noindex |
| Umsatzsteuer-ID Spanien / Umsatzsteuerregistrierung Spanien | /de/umsatzsteuerregistrierung-spanien/ | vat | de | pending · noindex |
| Fiskalvertreter Spanien | /de/fiskalvertreter-spanien/ | fiscal-rep | de | pending · noindex |
| GPSR Konformität Spanien | /de/gpsr-konformitaet-spanien/ | gpsr | de | pending · noindex |
| E-Commerce Anwalt Spanien / Anwalt Spanien Unternehmen | /de/e-commerce-anwalt-spanien/ | lawyer | de | pending · noindex |
| auf Amazon Spanien verkaufen / Amazon Spanien Umsatzsteuer | /de/auf-amazon-spanien-verkaufen/ | amazon | de | pending · noindex |
| (portada) | /en/ · /fr/ · /de/ | hub | en/fr/de | noindex hasta aprobar las 4 P0 |

### Reglas técnicas
- Canonical propio en cada página. hreflang recíproco en/fr/de con x-default = inglés; `es-ES` solo en representación fiscal, la única con equivalente real (`/servicios/representacion-fiscal/`). La página española no enlaza a las extranjeras hasta que estén aprobadas.
- `<html lang>` por idioma (layout raíz `src/app/(intl)/[locale]`), `og:locale` en_GB / fr_FR / de_DE, JSON-LD Breadcrumb + FAQPage + Service con `inLanguage`.
- Indexable solo con revisión jurídica, lingüística y de capacidad aprobadas (`isIntlIndexable`); el sitemap solo las incluye entonces, con sus alternates.
- Selector de idioma por enlaces; ninguna redirección por IP ni por `Accept-Language` (E2E lo comprueba).
- Medición: `lead_submit` con `funnel=intl`, `locale`, `needs`, `country`; la solicitud guarda idioma, página de origen, entrada y UTM. Ningún dato personal en analítica.

## Italiano, neerlandés y Bélgica (#64, DinoRANK 30/11/2026)

| Mercado | Búsqueda | Vol. | CPC | Decisión |
|---|---|---|---|---|
| IT | partita iva spagnola | 1.000 | 20,10 € | Slug y H1 de la página de IVA italiana (`/it/partita-iva-spagnola/`) |
| IT | iva spagna / iva in spagna | 1.600 | — | Informativa; se ataca desde la misma página |
| IT | verifica / controllo partita iva spagnola | 140 / 70 | — | Respondido en FAQ (VIES) |
| IT | avvocato in spagna | 210 | 4,57 € | Mezclado con «esame avvocato Spagna» (estudiantes): intención débil |
| IT | rappresentante fiscale spagna | 10 | — | Página propia por intención comercial |
| IT | epr spagna | 0 | — | Sin demanda medida; se mantiene por los issues y la PPWR |
| NL | btw nummer spanje / btw-nummer spanje | 110 | — | Slug `/nl/spaans-btw-nummer/` |
| NL | advocaat spanje | 70 | 22,53 € | CPC muy alto; «Nederlandse advocaat in Spanje» 40: no se promete abogado neerlandés, sí atención en neerlandés |
| NL | fiscaal vertegenwoordiger spanje | 0 | — | Página por intención |
| BE (nl) | btw spanje / btw-nummer spanje | 90 / 50 | 3,38 € | Las páginas NL sirven también a Flandes (sin hreflang nl-BE separado) |

### Matriz IT/NL
| Palabra clave principal | URL | Intención | Idioma | Estado |
|---|---|---|---|---|
| rappresentante autorizzato EPR imballaggi Spagna | /it/rappresentante-autorizzato-epr-spagna/ | epr-rep | it | pending · noindex |
| registrazione imballaggi Spagna | /it/registrazione-imballaggi-spagna/ | packaging | it | pending · noindex |
| partita IVA spagnola | /it/partita-iva-spagnola/ | vat | it | pending · noindex |
| rappresentante fiscale Spagna | /it/rappresentante-fiscale-spagna/ | fiscal-rep | it | pending · noindex |
| avvocato e-commerce Spagna | /it/avvocato-e-commerce-spagna/ | lawyer | it | pending · noindex |
| conformità GPSR Spagna | /it/conformita-gpsr-spagna/ | gpsr | it | pending · noindex |
| vendere su Amazon Spagna | /it/vendere-su-amazon-spagna/ | amazon | it | pending · noindex |
| gemachtigde vertegenwoordiger EPR verpakkingen Spanje | /nl/epr-vertegenwoordiger-spanje/ | epr-rep | nl | pending · noindex |
| registratie verpakkingen Spanje | /nl/registratie-verpakkingen-spanje/ | packaging | nl | pending · noindex |
| btw-nummer Spanje | /nl/spaans-btw-nummer/ | vat | nl | pending · noindex |
| fiscaal vertegenwoordiger Spanje | /nl/fiscaal-vertegenwoordiger-spanje/ | fiscal-rep | nl | pending · noindex |
| advocaat e-commerce Spanje | /nl/advocaat-e-commerce-spanje/ | lawyer | nl | pending · noindex |
| GPSR-conformiteit Spanje | /nl/gpsr-conformiteit-spanje/ | gpsr | nl | pending · noindex |
| verkopen op Amazon Spanje | /nl/verkopen-op-amazon-spanje/ | amazon | nl | pending · noindex |

hreflang: grupos de cinco idiomas + x-default (inglés). Con equivalente español: EPR (`/servicios/representante-autorizado-epr/`), fiscal (`/servicios/representacion-fiscal/`) y GPSR (`/servicios/gpsr-seguridad-productos/`); la página española solo apunta a las extranjeras cuando estas sean indexables.

## Clúster Amazon (#48–#60)
| Palabra clave | URL | Intención | Lleva a |
|---|---|---|---|
| cómo vender en Amazon | /blog/como-vender-en-amazon/ | Informativa (pilar) | Evaluador Amazon FBA, asesoría fiscal |
| cuenta Amazon suspendida | /blog/motivos-suspension-cuenta-vendedor-amazon/ | Informativa urgente | /soluciones/cuenta-amazon-suspendida/ (transaccional, no compite) |
| optimizar listing Amazon | /blog/optimizar-anuncios-productos-amazon/ | Informativa | GPSR, abogados ecommerce (no se ofrece PPC) |
| dos cuentas vendedor Amazon / ASIN duplicado | /blog/hacerme-competencia-mismo-amazon/ | Informativa | Revisión jurídica |
| enviar productos a Amazon FBA | /blog/enviar-productos-almacenes-amazon-fba/ | Informativa | IVA de traslados, Intrastat (no se ofrece logística) |
| comisiones Amazon FBA | /blog/comisiones-gastos-almacenaje-amazon-fba/ | Informativa | Diagnóstico fiscal |
| gestión stock Amazon FBA | /blog/gestion-stock-inventario-amazon-fba/ | Informativa | IVA internacional |
| requisitos vender Amazon Europa | /blog/requisitos-vender-amazon-europa/ | Comparativa | Evaluador FBA, representación EPR |
| vender Amazon Francia / Alemania / Italia / Reino Unido | /blog/requisitos-vender-amazon-{francia,alemania,italia,reino-unido}/ | Informativa por país | EPR, IVA, países |

Todos en `noindex` hasta revisión. Clics de artículo a servicio marcados con `data-cta="article"` para medir sin datos personales.

## Comprobación de indexación (30/11/2026)
- `robots.txt` en producción permite rastrear todo salvo `/api/`, `/interno/`, `/admin/`, `/embed/`; Content-Signal activo.
- Sitemap: 11 URL indexables (las aprobadas o comerciales no jurídicas); ninguna página pendiente entra.
- Canonical propio en todas; `noindex` solo por revisión pendiente, no por configuración global (producción por defecto, D-027).
- Las páginas internacionales y los artículos entrarán solos en el sitemap al aprobarse (ficha de revisión en el código).

## Páginas de fase 1 añadidas (30/11/2026, noindex hasta revisión)
| Palabra clave | URL | Issue |
|---|---|---|
| registro RAEE / aparatos eléctricos vender online | /servicios/raee-aparatos-electricos/ | #9 |
| pilas y baterías reglamento productor | /servicios/pilas-baterias/ | #9 |
| EPR textil | /servicios/epr-textil/ | #9 |
| marcado CE / etiquetado productos | /servicios/etiquetado-marcado-ce/ | #10 |
| EORI / importar productos IVA importación | /servicios/importaciones-eori/ | #8 |
| regularizar IVA | /soluciones/regularizar-iva-ecommerce/ | #8 |
| vender online Bélgica | /paises/belgica/ | #12 |
| vender Amazon Polonia IVA | /paises/polonia/ | #12 |
| tienda WooCommerce legal | /marketplaces/woocommerce/ | #13 |
| vender en Miravia | /marketplaces/miravia/ | #13 |

## Revisión con DinoRANK (30/11/2026, v0.10.1)
- Estado: 0 palabras posicionadas y 0 backlinks. DinoRANK no tiene conectada la propiedad de Search Console ni el proyecto dado de alta: canibalizaciones, auditoría, tracking y LLMs devuelven «not_found». Para usarlos, el propietario tiene que dar de alta el proyecto y conectar GSC en DinoRANK (puede tener coste).
- Corrección al estudio anterior: «número iva intracomunitario» tiene 880 búsquedas al mes en España (unas 900 más en variantes), no 40.500, que era el genérico «número iva».
- Nuevas: «modelo 369» 1.300 (+210 +90 +70), competencia 0,07; «asesoría fiscal online» 390 + 210 (CPC 4,70 €); «ioss que es» 480 y «sistema ioss» 260; «vender en amazon sin ser autónomo» ~600 en variantes; «normativa gpsr» 90 y «gpsr amazon» 90; «registro de productores de producto» ~180 en variantes; «gestoría amazon» 70.
- «ioss» con 27.100 no es fiable (mezclado con «ios»).
- Demanda 0 de EPR y envases en DE, FR y NL; IT 10. Las páginas de representación convierten, pero no traerán tráfico orgánico.
- Aplicado: titles de OSS-IOSS (modelo 369), asesoría fiscal online (title y H1), GPSR (normativa y Amazon), EPR (registro de productores de producto) y Amazon FBA (gestoría); sección «Modelo 369: plazos y cómo se presenta». Quitado el « | ECC» duplicado en dos titles (la plantilla ya lo añade).
- Canibalizaciones resueltas por title: «cuenta amazon suspendida» queda para /soluciones/cuenta-amazon-suspendida/ (el artículo pasa a «motivos frecuentes»); «LUCID» queda para /soluciones/registro-lucid-alemania/ (la ficha de Alemania pasa a «registro y declaraciones»).
- Pendiente: artículos de número IVA intracomunitario, IOSS y Amazon sin ser autónomo (plan editorial); bloque «GPSR en Amazon»; enlazar «amazon bélgica» (390) desde /paises/belgica/; primeros enlaces externos.
- Seguimiento propuesto si se activa el tracking: modelo 369, número iva intracomunitario, asesoría fiscal online, oss iva, ioss que es, normativa gpsr, gpsr amazon, registro de productores de producto envases, gestoría amazon, cuenta amazon suspendida, representante fiscal, lucid alemania, iva en francia, iva portugues, intrastat; spanish vat number (GB), tva espagne (FR), umsatzsteuer spanien (DE), partita iva spagnola (IT).

## Delimitación con Asesoría Fiscal Digital (D-044, 30/11/2026)
- Palabras frontera de Asesoría Fiscal Digital (no se trabajan aquí en title, H1 ni meta): asesoría fiscal autónomos, gestoría autónomos, calendario fiscal autónomos, modelo 130, renta autónomos, cuota de autónomos, modelo 303 como tema principal.
- Palabras de ECC: modelo 369, OSS, IOSS, IVA intracomunitario, número IVA intracomunitario, Intrastat, modelo 349, representante fiscal, gestoría Amazon, vender en Amazon sin ser autónomo.
- Calendario: title «Calendario de OSS, IOSS, 349 e Intrastat para vender en la UE»; los plazos nacionales enlazan a asesoriafiscaldigital.es/calendario-fiscal/.
- Pendiente del propietario: «asesoría fiscal online» (390 + 210) es genérica; el title de /servicios/asesoria-fiscal-ecommerce/ la acota a ecommerce y marketplaces y se mantiene.

## DinoRANK y Search Console (02/12/2026, D-052)
- Proyecto DinoRANK 145949 con GSC conectado. Tracking: modelo 369, ventanilla única oss, oss iva, ioss que es, sistema ioss, número iva intracomunitario, iva intracomunitario, modelo 349, intrastat, representante fiscal, representante fiscal españa, asesoria fiscal internacional, asesoria fiscal ecommerce, gestoria amazon, vender en amazon sin ser autonomo, vender en amazon españa, cuanto cuesta vender en amazon, es rentable vender en amazon, el iva ha sido declarado por amazon en el país de entrega, factura amazon iva, amazon iva intracomunitario, normativa gpsr, gpsr amazon, registro de productores de producto envases, lucid alemania, cuenta amazon suspendida, amazon fba, iva en francia, dropshipping legal, recuperacion iva extranjero.
- GSC (30/11 a 2/12): 10 impresiones, 0 clics; la primera consulta con posición útil es «consultoría fiscal ecommerce internacional» (21,5) y «partita iva in spagnolo» (26).
- Auditoría on page: 100 URL, 100 % 2XX, 0 lentas; duplicados solo en URL con parámetros con canonical correcto.
- Nuevas oportunidades de DinoRANK: «vender en amazon españa» 880, «como vender en amazon desde españa» 880, «es rentable vender en amazon» 390 + 480, «cuanto cuesta vender en amazon» 140 + 140, «el iva ha sido declarado por amazon en el país de entrega» 90, «factura amazon iva» 70, «amazon iva intracomunitario» 50.

## Search Console a 05/12/2026 (D-054)
- 1-3/12: 5 clics, ~100 impresiones al día, posición media 41-52. Tracking DinoRANK: las 30 palabras siguen fuera del top 100 (web de cinco días).
- Mejores posiciones: «p iva spagnola» 7, «cuanto cuesta en sacar numero epr» 8, «partita iva spagnola» 10,8, «vender en amazon alemania desde españa» 11, «representante autorizado en portugal» 16, «amazon seller central spain» 18,6, «gemachtigd vertegenwoordiger epr» 21,7.
