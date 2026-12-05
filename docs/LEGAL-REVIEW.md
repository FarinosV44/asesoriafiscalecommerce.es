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
- Texto de Checkout que ve el cliente (`SUBMIT_TEXT` de `src/server/billing/checkout.ts` y `TEXT.submit` de `src/server/billing/service-checkout.ts`, en español e inglés): aceptación de «las condiciones de contratación» (no hay condiciones publicadas todavía: hay que redactarlas y enlazarlas), cancelación al final del periodo, IVA con los datos de facturación y devolución íntegra si no se acepta el encargo.
- Descripción del producto Control que ve el cliente en Checkout, portal y factura (`scripts/stripe-setup.mjs`, inglés).
- Cobro del servicio sin activarlo ni constituir mandato (D-045) y facturación (Stripe Invoicing o factura propia, número y datos del prestador): decisión fiscal de D-065 pendiente.

## Aprobados (D-053, 02/12/2026)
Revisor: Juan José Farinós Ibáñez, abogado ICAV n.º 13.981. Próxima revisión: 02/06/2027.
- /blog/numero-iva-intracomunitario/
- /blog/que-es-ioss/
- /blog/vender-en-amazon-sin-ser-autonomo/
- /blog/facturas-amazon-iva/
- /blog/inversion-sujeto-pasivo-ventas-ue/
