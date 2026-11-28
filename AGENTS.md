# European Commerce Compliance — guía para asistentes

Lee primero `docs/PROGRESS.md` (posición actual y siguiente paso), `docs/DECISIONS.md` (no reabrir decisiones) y `docs/LESSONS-LEARNED.md`.

## Prioridad vigente (decisión del propietario, D-001)
Fase 1: captación, diseño, SEO y conversión. No desarrollar área privada, facturación, suscripciones, Stripe ni integraciones con Amazon/Shopify salvo fundamentos imprescindibles. Esos issues siguen abiertos para fases posteriores.

## Reglas
- Todo lo que lee el visitante, en español de España, natural y sin muletillas de IA. Documentación interna, en español.
- No inventar clientes, testimonios, cifras, colaboradores, certificaciones ni experiencia.
- Ningún contenido jurídico se marca `approved` sin revisor real (docs/LEGAL-REVIEW.md). Sin aprobar ⇒ `noindex` salvo `INDEX_UNREVIEWED=true`.
- Reglas de herramientas en `src/rules/engine.ts`; cualquier cambio de criterio sube `RULES_VERSION`.
- No publicar precios. Datos del prestador en `src/content/site.ts` como `PENDIENTE DE VALIDAR` hasta confirmación.
- No activar correo real a clientes (`SEND_CLIENT_CONFIRMATION`), analítica ni producción sin autorización.
- Logotipo aprobado: no modificar el concepto (docs/DESIGN.md).
- Next.js 16: `params`/`searchParams` son Promesas; `middleware` se llama `proxy` (`src/proxy.ts`). Consulta `node_modules/next/dist/docs/` antes de usar APIs nuevas.
- Antes de commit: `npm run typecheck && npm test && npm run build`, y E2E si tocas formularios.
- Actualiza `docs/PROGRESS.md`, `docs/CHANGELOG.md` y `docs/DECISIONS.md` con cada cambio relevante.
