# Revisión jurídica y fiscal

Todo el contenido y las reglas están en estado **pending**. Nada se presenta al visitante como revisado.

Documento de trabajo con cada cuestión, su fuente y la interpretación propuesta: [ECC · Cuestiones para revisión jurídica y fiscal](https://claude.ai/artifact/7xxASmCcu7CbikZ3Kb18Ww). Lo coordina el propietario.

## Cómo aprobar
En el fichero de contenido (`src/content/pages/*.ts`) cambiar `review` a `status: "approved"`, `reviewer: "<nombre y colegiación>"` y fecha. Para las reglas, `RULES_REVIEW_STATUS = "approved"` en `src/rules/engine.ts`. Los tests impiden aprobar sin revisor.

## Pendiente de revisar
- 25 páginas comerciales (9 servicios, 7 países, 4 marketplaces, 5 soluciones).
- Reglas `2026.11-r2` de las 8 herramientas.
- Aviso legal, privacidad y cookies (falta el dato registral de PRAETORIA SL).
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

Antes de aprobar, el propietario debe decidir:
1. **Capacidad real** de PRAETORIA SL para actuar como representante autorizado REP de envases (RD 1055/2022 y Reglamento (UE) 2025/40), representante fiscal ante la AEAT (art. 164.Uno.7.º LIVA, art. 47 LGT) y operador económico de la UE a efectos del Reglamento (UE) 2023/988. Si alguno se presta con un colaborador, cambiar el texto de `provider`.
2. **Idiomas de trabajo** del despacho. Las páginas de abogado no prometen atención en inglés, francés ni alemán: si se confirma, se añade.
3. Revisión nativa de los textos en inglés, francés y alemán.
4. Fuentes: comprobar que las URL de EUR-Lex en francés y alemán y las de OSS abren la versión correcta.
