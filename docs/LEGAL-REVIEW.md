# Revisión jurídica y fiscal

Todo el contenido y las reglas están en estado **pending**. Nada se presenta al visitante como revisado.

Documento de trabajo con cada cuestión, su fuente y la interpretación propuesta: [ECC · Cuestiones para revisión jurídica y fiscal](https://claude.ai/artifact/7xxASmCcu7CbikZ3Kb18Ww). Lo coordina el propietario.

**Desde el 30/11/2026, la lista única de revisión y la operativa de representaciones (#65) están en [ECC · Revisión pendiente y operativa de representaciones](https://claude.ai/artifact/3qVGza7mJV7eJkPik5qACc)**, agrupadas en: correcto pendiente de aprobar, comprobación adicional, traducciones pendientes de revisión humana, requisitos internos y aprobado (ninguno).

## Cómo aprobar
En el fichero de contenido (`src/content/pages/*.ts`) cambiar `review` a `status: "approved"`, `reviewer: "<nombre y colegiación>"` y fecha. Para las reglas, `RULES_REVIEW_STATUS = "approved"` en `src/rules/engine.ts`. Los tests impiden aprobar sin revisor.

## Pendiente de revisar
- 25 páginas comerciales (9 servicios, 7 países, 4 marketplaces, 5 soluciones).
- Reglas `2026.11-r2` de las 8 herramientas.
- Aviso legal, privacidad y cookies (falta el dato registral de PRAETORIA SL; seguro del letrado publicado el 30/11/2026, póliza de la sociedad en negociación).
- Comprobar que todos los enlaces de fuentes oficiales funcionan (algunos apuntan a portadas institucionales).

## Puntos concretos a verificar
- Art. 164.Uno.7.º LIVA y países con asistencia mutua (representación fiscal).
- Oficina tributaria alemana competente para empresas españolas y periodicidad de declaraciones.
- Lista vigente de países de almacenamiento de Amazon Pan-European FBA.
- Fechas y alcance del representante autorizado del Reglamento (UE) 2025/40 por país.
- EPR textil en España y otros países.
- Garantía legal de 3 años y ampliación del desistimiento a 12 meses (auditoría).
- Etiquetado ambiental de envases en Italia y umbrales de Afvalfonds.
- Reino Unido: umbral de 135 £ y EPR de envases británica.
- Qué servicios presta Praetoria directamente y cuáles con colaboradores (campo `provider` de cada página).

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
- Planes en inglés: «Managed» (Gestión) y «Enterprise» (Empresa); precios sin IVA; Control «€19/month or €190/year».

## Correo de contacto comercial@asesoriafiscalecommerce.es (D-067), pendiente
Las páginas de privacidad y el aviso legal (español e idiomas) ya muestran `comercial@asesoriafiscalecommerce.es` como contacto y canal de derechos RGPD, en lugar de `info@praetoriaabogados.es`. `PRIVACY_POLICY_VERSION` (`src/content/site.ts`, hoy 2026-12-03) **no se ha subido**: decide el propietario con el letrado si el cambio de dirección exige nueva versión y nuevo aviso a quienes aceptaron la anterior.

## Condiciones de uso y contratación de la plataforma (unidad LEGAL, 05/12/2026), pendiente
Páginas `/condiciones/` y `/en/terms/` (`src/content/legal/terms.ts`), versión `TERMS_VERSION` 2026-12-05. Ninguna cláusula está revisada: `LEGAL_DOCS_REVIEW_STATUS` es `pending` y cada cláusula marcada lo muestra al lector. Pasar a `approved` solo con revisor real. Entre corchetes del texto van los plazos que el letrado o el propietario deben fijar.
- Prestador: dato de inscripción registral pendiente (la línea no sale hasta tenerlo); si el prestador del software y el del servicio profesional deben identificarse por separado.
- Destinatarios: excluir expresamente a los consumidores o añadir el desistimiento de 14 días del TRLGDCU. Hoy se parte de que todo cliente es empresa o profesional.
- Cuenta: valor probatorio de la aceptación electrónica y suspensión sin preaviso.
- Planes: IVA de los honorarios y de Control (D-065, Stripe Tax con país y NIF-IVA); consulta fiscal sobre inversión del sujeto pasivo y facturación electrónica antes del cobro real. El importe de Control sale de `CONTROL_PRICE`.
- Suscripción de Control: preaviso de cambio de precio (30 días propuestos), consecuencias del impago, renovación automática con clientes empresa.
- Cancelación de Control (portal de Stripe, efecto al final del periodo pagado): efectos sobre datos y funciones; depende del periodo de gracia, pregunta abierta del propietario.
- Reembolsos: marcador de posición. No hay política definida; la redacta el letrado.
- Ofertas personalizadas: formación del contrato por aceptación en línea, validez y caducidad, contenido inalterable tras enviarse, enlace que se invalida al reenviar.
- Pagar no inicia el encargo (D-045): redacción de la reserva de aceptación, devolución íntegra si no se acepta, encaje con el Estatuto General de la Abogacía y plazo para aceptar o rechazar.
- Cuotas recurrentes por oferta: baja solo a través de ECC (respuesta del propietario del 05/12/2026), preaviso y efecto; validez de reservar la baja a ECC frente a clientes que contratan en línea.
- Servicios profesionales: prelación entre condiciones, oferta y hoja de encargo; ningún mandato sin póliza de PRAETORIA SL.
- Alcance del software: exclusión de asesoramiento y de las estimaciones (cada módulo de estimación tiene además su entrada).
- Uso aceptable: consecuencias del incumplimiento y alcance de la prohibición de extraer datos.
- Datos y privacidad: que el encargo de tratamiento se acepte junto con las condiciones y quede incorporado.
- Disponibilidad: si se promete un nivel (hoy ninguno) y la compensación por funciones retiradas.
- Responsabilidad: marcador de posición. Límite y exclusiones los redacta el letrado según el Derecho español y el seguro.
- Duración y fin: preaviso, plazo de exportación y de conservación tras la baja (periodo de gracia y plazos de conservación siguen abiertos).
- Cambios: preaviso para modificar condiciones con clientes empresa y efecto de no aceptar la nueva versión.
- Ley aplicable: tribunales competentes y versión que prevalece (el inglés es el primer idioma de la plataforma, D-066; el texto dice que prevalece la española).

## Contrato de encargo de tratamiento (unidad LEGAL, 05/12/2026), pendiente
Páginas `/encargo-tratamiento/` y `/en/dpa/` (`src/content/legal/dpa.ts`), misma versión `TERMS_VERSION`. Pendiente entero de revisión.
- Ámbito: si cubre solo la plataforma o también los encargos profesionales, donde el abogado puede ser responsable por el secreto profesional.
- Datos y personas: categorías de datos contra el diseño final de las importaciones de Amazon y Shopify (los informes reales no se han revisado; no consta qué columnas traen ni si se conserva el archivo original o solo los agregados).
- Obligaciones del art. 28.3: plazo de notificación de violaciones (48 horas propuestas), régimen y coste de las auditorías, no responder a derechos por cuenta propia.
- Subencargados (Supabase, Stripe, Resend, Google, Hostinger): región, entidad contratante y garantías de transferencia de cada uno figuran «a verificar». Lo confirma el propietario con cada proveedor y acepta su acuerdo de tratamiento antes de abrir. Datos del repositorio: Supabase en la UE previsto (no creado), Resend con región UE prevista en docs/EMAIL.md, mientras la política de privacidad dice que puede tratar en Estados Unidos con garantías del art. 46; Stripe trata también como responsable propio.
- Preaviso de nuevos subencargados (30 días propuestos) y derecho de oposición.
- Transferencias internacionales: garantía concreta de Resend, Stripe y Google.
- Medidas de seguridad: resumen del diseño (aislamiento por empresa con RLS, almacenamiento privado, segundo factor disponible, administración registrada, cifrado en tránsito). No auditado contra el entorno real; comprobar cada medida el día de abrir.
- Responsabilidad: marcador de posición, coordinado con las condiciones y el seguro.
- Fin del encargo: plazos de devolución, supresión (30 días propuestos) y periodo de gracia, preguntas abiertas del propietario.
- Aceptación conjunta con las condiciones (art. 28.3, contrato por escrito en formato electrónico) y prelación.
- Ley aplicable y versión que prevalece.

## Enlaces nuevos en la privacidad (05/12/2026), pendiente
La política de privacidad española y el aviso inglés enlazan ahora a las condiciones y al encargo de tratamiento (sección «Plataforma, condiciones y encargo de tratamiento»). `PRIVACY_POLICY_VERSION` no se ha subido: decide el propietario con el letrado si el añadido lo exige.

## Aprobados (D-053, 02/12/2026)
Revisor: Juan José Farinós Ibáñez, abogado ICAV n.º 13.981. Próxima revisión: 02/06/2027.
- /blog/numero-iva-intracomunitario/
- /blog/que-es-ioss/
- /blog/vender-en-amazon-sin-ser-autonomo/
- /blog/facturas-amazon-iva/
- /blog/inversion-sujeto-pasivo-ventas-ue/
