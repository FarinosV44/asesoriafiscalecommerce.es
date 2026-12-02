import { pending, S } from "./review";
import type { Input } from "./services";

/**
 * Canales que faltaban en #13: Amazon FBM, Etsy, eBay, dropshipping y productos digitales o SaaS.
 * Borradores con revisión pendiente; se indexan por D-039.
 */
const mk = (p: Input) => ({ kind: "marketplace", ...p }) as const;
const day = "2026-11-30";
const draft = (j: string, notes: string) => ({ ...pending(j, notes), updatedAt: day });

const implementingReg = { label: "Reglamento de Ejecución (UE) 282/2011 del IVA (EUR-Lex)", url: "https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:32011R0282" };
const vies = { label: "Comisión Europea, comprobación de números de IVA (VIES)", url: "https://ec.europa.eu/taxation_customs/vies/" };
const etsyFees = { label: "Etsy, tarifas y pagos", url: "https://www.etsy.com/legal/fees/" };
const ebayEs = { label: "eBay, vender en eBay.es", url: "https://www.ebay.es/sl/sell" };
const customsCode = { label: "Reglamento (UE) 952/2013, código aduanero de la Unión (EUR-Lex)", url: "https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:32013R0952" };

export const channelPages = [
  mk({
    slug: "amazon-fbm",
    navLabel: "Amazon FBM",
    metaTitle: "Amazon FBM: IVA, envases y obligaciones si envías tú",
    metaDescription:
      "Qué cambia cuando vendes en Amazon con envío propio (FBM): IVA y OSS, envases en cada país de destino, GPSR, plazos de entrega y devoluciones.",
    eyebrow: "Marketplaces",
    h1: "Amazon FBM: lo que te toca cuando el envío lo haces tú",
    intro:
      "Con FBM el stock se queda en tu almacén y tú preparas y envías cada pedido. Eso te ahorra registros de IVA en otros países por almacenaje, pero no te libra de la OSS, de los envases que mandas a cada país ni de responder ante el cliente.",
    highlights: [
      "Sin stock fuera, sin altas de IVA por almacén",
      "OSS al superar 10.000 € de ventas a consumidores de la UE",
      "Envases: productor en cada país al que envías",
      "Plazos, devoluciones y reclamaciones son cosa tuya",
    ],
    sections: [
      {
        h2: "IVA: España y la ventanilla única",
        body: [
          "Mientras el stock esté en España, tus ventas a clientes españoles llevan IVA español y no necesitas número de IVA en otro país por almacenaje. Las ventas a consumidores de otros países de la UE suman para el umbral de 10.000 €; al pasarlo, cobras el IVA del país del cliente y lo declaras por la OSS.",
          "Las comisiones de Amazon te las factura una sociedad de otro país de la UE. Como empresa o autónomo, esas facturas van con inversión del sujeto pasivo y suelen exigir el alta en el ROI y el modelo 349. Es un descuido muy frecuente al empezar.",
        ],
      },
      {
        h2: "Envases y registros de producto",
        body: [
          "Si envías un paquete a Alemania o Francia, el envase llega allí y tú eres quien lo pone en el mercado. Amazon pide el número de registro de envases (LUCID en Alemania, el identificador único en Francia) para vender en esos países, también en FBM.",
          "Si vendes aparatos eléctricos, pilas o textil, cada país tiene su propio registro además del de envases.",
        ],
      },
      {
        h2: "El cliente es tuyo",
        body: [
          "En FBM respondes de los plazos de entrega que muestras, de las devoluciones y del derecho de desistimiento de 14 días. Las métricas de cuenta (envío tardío, cancelaciones) dependen de ti, y una mala racha puede acabar en una suspensión.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      { q: "¿FBM me evita darme de alta en la OSS?", a: "No. La OSS depende de cuánto vendes a consumidores de otros países de la UE, no de quién hace el envío." },
      { q: "¿Necesito registro de envases en Alemania si envío desde España?", a: "Sí, si el paquete llega a un consumidor alemán. El registro en LUCID y el contrato con un sistema dual corren de tu cuenta." },
      { q: "¿Puedo combinar FBM y FBA?", a: "Sí. Lo habitual es mantener FBM para productos voluminosos o de poca rotación. Revisa dónde acaba el stock de FBA, porque eso sí puede obligarte a registrarte en otros países." },
    ],
    sources: [S.ivaDirective, S.aeatOss, S.lucid, S.amazonPricing],
    related: ["/marketplaces/amazon-fba/", "/servicios/oss-ioss/", "/soluciones/registro-lucid-alemania/"],
    tools: ["evaluador-amazon-fba", "evaluador-oss-ioss", "calculadora-margen-marketplace"],
    quote: { services: ["oss", "epr"], channel: "amazon_fbm" },
    review: draft("España / UE", "Confirmar requisitos vigentes de Amazon para números EPR en FBM."),
  }),
  mk({
    slug: "etsy",
    navLabel: "Etsy",
    metaTitle: "Vender en Etsy desde España: IVA, ventas a la UE y DAC7",
    metaDescription:
      "Qué necesitas para vender en Etsy como artesano o tienda: alta fiscal, IVA de tus ventas, facturas de Etsy desde Irlanda, ROI, DAC7 y envases.",
    eyebrow: "Marketplaces",
    h1: "Vender en Etsy desde España: IVA, ventas a otros países y lo que Etsy cuenta a Hacienda",
    intro:
      "Muchas tiendas de Etsy empiezan como afición y en algún momento pasan a ser un negocio. La línea la marca la habitualidad, no la plataforma. A partir de ahí hay alta, IVA, facturas de comisiones y, por la DAC7, Etsy ya informa de tus ventas.",
    highlights: [
      "Afición o actividad: dónde está la diferencia",
      "Comisiones facturadas desde Irlanda",
      "DAC7: ventas e ingresos comunicados a Hacienda",
      "Envíos al extranjero: IVA y envases",
    ],
    sections: [
      {
        h2: "Cuándo tienes que darte de alta",
        body: [
          "Si vendes con regularidad para obtener ingresos, es una actividad económica: alta en Hacienda y, como norma general, en el régimen de autónomos. Vender de forma esporádica cosas propias no es lo mismo que fabricar y vender piezas cada semana.",
        ],
      },
      {
        h2: "IVA y facturas de Etsy",
        body: [
          "Tus ventas a clientes españoles llevan IVA español. Las de clientes de otros países de la UE también, hasta que el total pase de 10.000 € al año; después, IVA del país del cliente por la OSS.",
          "Etsy factura sus tarifas desde Irlanda. Si estás dado de alta, esas facturas se declaran con inversión del sujeto pasivo y necesitas estar en el ROI y presentar el modelo 349.",
        ],
      },
      {
        h2: "DAC7 y producto",
        body: [
          "Etsy comunica a la Administración tributaria los datos de los vendedores que superan 30 ventas o 2.000 € en el año. Si los ingresos declarados no cuadran con lo que informa la plataforma, llegan los requerimientos.",
          "Aunque lo hagas a mano, tu producto tiene que ser seguro (GPSR) y, si envías a otros países, puedes ser productor de envases allí.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      { q: "¿Tengo que ser autónomo para vender en Etsy?", a: "Si es una actividad habitual, como norma general sí. Si vendes de forma ocasional cosas que ya tenías, no. Cada caso hay que mirarlo." },
      { q: "¿Etsy cobra el IVA por mí?", a: "Solo en casos concretos, como algunas ventas a países fuera de la UE con reglas propias. Para un vendedor establecido en España que vende en la UE, el IVA lo declaras tú." },
    ],
    sources: [S.dac7, S.liva, etsyFees, vies],
    related: ["/blog/dac7-que-informa-amazon-a-hacienda/", "/servicios/asesoria-fiscal-ecommerce/", "/servicios/intrastat-roi-vies/"],
    tools: ["evaluador-dac7", "evaluador-oss-ioss"],
    quote: { services: ["tax"], channel: "etsy_ebay" },
    review: draft("España / UE", "Verificar entidad que factura las tarifas de Etsy y casos en los que Etsy recauda IVA."),
  }),
  mk({
    slug: "ebay",
    navLabel: "eBay",
    metaTitle: "Vender en eBay como profesional: IVA, DAC7 y garantías",
    metaDescription:
      "Particular o vendedor profesional en eBay: cuándo hay actividad económica, IVA y OSS, comisiones de otro país de la UE, DAC7, garantías y devoluciones.",
    eyebrow: "Marketplaces",
    h1: "Vender en eBay como profesional: fiscalidad y derechos del comprador",
    intro:
      "En eBay conviven particulares y empresas, y las reglas no son las mismas. Si vendes como profesional, debes identificarte como tal, aplicar los derechos del consumidor y llevar al día el IVA. Y eBay informa de tus ventas a Hacienda.",
    highlights: [
      "Cuenta particular o de empresa",
      "Garantía legal y desistimiento de 14 días",
      "IVA, OSS y comisiones con inversión del sujeto pasivo",
      "DAC7: 30 ventas o 2.000 € al año",
    ],
    sections: [
      {
        h2: "Particular o profesional",
        body: [
          "Vender cosas propias de vez en cuando no es una actividad. Comprar para revender, o fabricar para vender, sí. Si eres profesional y te presentas como particular, pierdes la cuenta y te expones a reclamaciones por los derechos del consumidor que no ofreciste.",
        ],
      },
      {
        h2: "Garantías, devoluciones y subastas",
        body: [
          "Como vendedor profesional, el comprador consumidor tiene 14 días para desistir y tres años de garantía legal en productos nuevos. Las subastas no te eximen. En productos de segunda mano se puede pactar un plazo menor, nunca inferior a un año.",
        ],
      },
      {
        h2: "IVA y DAC7",
        body: [
          "El IVA sigue las reglas generales: español hasta 10.000 € de ventas a consumidores de otros países de la UE y, por encima, el del país de destino por la OSS. Para bienes usados existe un régimen especial de IVA que puede reducir mucho el coste.",
          "eBay comunica a Hacienda los datos de quienes superan 30 ventas o 2.000 € en el año natural.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      { q: "¿Qué es el régimen especial de bienes usados?", a: "Un régimen de IVA en el que tributas por el margen entre compra y venta, y no por el precio entero. Tiene requisitos de facturación y de registro." },
      { q: "¿eBay me pide algo por la DAC7?", a: "Tus datos de identificación y fiscales. Si no los das, puede limitar la cuenta o retener pagos." },
    ],
    sources: [S.dac7, S.trlgdcu, S.liva, ebayEs],
    related: ["/marketplaces/etsy/", "/servicios/asesoria-fiscal-ecommerce/", "/servicios/abogados-ecommerce/"],
    tools: ["evaluador-dac7", "auditoria-juridica-tienda-online"],
    quote: { services: ["tax"], channel: "etsy_ebay" },
    review: draft("España / UE", "Confirmar plazos de garantía para bienes de segunda mano (TRLGDCU) y requisitos actuales de eBay."),
  }),
  mk({
    slug: "dropshipping",
    navLabel: "Dropshipping",
    metaTitle: "Dropshipping legal: IVA, IOSS, aduanas y producto",
    metaDescription:
      "Lo que hay que tener resuelto en dropshipping desde España: quién es el vendedor, IOSS para envíos de hasta 150 €, aduanas, GPSR y garantías.",
    eyebrow: "Marketplaces",
    h1: "Dropshipping: quién responde del IVA, la aduana y el producto",
    intro:
      "En dropshipping no tocas el producto, pero ante el cliente y ante la Administración el vendedor eres tú. Eso incluye el IVA de la importación, las garantías, la seguridad del producto y los envases. Hay que dejarlo resuelto antes de lanzar anuncios.",
    highlights: [
      "Vendedor ante el cliente, aunque envíe el proveedor",
      "IOSS para envíos desde fuera de la UE de hasta 150 €",
      "Aduana y sorpresas en la entrega por encima de 150 €",
      "GPSR: operador económico en la UE",
    ],
    sections: [
      {
        h2: "Si el proveedor envía desde fuera de la UE",
        body: [
          "Los envíos de hasta 150 € pueden ir con el IVA cobrado en la compra y declarado por el IOSS. Sin IOSS, el cliente paga el IVA y una tasa de gestión al recibir el paquete, y muchos lo rechazan. Desde el 1 de julio de 2026 esos envíos pagan además un derecho de aduana de 3 € por artículo. Por encima de 150 € hay despacho de aduana completo y, según el producto, aranceles.",
          "Si vendes a través de un marketplace, en algunos casos la plataforma es quien declara el IVA de esas importaciones. Conviene saber cuál es el tuyo para no cobrarlo dos veces.",
        ],
      },
      {
        h2: "Si el proveedor tiene almacén en la UE",
        body: [
          "La venta suele tributar como venta a distancia intracomunitaria o como venta interior del país del almacén. Depende de quién transporta y desde dónde, y a veces obliga a registrarse en ese país.",
        ],
      },
      {
        h2: "Producto y cliente",
        body: [
          "El GPSR exige que haya un operador económico establecido en la UE identificado en el producto. Si tu proveedor es chino, ese papel puede acabar siendo tuyo. El desistimiento de 14 días y la garantía legal de tres años también son tuyos, aunque el proveedor no acepte devoluciones.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      { q: "¿Necesito IOSS para hacer dropshipping?", a: "No es obligatorio, pero sin él el cliente paga el IVA al recibir el paquete. Para envíos de poco valor suele compensar." },
      { q: "¿Soy responsable si el producto es defectuoso?", a: "Ante el cliente, sí. Luego puedes reclamar al proveedor, pero eso no cambia lo que debes al consumidor." },
      { q: "¿Tengo que pagar envases si el proveedor envía?", a: "En muchos países el responsable es quien vende al consumidor final. Revisa cada país de destino." },
    ],
    sources: [S.ivaDirective, customsCode, S.gpsr, S.trlgdcu],
    related: ["/blog/que-es-ioss/", "/servicios/oss-ioss/", "/servicios/importaciones-eori/", "/servicios/gpsr-seguridad-productos/"],
    tools: ["evaluador-oss-ioss", "evaluador-gpsr", "calculadora-margen-marketplace"],
    quote: { services: ["oss", "gpsr"], channel: "other" },
    review: draft("España / UE", "Confirmar supuestos de proveedor presunto (art. 14 bis Directiva IVA) y redacción sobre aranceles."),
  }),
  mk({
    slug: "productos-digitales-saas",
    navLabel: "Productos digitales y SaaS",
    metaTitle: "IVA de productos digitales y SaaS en la UE: OSS y B2B",
    metaDescription:
      "IVA de cursos online, ebooks, plantillas y software por suscripción: umbral de 10.000 €, OSS, pruebas de ubicación, ventas B2B, VIES y desistimiento.",
    eyebrow: "Marketplaces",
    h1: "Productos digitales y SaaS: IVA en la UE y derechos del cliente",
    intro:
      "Un curso, un ebook o una suscripción a software son servicios prestados por vía electrónica. Para el IVA cuenta dónde está el cliente, si es empresa o particular y cómo lo pruebas. Para el consumidor, cuándo pierde el derecho a desistir.",
    highlights: [
      "Cliente particular: IVA de su país por encima de 10.000 €",
      "Cliente empresa: inversión del sujeto pasivo y VIES",
      "Pruebas de la ubicación del cliente",
      "Desistimiento en contenido digital",
    ],
    sections: [
      {
        h2: "Clientes particulares",
        body: [
          "Hasta 10.000 € al año de ventas a consumidores de otros países de la UE (sumando bienes y servicios electrónicos), aplicas IVA español. Por encima, el del país del cliente, declarado por la OSS cada trimestre.",
          "Tienes que poder probar dónde está cada cliente: dirección de facturación, IP, país del banco o de la tarjeta. Por encima del umbral se piden dos pruebas que no se contradigan.",
        ],
      },
      {
        h2: "Clientes empresa",
        body: [
          "Si el cliente es una empresa de otro país de la UE con número de IVA válido, la factura va sin IVA y con inversión del sujeto pasivo. Comprueba el número en VIES y guarda la prueba; para facturar así necesitas estar en el ROI y declararlo en el modelo 349.",
        ],
      },
      {
        h2: "Desistimiento y condiciones",
        body: [
          "El consumidor pierde el derecho a desistir de contenido digital solo si da su consentimiento expreso para empezar ya y reconoce que pierde ese derecho. Sin esa casilla en el proceso de compra, puede devolverlo en 14 días. En suscripciones, revisa las renovaciones automáticas y cómo se da de baja.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      { q: "¿Las plataformas como Gumroad o las tiendas de apps cobran el IVA por mí?", a: "Algunas actúan como vendedoras ante el cliente y liquidan el IVA. Otras solo cobran por ti. Revisa las condiciones de cada una." },
      { q: "¿Un curso con clases en directo es un servicio electrónico?", a: "No siempre. Si hay intervención humana relevante en tiempo real, puede tributar con otra regla. Es de los casos que conviene revisar." },
    ],
    sources: [S.ivaDirective, implementingReg, S.aeatOss, S.trlgdcu],
    related: ["/servicios/oss-ioss/", "/servicios/intrastat-roi-vies/", "/servicios/abogados-ecommerce/"],
    tools: ["evaluador-oss-ioss", "calculadora-iva-paises-ue"],
    quote: { services: ["oss", "legal"], channel: "other" },
    review: draft("España / UE", "Confirmar art. 24 ter Reglamento 282/2011 (pruebas de ubicación) y art. 103 m TRLGDCU."),
  }),
];
