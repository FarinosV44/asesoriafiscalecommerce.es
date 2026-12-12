import { pending, S } from "./review";
import type { Input } from "./services";

const mk = (p: Input) => ({ kind: "marketplace", ...p }) as const;

export const marketplaces = [
  mk({
    slug: "amazon-fba",
    navLabel: "Amazon FBA",
    metaTitle: "IVA en Amazon FBA: asesoría y gestoría para vendedores",
    metaDescription:
      "IVA en Amazon FBA para vendedores: registros en cada país con stock, OSS, informes de transacciones, EPR y GPSR, con asesoría fiscal y jurídica.",
    eyebrow: "Marketplace · Amazon FBA",
    h1: "IVA en Amazon FBA: asesoría fiscal y legal para vendedores",
    intro:
      "El IVA en Amazon FBA depende de dónde guarda Amazon tu stock: fiscalmente, cada almacén es un lugar donde estás vendiendo. Revisamos tus informes de Amazon y te decimos qué tienes que declarar, dónde y cuándo.",
    highlights: [
      "Lectura del informe de transacciones de IVA (VTR)",
      "Registros de IVA en los países con almacén",
      "EPR y GPSR para que Amazon no bloquee tus anuncios",
      "Defensa ante desactivaciones y retenciones",
    ],
    sections: [
      {
        h2: "Tres modalidades, tres tratamientos",
        body: [
          "Con FBA en un solo país, tu stock está en un almacén y vendes desde allí a ese país y, a distancia, al resto. Con la Red Europea de Logística (EFN), el stock sigue en tu país pero Amazon envía a otros mercados. Con Pan-European FBA, Amazon reparte tu stock por almacenes de varios países y cada traslado es una transferencia intracomunitaria.",
        ],
      },
      {
        h2: "Lo que solemos encontrar",
        body: ["Al revisar cuentas de vendedores FBA aparecen casi siempre los mismos problemas:"],
        bullets: [
          "Transferencias de stock no declaradas en el modelo 349",
          "Ventas desde almacenes extranjeros declaradas en la OSS",
          "Tipos de IVA mal configurados por categoría de producto",
          "Ausencia de registro de envases en Alemania o Francia",
        ],
      },
      {
        h2: "Programa de servicios de IVA de Amazon",
        body: [
          "Amazon ofrece, a través de terceros, gestionar registros y declaraciones de IVA. Puede ser útil, pero no revisa tu situación en España ni tu contabilidad. Trabajamos con tus datos de Seller Central y con tu asesoría o en su lugar.",
        ],
      },
      {
        h2: "Envases: LUCID, IDU y el registro español",
        body: [
          "Amazon comprueba que tienes registrados los envases antes de dejarte vender en algunos mercados. En Alemania pide el número del registro LUCID y en Francia el identificador único (IDU) de cada categoría. Si falta, puede bloquear las ventas en ese país aunque el IVA esté en orden.",
          "En España, quien pone envases en el mercado se inscribe en el Registro de Productores de Producto, sección envases. Con FBA eso incluye la caja y el embalaje con el que llega el producto al almacén y al cliente.",
        ],
        cta: { text: "Si vendes desde otro país o necesitas un representante en España:", label: "Representante autorizado de envases (EPR)", href: "/servicios/representante-autorizado-epr/" },
      },
      {
        h2: "GPSR: lo que tiene que mostrar tu ficha",
        body: [
          "Desde el 13 de diciembre de 2024 se aplica el Reglamento (UE) 2023/988 de seguridad general de los productos. Para vender un producto de consumo en la UE hace falta un operador económico establecido en la UE que responda de él, y la ficha online tiene que mostrar el fabricante, esa persona responsable, la identificación del producto y sus advertencias (art. 19).",
          "Amazon pide estos datos en Seller Central y retira anuncios que no los tienen. Si fabricas fuera de la UE o compras a un proveedor chino, la persona responsable es lo primero que hay que resolver.",
        ],
        cta: { text: "Comprueba en dos minutos qué te falta:", label: "Evaluador GPSR", href: "/herramientas/evaluador-gpsr/" },
      },
      {
        h2: "DAC7: lo que Amazon cuenta a Hacienda",
        body: [
          "Desde 2023 los marketplaces comunican cada año a Hacienda los datos de sus vendedores y lo que han ingresado (Directiva DAC7; en España, el modelo 238). La Agencia Tributaria cruza esos importes con tus declaraciones de IVA y de impuesto sobre sociedades o IRPF.",
          "Si tus ventas en Amazon no cuadran con lo declarado, suele llegar un requerimiento. Las diferencias pueden venir de las ventas en otros países o del IVA que Amazon declara en tu nombre en algunos casos.",
        ],
        cta: { text: "Qué datos manda Amazon y cómo revisarlos:", label: "DAC7: qué informa Amazon a Hacienda", href: "/blog/dac7-que-informa-amazon-a-hacienda/" },
      },
    ],
    provider: "mixto",
    faqs: [
      {
        q: "¿Qué IVA se paga con Amazon FBA?",
        a: "Depende de dónde esté el stock. Con stock en España, las ventas a clientes españoles llevan IVA español. Con stock en otro país necesitas número de IVA allí y declaras las ventas locales en ese país; el traslado desde España se declara como operación intracomunitaria en el modelo 349. Las ventas a consumidores de otros países de la UE son otro caso: si estás establecido solo en España y envías solo desde España, llevan IVA español hasta 10.000 € al año y, por encima, el IVA del país del cliente por la OSS. Ese umbral no se aplica a quien está establecido o tiene stock en otro país, ni a vendedores de fuera de la UE, donde el marketplace suele ser el proveedor presunto. Comprueba tu caso.",
      },
      {
        q: "¿Amazon me cobra y paga el IVA?",
        a: "Solo en casos concretos, como las ventas de vendedores no establecidos o las importaciones de bajo valor. En el resto, el IVA lo declaras tú.",
      },
      {
        q: "¿Puedo vender en Amazon España con FBA siendo autónomo?",
        a: "Sí. Las obligaciones de IVA son las mismas que para una sociedad.",
      },
    ],
    sources: [S.ivaDirective, S.amazonVat, S.gpsr, S.lucid, S.ademe],
    related: ["/marketplaces/amazon-paneuropeo/", "/blog/iva-intracomunitario/", "/blog/facturas-amazon-iva/", "/blog/es-rentable-vender-en-amazon/", "/soluciones/cuenta-amazon-suspendida/", "/servicios/iva-internacional/"],
    tools: ["calculadora-margen-marketplace", "evaluador-amazon-fba", "evaluador-oss-ioss"],
    quote: { services: ["vat", "tax"], channel: "amazon_fba" },
    review: { ...pending("UE", "D-105 (12/12/2026, auditoría con IA de DinoRANK): secciones nuevas de envases (LUCID, IDU, registro español), GPSR (art. 19) y DAC7 (modelo 238). Confirmar que Amazon exige hoy el IDU por categoría en Francia."), updatedAt: "2026-12-12" },
  }),
  mk({
    slug: "amazon-paneuropeo",
    navLabel: "Amazon Pan-European FBA",
    metaTitle: "Amazon Pan-European FBA: registros de IVA y obligaciones",
    metaDescription:
      "Qué implica activar Pan-European FBA: registros de IVA en Alemania, Francia, Italia, Polonia y Chequia, transferencias de stock, EPR y declaraciones.",
    eyebrow: "Marketplace · Pan-European FBA",
    h1: "Amazon Pan-European FBA: registros de IVA y obligaciones en cada país",
    intro:
      "Activar Pan-European FBA es aceptar que Amazon mueva tu stock entre almacenes de siete países. Las ventas suben. Las obligaciones también. Lo preparamos antes de activar, no después.",
    highlights: [
      "Registros en los países donde Amazon puede almacenar",
      "Declaraciones de transferencias intracomunitarias",
      "EPR en cada mercado de destino",
      "Calendario fiscal unificado",
    ],
    sections: [
      {
        h2: "Qué exige Amazon y qué exige la ley",
        body: [
          "Amazon pide números de IVA en los países de almacenamiento antes de activar el programa. La ley va más allá: cada traslado de stock propio a otro país es una operación asimilada a entrega intracomunitaria, que hay que declarar en origen y en destino.",
        ],
      },
      {
        h2: "Alternativas",
        body: [
          "No siempre compensa. Para algunos vendedores es mejor la Red Europea de Logística, con stock en un solo país y ventas a distancia por la OSS. Hacemos los números con tus ventas por mercado antes de que decidas.",
        ],
      },
    ],
    provider: "colaborador",
    faqs: [
      {
        q: "¿Puedo excluir países de Pan-European FBA?",
        a: "Amazon permite excluir algunos. Sus condiciones cambian, así que conviene comprobarlas en Seller Central en el momento de activar.",
      },
      {
        q: "¿Cuánto cuesta mantener los registros?",
        a: "Depende del número de países y del volumen. Te damos un presupuesto anual cerrado por país una vez sepamos dónde vas a almacenar.",
      },
    ],
    sources: [S.ivaDirective, S.amazonVat],
    related: ["/marketplaces/amazon-fba/", "/paises/alemania/", "/servicios/iva-internacional/"],
    tools: ["evaluador-amazon-fba", "calculadora-costes-expansion"],
    quote: { services: ["vat", "epr"], channel: "amazon_paneu", markets: ["DE", "FR", "IT", "PL"] },
    review: pending("UE", "Lista de países de almacenamiento de PAN-EU sujeta a cambios de Amazon."),
  }),
  mk({
    slug: "shopify",
    navLabel: "Shopify",
    metaTitle: "Fiscalidad Shopify: IVA, OSS y textos legales de tu tienda",
    metaDescription:
      "Configuración fiscal y legal de tiendas Shopify que venden en España y Europa: impuestos por país, OSS, facturas, condiciones de venta, privacidad y cookies.",
    eyebrow: "Plataforma · Shopify",
    h1: "Fiscalidad y requisitos legales para tiendas Shopify en España y Europa",
    intro:
      "Shopify calcula impuestos, pero lo hace con la configuración que tú le das. Si la configuración está mal, cobras mal el IVA en toda Europa. Te ayudamos a dejarla bien y a cumplir con los textos legales de tu tienda.",
    highlights: [
      "Configuración de impuestos por país y producto",
      "OSS cuando superas los 10.000 € en la UE",
      "Facturación correcta de pedidos",
      "Condiciones, privacidad y cookies",
    ],
    sections: [
      {
        h2: "Impuestos en Shopify",
        body: [
          "Con una tienda propia no hay marketplace que actúe como sujeto pasivo. Eres responsable de aplicar el IVA correcto en cada venta. Cuando superas el umbral comunitario, tienes que aplicar el tipo del país del cliente y declararlo en la OSS.",
        ],
      },
      {
        h2: "Textos legales y apps",
        body: [
          "Las plantillas de Shopify no cubren la normativa española. Revisamos aviso legal, condiciones, desistimiento, garantías, privacidad y cookies, y comprobamos qué datos envían las apps instaladas.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      {
        q: "¿Shopify presenta mis declaraciones de IVA?",
        a: "No. Calcula el impuesto en el checkout. Las declaraciones las presentas tú o tu asesor.",
      },
      {
        q: "¿Necesito EPR si vendo solo por Shopify?",
        a: "Sí. En tu propia tienda eres tú quien pone los envases en el mercado de cada país.",
      },
    ],
    sources: [S.ivaDirective, S.lssi, S.trlgdcu],
    related: ["/servicios/oss-ioss/", "/soluciones/adaptar-tienda-online-normativa/", "/servicios/epr-registro-envases/"],
    tools: ["calculadora-margen-marketplace", "evaluador-oss-ioss", "auditoria-juridica-tienda-online"],
    quote: { services: ["oss", "legal"], channel: "shopify" },
    review: pending("España / UE"),
  }),
  mk({
    slug: "tiktok-shop",
    navLabel: "TikTok Shop",
    metaTitle: "Vender en TikTok Shop España: IVA, requisitos y obligaciones",
    metaDescription:
      "Obligaciones fiscales, EPR, GPSR y normativa de consumo para vender en TikTok Shop en España y otros países europeos. Diagnóstico y presupuesto.",
    eyebrow: "Marketplace · TikTok Shop",
    h1: "Vender en TikTok Shop: obligaciones fiscales y de producto en Europa",
    intro:
      "TikTok Shop funciona como un marketplace más, con sus propios requisitos de alta. Las obligaciones de IVA, envases y seguridad de producto son las mismas que en Amazon. Y la publicidad con creadores tiene sus reglas.",
    highlights: [
      "Requisitos fiscales de alta como vendedor",
      "IVA de ventas y comisiones",
      "EPR y GPSR por mercado",
      "Publicidad con creadores e influencers",
    ],
    sections: [
      {
        h2: "IVA y facturación",
        body: [
          "Tus ventas a consumidores siguen las reglas generales: IVA español si el cliente está en España y OSS cuando superas el umbral comunitario. Las comisiones que te factura la plataforma deben tratarse correctamente en tus declaraciones.",
        ],
      },
      {
        h2: "Contenido comercial",
        body: [
          "Las colaboraciones con creadores son comunicaciones comerciales y tienen que identificarse como tales. Revisamos los acuerdos y los mensajes sobre producto, sobre todo en cosmética, alimentación y salud.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      {
        q: "¿Necesito ser empresa para vender en TikTok Shop?",
        a: "La plataforma permite cuentas de autónomo y de sociedad según el país. Comprueba los requisitos actuales en su centro de vendedores.",
      },
      {
        q: "¿TikTok Shop retiene el IVA de mis ventas?",
        a: "Solo cuando la plataforma actúa como sujeto pasivo, por ejemplo en ventas de vendedores no establecidos. Para un vendedor español que vende en España, el IVA es tuyo.",
      },
    ],
    sources: [S.ivaDirective, S.gpsr, S.lssi],
    related: ["/servicios/abogados-ecommerce/", "/servicios/gpsr-seguridad-productos/", "/servicios/oss-ioss/"],
    tools: ["calculadora-margen-marketplace", "evaluador-obligaciones-ecommerce"],
    quote: { services: ["tax", "legal"], channel: "tiktok" },
    review: pending("España / UE"),
  }),
];
