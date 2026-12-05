# European Commerce Compliance — guía para asistentes

Lee primero `docs/PROGRESS.md` (posición actual y siguiente paso), `docs/DECISIONS.md` (no reabrir decisiones) y `docs/LESSONS-LEARNED.md`.

## Prioridad vigente (decisión del propietario, D-062; sustituye a D-001)
Plataforma completa por fases, reutilizando el código de Asesoría Fiscal Digital (C:\Users\afarp\autonomos): registro e inicio de sesión con Google, área privada `/app/` con funciones propias del comercio internacional (docs/COMPETITIVE-FEATURES.md), superadmin, plantillas de correo, planes y suscripciones con Stripe. Cuenta Stripe y proyecto Supabase propios de ECC, nunca los de AFD. Cobro de servicios con precio cerrado (D-045) dentro del mismo sistema de pagos.

## Posicionamiento y delimitación con Asesoría Fiscal Digital (D-044, D-046; permanente)
- ECC es una firma B2B especializada en que empresas de ecommerce, sobre todo extranjeras, vendan legalmente en España y en Europa: IVA de no establecidos y representación fiscal, OSS/IOSS, Amazon FBA, Intrastat, recuperación de IVA, EPR (envases, RAEE, pilas), GPSR y persona responsable, cumplimiento de producto y servicios jurídicos de ecommerce. No es una gestoría generalista ni barata: encargos, representación recurrente, cuotas anuales y presupuestos a medida.
- Asesoría Fiscal Digital (asesoriafiscaldigital.es, repositorio FarinosV44/autonomos) se queda con el autónomo y la pyme española con obligaciones domésticas: renta, alta y baja y cuota de autónomos, IRPF, gastos deducibles, 130 y 303 de autónomos, facturación nacional, contabilidad general, nóminas y calculadoras generalistas. ECC no abre líneas comerciales ni contenidos con esos temas como asunto principal (title, H1, slug, meta).
- La frontera es el perfil del cliente, la complejidad y la intención, no la palabra «IVA». Desempate: quien vende online solo en España es de AFD; pasa a ECC con ventas a la UE por encima del umbral, stock en otro país, marketplaces de otros países, productos con EPR o GPSR, o empresa no establecida.
- Propiedad de palabras clave: `docs/SEO-SEGMENTATION.md`. Si una URL de ECC compite con una palabra de AFD, se ajusta la de ECC.
- Derivación entre empresas: transparente y voluntaria, con enlaces UTM sin datos personales (`src/lib/sister.ts`). Nunca se comparten datos de clientes, credenciales ni bases de datos entre sociedades sin base jurídica, información al cliente y consentimiento.
- Prioridad de idiomas (D-066: el inglés es el primer idioma de la plataforma): inglés, francés, alemán, italiano, neerlandés y español. Adaptar al mercado, no traducir literalmente.
- Antes de ofrecer un servicio, distinguir si se presta directamente, con colaborador o sujeto a aceptación previa del encargo (matriz en docs/LEGAL-MATRIX.md). No firmar mandatos de representación sin seguro que cubra esa actividad.

## Reglas
- Todo lo que lee el visitante, en español de España (o en inglés natural en las versiones inglesas y en la plataforma, D-066), sin muletillas de IA. Documentación interna, en español.
- No inventar clientes, testimonios, cifras, colaboradores, certificaciones ni experiencia.
- Ningún contenido jurídico se marca `approved` sin revisor real (docs/LEGAL-REVIEW.md). Desde D-039 (propietario) todo se indexa aunque esté pendiente de revisión; `HOLD_UNREVIEWED=true` vuelve a cerrarlo. El estado de revisión se sigue registrando con honestidad.
- Reglas de herramientas en `src/rules/engine.ts`; cualquier cambio de criterio sube `RULES_VERSION`.
- Precios publicados por decisión del propietario (D-037, D-040, subidos por D-047): fuente única `src/content/fees.ts` y `src/content/prices.ts`. La calculadora de expansión sigue sin importes (`src/content/tariffs.ts`, vacío). Datos del prestador confirmados en `src/content/site.ts`; el dato registral sigue pendiente.
- Correo con Resend (`src/lib/email/send.ts`). Confirmación al cliente autorizada tras comprobar el envío. No activar analítica ni producción sin autorización.
- Logotipo aprobado: no modificar el concepto (docs/DESIGN.md).
- Next.js 16: `params`/`searchParams` son Promesas; `middleware` se llama `proxy` (`src/proxy.ts`). Consulta `node_modules/next/dist/docs/` antes de usar APIs nuevas.
- Antes de commit: `npm run typecheck && npm test && npm run build`, y E2E si tocas formularios.
- Actualiza `docs/PROGRESS.md`, `docs/CHANGELOG.md` y `docs/DECISIONS.md` con cada cambio relevante.
