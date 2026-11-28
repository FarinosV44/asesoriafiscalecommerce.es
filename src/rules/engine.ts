/**
 * Reglas de las herramientas gratuitas. Separadas de la interfaz y versionadas:
 * cualquier cambio de criterio sube RULES_VERSION y se anota en docs/LEGAL-REVIEW.md.
 *
 * Las reglas dan una orientación. No sustituyen el análisis de un profesional y
 * su estado de revisión jurídica es "pending" hasta que Praetoria Abogados las apruebe.
 */
import { EU_MARKETS, labelOf, markets, type EstablishmentCode, type MarketCode } from "@/content/catalog";

export const RULES_VERSION = "2026.11-r2";
export const RULES_REVIEW_STATUS: "pending" | "approved" = "pending";

export type Level = "identified" | "possible" | "not_applicable" | "review";
export type Area = "fiscal" | "epr" | "producto" | "juridico";

export type Finding = {
  id: string;
  area: Area;
  level: Level;
  title: string;
  detail: string;
  /** Código de servicio del catálogo para precargar el presupuesto. */
  service?: string;
  link?: string;
};

export const levelLabel: Record<Level, string> = {
  identified: "Obligación identificada",
  possible: "Posible obligación",
  review: "Requiere revisión profesional",
  not_applicable: "No aplicable con tus respuestas",
};

export const areaLabel: Record<Area, string> = {
  fiscal: "Fiscalidad e IVA",
  epr: "EPR y medio ambiente",
  producto: "Seguridad de productos",
  juridico: "Jurídico y consumo",
};

export const productTypes = [
  { code: "general", label: "Productos físicos en general" },
  { code: "electronics", label: "Aparatos eléctricos o electrónicos" },
  { code: "batteries", label: "Pilas o baterías (también incorporadas)" },
  { code: "textiles", label: "Ropa, calzado o textil del hogar" },
  { code: "toys", label: "Juguetes o productos infantiles" },
  { code: "cosmetics", label: "Cosmética o cuidado personal" },
  { code: "food", label: "Alimentación o complementos" },
  { code: "digital", label: "Solo productos o servicios digitales" },
] as const;

export type ProductType = (typeof productTypes)[number]["code"];

export type Answers = {
  establishment: EstablishmentCode;
  markets: MarketCode[];
  stockMarkets: MarketCode[];
  channels: string[];
  crossBorderB2C: "none" | "lt10k" | "gt10k" | "unknown";
  importsLowValue: boolean;
  products: ProductType[];
  ownBrand: boolean;
  manufacturerOutsideEU: boolean;
  /** Programa logístico de Amazon (solo evaluador Amazon FBA). */
  amazonProgram?: "local" | "efn" | "paneu" | "multi";
};

export const emptyAnswers: Answers = {
  establishment: "ES",
  markets: ["ES"],
  stockMarkets: ["ES"],
  channels: [],
  crossBorderB2C: "unknown",
  importsLowValue: false,
  products: ["general"],
  ownBrand: false,
  manufacturerOutsideEU: false,
};

const name = (c: MarketCode) => labelOf(markets, c);
const isEU = (c: MarketCode) => EU_MARKETS.includes(c);
const OWN_SHOP = ["shopify", "woocommerce"];
const MARKETPLACES = ["amazon_fba", "amazon_paneu", "amazon_fbm", "tiktok", "miravia", "etsy_ebay"];

function homeMarket(a: Answers): MarketCode | null {
  return a.establishment === "ES" ? "ES" : null;
}

export function evaluateFiscal(a: Answers): Finding[] {
  const out: Finding[] = [];
  const home = homeMarket(a);
  const euEstablished = a.establishment === "ES" || a.establishment === "EU";
  const foreignEU = a.markets.filter((m) => isEU(m) && m !== home);

  if (a.establishment === "ES") {
    out.push({
      id: "vat-es",
      area: "fiscal",
      level: "identified",
      title: "IVA español de tus ventas en España",
      detail: "Declaraciones de IVA (modelos 303 y 390) con las ventas online bien clasificadas por tipo de operación.",
      service: "tax",
      link: "/servicios/asesoria-fiscal-ecommerce/",
    });
  }

  for (const m of a.stockMarkets) {
    if (m === home || m === "NON_EU") continue;
    if (m === "GB") {
      out.push({
        id: "vat-gb",
        area: "fiscal",
        level: "identified",
        title: "Registro de IVA en Reino Unido",
        detail: "Con stock en Reino Unido necesitas registro en HMRC, sin umbral mínimo para empresas no establecidas.",
        service: "vat",
        link: "/paises/reino-unido/",
      });
      continue;
    }
    if (m === "OTHER_EU") {
      out.push({
        id: "vat-other",
        area: "fiscal",
        level: "review",
        title: "Registro de IVA en otros países con stock",
        detail: "Indicaste stock en otros países de la UE. Cada uno exige registro local; hay que concretar cuáles.",
        service: "vat",
        link: "/servicios/iva-internacional/",
      });
      continue;
    }
    out.push({
      id: `vat-${m}`,
      area: "fiscal",
      level: "identified",
      title: `Registro de IVA en ${name(m)}`,
      detail: `Las ventas desde un almacén en ${name(m)} tributan allí. La ventanilla única (OSS) no cubre este caso.`,
      service: "vat",
      link: m === "DE" ? "/paises/alemania/" : m === "FR" ? "/paises/francia/" : m === "IT" ? "/paises/italia/" : "/servicios/iva-internacional/",
    });
  }

  const euStock = a.stockMarkets.filter(isEU);
  if (euEstablished && euStock.some((m) => m !== home) && (home ? true : euStock.length > 1)) {
    out.push({
      id: "stock-transfers",
      area: "fiscal",
      level: "identified",
      title: "Declaración de transferencias de stock entre países",
      detail:
        "Mover tu propia mercancía a un almacén de otro Estado es una operación asimilada a entrega intracomunitaria. Se declara en origen (en España, modelo 349) y como adquisición en destino.",
      service: "vat",
      link: "/servicios/iva-internacional/",
    });
  }

  if (euEstablished && foreignEU.length > 0) {
    if (a.crossBorderB2C === "gt10k") {
      out.push({
        id: "oss",
        area: "fiscal",
        level: "identified",
        title: "IVA del país del cliente y ventanilla única (OSS)",
        detail:
          "Superas el umbral de 10.000 € de ventas a distancia en la UE. Debes aplicar el IVA del país de destino; la OSS permite declararlo desde tu país en una declaración trimestral.",
        service: "oss",
        link: "/servicios/oss-ioss/",
      });
    } else if (a.crossBorderB2C === "lt10k") {
      out.push({
        id: "oss",
        area: "fiscal",
        level: "possible",
        title: "Vigilar el umbral de 10.000 € de ventas a distancia",
        detail:
          "Por debajo del umbral tributas con el IVA de tu país. El umbral se calcula con el año en curso y el anterior; cuando lo superes, la siguiente venta ya tributa en destino.",
        service: "oss",
        link: "/servicios/oss-ioss/",
      });
    } else if (a.crossBorderB2C === "unknown") {
      out.push({
        id: "oss",
        area: "fiscal",
        level: "review",
        title: "Determinar si superas el umbral de la OSS",
        detail: "Hay que sumar tus ventas a consumidores de otros países de la UE del año en curso y del anterior.",
        service: "oss",
        link: "/servicios/oss-ioss/",
      });
    }
  }

  if (!euEstablished && a.markets.some(isEU)) {
    out.push({
      id: "non-eu-seller",
      area: "fiscal",
      level: "review",
      title: "Vendedor no establecido en la UE",
      detail:
        "Cuando una empresa de fuera de la UE vende a través de un marketplace, en muchos casos es la plataforma quien liquida el IVA. En tienda propia o con stock en la UE necesitarás registros, OSS de no Unión o IOSS y, a menudo, representante fiscal.",
      service: "rep",
      link: "/servicios/representacion-fiscal/",
    });
    if (a.stockMarkets.includes("ES") || a.markets.includes("ES")) {
      out.push({
        id: "rep-es",
        area: "fiscal",
        level: "possible",
        title: "Representante fiscal en España",
        detail: "La Ley del IVA exige representante a muchas empresas de fuera de la UE con obligaciones en España.",
        service: "rep",
        link: "/servicios/representacion-fiscal/",
      });
    }
  }

  if (a.importsLowValue) {
    out.push({
      id: "ioss",
      area: "fiscal",
      level: euEstablished ? "possible" : "identified",
      title: "Importaciones de bajo valor: IOSS",
      detail: euEstablished
        ? "Para envíos desde fuera de la UE de hasta 150 € puedes usar el IOSS y cobrar el IVA en la venta."
        : "Para envíos de hasta 150 € el IOSS evita que el cliente pague a la llegada. Si estás fuera de la UE, normalmente necesitas un intermediario establecido en la Unión.",
      service: "oss",
      link: "/servicios/oss-ioss/",
    });
  }

  if (a.markets.includes("GB")) {
    out.push({
      id: "eori",
      area: "fiscal",
      level: "identified",
      title: "Aduanas con Reino Unido (EORI)",
      detail: "Cada envío a Reino Unido es una exportación. Necesitas EORI y definir quién importa y paga el IVA de importación.",
      service: "vat",
      link: "/paises/reino-unido/",
    });
  }

  if (a.channels.some((c) => MARKETPLACES.includes(c))) {
    out.push({
      id: "dac7",
      area: "fiscal",
      level: "identified",
      title: "Tus ventas en marketplaces se comunican a Hacienda (DAC7)",
      detail: "Las plataformas informan de tus ingresos y operaciones. Lo que declares debe cuadrar con esa información.",
      service: "tax",
      link: "/soluciones/inspeccion-fiscal-ecommerce/",
    });
  }

  if (a.channels.includes("amazon_paneu")) {
    out.push({
      id: "paneu",
      area: "fiscal",
      level: "identified",
      title: "Pan-European FBA exige registros en los países de almacenamiento",
      detail: "Amazon puede almacenar tu stock en varios países. Necesitas número de IVA en cada uno antes de activar el programa.",
      service: "vat",
      link: "/marketplaces/amazon-paneuropeo/",
    });
  }

  return out;
}

export function evaluateEPR(a: Answers): Finding[] {
  const out: Finding[] = [];
  const physical = a.products.some((p) => p !== "digital");
  if (!physical) {
    out.push({
      id: "epr-na",
      area: "epr",
      level: "not_applicable",
      title: "Envases y EPR",
      detail: "Si solo vendes productos digitales no pones envases en el mercado.",
    });
    return out;
  }

  for (const m of a.markets) {
    if (m === "ES")
      out.push({
        id: "pack-es",
        area: "epr",
        level: "identified",
        title: "Registro de envases en España",
        detail: "Inscripción en la sección de envases del Registro de Productores de Producto y declaración anual (Real Decreto 1055/2022).",
        service: "epr",
        link: "/servicios/epr-registro-envases/",
      });
    else if (m === "DE")
      out.push({
        id: "pack-de",
        area: "epr",
        level: "identified",
        title: "LUCID y sistema dual en Alemania",
        detail: "Registro en LUCID antes de vender y contrato con un sistema dual para envases que llegan a hogares.",
        service: "epr",
        link: "/soluciones/registro-lucid-alemania/",
      });
    else if (m === "FR")
      out.push({
        id: "pack-fr",
        area: "epr",
        level: "identified",
        title: "Identificador único (IDU) de envases en Francia",
        detail: "Adhesión a un eco-organismo y obtención del IDU, que debe constar en tus condiciones de venta.",
        service: "epr",
        link: "/paises/francia/",
      });
    else if (m === "IT")
      out.push({
        id: "pack-it",
        area: "epr",
        level: "possible",
        title: "Envases en Italia",
        detail: "Etiquetado ambiental de envases y gestión a través de CONAI, según tu posición en la cadena.",
        service: "epr",
        link: "/paises/italia/",
      });
    else if (m === "NL")
      out.push({
        id: "pack-nl",
        area: "epr",
        level: "possible",
        title: "Envases en Países Bajos",
        detail: "Declaración ante Afvalfonds Verpakkingen si superas los umbrales.",
        service: "epr",
        link: "/paises/paises-bajos/",
      });
    else if (m !== "NON_EU" && m !== "GB")
      out.push({
        id: `pack-${m}`,
        area: "epr",
        level: "review",
        title: `Envases en ${name(m)}`,
        detail: "Casi todos los Estados de la UE tienen EPR de envases. Hay que revisar el régimen concreto.",
        service: "epr",
        link: "/servicios/epr-registro-envases/",
      });
    else if (m === "GB")
      out.push({
        id: "pack-gb",
        area: "epr",
        level: "review",
        title: "Envases en Reino Unido",
        detail: "Reino Unido tiene su propio sistema de responsabilidad del productor de envases, con umbrales.",
        service: "epr",
      });
  }

  const home = homeMarket(a);
  if (a.markets.some((m) => isEU(m) && m !== home && m !== "OTHER_EU") && a.establishment !== "NONE") {
    out.push({
      id: "ppwr-ar",
      area: "epr",
      level: "possible",
      title: "Representante autorizado para envases (Reglamento 2025/40)",
      detail:
        "El reglamento europeo de envases, aplicable con carácter general desde el 12 de agosto de 2026, exige designar representante autorizado en los Estados donde vendes sin estar establecido. Hay que confirmar fechas y alcance por país.",
      service: "epr",
      link: "/servicios/epr-registro-envases/",
    });
  }

  if (a.products.includes("electronics"))
    out.push({
      id: "weee",
      area: "epr",
      level: "identified",
      title: "Aparatos eléctricos y electrónicos (RAEE)",
      detail: "Registro como productor de aparatos y financiación de su gestión en cada país donde vendes a consumidores.",
      service: "epr",
      link: "/servicios/epr-registro-envases/",
    });
  if (a.products.includes("batteries"))
    out.push({
      id: "batt",
      area: "epr",
      level: "identified",
      title: "Pilas y baterías",
      detail: "Registro de productores de pilas y adhesión a un sistema de gestión en cada país, también para baterías incorporadas a aparatos.",
      service: "epr",
      link: "/servicios/epr-registro-envases/",
    });
  if (a.products.includes("textiles"))
    out.push({
      id: "textile",
      area: "epr",
      level: a.markets.includes("FR") ? "identified" : "review",
      title: "Textiles y calzado",
      detail: a.markets.includes("FR")
        ? "Francia tiene REP de textiles con su propio IDU. En otros países la EPR textil se está implantando y hay que revisarla."
        : "La EPR textil se está implantando en varios países de la UE. Hay que revisar los mercados donde vendes.",
      service: "epr",
    });
  return out;
}

export function evaluateProduct(a: Answers): Finding[] {
  const out: Finding[] = [];
  const physical = a.products.some((p) => p !== "digital");
  const sellsEU = a.markets.some(isEU);
  if (!physical || !sellsEU) {
    out.push({
      id: "gpsr-na",
      area: "producto",
      level: "not_applicable",
      title: "Seguridad general de los productos (GPSR)",
      detail: "El GPSR se aplica a productos de consumo físicos comercializados en la UE.",
    });
    return out;
  }
  out.push({
    id: "gpsr-listing",
    area: "producto",
    level: "identified",
    title: "Información de seguridad en tus fichas de producto (GPSR)",
    detail: "Fabricante, persona responsable en la UE, identificación del producto y advertencias, visibles en la oferta en línea.",
    service: "gpsr",
    link: "/servicios/gpsr-seguridad-productos/",
  });
  if (a.manufacturerOutsideEU)
    out.push({
      id: "gpsr-operator",
      area: "producto",
      level: "identified",
      title: "Operador económico responsable en la UE",
      detail: "Si el fabricante está fuera de la UE, el producto necesita un operador establecido en la Unión cuyos datos consten en el producto o su envase.",
      service: "gpsr",
      link: "/servicios/gpsr-seguridad-productos/",
    });
  if (a.ownBrand)
    out.push({
      id: "gpsr-manufacturer",
      area: "producto",
      level: "identified",
      title: "Vendes con tu marca: eres fabricante a efectos legales",
      detail: "Quien pone su nombre o marca en el producto asume las obligaciones del fabricante: evaluación de riesgos y documentación técnica.",
      service: "gpsr",
      link: "/servicios/gpsr-seguridad-productos/",
    });
  if (a.products.includes("electronics"))
    out.push({
      id: "ce-elec",
      area: "producto",
      level: "possible",
      title: "Marcado CE de aparatos eléctricos",
      detail: "Según el producto, baja tensión, compatibilidad electromagnética, equipos radioeléctricos o sustancias peligrosas.",
      service: "gpsr",
    });
  if (a.products.includes("toys"))
    out.push({
      id: "toys",
      area: "producto",
      level: "identified",
      title: "Normativa específica de juguetes",
      detail: "Los juguetes tienen requisitos propios de seguridad, marcado CE, advertencias y documentación.",
      service: "gpsr",
    });
  if (a.products.includes("cosmetics"))
    out.push({
      id: "cosm",
      area: "producto",
      level: "identified",
      title: "Cosméticos: persona responsable y notificación",
      detail: "El Reglamento (CE) 1223/2009 exige persona responsable en la UE, expediente de información y notificación en el portal CPNP antes de comercializar.",
      service: "gpsr",
    });
  if (a.products.includes("food"))
    out.push({
      id: "food",
      area: "producto",
      level: "review",
      title: "Alimentación y complementos",
      detail: "Etiquetado alimentario, registros sanitarios y notificación de complementos. Requiere un análisis específico.",
      service: "gpsr",
    });
  return out;
}

export function evaluateLegal(a: Answers): Finding[] {
  const ownShop = a.channels.some((c) => OWN_SHOP.includes(c));
  return [
    ownShop
      ? {
          id: "legal-shop",
          area: "juridico",
          level: "identified",
          title: "Textos legales de tu tienda online",
          detail: "Aviso legal (LSSI), condiciones de compra, desistimiento, garantías, privacidad (RGPD) y cookies adaptados a los países donde vendes.",
          service: "legal",
          link: "/soluciones/adaptar-tienda-online-normativa/",
        }
      : {
          id: "legal-shop",
          area: "juridico",
          level: "not_applicable",
          title: "Textos legales de tienda propia",
          detail: "No indicaste tienda propia. En marketplaces los textos de venta los pone la plataforma, aunque respondes de las garantías.",
        },
  ];
}

export const amazonPrograms = [
  { code: "local", label: "FBA en un solo país, vendo solo en ese marketplace" },
  { code: "efn", label: "Red Europea de Logística (EFN): stock en un país, envíos a otros" },
  { code: "paneu", label: "Pan-European FBA: Amazon reparte mi stock" },
  { code: "multi", label: "Envío yo stock a almacenes de varios países (MCI)" },
] as const;

/** Países de almacenamiento habituales de Pan-European FBA. Lista sujeta a cambios de Amazon. */
export const PANEU_STORAGE: MarketCode[] = ["DE", "FR", "IT", "ES", "PL"];

export function evaluateAmazon(a: Answers): Finding[] {
  const program = a.amazonProgram ?? "local";
  const home = homeMarket(a);
  let stock: MarketCode[] = a.stockMarkets;
  const extra: Finding[] = [];
  if (program === "local" || program === "efn") stock = a.stockMarkets.length ? a.stockMarkets.slice(0, 1) : home ? [home] : [];
  if (program === "efn") {
    extra.push({
      id: "efn",
      area: "fiscal",
      level: "identified",
      title: "Red Europea de Logística: ventas a distancia desde tu almacén",
      detail: "Con EFN el stock no sale de tu país y las ventas a otros mercados son ventas a distancia: cuentan para el umbral de 10.000 € y, superado, van a la OSS. Amazon cobra una tarifa por envío transfronterizo.",
      service: "oss",
      link: "/marketplaces/amazon-fba/",
    });
  }
  if (program === "paneu") {
    stock = Array.from(new Set([...a.stockMarkets, ...PANEU_STORAGE]));
    extra.push({
      id: "paneu-storage",
      area: "fiscal",
      level: "possible",
      title: "Pan-European FBA: Amazon puede almacenar en Alemania, Francia, Italia, España y Polonia",
      detail: "Amazon exige número de IVA en los países de almacenamiento antes de activar el programa (puede permitir excluir algunos). Comprueba la lista vigente en Seller Central.",
      service: "vat",
      link: "/marketplaces/amazon-paneuropeo/",
    });
  }
  const channels = Array.from(new Set([...a.channels, program === "paneu" ? "amazon_paneu" : "amazon_fba"]));
  const fiscal = evaluateFiscal({ ...a, stockMarkets: stock, channels, crossBorderB2C: program === "local" ? "none" : a.crossBorderB2C });
  return [...extra, ...fiscal, ...evaluateEPR(a), ...evaluateProduct(a)];
}

export type ExpansionRow = {
  market: MarketCode;
  name: string;
  setup: string[];
  recurring: { label: string; perYear: [number, number] }[];
};

/**
 * Calculadora de expansión: volumen de altas y declaraciones por país. Los importes salen de
 * src/content/tariffs.ts y solo se muestran cuando el despacho rellena esa tabla.
 */
export function expansionPlan(a: Answers): { rows: ExpansionRow[]; oss: boolean } {
  const home = homeMarket(a);
  const physical = a.products.some((p) => p !== "digital");
  const target = Array.from(new Set([...a.markets, ...a.stockMarkets])).filter((m) => m !== "NON_EU" && m !== "OTHER_EU");
  const rows: ExpansionRow[] = [];
  for (const m of target) {
    const setup: string[] = [];
    const recurring: ExpansionRow["recurring"] = [];
    const hasStock = a.stockMarkets.includes(m) && m !== home;
    if (hasStock) {
      setup.push(m === "GB" ? "Registro de IVA en HMRC" : "Alta de IVA");
      recurring.push({ label: "Declaraciones de IVA (mensuales o trimestrales)", perYear: [4, 12] });
      if (m !== "GB") recurring.push({ label: "Resumen o declaración anual de IVA", perYear: [1, 1] });
    }
    if (physical && m !== home) {
      if (m === "DE") setup.push("LUCID y contrato con sistema dual");
      else if (m === "FR") setup.push("Adhesión a eco-organismo e IDU de envases");
      else setup.push("Registro EPR de envases (según país)");
      recurring.push({ label: "Declaración de envases", perYear: [1, 4] });
    }
    if (m === "GB") setup.push("EORI británico y operativa aduanera");
    if (setup.length || recurring.length) rows.push({ market: m, name: name(m), setup, recurring });
  }
  const foreignEU = a.markets.some((m) => isEU(m) && m !== home);
  return { rows, oss: foreignEU && a.crossBorderB2C === "gt10k" };
}

export function evaluateAll(a: Answers): Finding[] {
  return [...evaluateFiscal(a), ...evaluateEPR(a), ...evaluateProduct(a), ...evaluateLegal(a)];
}

/** Auditoría jurídica básica: cada respuesta "no" o "no lo sé" genera un punto a revisar. */
export const auditQuestions = [
  { id: "lssi", q: "¿La web muestra razón social, NIF, domicilio, correo y datos registrales?", detail: "Información general obligatoria del artículo 10 de la LSSI." },
  { id: "precontract", q: "¿Antes de pagar se informa del precio total, gastos de envío y plazo de entrega?", detail: "Información precontractual de la Ley General de Consumidores." },
  { id: "button", q: "¿El botón final indica claramente que el pedido implica obligación de pago?", detail: "Por ejemplo, «Pedido con obligación de pago» o «Pagar ahora»." },
  { id: "withdrawal", q: "¿Informas del derecho de desistimiento de 14 días y das el formulario de desistimiento?", detail: "Su omisión amplía el plazo de desistimiento hasta doce meses." },
  { id: "warranty", q: "¿Tus condiciones recogen la garantía legal de tres años para bienes nuevos?", detail: "Plazo vigente para bienes vendidos a consumidores desde 2022." },
  { id: "privacy", q: "¿Tienes política de privacidad con base jurídica, plazos y derechos?", detail: "Artículos 13 y 14 del RGPD." },
  { id: "cookies", q: "¿El banner de cookies permite rechazar tan fácilmente como aceptar?", detail: "Criterio de la guía de cookies de la AEPD." },
  { id: "newsletter", q: "¿El consentimiento para comunicaciones comerciales es separado y no viene marcado?", detail: "Artículo 21 de la LSSI." },
  { id: "invoice", q: "¿Emites factura completa o simplificada por cada venta?", detail: "Reglamento de facturación." },
  { id: "products", q: "¿Tus fichas de producto incluyen fabricante, responsable en la UE y advertencias?", detail: "Artículo 19 del Reglamento (UE) 2023/988 (GPSR)." },
] as const;

export type AuditAnswer = "yes" | "no" | "unknown";

export function evaluateAudit(answers: Record<string, AuditAnswer | undefined>): Finding[] {
  return auditQuestions.map((item) => {
    const v = answers[item.id];
    return {
      id: `audit-${item.id}`,
      area: "juridico",
      level: v === "yes" ? "not_applicable" : v === "no" ? "identified" : "review",
      title: item.q.replace(/^¿|\?$/g, ""),
      detail: v === "yes" ? "Indicas que lo cumples. Conviene revisarlo en una auditoría completa." : item.detail,
      service: item.id === "products" ? "gpsr" : "legal",
      link: "/soluciones/adaptar-tienda-online-normativa/",
    } satisfies Finding;
  });
}
