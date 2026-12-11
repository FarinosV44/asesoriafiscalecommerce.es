import { pending, S } from "./review";
import type { Input } from "./services";

/**
 * Artículos del 11/12/2026 (auditoría DinoRANK y Search Console del propietario). Palabras clave:
 * «registro productores envases» y variantes (≈150/mes entre todas) y «ventanilla única oss» (90 + 50).
 * La primera estaba en docs/EDITORIAL.md; la segunda es guía informativa y no compite con /servicios/oss-ioss/
 * (intención «modelo 369», comercial). Revisión pendiente del letrado; se indexa por D-039.
 */
const art = (p: Input & { article: NonNullable<Input["article"]> }) => ({ kind: "articulo", ...p }) as const;

const review = (jurisdiction: string, notes: string) => ({
  ...pending(jurisdiction, notes),
  updatedAt: "2026-12-11",
  nextReview: "2027-06-11",
});

const mitecoRpp = {
  label: "MITECO, Registro de Productores de Producto, sección envases",
  url: "https://www.miteco.gob.es/es/calidad-y-evaluacion-ambiental/temas/prevencion-y-gestion-residuos/prevencion-y-gestion-residuos/registro-productores-producto-seccion-envases.html",
};
const mitecoFaq = {
  label: "MITECO, preguntas frecuentes de la sección envases del Registro de Productores de Producto (PDF)",
  url: "https://www.miteco.gob.es/content/dam/miteco/es/calidad-y-evaluacion-ambiental/sgecocir/envases/registro-productores-de-producto/230915_FAQ_envases_def-2.pdf",
};
const mitecoRppGeneral = {
  label: "MITECO, Registro de Productores de Producto: número de registro",
  url: "https://www.miteco.gob.es/es/calidad-y-evaluacion-ambiental/temas/prevencion-y-gestion-residuos/prevencion-y-gestion-residuos.html",
};
const aeatOssGeneral = {
  label: "Agencia Tributaria, IVA y comercio electrónico: cuestiones generales de la ventanilla única",
  url: "https://sede.agenciatributaria.gob.es/Sede/iva/iva-comercio-electronico/cuestiones-generales.html",
};
const aeat369Union = {
  label: "Agencia Tributaria, modelo 369: régimen de la Unión",
  url: "https://sede.agenciatributaria.gob.es/Sede/iva/iva-comercio-electronico/presentacion-autoliquidaciones-periodicas-modelo-369/regimen-union.html",
};
const aeatRd424 = {
  label: "Agencia Tributaria, nota sobre el Real Decreto 424/2021 (comercio electrónico y ventanilla única, PDF)",
  url: "https://www3.agenciatributaria.gob.es/static_files/AEAT/Contenidos_Comunes/La_Agencia_Tributaria/Le_Interesa/2021/RD_424_2021.pdf",
};
const youreuropeOss = {
  label: "Tu Europa (Comisión Europea), ventanilla única del IVA",
  url: "https://europa.eu/youreurope/business/taxation/vat/one-stop-shop/index_es.htm",
};

export const dec11Articles = [
  art({
    slug: "registro-envases-espana-vendedores-online",
    navLabel: "Registro de envases en España para vendedores online",
    metaTitle: "Registro de productores de envases: guía para ecommerce",
    metaDescription:
      "Quién se inscribe en el Registro de Productores de Producto (envases), qué número da, qué se declara antes del 31 de marzo y qué pasa si vendes desde fuera.",
    eyebrow: "Envases y producto",
    h1: "Registro de productores de producto (envases) para tiendas online y vendedores de Amazon",
    intro:
      "Si vendes productos envasados a clientes en España, lo más probable es que tengas que estar inscrito en la sección de envases del Registro de Productores de Producto del Ministerio para la Transición Ecológica. Te dan un número que empieza por ENV, ese número va en tus facturas y cada año, antes del 31 de marzo, declaras los envases que pusiste en el mercado el año anterior. Si tu empresa está fuera de España, todo eso lo hace un representante autorizado establecido aquí.",
    highlights: [
      "Inscripción en la sección de envases del registro (art. 15 del RD 1055/2022)",
      "El número de registro tiene que figurar en las facturas",
      "Declaración anual antes del 31 de marzo del año siguiente",
      "Productor de fuera de España: representante autorizado (art. 17.2)",
    ],
    sections: [
      {
        h2: "Qué es el registro y de dónde sale la obligación",
        body: [
          "El Real Decreto 1055/2022, de envases y residuos de envases, creó una sección de envases dentro del Registro de Productores de Producto, el registro estatal que ya existía desde el Real Decreto 293/2018. Sirve para que el Ministerio sepa quién pone envases en el mercado español, cuántos y de qué materiales, y para controlar que cada uno paga la gestión de sus residuos.",
          "La obligación de inscribirse está en el artículo 15 del real decreto. La de informar cada año, en el artículo 16. La tramitación es electrónica, en la sede del Ministerio.",
        ],
        callout: {
          tone: "rule",
          title: "Artículo 15 del Real Decreto 1055/2022",
          text: "Los productores de producto, o los representantes autorizados en el supuesto del artículo 17.2, se inscriben en la sección de envases del Registro de Productores de Producto. Al inscribirse se les asigna un número de registro.",
        },
      },
      {
        h2: "Quién es el productor en una venta online",
        body: [
          "El real decreto define al productor de producto en su artículo 2 t). Para una tienda online la idea práctica es esta: productor es quien pone por primera vez en el mercado español un producto envasado, incluido el embalaje de envío. Si compras a un fabricante español que ya envasa y tú solo revendes con su caja, el productor de esa caja suele ser él. Si añades tu propia caja de envío, tus bolsas o tu relleno, de esos envases el productor eres tú.",
          "En marketplaces la pregunta se repite con Amazon FBA: aunque Amazon prepare el pedido, el producto y su envase los has puesto tú en el mercado. Amazon no te sustituye como productor.",
        ],
        bullets: [
          "Fabricas o envasas en España: eres productor de esos envases",
          "Importas productos envasados y los vendes en España: eres productor como primer operador en el mercado español",
          "Envías desde otro país directamente a consumidores en España: el Ministerio pide que designes un representante autorizado aquí",
          "Solo revendes con el envase del fabricante español: normalmente no eres productor de ese envase, pero sí de lo que añadas",
        ],
      },
      {
        h2: "El número de registro y las facturas",
        body: [
          "Al inscribirte, el registro te asigna un código que empieza por las tres letras de la sección en la que te has inscrito, ENV en el caso de los envases. Según el Ministerio, ese número es el que tiene que figurar en las facturas de los productos afectados por la responsabilidad ampliada del productor.",
          "Para un vendedor extranjero que actúa por medio de representante, las preguntas frecuentes del Ministerio indican que en las facturas debe aparecer el número de registro del productor extranjero, no el del representante.",
        ],
      },
      {
        h2: "La declaración anual de envases",
        body: [
          "Cada año hay que comunicar al Ministerio las cantidades de envases puestas en el mercado en el año anterior, por tipo y material. El plazo termina el 31 de marzo del año siguiente al que se declara. Es decir, los envases de 2026 se declaran antes del 31 de marzo de 2027.",
          "Para hacerla bien necesitas saber cuántas unidades vendiste en España y qué envases lleva cada una, con su peso. Es el punto donde más se atascan las tiendas: el dato no sale del panel de Amazon ni de Shopify y hay que construirlo por referencia.",
        ],
        callout: {
          tone: "deadline",
          title: "31 de marzo",
          text: "Fecha límite para declarar al Registro de Productores de Producto los envases puestos en el mercado español el año anterior (art. 16 del RD 1055/2022).",
        },
        cta: {
          text: "Si no sabes si tus envases están bien clasificados o quieres que preparemos la declaración:",
          label: "Servicio de registro y declaraciones de envases",
          href: "/servicios/epr-registro-envases/",
        },
      },
      {
        h2: "Si tu empresa está fuera de España",
        body: [
          "El artículo 17.2 del real decreto prevé que el productor establecido fuera de España actúe por medio de un representante autorizado. Según las preguntas frecuentes del Ministerio, ese representante es el que inscribe al productor en el registro y comunica la información anual.",
          "Desde el 12 de agosto de 2026 se aplica además, con carácter general, el Reglamento (UE) 2025/40 de envases, que también exige representante autorizado al productor que vende en un Estado miembro donde no está establecido. El real decreto español sigue en vigor en lo que no contradice al reglamento.",
        ],
        cta: {
          text: "PRAETORIA SL puede actuar como representante autorizado de envases en España, con mandato escrito:",
          label: "Representante autorizado EPR en España",
          href: "/servicios/representante-autorizado-epr/",
        },
      },
      {
        h2: "El registro no es lo único",
        body: [
          "Inscribirse y declarar es la parte informativa. Los envases domésticos, que son los que acaban en casa del consumidor, entran además en la responsabilidad ampliada del productor: hay que financiar su recogida y tratamiento, en la práctica adhiriéndose a un sistema colectivo o montando uno individual.",
          "Si tus envases son de plástico no reutilizable, revisa también el impuesto especial de la Ley 7/2022. Y si vendes en otros países, cada uno tiene su propio registro: LUCID en Alemania, el identificador único en Francia, CONAI en Italia.",
        ],
        cta: {
          text: "Para ver de un vistazo qué te toca en cada país:",
          label: "Evaluador EPR de envases por país",
          href: "/herramientas/evaluador-epr-envases/",
        },
      },
    ],
    provider: "mixto",
    faqs: [
      {
        q: "¿Tengo que inscribirme si vendo muy poco?",
        a: "El artículo 15 no fija un mínimo de ventas para la inscripción. Lo que cambia con el volumen son otras obligaciones y el detalle de la declaración. Si pones envases en el mercado español como productor, la inscripción toca.",
      },
      {
        q: "¿Amazon se encarga del registro de envases en España?",
        a: "No. El productor del producto y de su envase sigues siendo tú, aunque uses Logística de Amazon. El registro, el número en tus facturas y la declaración anual son tuyos.",
      },
      {
        q: "¿Qué formato tiene el número de registro?",
        a: "Empieza por las tres letras de la sección del registro en la que te inscribes. En envases, ENV, seguido del año y de un número.",
      },
      {
        q: "¿Cuándo hay que presentar la declaración anual de envases?",
        a: "Antes del 31 de marzo del año siguiente al que se refieren los datos. Los envases puestos en el mercado en 2026 se declaran antes del 31 de marzo de 2027.",
      },
      {
        q: "Mi empresa está en otro país de la UE y vendo online en España. ¿Qué tengo que hacer?",
        a: "Designar un representante autorizado establecido en España, que te inscribe en el registro y presenta la información anual. En tus facturas debe figurar tu número de registro.",
      },
    ],
    sources: [S.rdEnvases, mitecoRpp, mitecoFaq, mitecoRppGeneral, S.ppwr, S.ley7],
    related: ["/servicios/epr-registro-envases/", "/servicios/representante-autorizado-epr/", "/soluciones/registro-lucid-alemania/", "/blog/etiquetado-en-castellano/"],
    tools: ["evaluador-epr-envases", "evaluador-obligaciones-ecommerce"],
    quote: { services: ["epr"] },
    review: review(
      "España / UE",
      "Confirmar en el BOE: (1) definición del art. 2 t) RD 1055/2022 y su aplicación a ventas a distancia desde otro Estado; (2) art. 15 (inscripción y número en facturas) y art. 16 (información antes del 31 de marzo); (3) art. 17.2 (representante autorizado); (4) que no hay umbral mínimo para la inscripción; (5) relación con el Reglamento (UE) 2025/40 desde el 12/08/2026. Las frases sobre el número del productor extranjero en factura salen del PDF de preguntas frecuentes del MITECO (septiembre de 2023).",
    ),
    article: { publishedAt: "2026-12-11", category: "envases-producto", readingMinutes: 6, topics: ["/servicios/epr-registro-envases/", "/servicios/representante-autorizado-epr/"] },
  }),
  art({
    slug: "que-es-la-ventanilla-unica-oss",
    navLabel: "Qué es la ventanilla única del IVA (OSS)",
    metaTitle: "Ventanilla única OSS: qué es, cuándo se usa y cómo funciona",
    metaDescription:
      "La OSS del IVA explicada para tiendas online: regímenes, umbral de 10.000 €, alta con el 035, modelo 369 trimestral y lo que la ventanilla no cubre.",
    eyebrow: "Fiscalidad e IVA",
    h1: "Qué es la ventanilla única del IVA (OSS) y cuándo le conviene a una tienda online",
    intro:
      "La ventanilla única, o OSS por sus siglas en inglés, es un sistema opcional que te deja declarar y pagar en España, en una sola declaración trimestral, el IVA de otros países de la UE que cobras a consumidores finales de esos países. Sin ella tendrías que darte de alta en el IVA de cada país al que vendes por encima del umbral. Funciona desde el 1 de julio de 2021 y la declaración es el modelo 369.",
    highlights: [
      "Tres regímenes: de la Unión, exterior a la Unión y de importación (IOSS)",
      "Por encima de 10.000 € de ventas a distancia en la UE se aplica el IVA del país del cliente",
      "Alta con el modelo 035 y declaración trimestral con el 369",
      "No cubre el stock en almacenes de otros países ni las ventas a empresas",
    ],
    sections: [
      {
        h2: "Qué es la OSS en una frase",
        body: [
          "Es una ventanilla. No cambia el IVA que se paga, cambia dónde y cómo lo declaras. Si vendes a un particular de Francia por encima del umbral, la venta lleva IVA francés. Con la OSS ese IVA francés lo declaras en España, junto con el italiano, el alemán y el de cualquier otro Estado miembro, y la Agencia Tributaria lo reparte.",
          "La Agencia Tributaria la describe como un conjunto de regímenes opcionales. Es decir, nadie te obliga a usarla: lo obligatorio es aplicar el IVA correcto. La alternativa a la OSS es registrarte en el IVA de cada país.",
        ],
      },
      {
        h2: "Los tres regímenes",
        body: ["Según la Agencia Tributaria, la ventanilla agrupa tres regímenes especiales:"],
        table: {
          caption: "Regímenes de la ventanilla única del IVA",
          head: ["Régimen", "Para quién", "Qué operaciones", "Declaración"],
          rows: [
            ["De la Unión", "Empresas establecidas en la UE y, en algunos casos, no establecidas", "Ventas a distancia intracomunitarias de bienes, servicios a consumidores de otros Estados y ciertas entregas a través de plataformas", "Trimestral"],
            ["Exterior a la Unión", "Empresas no establecidas en la UE", "Servicios a consumidores de la UE", "Trimestral"],
            ["De importación (IOSS)", "Quien vende bienes importados", "Ventas a distancia de bienes importados en envíos de hasta 150 €, salvo impuestos especiales", "Mensual"],
          ],
        },
        cta: {
          text: "El régimen de importación tiene reglas propias y una guía aparte:",
          label: "Qué es el IOSS y cuándo conviene",
          href: "/blog/que-es-ioss/",
        },
      },
      {
        h2: "El umbral de 10.000 euros",
        body: [
          "Para una empresa establecida en un solo Estado miembro hay un umbral común en toda la UE de 10.000 euros al año. Se suman las ventas a distancia de bienes a consumidores de otros países de la UE y los servicios de telecomunicaciones, radiodifusión y electrónicos prestados a consumidores de otros países. No es por país: es el total.",
          "Mientras no superes esa cifra, puedes seguir cobrando IVA español en esas ventas. Desde la venta con la que la superas, se aplica el IVA del país del cliente. Y ahí entra la OSS como forma cómoda de declararlo.",
        ],
        callout: {
          tone: "note",
          title: "Por debajo del umbral también puedes usarla",
          text: "Si prefieres aplicar ya el IVA de destino, puedes optar por él y declararlo en la OSS aunque no llegues a 10.000 euros.",
        },
        cta: {
          text: "Cómo se calcula el umbral y qué pasa el día que lo superas:",
          label: "Umbral de 10.000 € en ventas a distancia",
          href: "/blog/umbral-10000-euros-ventas-a-distancia/",
        },
      },
      {
        h2: "Cómo se da de alta",
        body: [
          "Si tu sede está en España, el Estado miembro de identificación es España y el alta se pide con el modelo 035. En los regímenes de la Unión y exterior, el alta tiene efectos desde el primer día del trimestre siguiente a la solicitud.",
          "Hay una excepción útil. Según la nota de la Agencia Tributaria sobre el Real Decreto 424/2021, puedes empezar a aplicar el régimen desde la primera operación sin haber presentado antes el 035, siempre que lo presentes como tarde el día 10 del mes siguiente a esa operación.",
        ],
        bullets: [
          "Comprueba que tu empresa está establecida solo en España y que el umbral se ha superado o quieres optar",
          "Presenta el modelo 035 en la sede de la Agencia Tributaria",
          "Si ya has vendido por encima del umbral, presenta el 035 antes del día 10 del mes siguiente a la primera operación",
          "Configura tu tienda o marketplace para cobrar el tipo de IVA de cada país",
        ],
      },
      {
        h2: "El modelo 369: plazos y pago",
        body: [
          "En los regímenes de la Unión y exterior la declaración es trimestral. Se presenta dentro del mes siguiente al final del trimestre, hasta el último día. En el cuarto trimestre el plazo acaba el 31 de enero, sin la prórroga que tiene el 303. En el IOSS la declaración es mensual.",
          "En el 369 declaras, país por país, las bases y el IVA de cada tipo. Haces un solo pago a la Agencia Tributaria. Y el IVA soportado no se deduce en el 369: una empresa establecida en España lo sigue deduciendo en su modelo 303.",
        ],
        table: {
          caption: "Plazos del modelo 369 en los regímenes de la Unión y exterior",
          head: ["Trimestre", "Plazo"],
          rows: [
            ["Primero (enero a marzo)", "1 al 30 de abril"],
            ["Segundo (abril a junio)", "1 al 31 de julio"],
            ["Tercero (julio a septiembre)", "1 al 31 de octubre"],
            ["Cuarto (octubre a diciembre)", "1 al 31 de enero"],
          ],
        },
        cta: {
          text: "Todos los plazos de OSS, IOSS, 349 e Intrastat en un calendario:",
          label: "Calendario fiscal para vender en la UE",
          href: "/herramientas/calendario-fiscal-ecommerce/",
        },
      },
      {
        h2: "Lo que la OSS no cubre",
        body: [
          "Este es el error más caro. La ventanilla sirve para ventas a distancia a consumidores de otros países. No sirve para:",
        ],
        bullets: [
          "Ventas desde un almacén situado en otro país a clientes de ese mismo país, como las de Amazon FBA con stock en Alemania o Polonia: son ventas locales y necesitan alta en el IVA de ese país",
          "Los traslados de tu propio stock a un almacén de otro Estado miembro, que se declaran como operación intracomunitaria",
          "Las ventas a empresas con NIF-IVA de otro país, que van con inversión del sujeto pasivo y modelo 349",
          "El IVA soportado en otros países, que se recupera por el procedimiento de devolución a no establecidos",
        ],
        cta: {
          text: "Si tienes stock fuera de España o vendes a empresas de otros países, el alta en IVA de cada país es otra pieza:",
          label: "IVA internacional para ecommerce",
          href: "/servicios/iva-internacional/",
        },
      },
    ],
    provider: "directo",
    faqs: [
      {
        q: "¿Es obligatorio darse de alta en la OSS?",
        a: "No. La OSS es opcional. Lo obligatorio, por encima del umbral, es aplicar el IVA del país del cliente. Puedes declararlo en la OSS o registrarte en el IVA de cada país.",
      },
      {
        q: "¿El umbral de 10.000 euros es por país?",
        a: "No. Es la suma de todas tus ventas a distancia de bienes y de los servicios electrónicos a consumidores de otros países de la UE en el año.",
      },
      {
        q: "¿Cada cuánto se presenta el modelo 369?",
        a: "Cada trimestre en los regímenes de la Unión y exterior, dentro del mes siguiente al trimestre. En el IOSS, cada mes. El del cuarto trimestre se presenta hasta el 31 de enero.",
      },
      {
        q: "¿Puedo deducir IVA en el modelo 369?",
        a: "No. En el 369 solo declaras el IVA repercutido de otros países. El soportado se deduce en tu declaración nacional o se pide por el procedimiento de devolución.",
      },
      {
        q: "Vendo en Amazon con stock en varios países. ¿Me basta con la OSS?",
        a: "No. Las ventas desde un almacén de otro país a clientes de ese país son ventas locales y exigen alta en el IVA de ese país. La OSS solo cubre las ventas a distancia que salen de un país hacia consumidores de otro.",
      },
    ],
    sources: [aeatOssGeneral, aeat369Union, aeatRd424, youreuropeOss, S.ossPortal, S.ivaDirective, S.liva],
    related: ["/servicios/oss-ioss/", "/blog/umbral-10000-euros-ventas-a-distancia/", "/blog/que-es-ioss/", "/blog/stock-amazon-otros-paises-iva/"],
    tools: ["evaluador-oss-ioss", "calculadora-iva-paises-ue"],
    quote: { services: ["oss"] },
    review: review(
      "España / UE",
      "Confirmar: (1) umbral de 10.000 € y su composición (art. 73 LIVA, art. 59 quater Directiva 2006/112/CE) y la condición de estar establecido en un solo Estado miembro; (2) efectos del 035 (primer día del trimestre siguiente) y la excepción del día 10 (nota de la AEAT sobre el RD 424/2021); (3) plazo del 369 hasta el último día del mes siguiente, 31 de enero en el 4T sin prórroga; (4) que el IVA soportado no se deduce en el 369; (5) la lista de lo que no cubre la OSS.",
    ),
    article: { publishedAt: "2026-12-11", category: "fiscalidad", readingMinutes: 6, topics: ["/servicios/oss-ioss/"] },
  }),
];
