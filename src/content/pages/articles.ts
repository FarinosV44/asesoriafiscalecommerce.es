import { pending, S } from "./review";
import type { Input } from "./services";

/**
 * Blog (issue #20, estructura portada de Mobility). Cada artículo es una página de contenido más:
 * hereda fuentes, ficha de revisión y noindex mientras no lo apruebe un profesional.
 */
const art = (p: Input & { article: NonNullable<Input["article"]> }) => ({ kind: "articulo", ...p }) as const;

export const articles = [
  art({
    slug: "umbral-10000-euros-ventas-a-distancia",
    navLabel: "El umbral de 10.000 € en ventas a otros países de la UE",
    metaTitle: "Umbral de 10.000 € en ventas a distancia en la UE",
    metaDescription:
      "Qué cuenta para el umbral de 10.000 € de ventas a consumidores de otros países de la UE, qué pasa al superarlo y cómo se declara el IVA con la OSS.",
    eyebrow: "Fiscalidad e IVA",
    h1: "Superar los 10.000 € de ventas a consumidores de otros países de la UE",
    intro:
      "Desde el 1 de julio de 2021 hay un único umbral para toda la Unión. Mientras no lo pasas, cobras IVA español a tus clientes de Francia o Italia. En cuanto lo pasas, cada venta lleva el IVA del país del comprador.",
    highlights: [
      "El umbral es conjunto para todos los países, no uno por país",
      "Cuenta el año anterior y el año en curso",
      "Al superarlo, la venta siguiente ya va con IVA de destino",
      "La OSS evita darte de alta en cada país",
    ],
    sections: [
      {
        h2: "Qué ventas cuentan",
        body: [
          "Suman las ventas a distancia de bienes a consumidores finales de otros Estados miembros, más los servicios de telecomunicaciones, radiodifusión y electrónicos prestados a particulares de otros países. Las ventas a empresas con NIF-IVA no cuentan, porque van por inversión del sujeto pasivo.",
          "Tampoco cuentan las ventas a clientes españoles. Es un error frecuente sumar toda la facturación de la tienda y concluir que ya estás obligado.",
        ],
        bullets: [
          "Envíos desde España a particulares de otro país de la UE: cuentan",
          "Ventas a empresas de otro país con NIF-IVA válido: no cuentan",
          "Ventas desde un almacén situado en otro país: no van por este umbral",
        ],
      },
      {
        h2: "Qué pasa el día que lo superas",
        body: [
          "La regla está en el artículo 73 de la Ley del IVA. Si en el año anterior o en el año en curso pasas de 10.000 €, la operación con la que superas el límite y todas las siguientes tributan en el país del consumidor. No se espera al trimestre siguiente.",
          "Por debajo del umbral puedes optar por tributar en destino desde el primer euro. La opción te vincula durante dos años naturales, así que conviene pensarla.",
        ],
      },
      {
        h2: "Cómo se declara con la ventanilla única",
        body: [
          "Con la OSS presentas en España un único modelo 369 por trimestre con las ventas de cada país y su tipo de IVA, y pagas a la Agencia Tributaria, que reparte el dinero entre los demás Estados. El plazo acaba el último día del mes siguiente al trimestre.",
          "La OSS no cubre el stock que tengas en almacenes de otros países. Si usas Amazon FBA fuera de España, en esos países necesitas un número de IVA propio, con OSS o sin ella.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      {
        q: "Si vendí 9.000 € el año pasado, ¿cuándo empiezo a cobrar IVA de destino?",
        a: "En la venta de este año con la que superes los 10.000 € acumulados. Hasta entonces, IVA español.",
      },
      {
        q: "¿Tengo que darme de alta en la OSS?",
        a: "No es obligatorio, pero la alternativa es registrarte a efectos de IVA en cada país al que vendas. Para la mayoría de tiendas, la OSS es más sencilla.",
      },
    ],
    sources: [S.liva, S.ivaDirective, S.aeatOss, S.ossPortal],
    related: ["/servicios/oss-ioss/", "/servicios/iva-internacional/", "/marketplaces/amazon-fba/"],
    tools: ["evaluador-oss-ioss"],
    quote: { services: ["oss"] },
    review: pending("UE y España"),
    article: { publishedAt: "2026-11-28", category: "fiscalidad", readingMinutes: 4 },
  }),
  art({
    slug: "dac7-que-informa-amazon-a-hacienda",
    navLabel: "DAC7: qué datos de tus ventas recibe Hacienda",
    metaTitle: "DAC7: qué informan Amazon y Etsy a Hacienda",
    metaDescription:
      "Desde 2023 las plataformas informan a Hacienda de lo que vendes. Qué datos envían, qué vendedores quedan fuera y qué revisar antes de que llegue una carta.",
    eyebrow: "Fiscalidad e IVA",
    h1: "DAC7: lo que Amazon, Etsy o Wallapop cuentan a Hacienda de tus ventas",
    intro:
      "Las plataformas digitales ya informan cada año de los vendedores que operan en ellas. Si tus declaraciones no cuadran con lo que la plataforma comunica, Hacienda lo ve sin necesidad de inspección.",
    highlights: [
      "Se aplica a ventas hechas desde el 1 de enero de 2023",
      "La plataforma informa en enero del año siguiente",
      "Quedan fuera quienes no llegan a 30 ventas ni a 2.000 €",
      "Los datos se cruzan con tu IVA y tu IRPF o Sociedades",
    ],
    sections: [
      {
        h2: "Qué datos se envían",
        body: [
          "La Directiva (UE) 2021/514 obliga a las plataformas a comunicar quién eres (nombre, NIF, domicilio y cuenta bancaria donde cobras), cuánto has vendido en cada trimestre, cuántas operaciones y qué comisiones te ha cobrado la plataforma.",
          "En España la información llega a la Agencia Tributaria mediante la declaración informativa de operadores de plataformas, el modelo 238.",
        ],
      },
      {
        h2: "Quién queda fuera",
        body: [
          "Un vendedor de bienes que en el año hace menos de 30 ventas y no llega a 2.000 € no se comunica. Por encima de cualquiera de los dos límites, sí. Las entidades cotizadas y las administraciones públicas también quedan excluidas.",
        ],
      },
      {
        h2: "Qué conviene revisar",
        body: [
          "Compara lo que declaraste con los informes de la plataforma. Las diferencias más habituales salen de declarar el neto cobrado en vez de la venta bruta, de olvidar las ventas en otros países o de vender como particular algo que ya es una actividad económica.",
          "Si encuentras un descuadre, regularizar antes de recibir un requerimiento reduce el recargo y evita la sanción.",
        ],
        bullets: [
          "Ventas brutas por trimestre frente a la base del modelo 303",
          "Comisiones de la plataforma frente a gastos contabilizados",
          "Cuenta bancaria que figura en la plataforma",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      {
        q: "Vendo cosas usadas de casa en Wallapop, ¿me afecta?",
        a: "La plataforma puede informar de ti si superas los límites, pero vender objetos propios de forma ocasional no es una actividad económica. Lo relevante es si compras para revender.",
      },
      {
        q: "¿Puedo pedir a la plataforma los datos que ha enviado?",
        a: "Sí. Está obligada a facilitarte la información que comunica sobre ti.",
      },
    ],
    sources: [S.dac7, S.lgt],
    related: ["/blog/vender-en-amazon-sin-ser-autonomo/", "/servicios/asesoria-fiscal-ecommerce/", "/soluciones/inspeccion-fiscal-ecommerce/"],
    tools: ["evaluador-dac7", "evaluador-fiscalidad-internacional"],
    quote: { services: ["tax"] },
    review: pending("UE y España"),
    article: { publishedAt: "2026-11-21", category: "fiscalidad", readingMinutes: 4 },
  }),
  art({
    slug: "stock-amazon-otros-paises-iva",
    navLabel: "Stock de Amazon en otros países: qué IVA te toca",
    metaTitle: "Stock de Amazon FBA en otros países y obligaciones de IVA",
    metaDescription:
      "Si Amazon guarda tu stock en Alemania, Polonia o Francia necesitas número de IVA allí. Qué declarar al mover mercancía y cómo regularizar si no lo hiciste.",
    eyebrow: "Marketplaces",
    h1: "Amazon guarda tu stock en otro país: qué IVA te corresponde",
    intro:
      "Con el programa paneuropeo o con Multi-Country Inventory, Amazon reparte tu mercancía entre almacenes de varios países. Cada país donde hay stock tuyo te pide un número de IVA y declaraciones propias.",
    highlights: [
      "Cada traslado de stock es una operación intracomunitaria",
      "Necesitas NIF-IVA en cada país con almacén",
      "La OSS no sustituye ese registro",
      "Los informes de Amazon dicen dónde estuvo cada unidad",
    ],
    sections: [
      {
        h2: "Mover stock propio también es una operación",
        body: [
          "Aunque no vendas a nadie, enviar tu mercancía de un almacén en España a otro en Alemania es una entrega intracomunitaria en España y una adquisición intracomunitaria en Alemania. Se declara en el modelo 349 y en las declaraciones alemanas.",
          "Las ventas que salen después desde ese almacén a clientes alemanes son ventas interiores en Alemania y llevan IVA alemán, declarado allí.",
        ],
      },
      {
        h2: "Dónde ver qué ha pasado con tu mercancía",
        body: [
          "El informe de transacciones de IVA de Amazon (VAT Transactions Report) recoge cada traslado y cada venta con su país de salida y de llegada. Es la base para reconstruir las declaraciones y lo primero que pedimos al revisar una cuenta.",
        ],
      },
      {
        h2: "Si llevas tiempo sin declararlo",
        body: [
          "Es más común de lo que parece: se activa el programa paneuropeo y nadie avisa al asesor. La solución es registrarse en cada país, presentar las declaraciones atrasadas y valorar si se pueden compensar cuotas. Cada país tiene sus recargos, por eso conviene hacerlo antes de que Amazon pida el número de IVA o bloquee la cuenta.",
        ],
      },
    ],
    provider: "mixto",
    faqs: [
      {
        q: "¿Puedo pedir a Amazon que no mueva mi stock?",
        a: "Sí. Puedes desactivar el programa paneuropeo y limitar el inventario a los almacenes españoles. A cambio, los plazos de entrega a otros países serán más largos.",
      },
      {
        q: "¿Qué pasa si no me registro?",
        a: "Amazon puede suspender las ventas en ese mercado y la administración del país puede liquidar el IVA con recargos y sanciones.",
      },
    ],
    sources: [S.ivaDirective, S.liva, S.amazonVat, S.bzst],
    related: ["/marketplaces/amazon-paneuropeo/", "/servicios/iva-internacional/", "/servicios/intrastat-roi-vies/"],
    tools: ["evaluador-amazon-fba"],
    quote: { services: ["vat"], channel: "amazon_paneu" },
    review: pending("UE, España y Alemania"),
    article: { publishedAt: "2026-11-14", category: "marketplaces", readingMinutes: 5 },
  }),
  art({
    slug: "envio-danado-perdido-reclamar-transportista",
    navLabel: "Envíos dañados o perdidos: cómo reclamar a la empresa de transporte",
    metaTitle: "Envío dañado o perdido: cómo reclama una tienda online",
    metaDescription:
      "Qué hacer cuando un pedido llega roto o no llega: quién responde ante el cliente, plazos para avisar al transportista, límites de indemnización y vías para reclamar.",
    eyebrow: "Jurídico",
    h1: "Envíos dañados o perdidos: cómo reclama una tienda online al transportista",
    intro:
      "Cuando un pedido llega roto o se pierde, el cliente te reclama a ti, no a la paquetería. Tú le respondes y después recuperas el dinero del transportista. Lo que decide si lo recuperas son los plazos para avisar y el límite de indemnización de la Ley 15/2009.",
    highlights: [
      "Ante el consumidor respondes tú hasta que recibe el pedido",
      "Daños no visibles: aviso por escrito en 7 días hábiles",
      "Sin valor declarado, la indemnización va por kilo, no por precio",
      "Hasta 15.000 €, la Junta Arbitral del Transporte es la vía rápida",
    ],
    sections: [
      {
        h2: "Quién responde ante tu cliente",
        body: [
          "Si vendes a consumidores, el riesgo de pérdida o daño es tuyo hasta que el comprador, o la persona que él indique, recibe el pedido. Lo dice el artículo 66 ter de la Ley General para la Defensa de los Consumidores. Que la paquetería la hayas elegido tú lo deja claro: el cliente no tiene que pelearse con nadie más.",
          "En la práctica, repones o devuelves el dinero y te quedas con la reclamación frente al transportista. Ahí ya hablamos de un contrato entre empresas, regulado por la Ley 15/2009 del contrato de transporte terrestre de mercancías si el envío es nacional por carretera, y por el Convenio CMR si cruza fronteras.",
        ],
      },
      {
        h2: "Los plazos que no puedes dejar pasar",
        body: [
          "El transportista responde de la pérdida y de las averías desde que recoge la mercancía hasta que la entrega (artículo 47 de la Ley 15/2009). Pero la ley presume que llegó bien si nadie se queja a tiempo.",
          "Si el daño se ve al entregar, la reserva se anota en el albarán o en el terminal del repartidor en ese momento. Si no se ve, hay que comunicarlo por escrito al transportista dentro de los siete días hábiles siguientes a la entrega (artículo 60). Para el retraso, el plazo es de veintiún días. Y la acción para reclamar prescribe al año (artículo 79).",
        ],
        bullets: [
          "Pide al cliente fotos del embalaje y del producto el mismo día",
          "Manda la reserva por escrito, aunque la paquetería tenga un formulario web",
          "Guarda el justificante de entrega y el número de envío",
        ],
      },
      {
        h2: "Cuánto puedes recuperar",
        body: [
          "Aquí viene la sorpresa para muchas tiendas. Salvo que hayas declarado el valor o pactado otra cosa, la indemnización por pérdida o avería no puede superar un tercio del IPREM diario por cada kilo de peso bruto (artículo 57 de la Ley 15/2009). En un paquete ligero con un producto caro, eso deja la mayor parte del daño sin cubrir.",
          "Por eso conviene revisar el contrato con la paquetería antes de que pase nada: si permite declarar valor (artículo 61), qué seguro adicional ofrece y si sus condiciones generales recortan todavía más tu derecho. En envíos internacionales por carretera, el CMR fija su propio límite por kilo.",
        ],
      },
      {
        h2: "Cómo reclamar si la paquetería no paga",
        body: [
          "Primero, una reclamación escrita con los datos del envío, las fotos, el valor de la mercancía y la reserva hecha a tiempo. Si no hay respuesta o la oferta es ridícula, las Juntas Arbitrales del Transporte resuelven los conflictos de hasta 15.000 € (artículo 38 de la Ley de Ordenación de los Transportes Terrestres), sin abogado obligatorio y en un plazo corto.",
          "Por encima de esa cifra, o cuando el problema se repite con un mismo operador, hay que estudiar el contrato y la vía judicial. Las cláusulas que limitan la responsabilidad no siempre se sostienen, sobre todo si hubo dolo o una infracción equivalente, que además amplía la prescripción a dos años.",
        ],
        cta: {
          text: "Las reclamaciones contra empresas de transporte las lleva el área de transporte y logística de Praetoria Abogados, el despacho que respalda European Commerce Compliance.",
          label: "Abogados de transporte en Valencia",
          href: "https://praetoriaabogados.es/logistica-y-transporte-internacional/",
        },
      },
    ],
    provider: "directo",
    faqs: [
      {
        q: "El cliente dice que el paquete no llegó, pero el seguimiento pone «entregado». ¿Qué hago?",
        a: "Pide al transportista la prueba de entrega (firma, foto o geolocalización). Si no la tiene, la entrega no está acreditada y la pérdida es reclamable.",
      },
      {
        q: "¿Puedo obligar a mi cliente a reclamar él a la paquetería?",
        a: "Si es consumidor, no. Hasta que recibe el pedido el riesgo es tuyo y debes resolverle tú.",
      },
      {
        q: "¿Merece la pena ir a la Junta Arbitral por un paquete de 200 €?",
        a: "Si hay varios envíos con el mismo operador, se pueden reclamar juntos. Por uno solo, depende del tiempo que te cueste preparar el expediente.",
      },
    ],
    sources: [S.lcttm, S.lott, S.trlgdcu],
    related: ["/servicios/abogados-ecommerce/"],
    tools: ["auditoria-juridica-tienda-online"],
    quote: { services: ["legal"] },
    review: pending("España", "Comprobar artículos 47, 57, 60, 61 y 79 de la Ley 15/2009, artículo 38 de la LOTT y artículo 66 ter del TRLGDCU."),
    article: { publishedAt: "2026-12-05", category: "juridico", readingMinutes: 5 },
  }),
];
