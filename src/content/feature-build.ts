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
  "free.diagnosis": true, // D5: estado de cumplimiento por país a partir del perfil en /app/ y /app/paises/
  "free.calendar": true, // D6: calendario en /app/calendario/ (plazos, marcas, recordatorios y .ics)
  "free.registrations": true, // D5: /app/paises/ con registros por país (altas, números, quién lo lleva)
  "free.oss-counter": true, // D7: /app/ventas/ con entrada manual y contador del umbral de 10.000 €
  // Control
  "control.everything-in-free": true, // las cuatro funciones de Gratis están construidas
  "control.import": false,
  "control.vat-estimate": true, // VATEST: /app/iva/ con estimateVat y guarda de plan estimacion_iva
  "control.epr-gpsr": false,
  "control.reports": false,
  "control.seats": true, // TEAM-UI: /app/ajustes/usuarios/ con plazas del plan (3 en Control)
  // Gestión (software + servicios)
  "gestion.control-included": true, // CONTROL-INCLUDED (D-078): engagements.includes_app + account_entitlement; staff set it in /admin/gestion/
  "gestion.adviser": true,
  "gestion.obligations": true,
  "gestion.registrations": true,
  "gestion.representation": true,
  // Empresa
  // Servicios que ECC presta dentro del plan Empresa a presupuesto (como empresa.integrations, ver plans.ts; D-078): no dependen de
  // una pantalla nueva. La gestión multinacional la soporta la plataforma (varios países por empresa en /app/paises/ y varias
  // empresas en /app/equipo/) y el interlocutor dedicado es el personal asignado a los encargos de la empresa, que se enseña como
  // «Tu contacto» (entity_contacts).
  "empresa.multinational": true,
  "empresa.multi-company": true, // D4: /app/equipo/ y /app/equipo/nueva/ con tope de empresas por plan
  "empresa.integrations": true,
  "empresa.contact": true,
  "empresa.quote": true,
  // Módulos de la portada (pestañas del área privada)
  "module.paises": true, // D5: /app/paises/
  "module.calendario": true,
  "module.umbral": true, // D7: /app/ventas/
  "module.documentos": false,
  "module.servicios": true, // D9: /app/servicios/
};
