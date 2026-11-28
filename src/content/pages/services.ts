import type { ContentPage } from "../schema";
import { pending, S } from "./review";

export type Input = Omit<ContentPage, "kind" | "quote"> & { quote: { services?: string[]; markets?: string[]; channel?: string } };
const svc = (p: Input) => ({ kind: "servicio", ...p }) as const;

export const services = [
  svc({
    slug: "asesoria-fiscal-ecommerce",
    navLabel: "Asesoría fiscal ecommerce",
    metaTitle: "Asesoría fiscal para ecommerce y vendedores online | ECC",
    metaDescription:
      "Asesoría fiscal especializada en tiendas online y vendedores de Amazon, Shopify y otros marketplaces: IVA, OSS, declaraciones e incidencias con Hacienda.",
    eyebrow: "Fiscalidad ecommerce",
    h1: "Asesoría fiscal para tiendas online y vendedores en marketplaces",
    intro:
      "Una gestoría generalista sabe hacer el modelo 303. Lo que no suele saber es qué pasa cuando Amazon mueve tu stock a Polonia o cuando superas los 10.000 € de ventas a otros países de la UE. Ese es nuestro terreno.",
    highlights: [
      "IVA nacional e intracomunitario de ventas online",
      "Altas en OSS e IOSS y declaraciones trimestrales",
      "Revisión de los informes de transacciones de Amazon",
      "Defensa ante requerimientos y comprobaciones",
    ],
    sections: [
      {
        h2: "Qué cambia cuando vendes por internet",
        body: [
          "La venta online mezcla reglas que en un negocio físico casi nunca aparecen: ventas a distancia a consumidores de otros Estados, almacenes en el extranjero, plataformas que actúan como sujeto pasivo y obligaciones de información como DAC7.",
          "Cada una tiene su modelo, su plazo y su país competente. Un error en una de ellas suele descubrirse año y medio después, cuando llega el requerimiento.",
        ],
        bullets: [
          "Modelo 303 y 390 con ventas intracomunitarias bien clasificadas",
          "Modelo 349 por transferencias de stock propio a almacenes de otros países",
          "Modelo 369 de la ventanilla única (OSS) cuando se supera el umbral comunitario",
          "Conciliación de ventas de marketplace con contabilidad e IVA declarado",
        ],
      },
      {
        h2: "Cómo trabajamos",
        body: [
          "Empezamos por un diagnóstico de tu modelo de venta: dónde está tu empresa, dónde está el stock, a quién vendes y por qué canal. Con eso sabemos qué obligaciones tienes hoy y cuáles te vienen si creces.",
          "A partir de ahí te damos un presupuesto cerrado para la puesta al día y, si lo necesitas, una cuota mensual para las declaraciones recurrentes.",
        ],
      },
      {
        h2: "Quién presta el servicio",
        body: [
          "La asesoría fiscal en España la presta el equipo de Praetoria Abogados. Las altas y declaraciones en otros países se hacen con colaboradores locales cuando la normativa de ese país lo exige; te lo indicamos en el presupuesto antes de empezar.",
        ],
      },
    ],
    provider: "mixto",
    faqs: [
      {
        q: "¿Una gestoría normal puede llevar mi tienda online?",
        a: "Para un negocio que solo vende en España, normalmente sí. Cuando hay ventas a consumidores de otros países, stock fuera o venta en Amazon con FBA, aparecen obligaciones que conviene revisar con alguien que las vea a diario.",
      },
      {
        q: "¿Revisáis ejercicios anteriores?",
        a: "Sí. Si sospechas que hay errores, analizamos los ejercicios no prescritos y te decimos si conviene regularizar antes de que lo detecte la Administración.",
      },
      {
        q: "¿Trabajáis con autónomos o solo con sociedades?",
        a: "Con ambos. El análisis de IVA es parecido; cambia la tributación directa (IRPF o Impuesto sobre Sociedades).",
      },
    ],
    sources: [S.liva, S.ivaDirective, S.aeatOss, S.dac7],
    related: ["/servicios/iva-internacional/", "/servicios/oss-ioss/", "/marketplaces/amazon-fba/"],
    tools: ["evaluador-obligaciones-ecommerce", "evaluador-fiscalidad-internacional"],
    quote: { services: ["tax"] },
    review: pending("España / UE"),
  }),
  svc({
    slug: "iva-internacional",
    navLabel: "IVA internacional",
    metaTitle: "IVA internacional para ecommerce: registros y declaraciones",
    metaDescription:
      "Registro de IVA en otros países de la UE y Reino Unido, declaraciones periódicas y transferencias de stock para vendedores online y Amazon FBA.",
    eyebrow: "IVA en la UE y Reino Unido",
    h1: "IVA internacional para vendedores online: registros y declaraciones en cada país",
    intro:
      "Si tienes stock en un almacén de otro país, ese país quiere tu número de IVA. La ventanilla única no cubre ese caso. Nos ocupamos del alta, de las declaraciones periódicas y de que todo cuadre con lo que declaras en España.",
    highlights: [
      "Altas de IVA en Alemania, Francia, Italia, Polonia, Chequia y otros",
      "Declaraciones periódicas y anuales en cada país",
      "Control de transferencias de stock entre almacenes",
      "Coordinación con OSS para no declarar dos veces",
    ],
    sections: [
      {
        h2: "Cuándo necesitas un número de IVA en otro país",
        body: [
          "La regla general es sencilla: si los bienes están almacenados en un Estado y se venden desde allí, la venta se localiza en ese Estado y tienes que registrarte en él. La OSS solo sirve para ventas a distancia intracomunitarias a consumidores finales, no para ventas locales desde un almacén.",
          "También necesitas registro si importas mercancía en otro Estado como importador, si haces ventas B2B locales sin inversión del sujeto pasivo, o si tu caso queda fuera de la OSS por cualquier otra razón.",
        ],
        bullets: [
          "Stock en almacenes de Amazon u otros operadores logísticos fuera de España",
          "Importaciones despachadas a tu nombre en otro país",
          "Ventas locales a consumidores desde un almacén en ese país",
        ],
      },
      {
        h2: "Qué incluye el servicio",
        body: [
          "Preparamos la documentación de alta, la presentamos ante la administración competente o a través del colaborador local, y te damos de alta en el calendario de declaraciones. Después revisamos cada periodo con los informes de ventas y movimientos de stock.",
        ],
      },
    ],
    provider: "mixto",
    faqs: [
      {
        q: "¿Cuánto tarda un alta de IVA en Alemania?",
        a: "Depende de la oficina tributaria competente y de la documentación. Es habitual que pasen varias semanas. Conviene empezar antes de enviar el stock.",
      },
      {
        q: "¿Puedo usar solo la OSS y olvidarme de los registros locales?",
        a: "Solo si no tienes stock ni operaciones locales en otros países. En cuanto hay almacén fuera, la OSS no basta.",
      },
      {
        q: "¿Qué pasa con Reino Unido?",
        a: "Desde el Brexit, Reino Unido funciona como un país tercero. Si almacenas mercancía allí necesitas registro de IVA británico; para envíos de bajo valor la plataforma puede ser la responsable del impuesto.",
      },
    ],
    sources: [S.ivaDirective, S.liva, S.bzst, S.hmrc],
    related: ["/paises/alemania/", "/paises/francia/", "/marketplaces/amazon-paneuropeo/", "/servicios/representacion-fiscal/"],
    tools: ["evaluador-fiscalidad-internacional", "calculadora-costes-expansion"],
    quote: { services: ["vat"] },
    review: pending("UE / Reino Unido"),
  }),
  svc({
    slug: "oss-ioss",
    navLabel: "OSS e IOSS",
    metaTitle: "OSS e IOSS: alta y declaraciones de la ventanilla única",
    metaDescription:
      "Te damos de alta en la ventanilla única OSS o IOSS, presentamos el modelo 369 y revisamos si superas el umbral de 10.000 € de ventas a distancia en la UE.",
    eyebrow: "Ventanilla única",
    h1: "Alta en OSS e IOSS y presentación del modelo 369",
    intro:
      "Desde julio de 2021, cuando tus ventas a distancia a consumidores de otros países de la UE superan 10.000 € al año en conjunto, tienes que cobrar el IVA del país del cliente. La OSS permite declararlo todo desde España en una sola declaración trimestral.",
    highlights: [
      "Análisis del umbral de 10.000 € y del momento exacto en que se supera",
      "Alta en el régimen de la Unión o de importación (IOSS)",
      "Modelo 369 trimestral o mensual",
      "Tipos de IVA correctos por país y producto",
    ],
    sections: [
      {
        h2: "OSS: ventas a distancia dentro de la UE",
        body: [
          "El umbral de 10.000 € es único para toda la UE y suma las ventas a distancia de bienes y los servicios de telecomunicaciones, radiodifusión y electrónicos a consumidores de otros Estados. Se cuenta el año en curso y el anterior. Superado el umbral, la venta tributa en destino desde la operación que lo rebasa.",
          "Con la OSS no te registras en cada país: presentas el modelo 369 en la Agencia Tributaria con el IVA de cada Estado y Hacienda lo reparte.",
        ],
      },
      {
        h2: "IOSS: importaciones de bajo valor",
        body: [
          "El régimen de importación se aplica a envíos de bienes importados de fuera de la UE con un valor intrínseco de hasta 150 €. El vendedor cobra el IVA en el momento de la venta y la mercancía se despacha sin que el cliente pague a la llegada. Si tu empresa está fuera de la UE, normalmente necesitas un intermediario establecido en la Unión.",
        ],
      },
      {
        h2: "Lo que la OSS no cubre",
        body: [
          "Las ventas desde un almacén situado en el país del cliente, las transferencias de stock y las ventas B2B quedan fuera. Ahí siguen siendo necesarios los registros locales de IVA.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      {
        q: "¿Estoy obligado a darme de alta en la OSS?",
        a: "No es obligatoria. Si superas el umbral tienes que tributar en destino, y puedes hacerlo con la OSS o registrándote en cada país. La OSS suele ser lo más sencillo.",
      },
      {
        q: "¿Puedo aplicar la OSS aunque no supere los 10.000 €?",
        a: "Sí. Puedes optar por tributar en destino desde el primer euro. La opción vincula durante al menos dos años naturales.",
      },
      {
        q: "¿Cuándo se presenta el modelo 369?",
        a: "En el régimen de la Unión es trimestral y se presenta durante el mes siguiente al final del trimestre. En IOSS es mensual.",
      },
    ],
    sources: [S.ivaDirective, S.ossPortal, S.aeatOss, S.liva],
    related: ["/servicios/iva-internacional/", "/servicios/asesoria-fiscal-ecommerce/", "/marketplaces/shopify/"],
    tools: ["evaluador-oss-ioss"],
    quote: { services: ["oss"] },
    review: pending("UE / España"),
  }),
  svc({
    slug: "intrastat-roi-vies",
    navLabel: "Intrastat, ROI y VIES",
    metaTitle: "Intrastat, ROI y VIES para tiendas online que venden en la UE",
    metaDescription:
      "Alta en el Registro de Operadores Intracomunitarios (ROI/VIES), modelo 349 y declaración Intrastat para vendedores online con operaciones en la Unión Europea.",
    eyebrow: "Operaciones intracomunitarias",
    h1: "Intrastat, alta en el ROI y modelo 349 para vendedores online",
    intro:
      "Mover mercancía entre países de la UE, aunque sea tuya, genera obligaciones que muchos vendedores descubren tarde: el alta en el ROI para tener NIF-IVA válido en VIES, el modelo 349 y, según el volumen, la declaración Intrastat.",
    highlights: [
      "Alta en el Registro de Operadores Intracomunitarios",
      "Comprobación del NIF-IVA en VIES",
      "Modelo 349 mensual o trimestral",
      "Intrastat de expediciones e introducciones",
    ],
    sections: [
      {
        h2: "ROI y VIES",
        body: [
          "Para hacer operaciones intracomunitarias con NIF-IVA, la empresa debe estar dada de alta en el Registro de Operadores Intracomunitarios. Solo así su número aparece como válido en VIES, que es donde lo comprueban proveedores, clientes y plataformas.",
          "Amazon y muchos proveedores europeos rechazan facturar sin IVA a quien no aparece en VIES.",
        ],
      },
      {
        h2: "Modelo 349",
        body: [
          "Declara las entregas y adquisiciones intracomunitarias, incluidas las transferencias de stock propio a almacenes de otros países. Es mensual o trimestral según el importe de las operaciones.",
        ],
      },
      {
        h2: "Intrastat",
        body: [
          "Es una declaración estadística de los movimientos de mercancías entre Estados de la UE. Solo obliga a partir de un umbral anual de expediciones o introducciones, que fija cada país. En España la presenta la Agencia Tributaria por delegación del INE.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      {
        q: "¿Necesito estar en el ROI para usar la OSS?",
        a: "No necesariamente para las ventas a consumidores, pero sí si haces transferencias de stock, compras a proveedores de otros países sin IVA o vendes a empresas de la UE.",
      },
      {
        q: "¿Las transferencias a almacenes de Amazon cuentan para Intrastat?",
        a: "Sí. Son movimientos físicos de mercancía entre Estados y computan para el umbral.",
      },
    ],
    sources: [S.liva, S.ivaDirective, { label: "Agencia Tributaria, Intrastat", url: "https://sede.agenciatributaria.gob.es/Sede/estadisticas/intrastat.html" }],
    related: ["/servicios/iva-internacional/", "/marketplaces/amazon-paneuropeo/", "/servicios/oss-ioss/"],
    tools: ["evaluador-fiscalidad-internacional"],
    quote: { services: ["vat", "tax"] },
    review: pending("España / UE", "Confirmar umbrales Intrastat vigentes y periodicidad del 349."),
  }),
  svc({
    slug: "representacion-fiscal",
    navLabel: "Representación fiscal",
    metaTitle: "Representación fiscal en España para vendedores online",
    metaDescription:
      "Representante fiscal para empresas no establecidas que venden en España o en Amazon España. Analizamos si es obligatorio en tu caso y asumimos la representación.",
    eyebrow: "Representación",
    h1: "Representación fiscal en España para empresas no establecidas",
    intro:
      "Muchas empresas de fuera de la UE que venden en Amazon España o tienen stock aquí necesitan nombrar un representante ante la Agencia Tributaria. Te decimos si es tu caso y lo asumimos.",
    highlights: [
      "Análisis de obligatoriedad según tu país de establecimiento",
      "Alta censal y obtención del NIF-IVA",
      "Representación ante la Agencia Tributaria",
      "Coordinación con representaciones en otros países",
    ],
    sections: [
      {
        h2: "Cuándo es obligatoria",
        body: [
          "La Ley del IVA exige nombrar representante a los sujetos pasivos no establecidos en la Comunidad cuando tengan que cumplir obligaciones en España, salvo que estén establecidos en un país con instrumentos de asistencia mutua equivalentes. Para empresas de otros Estados de la UE, por regla general no es obligatorio.",
          "Otros países tienen reglas propias. Francia e Italia, por ejemplo, lo exigen a muchas empresas de fuera de la UE. En el presupuesto te indicamos qué país lo pide y quién asume la representación allí.",
        ],
      },
      {
        h2: "Qué asumimos y qué no",
        body: [
          "El representante responde ante la Administración, así que antes de aceptar revisamos tu modelo de negocio y tus obligaciones pendientes. Te pediremos documentación de la empresa, de la actividad y, en algunos casos, garantías.",
        ],
      },
    ],
    provider: "mixto",
    faqs: [
      {
        q: "Mi empresa está en Portugal. ¿Necesito representante fiscal en España?",
        a: "En general no. Puedes registrarte directamente. Puede convenirte un apoderado para gestionar las notificaciones, pero no es una obligación legal.",
      },
      {
        q: "¿Representación fiscal y representante autorizado son lo mismo?",
        a: "No. La representación fiscal es tributaria. El representante autorizado aparece en la normativa de envases, aparatos eléctricos o pilas, y en seguridad de productos se habla de operador económico responsable.",
      },
    ],
    sources: [S.liva, S.lgt],
    related: ["/servicios/iva-internacional/", "/paises/espana/", "/servicios/epr-registro-envases/"],
    tools: ["evaluador-obligaciones-ecommerce"],
    quote: { services: ["rep"], markets: ["ES"] },
    review: pending("España", "Confirmar redacción del art. 164.Uno.7.º LIVA y países con asistencia mutua."),
  }),
  svc({
    slug: "epr-registro-envases",
    navLabel: "EPR y registro de envases",
    metaTitle: "EPR y registro de envases para tiendas online en Europa",
    metaDescription:
      "Responsabilidad ampliada del productor para ecommerce: registro de envases en España, LUCID en Alemania, IDU en Francia y adaptación al nuevo reglamento europeo.",
    eyebrow: "EPR y medio ambiente",
    h1: "EPR y registro de envases para vendedores online en España y Europa",
    intro:
      "Cada caja que envías a un consumidor es un envase. En casi todos los países de la UE quien lo pone en el mercado tiene que registrarse, declarar lo que envía y pagar a un sistema colectivo. Amazon ya pide el número de registro en Alemania y Francia.",
    highlights: [
      "Registro de Productores de Producto (envases) en España",
      "LUCID y participación en sistema dual en Alemania",
      "Identificador único (IDU) en Francia",
      "Aparatos eléctricos, pilas y textiles",
    ],
    sections: [
      {
        h2: "Qué es la responsabilidad ampliada del productor",
        body: [
          "La EPR obliga a quien pone productos o envases en el mercado de un país a financiar su recogida y tratamiento. No depende de dónde esté tu empresa sino de dónde llega el producto al consumidor.",
          "Los envases son la categoría que afecta a casi todos los vendedores. Según lo que vendas, puede haber además obligaciones por aparatos eléctricos y electrónicos, pilas y baterías, textiles, muebles o juguetes, según el país.",
        ],
      },
      {
        h2: "España, Alemania y Francia",
        body: [
          "En España, el Real Decreto 1055/2022 obliga a los productores de producto a inscribirse en la sección de envases del Registro de Productores del Ministerio y a declarar los envases que ponen en el mercado. Si tus envases son de plástico no reutilizable, revisa también el impuesto especial de la Ley 7/2022.",
          "En Alemania la inscripción en LUCID es previa a la venta y, para envases que acaban en hogares, hay que contratar un sistema dual. En Francia necesitas un identificador único por cada categoría REP y mostrarlo en tus condiciones de venta.",
        ],
      },
      {
        h2: "El reglamento europeo de envases",
        body: [
          "El Reglamento (UE) 2025/40 se aplica con carácter general desde el 12 de agosto de 2026. Entre otras cosas, exige que el productor que vende a otro Estado sin estar establecido allí designe un representante autorizado para la EPR. Revisamos qué cambia en tu caso y en qué fechas.",
        ],
      },
    ],
    provider: "mixto",
    faqs: [
      {
        q: "¿Amazon no se encarga de la EPR por mí?",
        a: "En algunos países y categorías Amazon ofrece declarar y pagar en nombre del vendedor, pero el registro y la responsabilidad siguen siendo tuyos. Además, si vendes por tu propia web, nadie lo hace por ti.",
      },
      {
        q: "Vendo poco en Alemania. ¿Tengo que registrarme en LUCID?",
        a: "La obligación de registro no tiene un umbral mínimo de ventas. Algunas obligaciones de declaración adicionales sí dependen de volúmenes.",
      },
      {
        q: "¿Qué pasa si no estoy registrado?",
        a: "En Alemania y Francia los marketplaces deben bloquear a los vendedores sin registro. Además hay sanciones administrativas que varían por país.",
      },
    ],
    sources: [S.rdEnvases, S.ley7, S.lucid, S.ademe, S.ppwr],
    related: ["/soluciones/registro-lucid-alemania/", "/paises/francia/", "/servicios/gpsr-seguridad-productos/"],
    tools: ["evaluador-epr-envases", "evaluador-obligaciones-ecommerce"],
    quote: { services: ["epr"] },
    review: pending("UE / España / Alemania / Francia"),
  }),
  svc({
    slug: "gpsr-seguridad-productos",
    navLabel: "GPSR y seguridad de productos",
    metaTitle: "GPSR: cumplimiento de seguridad de productos para ecommerce",
    metaDescription:
      "Adaptamos tu catálogo al Reglamento (UE) 2023/988 (GPSR): operador económico responsable, información en las fichas, documentación técnica y retiradas.",
    eyebrow: "Cumplimiento de productos",
    h1: "GPSR para vendedores online: qué exige y cómo adaptar tu catálogo",
    intro:
      "Desde el 13 de diciembre de 2024 se aplica el Reglamento general de seguridad de los productos. Para vender online en la UE, cada ficha tiene que identificar al fabricante, a la persona responsable en la Unión y el producto, con sus advertencias.",
    highlights: [
      "Operador económico responsable establecido en la UE",
      "Información obligatoria en fichas de producto",
      "Análisis de riesgos y documentación técnica",
      "Gestión de incidentes, avisos y retiradas",
    ],
    sections: [
      {
        h2: "A quién afecta",
        body: [
          "A fabricantes, importadores, distribuidores y marketplaces que ofrecen productos de consumo no alimentarios en la UE. Si compras a un fabricante de fuera de la UE y vendes con tu marca, probablemente te conviertas en fabricante a efectos del reglamento.",
        ],
      },
      {
        h2: "Qué debe aparecer en tu ficha",
        body: [
          "El artículo 19 del GPSR exige que la oferta en línea muestre, de forma clara y visible:",
        ],
        bullets: [
          "Nombre, marca y datos de contacto del fabricante",
          "Datos de la persona responsable en la UE si el fabricante está fuera",
          "Información que permita identificar el producto, con imagen y tipo",
          "Advertencias e información de seguridad en la lengua del país",
        ],
      },
      {
        h2: "Cómo lo resolvemos",
        body: [
          "Revisamos tu catálogo por categorías, te decimos qué productos tienen además normativa específica (marcado CE, juguetes, cosméticos, electrónica) y preparamos la documentación y los textos de las fichas.",
        ],
      },
    ],
    provider: "mixto",
    faqs: [
      {
        q: "¿El GPSR sustituye al marcado CE?",
        a: "No. El GPSR es la red de seguridad general. Si tu producto tiene legislación sectorial (juguetes, baja tensión, cosméticos), esa normativa sigue aplicándose.",
      },
      {
        q: "Mi proveedor está en China. ¿Puedo vender en Amazon Europa?",
        a: "Sí, pero tiene que haber un operador económico establecido en la UE para ese producto, y sus datos deben constar en el producto y en la ficha.",
      },
    ],
    sources: [S.gpsr, S.surveillance],
    related: ["/servicios/epr-registro-envases/", "/servicios/abogados-ecommerce/", "/marketplaces/amazon-fba/"],
    tools: ["evaluador-gpsr"],
    quote: { services: ["gpsr"] },
    review: pending("UE"),
  }),
  svc({
    slug: "abogados-ecommerce",
    navLabel: "Abogados ecommerce",
    metaTitle: "Abogados especializados en ecommerce y marketplaces",
    metaDescription:
      "Abogados para tiendas online y vendedores de Amazon: condiciones de venta, consumidores, protección de datos, contratos con proveedores y conflictos con plataformas.",
    eyebrow: "Servicios jurídicos",
    h1: "Abogados especializados en ecommerce, marketplaces y venta online",
    intro:
      "Praetoria Abogados lleva la parte jurídica: los textos legales de tu tienda, los contratos con proveedores y logística, y los conflictos con plataformas cuando te bloquean la cuenta o te retienen el dinero.",
    highlights: [
      "Aviso legal, condiciones de venta, privacidad y cookies",
      "Contratos con proveedores, distribuidores y operadores logísticos",
      "Reclamaciones contra Amazon y otros marketplaces",
      "Marcas y propiedad intelectual",
    ],
    sections: [
      {
        h2: "Tu tienda, en regla",
        body: [
          "Una tienda online en España tiene que cumplir la LSSI, la Ley General para la Defensa de los Consumidores, el RGPD y la normativa de cookies. Revisamos y redactamos tus textos: información precontractual, desistimiento, garantías, privacidad y política de cookies, adaptados a lo que vendes y a dónde.",
        ],
      },
      {
        h2: "Conflictos con plataformas",
        body: [
          "Desactivación de cuentas, retención de fondos, retiradas de anuncios por supuestas infracciones de propiedad intelectual o pérdidas de inventario. El Reglamento P2B y el Reglamento de Servicios Digitales obligan a las plataformas a motivar sus decisiones y a ofrecer vías de reclamación. Usamos esas herramientas antes de ir a juicio.",
        ],
      },
      {
        h2: "Contratos que te protegen",
        body: [
          "Contratos de suministro con fabricantes, acuerdos de distribución, contratos con almacenes y transportistas, y acuerdos con agencias. Con cláusulas sobre calidad, responsabilidad por producto y ley aplicable pensadas para la venta online internacional.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      {
        q: "¿Puedo usar unas condiciones de venta de una plantilla?",
        a: "Puedes, pero las plantillas suelen olvidar el desistimiento de productos personalizados, las garantías de bienes de segunda mano o las ventas a otros países. Es mejor revisarlas.",
      },
      {
        q: "¿Lleváis reclamaciones judiciales?",
        a: "Sí. Primero intentamos la vía interna de la plataforma y la negociación. Si no funciona, valoramos contigo la vía judicial y su coste antes de empezar.",
      },
    ],
    sources: [S.lssi, S.trlgdcu, S.rgpd, S.p2b, S.dsa],
    related: ["/soluciones/cuenta-amazon-suspendida/", "/soluciones/fondos-retenidos-amazon/", "/soluciones/adaptar-tienda-online-normativa/"],
    tools: ["auditoria-juridica-tienda-online"],
    quote: { services: ["legal"] },
    review: pending("España / UE"),
  }),
  svc({
    slug: "recuperacion-iva-extranjero",
    navLabel: "Recuperación de IVA extranjero",
    metaTitle: "Recuperación de IVA soportado en el extranjero | ECC",
    metaDescription:
      "Solicitamos la devolución del IVA que pagas en otros países de la UE por ferias, servicios o compras. Plazo hasta el 30 de septiembre del año siguiente.",
    eyebrow: "Devoluciones",
    h1: "Recuperación del IVA soportado en otros países de la UE",
    intro:
      "Si tu empresa paga IVA en otro país de la UE y no está registrada allí, puede pedir que se lo devuelvan. Muchas empresas lo dejan pasar porque el procedimiento es pesado. Nosotros lo preparamos.",
    highlights: [
      "Revisión de facturas recuperables",
      "Solicitud electrónica desde España (modelo 360)",
      "Seguimiento de requerimientos del país de devolución",
      "Control del plazo del 30 de septiembre",
    ],
    sections: [
      {
        h2: "Cómo funciona",
        body: [
          "La Directiva 2008/9/CE permite a las empresas establecidas en la UE pedir la devolución del IVA soportado en otro Estado en el que no realizan operaciones que obliguen a registrarse. La solicitud se presenta en tu país, que la remite al Estado de devolución.",
          "El plazo termina el 30 de septiembre del año siguiente al del gasto. Pasado ese día, el IVA se pierde.",
        ],
      },
      {
        h2: "Qué gastos suelen recuperarse",
        body: ["Depende de las reglas de deducción de cada país. Son habituales:"],
        bullets: [
          "Ferias y eventos profesionales",
          "Alojamiento y transporte, según el país",
          "Servicios de almacenamiento o logística facturados con IVA local",
          "Compras de bienes que no se revenden en ese país",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      {
        q: "Tengo número de IVA en Alemania. ¿Puedo pedir la devolución por esta vía?",
        a: "Normalmente no. Si estás registrado en ese país, el IVA soportado se deduce en tus declaraciones locales.",
      },
      {
        q: "¿Y si mi empresa está fuera de la UE?",
        a: "Existe otro procedimiento, basado en la Directiva 86/560/CEE, con requisitos y plazos propios en cada país.",
      },
    ],
    sources: [S.refundDirective, S.liva],
    related: ["/servicios/iva-internacional/", "/servicios/asesoria-fiscal-ecommerce/"],
    tools: [],
    quote: { services: ["refund"] },
    review: pending("UE"),
  }),
];
