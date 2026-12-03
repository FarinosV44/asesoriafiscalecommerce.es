# Competencia de la plataforma de ECC: funciones, precios y propuesta de área privada

Investigación del 03/12/2026 (consultas web de ese día salvo indicación). Ámbito: empresas de ecommerce, sobre todo extranjeras, que venden en España y en Europa (IVA de no establecidos, representación fiscal, OSS/IOSS, 349/Intrastat, devolución de IVA, Amazon FBA, EPR, GPSR). Lo del autónomo en España es de Asesoría Fiscal Digital (D-044) y no entra. Complementa `docs/PRICING.md` (D-040, D-047) y `docs/LEGAL-MATRIX.md`. Sirve a D-054.

Leyenda: **[O]** página oficial leída · **[T]** tercero (a menudo competidor; recomprobar antes de publicar) · **[B]** extracto de buscador o página no abierta (evidencia más débil) · **n/m** no mencionado (no significa que no exista).

## 0. Resumen
1. **El mercado ha cambiado en 2026.** Taxdoo dejó la gestión del IVA y remite a Marosa (cierre a finales de abril de 2026 según un tercero) [R9, R14]. Wolters Kluwer compró Marosa (anuncio del 10/08/2026) [R11].
2. **El software se regala y el servicio se cobra.** Hellotax dice que su software de IVA «is available for free» [R2]; Marosa incluye VATify en la cuota [R8, R9]; Amazon integra el IVA en Seller Central [R15]. Las herramientas de pago sin servicio son baratas: Ecosistant (EPR) desde 17,90 € por país y año [R34], Quaderno 24–124 al mes [R26], EPR de Lappa 190–620 € [R20]. **El área privada de ECC sirve para captar y retener clientes del servicio; no es el producto principal.**
3. **Lo que ya es normal:** panel por país con plazos, conexión con Amazon/Shopify o CSV, aviso de umbrales, buzón de cartas de Hacienda traducidas, almacén de documentos, varios usuarios y, en EPR, los números de registro que pide Amazon.
4. **Hueco claro (inferencia):** nadie junta en una ficha por país lo que pide el marketplace (NIF-IVA, OSS, EORI, número EPR por flujo, LUCID, persona responsable GPSR), quién lo gestiona y cuándo caduca.
5. **ECC está en el tramo caro** (alta 350–470 € frente a 150–300 €; gestión desde 119 €/mes por país frente a 25–119 €; representación fiscal 590–900 €/año frente a 250 €/año de Amazon). D-047 se comparó con Hellotax y Marosa; el tramo bajo (Amazon, AVASK, Lovat) no estaba. Información para el propietario, no propuesta de cambio.
6. **Planes propuestos:** Gratis, Control (autoservicio, 29 €/mes o 290 €/año sin IVA, por decidir), Gestión (servicio con asesor según `fees.ts`/`prices.ts`, con Control incluido) y Empresa (a medida). Detalle en §6.

**No verificado:** página general de precios de Marosa (404; se usa la de clientes de Taxdoo, con tarifa Early Bird caducada el 16/01/2026); precios de Avalara (extracto) y ProductIP (404); precios oficiales actuales de Lovat (terceros y promoción de eBay de 2022); Eurora (dominio en venta); RLG, Valpak y Landbell (solo extractos); Taxually no publica precios de IVA y su portada tiene cifras contradictorias. Opiniones de clientes (Trustpilot, G2) sin revisar. Ecoembes y Ecovidrio son SCRAP, no competidores.

## 1. Competidores

| Competidor | Segmento | Modelo | Precios publicados (03/12/2026) | Países | Evidencia |
|---|---|---|---|---|---|
| Hellotax | IVA para vendedores online | Cuota mensual por país + alta | New Seller 49 €/mes por país (≤500 tx/año, 1 integración); Established 119 €/mes por país (ilimitado, gestor, 1 h/año); 5 Countries 470 €/mes; OSS 89 €/mes + 149 € alta; alta IVA 300 €/país; −20 % anual | BE, CZ, FR, DE, IT, NL, PL, SK, ES, SE, UK, IE | [O] R1, R2 |
| Taxually | IVA, sales tax EE. UU., EPR | Presupuesto (IVA); EcoTax con precios | EcoTax: registro desde 150 €; informes 150/600/1.800 €/año (anual/trimestral/mensual); retroactivo 150 €; baja 150 € | EcoTax: DE, FR, ES (envases, RAEE, pilas, plástico) | [O] R4–R6 |
| Marosa (Wolters Kluwer) | IVA multipaís, e-factura, devoluciones | Cuota por país y año | 1.100 € (1–2 NIF), 1.300 (3–5), 1.600 (5+), con declaraciones, Intrastat, ECSL; alta IVA 299 €; alta OSS/IOSS 399 €; asesoría 199 €/h; 30 € por carta; OSS 949 €/año; IOSS 1.199 €/año | 21 países | [O] R8, R10, R11 |
| Taxdoo | Contabilidad ecommerce (DE) | Sin precios | Ha dejado la gestión del IVA | DE | [O] R9, R13; [T] R14 |
| VAT Services on Amazon | Vendedores de Amazon | Alta + presentación | Alta 150 €/país; traspaso 95 €; presentación 350 €/año (=29,17 €/mes); representación fiscal 250 €/año; sin IVA; folleto sin fecha (metadatos 16/01/2024); 6 meses gratis | UK, DE, FR, IT, ES, PL, CZ | [O] R15, R16 |
| AVASK | Amazon y marketplaces | Autoservicio / Premium / Empresa | Alta desde 150 €/país; desde 25 €/mes/país; EPR alta 45 €/categoría y 70 €/categoría/año; fuera de la UE 300 € + 128 €/mes | UE, UK, resto | [O] R18, R19 |
| Lovat / Lappa | IVA, EPR, GPSR, e-factura | Tramos | EPR 190/220/620 € (1/4/100 t; 1/3/5 usuarios); alta 150/250/1.200 €; IVA 35/65/450 €/mes [T]; representante fiscal 80 €/mes (eBay 2022); GPSR presupuesto | «111 países» | [O] R20, R22, R24; [T] R25 |
| Quaderno | Software de cálculo e informes | Mensual por transacciones | 24 / 41 / 83 / 124 (25–2.500 tx); Enterprise a medida | Internacional | [O] R26 |
| SimplyVAT (Tribexa) | IVA, EPR, GPSR | Presupuesto | Sin precios (foro: >600 £/mes varios países [B]) | 13 UE + UK, CH, NO, EE. UU. | [O] R28 |
| SimpleVAT (app Shopify) | Shopify | Mensual | 25–74 $; valoración 1,5/5 (4 opiniones) | DE, FR, IT, ES, GB, PL, CZ | [O] R29 |
| Avalara | Mediana y gran empresa | Presupuesto | eBay: 678 € alta + 103 €/mes/país [B] | UE + | [O] R30; [B] R31 |
| Eurofiscalis | Representación fiscal | Presupuesto | Sin precios; «NIF en 40 días máximo» | ES y otros | [O] R44 |
| Fonoa | Empresas y marketplaces (API) | Volumen | Sin precios | Global | [O] R32 |
| Ecosistant | EPR ecommerce | Autoservicio por país/año | 24,90 € primer año, 17,90 € renovación; plan Europa 299–399 €; DE gratis; sin tasas de SCRAP | UE27 + UK, NO, CH | [O] R34 |
| Lizenzero / Interzero | Envases DE y EPR UE | Licencia anual | DE desde 39 €/año | DE + UE | [O] R35 |
| AuthoriseMe (Circular Pro) | Representante autorizado de envases | Servicio + representante | ES: desde 199 €/año + 75 €/año; SCRAP aparte | ES, AT, DE, SK, CZ | [O] R36 |
| Landbell, RLG/Valpak | Representación y SCRAP | n/m | n/m | UE / global | [B] R37, R38 |
| Adherent (ex Compliance & Risks) | Inteligencia normativa de producto | Demo | Sin precios | Global | [O] R39 |
| EAS Project | GPSR, IOSS, EPR | Anual por tipo de producto | GPSR 199 € (1 tipo), 349 (2), 690 (6), 1.790 (16) | UE | [O] R40 |
| EaseCert | GPSR | Pago único | 400–500 € con impuestos | UE | [O] R41 |
| Mercado GPSR | — | — | 150–500 €/año [T]; 650–2.000 €/año [B] | — | R42, R43 |

## 2. Funciones de los portales, por área
Abreviaturas: H Hellotax · T Taxually · M Marosa · AZ Amazon · AV AVASK · L Lovat/Lappa · Q Quaderno · S SimplyVAT · E Ecosistant · LZ Lizenzero · AM AuthoriseMe · EAS · EC EaseCert · F Fonoa.

| Función | Quién (evidencia) | Límite por plan | Para ECC |
|---|---|---|---|
| Alta y seguimiento del registro por país | AZ [R16]; AV [R19]; T [R5]; E [B R48]; H, M | Tarifa única por país | ECC ya cobra el alta; falta mostrar el estado |
| Conexión con Amazon | M (API mensual) [R9]; AV [R18]; T [R5]; H [R2]; AZ [R15]; Q [R26] | Nº de integraciones (H 1 o varias; Q 1; L 1/2/3) | API con rol restringido (§4.3) |
| Shopify, eBay, WooCommerce, Etsy, Zalando | H [R2]; Q [R26]; M (Zalando) [R9]; T [R5]; S [R28]; Etsy solo EAS [R40] | Igual | |
| Importación CSV/Excel y validación | H [R2]; M [R8]; T («250 reglas») [R5] | Todos los planes | El MVP arranca aquí |
| Cálculo del IVA y deuda por país | T [R4]; AZ [R15]; H [R2]; Q [R26]; F [R32] | En la cuota de presentación | Estimación con fuentes, no declaración |
| Declaraciones con aprobación del cliente | T [R5]; AZ, H, M, S; AV [R18] | Por país y mes | Solo lo que ECC presenta de verdad (§4.4) |
| Calendario y avisos | H [R2]; AZ [R15]; T [R4]; AM [R36]; E [R34] | Todos | `src/rules/calendar.ts` |
| Pago del IVA | T OneTax [R4]; AZ [R15]; AV [R18]; H (instrucciones) [R2] | Producto aparte | ECC no custodia fondos |
| Buzón de cartas de Hacienda | H (OCR y traducción IA) [R1, R2]; M (30 €/carta) [R8, R10]; AV [R18]; T [R5] | Por carta o extra | Muy valorado por el extranjero |
| Almacén de documentos | T [R5]; H [R2]; LZ [R35]; E [B]; EC [R41] | Todos | |
| Umbral OSS de 10.000 €, stock y movimientos | H [R2]; T [R5]; Q [R26, B R27]; SimpleVAT [R29] | Planes comunes | Base AEAT [B R46]; fácil con las reglas de ECC |
| EPR por país y flujo, números para marketplaces | T EcoTax [R6, R7]; E [R34]; L [R20]; AV [R19]; LZ (LUCID) [R35]; AM [R36]; S [R28] | Por país, flujo, toneladas o frecuencia | ES: número RAP en Amazon; si falta, «Pago en tu nombre» [R17] |
| GPSR: fichas de producto y persona responsable | EAS [R40]; EC [R41]; L [R22]; S [R28]; Adherent [R39] | Por tipo de producto o riesgo | Riesgo alto (LEGAL-MATRIX 7) |
| Representación fiscal | AZ [R15]; L [R24]; T [R5]; Avalara [R30]; Eurofiscalis [R44]; AV [R18] | Extra por país | Nadie tiene portal específico; fuerte de ECC |
| Intrastat, ECSL (349), SAF-T | AZ, M [R15, R8]; Eurofiscalis [R44]; S [R28] | Incluido o extra | |
| Devolución de IVA extranjero | M [R11]; AV (Premium) [R18]; S, Eurofiscalis | Premium | ECC: 360 desde 180 € o 15 % a éxito |
| Varias empresas y usuarios | H [R2, R3]; Q [R26]; L [R20]; F [R32] | Por plan | |
| API | M [R10]; Q [R26]; F [R32] | Por plan | ECC ya tiene MCP público (D-048) |
| Asistente con IA | M (Cortex, base cerrada) [R10]; H [R2]; F [R32]; Adherent [R39] | Sin precio visible | Modelo: base cerrada con fuentes |
| Facturación del servicio | H (−20 % anual); Q (sube de plan); LZ (renovación con preaviso); AZ (6 meses gratis) | — | |
| Persona de contacto | H (1–3 h/año); M (199 €/h); AV (Premium); S (15 min gratis) | Planes altos | |

## 3. Huecos y amenazas
**Huecos (inferencias):** ficha de cumplimiento por país con IVA, EPR y GPSR exportable en PDF para el soporte del marketplace; España en profundidad con abogado colegiado (representación fiscal, 303/349/369/390, REP y SCRAP, requerimientos); precios publicados (Taxually, SimplyVAT, Avalara, Eurofiscalis y GPSR de Lappa van por presupuesto); seis idiomas con español de España (idioma de sus portales no verificado); clientes de Taxdoo buscando proveedor [R9]; PPWR desde el 12/08/2026 obliga a nombrar representante autorizado por Estado a quien vende desde fuera (LEGAL-MATRIX 4).

**Amenazas:** Amazon fija el suelo (150 € alta, 29,17 €/mes, 250 €/año de representación, 6 meses gratis; «Pago en tu nombre» en EPR) [R15–R17]; Marosa con Wolters Kluwer e IA [R10, R11]; Taxually EcoTax en España desde 150 € [R6]; representantes EPR baratos (AuthoriseMe 199 + 75 €/año; Ecosistant 17,90 €) [R34, R36] frente a 420–590 €/año de ECC; GPSR de EAS 199 €/año y EaseCert 400–500 € [R40, R41] frente a 590 €/año de ECC; software gratuito de Hellotax [R2].

## 4. Propuesta de área privada (/app/)
### 4.1 Pestañas
| Ruta | Pestaña | Qué hace |
|---|---|---|
| `/app/` | Inicio | Estado por país (verde/ámbar/rojo), próximos plazos, tareas y avisos |
| `/app/paises/` | Países y registros | NIF-IVA, OSS/IOSS, EORI, número EPR por flujo, LUCID, RII-AEE, persona responsable GPSR; estado (solicitado, en trámite, concedido, baja), fechas, quién lo gestiona; **ficha de cumplimiento exportable** (`src/rules/dispatch.ts`, `engine.ts`) |
| `/app/calendario/` | Calendario | Plazos personales (OSS, IOSS, 349, Intrastat, 303/390 de no establecido, EPR 28/02 y 31/03 [R23]), .ics y avisos (`src/rules/calendar.ts`) |
| `/app/ventas/` | Ventas y umbrales | CSV (informe de transacciones de IVA de Amazon, pedidos de Shopify, genérico), contador OSS de 10.000 €, países con stock FBA, estimación de IVA por país («estimación, no declaración») |
| `/app/declaraciones/` | Declaraciones | Por país y periodo: borrador de ECC, pendiente de aprobación, presentada, justificante (solo servicios contratados) |
| `/app/pagos/` | Pagos | Importe, plazo, instrucciones (NRC, cuenta de la Administración), justificante; sin custodia de fondos |
| `/app/epr/` | EPR | Obligaciones por país y flujo; kilos por material para España (MITECO y SCRAP); números para el marketplace |
| `/app/productos/` | Productos (GPSR) | Fichas por tipo: fabricante, persona responsable, documentos, incidentes |
| `/app/documentos/` | Documentos | Certificados, poderes, mandatos, declaraciones y justificantes con aviso de caducidad |
| `/app/buzon/` | Notificaciones | Cartas y requerimientos: resumen en su idioma, plazo y siguiente paso |
| `/app/servicios/` | Servicios y encargos | Presupuesto, pago de servicios de precio cerrado (D-045), hoja de encargo y estado |
| `/app/asistente/` | Asistente | Preguntas con fuentes; pasa a una persona cuando hace falta (herramientas MCP, D-048) |
| `/app/equipo/` | Empresas y usuarios | Varias entidades, invitaciones, roles |
| `/app/plan/` | Plan y facturas | Suscripción, facturas de ECC, cambio de plan |
| `/app/ajustes/` | Ajustes | Idioma, avisos, datos de la empresa, seguridad |
| `/admin/` | Superadmin | Clientes, encargos, cola de declaraciones, planes y cortesías, auditoría |

### 4.2 Fases
- **Fase 1 (MVP):** alta con correo y Google; Inicio, Países y registros (manual), Calendario, contador OSS (manual o CSV genérico), Documentos, Servicios (presupuesto y Checkout de D-045), Plan, Ajustes; superadmin básico; planes Gratis y Control, y Gestión con los clientes reales.
- **Fase 2:** CSV de Amazon y Shopify con estimación por país; Declaraciones, Pagos, EPR, Productos GPSR, Notificaciones; varias empresas y usuarios; avisos por correo.
- **Fase 3:** app de Shopify (OAuth) y SP-API de Amazon (rol restringido); asistente con IA y traducción de cartas; API o MCP privado; eBay, Etsy y Zalando.
- **Fuera del código, en paralelo:** hoja de encargo digital y KYC; seguro con cobertura de representación fiscal, EPR y GPSR antes del primer mandato (LEGAL-MATRIX §3.1); encargo del tratamiento y registro de actividades (RGPD); rol de Amazon si se usa.

### 4.3 Datos que ECC no tiene
- **Amazon:** `GET_VAT_TRANSACTION_DATA` está bajo el rol restringido «Tax Invoicing» [B R45]; lo aprueba Amazon con información sobre uso y seguridad de los datos [O R45]; desde enero de 2025 se pide a partir del día 3 de cada mes [B R45]. Hasta tener el rol, solo CSV descargado por el vendedor.
- **Shopify, eBay, Etsy:** condiciones de API y revisión de apps sin verificar.
- **SCRAP y MITECO:** sin API encontrada; gestión manual (no verificado).
- **AEAT:** solo presentación por colaboración social o apoderamiento; sin API conocida para leer notificaciones DEHú de terceros (no verificado).

### 4.4 Límites legales en la interfaz
- Ningún servicio se activa con el pago: «sujeto a aceptación del encargo»; si no se acepta, se devuelve (D-045).
- «Presenta ECC» solo en los modelos españoles en modo directo (035/369, 036, 303, 349, 390, Intrastat); los de otros países, «mediante colaborador» con su nombre.
- Pagos: solo instrucciones y justificante; nunca se cobra ni adelanta el IVA del cliente (LEGAL-MATRIX 1b).
- IOSS: no se ofrece como intermediario (D-029).
- RAEE y pilas: solo con colaborador o aceptación previa (LEGAL-MATRIX 5 y 6).
- GPSR: ECC no figura como persona responsable antes del mandato y del seguro; la app nunca dice que un producto «es conforme» (LEGAL-MATRIX 7 y 8).
- Estimaciones orientativas con `RULES_VERSION` y fuentes.

## 5. Planes (propuesta pendiente del propietario)
| Plan | Para quién | Incluye | Precio propuesto | Por qué |
|---|---|---|---|---|
| Gratis | Captación | 1 entidad, 1 usuario; diagnóstico por país; Países y registros manual; calendario .ics; contador OSS manual; 100 MB de documentos | 0 € | Hellotax regala el software; Ecosistant DE gratis [R2, R34] |
| Control | Quien lleva su cumplimiento o tiene otro proveedor | Gratis + CSV (Amazon, Shopify), estimación por país, avisos por correo, fichas EPR y GPSR (sin representación), ficha exportable, 3 usuarios, 2 entidades | 29 €/mes o 290 €/año sin IVA (alternativa 19 €/mes) | Quaderno 24–41 [R26]; Ecosistant Europa 299–399 €/año [R34]; Lappa 190–620 € [R20]; SimpleVAT 25–74 $ [R29] |
| Gestión | Cliente de un servicio recurrente | Control + Declaraciones, Pagos, Notificaciones, encargos y persona de contacto | Tarifas publicadas, sin cuota de app (gestión desde 119 €/mes por país; representación fiscal 590–900 €/año; 369 desde 75 €; 349 desde 50 €; Intrastat desde 75 €; EPR 420–590 €/año y declaraciones 180 €; GPSR desde 590 €/año) | Así lo hacen Hellotax, Marosa y Amazon [R1, R8, R15] |
| Empresa | Grupos, agencias, varios países | Varias entidades, usuarios ilimitados, API o MCP privado | Presupuesto | Fonoa, Avalara, Taxually [R4, R30, R32] |

Paquetes con tarifas ya publicadas: empresa de la UE que entra en España (alta 350–470 € + gestión desde 119 €/mes); de fuera de la UE (más representación fiscal 590–900 €/año); envases en España (paquete de 710–950 € el primer año).

## 6. Fuentes
R1 https://www.hellotax.com/pricing/ · R2 https://www.hellotax.com/vat-software/ · R3 https://www.hellotax.com/ · R4 https://www.taxually.com/ · R5 https://www.taxually.com/crosstax · R6 https://taxually.com/ecotax · R7 https://www.taxually.com/blog/epr-obligations-by-country · R8 https://taxdoo.marosavat.com/pricing · R9 https://taxdoo.marosavat.com/ · R10 https://marosavat.com/ai · R11 https://marosavat.com/vat-news/marosa-wolters-kluwer-acquisition (precio de 112 M€ solo en prensa [B]: https://internationaltaxreview.com/article/2gq8cs2svbig0h1t3wmbk/indirect-tax/wolters-kluwer-acquires-tax-automation-provider-for-112m) · R13 https://www.taxdoo.com/en/ · R14 https://hellotax.com/blog/eu-vat-compliance-providers/ [T, 31/07/2026] · R15 https://m.media-amazon.com/images/G/02/sell/images/VAT_Services_on_Amazon_Rate_Card_Flyer_EN_1.pdf · R16 https://sell.amazon.es/aprender/centro-de-conocimiento-iva · R17 https://sell.amazon.es/cumplimiento-responsabilidad-extendida-del-productor · R18 https://avask.com/prices/ · R19 https://avask.com/amazon-onboarding/ · R20 https://lappa.org/epr-pricing/ · R22 https://lappa.org/gpsr-responsible-person/ · R23 https://lappa.org/blog/epr/packaging-epr-costs-in-europe-registration-ar-pro-and-reporting-fees-by-country/ · R24 https://export.ebay.com/es/ebay-partners-es/lovat-compliance-ltd · R25 https://techyorker.com/products/lovat/ [T] · R26 https://www.quaderno.io/pricing · R27 https://support.quaderno.io/article/536-eu-vat-one-stop-shop-schemes-oss-and-ioss [B] · R28 https://simplyvat.com/ · R29 https://apps.shopify.com/simplevat · R30 https://www.avalara.com/es/es/products/fiscal.html · R31 https://www.avalara.com/ebay-vat [B] · R32 https://www.fonoa.com/ · R33 https://enterpriseleague.com/company/eurora [T] · R34 https://www.ecosistant.eu/en/services/epr-self-service · R35 https://www.lizenzero.de/en/ · R36 https://circular-pro.com/product/authoriseme-for-spain/ · R37 https://landbell-group.com/news/all-under-one-roof/ [B] · R38 https://resource-recycling.com/plastics/2023/09/12/valpak-rlg-noventiz-provide-epr-compliance-service/amp [B] · R39 https://www.adherent.com/ · R40 https://easproject.com/gpsr/ · R41 https://easecert.com/pages/understand-the-gpsr-cost-and-responsible-person-cost-for-your-products · R42 https://euverify.com/resource/authorised-representative-costs-guide/ [T] · R43 https://sellercentral-europe.amazon.com/seller-forums/discussions/t/d2c4b0b5-7e83-4d6d-9dd6-2d6254a65375 [B] · R44 https://www.eurofiscalis.com/en/tax-representative-spain/ · R45 https://developer-docs.amazon/sp-api/docs/tax-invoicing-restricted-role · R46 https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/manual-iva-2026/capitulo-03-entregas-realizadas-empresarios-profesionales/ventas-distancia/ventas-intracomunitarias-distancia.html [B] · R48 https://www.ecosistant.eu/en/epr-compliance-e-commerce/ [B]
