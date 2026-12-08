# Revisión jurídica y fiscal

Todo el contenido y las reglas están en estado **pending**. Nada se presenta al visitante como revisado.

Documento de trabajo con cada cuestión, su fuente y la interpretación propuesta: [ECC · Cuestiones para revisión jurídica y fiscal](https://claude.ai/artifact/7xxASmCcu7CbikZ3Kb18Ww). Lo coordina el propietario.

**Desde el 30/11/2026, la lista única de revisión y la operativa de representaciones (#65) están en [ECC · Revisión pendiente y operativa de representaciones](https://claude.ai/artifact/3qVGza7mJV7eJkPik5qACc)**, agrupadas en: correcto pendiente de aprobar, comprobación adicional, traducciones pendientes de revisión humana, requisitos internos y aprobado (ninguno).

## Cómo aprobar
En el fichero de contenido (`src/content/pages/*.ts`) cambiar `review` a `status: "approved"`, `reviewer: "<nombre y colegiación>"` y fecha. Para las reglas, `RULES_REVIEW_STATUS = "approved"` en `src/rules/engine.ts`. Los tests impiden aprobar sin revisor.

## Pendiente de revisar
- 25 páginas comerciales (9 servicios, 7 países, 4 marketplaces, 5 soluciones).
- Reglas `2026.11-r2` de las 8 herramientas.
- 14 respuestas tipo del personal (`src/content/admin/reply-templates.ts`, D-088): detalle al final de este documento.
- Aviso legal, privacidad y cookies (falta el dato registral de PRAETORIA SL; seguro del letrado publicado el 30/11/2026, póliza de la sociedad en negociación).
- Comprobar que todos los enlaces de fuentes oficiales funcionan (algunos apuntan a portadas institucionales).

## Puntos concretos a verificar
- **Encargados del tratamiento en el formulario web (D-087, 07/12/2026).** Las solicitudes de los formularios de la web ahora se guardan en Supabase (tabla `web_leads`; proyecto propio de ECC, región por confirmar con el propietario), además de la copia en el servidor de Hostinger y del correo por Resend. El aviso de privacidad de la web aún no lista a Supabase como encargado de esos datos. Hay que añadirlo en los seis idiomas (ES, EN, FR, DE, IT, NL) —con la finalidad, la ubicación de los datos y la base de las transferencias internacionales si procede— y comprobar el contrato de encargo con Supabase. NO se ha tocado el texto: lo decide el revisor. La conservación efectiva ya aplica los 12 meses del aviso (se conserva lo ganado, que pasa a encargo, salvo el aviso de apertura) a la tabla y a las copias de disco.
- Art. 164.Uno.7.º LIVA y países con asistencia mutua (representación fiscal).
- Oficina tributaria alemana competente para empresas españolas y periodicidad de declaraciones.
- Lista vigente de países de almacenamiento de Amazon Pan-European FBA.
- Fechas y alcance del representante autorizado del Reglamento (UE) 2025/40 por país.
- EPR textil en España y otros países.
- Garantía legal de 3 años y ampliación del desistimiento a 12 meses (auditoría).
- Etiquetado ambiental de envases en Italia y umbrales de Afvalfonds.
- Reino Unido: umbral de 135 £ y EPR de envases británica.
- Qué servicios presta Praetoria directamente y cuáles con colaboradores (campo `provider` de cada página).
- Estimación de IVA por país (`src/rules/vat-estimate.ts`, `2026.12-v4`, docs/APP-DESIGN.md §4.8). Cerrada: el umbral de 10.000 € es el art. 73 LIVA (no el 14). Abiertas: (a) versión de cada otro Estado miembro de la regla del art. 73 (el límite no rige si la salida es de otro Estado); (b) reembolsos frente a superación del umbral; (c) fecha de alta en el OSS; (d) B2B desde un país con stock: inversión del sujeto pasivo; (e) Canarias, Ceuta y Melilla llegan como ES (IMPORTS debe sacarlas por código postal); (f) vendedor establecido en Irlanda del Norte; (g) qué declara el vendedor por su entrega al mercado cuando este es proveedor presunto; (h) venta desde otro Estado hacia el propio país (DE → ES): no suma al total pero desactiva el límite ese año; (i) ventas con salida desde otro Estado en el total del año anterior; y, de la primera versión, mes del cruce gravado entero en destino, tipos reducidos (ninguno verificado) y contraste de los 27 tipos generales con TEDB.
- **VATEST, interfaz `/app/iva/` (06/12/2026)**, textos de `src/content/platform/vat-copy.ts` (inglés y español) pendientes de revisión: (a) la traducción al español de los 36 avisos del módulo (`VAT_ESTIMATE_TEXT_EN`), hecha por nosotros y sin revisor; (b) «Qué significa para el registro» repite las indicaciones del módulo (OSS de la Unión o registro local) y no dice que el registro sea obligatorio en un caso concreto; (c) la pantalla supone `ossRegistered` con cualquier registro OSS de la Unión «concedido» sin mirar su fecha (el módulo avisa); (d) los totales anuales de `oss_sales` quedan fuera de la estimación y del aviso de umbral de esta pantalla pero entran en el contador de Inicio: pueden discrepar hasta que D7 y el ayudante único de umbral lo resuelvan. También con stock en un país de la UE: la estimación deja fuera del umbral las ventas a ese país (las trata como locales) y el contador de Inicio y Ventas (`ossThreshold`) no; la pantalla lo dice en una línea. Y con stock en «otros países de la UE» sin nombrarlos no se puede tratar nada como local: se avisa con el matiz del art. 73 LIVA. A confirmar con el fiscalista cuál de las dos cifras es la que rige.

## Páginas internacionales (#40–#47)
21 páginas en `src/content/intl/pages-{en,fr,de}.ts` y avisos de privacidad en `src/content/intl/privacy.ts`. Cada página tiene cuatro campos en `review`: `legal`, `linguistic`, `capacity` y `status`. Para indexar hacen falta los cuatro aprobados y `reviewer`.

**D-039 (30/11/2026):** por decisión del propietario, todo se indexa ya, también lo pendiente. Los campos de revisión siguen siendo la referencia honesta de lo que falta revisar; no se marcan como aprobados.

Antes de aprobar, el propietario debe decidir:
1. **Capacidad real** de PRAETORIA SL para actuar como representante autorizado REP de envases (RD 1055/2022 y Reglamento (UE) 2025/40), representante fiscal ante la AEAT (art. 164.Uno.7.º LIVA, art. 47 LGT) y operador económico de la UE a efectos del Reglamento (UE) 2023/988. Si alguno se presta con un colaborador, cambiar el texto de `provider`.
2. **Idiomas de trabajo** del despacho. Las páginas de abogado no prometen atención en inglés, francés ni alemán: si se confirma, se añade.
3. Revisión nativa de los textos en inglés, francés y alemán.
4. Fuentes: comprobar que las URL de EUR-Lex en francés y alemán y las de OSS abren la versión correcta.

## Conclusiones de los issues #61–#65 (30/11/2026)

**Representación EPR (#61).** RD 1055/2022 (inscripción, art. 15; información anual, art. 16; representante de productores establecidos fuera, art. 17.2 según el propietario, literal pendiente de leer en el BOE) y Reglamento (UE) 2025/40 (art. 45.3: designación por mandato escrito en cada Estado de primera comercialización distinto del propio; art. 44.3: el representante puede registrar). La nota interpretativa del MITECO de 27/07/2026 (no vinculante) confirma que el fabricante extranjero que vende directamente a usuarios finales en España debe designar representante; si vende a un importador o distribuidor español, el productor es este; sucursal no basta, filial sí; representante con NIF/NIE; mandato por certificado de representante o REA tipo C; procedimiento 1523222; declaración simplificada hasta 15 t mientras no haya acto de ejecución (10 t en el Reglamento). La propuesta COM(2025) 982 de suspender parte del art. 45.3 no es derecho vigente.

**Representación fiscal (#62).** Art. 164.Uno.7.º LIVA y arts. 46 y 47 LGT. La AEAT indica que la excepción por asistencia mutua solo alcanza hoy a Noruega y que las empresas de la UE en Península y Baleares no necesitan representante. Pendiente: excepción de Canarias, Ceuta y Melilla en el literal, supuestos especiales de responsabilidad, Reino Unido e Irlanda del Norte.

**GPSR (#63).** Arts. 10, 16 y 19 del Reglamento (UE) 2023/988 y art. 4 del Reglamento (UE) 2019/1020. La web distingue asesoramiento, representante autorizado y operador económico responsable, no presenta al despacho como ingeniería, laboratorio ni organismo de certificación y no autoriza el uso del nombre antes del mandato.

**Idiomas (#64).** Atención en seis idiomas publicada como capacidad del despacho. Ningún texto atribuye nivel nativo. Ninguna traducción ha tenido revisión nativa.

**Operativa (#65).** Matriz, checklist, protocolo de aceptación, renovación y cese, modelos de mandato y calendario en el documento privado enlazado arriba. Bloqueos reales: seguro de RC por actividad y territorio, objeto social, validación de los mandatos.


## Herramientas rápidas (D-041)
`src/rules/quick-tools.ts`, versión `2026.11-q1`, revisión pendiente. Puntos a confirmar: umbral DAC7 (30 ventas / 2.000 €) y exclusiones; excepción de representante fiscal por acuerdos de asistencia mutua (art. 164.Uno.7.º LIVA); fechas de aplicación del Reglamento de máquinas y de los requisitos de ciberseguridad de la RED.

## Estado por país del área privada (D2, D-062)
`src/rules/status.ts` y `src/rules/status-text.ts`, versión `STATUS_VERSION 2026.12-s1`, revisión pendiente (no se muestra, D-005). Criterio propio de la app, separado del motor (`RULES_VERSION` y `CALENDAR_VERSION` no cambian). Textos en inglés y español. Puntos a confirmar:
1. Tabla hallazgo → registro (APP-DESIGN §4.3), incluido que `ppwr-ar` pida representante en cada mercado UE extranjero y que `weee` y `batt` pidan registro en cada mercado UE.
2. Semáforo (§4.4): qué es rojo y qué es ámbar; «No necesario» marcado por el cliente cuenta como cubierto.
3. Representación: un registro con `representative = 'none'` cuando el hallazgo pide representante (`rep-es`, `ppwr-ar`) sale como «sin representante designado» (rojo si es identificado, ámbar si es posible).
4. Caducidad de mandatos y poderes en rojo; de otros documentos, ámbar.
5. Vencidos sin confirmar: solo cuentan desde el más tardío de (hoy − 365 días, alta de la entidad en la app) y se agregan en un motivo por país.
6. Umbral de 10.000 €: año en curso y anterior; «cerca» desde el 80 %; sin aviso si hay OSS solicitada, en trámite o concedida.
7. OSS posible con ventas por debajo del 80 % del umbral: solo informativa (no pone el país en ámbar) si hay ventas de este año que cuentan, consta el año anterior y no hay stock en otros Estados. En cualquier otro caso sigue en ámbar.
8. Ventas excluidas del umbral: al propio país y fuera de la UE (por año); un total anual sustituye a los meses del mismo país y año.
9. Aviso de que el umbral no se aplica con stock en otros Estados.
10. Calendario: 303 y 390 solo para no establecidos con IVA español (D-044); 349 e Intrastat españoles solo con IVA español (desviación de §4.5); periodos anteriores a la concesión del registro, fuera.
11. Empresa española con NIF-IVA de forma española en la ficha (prefijo ES opcional; NIF, NIE o persona jurídica): cuenta como IVA español si no hay fila de registro. Una fila planificada, suspendida o de baja manda sobre la ficha.
12. Textos visibles en inglés y español: «estimación según tus datos, no declaración ni certificado», nota IOSS neutral («normalmente necesitarás un intermediario establecido en la UE; nosotros no actuamos como tal», D-029) y nota de RAEE y pilas sin representación directa.

Revisión final de D2, puntos añadidos para el letrado (todos pendientes):
- Umbral de 10.000 €: Irlanda del Norte (`XI`) cuenta como destino de la UE (Marco de Windsor, solo entregas de bienes; los servicios a Irlanda del Norte no entran) y Mónaco (`MC`) se suma a Francia (art. 7 de la Directiva 2006/112/CE; hoy una venta a Mónaco desde una empresa francesa es venta interior y no cuenta). Abierto: Canarias, Ceuta y Melilla están fuera del territorio del IVA de la UE, pero el selector de destino los agrupa en `ES`; una venta allí, desde otro Estado miembro, entra en el umbral como si fuera a la península (sobrecuenta, por el lado seguro). Decidir si se añaden destinos propios (`IC`, `EA`) y cómo tratan el umbral. Las ventas de Ceuta y Melilla desde España son interiores y se excluyen igual que el resto del propio país.
- IOSS para vendedores de fuera de la UE: el requisito `ioss` (`engine.ts:222`, `status.ts` `requirementsFromFindings`) sale como requisito identificado para el vendedor no europeo, aunque el art. 14 bis.1 de la Directiva (proveedor presunto) traslada la obligación de IVA a la plataforma cuando es ella quien factura al consumidor. Confirmar si debe rebajarse a «posible» o condicionarse a vender fuera de un marketplace.
- NIF-IVA de la ficha como cobertura del IVA en el país de establecimiento de la UE (no solo España): solo se comprueba el prefijo del país (`EL` para Grecia) y la forma, sin dígito de control ni VIES. Confirmar que basta para dar el requisito por cubierto sin fila de registro.

Para el letrado, además:
- Alcance del umbral: vendedor establecido en un solo Estado, inclusión de los servicios TBE y la opción por tributar en destino.
- Exclusión del umbral de las ventas en que la plataforma es proveedor presunto: art. 14 bis.1 de la Directiva (ventas a distancia de bienes importados de hasta 150 € facilitadas por plataformas) y art. 14 bis.2 (entregas dentro de la UE de vendedores no establecidos en la UE a través de plataformas). Confirmar que ninguna de las dos cuenta para el umbral del vendedor.
- Inicio de la OSS (art. 57 quinquies del Reglamento 282/2011): implementado leyendo `granted_on` como fecha de efecto y partiendo del trimestre que la contiene, sea o no su primer día (revisión final de D2: lado seguro; por la regla general solo obligaría desde el trimestre siguiente, pero un plazo de más el cliente lo marca «no aplica» y uno oculto no se ve). **Pendiente de confirmación jurídica**: decidir si basta el trimestre siguiente. Confirmar si el dato que introducirá el cliente es la fecha de solicitud o la de efecto, y si se modela el inicio anticipado (primera entrega antes de la solicitud, comunicada antes del día 10 del mes siguiente).
- RAEE y pilas: representante autorizado en otros Estados cuando el productor no está establecido allí.
- Francia (AGEC): representante para envases y textiles de productores extranjeros.
- `gpsr-operator` para importadores establecidos en la UE (hoy pide persona responsable a nivel UE).
- EORI británico para vendedores de la UE al Reino Unido.
- IOSS de empresas del Reino Unido y de Noruega: hoy reciben el requisito IOSS a nivel UE con la nota del intermediario, como cualquier empresa de fuera de la UE. Confirmar si Noruega (acuerdo de asistencia mutua con la UE) queda exenta del intermediario y si el Reino Unido no.
- Último 303 tras la baja del registro de IVA en España (hoy no se genera nada después de la baja).

## Control EPR y GPSR (unidades EPR y GPSR, 06/12/2026), pendiente
`src/rules/epr-summary.ts` (`EPR_SUMMARY_VERSION 2026.12-e1`) y `src/rules/gpsr-checklist.ts` (`GPSR_CHECKLIST_VERSION 2026.12-g1`), revisión pendiente (no se muestra, D-005). Textos en inglés y español. Puntos a confirmar:
- **GPSR, artículos citados**: Reglamento (UE) 2023/988, art. 9 apartados 2 (documentación técnica), 5 (tipo, lote o serie), 6 (nombre y dirección del fabricante) y 7 (instrucciones e información de seguridad); art. 16 apartados 1 y 3 (operador económico en la UE); art. 19 letras a) a d) (venta a distancia). Comprobados en EUR-Lex (CELEX 32023R0988) el 05/12/2026 con una consulta que resume la página, no con una lectura literal del texto: el revisor debe verificar la numeración y la redacción antes de aprobar.
- **GPSR, redacción**: la lista no dice nunca que un producto sea conforme, seguro, certificado ni aprobado; con los seis puntos marcados dice «no es una valoración del producto». ¿Es suficiente el aviso (no es dictamen, certificación ni valoración; el operador depende del papel de cada uno)? ¿Se quiere citar plazo de conservación de la documentación técnica? No se cita porque no se ha comprobado.
- **GPSR, pantalla de productos (interfaz, 06/12/2026)**, textos de `src/content/platform/products-copy.ts` pendientes de revisión: (a) ayudas de los seis puntos (resumen de los arts. 9, 16 y 19 del Reglamento (UE) 2023/988 y de la lengua de la información de seguridad, «al menos español» para España); (b) bloque «Persona responsable en la UE»: dice que se valora actuar como tal solo tras evaluar cada producto, con mandato escrito y, si hace falta, un colaborador, y que nada en la pantalla nombra a ECC; confirmar que no promete el servicio (LEGAL-MATRIX: sin seguro de esa actividad no se firman mandatos); (c) «Asesoramiento jurídico sobre GPSR»: no se emiten declaraciones de conformidad; (d) el aviso de que la lista refleja lo que el cliente marca y no es dictamen, certificación ni evaluación del producto. Sin revisor, ninguno se marca `approved`.
- **GPSR, lógica del operador en la UE**: «persona responsable en la UE» o «fabricante en la UE» cuentan como presentes; fabricante fuera de la UE sin persona responsable, ausente; el resto, sin responder. Confirmar el criterio.
- **EPR, periodicidad**: no hay periodicidad de declaración verificada por país y flujo. Manda la que indica el usuario, luego la que se deduce de las cantidades y, sin datos, la anual **supuesta** (se marca `periodicityAssumed`). Confirmar que es una presentación aceptable o aportar el cuadro por país y flujo.
- **EPR, categorías**: no hay lista verificada de categorías por país y flujo; envases sugiere los seis materiales del formulario de presupuesto (paper, plastic, glass, metal, wood, composite). RAEE, pilas, textiles y otros, sin lista.
- **EPR, pasos y avisos**: los textos de los pasos (registrar, completar cantidades, revisar solapes, comprobar plazos) son genéricos y no citan plazos, tasas ni importes (una prueba lo vigila). Confirmar redacción.
- **EPR, quién está obligado**: el resumen reutiliza `planForEntity` (`status.ts`) y solo marca como esperados los requisitos EPR «identificados» o «posibles»; hereda la revisión pendiente de `STATUS_VERSION`.
- **EPR, interfaz (ronda de arreglos, 06/12/2026)**, textos de `src/content/platform/epr-copy.ts` pendientes de revisión: (a) «Aparatos eléctricos y pilas» ya no dice «Es posible con un colaborador» (no hay colaborador registrado en LEGAL-MATRIX): «Cuéntanos tu caso y te diremos si podemos ayudarte y cómo»; confirmar que no promete un servicio. (b) El aviso de frecuencia afirma que en España los RAEE se informan cada trimestre (art. 8 RD 110/2015, LEGAL-MATRIX fila 5, verificado en literal) y que el resto de países y flujos fija la suya; confirmar redacción y cita. (c) «Requisito: Aplica según tus datos» y el resto de textos de la pantalla siguen sin revisor.

## Canales (D-042)
Amazon FBM, Etsy, eBay, dropshipping y productos digitales: notas de revisión en cada página (`src/content/pages/channels.ts`).

## Pendiente desde 0.11.0
- Catálogo inglés de las reglas (`src/rules/i18n/en.ts`) y textos de /en/tools/ (`src/content/intl/tools-en.ts`): revisión jurídica y lingüística. Las notas por herramienta están en `review.notes`.
- Textos de condiciones del MCP (`src/lib/agent/compliance/text.ts`): representación tras estudio y mandato; RAEE y pilas sin representación autorizada.
- Matriz de servicios: docs/LEGAL-MATRIX.md (seguro y forma societaria antes de firmar mandatos, issue #72).
- Calendario, reglas 2026.11-c2 y c3: solo obligaciones internacionales y de no establecidos; el modelo 369 de OSS e IOSS vence el último día del mes aunque sea inhábil (cita: Reglamento de Ejecución (UE) 282/2011 y guía OSS de la Comisión; confirmar artículo).
- FAQ inglesa del representante fiscal (`tools-en.ts`): la empresa sigue siendo el sujeto pasivo; el representante responde solo en supuestos concretos (LEGAL-MATRIX 1b).

## Portadas / y /en/ (U9, 04/12/2026), pendiente
Textos nuevos de `src/app/(es)/page.tsx`, `src/content/commitments.ts` (español e inglés), `src/content/plans.ts` (español e inglés) y `src/components/home/plans-teaser.tsx`. Ninguno revisado todavía.
- Pregunta frecuente del representante fiscal: obligatorio en general para empresas de fuera de la UE con obligaciones de IVA en España (art. 164.Uno.7.º LIVA) y excepción que, según la Agencia Tributaria, hoy solo alcanza a Noruega; voluntario para empresas de la UE. Mismo criterio que /servicios/representacion-fiscal/.
- Promesa de devolución íntegra si se paga un servicio y no se acepta el encargo (D-045). Hoy no hay cobro en línea; el texto es la política.
- Pregunta frecuente «¿Quién presenta las declaraciones en otros países?»: las españolas, ECC; en otros países, un colaborador local identificado en el presupuesto antes de empezar.
- «Lo que nunca hacemos» / «What we never do» (seis puntos, misma redacción en los dos idiomas): aceptación previa del encargo; el IVA lo paga el cliente a cada Administración; declaraciones fuera de España por colaborador local identificado en el presupuesto; no se certifica la conformidad de productos y ECC solo figura como persona responsable GPSR tras evaluar el producto, firmar el mandato y confirmar el seguro (LEGAL-MATRIX 7 y 8); no se actúa como intermediario IOSS (D-029); no se publican testimonios ni cifras inventadas.
- Aviso de apertura de la plataforma (`funnel: "notify"`, formulario en / y /en/): base art. 6.1.b RGPD; se conserva hasta enviar el aviso y nunca más de doce meses (política de privacidad española y traducción inglesa). No hay borrado automático de solicitudes en el código: el plazo se cumple a mano, como el del resto de solicitudes. Si la plataforma tarda más de doce meses en abrir, las más antiguas se borran sin aviso.
- Planes en inglés: «Managed» (Gestión) y «Enterprise» (Empresa); precios sin IVA; Control «€29/month or €290/year» (D-070).

## Cobro y /planes/ (U7, 05/12/2026), pendiente
Ninguno revisado todavía; ninguno se usa en cobros reales hasta que lo revise el letrado (D-065).
- Preguntas frecuentes de `/planes/` y `/en/plans/` (`src/components/plans/plans-page.tsx`, español e inglés): «¿Los precios llevan IVA?» (IVA según país de facturación y NIF-IVA; empresa de la UE con NIF-IVA válido «normalmente» sin IVA español e inversión del sujeto pasivo; Stripe Tax lo calcula), cancelación «cuando quieras» con el plan activo hasta el final del periodo pagado, «¿Pagar un servicio lo activa?» (aceptación previa del encargo y devolución íntegra si no se acepta) y «¿Gestión es una suscripción?» (Control incluido si el encargo incluye la app).
- Texto de Checkout que ve el cliente (`controlSubmitText` de `src/server/billing/checkout.ts` y `serviceSubmitText`/`TEXT.submit` de `src/server/billing/service-checkout.ts`, en español e inglés): aceptación de las condiciones de uso y del encargo de tratamiento, ahora CON ENLACE (Markdown de Stripe `custom_text`, URL absolutas de `/condiciones/` y `/encargo-tratamiento/`, o `/en/terms/` y `/en/dpa/` según el idioma del Checkout; LEGAL-2). Los textos enlazados siguen pendientes del letrado. Cancelación al final del periodo, IVA con los datos de facturación y devolución íntegra si no se acepta el encargo.
- Descripción del producto Control que ve el cliente en Checkout, portal y factura (`scripts/stripe-setup.mjs`, inglés).
- Cobro del servicio sin activarlo ni constituir mandato (D-045) y facturación (Stripe Invoicing o factura propia, número y datos del prestador): decisión fiscal de D-065 pendiente.

## Correo de contacto comercial@asesoriafiscalecommerce.es (D-067), pendiente
Las páginas de privacidad y el aviso legal (español e idiomas) ya muestran `comercial@asesoriafiscalecommerce.es` como contacto y canal de derechos RGPD, en lugar de `info@praetoriaabogados.es`. `PRIVACY_POLICY_VERSION` (`src/content/site.ts`, hoy 2026-12-03) **no se ha subido**: decide el propietario con el letrado si el cambio de dirección exige nueva versión y nuevo aviso a quienes aceptaron la anterior.

## Condiciones de uso y contratación de la plataforma (unidad LEGAL, 05/12/2026), aprobadas (D-082)
**Aprobadas el 07/12/2026 (D-082)** tras la revisión del letrado del 06/12/2026: ver «Aprobados (D-082)» al final. Lo que sigue es el historial de las cuestiones que se plantearon; los corchetes ya no existen en el texto.

Páginas `/condiciones/` y `/en/terms/` (`src/content/legal/terms.ts`), versión `TERMS_VERSION` 2026-12-05. Ninguna cláusula está revisada: `LEGAL_DOCS_REVIEW_STATUS` es `pending` y cada cláusula marcada lo muestra al lector. Pasar a `approved` solo con revisor real. Entre corchetes del texto van los plazos que el letrado o el propietario deben fijar.
- Prestador: dato de inscripción registral pendiente (la línea no sale hasta tenerlo); definición de «ECC» como marca de PRAETORIA SL y contraparte del encargo profesional (PRAETORIA SL o el letrado; ver «Cuestiones nuevas»).
- Destinatarios: excluir expresamente a los consumidores o añadir el desistimiento de 14 días del TRLGDCU. Hoy se parte de que todo cliente es empresa o profesional.
- Cuenta: valor probatorio de la aceptación electrónica, suspensión sin preaviso y que la responsabilidad por la cuenta excluya los fallos de seguridad de ECC.
- Planes: IVA de los honorarios y de Control (D-065, Stripe Tax con país y NIF-IVA); consulta fiscal sobre inversión del sujeto pasivo y facturación electrónica antes del cobro real. El texto ya no lleva importes: remite a la página de planes y al precio de Stripe Checkout (F4); se quitó también la frase de que una función inexistente «no forma parte de lo contratado» (F7, por D-069).
- Suscripción de Control: preaviso de cambio de precio (30 días propuestos), consecuencias del impago, renovación automática con clientes empresa.
- Cancelación de Control (desde la pantalla del plan en /app/, efecto al final del periodo pagado; el portal de Stripe ya no da de baja): efectos sobre datos y funciones; depende del periodo de gracia, pregunta abierta del propietario. **Cláusula `cancelacion` cambiada el 05/12/2026 (PLANUI, decisión del propietario tras la auditoría de OFERTAS, F3): antes decía «desde el portal de cliente de Stripe»; ahora remite a la pantalla del plan y aclara que el portal es solo para método de pago, facturas y datos. Pendiente de revisión del letrado. `TERMS_VERSION` no se sube (nadie ha aceptado ninguna versión y los textos no están publicados; LEGAL-2 gestiona la aceptación): solo cambia el hash registrado en `PUBLISHED_TEXT_HASHES` de `tests/unit/legal-docs.test.ts`. La baja de cuotas recurrentes de ofertas sigue siendo solo por ECC (cláusula de ofertas, sin cambios).**
- Reembolsos: marcador de posición. No hay política definida; la redacta el letrado.
- Ofertas personalizadas: formación del contrato por aceptación en línea, validez y caducidad, contenido inalterable tras enviarse, enlace que se invalida al reenviar.
- Pagar no inicia el encargo (D-045): redacción de la reserva de aceptación, devolución íntegra si no se acepta, encaje con el Estatuto General de la Abogacía. Segunda ronda: los plazos de ECC para aceptar o rechazar y para devolver van como `[X]` días hábiles, con la consecuencia de no responder en plazo entre corchetes; la cuota recurrente se cancela si se rechaza; advertencia de que los plazos de presentación siguen siendo del cliente hasta la aceptación.
- Cuotas recurrentes por oferta: baja solo a través de ECC (respuesta del propietario del 05/12/2026), preaviso y efecto; validez de reservar la baja a ECC frente a clientes que contratan en línea.
- Servicios profesionales: prelación entre condiciones, oferta y hoja de encargo; ningún mandato sin póliza de PRAETORIA SL.
- Alcance del software: exclusión de asesoramiento y de las estimaciones (cada módulo de estimación tiene además su entrada).
- Uso aceptable: consecuencias del incumplimiento y alcance de la prohibición de extraer datos.
- Datos y privacidad: que el encargo de tratamiento se acepte junto con las condiciones y quede incorporado.
- Disponibilidad: si se promete un nivel (hoy ninguno) y la compensación por funciones retiradas.
- Responsabilidad: marcador de posición. Límite y exclusiones los redacta el letrado según el Derecho español y el seguro.
- Duración y fin: preaviso, plazo de exportación y de conservación tras la baja (periodo de gracia y plazos de conservación siguen abiertos).
- Cambios y fin del contrato: preaviso para modificar condiciones con clientes empresa; reembolso proporcional si el cliente no acepta la nueva versión y si ECC resuelve sin causa (T1).
- Ley aplicable: tribunales competentes y versión que prevalece. El texto ya NO decide la prevalencia del español (segunda ronda, T6): queda entre corchetes para el letrado y el propietario, porque el inglés es el primer idioma de la plataforma (D-066).

## Contrato de encargo de tratamiento (unidad LEGAL, 05/12/2026), aprobado (D-082)
**Aprobado el 07/12/2026 (D-082)** tras la revisión del letrado del 06/12/2026: ver «Aprobados (D-082)» al final. Lo que sigue es el historial.

Páginas `/encargo-tratamiento/` y `/en/dpa/` (`src/content/legal/dpa.ts`), misma versión `TERMS_VERSION`. Pendiente entero de revisión.
- Ámbito: si cubre solo la plataforma o también los encargos profesionales (Gestión), donde el abogado puede ser responsable por el secreto profesional. Cuestión abierta: el texto la deja entre corchetes y limita el contrato a los datos de la plataforma mientras no se decida.
- Datos y personas: inventario según el diseño (APP-DESIGN §5): las importaciones guardan solo agregados (país, mes e importe y equivalentes), huella (hash), tamaño, periodos y recuentos; ningún identificador de pedido ni el archivo original; los compradores aparecen solo de forma transitoria. **Volver a comprobar tras IMPORTS** (los informes reales de Amazon y Shopify no se han revisado) y tras D8 (qué datos personales llevan los documentos: D8 está construido en la rama `d8`, sin OCR ni lectura del contenido; los archivos son privados por empresa, los ven las personas de la empresa y el personal de un expediente abierto, y se conservan hasta que se borran o se borra la empresa; ficha de datos pendiente de revisar con letrado).
- Obligaciones del art. 28.3: plazo de notificación de violaciones (48 horas propuestas), régimen y coste de las auditorías, no responder a derechos por cuenta propia.
- Subencargados: solo los que tocan contenido de clientes: Supabase, Hostinger y Resend (este último solo si algún correo lleva datos subidos por el cliente; si no, sale de la lista). Stripe (responsable independiente de parte de los datos) y Google (proveedor de identidad) pasan a la política de privacidad. Región, entidad contratante y acuerdo de tratamiento de cada uno figuran «a verificar» tanto en el encargo como en la privacidad (F2): lo confirma el propietario con cada proveedor. Marcador para profesionales locales colaboradores «si los hubiera, por encargo»: el letrado decide si se listan como subencargados. Traslado de obligaciones (art. 28.4) redactado para acuerdos estándar no negociables.
- Preaviso de nuevos subencargados (30 días propuestos) y derecho de oposición.
- Transferencias internacionales: solo con instrucción documentada o por obligación legal (informando antes). Previstas, todas «a verificar»: Supabase (empresa de EE. UU., posible acceso de soporte), Hostinger (ubicación del centro de datos por verificar) y Resend (EE. UU., art. 46 RGPD). Que el propio contrato valga como instrucción documentada.
- Medidas de seguridad: solo lo que existe hoy en el diseño y el código: RLS por empresa, registro de auditoría de administración, segundo factor TOTP, cifrado en tránsito; almacenamiento privado «cuando la función de documentos esté disponible» (D8). No auditado contra el entorno real; comprobar cada medida el día de abrir.
- Responsabilidad: marcador de posición, coordinado con las condiciones y el seguro.
- Fin del encargo: plazos de devolución, supresión (30 días propuestos), caducidad de copias de seguridad (marcador) y periodo de gracia, preguntas abiertas del propietario. Datos con obligación legal: bloqueo (art. 32 LOPDGDD) durante la prescripción; plazos de conservación por fijar.
- Aceptación conjunta con las condiciones (art. 28.3, contrato por escrito en formato electrónico) y prelación.
- Ley aplicable y versión que prevalece: no decidido en el texto (ver condiciones, T6).

## Baja de Control: comentario libre y cláusula de contacto (PLANUI, ronda de auditoría del 05/12/2026), pendiente
- **Comentario de la baja** (`subscription_events.comment`, hasta 500 caracteres, texto libre y opcional): puede contener datos personales que la persona escriba. Se guarda **solo en nuestra base de datos** (a Stripe va únicamente el código del motivo), la persona no lo puede volver a leer por la API (GRANT por columnas) y solo lo ve el personal con la función `admin_list_cancellations` (solo `service_role`). Base: art. 6.1.f RGPD (mejora del servicio) con el motivo como dato estadístico; **plazo de conservación propuesto: 24 meses desde la baja y borrado en cascada al borrar la cuenta (`ON DELETE CASCADE`)**, pendiente de que el letrado y el propietario lo confirmen. **A añadir a la lista de la política de privacidad**: categoría «motivo y comentario de baja», finalidad, base, plazo y que no se comparte con terceros (Stripe solo recibe el código del motivo). No hay purga automática a los 24 meses todavía: se hace a mano hasta que exista.
- **Cláusula `cancelacion` de las condiciones** (español e inglés): segunda modificación del 05/12/2026. Se añade que, si no se puede cancelar desde la plataforma, se escribe al correo de contacto y ECC gestiona la baja con el mismo efecto. Cambia otra vez el hash de `PUBLISHED_TEXT_HASHES` (`tests/unit/legal-docs.test.ts`); `TERMS_VERSION` **no** se sube (nadie ha aceptado versión alguna y los textos no están publicados; LEGAL-2 gestiona la aceptación). Pendiente de revisión del letrado, igual que la primera modificación de la cláusula.

## Privacidad de la plataforma (unidad LEGAL, ronda de correcciones del 05/12/2026), pendiente
Parte nueva de la política de privacidad española (`src/app/(es)/privacidad/page.tsx`) y del aviso inglés (`src/content/intl/privacy.ts`), con el texto en `src/content/legal/privacy-platform.ts` (una sola fuente para los dos idiomas). Cubre: datos de la cuenta (correo, nombre, empresa, país, NIF-IVA, idioma, consentimientos con versión y fecha, datos de acceso y seguridad, suscripción y facturación), inicio de sesión con Google, proveedores (Supabase, Hostinger, Resend, Stripe), bases jurídicas (6.1.b contrato, 6.1.c facturación y obligaciones tributarias, 6.1.f seguridad y registros de auditoría), conservación, derechos y que ECC es encargada de los datos de ventas y documentos del cliente conforme al encargo. Los demás idiomas (fr, de, it, nl) no llevan esta parte porque la plataforma solo tiene condiciones en español e inglés; sí se ha corregido en ellos la frase sobre los proveedores (F2).

**Aviso de subida de documentos (D-078).** Texto nuevo que revisar: `upload.lead`, `upload.resaved`, `errors.pdf_active` y la etiqueta de la huella en `src/content/platform/documents-copy.ts` (inglés y español). Dice que ECC vuelve a guardar cada PDF en sus servidores por seguridad, que la copia guardada no conserva firmas digitales, campos de formulario, enlaces ni comentarios, que los PDF con adjuntos (también el XML de Factur-X o ZUGFeRD) se rechazan y que, quien necesite un original firmado tal cual, contacte con el equipo. A confirmar por el letrado: que una copia sin la firma digital válida no se presente como original ni como prueba de la firma, y que la promesa de «original tal cual» no implique un servicio de custodia que ECC no presta hoy.
Para el letrado:
- Texto completo de la parte de plataforma, sobre todo: Stripe como encargado y a la vez responsable independiente (qué datos y con qué base), Google como responsable propio, Supabase y Resend como transferencias a EE. UU. y Hostinger por ubicación.
- Plazos: facturación «según las normas tributarias y mercantiles» (sin cifra: la fija el letrado); registro de correos `email_log`: 12 meses (`supabase/migrations/20261203220000_foundations.sql`, función `email_log_claim` y tarea `email_log_purge` de CRON), sin destinatario ni contenido; **`admin_audit_log` no tiene plazo de borrado definido hoy**: el texto dice que se fijará antes de abrir (decisión pendiente del propietario y el letrado, y migración de purga).
- La frase de los consentimientos «con la versión y la fecha» ya tiene respaldo para las condiciones (LEGAL-2, migración `20261206170000_terms.sql`, D-072): se guardan la versión de `TERMS_VERSION`, la fecha y hora del servidor, el usuario, la declaración de uso empresarial y el origen (alta o pantalla de aceptación) en un historial de solo inserción que se borra con la cuenta. **No se guardan la IP ni el agente de usuario** (la política no los recoge para esta finalidad); el letrado decide si hace falta esa prueba reforzada y, en ese caso, se añaden al historial y a la política a la vez. De la política de privacidad sigue guardándose solo la versión y la fecha del perfil.
- Textos de las casillas de aceptación de `/aceptar-condiciones/` (LEGAL-2; desde D-072 solo allí, con sesión: el alta ya no lleva casillas sino una nota informativa, `signup.legalNote`; `src/content/platform/auth-copy.ts`, claves `consent.contract`, `consent.business` y `validation.terms*`/`business*`; pendientes de letrado como los documentos que se aceptan): «He leído y acepto las condiciones de uso y el encargo de tratamiento» / "I have read and accept the terms of use and the data processing agreement"; «Declaro que usaré la plataforma en el ámbito de una actividad empresarial o profesional, y no como consumidor» / "I confirm that I will use the platform in the course of a business or professional activity, not as a consumer". Para el letrado: si basta la casilla para el art. 5 y 7 de la Ley 7/1998 y el art. 28.3 RGPD (contrato por escrito, también electrónico); si la declaración B2B basta para excluir el régimen de consumidores (también para un autónomo que contrata para su actividad); y si la aceptación del encargo de tratamiento debe ir separada de la de las condiciones (hoy es una sola casilla y una sola versión).
- F2: encargo y privacidad dicen lo mismo de los acuerdos de tratamiento con cada proveedor: «pendiente de verificar». Cuando el propietario los confirme, se quita la fórmula en los dos sitios a la vez.
- **`PRIVACY_POLICY_VERSION` no se ha subido** (sigue 2026-12-03, también por D-067). Subirla es decisión del propietario con el letrado y exige la migración de aceptación de la política (`accept_privacy_policy`, que solo admite la versión vigente) y volver a pedir la aceptación a quien ya aceptó.
- Pendiente de decidir: si la parte de plataforma de la privacidad debe publicarse antes de abrir (hoy es visible; la página sigue en noindex).

## Publicación de los borradores (B1, 05/12/2026)
**Desde D-082 (07/12/2026) `LEGAL_DOCS_REVIEW_STATUS` es `approved`**: las cuatro páginas son indexables en producción, están en el sitemap y se enlazan desde el pie y la privacidad aunque la plataforma siga cerrada, y ya no salen el aviso de revisión pendiente ni las marcas de cláusula. Las notas `lawyer` siguen en el código como historial interno y no se muestran. La rama «pendiente» se sigue probando pasando el estado de forma explícita.

Las condiciones y el encargo no son públicos mientras estén pendientes: `index` sale de `legalDocsPublished()` (`src/content/legal/visibility.ts`, plataforma abierta o `LEGAL_DOCS_REVIEW_STATUS === "approved"`), igual que el sitemap, los enlaces del pie y los de la privacidad. Con la plataforma cerrada: noindex, fuera del sitemap y sin enlaces; las páginas siguen en su URL para que las lea el letrado. Al abrir la plataforma pasan a ser públicas, indexables y enlazadas, también si el texto sigue pendiente (el aviso y las marcas de cláusula pendiente siguen visibles): el propietario decide con el letrado si abrir con el texto aún pendiente o aprobarlo antes.

## Texto y versión (F4, 05/12/2026)
**D-082 (07/12/2026):** el texto aprobado cambia el hash de la versión 2026-12-05, que **no se sube**: producción tiene 0 usuarios y 0 aceptaciones (comprobado), así que nadie aceptó el texto anterior. Hash nuevo `e90ebb81…88d2bd8` en `PUBLISHED_TEXT_HASHES`, con un comentario que lo explica. Cualquier cambio posterior del texto exige subir `TERMS_VERSION` y pedir nueva aceptación.

`tests/unit/legal-docs.test.ts` ata un hash del texto contractual (condiciones y encargo, español e inglés, sin las notas para el letrado) a `TERMS_VERSION`. Si cambia el texto, el test falla: hay que subir `TERMS_VERSION` y registrar el hash nuevo en `PUBLISHED_TEXT_HASHES` (las instrucciones están en el propio test). Subir la versión obliga a pedir nueva aceptación. No se ha subido la versión en esta ronda (2026-12-05, nadie ha aceptado ninguna: borradores sin publicar); el hash registrado es el del texto de esta ronda. El importe de Control ya no está en el texto: remite a la página de planes y al precio de Stripe Checkout, y un test impide que aparezca una cifra de dinero.

## Cuestiones nuevas para el letrado (segunda ronda, 05/12/2026)
- Definición de «ECC» como la marca bajo la que PRAETORIA SL presta la plataforma; contraparte del encargo profesional: PRAETORIA SL o el letrado a título individual (póliza individual vigente; la de la sociedad, en negociación). El texto cita al letrado y su colegiación tal como constan en el aviso legal y deja la parte contratante entre corchetes.
- Reembolso proporcional del periodo pagado si el cliente rechaza condiciones modificadas o si ECC resuelve sin causa (T1), y responsabilidad de la cuenta con excepción de fallos de seguridad de ECC (T2).
- Baja de cuotas recurrentes de ofertas con efecto desde la fecha de la solicitud del cliente, y tratamiento de la parte ya pagada (T3).
- Cláusula D-045: plazos `[X]` de aceptación, rechazo y devolución, consecuencia del silencio y cancelación de la cuota recurrente si se rechaza (T4). Ver y registrar la versión de las condiciones al aceptar una oferta (T5).
- Idioma: el texto no decide qué versión prevalece (T6). Decisión del letrado y del propietario.
- **Reglamento (UE) 2023/2854 (Ley de Datos), capítulo VI** (cambio entre servicios de tratamiento de datos): ¿se aplica a la plataforma como servicio de tratamiento de datos para clientes empresa?, ¿exige reflejar derechos de cambio, plazo de preaviso y portabilidad de datos en las condiciones y en el encargo (T8)? No está en el texto: solo aquí.
- Garantías del encargado (G): instrucciones y Derecho de la Unión, transferencias solo con instrucción documentada, garantías del responsable (base jurídica, información del art. 14 a compradores), auditorías incluso por auditor designado (preaviso y coste por fijar), «inmediatamente» ante instrucciones ilícitas, traslado a subencargados con acuerdos estándar, caducidad de copias de seguridad y bloqueo (art. 32 LOPDGDD).
- Usuarios de la empresa (TEAM, ronda de seguridad y privacidad, 06/12/2026): el correo invitado se guarda como huella sha256 (`email_key`, seudonimizada, no anónima) y como pista (`email_hint`, primera letra y dominio) durante la invitación y 90 días después de decidirse; la traza (quién actuó sobre quién, solo identificadores) se conserva 90 días; los envíos de correo de invitación por dirección, 2 días. Confirmar base jurídica (interés legítimo del responsable, la empresa cliente, que invita), mención en el aviso de privacidad y en el registro de tratamientos, y si basta la supresión por borrado a los 90 días o hace falta un canal propio. Ver docs/TEAM.md.

## Importación de Amazon y Shopify (IMPORT-UI, revisión de seguridad del 07/12/2026), pendiente
Textos y criterios nuevos que revisar (inglés y español, `src/content/platform/sales-copy.ts`, `vat-copy.ts`, `status-text.ts`):
- **Salida desde otro Estado de la UE (M1).** Si el informe de Amazon trae ventas cuyo país de salida es un Estado de la UE distinto del de establecimiento, la importación las cuenta pero anota cuántas son (`sales_imports.skipped.departure_other_eu`) y avisa en la vista previa, en `/app/ventas/` y en `/app/iva/`: «el límite de 10.000 € no se aplica a las ventas a distancia intracomunitarias hechas, aunque sea en parte, desde otro Estado miembro (art. 73 LIVA); el IVA del país de destino puede deberse desde la primera venta». Confirmar que la cita del artículo y la redacción son correctas, y si la fila debe contarse en el contador del umbral (hoy sí, el lado prudente) o dejarse fuera.
- **Proveedor presunto (L4).** Se dejan fuera al importar las filas con el esquema de proveedor presunto o con el IVA cobrado por el mercado (`TAX_COLLECTION_RESPONSIBILITY = MARKETPLACE`), como ventas que declara el mercado. Sin la columna de cobro, las filas se guardan y la estimación de `/app/iva/` mantiene el aviso de «proveedor presunto sin determinar». Confirmar el criterio con un informe real.
- **RETURN de Amazon (M2).** `RETURN` ya no resta: solo `REFUND`. Hasta ver un informe real no se sabe si `RETURN` repite el reembolso; no restarlo es el lado prudente para el umbral. Confirmar con el informe anonimizado.
- **Aviso de varios orígenes (L3).** `manual_and_csv_same_period` ahora dice «más de un origen (a mano, CSV, Amazon o Shopify)»; `STATUS_VERSION` pasa a `2026.12-s2` (huella regenerada).
- Orden de exclusiones: empresa, propio país, proveedor presunto y no venta a distancia se cuentan antes que «moneda que no es euro».

## Aprobados (D-053, 02/12/2026)
Revisor: Juan José Farinós Ibáñez, abogado ICAV n.º 13.981. Próxima revisión: 02/06/2027.
- /blog/numero-iva-intracomunitario/
- /blog/que-es-ioss/
- /blog/vender-en-amazon-sin-ser-autonomo/
- /blog/facturas-amazon-iva/
- /blog/inversion-sujeto-pasivo-ventas-ue/

## Aprobados (D-082, 07/12/2026): condiciones y encargo de tratamiento
Revisor: Juan José Farinós Ibáñez, abogado ICAV n.º 13.981. Revisión: 06/12/2026. Aprobación del propietario: 07/12/2026. Próxima revisión: 06/06/2027.
**Instrucción del propietario: el nombre del revisor no se muestra en las páginas públicas** (ni en el texto, ni en los metadatos, ni en datos estructurados). Solo consta aquí y en DECISIONS.md. Un test (`legal-docs.test.ts`) comprueba que el texto de los dos documentos no menciona la revisión ni el número de colegiado.
- `/condiciones/` y `/en/terms/` (`src/content/legal/terms.ts`).
- `/encargo-tratamiento/` y `/en/dpa/` (`src/content/legal/dpa.ts`).
- `LEGAL_DOCS_REVIEW_STATUS = "approved"` (`src/content/legal/types.ts`); `TERMS_VERSION` sigue en 2026-12-05 (ver «Texto y versión»).

Valores rellenados (español e inglés):
- Cambio de precio de Control: preaviso de al menos 30 días, aplicable desde la siguiente renovación.
- Resolución por ECC sin causa: 30 días de preaviso; devolución proporcional del periodo pagado y no disfrutado.
- Cambio de las condiciones: preaviso de al menos 30 días.
- Fin del contrato: 30 días para exportar los datos antes del borrado, salvo lo que deba conservarse por ley.
- Reembolsos de Control: la cancelación (mensual o anual) surte efecto al final del periodo pagado; los periodos iniciados no se reembolsan, salvo cobro por error, cobro duplicado o resolución de ECC sin causa (parte proporcional).
- Encargos pagados mediante oferta: ECC acepta o rechaza en un máximo de 5 días hábiles desde el pago; sin respuesta en ese plazo, el encargo se entiende rechazado; si se rechaza, devolución íntegra en un máximo de 10 días hábiles desde la comunicación del rechazo.
- Cuotas recurrentes por oferta: baja en cualquier momento sin preaviso, con efecto al final del periodo ya pagado (sustituye al criterio anterior de efecto desde la solicitud); los periodos iniciados no se reembolsan, salvo los casos de «Reembolsos».
- Encargo sin respuesta de ECC en 5 días hábiles: se entiende rechazado y se devuelve íntegro en 10 días hábiles.
- Prestador: la parte contratante de cada encargo profesional es la que figura en su hoja de encargo.
- Responsabilidad (condiciones): límite en las cantidades pagadas a ECC en los doce meses anteriores al hecho que da lugar a la reclamación; sin daños indirectos ni lucro cesante; el límite y la exclusión no se aplican al dolo ni a la culpa grave ni a la responsabilidad que la ley no permite limitar. Se mantienen del borrador que revisó el letrado: el cliente responde de la exactitud de los datos que introduce y los servicios profesionales se rigen por su hoja de encargo y el seguro del aviso legal.
- Ley e idioma (condiciones y encargo): ley española; si las versiones difieren, **prevalece la inglesa**; juzgados y tribunales de Valencia salvo fuero imperativo (los clientes son empresas o profesionales).
- Encargo de tratamiento: solo cubre los datos de la plataforma (los encargos profesionales se rigen por su hoja de encargo); violaciones de seguridad notificadas en un máximo de 48 horas; auditorías con preaviso razonable de al menos 15 días y a costa del cliente salvo que revelen un incumplimiento de ECC; preaviso de 30 días para nuevos subencargados; profesionales locales identificados en la hoja de encargo; responsabilidad entre las partes sujeta a la cláusula de las condiciones; supresión o devolución en 30 días, copias de seguridad eliminadas por caducidad en un máximo de 30 días más; exportación durante los 30 días siguientes a la baja.

Todos los valores y criterios anteriores son **decisiones del propietario del 07/12/2026** (D-082), tomadas en dos tandas en la conversación: primero preavisos, exportación, reembolsos, plazos de 5 y 10 días hábiles y auditorías; después responsabilidad, idioma que prevalece (inglés), fuero, y la confirmación expresa del resto de redacciones propuestas (parte contratante, silencio como rechazo, cuotas por oferta, ámbito del encargo, 48 horas, coste de la auditoría, subencargados, profesionales locales, plazos de supresión, copias y exportación).

Siguen abiertos fuera del texto (no bloquean la aprobación): dato de inscripción registral, región y acuerdo de tratamiento de cada subencargado («a verificar» en el encargo y en la privacidad), plazo real de caducidad de las copias de los proveedores (debe caber en los 30 días), Ley de Datos (capítulo VI) y la póliza de PRAETORIA SL para representaciones.

## Respuestas tipo del personal (D-088, 08/12/2026)
Las 14 respuestas de `src/content/admin/reply-templates.ts` están en `pending` (sin revisor ni fecha) y se muestran con la insignia «Pendiente de revisión» en `/admin/respuestas/`. Son para uso interno del personal, que debe comprobar la fuente antes de enviarlas (cada una lista las que corresponden). Para aprobarlas: cambiar `review` a `{ status: "approved", reviewer: "<nombre y colegiación>", lastReviewed: "AAAA-MM-DD" }`; la prueba `reply-templates` exige revisor y fecha.

Pendientes de revisar y qué comprobar en cada una:
- `roi-plazo`: plazo máximo de resolución de tres meses y efecto del silencio en el alta en el ROI (modelo 036); artículo de la LGT que lo respalda.
- `roi-solicitud-previa`: sin citas legales; comprobar que la consulta de justificantes descrita existe en la sede electrónica.
- `nif-m-administrador`: asignación del NIF que empieza por M a extranjeros sin NIE; modelo y documentación vigentes (queda como `{{modelo}}`); artículos del RD 1065/2007 y de la Orden EHA/451/2008 a verificar.
- `nif-n-sociedad-extranjera`: NIF tipo N con el modelo 036 y documentación habitual (apostilla, traducción jurada).
- `tramites-a-distancia`: qué puede hacerse sin viajar; requisitos de acreditación de identidad de la FNMT para representantes no residentes.
- `certificado-representante-fnmt`: certificado de representante de persona jurídica y forma de acreditar la identidad desde el extranjero; que la representación registrada en la AEAT permite mantener el acceso propio y revocarla.
- `representacion-aeat`: colaboración social (art. 92 LGT), modelo de representación de la AEAT limitado a un trámite y apoderamiento amplio (Registro de apoderamientos de la sede electrónica, sin notario, o poder notarial); qué trámites admiten cada vía y cuáles exigen poder notarial.
- `representacion-fiscal-obligatoria`: art. 164.Uno.7.º LIVA, art. 47 LGT y art. 10 del texto refundido del IRNR (hallazgos 1 y 2 de docs/LEGAL-MATRIX.md); lista vigente de Estados con asistencia mutua (la AEAT, hoy solo Noruega según la matriz).
- `declaraciones-a-cero`: obligación de presentar el 303 sin actividad mientras haya alta en IVA (art. 71 del reglamento del IVA: comprobar el contenido exacto), efectos de la baja censal y que una sociedad presenta con el certificado de representante o a través de un representante autorizado (no con Cl@ve).
- `modelos-303-349-390`: periodicidad del 303 (mensual para grandes empresas, inscritos en el REDEME y otros supuestos), umbrales de periodicidad del 349 y supuestos de exoneración del 390; plazo «primeros veinte días del mes siguiente, el cuarto trimestre y el 390 en enero» (la respuesta no cita cifras exactas ni fechas).
- `traslado-stock-propio`: art. 17 de la Directiva 2006/112/CE y su traspaso en la LIVA; obligaciones informativas (recapitulativa, estadística) que no se han concretado a propósito.
- `envases-epr-impuesto-plastico`: Ley 7/2022, RD 1055/2022 (arts. 15 a 17), Reglamento (UE) 2025/40 desde el 12/08/2026 y nota interpretativa del MITECO vigente (hallazgos 3 y 4 de docs/LEGAL-MATRIX.md); impuesto especial sobre envases de plástico no reutilizables (hecho imponible y base).
- `honorarios-y-suplidos`: coherencia con el alcance de las ofertas y con `fees.ts` y `prices.ts` (qué excluyen los honorarios); suplidos solo si se pagan en nombre y por cuenta del cliente (art. 78.Tres.3.º LIVA, también para un colaborador local); que los gastos nuevos se comunican antes de incurrir en ellos es una práctica que debe confirmar el propietario.
- `derivacion-asesoria-fiscal-digital`: D-044 y D-046; que el texto no promete nada en nombre de la otra firma y que la derivación sigue siendo transparente y sin datos compartidos.

## Lista de documentos del alta y plazo del ROI (D-093, 08/12/2026), pendiente
`src/server/registration/checklist-content.ts` (`REVIEW.status = "pending"`, sin revisor ni fecha) y `src/content/platform/registration-tracker-copy.ts` (nota del plazo del ROI). Se muestran al cliente en `/app/servicios/encargos/[id]/` con la insignia «Pendiente de revisión jurídica» y la línea «lo revisamos en tu expediente». Consultadas el 08/12/2026 las páginas de la sede de la AEAT citadas en cada partida.

Leído en la AEAT (por eso figura como «obligatorio» cuando procede): prueba de existencia de la sociedad, poder del firmante, apostilla o legalización de documentos extranjeros, traducción (jurada cuando se exige), NIF tipo N para entidades extranjeras y NIF provisional.

Sin verificar (figuran como «según el caso» y con la fuente «en comprobación»), a comprobar por el revisor:
- Certificado de residencia fiscal del IRS (formulario 6166): que se acepta y cuándo; nunca se da por obligatorio.
- Página de la AEAT sobre NIE y NIF tipo M del representante.
- Modelos de apoderamiento de la AEAT para cada trámite.
- Qué prueba de actividad admite la AEAT para el alta en el ROI y para la UE con NIF español.
- Reglamento (UE) 2016/1191 (documentos públicos de la UE sin apostilla) y su alcance para documentos societarios.
- Alcance de la traducción jurada en documentos de la UE.
- Formulario «G322»: no se ha encontrado; no se cita.
- Plazo entre el NIF provisional y el definitivo: las fuentes no coinciden, no se muestra ningún plazo.
- Plazo del ROI: tres meses y posible denegación por silencio (artículo 25.1 del RD 1065/2007). Se leyó en una transcripción secundaria, no en el BOE consolidado: contrastarlo con el texto consolidado y con la LGT antes de aprobar. Coincide con la respuesta tipo `roi-plazo` (D-088).
