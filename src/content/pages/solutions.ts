import { pending, S } from "./review";
import type { Input } from "./services";

const sol = (p: Input) => ({ kind: "solucion", ...p }) as const;

export const solutions = [
  sol({
    slug: "cuenta-amazon-suspendida",
    navLabel: "Amazon ha suspendido mi cuenta",
    metaTitle: "Amazon ha suspendido mi cuenta de vendedor: qué hacer",
    metaDescription:
      "Abogados para recuperar cuentas de vendedor de Amazon suspendidas o desactivadas: plan de acción, recurso, derechos del Reglamento P2B y reclamación.",
    eyebrow: "Incidencia · Amazon",
    h1: "Amazon ha suspendido mi cuenta de vendedor: qué hacer ahora",
    intro:
      "Una cuenta desactivada no siempre está perdida. Lo que escribas en las próximas horas cuenta mucho. Antes de enviar otro plan de acción, déjanos ver la notificación.",
    highlights: [
      "Análisis de la notificación y del motivo real",
      "Plan de acción con causa raíz, medidas y prevención",
      "Reclamación interna con base en el Reglamento P2B",
      "Vía judicial si la plataforma no responde",
    ],
    sections: [
      {
        h2: "Lo primero, en este orden",
        body: ["Antes de responder a Amazon:"],
        bullets: [
          "Guarda la notificación completa y las de los últimos meses",
          "Descarga informes de ventas, pagos y salud de la cuenta",
          "No abras una segunda cuenta: suele agravar la situación",
          "No envíes un plan de acción genérico sacado de un foro",
        ],
      },
      {
        h2: "Tus derechos frente a la plataforma",
        body: [
          "El Reglamento (UE) 2019/1150 obliga a los servicios de intermediación a motivar por escrito la suspensión o terminación, a dar un preaviso de 30 días para terminar la relación (con excepciones) y a tener un sistema interno de reclamaciones. El Reglamento de Servicios Digitales exige además una exposición de motivos en las restricciones de contenido.",
          "Esas obligaciones dan argumentos para pedir explicaciones concretas, la reactivación o la liberación de fondos.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      {
        q: "¿Cuánto se tarda en recuperar una cuenta?",
        a: "Depende del motivo. Algunas se reactivan en días tras un buen plan de acción; otras requieren varias rondas o una reclamación formal. No podemos garantizar el resultado.",
      },
      {
        q: "¿Qué pasa con el dinero que tenía pendiente?",
        a: "Amazon suele retenerlo durante la suspensión. Si la cuenta se cierra definitivamente, se puede reclamar el saldo no vinculado a reembolsos o deudas.",
      },
    ],
    sources: [S.p2b, S.dsa],
    related: ["/soluciones/fondos-retenidos-amazon/", "/servicios/abogados-ecommerce/", "/marketplaces/amazon-fba/"],
    tools: [],
    quote: { services: ["marketplace", "legal"], channel: "amazon_fba" },
    review: pending("UE"),
  }),
  sol({
    slug: "fondos-retenidos-amazon",
    navLabel: "Amazon ha retenido mis fondos",
    metaTitle: "Amazon ha retenido mis fondos: cómo reclamar el dinero",
    metaDescription:
      "Qué hacer si Amazon retiene los pagos de tu cuenta de vendedor: motivos habituales, reclamación interna, requerimiento formal y opciones legales.",
    eyebrow: "Incidencia · Amazon",
    h1: "Amazon ha retenido mis fondos: cómo reclamar el dinero",
    intro:
      "La retención de saldo es una de las medidas que más daño hace a un vendedor. Hay retenciones por políticas de reserva, por verificación o por cierre de cuenta. Cada una se reclama de forma distinta.",
    highlights: [
      "Identificación del tipo de retención",
      "Reclamación interna documentada",
      "Requerimiento formal por abogado",
      "Acción judicial cuando procede",
    ],
    sections: [
      {
        h2: "Por qué retiene Amazon",
        body: [
          "Las causas más frecuentes son la verificación de identidad o de facturas, sospechas sobre el rendimiento de la cuenta, reclamaciones de clientes y el cierre definitivo de la cuenta. En este último caso, el contrato con Amazon prevé que el saldo se libere tras un periodo y una vez cubiertas las posibles devoluciones.",
        ],
      },
      {
        h2: "Cómo actuamos",
        body: [
          "Revisamos el estado de la cuenta y la comunicación recibida. Si la reclamación interna no avanza, enviamos un requerimiento formal citando el contrato y el Reglamento P2B. Si no hay respuesta, valoramos contigo la vía judicial.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      {
        q: "¿Amazon puede quedarse con mi dinero?",
        a: "Puede retenerlo para cubrir reembolsos, reclamaciones o deudas según sus condiciones. Fuera de esos casos, el saldo corresponde al vendedor.",
      },
      {
        q: "¿Dónde se reclama judicialmente?",
        a: "Depende de la cláusula de jurisdicción del contrato y de tu condición de profesional. Lo analizamos antes de recomendarte nada.",
      },
    ],
    sources: [S.p2b],
    related: ["/soluciones/cuenta-amazon-suspendida/", "/servicios/abogados-ecommerce/"],
    tools: [],
    quote: { services: ["marketplace", "legal"], channel: "amazon_fba" },
    review: pending("UE / España"),
  }),
  sol({
    slug: "registro-lucid-alemania",
    navLabel: "Necesito registrarme en LUCID",
    metaTitle: "Registro LUCID en Alemania: guía para vendedores online",
    metaDescription:
      "Cómo registrarte en LUCID (Verpackungsregister), contratar un sistema dual y declarar los envases para vender en Amazon.de o tu tienda online en Alemania.",
    eyebrow: "Trámite · Alemania",
    h1: "Registro en LUCID para vender en Alemania",
    intro:
      "Amazon te ha pedido el número LUCID o vas a empezar a vender en Alemania. El registro es gratuito, pero hay que hacerlo bien y combinarlo con un sistema dual y con declaraciones periódicas.",
    highlights: [
      "Registro en LUCID con los datos correctos",
      "Contratación del sistema dual",
      "Declaraciones de datos coherentes",
      "Número de registro para marketplaces",
    ],
    sections: [
      {
        h2: "Paso a paso",
        body: ["El proceso habitual es:"],
        bullets: [
          "Registro en LUCID con los datos de la empresa y las marcas",
          "Estimación de los kilos por material de los envases que enviarás",
          "Contrato con un sistema dual para envases de hogares",
          "Comunicación del contrato y de las cantidades en LUCID",
          "Declaraciones periódicas de cantidades reales",
        ],
      },
      {
        h2: "Errores frecuentes",
        body: [
          "Registrar solo la empresa y olvidar las marcas, declarar cifras distintas en LUCID y en el sistema dual o no incluir el material de relleno. Son errores que el registro detecta.",
        ],
      },
    ],
    provider: "mixto",
    faqs: [
      {
        q: "¿Puedes hacer el registro por mí?",
        a: "La ley alemana exige que el registro lo haga el propio productor. Te preparamos todo y te acompañamos en el proceso, y nos ocupamos del sistema dual y de las declaraciones.",
      },
      {
        q: "¿Y si uso cajas que me da Amazon?",
        a: "Si Amazon prepara y envía con su embalaje, la responsabilidad de ese embalaje puede variar. Tu propio envase de producto sigue siendo tuyo.",
      },
    ],
    sources: [S.lucid],
    related: ["/blog/requisitos-vender-amazon-alemania/", "/paises/alemania/", "/servicios/epr-registro-envases/"],
    tools: ["evaluador-epr-envases"],
    quote: { services: ["epr"], markets: ["DE"] },
    review: pending("Alemania"),
  }),
  sol({
    slug: "inspeccion-fiscal-ecommerce",
    navLabel: "Tengo una inspección o requerimiento",
    metaTitle: "Inspección fiscal o requerimiento a una tienda online",
    metaDescription:
      "Abogados y asesores para requerimientos, comprobaciones e inspecciones de Hacienda a vendedores online: datos DAC7, Amazon, IVA y regularizaciones.",
    eyebrow: "Incidencia · Hacienda",
    h1: "He recibido un requerimiento o una inspección de Hacienda por mi tienda online",
    intro:
      "Desde que las plataformas informan a Hacienda de las ventas de sus vendedores (DAC7), los requerimientos a ecommerce han aumentado. Lo importante es contestar en plazo y con los datos cuadrados.",
    highlights: [
      "Análisis del requerimiento y del plazo",
      "Conciliación de ventas de plataformas con lo declarado",
      "Contestación técnica y aportación documental",
      "Recursos y reclamaciones",
    ],
    sections: [
      {
        h2: "DAC7 y por qué Hacienda tiene tus datos",
        body: [
          "La Directiva (UE) 2021/514 obliga a las plataformas a informar de los vendedores que superan ciertos umbrales: ingresos, número de operaciones y cuentas bancarias. Hacienda cruza esos datos con tus declaraciones.",
        ],
      },
      {
        h2: "Cómo te ayudamos",
        body: [
          "Revisamos qué pide exactamente el requerimiento, reconstruimos tus ventas con los informes de cada plataforma y preparamos la contestación. Si hay diferencias, valoramos si conviene regularizar y cómo reducir recargos y sanciones.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      {
        q: "¿Qué pasa si no contesto al requerimiento?",
        a: "No atender un requerimiento puede constituir infracción y la Administración puede regularizar con la información de que disponga. Contesta siempre en plazo o pide ampliación.",
      },
      {
        q: "¿Puedo regularizar antes de que me inspeccionen?",
        a: "Sí. Una regularización voluntaria antes de cualquier requerimiento conlleva recargos, pero evita las sanciones en la mayoría de los casos.",
      },
    ],
    sources: [S.lgt, S.dac7],
    related: ["/servicios/asesoria-fiscal-ecommerce/", "/servicios/iva-internacional/"],
    tools: [],
    quote: { services: ["tax", "legal"], markets: ["ES"] },
    review: pending("España"),
  }),
  sol({
    slug: "adaptar-tienda-online-normativa",
    navLabel: "Adaptar mi tienda online a la normativa",
    metaTitle: "Adaptar tu tienda online a la normativa: checklist legal",
    metaDescription:
      "Qué necesita una tienda online en España para cumplir: aviso legal, condiciones, desistimiento, garantías, privacidad, cookies, facturación, envases y GPSR.",
    eyebrow: "Puesta al día",
    h1: "Adaptar tu tienda online a la normativa española y europea",
    intro:
      "Una tienda online tiene que cumplir normativa de comercio electrónico, consumo, protección de datos, IVA, envases y seguridad de productos. Hacemos una revisión completa y te entregamos los textos y la lista de tareas.",
    highlights: [
      "Revisión jurídica de la web y del proceso de compra",
      "Textos legales redactados a medida",
      "Revisión de cookies y apps de terceros",
      "Plan de cumplimiento fiscal y regulatorio",
    ],
    sections: [
      {
        h2: "Qué revisamos",
        body: ["La revisión cubre, como mínimo:"],
        bullets: [
          "Información obligatoria de la LSSI y del prestador",
          "Proceso de compra, botón de pago e información precontractual",
          "Desistimiento, garantías y devoluciones",
          "Privacidad, cookies y formularios",
          "Facturación e IVA según dónde vendes",
          "Envases, GPSR y etiquetado de los productos",
        ],
      },
      {
        h2: "Qué te entregamos",
        body: [
          "Un informe con lo que está bien, lo que falta y la prioridad de cada punto, más los textos legales listos para publicar. Si quieres, te acompañamos en la implementación técnica con Praetoria Tecnológica.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      {
        q: "¿Cuánto tarda la revisión?",
        a: "Depende del tamaño de la tienda y de los mercados. Te damos plazo y precio cerrado en el presupuesto.",
      },
      {
        q: "¿Me sirve si vendo solo en marketplaces?",
        a: "En parte. Los textos de venta los pone el marketplace, pero el IVA, los envases y la seguridad de producto siguen siendo tuyos.",
      },
    ],
    sources: [S.lssi, S.trlgdcu, S.rgpd, S.gpsr],
    related: ["/servicios/abogados-ecommerce/", "/marketplaces/shopify/", "/servicios/gpsr-seguridad-productos/"],
    tools: ["auditoria-juridica-tienda-online"],
    quote: { services: ["legal"] },
    review: pending("España / UE"),
  }),
];
