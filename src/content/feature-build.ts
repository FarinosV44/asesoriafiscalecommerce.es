/**
 * Estado de construcción de cada función que enseñan las tarjetas de plan y la portada (D-069). NO se enseña al visitante: el
 * propietario decidió que no hay marcas «Próximamente» en ningún sitio, porque todo lo que se anuncia estará construido antes del
 * lanzamiento. Este mapa existe solo para la puerta de lanzamiento (`npm run release:gate`, scripts/release-gate.mjs): con
 * NEXT_PUBLIC_PLATFORM_OPEN=true y alguna función sin construir, la puerta falla.
 *
 * Se pone `true` cuando la función existe de verdad (pantalla, límites y pruebas), no antes. Los servicios con encargo y
 * presupuesto (asesor, declaraciones, representación, integraciones a medida) se prestan ya fuera de la plataforma y cuentan como
 * construidos. Sin imports: lo lee Node directamente (scripts/release-gate.mjs). tests/unit/release-gate.test.ts exige que las
 * claves coincidan exactamente con las funciones de plans.ts (tarjetas y módulos).
 */
export const FEATURE_BUILT: Readonly<Record<string, boolean>> = {
  // Gratis
  "free.diagnosis": false,
  "free.calendar": true, // D6: calendario en /app/calendario/ (plazos, marcas, recordatorios y .ics)
  "free.registrations": false,
  "free.oss-counter": false,
  // Control
  "control.everything-in-free": false,
  "control.import": false,
  "control.vat-estimate": false,
  "control.epr-gpsr": false,
  "control.reports": false,
  "control.seats": false,
  // Gestión (software + servicios)
  "gestion.control-included": false,
  "gestion.adviser": true,
  "gestion.obligations": true,
  "gestion.registrations": true,
  "gestion.representation": true,
  // Empresa
  "empresa.multinational": false,
  "empresa.multi-company": false,
  "empresa.integrations": true,
  "empresa.contact": false,
  "empresa.quote": true,
  // Módulos de la portada (pestañas del área privada)
  "module.paises": false,
  "module.calendario": true,
  "module.umbral": false,
  "module.documentos": false,
  "module.servicios": false,
};
