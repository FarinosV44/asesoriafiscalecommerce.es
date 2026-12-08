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
  "control.import": true, // IMPORT-UI: /app/ventas/ con CSV genérico, informe de transacciones de IVA de Amazon y exportación de Shopify (función csv_marketplaces)
  "control.vat-estimate": true, // VATEST: /app/iva/ con estimateVat y guarda de plan estimacion_iva
  "control.epr-gpsr": true, // EPR en /app/epr/ y GPSR en /app/productos/ (integrados en feat/plataforma)
  "control.reports": true, // REPORTS: /app/informes/ (ficha imprimible y CSV por informe) con guarda de plan ficha_exportable
  "control.vies-watch": true, // D-097: /app/vies/ con vigilancia diaria (cron vies_watch), tope VIES_WATCH_MAX, solo planes con la función
  "control.seats": true, // TEAM-UI: /app/ajustes/usuarios/ con plazas del plan (3 en Control)
  // Gestión (software + servicios)
  "gestion.control-included": true, // CONTROL-INCLUDED (D-081): engagements.includes_app + account_entitlement; staff set it in /admin/gestion/
  "gestion.adviser": true,
  "gestion.obligations": true,
  "gestion.registrations": true,
  "gestion.registration-tracker": true, // D-095: /app/servicios/encargos/[id]/ con fases, documentos y aviso por correo
  "gestion.representation": true,
  // Empresa
  "empresa.multinational": true, // D-081 (propietario): vista de grupo /app/grupo/ para el propietario de todas sus empresas, solo con el plan Empresa
  "empresa.multi-company": true, // D4: /app/equipo/ y /app/equipo/nueva/ con tope de empresas por plan
  "empresa.integrations": true,
  "empresa.contact": true, // D-081 (propietario): gestor de cuenta dedicado asignado por el personal (entity_account_managers), siempre visible con el plan Empresa
  "empresa.quote": true,
  // Módulos de la portada (pestañas del área privada)
  "module.paises": true, // D5: /app/paises/
  "module.calendario": true,
  "module.umbral": true, // D7: /app/ventas/
  "module.documentos": true, // D8: /app/documentos/ (subida con reescritura del PDF, D-081)
  "module.servicios": true, // D9: /app/servicios/
};
