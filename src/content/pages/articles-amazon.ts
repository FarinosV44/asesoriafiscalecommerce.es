import { pending, S } from "./review";
import type { Input } from "./services";

/**
 * Clúster Amazon Seller (#48, artículos #49–#60). Guías informativas que llevan al servicio, la herramienta o el
 * presupuesto adecuados. No se ofrecen servicios de publicidad, transporte ni logística: solo fiscalidad, contratos,
 * reclamaciones, IVA, EPR, GPSR y expansión. Ejemplos numéricos ilustrativos; tarifas de Amazon sin cifras congeladas.
 * Todos en revisión: noindex hasta aprobación.
 */
const art = (p: Input & { article: NonNullable<Input["article"]> }) => ({ kind: "articulo", ...p }) as const;
const day = "2026-11-30";
const amazonReview = (notes: string) => ({ ...pending("España / UE", `${notes} Verificar políticas y tarifas de Amazon en la fecha de publicación.`), updatedAt: day });
const zsvrRep = { label: "ZSVR, representante autorizado (PPWR, obligatorio desde el 12/08/2026)", url: "https://www.verpackungsregister.org/en/knowledge-bases/authorising-a-representative" };
const zsvrOnline = { label: "ZSVR, Verpackungsgesetz y comercio online", url: "https://www.verpackungsregister.org/en/knowledge-bases/mail-order-companies-and-online-retailers" };
const zsvrRegistro = { label: "ZSVR, registro en LUCID", url: "https://www.verpackungsregister.org/en/registration/find-out-about-registrations" };
const zsvrExhaustividad = { label: "ZSVR, declaración de exhaustividad", url: "https://www.verpackungsregister.org/en/system-participation-data-reporting/declaration-of-completeness" };
const bmukn = { label: "Ministerio federal alemán de Medio Ambiente (BMUKN), suspensión de la regla del representante autorizado (04/12/2026, en alemán)", url: "https://www.bundesumweltministerium.de/ME12010" };
const packagingEurope = {
  label: "Packaging Europe, acuerdo provisional sobre el representante autorizado de la PPWR (02/12/2026, en inglés)",
  url: "https://www.packagingeurope.com/eu-council-and-parliament-simplify-ppwrs-authorized-representative-rules/",
};

export const amazonArticles = [
  art({
    slug: "como-vender-en-amazon",
    navLabel: "Cómo vender tus productos en Amazon desde España",
    metaTitle: "Cómo vender en Amazon desde España: IVA, envases y UE",
    metaDescription:
      "Cómo vender en Amazon desde España con tu empresa: cuenta en Seller Central, plan, FBA o FBM, costes, IVA y OSS al vender fuera, envases y GPSR, con checklist.",
    eyebrow: "Guía Amazon",
    h1: "Cómo vender en Amazon desde España: guía paso a paso para España y la UE",
    intro:
      "Para vender en Amazon desde España necesitas cuatro cosas: estar dado de alta como empresa o autónomo, una cuenta de vendedor verificada en Seller Central, un producto que puedas vender legalmente en su categoría y un plan logístico (FBA o envío propio). Lo que más problemas da no es el alta, sino lo que viene después, sobre todo si vendes a otros países: IVA y OSS, envases en cada país, seguridad de producto y márgenes mal calculados.",
    highlights: [
      "Alta fiscal antes de abrir la cuenta",
      "Plan Individual o Profesional según volumen",
      "FBA o FBM: cambia costes, stock e IVA",
      "Checklist antes del primer envío",
    ],
    sections: [
      {
        h2: "1. Autónomo o sociedad, y alta en Hacienda",
        body: [
          "Amazon pide datos de una actividad económica real. Si vendes de forma habitual, tienes que estar dado de alta en el censo de empresarios (modelos 036 o 037) y en el epígrafe del IAE que corresponda, y como autónomo en la Seguridad Social si eres persona física. Una sociedad limita la responsabilidad y suele convenir cuando hay stock, empleados o socios.",
          "Elige la forma pensando en dónde vas a vender: si piensas almacenar en otros países, la estructura fiscal y contable importa desde el primer día.",
        ],
      },
      {
        h2: "2. Alta en Seller Central y verificación",
        body: [
          "El registro pide documento de identidad, datos de la empresa, cuenta bancaria, tarjeta y, a menudo, una videollamada o documentos adicionales. Los datos deben coincidir exactamente con los de tus documentos: las discrepancias son una causa frecuente de bloqueos en la verificación.",
          "El plan Individual cobra por unidad vendida; el Profesional, una cuota mensual. Consulta las tarifas vigentes en la página oficial de precios de Amazon antes de decidir: cambian y no conviene fiarse de cifras antiguas.",
        ],
      },
      {
        h2: "3. Producto, marca y catálogo",
        body: [
          "Si revendes, normalmente añades tu oferta a un ASIN que ya existe. Si fabricas o tienes marca propia, creas fichas nuevas con su código GTIN (o exención) y conviene registrar la marca para acceder a Brand Registry. Algunas categorías exigen aprobación previa y documentación.",
        ],
        bullets: [
          "ASIN: identificador del producto en el catálogo de Amazon",
          "SKU: tu código interno para cada oferta",
          "GTIN/EAN: código de barras que identifica el producto",
          "Categorías restringidas: requieren aprobación y documentos",
        ],
      },
      {
        h2: "4. FBA o FBM",
        body: [
          "Con FBA envías el stock a almacenes de Amazon, que se encarga del envío y las devoluciones a cambio de tarifas de gestión y almacenamiento. Con FBM envías tú. La decisión cambia el margen y también la fiscalidad: si Amazon guarda tu mercancía en otro país, nacen obligaciones de IVA allí.",
        ],
        table: {
          caption: "Obligaciones según dónde está el stock y dónde vendes (orientativo)",
          head: ["Situación", "IVA", "Envases (EPR)", "Seguridad de producto"],
          rows: [
            ["Stock en España, clientes en España", "IVA español en tus declaraciones", "Registro de productores en España", "GPSR y normativa sectorial"],
            ["Stock en España, clientes en otros países UE", "Si solo estás establecido en España: IVA español hasta 10.000 € y después OSS", "EPR en cada país de destino", "GPSR y etiquetado en el idioma del país"],
            ["Stock en almacenes de otros países", "Número de IVA en cada país con stock", "EPR en cada país", "GPSR y normativa sectorial"],
          ],
        },
        cta: { text: "¿No sabes en qué fila estás?", label: "Compruébalo con el evaluador Amazon FBA", href: "/herramientas/evaluador-amazon-fba/" },
      },
      {
        h2: "5. Cumplimiento antes de vender",
        body: [
          "Amazon pide cada vez más pruebas: número de registro de envases en Alemania y Francia, datos del fabricante y de la persona responsable en la UE para el GPSR, marcado CE cuando aplica, y facturas de compra si revendes marcas de terceros. Sin ellos la ficha puede quedar suprimida.",
        ],
      },
      {
        h2: "Ejemplo ilustrativo: un fabricante que empieza con 100 unidades",
        body: [
          "Un fabricante español de cosmética natural quiere probar Amazon.es con 100 unidades. Con FBM puede empezar sin pagar almacenamiento y ver cómo responde el producto; con FBA gana visibilidad en Prime pero asume tarifas de gestión y almacenaje. En ambos casos necesita: alta fiscal, registro de envases en España, ficha con datos GPSR y, por ser cosmético, la documentación del Reglamento de cosméticos. No hay beneficio garantizado: el margen depende de precio, tarifas y publicidad.",
        ],
      },
      {
        h2: "Checklist antes del primer envío",
        body: ["Repasa esta lista antes de mandar mercancía a Amazon:"],
        bullets: [
          "Alta en Hacienda y Seguridad Social, o sociedad constituida",
          "Cuenta de vendedor verificada con datos coherentes",
          "Producto permitido en su categoría y aprobaciones si hacen falta",
          "Registro de envases en España y en cada país donde vendas",
          "Ficha con fabricante, persona responsable en la UE y advertencias",
          "Cálculo de margen con tarifas vigentes, publicidad e IVA",
          "Configuración de Pan-europeo o EFN decidida, sabiendo su efecto fiscal",
        ],
        cta: { text: "Antes de empezar, revisamos contigo qué necesitas.", label: "Pide presupuesto", href: "/presupuesto/" },
      },
    ],
    provider: "directo",
    faqs: [
      {
        q: "¿Puedo vender en Amazon sin ser autónomo?",
        a: "Si la venta es habitual, no. Vender de forma ocasional algún objeto propio no es lo mismo que una actividad económica, que exige alta fiscal.",
      },
      {
        q: "¿Qué es mejor para empezar, FBA o FBM?",
        a: "Depende del producto y del volumen. FBM reduce costes fijos al principio; FBA da visibilidad Prime. Lo importante es saber qué implica cada uno en tarifas e IVA.",
      },
      {
        q: "¿Necesito registrar mi marca?",
        a: "No es obligatorio para vender, pero sí para Brand Registry y para defender tus fichas frente a copias.",
      },
      {
        q: "¿Cómo vender en Amazon desde España a otros países de Europa?",
        a: "Desde Seller Central puedes abrir otros marketplaces europeos. Si estás establecido solo en España y envías solo desde aquí, las ventas a consumidores de otros países de la UE llevan IVA español hasta 10.000 € al año y, por encima, el IVA de cada país por la OSS; ese umbral no se aplica a quien está establecido o tiene stock en otro país, ni a vendedores de fuera de la UE. Si Amazon guarda tu stock fuera, necesitas número de IVA en ese país. Los envases se cumplen país por país; el GPSR es un único reglamento de la UE y solo cambia el idioma exigido. El detalle está en la guía de requisitos para vender en Amazon en Europa.",
      },
    ],
    sources: [S.amazonSell, S.amazonRegister, S.amazonPricing, S.amazonCompliance, S.gpsr, S.rdEnvases],
    related: ["/blog/vender-en-amazon-sin-ser-autonomo/", "/marketplaces/amazon-fba/", "/servicios/asesoria-fiscal-ecommerce/", "/blog/requisitos-vender-amazon-europa/"],
    tools: ["evaluador-amazon-fba", "evaluador-obligaciones-ecommerce"],
    quote: { services: ["tax", "marketplace"], channel: "amazon_fba" },
    review: { ...amazonReview("Comprobar requisitos de registro vigentes y planes de vendedor."), updatedAt: "2026-12-08" },
    article: { publishedAt: day, category: "marketplaces", readingMinutes: 8 },
  }),
  art({
    slug: "motivos-suspension-cuenta-vendedor-amazon",
    navLabel: "Por qué Amazon suspende cuentas de vendedor y cómo recurrir",
    metaTitle: "Por qué Amazon suspende cuentas de vendedor: motivos frecuentes",
    metaDescription:
      "Por qué Amazon suspende o desactiva cuentas de vendedor, cómo leer la notificación, qué incluir en el recurso y qué vías quedan si no funciona.",
    eyebrow: "Guía Amazon",
    h1: "Por qué Amazon puede suspender mi cuenta de vendedor y cómo recurrir",
    intro:
      "Amazon suspende o desactiva cuentas cuando cree que se ha incumplido una política: identidad no verificada, quejas de autenticidad, propiedad intelectual, mal rendimiento, cuentas relacionadas o productos sin requisitos legales. El recurso tiene que responder al motivo concreto de la notificación. Un escrito genérico casi nunca funciona.",
    highlights: [
      "Suprimir un ASIN no es suspender la cuenta",
      "El motivo está en el panel de Estado de la cuenta",
      "El recurso se adapta a cada causa",
      "Nunca abras otra cuenta para eludir la suspensión",
    ],
    sections: [
      {
        h2: "Qué te ha pasado exactamente",
        body: [
          "No es lo mismo una ficha suprimida (falta un dato o un documento en un producto), una restricción de categoría, una retención de fondos o la desactivación de la cuenta entera. Antes de hacer nada, lee la notificación completa y el panel de Estado de la cuenta: ahí aparece la política afectada y, a veces, el plazo.",
        ],
      },
      {
        h2: "Motivos más frecuentes",
        body: ["Estas son las causas que vemos más a menudo:"],
        bullets: [
          "Verificación de identidad o de documentos fallida o pendiente",
          "Quejas de autenticidad: facturas que no acreditan la cadena de suministro",
          "Reclamaciones de propiedad intelectual (marca, diseño, derechos de autor)",
          "Rendimiento: pedidos defectuosos, retrasos o cancelaciones por encima de los objetivos",
          "Infracciones de catálogo: fichas duplicadas o variaciones incorrectas",
          "Cuentas relacionadas con otra suspendida",
          "Manipulación de reseñas",
          "Falta de requisitos legales: IVA, registro de envases, GPSR, productos restringidos",
        ],
      },
      {
        h2: "Cómo preparar el recurso",
        body: [
          "Conserva todas las notificaciones y anota fechas. Reúne pruebas relacionadas con el motivo: facturas de proveedores verificables si se trata de autenticidad, títulos de marca o licencias si es propiedad intelectual, registros si es cumplimiento. Cuando Amazon lo pide, el recurso explica la causa, lo que has corregido y lo que harás para que no se repita, con datos concretos.",
          "No envíes documentos alterados ni facturas que no correspondan: agravan el caso y pueden tener consecuencias legales.",
        ],
        cta: { text: "¿Tienes una suspensión con plazo?", label: "Solicita una revisión jurídica urgente", href: "/soluciones/cuenta-amazon-suspendida/" },
      },
      {
        h2: "Si el recurso interno no funciona",
        body: [
          "El Reglamento (UE) 2019/1150 obliga a las plataformas a explicar los motivos de una suspensión o restricción (artículo 4) y a tener un sistema interno de reclamaciones (artículo 11), y prevé la mediación. El Reglamento de Servicios Digitales añade obligaciones de motivación en algunos casos. Conviene comprobar qué normas se aplican a tu cuenta, qué dicen las condiciones del contrato con Amazon y qué jurisdicción establecen antes de elegir la vía.",
        ],
      },
      {
        h2: "Ejemplo ficticio: desactivación por autenticidad",
        body: [
          "Una tienda de electrónica revende cargadores de una marca conocida. Recibe tres quejas de autenticidad y Amazon desactiva la cuenta. Sus facturas son de un mayorista que no figura como distribuidor autorizado. El recurso que funciona no es explicar que los productos son originales, sino aportar facturas verificables de la cadena de suministro, retirar el inventario dudoso y cambiar el proceso de compra. Aun así, la reactivación no está garantizada.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      {
        q: "¿Cuánto tarda Amazon en responder a un recurso?",
        a: "No hay un plazo fijo publicado para todos los casos. Por eso conviene presentar un recurso completo a la primera.",
      },
      {
        q: "¿Puedo abrir otra cuenta mientras tanto?",
        a: "No. Abrir otra cuenta para eludir una suspensión infringe las políticas de Amazon y suele acabar en la desactivación de ambas.",
      },
      {
        q: "¿Qué pasa con mi dinero y mi stock?",
        a: "Amazon puede retener fondos durante un tiempo. El stock en FBA puede retirarse o eliminarse según la situación. Tienes una página específica sobre fondos retenidos.",
      },
    ],
    sources: [S.p2b, S.dsa, S.amazonCompliance],
    related: ["/soluciones/cuenta-amazon-suspendida/", "/soluciones/fondos-retenidos-amazon/", "/servicios/abogados-ecommerce/"],
    tools: ["auditoria-juridica-tienda-online"],
    quote: { services: ["legal"], channel: "amazon_fba" },
    review: amazonReview("Comprobar aplicabilidad de arts. 4 y 11 P2B y del art. 17 DSA a cuentas de vendedor."),
    article: { publishedAt: day, category: "juridico", readingMinutes: 7 },
  }),
  art({
    slug: "optimizar-anuncios-productos-amazon",
    navLabel: "Fichas y anuncios en Amazon: lo que puedes y no puedes decir",
    metaTitle: "Optimizar fichas de Amazon sin incumplir la ley",
    metaDescription:
      "Mejora títulos, imágenes y anuncios en Amazon sin riesgos legales: alegaciones, marcas ajenas, precios tachados, mensajes ecológicos, GPSR y etiquetado.",
    eyebrow: "Guía Amazon",
    h1: "Cómo optimizar mis fichas y anuncios en Amazon sin meterme en problemas legales",
    intro:
      "Una ficha que vende bien es clara, completa y creíble. Una ficha que te da problemas promete lo que no puede probar, usa marcas ajenas, tacha precios que nunca aplicaste o le falta la información de seguridad. No gestionamos campañas de publicidad, pero sí revisamos que lo que publicas cumpla la ley y las políticas de Amazon.",
    highlights: [
      "Título y atributos completos: menos supresiones",
      "Alegaciones que puedas demostrar",
      "Marcas ajenas solo cuando la ley lo permite",
      "Datos GPSR y advertencias en la ficha",
    ],
    sections: [
      {
        h2: "Lo básico que pide Amazon",
        body: [
          "Título según la guía de estilo de la categoría, atributos completos, imágenes con fondo blanco en la principal y viñetas que describan el producto. Las fichas incompletas se muestran peor y las que incumplen el formato se suprimen. La guía de cada categoría está en Seller Central.",
        ],
      },
      {
        h2: "Alegaciones: si no lo puedes probar, no lo digas",
        body: [
          "Afirmaciones de salud, eficacia o resultados («elimina el 99 % de las bacterias», «cura», «hipoalergénico») necesitan pruebas y, en algunos productos, están reguladas o prohibidas. En cosméticos, alimentos y complementos hay normas específicas.",
          "Los mensajes ecológicos genéricos («eco», «respetuoso con el medio ambiente», «neutro en carbono») quedan muy limitados por la Directiva (UE) 2024/825, que los Estados aplican desde el 27 de septiembre de 2026. Solo valen si se pueden demostrar y, en muchos casos, si se basan en un sistema de certificación reconocido.",
        ],
      },
      {
        h2: "Marcas ajenas en títulos y palabras clave",
        body: [
          "Usar la marca de otro en el título o en las palabras clave para atraer búsquedas puede infringir sus derechos de marca y las políticas de Amazon. Solo se admite en usos descriptivos legítimos, como indicar compatibilidad («compatible con…»), y con cuidado de no sugerir relación comercial.",
        ],
      },
      {
        h2: "Precios, descuentos y ofertas",
        body: [
          "Si anuncias una rebaja, el precio anterior de referencia debe ser el más bajo que hayas aplicado en los 30 días anteriores, según la normativa de consumo que traspuso la Directiva Ómnibus. Tachar un precio inflado es una práctica desleal.",
        ],
      },
      {
        h2: "Información de seguridad y etiquetado",
        body: [
          "El GPSR exige que la ficha identifique al fabricante, a la persona responsable en la UE si el fabricante está fuera, el producto y sus advertencias en el idioma del país. La falta de estos datos es hoy una de las causas más habituales de supresión.",
        ],
        cta: { text: "¿Tu catálogo cumple el GPSR?", label: "Revísalo con el evaluador gratuito", href: "/herramientas/evaluador-gpsr/" },
      },
      {
        h2: "Checklist de una ficha sin riesgos",
        body: ["Antes de publicar o cambiar una ficha:"],
        bullets: [
          "Cada alegación tiene una prueba guardada",
          "Ninguna marca ajena salvo uso descriptivo legítimo",
          "Precio anterior real si anuncias descuento",
          "Fabricante, persona responsable y advertencias visibles",
          "Etiquetado y manual en el idioma del país de venta",
          "Imágenes y textos propios o con licencia",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      {
        q: "¿Gestionáis mis campañas de Amazon Ads?",
        a: "No. Revisamos el contenido de fichas y anuncios desde el punto de vista legal. Para la gestión de campañas necesitas una agencia especializada.",
      },
      {
        q: "¿Puedo usar «compatible con» y una marca?",
        a: "En principio sí, si es verdad, es necesario para describir el producto y no sugiere una relación con el titular de la marca.",
      },
    ],
    sources: [S.gpsr, S.greenTransition, S.omnibus, S.trlgdcu, S.trademarkReg],
    related: ["/servicios/gpsr-seguridad-productos/", "/servicios/abogados-ecommerce/", "/blog/motivos-suspension-cuenta-vendedor-amazon/"],
    tools: ["evaluador-gpsr", "auditoria-juridica-tienda-online"],
    quote: { services: ["legal", "gpsr"], channel: "amazon_fba" },
    review: amazonReview("Comprobar fecha de aplicación de la Directiva 2024/825 en España y norma española de precio anterior."),
    article: { publishedAt: day, category: "juridico", readingMinutes: 6 },
  }),
  art({
    slug: "hacerme-competencia-mismo-amazon",
    navLabel: "¿Puedo hacerme la competencia a mí mismo en Amazon?",
    metaTitle: "Competir contigo mismo en Amazon: ASIN, marcas y cuentas",
    metaDescription:
      "Dos ofertas del mismo producto, ASIN duplicados, varias marcas o varias cuentas de vendedor: qué permite Amazon, qué no y cuándo separar marcas o sociedades.",
    eyebrow: "Guía Amazon",
    h1: "¿Puedo hacerme la competencia a mí mismo en Amazon? ASIN, cuentas y marcas",
    intro:
      "Competir contigo mismo no es ilegal, pero hay formas de hacerlo que Amazon prohíbe. Vender dos productos realmente distintos con dos marcas es legítimo. Duplicar el mismo producto en fichas distintas para ocupar más resultados, o abrir otra cuenta para lo mismo, no lo es y puede acabar en suspensión.",
    highlights: [
      "Un producto, un ASIN",
      "Variaciones solo para variantes reales",
      "Varias cuentas solo con necesidad comercial legítima",
      "Marcas y sociedades separadas, con contratos claros",
    ],
    sections: [
      {
        h2: "Cómo funciona el catálogo",
        body: [
          "En Amazon cada producto tiene una sola página (un ASIN) y los vendedores añaden sus ofertas a esa página. Si vendes lo mismo que ya existe, añades tu oferta. Crear una página nueva para un producto idéntico es una ficha duplicada y va contra las políticas.",
          "Las variaciones (talla, color) agrupan versiones reales de un mismo producto. Usarlas para mezclar productos distintos y sumar reseñas también está prohibido.",
        ],
      },
      {
        h2: "Varias cuentas de vendedor",
        body: [
          "La regla general de Amazon es una cuenta por vendedor y región. Admite cuentas adicionales cuando hay una necesidad comercial legítima, como marcas gestionadas por sociedades distintas, y siempre que todas estén en buen estado. Comprueba la política vigente antes de abrir otra cuenta: las condiciones cambian.",
          "Amazon vincula cuentas por datos compartidos. Si una se suspende, las relacionadas pueden verse afectadas. Abrir una cuenta para eludir una sanción está prohibido.",
        ],
      },
      {
        h2: "Cuándo tiene sentido separar marcas o sociedades",
        body: [
          "Separar tiene sentido cuando los productos, el público o los socios son distintos, o cuando quieres aislar riesgos. Entonces hay que ordenar quién es titular de cada marca, si hay licencias entre sociedades, cómo se facturan los servicios y existencias entre ellas y cómo se reparte la publicidad. Sin eso, la separación es solo aparente.",
          "Si trabajas con distribuidores que también venden en Amazon, recuerda que en la UE restringir las ventas online de un distribuidor suele ser una restricción grave según el Reglamento de acuerdos verticales. Hay fórmulas lícitas, como la distribución selectiva, pero hay que diseñarlas bien.",
        ],
        table: {
          caption: "Ejemplos hipotéticos",
          head: ["Situación", "¿Es aceptable?", "Por qué"],
          rows: [
            ["Dos marcas con productos realmente distintos", "Sí", "Son productos diferentes con su propio ASIN"],
            ["Mismo producto, dos fichas con títulos distintos", "No", "Es una ficha duplicada"],
            ["Oferta FBA y FBM del mismo producto en el mismo ASIN", "Sí", "Son dos ofertas sobre la misma página"],
            ["Segunda cuenta para vender lo mismo con otro nombre", "No", "Sin necesidad legítima, infringe la política de cuentas"],
          ],
        },
        cta: { text: "Revisamos tu estructura de cuentas, marcas y catálogo antes de que tengas una incidencia.", label: "Pide una revisión", href: "/presupuesto/" },
      },
    ],
    provider: "directo",
    faqs: [
      {
        q: "¿Mis campañas pueden competir entre sí?",
        a: "Pueden solaparse en las mismas búsquedas. La gestión publicitaria no es nuestro servicio, pero sí revisamos que la estructura de marcas y cuentas cumpla las políticas.",
      },
      {
        q: "Tengo dos sociedades. ¿Puede cada una tener su cuenta?",
        a: "Puede ser una necesidad legítima si son negocios reales y distintos. Conviene documentarlo y revisar la política vigente.",
      },
    ],
    sources: [S.amazonCompliance, S.vbe, S.trademarkReg],
    related: ["/blog/motivos-suspension-cuenta-vendedor-amazon/", "/servicios/abogados-ecommerce/", "/soluciones/cuenta-amazon-suspendida/"],
    tools: ["auditoria-juridica-tienda-online"],
    quote: { services: ["legal"], channel: "amazon_fba" },
    review: amazonReview("Comprobar política vigente de cuentas múltiples de Amazon."),
    article: { publishedAt: day, category: "juridico", readingMinutes: 6 },
  }),
  art({
    slug: "enviar-productos-almacenes-amazon-fba",
    navLabel: "Enviar productos a Amazon FBA sin incidencias",
    metaTitle: "Enviar productos a Amazon FBA: requisitos y errores",
    metaDescription:
      "Cómo preparar un envío a Amazon FBA: etiquetas, embalaje, mercancías peligrosas, envíos a otros países y lo que cambia en IVA e Intrastat al mover stock.",
    eyebrow: "Guía Amazon",
    h1: "Cómo enviar productos a los almacenes de Amazon FBA sin incidencias",
    intro:
      "Un envío a FBA se crea en Seller Central, se prepara con las etiquetas y el embalaje que pide Amazon y se entrega en el almacén asignado. Las incidencias suelen venir de etiquetas mal puestas, cajas que no cumplen los requisitos, productos peligrosos sin declarar o envíos a otro país sin pensar en el IVA.",
    highlights: [
      "Etiqueta de producto (FNSKU) y de caja",
      "Embalaje según los requisitos de Amazon",
      "Mercancías peligrosas: revisión previa",
      "Enviar a otro país es una operación con IVA",
    ],
    sections: [
      {
        h2: "Los pasos del envío",
        body: [
          "Creas el envío en Seller Central, indicas productos y cantidades, Amazon te asigna almacén, imprimes las etiquetas de producto y de caja, y entregas con el transportista asociado de Amazon o con el tuyo. Los requisitos detallados de preparación están en la ayuda de Seller Central y cambian con frecuencia.",
        ],
        bullets: [
          "Etiqueta FNSKU en cada unidad, salvo que uses el código del fabricante cuando se admite",
          "Etiqueta de caja con el número de envío",
          "Embalaje y pesos máximos según los requisitos vigentes",
          "Productos que requieren preparación especial: líquidos, frágiles, lotes",
        ],
      },
      {
        h2: "Mercancías peligrosas",
        body: [
          "Baterías de litio, aerosoles, perfumes y muchos productos químicos se consideran mercancías peligrosas. Amazon pide fichas de seguridad y puede rechazar o retener el envío. Revisa antes si tu producto entra en esta categoría.",
        ],
      },
      {
        h2: "Si el almacén está en otro país",
        body: [
          "Enviar tu propio stock de un almacén español a uno de otro Estado miembro es, a efectos de IVA, una transferencia de bienes: una entrega intracomunitaria en España y una adquisición intracomunitaria en destino. Necesitas número de IVA en el país de llegada, declararlo en el modelo 349 y, si superas los umbrales, en Intrastat.",
          "Si el destino es Reino Unido, además hay aduana, EORI e importación.",
        ],
        cta: { text: "¿Vas a activar almacenes en otros países?", label: "Comprueba dónde necesitarás registros", href: "/herramientas/evaluador-amazon-fba/" },
      },
      {
        h2: "Contrato con el transportista",
        body: [
          "Si usas tu propio transportista, revisa quién responde de pérdidas y daños y con qué límites. En el transporte internacional por carretera se aplica el Convenio CMR, con límites de indemnización por peso que pueden no cubrir el valor de tu mercancía.",
        ],
      },
    ],
    provider: "mixto",
    faqs: [
      {
        q: "¿Os ocupáis del transporte o la preparación del envío?",
        a: "No. Revisamos la parte fiscal, contractual y de cumplimiento: IVA del traslado, registros, contratos con transportistas y requisitos legales del producto.",
      },
      {
        q: "¿Cada envío a un almacén de otro país lleva IVA?",
        a: "Es una operación que se declara, aunque normalmente sin coste final si estás registrado en destino. Lo que no puede faltar es el número de IVA allí.",
      },
    ],
    sources: [S.amazonFba, S.ivaDirective, S.liva, S.aeatIntrastat],
    related: ["/blog/stock-amazon-otros-paises-iva/", "/servicios/intrastat-roi-vies/", "/marketplaces/amazon-paneuropeo/"],
    tools: ["evaluador-amazon-fba"],
    quote: { services: ["vat"], channel: "amazon_paneu" },
    review: amazonReview("Comprobar umbrales Intrastat vigentes."),
    article: { publishedAt: day, category: "marketplaces", readingMinutes: 5 },
  }),
  art({
    slug: "comisiones-gastos-almacenaje-amazon-fba",
    navLabel: "Comisiones y gastos de almacenamiento de Amazon FBA",
    metaTitle: "Comisiones y almacenaje de Amazon FBA: cómo controlarlos",
    metaDescription:
      "Qué te cobra Amazon (plan, comisión, logística, almacenamiento, inventario antiguo), cómo calcular el margen sin IVA y cómo tratar sus facturas.",
    eyebrow: "Guía Amazon",
    h1: "Cómo controlar las comisiones y los gastos de almacenamiento de Amazon FBA",
    intro:
      "Amazon cobra por varios conceptos a la vez y cada uno tiene su base: una cuota de plan, una comisión por cada venta según la categoría, tarifas de gestión logística por peso y tamaño, almacenamiento por volumen y mes, recargos por inventario antiguo y otros cargos. El margen real solo se ve si se reconcilia todo por SKU, con el IVA bien tratado.",
    highlights: [
      "Cada tarifa tiene su base y su calendario",
      "Calcula el margen sin IVA",
      "Las facturas de Amazon llevan inversión del sujeto pasivo",
      "Reclama los cargos erróneos",
    ],
    sections: [
      {
        h2: "Qué te cobra Amazon",
        body: ["Estos son los conceptos habituales. Las cuantías concretas están en la página oficial de tarifas y cambian varias veces al año, por eso aquí no las fijamos."],
        table: {
          caption: "Conceptos habituales de coste en Amazon (sin cifras: consulta las tarifas vigentes)",
          head: ["Concepto", "Base de cálculo", "Dónde lo ves"],
          rows: [
            ["Plan Individual o Profesional", "Por unidad vendida o cuota mensual", "Liquidaciones"],
            ["Comisión por venta", "Porcentaje del precio total según categoría, con mínimo", "Informe de transacciones"],
            ["Gestión logística FBA", "Peso y dimensiones del paquete", "Informe de tarifas por SKU"],
            ["Almacenamiento", "Volumen ocupado y mes (más caro en temporada alta)", "Informe de almacenamiento"],
            ["Inventario envejecido", "Recargo por unidades almacenadas mucho tiempo", "Informe de antigüedad del inventario"],
            ["Devoluciones, retiradas y eliminaciones", "Por unidad", "Informes de retirada"],
            ["Publicidad", "Coste por clic", "Amazon Ads"],
          ],
        },
      },
      {
        h2: "Ejemplo ilustrativo de margen",
        body: [
          "Supongamos un producto vendido en España a 24,20 € con IVA del 21 %. El ingreso sin IVA son 20 €. Si el producto te cuesta 7 €, las tarifas de Amazon suman 5 € sin IVA, la publicidad 2 € y el transporte y almacenaje 1 €, te quedan 5 € de margen de contribución antes de otros gastos de la empresa. Son cifras hipotéticas: lo útil es el método, no el resultado.",
          "El error más común es calcular sobre el precio con IVA. El IVA que cobras no es tuyo: lo ingresas a Hacienda. Y la comisión por venta se calcula sobre el precio total, IVA incluido, lo que conviene tener presente.",
        ],
      },
      {
        h2: "Las facturas de Amazon y el IVA",
        body: [
          "Las tarifas de vendedor en Europa las factura normalmente una sociedad de Amazon establecida en Luxemburgo. Si estás dado de alta en el IVA y en el ROI, esas facturas suelen ir sin IVA y tú aplicas la inversión del sujeto pasivo en el modelo 303 y las declaras en el 349. Si no estás en el ROI, Amazon puede repercutirte IVA español. Revisa cómo te llegan.",
        ],
        cta: { text: "¿No cuadran tus liquidaciones con tus declaraciones?", label: "Pide un diagnóstico fiscal de tu cuenta", href: "/servicios/asesoria-fiscal-ecommerce/" },
      },
      {
        h2: "Cómo reducir sorpresas",
        body: ["Lo que mejor funciona en la práctica:"],
        bullets: [
          "Revisar cada mes el informe de tarifas por SKU",
          "Comprobar que peso y dimensiones registrados son los reales",
          "Retirar o liquidar a tiempo el inventario que no rota",
          "Planificar el stock antes de la temporada alta de almacenamiento",
          "Reclamar en Seller Central los cargos o reembolsos erróneos",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      {
        q: "¿Dónde veo las tarifas actuales?",
        a: "En la página oficial de precios de Amazon para vendedores y en tu Seller Central. Cambian con frecuencia.",
      },
      {
        q: "¿Puedo deducirme el IVA de las facturas de Amazon?",
        a: "Si llevan inversión del sujeto pasivo, lo declaras y lo deduces en el mismo modelo 303. Si te repercuten IVA español, es deducible con los requisitos generales.",
      },
    ],
    sources: [S.amazonPricing, S.amazonFba, S.liva],
    related: ["/blog/es-rentable-vender-en-amazon/", "/servicios/asesoria-fiscal-ecommerce/", "/marketplaces/amazon-fba/", "/blog/gestion-stock-inventario-amazon-fba/"],
    tools: ["evaluador-amazon-fba", "calculadora-iva-paises-ue"],
    quote: { services: ["tax"], channel: "amazon_fba" },
    review: amazonReview("Comprobar entidad facturadora de Amazon y base de la comisión por venta."),
    article: { publishedAt: day, category: "fiscalidad", readingMinutes: 6 },
  }),
  art({
    slug: "gestion-stock-inventario-amazon-fba",
    navLabel: "Gestionar el stock en Amazon FBA",
    metaTitle: "Gestión de stock en Amazon FBA: reposición y excedentes",
    metaDescription:
      "Cuándo reponer en Amazon FBA, cómo evitar excedentes y recargos, y qué efectos fiscales tienen retiradas, eliminaciones, pérdidas y stock en otros países.",
    eyebrow: "Guía Amazon",
    h1: "Cómo gestionar eficientemente el stock de productos en Amazon FBA",
    intro:
      "Tener poco stock te hace perder ventas; tener demasiado te cuesta almacenamiento y recargos. La reposición se calcula con tu venta diaria, el plazo de reposición y un margen de seguridad. Y cada movimiento de stock (traslado a otro país, retirada, eliminación, pérdida) tiene efectos contables y fiscales.",
    highlights: [
      "Punto de pedido: venta diaria × plazo + seguridad",
      "Los excedentes se pagan en recargos",
      "Retirar, liquidar o eliminar: cada opción cuenta",
      "Stock en otros países: IVA allí",
    ],
    sections: [
      {
        h2: "Cuándo reponer",
        body: [
          "Una fórmula sencilla: unidades que vendes al día multiplicadas por los días que tardas en reponer (fabricación, transporte y recepción en el almacén), más un stock de seguridad. Si vendes 10 unidades diarias y tardas 30 días en reponer, el punto de pedido está alrededor de 300 unidades más tu margen de seguridad. Amazon aplica además límites de capacidad que conviene vigilar.",
        ],
      },
      {
        h2: "Excedentes e inventario antiguo",
        body: [
          "El inventario que no rota acaba pagando recargos. Tienes tres salidas: retirarlo a tu almacén, liquidarlo o pedir su eliminación. La eliminación no es gratis ni neutra: si destruyes mercancía, conviene documentarlo para justificar la baja de existencias en contabilidad.",
        ],
      },
      {
        h2: "Pérdidas, daños y reembolsos",
        body: [
          "Si Amazon pierde o daña unidades en su almacén, te corresponde un reembolso según sus políticas. Revisa los informes de inventario y reclama lo que falte. El tratamiento de esos reembolsos en el IVA y en el impuesto sobre beneficios conviene revisarlo con tu asesor.",
        ],
      },
      {
        h2: "Stock repartido en varios países",
        body: [
          "Con el programa paneuropeo o con inventario en varios países, cada almacén con stock tuyo te obliga a tener número de IVA en ese país. Antes de activarlo, decide si te compensa en ventas.",
        ],
        cta: { text: "¿Tu stock ya está en almacenes de otros países?", label: "Lee qué IVA te corresponde", href: "/blog/stock-amazon-otros-paises-iva/" },
      },
    ],
    provider: "mixto",
    faqs: [
      {
        q: "¿Os ocupáis de gestionar mi inventario?",
        a: "No gestionamos stock ni logística. Revisamos las consecuencias fiscales y contables de tus decisiones de inventario.",
      },
      {
        q: "¿Puedo evitar que Amazon mueva mi stock a otros países?",
        a: "Sí, desactivando el programa paneuropeo y limitando el inventario a almacenes españoles, con plazos de entrega más largos a otros países.",
      },
    ],
    sources: [S.amazonFba, S.amazonFbaEurope, S.ivaDirective],
    related: ["/blog/comisiones-gastos-almacenaje-amazon-fba/", "/marketplaces/amazon-paneuropeo/", "/servicios/iva-internacional/"],
    tools: ["evaluador-amazon-fba"],
    quote: { services: ["vat", "tax"], channel: "amazon_paneu" },
    review: amazonReview("Revisar tratamiento fiscal de reembolsos por pérdidas y de eliminaciones."),
    article: { publishedAt: day, category: "marketplaces", readingMinutes: 5 },
  }),
  art({
    slug: "requisitos-vender-amazon-europa",
    navLabel: "Requisitos para vender en Amazon Europa",
    metaTitle: "Requisitos para vender en Amazon Europa desde España",
    metaDescription:
      "Qué necesitas para vender en Amazon Francia, Alemania, Italia y Reino Unido desde España: IVA según dónde esté el stock, EPR por país, GPSR, idioma y aduanas.",
    eyebrow: "Guía Amazon · Expansión",
    h1: "Requisitos para vender en Amazon Europa: Francia, Alemania, Italia y Reino Unido",
    intro:
      "Abrir una ficha en otro marketplace europeo no te obliga por sí solo a registrarte allí a efectos de IVA. Lo que decide es dónde está tu stock y a quién vendes. Lo que sí necesitas casi siempre es cumplir la EPR del país de destino, el GPSR y el etiquetado en su idioma. Reino Unido, fuera de la UE, va aparte.",
    highlights: [
      "Venta desde España: IVA español u OSS",
      "Stock en el país: número de IVA local",
      "EPR en cada país donde llegan tus envases",
      "Reino Unido: aduanas, EORI e IVA británico",
    ],
    sections: [
      {
        h2: "Vender desde España o almacenar fuera",
        body: [
          "Con la Red Europea de Logística (EFN) el stock sale de España: mientras no superes 10.000 € de ventas a consumidores de otros países de la UE cobras IVA español; por encima, IVA del país del cliente declarado por la OSS. Con el programa paneuropeo, Amazon guarda tu mercancía en varios países y cada uno te exige número de IVA propio. La OSS no sustituye esos registros.",
        ],
      },
      {
        h2: "Comparativa por país",
        body: ["Resumen orientativo de lo que suele exigirse a un vendedor establecido en España:"],
        table: {
          caption: "Requisitos orientativos por país (verifica cada caso)",
          head: ["País", "IVA si hay stock allí", "EPR envases", "Seguridad y etiquetado", "Primer paso"],
          rows: [
            ["Francia", "Número de IVA francés", "Identificador único (IDU) y Triman", "GPSR, francés obligatorio", "Pedir el IDU de envases"],
            ["Alemania", "Número de IVA alemán", "LUCID y sistema dual", "GPSR, alemán", "Registrarse en LUCID antes de vender"],
            ["Italia", "Partita IVA", "CONAI y etiquetado ambiental", "GPSR, italiano", "Revisar etiquetado ambiental"],
            ["Reino Unido", "VAT británico si hay stock en GB", "EPR británica propia", "Normas británicas en GB; UE en Irlanda del Norte", "EORI e importación"],
          ],
        },
        cta: { text: "Antes de activar Pan-europeo, comprueba dónde necesitarás registros.", label: "Usa el evaluador Amazon FBA", href: "/herramientas/evaluador-amazon-fba/" },
      },
      {
        h2: "Dos ejemplos hipotéticos",
        body: [
          "Una tienda de Valencia vende en Amazon.fr y Amazon.de con EFN, enviando desde España, y vende 25.000 € al año a consumidores de esos países. Necesita OSS para el IVA, IDU en Francia y LUCID en Alemania. No necesita número de IVA francés ni alemán.",
          "La misma tienda activa Pan-europeo y Amazon lleva stock a Alemania y Polonia. Ahora necesita además número de IVA en Alemania y en Polonia, declarar los traslados y las ventas locales en cada país.",
        ],
      },
      {
        h2: "Las guías de cada país",
        body: [
          "Tienes el detalle en las guías de Amazon Francia, Alemania, Italia y Reino Unido. Si tu empresa está fuera de España y quiere vender aquí, mira nuestras páginas de representación EPR, representación fiscal y GPSR.",
        ],
        cta: { text: "Empresa extranjera que vende en España:", label: "representante autorizado de envases", href: "/servicios/representante-autorizado-epr/" },
      },
    ],
    provider: "mixto",
    faqs: [
      {
        q: "¿Abrir el marketplace francés me obliga a darme de alta en el IVA francés?",
        a: "No por sí solo. Te obliga si tienes stock en Francia o haces operaciones locales allí.",
      },
      {
        q: "¿La OSS cubre el Pan-europeo?",
        a: "No. La OSS cubre las ventas a distancia desde otro país, no las ventas desde un almacén situado en el país del cliente.",
      },
    ],
    sources: [S.amazonEurope, S.amazonFbaEurope, S.amazonGlobal, S.amazonCompliance, S.govukMarketplace, S.ossPortal],
    related: ["/blog/requisitos-vender-amazon-francia/", "/blog/requisitos-vender-amazon-alemania/", "/blog/requisitos-vender-amazon-italia/"],
    tools: ["evaluador-amazon-fba", "calculadora-costes-expansion"],
    quote: { services: ["vat", "epr"], channel: "amazon_paneu", markets: ["FR", "DE", "IT", "GB"] },
    review: amazonReview("Comprobar condiciones vigentes de EFN y Pan-europeo y EPR británica."),
    article: { publishedAt: day, category: "marketplaces", readingMinutes: 7 },
  }),
  art({
    slug: "requisitos-vender-amazon-francia",
    navLabel: "Requisitos para vender en Amazon Francia desde España",
    metaTitle: "Vender en Amazon Francia desde España: IVA, IDU y Triman",
    metaDescription:
      "Qué necesita un vendedor español para Amazon.fr: IVA según el stock, identificador único (IDU) de la REP, Triman, GPSR y fichas en francés. Con checklist.",
    eyebrow: "Guía Amazon · Francia",
    h1: "Requisitos para vender en Amazon Francia desde España",
    intro:
      "Para vender en Amazon.fr desde España lo imprescindible es el identificador único (IDU) de la responsabilidad ampliada del productor para tus envases y productos, la información en francés y el GPSR. El IVA francés solo hace falta si tu stock está en Francia o haces operaciones locales; si envías desde España, normalmente basta la OSS.",
    highlights: [
      "IDU por cada filière REP",
      "Logotipo Triman e información de reciclaje",
      "IVA francés solo con stock en Francia",
      "Fichas, etiquetas y manuales en francés",
    ],
    sections: [
      {
        h2: "REP: el identificador único",
        body: [
          "En Francia cada categoría de responsabilidad ampliada (envases, aparatos eléctricos, textil, muebles, juguetes, entre otras) tiene su propio éco-organisme. Al adherirte obtienes un identificador único (IDU) que debes mostrar en tus condiciones de venta y que Amazon te pide. Los marketplaces responden si el vendedor no acredita su cumplimiento.",
          "La normativa francesa exige además que el productor establecido fuera de Francia designe un mandataire para la REP. Con el Reglamento (UE) 2025/40 esa designación se generaliza para los envases.",
        ],
      },
      {
        h2: "Triman e información al consumidor",
        body: [
          "Los productos sujetos a REP que se venden en Francia llevan el logotipo Triman y la información sobre cómo separar los residuos. Es una exigencia propia de Francia que conviene preparar con el fabricante del envase.",
        ],
      },
      {
        h2: "IVA",
        body: [
          "Envío desde España a consumidores franceses: IVA español hasta el umbral conjunto de 10.000 € y, por encima, IVA francés declarado por la OSS. Stock en Francia: número de IVA francés y declaraciones allí. Las empresas de fuera de la UE necesitan además representante fiscal en Francia.",
        ],
      },
      {
        h2: "Checklist para Amazon.fr",
        body: ["Antes de activar el marketplace francés:"],
        bullets: [
          "IDU de envases y de cada categoría REP que te afecte",
          "Triman e información de reciclaje en el embalaje",
          "OSS o número de IVA francés según dónde esté el stock",
          "Ficha, etiquetas y manual en francés",
          "Datos del fabricante y de la persona responsable en la UE",
        ],
        cta: { text: "¿Te falta el IDU o no sabes cuántos necesitas?", label: "Pide presupuesto de EPR en Francia", href: "/servicios/epr-registro-envases/" },
      },
    ],
    provider: "colaborador",
    faqs: [
      {
        q: "¿Amazon declara la REP francesa por mí?",
        a: "Amazon puede ofrecer servicios para algunas categorías, pero el IDU y la obligación son tuyos. Si vendes también por tu web, nadie lo hace por ti.",
      },
      {
        q: "Solo vendo en Amazon.fr con EFN. ¿Necesito IVA francés?",
        a: "Normalmente no, porque el stock sale de España. Usas el IVA español o la OSS según el umbral.",
      },
    ],
    sources: [S.ademe, S.impots, S.ppwr, S.amazonCompliance, S.gpsr],
    related: ["/paises/francia/", "/servicios/epr-registro-envases/", "/blog/requisitos-vender-amazon-europa/"],
    tools: ["evaluador-epr-envases", "evaluador-amazon-fba"],
    quote: { services: ["epr", "vat"], markets: ["FR"], channel: "amazon_paneu" },
    review: amazonReview("Comprobar art. L.541-10-9 Code de l'environnement (mandataire y marketplaces) y alcance de Triman."),
    article: { publishedAt: day, category: "envases-producto", readingMinutes: 5 },
  }),
  art({
    slug: "requisitos-vender-amazon-alemania",
    navLabel: "Requisitos para vender en Amazon Alemania desde España",
    metaTitle: "Vender en Amazon Alemania desde España: IVA y LUCID",
    metaDescription:
      "Qué necesitas para vender en Amazon Alemania desde España: IVA alemán u OSS, LUCID y sistema dual, representante autorizado de envases, RAEE, pilas y GPSR.",
    eyebrow: "Guía Amazon · Alemania",
    h1: "Vender en Amazon Alemania desde España: IVA, envases y requisitos de producto",
    intro:
      "Para vender en Amazon Alemania desde España hacen falta tres cosas antes de la primera venta: el registro de envases en LUCID con un sistema dual, un representante autorizado en Alemania para la responsabilidad del productor (obligatorio desde el 12 de agosto de 2026 si vendes desde fuera y sin sucursal alemana) y una decisión sobre el IVA, que depende de dónde esté el stock. Con envíos desde España suele bastar la OSS; con stock en Alemania hace falta número de IVA alemán. Aparatos eléctricos, pilas y GPSR añaden registros y datos propios.",
    highlights: [
      "LUCID y sistema dual antes de la primera venta",
      "Representante autorizado en Alemania desde el 12 de agosto de 2026",
      "OSS si envías desde España; número de IVA alemán con stock allí",
      "Aparatos eléctricos, pilas y GPSR: registros y datos propios",
    ],
    sections: [
      {
        h2: "Qué necesitas según dónde esté tu stock",
        body: [
          "Amazon comprueba el registro de envases antes de dejarte vender y no permite ofrecer productos envasados sin esa prueba. Lo que cambia entre un caso y otro es el IVA.",
        ],
        table: {
          caption: "Vender en Amazon.de desde España: obligaciones según el stock",
          head: ["Situación", "IVA", "Envases", "Producto"],
          rows: [
            ["Envías desde España a consumidores alemanes (FBM o red europea de logística)", "Si estás establecido solo en España: IVA español hasta 10.000 € de ventas a distancia en la UE y, por encima, IVA alemán por la OSS", "LUCID, sistema dual y representante autorizado", "Aparatos eléctricos, pilas y GPSR según el producto"],
            ["Stock en Alemania (por ejemplo, Pan-europeo)", "Número de IVA alemán y declaraciones en Alemania; la OSS no cubre estas ventas", "LUCID, sistema dual y representante autorizado", "Aparatos eléctricos, pilas y GPSR según el producto"],
          ],
        },
      },
      {
        h2: "IVA: OSS o número de IVA alemán",
        body: [
          "Si estás establecido solo en España y envías solo desde aquí a consumidores alemanes, esas ventas suman con las del resto de la UE: hasta 10.000 € al año se aplica el IVA español y, por encima, el IVA alemán, que se declara en España por la OSS con el modelo 369 sin registrarte en Alemania. Ese umbral no vale para vendedores de fuera de la UE, donde el marketplace suele ser el proveedor presunto, ni para quien tiene establecimientos o stock en otros países.",
          "Si el stock está en Alemania, las ventas a clientes alemanes son operaciones internas alemanas. Necesitas número de IVA alemán, que gestiona una oficina tributaria asignada a las empresas españolas, y declaraciones allí. La OSS no cubre las ventas desde un almacén situado en el país del cliente. Además, cada traslado de tu stock de España a Alemania es una operación intracomunitaria que se declara en España en el modelo 349.",
        ],
        cta: { text: "Para declarar los traslados de stock tienes que estar en el ROI:", label: "Cómo se pide el alta en el ROI", href: "/blog/alta-en-el-roi/" },
      },
      {
        h2: "Envases: LUCID, sistema dual y representante autorizado",
        body: [
          "La ley alemana trata como productor a quien vende envases vacíos o productos envasados a usuarios finales en Alemania, también si envía desde España. El primer paso es el registro en LUCID, el registro de la Zentrale Stelle: es gratuito, lo hace el propio productor y no se puede delegar, y los marketplaces comprueban que existe antes de dejarte vender.",
          "El segundo es el sistema dual. Los envases que acaban en hogares requieren participar en un sistema, y el embalaje de envío siempre está sujeto a esa participación, sin excepciones: cuentan las cajas y los rellenos con los que mandas cada pedido, no solo el envase del producto. El sistema cobra según material y peso.",
          "El tercero es nuevo. Desde el 12 de agosto de 2026, una empresa con sede en el extranjero y sin sucursal en Alemania que vende envases vacíos o productos envasados directamente a usuarios finales alemanes tiene que designar un representante autorizado. Debe tener domicilio o sucursal en Alemania, firmar un contrato escrito en alemán (solo se puede designar uno) y constar en LUCID desde el primer registro; si ya estabas registrado, LUCID te lo pide al entrar. Asume las obligaciones de responsabilidad ampliada del productor, salvo el registro en LUCID, que sigue siendo tuyo.",
          "A comienzos de diciembre de 2026, el Consejo y el Parlamento Europeo alcanzaron un acuerdo provisional para suspender la obligación del representante autorizado a los productores que pongan menos de una tonelada de envases al año en un Estado miembro. Está pendiente de adopción formal y publicación: hasta entonces no es derecho aplicable, y las páginas de la ZSVR que consultamos el 8 de diciembre de 2026 todavía no prevén excepciones.",
          "La declaración de exhaustividad (Vollständigkeitserklärung) la presentan quienes alcanzan o superan al año 80 toneladas de vidrio, 50 de papel y cartón o 30 de envases ligeros, con fecha límite del 15 de mayo del año siguiente. La ZSVR puede exigirla en cualquier momento, aunque no se lleguen a esos umbrales.",
        ],
        cta: { text: "¿Amazon te ha pedido el número de LUCID?", label: "Mira cómo resolverlo", href: "/soluciones/registro-lucid-alemania/" },
      },
      {
        h2: "Aparatos eléctricos y pilas",
        body: [
          "Si vendes aparatos eléctricos o electrónicos necesitas un número de registro de la fundación EAR, y como empresa extranjera sin sede en Alemania, un representante autorizado allí. Las pilas y baterías tienen su propia normativa y registro.",
        ],
      },
      {
        h2: "GPSR y fichas en alemán",
        body: [
          "El Reglamento (UE) 2023/988 exige que el producto lleve los datos del fabricante y, si este no está en la UE, los de una persona responsable en la UE. Para Alemania, las instrucciones y las advertencias de seguridad tienen que estar en alemán, y Amazon pide esos datos en la ficha.",
        ],
      },
      {
        h2: "Checklist para Amazon.de",
        body: ["Antes de vender en Alemania:"],
        bullets: [
          "Registro en LUCID con los mismos datos de tu cuenta de vendedor",
          "Representante autorizado designado y reflejado en LUCID",
          "Contrato con un sistema dual que cubra también el embalaje de envío",
          "Número de la fundación EAR si vendes aparatos eléctricos",
          "OSS o número de IVA alemán según el stock, y alta en el ROI si trasladas stock",
          "Ficha, etiquetas y manual en alemán, con datos GPSR",
        ],
      },
    ],
    provider: "colaborador",
    faqs: [
      {
        q: "¿Puedo vender en Amazon Alemania desde España sin número de IVA alemán?",
        a: "Sí, si estás establecido solo en España, el stock sale de aquí y vendes a consumidores: IVA español hasta 10.000 € de ventas a distancia en toda la UE y, por encima, IVA alemán por la OSS. Si Amazon guarda tu stock en Alemania, o tu empresa está fuera de España o de la UE, el caso es otro y necesitas revisar el número de IVA alemán.",
      },
      {
        q: "¿Necesito un representante autorizado en Alemania para vender en Amazon.de?",
        a: "Si tu empresa tiene sede fuera de Alemania, no tiene sucursal allí y vende envases o productos envasados a usuarios finales alemanes, sí: es obligatorio desde el 12 de agosto de 2026. Un acuerdo provisional de comienzos de diciembre de 2026 suspendería la obligación para quien ponga menos de una tonelada de envases al año en un Estado miembro, pero está pendiente de adopción formal y publicación y todavía no es derecho aplicable.",
      },
      {
        q: "¿Puedo registrarme en LUCID yo mismo?",
        a: "Sí, el registro en LUCID lo hace el propio productor y no se puede delegar. Lo que sí se puede encargar es la preparación y la contratación del sistema dual.",
      },
      {
        q: "Vendo poco en Alemania. ¿Tengo que estar en LUCID?",
        a: "El registro no tiene umbral mínimo. Algunas obligaciones de declaración adicionales dependen de volúmenes.",
      },
    ],
    sources: [S.lucid, zsvrRegistro, zsvrRep, zsvrOnline, zsvrExhaustividad, bmukn, packagingEurope, S.ppwr, S.stiftungEar, S.bzst, S.amazonCompliance, S.gpsr, S.ossPortal],
    related: ["/paises/alemania/", "/soluciones/registro-lucid-alemania/", "/blog/requisitos-vender-amazon-europa/", "/blog/stock-amazon-otros-paises-iva/", "/blog/alta-en-el-roi/"],
    tools: ["evaluador-epr-envases", "evaluador-amazon-fba"],
    quote: { services: ["epr", "vat"], markets: ["DE"], channel: "amazon_paneu" },
    review: {
      ...amazonReview(
        "Comprobar § 9 VerpackG (registro indelegable) y oficina tributaria competente para empresas españolas. Actualizado el 08/12/2026: representante autorizado (ZSVR, desde el 12/08/2026), embalaje de envío siempre sujeto al sistema dual y declaración de exhaustividad (15 de mayo; 80, 50 y 30 toneladas) leídos en verpackungsregister.org. El acuerdo provisional de diciembre de 2026 se cita solo con lo leído en el comunicado del BMUKN (04/12/2026) y en Packaging Europe (02/12/2026); la nota del Consejo no se pudo abrir (403) y no se cita. No verificado: ElektroG/EAR y pilas (se mantiene el texto anterior) y la obligación de ficha en alemán.",
      ),
      updatedAt: "2026-12-08",
    },
    article: { publishedAt: day, category: "envases-producto", readingMinutes: 7 },
  }),
  art({
    slug: "requisitos-vender-amazon-italia",
    navLabel: "Requisitos para vender en Amazon Italia desde España",
    metaTitle: "Vender en Amazon Italia desde España: IVA, CONAI y etiquetas",
    metaDescription:
      "Qué necesita un vendedor español para Amazon.it: partita IVA si hay stock en Italia, CONAI y etiquetado ambiental de envases, RAEE, GPSR y fichas en italiano.",
    eyebrow: "Guía Amazon · Italia",
    h1: "Requisitos para vender en Amazon Italia desde España",
    intro:
      "Italia tiene dos particularidades que sorprenden a los vendedores españoles: el etiquetado ambiental obligatorio de los envases, con códigos de material e indicaciones de reciclaje en italiano, y la adhesión a CONAI para los envases. La partita IVA italiana solo hace falta si tu stock está en Italia o haces operaciones locales.",
    highlights: [
      "Etiquetado ambiental de envases en italiano",
      "CONAI y contribución ambiental",
      "RAEE y pilas: registros propios",
      "Partita IVA solo con stock en Italia",
    ],
    sections: [
      {
        h2: "Etiquetado ambiental de envases",
        body: [
          "Desde 2023 los envases que se comercializan en Italia deben llevar la identificación del material con su código y, para los que llegan al consumidor, indicaciones para la recogida separada. Se admite la información digital en algunos casos. Conviene adaptarlo con el fabricante del envase antes de enviar stock.",
        ],
      },
      {
        h2: "CONAI y responsabilidad del productor",
        body: [
          "Los productores y usuarios de envases en Italia se adhieren a CONAI y pagan la contribución ambiental. Para una empresa española que vende a consumidores italianos, el encaje concreto depende de cómo llega el envase al mercado y, con el Reglamento (UE) 2025/40, de la designación de un representante autorizado.",
        ],
      },
      {
        h2: "IVA",
        body: [
          "Envío desde España a consumidores italianos: IVA español hasta 10.000 € y, por encima, IVA italiano por la OSS. Stock en Italia: partita IVA italiana. Las empresas de la UE pueden identificarse directamente; las de fuera de la UE necesitan representante fiscal.",
        ],
        cta: { text: "¿Vas a llevar stock a Italia?", label: "Comprueba qué registros necesitarás", href: "/herramientas/evaluador-amazon-fba/" },
      },
      {
        h2: "Checklist para Amazon.it",
        body: ["Antes de vender en Italia:"],
        bullets: [
          "Etiquetado ambiental de los envases en italiano",
          "Situación respecto a CONAI y representante autorizado",
          "Registro RAEE si vendes aparatos eléctricos",
          "OSS o partita IVA según el stock",
          "Ficha, etiquetas y manual en italiano, con datos GPSR",
        ],
      },
    ],
    provider: "colaborador",
    faqs: [
      {
        q: "¿Mis envases españoles valen para Italia?",
        a: "Solo si llevan el etiquetado ambiental italiano o la información digital admitida. Es lo primero que conviene revisar.",
      },
      {
        q: "Vendo en Amazon.it con EFN. ¿Necesito partita IVA?",
        a: "Normalmente no, porque el stock sale de España. Usas IVA español o la OSS según el umbral.",
      },
    ],
    sources: [S.conai, S.agenzia, S.ppwr, S.amazonCompliance, S.gpsr],
    related: ["/paises/italia/", "/servicios/epr-registro-envases/", "/blog/requisitos-vender-amazon-europa/"],
    tools: ["evaluador-epr-envases", "evaluador-amazon-fba"],
    quote: { services: ["epr", "vat"], markets: ["IT"], channel: "amazon_paneu" },
    review: amazonReview("Comprobar D.Lgs. 116/2020 (etiquetado ambiental) y posición CONAI para vendedores a distancia."),
    article: { publishedAt: day, category: "envases-producto", readingMinutes: 5 },
  }),
  art({
    slug: "requisitos-vender-amazon-reino-unido",
    navLabel: "Requisitos para vender en Amazon Reino Unido desde España",
    metaTitle: "Vender en Amazon UK desde España tras el Brexit",
    metaDescription:
      "Qué necesita un vendedor español en Amazon.co.uk: EORI y aduanas, IVA británico según valor y stock, Irlanda del Norte, EPR y seguridad de producto.",
    eyebrow: "Guía Amazon · Reino Unido",
    h1: "Requisitos para vender en Amazon Reino Unido desde España después del Brexit",
    intro:
      "Desde 2021 vender en el Reino Unido es exportar fuera de la UE. Necesitas un número EORI británico para importar, gestionar la aduana y, si tienes stock en Gran Bretaña, registrarte en el IVA británico sin umbral mínimo. Para envíos de poco valor vendidos por marketplace, la plataforma cobra el IVA. Irlanda del Norte sigue normas distintas para las mercancías.",
    highlights: [
      "EORI británico para importar",
      "IVA británico con stock en Gran Bretaña",
      "Envíos de hasta 135 £: el marketplace cobra el IVA",
      "Irlanda del Norte: reglas propias",
    ],
    sections: [
      {
        h2: "Aduana y EORI",
        body: [
          "Para importar mercancía en el Reino Unido necesitas un número EORI que empiece por GB. Además tendrás que declarar la exportación en España y la importación allí, con su código arancelario y el origen de la mercancía, que decide si hay arancel según el acuerdo comercial entre la UE y el Reino Unido.",
        ],
      },
      {
        h2: "IVA británico",
        body: [
          "Si vendes envíos de valor igual o inferior a 135 £ a consumidores a través de un marketplace, es el marketplace quien cobra y declara el IVA británico. Si tienes stock en almacenes de Gran Bretaña, por ejemplo con FBA en el Reino Unido, tienes que registrarte en el IVA británico: para empresas no establecidas no hay umbral.",
        ],
      },
      {
        h2: "Irlanda del Norte",
        body: [
          "Para las mercancías, Irlanda del Norte sigue aplicando muchas normas de la UE. Cambian el EORI (XI), el IVA de los envíos y las normas de producto. Si vendes allí, se analiza por separado.",
        ],
      },
      {
        h2: "Envases y seguridad de producto",
        body: [
          "El Reino Unido tiene su propia responsabilidad ampliada para envases, con umbrales de facturación y toneladas. En Gran Bretaña la seguridad de producto se rige por normas británicas; el GPSR europeo no se aplica allí, aunque sí en Irlanda del Norte. Hace falta una persona responsable en el Reino Unido para muchos productos.",
        ],
        cta: { text: "¿Estás pensando en llevar stock al Reino Unido?", label: "Pide un análisis de tu caso", href: "/paises/reino-unido/" },
      },
    ],
    provider: "colaborador",
    faqs: [
      {
        q: "¿Puedo vender en Amazon UK sin registrarme en el IVA británico?",
        a: "Si no tienes stock en Gran Bretaña y tus envíos son de hasta 135 £ vendidos por el marketplace, normalmente sí, porque el marketplace cobra el IVA. Con stock allí, no.",
      },
      {
        q: "¿Necesito representante fiscal en el Reino Unido?",
        a: "No es obligatorio en general para el IVA británico, aunque muchas empresas usan un agente. Para la aduana es habitual trabajar con un representante aduanero.",
      },
    ],
    sources: [S.govukMarketplace, S.govukEori, S.hmrc, S.amazonGlobal],
    related: ["/paises/reino-unido/", "/servicios/iva-internacional/", "/blog/requisitos-vender-amazon-europa/"],
    tools: ["evaluador-amazon-fba", "evaluador-fiscalidad-internacional"],
    quote: { services: ["vat"], markets: ["GB"], channel: "amazon_paneu" },
    review: amazonReview("Comprobar régimen de 135 £, EPR británica (umbrales) y persona responsable en GB."),
    article: { publishedAt: day, category: "fiscalidad", readingMinutes: 6 },
  }),
];
