# Informe de pruebas — v0.1.0 (2026-11-28)

| Prueba | Resultado |
| --- | --- |
| `tsc --noEmit` | OK |
| `next build` | OK, 47 páginas, sin avisos |
| Vitest (13): reglas fiscales, EPR, auditoría, unicidad de títulos/H1/descripciones, enlaces internos, afirmaciones prohibidas, validación de solicitudes | OK |
| Playwright (5): presupuesto rápido con validación, atrás y resumen; herramienta → presupuesto con diagnóstico adjunto; contacto exprés urgente; canonical/H1/sitemap/robots; listado interno protegido (401) | OK |
| Consola del navegador en 7 páginas × 1440/768/390 | Sin errores |
| Revisión visual de capturas | Corregidos: partición de palabras en titulares, navegación partida a 1440 px, textos truncados en tarjetas |

## Sin verificar todavía
- Envío real por SMTP (sin credenciales). El formato del correo está implementado en `src/lib/leads/format.ts`.
- Lighthouse y axe (pendiente de staging).
- Navegadores Safari/Firefox.
