import { pending, S } from "./review";
import type { Input } from "./services";

/**
 * Plan editorial de diciembre de 2026 (docs/EDITORIAL.md, D-052): piezas elegidas con DinoRANK y repartidas
 * según docs/SEO-SEGMENTATION.md. Nada de alta de autónomos, cuotas ni IVA nacional como tema principal (AFD).
 */
const art = (p: Input & { article: NonNullable<Input["article"]> }) => ({ kind: "articulo", ...p }) as const;

const vies = { label: "Comisión Europea, comprobación de números de IVA (VIES)", url: "https://ec.europa.eu/taxation_customs/vies/" };
const aeatRoi = { label: "Agencia Tributaria, Registro de Operadores Intracomunitarios", url: "https://sede.agenciatributaria.gob.es/Sede/iva/registro-operadores-intracomunitarios.html" };
const aeatCustoms2026 = {
  label: "Agencia Tributaria, novedades del comercio electrónico desde el 1 de julio de 2026",
  url: "https://sede.agenciatributaria.gob.es/Sede/eu_es/aduanas/novedades/2026/abril/30/novedades-comercio-electronico-1-julio.html",
};
const reg2026382 = {
  label: "Comisión Europea, derecho de aduana de 3 € por artículo en envíos de bajo valor",
  url: "https://trade.ec.europa.eu/access-to-markets/es/news/la-ue-aplica-un-derecho-de-aduana-de-3-eur-por-articulo-los-envios-de-comercio-electronico-de-bajo",
};
const ioss = { label: "Comisión Europea, ventanilla única de importación (IOSS)", url: "https://vat-one-stop-shop.ec.europa.eu/one-stop-shop/import-one-stop-shop-ioss_es" };

export const seoArticles = [
  art({
    slug: "numero-iva-intracomunitario",
    navLabel: "Número de IVA intracomunitario",
    metaTitle: "Número de IVA intracomunitario: qué es y cómo obtenerlo",
    metaDescription:
      "Qué es el número de IVA intracomunitario (NIF-IVA), cuándo lo necesita un vendedor online o de Amazon, cómo se pide con el ROI y cómo se comprueba en VIES.",
    eyebrow: "Fiscalidad e IVA",
    h1: "Número de IVA intracomunitario: qué es, cómo obtenerlo y cómo comprobarlo",
    intro:
      "En España el número de IVA intracomunitario es tu NIF con el prefijo ES delante. No se pide aparte: aparece cuando Hacienda te da de alta en el Registro de Operadores Intracomunitarios (ROI). Sin esa alta, el número no figura en VIES y tus clientes y proveedores europeos no pueden aplicarte las reglas de operaciones entre empresas.",
    highlights: [
      "Es el NIF con el prefijo ES, válido solo si estás en el ROI",
      "Se solicita con el modelo 036 marcando la casilla del ROI",
      "Se comprueba gratis en VIES, la base de datos de la Comisión Europea",
      "Sin él, Amazon y otros proveedores de la UE te facturan con IVA",
    ],
    sections: [
      {
        h2: "Para qué lo necesita un vendedor online",
        body: [
          "El número sirve para operaciones entre empresas de distintos países de la UE. Si vendes a una empresa de Francia o compras mercancía a un proveedor alemán, la operación va sin IVA en origen y el comprador lo declara en su país. Para eso los dos tenéis que estar identificados.",
          "En ecommerce aparece antes de lo que parece. Las comisiones de Amazon, las de Etsy y muchas herramientas de marketing se facturan desde otro país de la UE. Con número de IVA intracomunitario, esas facturas van sin IVA y tú lo declaras por inversión del sujeto pasivo. Sin él, te cobran el IVA español y no siempre lo puedes recuperar.",
        ],
        bullets: [
          "Comprar a proveedores de otros países de la UE sin IVA en origen",
          "Recibir facturas de Amazon Europe y de plataformas extranjeras sin IVA",
          "Vender a empresas de otros países de la UE sin repercutir IVA",
          "Dar de alta tu cuenta de vendedor con un VAT number válido",
        ],
      },
      {
        h2: "Cómo se obtiene en España",
        body: [
          "Se pide con el modelo 036, en la parte del ROI. Hay que explicar qué operaciones intracomunitarias vas a hacer, y conviene acompañar algo que lo acredite: un contrato con Amazon, presupuestos de proveedores europeos o la web de la tienda.",
          "Hacienda puede revisar la solicitud antes de aceptarla y, si la deniega, no hay número. Una solicitud vaga es la causa más habitual de los retrasos.",
          "Una vez en el ROI, cada operación con empresas de otros países se declara también en el modelo 349, además del IVA trimestral.",
        ],
      },
      {
        h2: "Cómo se comprueba en VIES",
        body: [
          "VIES es la base de datos de la Comisión Europea donde se ve si un número de IVA está activo. Se consulta gratis, sin registro: eliges el país y escribes el número sin el prefijo.",
          "Antes de facturar sin IVA a una empresa de otro país, comprueba su número en VIES y guarda el resultado con la fecha. Si el número no es válido, la operación lleva IVA español aunque el cliente diga lo contrario.",
        ],
      },
      {
        h2: "Errores que vemos a menudo",
        body: [
          "Dar en Seller Central el NIF sin estar dado de alta en el ROI. Amazon lo comprueba en VIES y, si no aparece, sigue cobrando IVA en sus comisiones.",
          "Confundirlo con el número de IVA que necesitas si tienes stock en otro país. El número intracomunitario español no sirve para vender desde un almacén alemán: allí necesitas un número de IVA alemán.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      { q: "¿El número de IVA intracomunitario es distinto del NIF?", a: "Es el mismo NIF con el prefijo ES delante, pero solo vale como número de IVA intracomunitario si estás dado de alta en el ROI." },
      { q: "¿Cuánto tarda el alta en el ROI?", a: "Depende de si Hacienda revisa la solicitud. Una solicitud bien justificada suele resolverse antes. Si tienes prisa, explica bien la actividad desde el principio." },
      { q: "¿Lo necesito si solo vendo a particulares de otros países?", a: "Para esas ventas no hace falta, pero sí para recibir sin IVA las facturas de Amazon y de proveedores europeos y para declararlas bien." },
    ],
    sources: [S.liva, S.ivaDirective, aeatRoi, vies],
    related: ["/servicios/intrastat-roi-vies/", "/blog/facturas-amazon-iva/", "/blog/inversion-sujeto-pasivo-ventas-ue/"],
    tools: ["evaluador-fiscalidad-internacional", "evaluador-representante-fiscal"],
    quote: { services: ["vat"] },
    review: { ...pending("España / UE", "Confirmar redacción sobre la revisión de solicitudes de alta en el ROI (art. 3 RIVA)."), updatedAt: "2026-12-02" },
    article: { publishedAt: "2026-12-02", category: "fiscalidad", readingMinutes: 5 },
  }),
  art({
    slug: "que-es-ioss",
    navLabel: "Qué es el IOSS",
    metaTitle: "Qué es el IOSS y cuándo le conviene a tu tienda online",
    metaDescription:
      "IOSS para envíos de hasta 150 € desde fuera de la UE: IVA cobrado en la compra, declaración mensual, intermediario y el derecho de aduana de 3 € desde julio de 2026.",
    eyebrow: "Fiscalidad e IVA",
    h1: "Qué es el IOSS y cuándo le conviene a tu tienda online",
    intro:
      "El IOSS (ventanilla única de importación) permite cobrar el IVA al cliente en el momento de la compra cuando vendes a particulares de la UE productos que llegan desde fuera de la Unión en envíos de hasta 150 €. El paquete pasa la aduana sin que el cliente pague nada al recibirlo, y tú declaras ese IVA una vez al mes.",
    highlights: [
      "Solo para envíos de hasta 150 € a consumidores de la UE",
      "Declaración mensual, con todos los países juntos",
      "Las empresas de fuera de la UE necesitan intermediario",
      "Desde el 1 de julio de 2026, además, 3 € de aduana por artículo",
    ],
    sections: [
      {
        h2: "Cómo funciona",
        body: [
          "Cobras al cliente el IVA de su país en el precio final. En la declaración de importación se indica tu número IOSS, la aduana deja pasar el envío sin cobrar IVA y tú lo ingresas en la declaración mensual. En España se presenta con el modelo 369 antes de que termine el mes siguiente.",
          "Sin IOSS, el IVA lo paga el cliente al recibir el paquete, normalmente con un recargo de gestión de la empresa de transporte. Muchos rechazan el envío y la devolución corre de tu cuenta.",
        ],
      },
      {
        h2: "Quién puede usarlo",
        body: [
          "Cualquier vendedor que venda a distancia productos importados a particulares de la UE. Si la empresa está establecida en la UE, se registra directamente en su país. Si está fuera, necesita un intermediario establecido en la UE que responde con ella del IVA, salvo que su país tenga un acuerdo de asistencia mutua con la Unión.",
          "Si vendes a través de un marketplace, en estas ventas la plataforma suele actuar como proveedor a efectos de IVA y aplica su propio IOSS. Entonces tú no lo declaras por esas ventas, pero sí por las de tu tienda.",
        ],
        bullets: [
          "Productos sujetos a impuestos especiales (alcohol, tabaco): fuera del IOSS",
          "Envíos de más de 150 €: despacho de aduana normal, sin IOSS",
          "Ventas a empresas: tampoco van por IOSS",
        ],
      },
      {
        h2: "Lo que cambió el 1 de julio de 2026",
        body: [
          "Hasta esa fecha, los envíos de hasta 150 € no pagaban aranceles. El Reglamento (UE) 2026/382 suprimió esa franquicia y fijó un derecho de aduana temporal de 3 € por artículo hasta el 1 de julio de 2028, cuando está previsto que funcione el centro aduanero de datos de la UE.",
          "La Agencia Tributaria aclara que los artículos con la misma clasificación arancelaria, descripción y origen pueden ir agrupados en una sola línea. Revisa tus precios y cómo informas al cliente de ese coste.",
        ],
      },
      {
        h2: "Cuándo compensa",
        body: [
          "Compensa casi siempre si haces dropshipping desde Asia o tienes stock en un almacén fuera de la UE y tus tickets son bajos. Si vendes sobre todo desde un almacén dentro de la UE, el IOSS no te aplica: lo que necesitas es la OSS para ventas a otros países.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      { q: "¿IOSS y OSS son lo mismo?", a: "No. La OSS es para ventas desde dentro de la UE a consumidores de otros países. El IOSS es para importaciones de hasta 150 €. Ambas se presentan en España con el modelo 369, en regímenes distintos." },
      { q: "¿El IOSS me libra del derecho de 3 €?", a: "No. El IOSS resuelve el IVA. El derecho de aduana de 3 € por artículo se aplica aparte desde el 1 de julio de 2026." },
      { q: "¿Necesito el IOSS si vendo solo en Amazon?", a: "En las ventas de hasta 150 € que Amazon factura como proveedor presunto, no. Revisa tus informes de Amazon: indican quién declaró el IVA de cada venta." },
    ],
    sources: [S.ivaDirective, ioss, S.aeatOss, reg2026382, aeatCustoms2026],
    related: ["/servicios/oss-ioss/", "/marketplaces/dropshipping/", "/servicios/importaciones-eori/"],
    tools: ["evaluador-oss-ioss", "calculadora-margen-marketplace"],
    quote: { services: ["oss"] },
    review: { ...pending("UE", "Confirmar redacción del derecho de 3 € (Reglamento (UE) 2026/382) y la agrupación por línea."), updatedAt: "2026-12-02" },
    article: { publishedAt: "2026-12-02", category: "fiscalidad", readingMinutes: 5 },
  }),
  art({
    slug: "vender-en-amazon-sin-ser-autonomo",
    navLabel: "Vender en Amazon sin ser autónomo",
    metaTitle: "Vender en Amazon sin ser autónomo: dónde está el límite",
    metaDescription:
      "Cuándo vender en Amazon pasa a ser una actividad: habitualidad, qué ve Hacienda por la DAC7, el mito del salario mínimo y qué cambia al vender en otros países.",
    eyebrow: "Marketplaces",
    h1: "Vender en Amazon sin ser autónomo: cuándo ya es una actividad",
    intro:
      "Puedes vender en Amazon como particular si vendes de vez en cuando cosas tuyas. En cuanto compras para revender, fabricas para vender o vendes de forma continuada, es una actividad económica, y Hacienda lo sabe porque Amazon le comunica tus ventas.",
    highlights: [
      "Lo que cuenta es la habitualidad, no la cantidad que ganas",
      "Amazon informa a Hacienda a partir de 30 ventas o 2.000 € al año",
      "El umbral del salario mínimo no te libra del alta en Hacienda",
      "Vender en otros países de Amazon trae IVA, OSS y envases",
    ],
    sections: [
      {
        h2: "Particular o actividad: la habitualidad",
        body: [
          "Para la Ley del IVA es empresario quien hace entregas de bienes de forma habitual para obtener ingresos. Comprar en AliExpress para revender en Amazon, aunque sea a pequeña escala, lo es. Vender la consola que ya no usas, no.",
          "No hay una cifra que separe una cosa de otra. Cuentan la repetición, si compras para vender y si te anuncias como tienda. Una cuenta de vendedor profesional con catálogo y reposición de stock es una actividad desde el primer día.",
        ],
      },
      {
        h2: "Lo que Hacienda ya sabe por la DAC7",
        body: [
          "Desde 2023, Amazon y el resto de marketplaces comunican a Hacienda cada año los datos de quien supera 30 ventas o 2.000 €: identidad, NIF, cuenta bancaria, ventas por trimestre y comisiones. Si no te has dado de alta y vendes con regularidad, el cruce de datos lo pone en evidencia.",
          "El resultado habitual es una propuesta de liquidación del IVA y del IRPF de los años sin declarar, con recargos o sanción.",
        ],
      },
      {
        h2: "El mito de no superar el salario mínimo",
        body: [
          "Circula la idea de que no hay que darse de alta si no superas el salario mínimo. Esa doctrina se refiere a la Seguridad Social y a casos concretos, y no te exime de darte de alta en Hacienda con el modelo 036, de cobrar IVA ni de declarar los ingresos.",
          "Lo relativo a la cuota y a la Seguridad Social no lo tratamos aquí. Nosotros nos ocupamos de lo que trae vender en Amazon y fuera de España.",
        ],
      },
      {
        h2: "Si vendes en otros países de Amazon",
        body: [
          "Ahí cambia todo. Con Amazon paneuropeo o con almacenes en Alemania o Francia, necesitas número de IVA en esos países. Si pasas de 10.000 € de ventas a particulares de otros países, toca la OSS. Y Amazon te pedirá registros de envases en Alemania y Francia antes de dejarte vender allí.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      { q: "¿Puedo vender en Amazon con una cuenta de particular?", a: "Puedes vender cosas propias de forma ocasional. Si vendes de forma continuada o compras para revender, es una actividad aunque la cuenta diga otra cosa." },
      { q: "¿Qué pasa si he vendido sin estar dado de alta?", a: "Lo mejor es regularizar antes de que Hacienda pregunte: las declaraciones presentadas fuera de plazo sin requerimiento llevan recargo, no sanción." },
      { q: "¿Y si vendo libros en Amazon KDP?", a: "Los derechos de autor tienen su propio tratamiento. Es otro caso y conviene revisarlo aparte." },
    ],
    sources: [S.liva, S.dac7, S.lgt, S.amazonSell],
    related: ["/blog/como-vender-en-amazon/", "/blog/dac7-que-informa-amazon-a-hacienda/", "/marketplaces/amazon-fba/", "/soluciones/regularizar-iva-ecommerce/"],
    tools: ["evaluador-dac7", "evaluador-amazon-fba"],
    quote: { services: ["tax"], channel: "amazon_fba" },
    review: { ...pending("España", "Confirmar redacción sobre habitualidad (art. 5 LIVA) y sobre la doctrina del SMI (solo Seguridad Social)."), updatedAt: "2026-12-02" },
    article: { publishedAt: "2026-12-02", category: "marketplaces", readingMinutes: 5 },
  }),
  art({
    slug: "facturas-amazon-iva",
    navLabel: "Facturas de Amazon e IVA",
    metaTitle: "Facturas de Amazon e IVA: «IVA declarado por Amazon»",
    metaDescription:
      "Qué significa «el IVA ha sido declarado por Amazon en el país de entrega» y por qué Amazon te cobra IVA español en sus comisiones desde Luxemburgo.",
    eyebrow: "Marketplaces",
    h1: "Facturas de Amazon e IVA: qué significa «el IVA ha sido declarado por Amazon»",
    intro:
      "La frase aparece cuando Amazon actúa como vendedor a efectos de IVA: cobra el impuesto al comprador y lo declara él. Pasa con productos que llegan de fuera de la UE en envíos de hasta 150 € y con ventas de vendedores no establecidos en la Unión. Para el vendedor, esas ventas no se declaran como propias.",
    highlights: [
      "«IVA declarado por Amazon»: Amazon es el proveedor a efectos de IVA",
      "Las comisiones de Amazon se facturan desde Luxemburgo",
      "Con número de IVA intracomunitario, sin IVA e inversión del sujeto pasivo",
      "Sin él, Amazon te repercute IVA español",
    ],
    sections: [
      {
        h2: "Cuando Amazon declara el IVA",
        body: [
          "Desde julio de 2021, los marketplaces se consideran proveedores a efectos de IVA en dos casos: importaciones de hasta 150 € vendidas a particulares de la UE y ventas dentro de la UE hechas por vendedores de fuera de la Unión. En esas ventas, Amazon cobra el IVA, lo declara y lo dice en la factura con esa frase.",
          "Si compras para tu empresa y la factura lleva esa mención, revisa si incluye todos los datos necesarios para deducir el IVA. A veces habrá que pedir la factura completa.",
        ],
      },
      {
        h2: "Las facturas de comisiones de Amazon",
        body: [
          "Las comisiones de venta, de logística y de publicidad te las factura Amazon desde Luxemburgo. Si en Seller Central tienes un número de IVA intracomunitario válido en VIES, llegan sin IVA y tú lo declaras por inversión del sujeto pasivo en el modelo 303 y en el 349.",
          "Si no lo tienes, o si no estás en el ROI, Amazon te repercute IVA español. Es la razón más frecuente por la que un vendedor ve «facturas de Amazon con IVA español» sin entender por qué.",
        ],
        bullets: [
          "Revisa que tu NIF-IVA aparece como válido en VIES",
          "Comprueba en Seller Central qué número de IVA tiene guardado Amazon",
          "Concilia cada mes las facturas de comisiones con el 303 y el 349",
        ],
      },
      {
        h2: "Y tus propias ventas",
        body: [
          "Las ventas que haces tú (no las que declara Amazon) llevan el IVA que corresponde: español si el cliente está en España o si no has pasado los 10.000 € de ventas a otros países; el del país del cliente, por la OSS, cuando los pasas; y el del país del almacén si Amazon guarda tu stock fuera de España.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      { q: "¿Puedo recuperar el IVA español que me cobró Amazon?", a: "Si estabas dado de alta y la factura cumple los requisitos, se deduce en tu declaración. Si el problema fue no tener el número en el ROI, conviene corregirlo para las facturas siguientes." },
      { q: "¿Qué es el «NIF de sujeto pasivo» que pide Amazon?", a: "Es tu número de IVA. Amazon lo usa para decidir si te factura con IVA o sin él, y para sus propias obligaciones de información." },
    ],
    sources: [S.ivaDirective, S.liva, S.amazonVat, vies],
    related: ["/blog/numero-iva-intracomunitario/", "/servicios/intrastat-roi-vies/", "/marketplaces/amazon-fba/"],
    tools: ["evaluador-amazon-fba", "evaluador-oss-ioss"],
    quote: { services: ["vat", "tax"], channel: "amazon_fba" },
    review: { ...pending("España / UE", "Confirmar entidad que factura comisiones (Amazon EU S.à r.l.) y art. 14 bis Directiva IVA."), updatedAt: "2026-12-02" },
    article: { publishedAt: "2026-12-02", category: "marketplaces", readingMinutes: 4 },
  }),
  art({
    slug: "inversion-sujeto-pasivo-ventas-ue",
    navLabel: "Inversión del sujeto pasivo al vender a empresas de la UE",
    metaTitle: "Inversión del sujeto pasivo al vender a empresas de la UE",
    metaDescription:
      "Cuándo puedes facturar sin IVA a una empresa de otro país de la UE: qué comprobar en VIES, cómo probar el transporte y cómo se declara en el 303 y el 349.",
    eyebrow: "Fiscalidad e IVA",
    h1: "Vender a empresas de otros países de la UE: factura sin IVA e inversión del sujeto pasivo",
    intro:
      "Si vendes productos a una empresa de otro país de la UE, puedes facturar sin IVA: es una entrega intracomunitaria exenta y el comprador declara el IVA en su país. Para que sea así necesitas tres cosas: que tú y el cliente estéis identificados a efectos de IVA, que la mercancía salga de España y que puedas probarlo.",
    highlights: [
      "Tú y el cliente, con número de IVA válido en VIES",
      "La mercancía tiene que salir de España",
      "Prueba del transporte, guardada",
      "Declaración en el 303 y en el 349",
    ],
    sections: [
      {
        h2: "Los requisitos",
        body: [
          "La exención está en el artículo 25 de la Ley del IVA. El cliente tiene que ser empresario y comunicarte un número de IVA de otro Estado miembro válido en VIES. Tú tienes que estar en el ROI. Y los bienes tienen que transportarse a otro país de la UE.",
          "Si falta alguno, la venta lleva IVA español. Hacienda revisa sobre todo el número del cliente y la prueba del transporte.",
        ],
      },
      {
        h2: "Cómo se prueba el transporte",
        body: [
          "La normativa europea presume que hubo transporte cuando tienes dos documentos no contradictorios de partes independientes: el albarán firmado del transportista y la factura del transporte, por ejemplo. Si el cliente recoge la mercancía, además necesitas una declaración suya de que la llevó a su país.",
        ],
      },
      {
        h2: "La factura y la declaración",
        body: [
          "La factura va sin IVA, con el número de IVA del cliente y la mención «operación exenta por aplicación del artículo 25 de la Ley 37/1992» o «inversión del sujeto pasivo» según el caso. La operación se declara en tu 303 como entrega intracomunitaria y en el 349 con el número del cliente.",
          "Las ventas a particulares de otros países no van por aquí: llevan IVA español o, por encima de 10.000 € al año, el del país del cliente por la OSS.",
        ],
      },
      {
        h2: "Y cuando compras a Amazon o a proveedores europeos",
        body: [
          "Es la misma regla al revés. El proveedor europeo te factura sin IVA y tú declaras el IVA español en tu 303 como devengado y como deducible a la vez. Pasa con las comisiones de Amazon, las de Etsy y muchas herramientas de software.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      { q: "¿Qué pasa si el número del cliente no es válido en VIES?", a: "La venta lleva IVA español. Si ya la facturaste sin IVA, hay que rectificar la factura." },
      { q: "¿Tengo que presentar el 349 cada mes?", a: "Depende del volumen de operaciones intracomunitarias. Lo habitual es presentarlo trimestralmente; por encima de cierto importe, mensualmente." },
    ],
    sources: [S.liva, S.ivaDirective, vies, aeatRoi],
    related: ["/blog/numero-iva-intracomunitario/", "/servicios/intrastat-roi-vies/", "/blog/facturas-amazon-iva/"],
    tools: ["evaluador-fiscalidad-internacional"],
    quote: { services: ["vat"] },
    review: { ...pending("España / UE", "Confirmar art. 45 bis Reglamento 282/2011 (prueba del transporte) y menciones de factura (art. 6 RD 1619/2012)."), updatedAt: "2026-12-02" },
    article: { publishedAt: "2026-12-02", category: "fiscalidad", readingMinutes: 5 },
  }),
];
