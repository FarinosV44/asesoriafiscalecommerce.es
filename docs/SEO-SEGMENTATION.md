# Segmentación SEO entre ECC y Asesoría Fiscal Digital

Fecha de los datos: 30/11/2026. Desarrolla D-044 (delimitación general) con el inventario página a página, volúmenes y propuestas. Lo aplicado se marca en la sección de seguimiento; el resto son propuestas, y las que dependen del propietario están en «Decisiones del propietario».

## 1. Criterio

La frontera no es la palabra «IVA» ni «autónomo». Es quién busca, qué complejidad tiene su caso y qué quiere hacer con la respuesta.

| | ECC (asesoriafiscalecommerce.es) | AFD (asesoriafiscaldigital.es) |
|---|---|---|
| Perfil | Empresa extranjera que vende en España o la UE; empresa o autónomo español con ventas a otros países, stock fuera, marketplaces de otros países o productos con EPR/GPSR | Autónomo, profesional o microempresa en España con obligaciones domésticas |
| Complejidad | Varias jurisdicciones, registros por país, representación, cumplimiento de producto | Una jurisdicción: IRPF, IVA nacional, cuota, trimestrales, renta, facturación, contabilidad |
| Intención típica | Contratar un registro o representante, saber si está obligado fuera de España, resolver una incidencia con Amazon o con un organismo | Calcular, presentar un modelo nacional, darse de alta, pagar menos cuota o IRPF |
| Señales en la consulta | país, UE, OSS/IOSS/369, VAT, EPR, envases, GPSR, LUCID, Amazon FBA/paneuropeo, representante, extranjero, Intrastat | autónomo(s), cuota, renta, 130, 303 «a secas», gastos deducibles, calculadora sin país, gestoría online, alta/baja |

Regla de desempate (la misma que en D-044 y en `BUSINESS-SCOPE.md` de AFD): un autónomo que vende online **solo en España** es de AFD. Pasa a ECC en cuanto supera los 10.000 € de ventas a distancia en la UE, tiene stock en otro país, vende en marketplaces de otros países o tiene productos sujetos a EPR o GPSR.

Consecuencia práctica para títulos: ECC puede **mencionar** 303, 130, IRPF o renta dentro del texto cuando el caso lo exige, pero no los usa como tema principal en title, H1, meta ni slug.

## 2. Fuentes y límites

- **Web pública de AFD: no responde.** `asesoriafiscaldigital.es` y `www.asesoriafiscaldigital.es` dan NXDOMAIN (el DNS no resuelve el dominio) el 30/11/2026; no hay portada ni `sitemap.xml` que leer. Para conocer sus páginas he usado, solo en lectura, su repositorio local (`C:\Users\afarp\autonomos`: `docs/BUSINESS-SCOPE.md`, `docs/SEO-STRATEGY.md` y las rutas de `src/app/(public)`). Es su plan, no lo publicado: **no verificado en producción**.
- **DinoRANK.** Visibilidad vacía para los dos dominios (0 palabras posicionadas). No hay canibalización medible: todo lo que sigue es preventivo. Volúmenes de DataForSEO/DinoRANK, media mensual. Los de AFD que no consulté vienen de su `SEO-STRATEGY.md` (marcados «[AFD]»), que usa la misma herramienta.
- Desde D-039 se indexan todas las páginas, también las internacionales (`/en/`, `/fr/`, `/de/`, `/it/`, `/nl/`), aunque la revisión jurídica y lingüística siga pendiente.

## 3. Volúmenes

### 3.1 Inglés (consultados hoy)
| Palabra | País | Vol. | CPC | Nota |
|---|---|---|---|---|
| vat registration spain | GB | 30 | 0 | Estacional 10–50 |
| spain vat registration number / vat registration number spain | GB | 90 / 90 | 0 | La variante con «number» es la que tiene demanda |
| spain vat registration number format | GB | 40 | 0 | Informativa; responder en FAQ |
| spanish fiscal representative | GB | 0 | — | Ya se sabía: «fiscal representative spain» 10 |
| epr representative spain | GB | 0 | — | |
| packaging registration spain | GB | 0 | — | Ya medido en SEO.md |
| amazon fba vat spain | GB | 0 | — | |
| gpsr responsible person | GB | 30 | 15,22 | Dato previo de SEO.md |
| gpsr responsible person | US | 10 | 27,72 | Variantes «eu gpsr responsible person», «… service», «… cost»: 10 cada una, CPC 12–21 |
| ecommerce lawyer spain | GB | 0 | — | |
| spanish vat for foreign companies | GB | 0 | — | |
| european ecommerce compliance | GB | 0 | — | Ni como marca tiene búsqueda |

Lectura: la demanda inglesa es pequeña y casi toda va a «Spanish VAT number». GPSR tiene poco volumen pero el CPC más alto de todo el estudio. Nada de esto se cruza con AFD, que no trabaja inglés.

### 3.2 Español: palabras de AFD
| Palabra | Vol. | Fuente |
|---|---|---|
| declaración renta | 74.000 | DinoRANK hoy |
| calculadora iva | 49.500 | [AFD] |
| modelo 303 | 49.500 | DinoRANK hoy |
| modelo 130 | 22.200 | [AFD] |
| cuota autónomos | 8.100 (2.400 «cuota autónomos 2026», 1.900 «calculadora cuota autónomos») | [AFD] |
| simulador irpf | 4.400 | [AFD] |
| modelo 130 autónomos | 2.400 | DinoRANK hoy |
| calculadora autónomo | 1.900 | [AFD] |
| gestoría autónomos | 1.900 | [AFD] |
| gastos autónomos deducibles / gastos deducibles autónomos | 880 / 390 | [AFD] |
| gestoría online autónomos | 590 | [AFD] |
| asesoría fiscal online / asesoria fiscal online | 210 (CPC 4,70) / 390 | DinoRANK hoy |
| asesoría fiscal autónomos / asesoria fiscal autonomos | 210 / 170 (CPC 11,05) | DinoRANK hoy |
| modelo 303 autónomos | 210 | DinoRANK hoy |
| asesoria fiscal online gratis / gratuita | 170 / 170 | DinoRANK hoy |
| calendario fiscal autónomos | 90 (+70 sin tilde) | DinoRANK hoy |
| VeriFactu autónomos | 2.900 | [AFD] |
| darse de alta en Hacienda sin ser autónomo | 110 | [AFD] |

### 3.3 Español: frontera y ECC
| Palabra | Vol. | Nota |
|---|---|---|
| asesoría fiscal | 27.100 | Genérica y local; nadie del grupo la persigue |
| asesoría fiscal ecommerce | sin volumen medible | La herramienta no la devuelve |
| gestoría tienda online | 10 | Igual que «gestoría negocios online» (10) |
| vender en amazon sin ser autónomo | ~600 en variantes | Dato de SEO.md |
| modelo 369 | 1.300 (+370 en variantes) | SEO.md |
| número iva intracomunitario | 880 (+~900) | SEO.md |
| tipos de iva en europa | 30 | La calculadora de 27 países no compite por volumen con «calculadora iva» |
| iva en europa por países | 10 | |
| verifactu tienda online | 20 (CPC 6,11) | Frente a 2.900 de «verifactu autónomos» de AFD |

## 4. Inventario de ECC

Público: E = empresa extranjera; I = vendedor español con operativa internacional o regulatoria; D = vendedor español solo doméstico (público de AFD). Riesgo: solape con AFD.

### Servicios (`/servicios/…`)
| URL | metaTitle | H1 | Palabra objetivo | Intención | Público | Riesgo |
|---|---|---|---|---|---|---|
| asesoria-fiscal-ecommerce | Asesoría fiscal online para ecommerce y marketplaces | Asesoría fiscal online para tiendas y vendedores en marketplaces | asesoría fiscal online / ecommerce | Comercial | I, y D por el title | **Alto** |
| iva-internacional | IVA internacional para ecommerce: registros y declaraciones | IVA internacional para vendedores online… | registro IVA UE | Comercial | E, I | No |
| oss-ioss | Modelo 369: alta en OSS e IOSS y declaración | Alta en OSS e IOSS y presentación del modelo 369 | modelo 369 | Comercial/tarea | I | No |
| intrastat-roi-vies | Intrastat, ROI y VIES para tiendas online que venden en la UE | Intrastat, alta en el ROI y modelo 349… | intrastat, ROI, VIES | Comercial/informativa | I | Bajo (349 y ROI de servicios son de AFD) |
| representacion-fiscal | Representante fiscal en España: NIF, IVA y gestión | Tu representante fiscal en España | representante fiscal | Comercial | E | No |
| epr-registro-envases | Registro de productores de producto (envases) y EPR | EPR y registro de envases… | registro de productores de producto | Comercial | E, I | No |
| representante-autorizado-epr | Representante autorizado de envases en España (EPR) | Tu representante autorizado de envases en España | representante autorizado envases | Comercial | E | No |
| gpsr-seguridad-productos | Normativa GPSR: qué exige para vender online y en Amazon | Cumplimiento GPSR y representante autorizado en la UE | normativa gpsr, gpsr amazon | Comercial/informativa | E, I | No |
| abogados-ecommerce | Abogados especializados en ecommerce y marketplaces | Abogados especializados en ecommerce… | abogados ecommerce | Comercial | E, I | No |
| recuperacion-iva-extranjero | Recuperación de IVA soportado en el extranjero | Recuperación del IVA soportado en otros países de la UE | devolución IVA extranjero (360) | Comercial | I | No |
| raee-aparatos-electricos | Registro RAEE para vender aparatos eléctricos online | RAEE: lo que exige vender aparatos… | registro RAEE | Comercial | E, I | No |
| pilas-baterias | Pilas y baterías: obligaciones para vendedores online | Pilas y baterías: qué exige el nuevo reglamento… | reglamento pilas productor | Informativa/comercial | E, I | No |
| epr-textil | EPR textil: responsabilidad del productor en ropa y calzado | EPR textil: qué supone… | EPR textil | Informativa | E, I | No |
| etiquetado-marcado-ce | Etiquetado y marcado CE para vender productos online | Etiquetado y marcado CE… | marcado CE | Informativa/comercial | E, I | No |
| importaciones-eori | Importar productos para vender online: EORI, aduana e IVA | Importar productos para vender online… | EORI, IVA importación | Informativa/comercial | I | No |

### Países (`/paises/…`)
espana («Vender online en España: IVA, envases y obligaciones»), alemania, francia, italia, portugal, reino-unido, paises-bajos, belgica, polonia. Palabras «iva en <país>», «vender online en <país>». Público E/I. Sin riesgo; la de España arranca hablando de la empresa extranjera, bien.

### Marketplaces y canales (`/marketplaces/…`)
| URL | metaTitle | Palabra | Público | Riesgo |
|---|---|---|---|---|
| amazon-fba | Gestoría y asesoría fiscal para vendedores de Amazon FBA | gestoría amazon, asesoría amazon | I, E | Bajo: «gestoría» va acotada a Amazon (D-044 la asigna a ECC) |
| amazon-paneuropeo | Amazon Pan-European FBA: registros de IVA y obligaciones | amazon paneuropeo iva | I, E | No |
| shopify | Fiscalidad Shopify: IVA, OSS y textos legales de tu tienda | fiscalidad shopify | I | No |
| tiktok-shop | Vender en TikTok Shop España: IVA, requisitos y obligaciones | vender en tiktok shop | I, D | Bajo |
| woocommerce | Tienda online con WooCommerce: requisitos legales y fiscales | tienda woocommerce legal | I, D | Bajo: la sección «IVA y facturación» y Verifactu rozan AFD |
| miravia | Vender en Miravia: requisitos fiscales y legales | vender en miravia | I, D | Bajo: highlight «Alta como empresa o autónomo» |
| amazon-fbm | Amazon FBM: IVA, envases y obligaciones si envías tú | amazon fbm | I | No |
| etsy | Vender en Etsy desde España: alta, IVA y DAC7 | vender en etsy | **D**, I | Medio: «alta» en el title y FAQ «¿Tengo que ser autónomo…?» |
| ebay | Vender en eBay como profesional: IVA, DAC7 y garantías | vender en ebay profesional | D, I | Bajo |
| dropshipping | Dropshipping legal: IVA, IOSS, aduanas y producto | dropshipping legal | I | No (AFD lo cede expresamente) |
| productos-digitales-saas | IVA de productos digitales y SaaS en la UE: OSS y B2B | iva productos digitales UE | I, E | Bajo: el freelancer de servicios B2B es de AFD |

### Soluciones (`/soluciones/…`)
cuenta-amazon-suspendida, fondos-retenidos-amazon, registro-lucid-alemania, inspeccion-fiscal-ecommerce, adaptar-tienda-online-normativa, regularizar-iva-ecommerce. Todas con ángulo Amazon, DAC7, internacional o legal. Sin riesgo; «regularizar IVA» y «requerimiento» llevan «ecommerce/tienda online/Amazon» en title, lo que basta.

### Herramientas (`/herramientas/…`)
| Slug | metaTitle (estado actual del árbol de trabajo) | Público | Riesgo |
|---|---|---|---|
| evaluador-obligaciones-ecommerce | Evaluador gratuito de obligaciones para tiendas online | I, E | No |
| evaluador-oss-ioss | ¿Debo darme de alta en la OSS? Evaluador gratuito OSS/IOSS | I | No |
| evaluador-epr-envases | Evaluador EPR: registro de envases, LUCID e IDU por país | E, I | No |
| evaluador-gpsr | Evaluador GPSR: ¿cumplen tus productos el nuevo reglamento? | E, I | No |
| auditoria-juridica-tienda-online | Auditoría legal gratuita de tu tienda online en 10 preguntas | I, D | Bajo (jurídico, AFD no lo trabaja) |
| evaluador-fiscalidad-internacional | Evaluador de IVA internacional para vender online en Europa | I | No |
| evaluador-amazon-fba | Evaluador Amazon FBA: IVA, EPR y GPSR según tu programa | I | No |
| calculadora-costes-expansion | Calculadora de expansión ecommerce: trámites por país al año | I | No |
| calendario-fiscal-ecommerce | Calendario de OSS, IOSS, 349 e Intrastat para vender en la UE | I, E | Resuelto en el árbol de trabajo (c2) |
| hoja-ruta-vender-europa | Hoja de ruta para vender online en Europa desde España (D-090) | I, E | Bajo: sin «autónomo» ni «franquicia de IVA» en title, H1, slug ni meta. «alta en el ROI» (320/mes en DinoRANK, 08/12/2026) vive dentro del paso del ROI, no en el título; «registro LUCID» se queda en la solución de Alemania. El paso de franquicia transfronteriza explica que no está disponible: no se apunta a «franquicia iva» |
| comprobar-nif-iva-vies | Comprobar NIF-IVA en el VIES: ¿está activo el número? (D-097) | I, E | Medio: «NIF-IVA» y «alta en el ROI» las comparte AFD. ECC la plantea como comprobación de un número de cliente o proveedor de la UE y de su propia empresa que vende bienes en la UE; el caso del NIF español no válido lleva al ROI desde el ángulo de empresa que vende bienes en la UE, no al autónomo con servicios. Sin «autónomo» ni «renta» en title, H1, slug ni meta. Si compite con una URL de AFD, se ajusta la de ECC |
| calculadora-iva-paises-ue | Calculadora de IVA de los 27 países de la UE | I | **Medio** |
| evaluador-dac7 | ¿Informa Amazon, Etsy o eBay de mis ventas? Evaluador DAC7 | D, I, particulares | Bajo |
| evaluador-representante-fiscal | ¿Necesito representante fiscal para el IVA? Evaluador gratis | E | No |
| calculadora-margen-marketplace | Calculadora de margen para Amazon y Shopify con IVA | I, D | Bajo |
| evaluador-etiquetado-marcado-ce | ¿Mi producto necesita marcado CE? Evaluador de etiquetado | E, I | No |

### Blog (`/blog/…`)
| Slug | metaTitle | Palabra | Público | Riesgo |
|---|---|---|---|---|
| umbral-10000-euros-ventas-a-distancia | Umbral de 10.000 € en ventas a distancia en la UE | umbral 10000 euros | I | No (es justo la frontera; es nuestra) |
| dac7-que-informa-amazon-a-hacienda | DAC7: qué informan Amazon y Etsy a Hacienda | dac7 | D, I, particulares | Bajo |
| stock-amazon-otros-paises-iva | Stock de Amazon FBA en otros países y obligaciones de IVA | stock amazon otros países iva | I | No |
| como-vender-en-amazon | Cómo vender en Amazon desde España: guía paso a paso | cómo vender en amazon | D, I | Medio: sección «Autónomo o sociedad, y alta en Hacienda» y FAQ «¿Puedo vender en Amazon sin ser autónomo?» |
| motivos-suspension-cuenta-vendedor-amazon … requisitos-vender-amazon-reino-unido (11 piezas) | ángulo Amazon / país | I, E | No |

### Internacional (indexadas desde D-039)
35 páginas en/fr/de/it/nl (EPR, envases, IVA, representante fiscal, GPSR, abogado, Amazon) y 5 portadas. Público E. Sin solape con AFD.

### Planificado (docs/EDITORIAL.md)
Número de IVA intracomunitario; Qué es el IOSS; **Vender en Amazon sin ser autónomo**; **Inversión del sujeto pasivo en ventas online**; Registro de envases; Plazos de OSS, IOSS, 349 e Intrastat 2027 (ya corregido); **Verifactu para tiendas online**; Amazon Polonia y República Checa; Reclamar a Amazon fondos retenidos; Etiquetado en castellano.

### Blog inglés (D-098)
El blog inglés (`/en/blog/`) trabaja la intención informativa y deja la comercial a las páginas inglesas existentes, que conservan sus palabras: «fiscal representative / fiscal representation spain» → /en/fiscal-representative-spain/; «gpsr responsible person» → /en/gpsr-compliance-spain/; «how to sell on amazon spain» → /en/selling-on-amazon-spain/; «do i need a fiscal representative in spain» → la herramienta inglesa; registro de IVA en España → /en/vat-registration-spain/. Las guías inglesas enlazan a esas páginas (campo `article.topics`, que las lista en «Guides for this topic») y no compiten con ellas. Ninguna guía inglesa tiene como asunto principal lo que es de AFD (autónomo, IRPF, cuota; D-044); una prueba (`tests/unit/blog-en-contract.test.ts`) lo vigila en title, H1, slug y etiqueta. Hreflang de las guías con gemelo español: par ES↔EN con x-default en inglés; sin gemelo, solo canónica propia. Pendiente de DinoRANK: volúmenes de las palabras inglesas de las guías.

## 5. Qué publica o planea AFD (según su repositorio)

Rutas existentes: `/calculadora-autonomos/`, `/cuota-autonomos/`, `/simulador-irpf/`, `/calculadora-iva/`, `/modelos/modelo-130/`, `/calculadora-sueldo-neto/`, `/autonomo-o-sociedad-limitada/`, `/cuanto-facturar-autonomo/`, `/cuanto-reservar-para-hacienda/`, `/coste-trabajador/`, `/calculadora-alquiler/`, `/calendario-fiscal/`, `/herramientas/`, `/servicios/`, `/precios/`.
Planeadas: `/gestoria-autonomos/`, `/asesoria-fiscal-autonomos/`, `/modelos/modelo-303/`, `/modelos/modelo-390/`, `/modelos/modelo-347/`, `/modelos/modelo-349/`, `/alta-autonomo/` (con «darse de alta en Hacienda sin ser autónomo» y «cuánto puedo facturar sin darme de alta»), `/gastos-deducibles-autonomos/`, `/facturas/` (VeriFactu, factura electrónica), `/declaracion-renta-autonomos/`, glosario, páginas por profesión (excluidos vendedores de Amazon y ecommerce internacional).
Portada de AFD: title previsto «Asesoría fiscal online para autónomos y microempresas», con «asesoría fiscal online» (390) y «gestoría online autónomos» (590) como secundarias. **Es la misma palabra que hoy lleva el title de nuestra página de asesoría fiscal ecommerce.**

AFD ya se compromete a no trabajar: Amazon, marketplaces, OSS/IOSS, registro de IVA en otros países, representación fiscal, 360, EPR, GPSR, LUCID, Intrastat, IVA de ventas a distancia, tipos de IVA de otros países, calculadoras de IVA UE y de margen, «qué es el VAT», empresas extranjeras.

## 6. Matriz de propiedad de palabras clave

| Palabra | Vol. | Propietario | URL ECC actual | Acción en ECC |
|---|---|---|---|---|
| asesoría fiscal online (+ asesoria fiscal online) | 210 + 390 | **AFD** | /servicios/asesoria-fiscal-ecommerce/ (title y H1) | **Retitular**: quitar «online» del title y del H1 (sección 8) |
| asesoría fiscal online gratis / gratuita | 170 + 170 | AFD (o nadie) | — | No trabajar |
| asesoría fiscal ecommerce | sin dato | ECC | /servicios/asesoria-fiscal-ecommerce/ | Mantener como principal |
| gestoría tienda online / gestoría negocios online | 10 / 10 | Compartida con criterio: ECC si hay marketplace o venta fuera | — | Secundaria en el cuerpo, no en title |
| gestoría amazon / asesoría amazon | 70 / 40 | ECC | /marketplaces/amazon-fba/ | Mantener |
| asesoría fiscal autónomos / gestoría autónomos | 210+170 / 1.900 | AFD | — | No usar en title, H1 ni meta (D-044) |
| gestoría online autónomos | 590 | AFD | — | Ídem |
| calculadora iva | 49.500 | AFD | — (riesgo: /herramientas/calculadora-iva-paises-ue/) | **Especializar intención**: title con «UE» y «ventas a distancia» |
| tipos de iva en europa / iva por países UE | 30 / 10 | ECC | /herramientas/calculadora-iva-paises-ue/ | Mantener como objetivo real de la calculadora |
| calculadora autónomos / cuota autónomos / simulador irpf | 1.900 / 8.100 / 4.400 | AFD | — | No trabajar |
| declaración renta | 74.000 | AFD | — | No trabajar |
| gastos deducibles (autónomos) | 880 + 390 | AFD | — | No trabajar; si hace falta, «IVA deducible de comisiones de Amazon» con ángulo marketplace |
| modelo 303 / modelo 303 autónomos | 49.500 / 210 | AFD (tema principal) | Mención en asesoria-fiscal-ecommerce («Modelo 303 y 390 con ventas intracomunitarias…») | Mantener la mención; no usar en title/H1 |
| modelo 303 de no establecidos | sin dato | ECC | /servicios/representacion-fiscal/, /paises/espana/ | Mantener |
| modelo 130 / renta autónomos | 22.200 / 320 | AFD | — (antes en el calendario) | Resuelto con calendario c2 |
| calendario fiscal autónomos | 90 + 70 | AFD | /herramientas/calendario-fiscal-ecommerce/ | Resuelto en árbol de trabajo (title, H1, meta, lógica c2); ver 7.3 por el slug |
| modelo 369 / OSS / IOSS | 1.300+ | ECC | /servicios/oss-ioss/ | Mantener |
| modelo 349 | — | Compartida: ECC para entregas de bienes; AFD para servicios a empresas UE | /servicios/intrastat-roi-vies/ | Mantener; H1 ya habla de «vendedores online» |
| alta en el ROI / NIF-IVA | 210 | Compartida con AFD, igual que el 349; **ECC solo con el ángulo de empresa que vende bienes en la UE** (D-091, pendiente de confirmación del propietario) | /servicios/intrastat-roi-vies/ (comercial) y /blog/alta-en-el-roi/ (guía) | Guía nueva el 08/12/2026; ver sección 11 |
| número iva intracomunitario | 880 (+~900) | ECC (D-044) | plan editorial | Mantener, con ángulo «para vender a empresas de otros países»; AFD no la reclama |
| inversión del sujeto pasivo | 2.900 (SEO.md) | Compartida: ECC bienes intracomunitarios y Amazon; AFD servicios, obras y factura a cliente extranjero | plan editorial | **Especializar intención** (sección 8) |
| vender en amazon sin ser autónomo | ~600 | ECC (D-044), con frontera | plan editorial + FAQ de /blog/como-vender-en-amazon/ | **Especializar intención** (sección 7.2) |
| darse de alta en Hacienda sin ser autónomo | 110 | AFD | — | No trabajar |
| verifactu tienda online / verifactu autónomos | 20 / 2.900 | ECC solo con ángulo de plataforma; la genérica es AFD | plan editorial | **Especializar** o eliminar del plan (7.6) |
| vender en etsy | sin dato aquí | ECC (AFD lo cede), con frontera | /marketplaces/etsy/ | Especializar: quitar «alta» del title |
| dac7 | sin dato aquí | ECC | /blog/dac7-…, /herramientas/evaluador-dac7/ | Mantener |
| vat registration spain / spanish vat number | 30 / 90 (GB); ~2.400 en DinoRANK ES (12/12/2026) | ECC | /en/vat-registration-spain/ (transaccional) y /en/blog/spanish-vat-number-format/ (formato, ejemplos, comprobación, D-102) | La guía responde «qué forma tiene / cómo se comprueba» y enlaza al servicio; el servicio conserva «Spanish VAT registration» |
| spain vat registration number format | 40 (GB) | ECC | /en/vat-registration-spain/ | Añadir respuesta en FAQ (ESB12345678 / ES + NIF) |
| fiscal representative spain / spanish fiscal representative | 10 / 0 (GB) | ECC | /en/fiscal-representative-spain/ | Mantener |
| epr representative spain / packaging registration spain | 0 / 0 (GB) | ECC | /en/epr-…, /en/packaging-… | Mantener por intención y conversión; no esperar tráfico |
| amazon fba vat spain | 0 (GB) | ECC | /en/selling-on-amazon-spain/ | Mantener; no merece página propia |
| gpsr responsible person | 30 GB / 10 US (CPC 15–28) | ECC | /en/gpsr-compliance-spain/ | **Retitular** cuando se revise: meter «responsible person» en el title inglés |
| ecommerce lawyer spain | 0 (GB) | ECC | /en/ecommerce-lawyer-spain/ | Mantener |
| spanish vat for foreign companies | 0 (GB) | ECC | /en/vat-registration-spain/ | Ya cubierta como secundaria en el title |
| european ecommerce compliance | 0 (GB) | ECC (marca) | portada /en/ | Nada que hacer; marca sin demanda |

## 7. Coincidencias problemáticas en ECC y qué hacer

### 7.1 Title y H1 de /servicios/asesoria-fiscal-ecommerce/ (ya conocida)
Problema: «Asesoría fiscal online para ecommerce y marketplaces» y H1 «Asesoría fiscal online para tiendas…» compiten por «asesoría fiscal online», la palabra de la portada de AFD. Las búsquedas «asesoría fiscal online» y sus variantes «gratis/gratuita/particulares» son de autónomos y particulares; el cliente de ECC no busca así. El árbol de trabajo ya reescribió meta, destacado y FAQ, pero title y H1 siguen igual (SEO.md lo deja «pendiente del propietario»).
Acción: retitular (sección 8). No se pierde tráfico porque hoy no hay ninguno. La fila de precios «Autónomo con ventas a otros países… (contabilidad, IVA, IRPF y OSS) desde 59 €/mes (D-047)» y «Alta censal y puesta en marcha (036…)» son solape de **servicio**, no de SEO; siguen pendientes del propietario (D-044).

### 7.2 «Vender en Amazon sin ser autónomo» (plan editorial, ya conocida)
Problema doble: (a) AFD planea «darse de alta en Hacienda sin ser autónomo» (110) y «cuánto puedo facturar sin darme de alta» en su pilar `/alta-autonomo/`, que es la misma pregunta sin Amazon; (b) dentro de ECC, la FAQ de /blog/como-vender-en-amazon/ responde a la misma consulta.
Acción: especializar, no eliminar. D-044 asigna la palabra a ECC por la intención Amazon (~600, la mayor de las frontera que tenemos). La pieza responde «cuándo vender en Amazon pasa a ser actividad económica, qué ve Hacienda por DAC7 y qué cambia si vendes fuera de España»; no explica cómo darse de alta de autónomo, ni cuota, ni tarifa plana. Para el alta, una línea de derivación a AFD **requiere ampliar D-044** (hoy solo hay tres puntos de venta cruzada); si no se amplía, la pieza enlaza a /servicios/asesoria-fiscal-ecommerce/, donde ya está el bloque de AFD. La FAQ del pilar se acorta y enlaza a la pieza para no competir.

### 7.3 Calendario fiscal (ya conocida)
Resuelto en el árbol de trabajo: c2 solo calcula OSS, IOSS, 349, Intrastat y el 303/390 del no establecido; title, H1, meta y FAQ sin «autónomos»; EDITORIAL.md ya cambió la pieza de enero a «Plazos de OSS, IOSS, 349 e Intrastat en 2027».
Queda: el slug `calendario-fiscal-ecommerce` contiene «calendario fiscal». Recomendación: **mantener el slug**. Con title y H1 acotados el riesgo es mínimo, hay enlaces internos y embebido apuntando a él, y una redirección sin tráfico que proteger no compensa. Revisar solo si DinoRANK, con el tracking activo, muestra la URL para «calendario fiscal autónomos».

### 7.4 Calculadora de IVA de 27 países (ya conocida)
Problema: «Calculadora de IVA de los 27 países de la UE» y H1 «Calculadora de IVA por país de la Unión Europea» empiezan por «calculadora de IVA», el inicio exacto de una consulta de 49.500 que es de AFD (`/calculadora-iva/`, su primer quick win). La demanda real de la nuestra es «tipos de iva en europa» (30). No es probable que la nuestra gane la genérica, pero sí que Google la pruebe y dé mala señal de satisfacción.
Acción: especializar intención. Que el title empiece por lo que la distingue (UE, ventas a otros países, OSS) y que el H1 diga «tipos de IVA». Sin derivar a AFD (D-044 no lo prevé y el usuario de esta herramienta vende fuera).

### 7.5 «Inversión del sujeto pasivo en ventas online» (plan editorial, nueva)
Problema: AFD reclama «factura a cliente extranjero (inversión del sujeto pasivo en servicios)» y obras. «Inversión del sujeto pasivo» a secas (2.900) es genérica.
Acción: especializar. Pieza solo de entregas intracomunitarias de bienes, compras de servicios a Amazon Europe y adquisiciones de stock; title sin la palabra sola en cabeza (sección 8).

### 7.6 «Verifactu para tiendas online» (plan editorial, nueva)
Problema: VeriFactu es obligación doméstica de facturación; AFD la tiene en su pilar `/facturas/` («verifactu autónomos» 2.900). La versión «tienda online» tiene 20 búsquedas.
Acción: especializar o eliminar del plan. Solo tiene sentido como pieza de plataforma: qué hacen Shopify, WooCommerce y los marketplaces (Amazon factura por ti con el servicio de cálculo de IVA, autofacturación) y qué no. Si no se puede escribir con ese ángulo, eliminarla del plan y dejar la mención actual en /marketplaces/woocommerce/.

### 7.7 /marketplaces/etsy/ (nueva)
Problema: title «Vender en Etsy desde España: alta, IVA y DAC7» y FAQ «¿Tengo que ser autónomo para vender en Etsy?». El vendedor típico de Etsy en España es pequeño y doméstico (público de AFD), y «alta» en el title atrae la consulta de alta de autónomo.
Acción: retitular para cambiar «alta» por lo que es nuestro (ventas a otros países, DAC7). La FAQ se queda: es breve y útil; el cuestionario de presupuesto ya deriva al vendedor solo doméstico de Etsy/eBay/tienda propia (D-044).

### 7.8 /blog/como-vender-en-amazon/ (nueva, menor)
Sección «1. Autónomo o sociedad, y alta en Hacienda» con 036/037, IAE y RETA. Es necesaria en una guía paso a paso y no está en title ni H1. Acción: mantener; acortar a lo imprescindible y no ampliar con cuota, tarifa plana ni gastos. La FAQ de «sin ser autónomo» enlaza a la pieza de 7.2 cuando exista.

### 7.9 /marketplaces/miravia/ y /marketplaces/woocommerce/ (nueva, menor)
Highlights «Alta como empresa o autónomo» (Miravia) y «Facturación y sistemas de facturación» (WooCommerce). Acción: mantener; no subirlos a title/H1. En Miravia, cambiar el highlight por «Alta como vendedor y requisitos de la plataforma» si el propietario quiere ser estricto. Sin urgencia.

### 7.10 /marketplaces/productos-digitales-saas/ e /servicios/intrastat-roi-vies/ (nueva, menor)
Riesgo de atraer al freelancer que presta servicios a empresas de la UE (349 de servicios, ROI), que AFD reclama. Ambos títulos ya hablan de «productos digitales y SaaS» y «tiendas online», lo que basta. Acción: mantener; en el cuerpo de Intrastat/ROI, una frase que diga que el caso es la venta de bienes.

### 7.11 Evaluador y artículo DAC7 (nueva, menor)
El H1 del artículo nombra Wallapop y atrae a particulares que venden lo que tenían. No es público de AFD (que no trata C2C) ni de ECC. Acción: mantener; si se revisa, priorizar Amazon, Etsy y eBay en el H1. Sin urgencia.

### 7.12 Sin problema (revisado)
Portada («Asesoría fiscal y jurídica para ecommerce internacional»), /tarifas/, /herramientas/, /blog/, países, soluciones, clúster Amazon por país, todas las páginas EPR/GPSR/RAEE/pilas/textil/CE/EORI, representación fiscal y las 40 páginas internacionales. Los titles son absolutos (`src/lib/seo.ts`), así que no hay « | ECC» duplicado.

No se propone borrar ninguna página publicada: sin tráfico medido no hay base para hacerlo, y todas tienen un ángulo de ECC defendible.

## 8. Titles y H1 propuestos

Solo para lo que cambia. Longitudes de title aproximadas entre paréntesis.

| URL | Title actual | Title propuesto | H1 propuesto |
|---|---|---|---|
| /servicios/asesoria-fiscal-ecommerce/ | Asesoría fiscal online para ecommerce y marketplaces | Asesoría fiscal ecommerce: IVA en la UE, OSS y marketplaces (60) | Asesoría fiscal para tiendas online y vendedores de marketplaces que venden fuera de España |
| /herramientas/calculadora-iva-paises-ue/ | Calculadora de IVA de los 27 países de la UE | Tipos de IVA en la UE: calculadora por país para ventas con OSS (62) | Tipos de IVA de los 27 países de la UE y cuánto te queda en cada uno |
| /marketplaces/etsy/ | Vender en Etsy desde España: alta, IVA y DAC7 | Vender en Etsy desde España: IVA, ventas a la UE y DAC7 (54) | Vender en Etsy desde España: IVA, ventas a otros países y lo que Etsy cuenta a Hacienda |
| /en/gpsr-compliance-spain/ (al revisar) | GPSR compliance for selling consumer products in Spain | GPSR responsible person and compliance for selling in Spain (59) | Se mantiene |
| Plan: «Vender en Amazon sin ser autónomo» | — | Vender en Amazon sin ser autónomo: cuándo ya es una actividad (59) | ¿Puedo vender en Amazon sin ser autónomo? Cuándo Hacienda lo considera actividad |
| Plan: «Inversión del sujeto pasivo en ventas online» | — | Inversión del sujeto pasivo al vender a empresas de la UE (55) | Inversión del sujeto pasivo en ventas de productos a empresas de otros países de la UE |
| Plan: «Verifactu para tiendas online» (si se mantiene) | — | Verifactu en Shopify, WooCommerce y marketplaces (48) | Verifactu en tu tienda online: qué hace la plataforma y qué te toca a ti |

Metas: la de asesoría fiscal ecommerce ya está reescrita en el árbol de trabajo y sirve con el nuevo title. Para la calculadora: «Calcula el IVA de una venta en cualquier país de la UE y compara el neto en los 27. Para vendedores que superan los 10.000 € y declaran por la OSS.»

## 9. Decisiones

Resueltas por el encargo del propietario de 30/11/2026 (D-046), que asigna a AFD «asesoría fiscal online», el alta de autónomos y la facturación nacional:

1. «Asesoría fiscal online» pasa a AFD. Aplicado: /servicios/asesoria-fiscal-ecommerce/ se retitula según la sección 8.
2. «Vender en Amazon sin ser autónomo» se mantiene con ángulo Amazon y DAC7, sin explicar el alta. No se amplía D-044: la pieza enlaza a /servicios/asesoria-fiscal-ecommerce/, que ya lleva el bloque de AFD.
3. «Verifactu para tiendas online» sale del plan editorial (facturación nacional, AFD). Se mantiene la mención en /marketplaces/woocommerce/.

Aplicado también: calculadora de tipos de IVA de la UE, Etsy y /en/gpsr-compliance-spain/ (sección 8); «Inversión del sujeto pasivo» acotada a ventas de bienes a empresas de la UE.

Pendiente del propietario:

4. Alcance de las filas de precio de autónomo (IRPF incluido) y de «Alta censal». Es solape de servicio, no de SEO. Criterio del encargo: no se eliminan servicios especializados de ECC por incluir IVA o contabilidad; un autónomo con ventas a otros países de la UE por encima del umbral es de ECC.

## 10. Seguimiento

Cuando se dé de alta el proyecto en DinoRANK con Search Console, vigilar con `canibalizaciones` y tracking: asesoría fiscal online, calculadora iva, calendario fiscal autónomos, vender en amazon sin ser autónomo, inversión del sujeto pasivo, verifactu, modelo 349. Si una URL de ECC aparece en el top 30 de una palabra de AFD, se ajusta el title de ECC, no el de AFD. Pedir a AFD que haga lo mismo con modelo 369, OSS, IOSS, intrastat y número iva intracomunitario. Repetir la lectura de la web de AFD cuando su dominio resuelva.

## 11. Ajustes del 08/12/2026 (D-091)

Datos del propietario: Search Console, últimos 28 días (148 consultas), y DinoRANK (ES, 08/12/2026). Impresiones y posición media; los volúmenes mensuales son de DinoRANK. Un objetivo por consulta, para que dos páginas nuestras no compitan.

| Consulta | Datos | URL objetivo | Cambio |
|---|---|---|---|
| alta en el roi, alta roi, dar de alta en el roi, darse de alta en el roi, alta roi aeat, comprobar alta roi, alta en el roi con efectos retroactivos | 320 / 320 / 170 / 170 / 210 / 70 / 20 al mes; SERP de la Agencia Tributaria, infoautónomos y gestorías | /blog/alta-en-el-roi/ (nueva) | Palabra compartida con AFD; ECC solo con el ángulo «empresa que vende bienes en la UE» (misma regla que el 349), pendiente de confirmación del propietario. El autónomo que solo presta servicios a empresas de la UE queda fuera del ángulo. /servicios/intrastat-roi-vies/ sigue siendo la página comercial y enlaza a la guía |
| vender en amazon alemania desde españa | 9 impresiones, posición 39 (24 en DinoRANK días antes) | /blog/requisitos-vender-amazon-alemania/ | Title «IVA y LUCID» (el representante queda en el H1 y en el cuerpo), intro que responde la consulta, tabla por stock, representante autorizado, FAQ con la frase exacta |
| como vender en amazon desde españa | 880 al mes, posición 55-80 | /blog/como-vender-en-amazon/ | Title, H1, intro y FAQ con venta a la UE; sin ampliar alta, cuota ni tarifa plana (7.8) |
| vender en amazon, requisitos para vender en amazon | 32 impr. pos. 69; 8 impr. pos. 76 | sin cambio | Genéricas: las comparten el pilar y /blog/vender-en-amazon-sin-ser-autonomo/. No se retoca para no abrir canibalización |
| partita iva spagnola, partita iva spagna, partita iva in spagna | 15 impr. pos. 13,5; 52 para «in spagna» | /it/partita-iva-spagnola/ | Title «per aziende italiane», H1 con «come aprirla in Spagna», pasos de NIF con N, 036 y ROI, tres FAQ |
| fiscal representation spain, fiscal representative | 24 impr. pos. 57; 20 impr. pos. 58 | /en/fiscal-representative-spain/ | Title con «Fiscal representation in Spain», intro y FAQ. La herramienta /en/tools/fiscal-representative-checker/ cede la palabra (pasa a «do i need a fiscal representative in spain») y /servicios/representacion-fiscal/ enlaza a la página inglesa |
| representante autorizado | 21 impr. pos. 61 | /servicios/representante-autorizado-epr/ | Title con «EPR de envases», intro y FAQ que definen el término. Es ambiguo (GPSR, Hacienda), por eso el title lo acota |
| iva amazon fba | 17 impr. pos. 80 | /marketplaces/amazon-fba/ | Title y H1 con «IVA en Amazon FBA», FAQ «¿Qué IVA se paga con Amazon FBA?». No /marketplaces/amazon-fbm/ (el stock se queda en España, otra intención) ni el evaluador (herramienta) |
| gemachtigd vertegenwoordiger epr | 8 impr. pos. 34 | /nl/epr-vertegenwoordiger-spanje/ | Title, H1, intro y FAQ con «gemachtigde vertegenwoordiger» (la forma gramatical; Google trata las dos igual) |
| how to sell on amazon spain | 8 impr. pos. 19 | /en/selling-on-amazon-spain/ | Title, H1, intro y FAQ «How do I sell on Amazon Spain from abroad?» |

Seguimiento: añadir estas consultas al tracking de DinoRANK y revisar a las cuatro semanas (07/01/2027) con `canibalizaciones`. Si /marketplaces/amazon-paneuropeo/ o el blog de stock aparecen para «iva amazon fba», se ajusta el de menor intención, no el objetivo.

## 12. Ola A del blog en inglés (08/12/2026)
Las ocho guías nuevas son inglés primero, sin gemelo español ni hreflang. Cada una tiene una sola intención y enlaza a la página dueña de su palabra principal en vez de competir con ella (D-091). Los volúmenes en inglés no se han verificado (DinoRANK no estaba disponible en esta unidad): son hipótesis de intención, no cifras.

| Guía (`/en/blog/<slug>/`) | Palabra principal | Intención | Enlaza a la página dueña de |
|---|---|---|---|
| spanish-nif-foreign-company | spanish nif for foreign company | Informativa, cómo obtener el NIF | vat registration spain, fiscal representative spain |
| amazon-pan-eu-spanish-vat | amazon pan eu vat spain | Informativa, IVA con stock en España | selling on amazon spain (dueña de «how to sell on amazon spain»), amazon pan-european fba |
| oss-vs-spanish-vat-registration | oss vs vat registration | Comparativa, decisión | vat registration spain, herramienta OSS/IOSS |
| sell-to-spain-from-outside-eu | sell to spain from uk, sell to spain from usa | Informativa, vendedor de fuera de la UE | vat registration spain, countries/spain |
| spain-vat-rates-ecommerce | spain vat rate | Informativa, tipos de IVA | vat registration spain, countries/spain |
| gpsr-label-checklist-online-sellers | gpsr label requirements | Lista práctica | gpsr compliance spain |
| spanish-warehouse-3pl-vat-intrastat-epr | ship from spanish warehouse vat | Informativa, almacén o 3PL | vat registration spain, packaging registration spain |
| epr-spain-foreign-sellers | epr spain | Informativa, EPR por régimen | epr authorised representative spain, packaging registration spain |

Reglas: ninguna guía usa «fiscal representative spain» ni «how to sell on amazon spain» en title, H1 o slug (la prueba `blog-en-wave-a` lo comprueba); nada de autónomo, IRPF ni cuota en title, H1 o slug (frontera con AFD, D-044/D-046). Titles de 60 caracteres como máximo y meta de 120 a 160. Seguimiento: añadir estas consultas a DinoRANK y revisar canibalizaciones con las páginas dueñas tras el primer mes de indexación.
## 12. Presupuesto al instante (08/12/2026, D-096)

| Consulta objetivo | URL | Notas |
|---|---|---|
| presupuesto representación fiscal España, cuánto cuesta el alta de IVA en España para una empresa extranjera | /presupuesto/instantaneo/ | Cuelga de /presupuesto/ (intención de cotizar). Title «Presupuesto al instante: IVA y representación fiscal en España»; H1 «Cuánto cuesta vender legalmente en España: presupuesto desglosado». Sin «autónomo», «cuota» ni «tarifa plana» (territorio de AFD) |
| spanish vat registration cost, fiscal representation spain price, spanish vat registration quote | /en/quote/instant/ | Gemela inglesa con x-default inglés. No compite con /en/vat-registration-spain/ ni /en/fiscal-representative-spain/ (explican el trámite; esta enseña el precio y las partidas) |

La página es estática y canónica sin parámetros: los enlaces con `?empresa=`, `?canal=` y `?necesidades=` (o `company`, `channel`, `needs`) no se indexan por separado. No sustituye a /tarifas/ (tabla por servicio): ahí se enseña cada honorario; aquí se arma el presupuesto de un caso.
