import { type Fee, feesByIntent } from "./fees";

/**
 * Honorarios orientativos del resto de servicios (D-040, 30/11/2026; subidos un 20–25 % por D-047). El propietario pidió igualar las tarifas
 * públicas de la competencia: cada importe se fijó con las referencias de docs/PRICING.md. Sin IVA, sin tasas
 * oficiales, sin contribuciones a sistemas colectivos (SCRAP) ni costes de terceros. `fee: null` = a medida.
 * Las páginas con bloque de oferta (`offer`) siguen leyendo `feesByEsSlug`; estas son para el resto.
 */
export type PriceItem = { label: string; fee: Fee | null; note?: string };

const vat = feesByIntent.vat!;
const packaging = feesByIntent.packaging!;

export const pricesByEsSlug: Record<string, PriceItem[]> = {
  // Servicios
  "asesoria-fiscal-ecommerce": [
    // D-044: la etiqueta pasa del autónomo genérico al que vende fuera o en marketplaces; el importe sube por D-047.
    // El alcance (contabilidad, IVA, IRPF y OSS) no cambia hasta que el propietario decida si el IRPF sigue incluido.
    { label: "Autónomo con ventas a otros países de la UE o en marketplaces de otros países (contabilidad, IVA, IRPF y OSS)", fee: { from: 59, unit: "month", startingAt: true } },
    { label: "Sociedad limitada con tienda online o marketplace", fee: { from: 159, unit: "month", startingAt: true } },
    { label: "Alta censal y puesta en marcha (036, OSS si procede)", fee: { from: 110, unit: "once" } },
  ],
  "iva-internacional": [
    { label: "NIF y alta en IVA en otro país de la UE", fee: vat[0] },
    { label: "Declaraciones periódicas en ese país", fee: vat[1] },
    { label: "Gestión recurrente por país", fee: vat[2] },
  ],
  "oss-ioss": [
    { label: "Alta en la ventanilla única OSS", fee: { from: 150, unit: "once" } },
    { label: "Declaración OSS trimestral (modelo 369)", fee: { from: 75, unit: "each", startingAt: true } },
    { label: "Alta en IOSS", fee: { from: 210, unit: "once" } },
    { label: "Declaración IOSS mensual", fee: { from: 75, unit: "each", startingAt: true } },
  ],
  "intrastat-roi-vies": [
    { label: "Alta en el ROI (operador intracomunitario)", fee: { from: 110, unit: "once" } },
    { label: "Modelo 349", fee: { from: 50, unit: "each", startingAt: true } },
    { label: "Declaración Intrastat mensual", fee: { from: 75, unit: "each", startingAt: true } },
  ],
  "epr-registro-envases": [
    { label: "Registro de productor de envases", fee: packaging[0] },
    { label: "Contrato con el SCRAP", fee: null, note: "Según material y toneladas" },
    { label: "Declaraciones de envases", fee: packaging[2] },
  ],
  "abogados-ecommerce": [
    { label: "Consulta jurídica con abogado (videollamada)", fee: { from: 110, unit: "once" } },
    { label: "Textos legales de tienda online (aviso legal, privacidad, cookies y condiciones de venta)", fee: { from: 350, unit: "once", startingAt: true } },
    { label: "Revisión de un contrato con proveedor, agencia o marketplace", fee: { from: 230, unit: "once", startingAt: true } },
    { label: "Reclamaciones y procedimientos", fee: null },
  ],
  "recuperacion-iva-extranjero": [
    { label: "Solicitud de devolución por país y periodo (modelo 360)", fee: { from: 180, unit: "each", startingAt: true } },
    { label: "Alternativa: a éxito", fee: null, note: "15 % de lo devuelto, mínimo 180 €" },
  ],
  "raee-aparatos-electricos": [
    { label: "Inscripción en el Registro de aparatos eléctricos (RII-AEE)", fee: { from: 240, unit: "once" } },
    { label: "Declaraciones periódicas", fee: { from: 180, unit: "each", startingAt: true } },
    { label: "Adhesión a un SCRAP", fee: null, note: "Contribución según categoría y kilos" },
  ],
  "pilas-baterias": [
    { label: "Inscripción como productor de pilas y baterías", fee: { from: 240, unit: "once" } },
    { label: "Declaraciones periódicas", fee: { from: 180, unit: "each", startingAt: true } },
    { label: "Adhesión a un SCRAP", fee: null, note: "Contribución según tipo y kilos" },
  ],
  "epr-textil": [
    { label: "Análisis y registro como productor textil", fee: { from: 240, unit: "once" } },
    { label: "Declaraciones periódicas", fee: { from: 180, unit: "each", startingAt: true } },
  ],
  "etiquetado-marcado-ce": [
    { label: "Revisión de etiquetado y marcado CE por línea de producto", fee: { from: 230, unit: "once", startingAt: true } },
    { label: "Expediente técnico y declaración UE de conformidad", fee: null },
  ],
  "importaciones-eori": [
    { label: "Alta en el EORI", fee: { from: 75, unit: "once" } },
    { label: "Revisión de una operación de importación (aranceles, IVA, IOSS)", fee: { from: 180, unit: "once", startingAt: true } },
  ],
  "productos-digitales-saas": [
    { label: "Alta en la ventanilla única OSS", fee: { from: 150, unit: "once" } },
    { label: "Declaración OSS trimestral (modelo 369)", fee: { from: 75, unit: "each", startingAt: true } },
    { label: "Condiciones de venta y suscripción para producto digital", fee: { from: 350, unit: "once", startingAt: true } },
  ],
  // Soluciones
  "regularizar-iva-ecommerce": [
    { label: "Diagnóstico de la situación de IVA", fee: { from: 230, unit: "once" } },
    { label: "Regularización (declaraciones complementarias, altas atrasadas)", fee: null },
  ],
  "cuenta-amazon-suspendida": [
    { label: "Análisis de la suspensión y plan de acción (POA)", fee: { from: 470, unit: "once", startingAt: true } },
    { label: "Recurso o reclamación posterior", fee: null },
  ],
  "fondos-retenidos-amazon": [
    { label: "Estudio y reclamación de fondos retenidos", fee: { from: 470, unit: "once", startingAt: true } },
  ],
  "registro-lucid-alemania": [
    { label: "Registro en LUCID y coordinación del sistema dual", fee: { from: 180, unit: "once" } },
    { label: "Comunicación anual de cantidades", fee: { from: 180, unit: "each", startingAt: true } },
  ],
  "inspeccion-fiscal-ecommerce": [
    { label: "Primera revisión del requerimiento o de la comprobación", fee: { from: 230, unit: "once" } },
    { label: "Defensa en el procedimiento", fee: null },
  ],
  "adaptar-tienda-online-normativa": [
    { label: "Auditoría legal de la tienda online", fee: { from: 470, unit: "once", startingAt: true } },
    { label: "Textos legales a medida", fee: { from: 350, unit: "once", startingAt: true } },
  ],
};

// Países con trámite de IVA propio: mismo criterio que «IVA internacional».
for (const c of ["alemania", "francia", "italia", "paises-bajos", "belgica", "polonia", "portugal"]) {
  pricesByEsSlug[c] ??= pricesByEsSlug["iva-internacional"]!;
}

// Marketplaces y canales: la cuota de asesoría fiscal ecommerce es la referencia.
for (const m of ["amazon-fba", "amazon-paneuropeo", "shopify", "tiktok-shop", "woocommerce", "miravia", "temu", "amazon-fbm", "etsy", "ebay", "dropshipping"]) {
  pricesByEsSlug[m] ??= pricesByEsSlug["asesoria-fiscal-ecommerce"]!.slice(0, 2);
}
