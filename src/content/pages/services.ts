import type { ContentPage } from "../schema";
import { pending, S } from "./review";
import { sisterLive } from "@/lib/sister";
import { feesByIntent } from "../fees";

/** Importes de la FAQ de representación EPR desde la fuente única (revisión final H5). */
const eprFee = (i: number): string => {
  const f = feesByIntent["epr-rep"]![i]!;
  const n = (v: number) => new Intl.NumberFormat("es-ES").format(v);
  return f.to ? `entre ${n(f.from)} y ${n(f.to)} €` : `${n(f.from)} €`;
};

export type Input = Omit<ContentPage, "kind" | "quote"> & { quote: { services?: string[]; markets?: string[]; channel?: string } };
const svc = (p: Input) => ({ kind: "servicio", ...p }) as const;

export const services = [
  svc({
    slug: "asesoria-fiscal-ecommerce",
    navLabel: "Asesoría fiscal ecommerce",
    metaTitle: "Asesoría fiscal ecommerce: IVA en la UE, OSS y marketplaces",
    metaDescription:
      "Asesoría fiscal para tiendas online y vendedores de Amazon, Shopify y otros marketplaces que venden fuera de España: IVA intracomunitario, OSS e incidencias.",
    eyebrow: "Fiscalidad ecommerce",
    h1: "Asesoría fiscal para tiendas online y vendedores de marketplaces que venden fuera de España",
    intro:
      "Una gestoría generalista sabe hacer el modelo 303. Lo que no suele saber es qué pasa cuando Amazon mueve tu stock a Polonia o cuando superas los 10.000 € de ventas a otros países de la UE. Ese es nuestro terreno.",
    highlights: [
      "IVA de las ventas online a otros países y operaciones intracomunitarias",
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
    referral: {
      place: "asesoria-fiscal-ecommerce",
      title: "¿Vendes desde España y necesitas llevar tu IRPF, tu IVA nacional, tu cuota de autónomos o la renta?",
      text: "Si eres autónomo y casi todas tus ventas son en España, o vendes menos de 10.000 € al año a consumidores de otros países de la UE con el stock en España, tu fiscalidad es sobre todo nacional. Para eso está Asesoría Fiscal Digital, despacho del mismo grupo especializado en autónomos en España. Si además vendes en marketplaces de otros países, tienes stock fuera o superas el umbral de la OSS, esa parte la llevamos aquí.",
      linkLabel: "Ir a Asesoría Fiscal Digital",
    },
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
        a: `Con ambos, cuando venden online con operaciones en otros países, OSS o marketplaces. El análisis de IVA es parecido; cambia la tributación directa (IRPF o Impuesto sobre Sociedades). ${sisterLive ? "Si eres autónomo y solo vendes en España, te encaja mejor Asesoría Fiscal Digital, despacho del mismo grupo especializado en autónomos en España." : "Si eres autónomo y solo vendes en España, tu caso es de fiscalidad nacional, que no es nuestra especialidad."}`,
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
    related: ["/blog/inversion-sujeto-pasivo-ventas-ue/", "/paises/alemania/", "/paises/francia/", "/marketplaces/amazon-paneuropeo/", "/servicios/representacion-fiscal/"],
    tools: ["evaluador-fiscalidad-internacional", "calculadora-costes-expansion"],
    quote: { services: ["vat"] },
    review: pending("UE / Reino Unido"),
  }),
  svc({
    slug: "oss-ioss",
    navLabel: "OSS e IOSS",
    metaTitle: "Modelo 369: alta en OSS e IOSS y declaración",
    metaDescription:
      "Alta en la ventanilla única del IVA (OSS o IOSS) y presentación del modelo 369 de tus ventas a otros países de la UE. Plazos, requisitos y honorarios.",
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
        h2: "Modelo 369: plazos y cómo se presenta",
        body: [
          "El alta en la ventanilla única se pide en la sede electrónica de la Agencia Tributaria con el modelo 035. Después, el IVA de cada Estado de consumo se declara en el modelo 369, desglosado por país y por tipo impositivo.",
          "En el régimen de la Unión el modelo 369 es trimestral y se presenta hasta el último día del mes siguiente al trimestre: 30 de abril, 31 de julio, 31 de octubre y 31 de enero. En IOSS es mensual, con el mismo plazo de un mes. Si en un periodo no hay ventas, se presenta igualmente la declaración sin actividad.",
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
    related: ["/blog/que-es-ioss/", "/servicios/iva-internacional/", "/servicios/asesoria-fiscal-ecommerce/", "/marketplaces/shopify/"],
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
        cta: {
          text: "El caso de esta página es la venta de bienes. Cómo se pide el alta, con casillas del modelo 036, plazos y comprobación:",
          label: "Alta en el ROI para empresas que venden bienes en la UE",
          href: "/blog/alta-en-el-roi/",
        },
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
    sources: [S.liva, S.ivaDirective, { label: "Agencia Tributaria, Intrastat", url: "https://sede.agenciatributaria.gob.es/Sede/aduanas/intrastat-obligaciones-estadisticas/obligacion-presentar-declaracion-plazos-presentacion.html" }],
    related: ["/blog/alta-en-el-roi/", "/blog/intrastat-que-es-umbral/", "/blog/numero-iva-intracomunitario/", "/servicios/iva-internacional/", "/marketplaces/amazon-paneuropeo/", "/servicios/oss-ioss/"],
    tools: ["evaluador-fiscalidad-internacional"],
    quote: { services: ["vat", "tax"] },
    review: { ...pending("España / UE", "Confirmar umbrales Intrastat vigentes y periodicidad del 349."), updatedAt: "2026-12-08" },
  }),
  svc({
    slug: "representacion-fiscal",
    navLabel: "Representación fiscal",
    metaTitle: "Representante fiscal en España: NIF, IVA y gestión",
    metaDescription:
      "Tu representante fiscal en España ante la Agencia Tributaria: NIF para empresas extranjeras, alta en el IVA, notificaciones, declaraciones y gestión recurrente.",
    eyebrow: "Representación fiscal",
    h1: "Tu representante fiscal en España",
    intro:
      "Una empresa de fuera de la UE que tiene que cumplir con el IVA español casi siempre necesita un representante con domicilio fiscal en España. Una empresa de la UE no está obligada, pero muchas lo nombran para no perder notificaciones. PRAETORIA SL asume la representación directamente, con especialistas fiscales cuando el expediente lo pide.",
    highlights: [
      "NIF español para empresas extranjeras",
      "Alta censal y registro en el IVA",
      "Representación voluntaria u obligatoria ante la Agencia Tributaria",
      "Notificaciones, declaraciones y requerimientos",
    ],
    sections: [
      {
        h2: "Representación obligatoria y voluntaria",
        body: [
          "El artículo 164.Uno.7.º de la Ley del IVA obliga a nombrar representante a los sujetos pasivos no establecidos en la Comunidad cuando tengan obligaciones en España, salvo que estén establecidos en un Estado con instrumentos de asistencia mutua análogos a los comunitarios. La Agencia Tributaria indica que hoy esa excepción solo alcanza a Noruega. Las empresas establecidas en la UE que operan en la Península y Baleares no necesitan representante.",
          "La Ley General Tributaria regula la representación voluntaria (artículo 46). Su artículo 47 obliga a los no residentes a designar representante solo cuando lo establezca expresamente la normativa tributaria. En el impuesto sobre la renta de no residentes, el artículo 10.1 de su ley lo exige a quien opera en España mediante establecimiento permanente o cuando lo requiera la Administración.",
        ],
        bullets: [
          "Empresa de Reino Unido, Estados Unidos, China o Suiza con IVA español: en general, obligatoria",
          "Empresa de otro Estado de la UE: voluntaria, útil para recibir notificaciones",
          "Regímenes especiales de ventanilla única (OSS, IOSS): reglas propias que revisamos en cada caso",
          "Canarias, Ceuta, Melilla e Irlanda del Norte: se comprueban operación por operación",
        ],
      },
      {
        h2: "Qué hace el representante y qué no",
        body: [
          "El representante actúa ante la Agencia Tributaria dentro del mandato: recibe las notificaciones electrónicas, presenta las declaraciones que se le encargan y atiende los requerimientos. La representación ordinaria no traslada al representante toda la responsabilidad tributaria de la empresa, que sigue siendo el sujeto pasivo, y hay supuestos especiales de responsabilidad que revisamos antes de aceptar. Por eso estudiamos tu modelo de negocio y tus obligaciones pendientes antes de firmar.",
          "No asumimos por ahora la intermediación en el IOSS, la representación aduanera ni la condición de importador.",
        ],
      },
    ],
    provider: "mixto",
    providerText:
      "PRAETORIA SL presta directamente el asesoramiento y la representación ordinaria ante la Agencia Tributaria, tras comprobar poderes, identificación y obligaciones del caso y firmar el mandato. Si el expediente exige contabilidad especializada o fiscalidad de otro país, intervienen colaboradores fiscales que te identificamos en el presupuesto.",
    offer: {
      need: "fiscal-rep",
      forWhom: [
        "Empresas de fuera de la UE que venden en España o en Amazon.es",
        "Empresas con stock en España o importaciones a su nombre",
        "Empresas de la UE que quieren un interlocutor fiscal en España",
        "Vendedores que han recibido un requerimiento y no tienen a nadie aquí",
      ],
      whenMandatory: [
        "Sujeto pasivo no establecido en la UE que tiene obligaciones de IVA en España (art. 164.Uno.7.º LIVA)",
        "Salvo establecimiento en un país con asistencia mutua análoga: hoy, según la Agencia Tributaria, solo Noruega",
        "Renta de no residentes: con establecimiento permanente en España o a requerimiento de la Administración (art. 10.1 TRLIRNR)",
        "En el resto de casos la representación es voluntaria",
      ],
      modalities: [
        { name: "Obtención del NIF y alta", text: "NIF español para la empresa, alta censal con el modelo 036 y registro en el IVA, con designación del representante." },
        { name: "Representación anual", text: "Recepción de notificaciones, actuación ante la Agencia Tributaria y atención de requerimientos dentro del mandato." },
        { name: "Declaraciones periódicas", text: "Modelos 303, 390 y 349 cuando los contratas, conciliados con tus informes de marketplace." },
        { name: "Gestión fiscal recurrente", text: "Calendario, declaraciones, cambios censales y asesoramiento fiscal internacional, mes a mes." },
      ],
      outcomes: [
        "NIF y número de IVA español, con alta en el ROI si procede",
        "Representante designado ante la Agencia Tributaria",
        "Notificaciones recibidas, explicadas y atendidas en plazo",
        "Calendario de las declaraciones contratadas",
        "Mandato escrito con alcance, duración, provisión de fondos y cese",
      ],
      documents: [
        "Escritura de constitución y certificado registral, apostillados si procede",
        "Identificación fiscal en el país de origen",
        "Poder notarial a favor del representante",
        "Identificación de administradores y titular real",
        "Descripción de las operaciones previstas en España",
      ],
      process: [
        { title: "Solicitud", text: "País, establecimiento o stock, operaciones, NIF, situación fiscal y plazos." },
        { title: "Evaluación", text: "Comprobamos si la representación es obligatoria o voluntaria y si hay obligaciones pendientes." },
        { title: "Presupuesto escrito", text: "Alcance por módulos, honorarios, tasas y colaboradores por separado." },
        { title: "Poderes y mandato", text: "Poderes acreditados, identificación y firma del mandato." },
        { title: "Alta y designación", text: "NIF, modelo 036 y designación del representante." },
        { title: "Gestión", text: "Notificaciones, calendario y declaraciones acordadas." },
      ],
      complementary: [
        { label: "IVA internacional y registro en otros países", href: "/servicios/iva-internacional/" },
        { label: "OSS e IOSS", href: "/servicios/oss-ioss/" },
        { label: "Representante autorizado de envases", href: "/servicios/representante-autorizado-epr/" },
        { label: "Evaluador gratuito de fiscalidad internacional", href: "/herramientas/evaluador-fiscalidad-internacional/" },
      ],
      notThis:
        "La representación fiscal es tributaria. No es el representante autorizado de envases ni el operador económico del GPSR, y tampoco es intermediación IOSS, representación aduanera ni condición de importador.",
    },
    faqs: [
      {
        q: "Mi empresa está en Portugal. ¿Necesito representante fiscal en España?",
        a: "En general no. Puedes registrarte directamente. Puede convenirte un representante voluntario para las notificaciones, pero no es una obligación legal.",
      },
      {
        q: "¿Cuánto se tarda en obtener el NIF?",
        a: "Depende de la documentación y de la Agencia Tributaria. No prometemos un NIF inmediato; te damos una estimación realista cuando vemos los documentos.",
      },
      {
        q: "¿El representante responde de mis impuestos?",
        a: "La representación ordinaria no te quita la condición de sujeto pasivo. Hay supuestos de responsabilidad que revisamos antes de aceptar y que reflejamos en el mandato.",
      },
      {
        q: "¿Representación fiscal y representante autorizado son lo mismo?",
        a: "No. La primera es tributaria. El representante autorizado aparece en la normativa de envases, aparatos eléctricos o pilas, y en seguridad de productos se habla de operador económico responsable.",
      },
    ],
    sources: [
      S.liva,
      S.lgt,
      { label: "Agencia Tributaria, identificación de empresarios no establecidos", url: "https://sede.agenciatributaria.gob.es/Sede/no-residentes/iva-empresarios-profesionales-no-establecidos/identificacion-empresarios-no-establecidos.html" },
      { label: "Agencia Tributaria, modelo 036: causa de representación", url: "https://sede.agenciatributaria.gob.es/Sede/eu_es/ayuda/manuales-videos-folletos/manuales-practicos/guia-practica-cumplimentacion-modelo-censal-036/capitulo-03-representantes/causa-representacion.html" },
    ],
    related: ["/servicios/iva-internacional/", "/servicios/representante-autorizado-epr/", "/paises/espana/"],
    tools: ["evaluador-representante-fiscal", "evaluador-fiscalidad-internacional"],
    quote: { services: ["rep"], markets: ["ES"] },
    review: { ...pending("España", "Verificar literal del art. 164.Uno.7.º LIVA (excepción Canarias/Ceuta/Melilla), supuestos especiales de responsabilidad del representante y casos Reino Unido/Irlanda del Norte."), updatedAt: "2026-12-08" },
  }),
  svc({
    slug: "epr-registro-envases",
    navLabel: "EPR y registro de envases",
    metaTitle: "Registro de productores de producto (envases) y EPR",
    metaDescription:
      "Responsabilidad ampliada del productor para ecommerce: registro de envases en España, LUCID en Alemania, IDU en Francia y el nuevo reglamento europeo.",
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
          "El Reglamento (UE) 2025/40 se aplica con carácter general desde el 12 de agosto de 2026. Entre otras cosas, exige que el productor que vende a otro Estado sin estar establecido allí designe un representante autorizado para la EPR. Si tu empresa está fuera de España y vende aquí, mira el servicio de representante autorizado de envases.",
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
    related: ["/servicios/representante-autorizado-epr/", "/soluciones/registro-lucid-alemania/", "/paises/francia/"],
    tools: ["evaluador-epr-envases", "evaluador-obligaciones-ecommerce"],
    quote: { services: ["epr"] },
    review: pending("UE / España / Alemania / Francia"),
  }),
  svc({
    slug: "representante-autorizado-epr",
    navLabel: "Representante autorizado EPR",
    metaTitle: "Representante autorizado EPR de envases en España",
    metaDescription:
      "Representante autorizado de envases (EPR) en España para empresas extranjeras: Registro de Productores, mandato escrito, SCRAP y declaraciones anuales.",
    eyebrow: "Representación EPR",
    h1: "Tu representante autorizado de envases en España",
    intro:
      "Un representante autorizado de envases es quien actúa en España, mediante mandato escrito, en nombre de un productor extranjero para cumplir su responsabilidad ampliada (EPR): registro, coordinación con el sistema colectivo y declaraciones, con un interlocutor local. Si tu empresa está fuera de España y vende productos envasados directamente a clientes finales aquí, necesitas uno establecido en España. PRAETORIA SL puede serlo, con mandato escrito y un único equipo para todo lo demás.",
    highlights: [
      "Comprobamos si el productor en España eres tú o tu distribuidor",
      "Alta en el Registro de Productores de Producto, sección envases",
      "Mandato escrito con alcance, datos y plazos claros",
      "Adhesión al SCRAP y declaraciones, coordinadas",
    ],
    sections: [
      {
        h2: "Qué exige la norma",
        body: [
          "El Real Decreto 1055/2022 considera productor de producto a quien pone por primera vez en el mercado español productos envasados, también si vende a distancia desde otro país a usuarios finales en España, y le obliga a inscribirse en la sección de envases del Registro de Productores de Producto (artículo 15) y a informar cada año de los envases (artículo 16). Su artículo 17.2 prevé que el productor establecido en otro Estado designe un representante autorizado en España.",
          "El Reglamento (UE) 2025/40, aplicable desde el 12 de agosto de 2026, generaliza la figura: el productor que comercializa envases por primera vez en un Estado miembro donde no está establecido debe designar allí, mediante mandato escrito, un representante autorizado a efectos de la responsabilidad ampliada (artículo 45.3), y los Estados pueden permitir que ese representante se encargue del registro (artículo 44.3).",
        ],
      },
      {
        h2: "Cómo lo aplica el Ministerio",
        body: [
          "La nota interpretativa del Ministerio para la Transición Ecológica de 27 de julio de 2026, sin carácter vinculante, aclara varios puntos prácticos. El fabricante extranjero que vende directamente a usuarios finales en España es el productor y debe designar representante autorizado. Si vende a un importador o distribuidor establecido en España, el productor suele ser este. Una sucursal no basta; una filial en España evita la designación.",
          "El mandato se formaliza con certificado digital de representante o con apoderamiento en el Registro Electrónico de Apoderamientos. El representante necesita NIF o NIE español, y el productor extranjero, un NIF que empieza por N y certificado digital. Las plataformas no son productores, pero deben comprobar la inscripción y pedir una autocertificación.",
        ],
        bullets: [
          "Inscripción por el procedimiento electrónico de la sede del Ministerio",
          "Declaración simplificada hasta 15 toneladas mientras no se publique el acto de ejecución del Reglamento (que prevé 10)",
          "A comienzos de diciembre de 2026, el Consejo y el Parlamento Europeo alcanzaron un acuerdo provisional para suspender la obligación del representante autorizado a los productores que pongan menos de una tonelada de envases al año en un Estado miembro. Está pendiente de adopción formal y publicación y no es derecho aplicable.",
        ],
      },
      {
        h2: "Registro no es cumplimiento completo",
        body: [
          "Tener número de registro no significa estar al día. Hay que adherirse a un sistema colectivo (SCRAP) para los envases domésticos, declarar cada año por material y revisar el etiquetado y, si hay plástico no reutilizable, el impuesto especial de la Ley 7/2022. Tampoco recogemos residuos: eso lo hace el sistema colectivo. Si solo necesitas registrarte, tienes la página de registro de envases.",
        ],
      },
    ],
    provider: "directo",
    providerText:
      "La representación la presta directamente PRAETORIA SL, establecida en España, después de comprobar los requisitos de tu caso y firmar un mandato escrito. Si una parte exige otro profesional, te decimos quién antes de empezar.",
    offer: {
      need: "epr-rep",
      forWhom: [
        "Tiendas online de otros países de la UE que envían directamente a consumidores en España",
        "Marcas de fuera de la UE que venden en Amazon.es o en su propia web",
        "Vendedores a los que Amazon u otra plataforma piden el número de registro español",
      ],
      whenMandatory: [
        "Fabricante establecido en otro Estado miembro o en un tercer país que vende por primera vez en España directamente a usuarios finales",
        "No suele serlo si vendes a un importador o distribuidor establecido en España, que es quien pone el producto en el mercado",
        "Tampoco si tienes una filial española que actúa como productora",
        "Otros flujos (pilas, aparatos eléctricos, textil) tienen reglas propias: no se extiende el servicio sin pedirlo",
      ],
      modalities: [
        { name: "Alta y registro", text: "Comprobación de la condición de productor, preparación de la representación (NIF, certificado o apoderamiento) e inscripción en el Registro de Productores." },
        { name: "Representación anual", text: "Actuamos como tu representante autorizado en España: comunicaciones y requerimientos del Ministerio, avisos y renovaciones, dentro del mandato." },
        { name: "Declaraciones de envases", text: "Información anual de envases puestos en el mercado por material, o declaración simplificada si tu volumen lo permite." },
        { name: "Paquete integral anual", text: "Alta, mandato, coordinación del SCRAP y declaración anual. Cumplimiento medioambiental recurrente con un solo interlocutor." },
      ],
      outcomes: [
        "Número de inscripción en el Registro para dárselo a Amazon, plataformas y clientes",
        "Mandato escrito con qué hacemos, qué datos aportas y cuándo",
        "Adhesión al SCRAP coordinada, con sus contribuciones separadas de nuestros honorarios",
        "Calendario de declaraciones, renovaciones y vencimientos",
        "Un interlocutor para cualquier comunicación o requerimiento del Ministerio",
      ],
      documents: [
        "Escritura o certificado registral de la empresa y su número fiscal",
        "Relación de productos y envases por material, con pesos aproximados",
        "Canales de venta y unidades estimadas enviadas a España",
        "Poder del firmante y datos para la representación",
      ],
      process: [
        { title: "Solicitud", text: "Formulario de tres pasos: país, productos, envases, canales, cantidades y situación actual." },
        { title: "Evaluación", text: "Confirmamos si eres el productor en España y qué obligaciones tienes." },
        { title: "Propuesta escrita", text: "Alcance, entregables, datos que aportas, honorarios y costes externos por separado." },
        { title: "Identificación y mandato", text: "Comprobamos la identidad de la empresa y firmamos el mandato." },
        { title: "Registro y SCRAP", text: "Apoderamiento, inscripción y coordinación del sistema colectivo." },
        { title: "Declaraciones y renovación", text: "Recogida de datos, declaraciones, vencimientos y renovación del mandato." },
      ],
      complementary: [
        { label: "Registro de envases (si solo necesitas el alta)", href: "/servicios/epr-registro-envases/" },
        { label: "Representante fiscal y alta en el IVA español", href: "/servicios/representacion-fiscal/" },
        { label: "GPSR y persona responsable en la UE", href: "/servicios/gpsr-seguridad-productos/" },
        { label: "Evaluador gratuito de EPR y envases", href: "/herramientas/evaluador-epr-envases/" },
      ],
      notThis:
        "El representante autorizado de envases no es el representante fiscal a efectos del IVA ni el operador económico responsable que exige el GPSR. Tampoco asume toda tu responsabilidad legal: actúa en tu nombre para lo que fija el mandato, y la exactitud de los datos sigue siendo tuya.",
    },
    faqs: [
      {
        q: "¿Qué es un representante autorizado de envases y quién tiene que nombrarlo?",
        a: "Es quien actúa en España, con mandato escrito, en nombre de un productor establecido en otro país para cumplir su responsabilidad ampliada por los envases. Tiene que nombrarlo el productor extranjero que vende envases o productos envasados directamente a usuarios finales en España. No es el representante fiscal del IVA ni la persona responsable del GPSR.",
      },
      {
        q: "Mi empresa está en Portugal y vende online en España. ¿Necesito representante?",
        a: "Según la nota del Ministerio, si vendes directamente a usuarios finales en España eres productor aquí y debes designar representante autorizado. El propio Ministerio usa un ejemplo de empresa portuguesa.",
      },
      {
        q: "¿Amazon no se encarga de esto?",
        a: "Las plataformas no son productoras. Deben comprobar que estás inscrito y pedirte una autocertificación, pero la obligación es tuya.",
      },
      {
        q: "¿Cuánto cuesta sacar el número EPR con representante autorizado?",
        a: `Como referencia, el alta cuesta ${eprFee(0)}, la representación anual ${eprFee(1)}, cada declaración ${eprFee(2)} y el paquete integral del primer año ${eprFee(3)}, siempre más IVA. El presupuesto final depende de productos, materiales y canales, y separa nuestros honorarios de las contribuciones del SCRAP y de cualquier tasa.`,
      },
      {
        q: "¿Podéis usar vuestros datos en mis etiquetas desde hoy?",
        a: "No. Solo después de aceptar el encargo y firmar el mandato.",
      },
    ],
    sources: [
      S.rdEnvases,
      S.ppwr,
      { label: "MITECO, nota interpretativa sobre la inscripción de productores de envases (27/07/2026)", url: "https://www.miteco.gob.es/content/dam/miteco/es/calidad-y-evaluacion-ambiental/sgecocir/envases/Nota%20interpretativa%20del%20Ministerio%20para%20la%20Transici%C3%B3n%20Ecol%C3%B3gica%20y%20el%20Reto%20Demogr%C3%A1fico%20Inscripcion%20RPP%20envases.pdf" },
      S.ley7,
      { label: "Ministerio federal alemán de Medio Ambiente (BMUKN), suspensión de la regla del representante autorizado (04/12/2026, en alemán)", url: "https://www.bundesumweltministerio.de/ME12010" },
      {
        label: "Packaging Europe, acuerdo provisional sobre el representante autorizado de la PPWR (02/12/2026, en inglés)",
        url: "https://www.packagingeurope.com/eu-council-and-parliament-simplify-ppwrs-authorized-representative-rules/",
      },
    ],
    related: ["/servicios/epr-registro-envases/", "/servicios/representacion-fiscal/", "/servicios/gpsr-seguridad-productos/"],
    tools: ["evaluador-epr-envases"],
    quote: { services: ["epr", "rep"], markets: ["ES"] },
    review: { ...pending("España / UE", "Verificar redacción literal del art. 17.2 RD 1055/2022 y su encaje con los arts. 44–45 del Reglamento 2025/40. Requisitos internos (seguro, objeto social) pendientes: ver documento de revisión."), updatedAt: "2026-12-08" },
  }),
  svc({
    slug: "gpsr-seguridad-productos",
    navLabel: "GPSR y seguridad de productos",
    metaTitle: "Normativa GPSR: qué exige para vender online y en Amazon",
    metaDescription:
      "Qué exige el Reglamento (UE) 2023/988 para vender online y en Amazon. Revisamos fichas y etiquetas y, previa evaluación, podemos ser persona responsable.",
    eyebrow: "Cumplimiento de productos",
    h1: "Cumplimiento GPSR y representante autorizado en la UE",
    intro:
      "Desde el 13 de diciembre de 2024 se aplica el Reglamento (UE) 2023/988. Cada oferta online tiene que identificar al fabricante y, si está fuera de la UE, al operador económico responsable establecido en la Unión. Revisamos tu catálogo, coordinamos la documentación y, tras una evaluación individual, podemos asumir la representación.",
    highlights: [
      "Asesoramiento jurídico GPSR y revisión documental",
      "Auditoría de fichas de producto y etiquetado",
      "Coordinación con colaboradores técnicos cuando hace falta",
      "Representante autorizado o persona responsable, previa evaluación",
    ],
    sections: [
      {
        h2: "Tres papeles distintos",
        body: [
          "Asesorar sobre el GPSR no es lo mismo que representar al fabricante. El representante autorizado actúa por mandato escrito del fabricante (artículo 10 del GPSR). El operador económico responsable es quien responde en la UE de las tareas del artículo 16 del GPSR y del artículo 4 del Reglamento 2019/1020: puede ser el fabricante establecido en la UE, el importador, el representante autorizado o, en su defecto, el prestador de servicios logísticos. Sus datos deben figurar en el producto o el envase.",
        ],
      },
      {
        h2: "Qué debe aparecer en tu ficha",
        body: ["El artículo 19 del GPSR exige que la oferta en línea muestre, de forma clara y visible:"],
        bullets: [
          "Nombre, marca y datos de contacto del fabricante",
          "Datos de la persona responsable en la UE si el fabricante está fuera",
          "Información que permita identificar el producto, con imagen y tipo",
          "Advertencias e información de seguridad en la lengua del país",
        ],
      },
      {
        h2: "Cuándo aceptamos la representación",
        body: [
          "Antes de aceptar revisamos la documentación técnica, la evaluación del riesgo, que el fabricante sea verificable, el procedimiento de incidentes y retiradas, nuestra capacidad efectiva y la cobertura del seguro. Ningún fabricante puede usar nuestro nombre o domicilio como persona responsable antes de formalizar el encargo.",
          "Productos sencillos se estudian caso a caso. Juguetes, aparatos eléctricos, baterías, maquinaria, cosméticos y productos sanitarios necesitan revisión sectorial con un especialista y pueden quedar fuera. No declaramos ninguna categoría segura de forma automática.",
        ],
      },
    ],
    provider: "mixto",
    providerText:
      "El asesoramiento jurídico lo presta directamente Praetoria Abogados. Somos un despacho de abogados, no una ingeniería, un laboratorio de ensayos ni un organismo de certificación: si un producto necesita ensayos o conocimiento técnico, intervienen colaboradores especializados que te identificamos en el presupuesto.",
    offer: {
      need: "gpsr",
      forWhom: [
        "Marcas de fuera de la UE que venden en Amazon y marketplaces europeos",
        "Empresas que importan y venden con marca propia",
        "Vendedores a los que el marketplace pide los datos del operador responsable",
        "Tiendas que quieren revisar fichas y etiquetas antes de una inspección",
      ],
      whenMandatory: [
        "Productos de consumo no alimentarios comercializados en la UE, también online",
        "Fabricante fuera de la UE: tiene que haber un operador económico establecido en la Unión",
        "La oferta online debe identificar fabricante, persona responsable y producto (art. 19)",
        "La normativa sectorial (CE, juguetes, cosmética) se aplica además, no en lugar del GPSR",
      ],
      modalities: [
        { name: "Asesoramiento y auditoría de fichas", text: "Revisión jurídica de fichas de producto, etiquetado e información obligatoria según el GPSR." },
        { name: "Revisión documental", text: "Qué documentación técnica existe, qué falta y quién debe aportarla, producto a producto." },
        { name: "Coordinación del cumplimiento", text: "Plan de adaptación y coordinación con laboratorios o técnicos cuando el producto lo requiere." },
        { name: "Representación y persona responsable", text: "Solo tras evaluación individual del producto, la documentación, el riesgo, la capacidad y el seguro, con mandato escrito." },
      ],
      outcomes: [
        "Lista de lo que debe mostrar cada ficha y cada etiqueta",
        "Plan de documentos pendientes por producto",
        "Reparto claro de papeles: fabricante, importador, representante",
        "Interlocutor ante autoridades y marketplaces, si aceptamos el mandato",
      ],
      documents: [
        "Relación de productos y categorías",
        "Datos del fabricante y documentación técnica disponible",
        "Etiquetas, instrucciones e imágenes de las fichas",
        "Canales, ASIN y mercados donde vendes",
      ],
      process: [
        { title: "Solicitud", text: "País, papel en la cadena, categoría, fabricante, canales y documentos que ya tienes." },
        { title: "Evaluación inicial", text: "Productos, riesgos y mercados." },
        { title: "Propuesta escrita", text: "Asesoramiento, coordinación técnica y, en su caso, representación, por separado." },
        { title: "Revisión y plan", text: "Fichas, etiquetas y documentación." },
        { title: "Mandato, si se acepta", text: "Solo tras la evaluación individual y con control de cambios de producto e incidencias." },
      ],
      complementary: [
        { label: "Representante autorizado de envases", href: "/servicios/representante-autorizado-epr/" },
        { label: "Abogados ecommerce", href: "/servicios/abogados-ecommerce/" },
        { label: "Evaluador gratuito GPSR", href: "/herramientas/evaluador-gpsr/" },
        { label: "Evaluador Amazon FBA", href: "/herramientas/evaluador-amazon-fba/" },
      ],
      notThis:
        "El representante autorizado no es el importador, el distribuidor ni el fabricante, y tampoco certifica el marcado CE ni actúa como organismo notificado. No damos garantías de conformidad.",
    },
    faqs: [
      {
        q: "¿El GPSR sustituye al marcado CE?",
        a: "No. El GPSR es la red de seguridad general. Si tu producto tiene legislación sectorial (juguetes, baja tensión, cosméticos), esa normativa sigue aplicándose.",
      },
      {
        q: "Mi proveedor está en China. ¿Puedo vender en Amazon Europa?",
        a: "Sí, pero tiene que haber un operador económico establecido en la UE para ese producto, y sus datos deben constar en el producto y en la ficha.",
      },
      {
        q: "¿Puedo poner ya vuestros datos como persona responsable?",
        a: "No. Solo después de la evaluación y de firmar el mandato.",
      },
    ],
    sources: [S.gpsr, S.surveillance],
    related: ["/servicios/representante-autorizado-epr/", "/servicios/abogados-ecommerce/", "/marketplaces/amazon-fba/"],
    tools: ["evaluador-gpsr"],
    quote: { services: ["gpsr"] },
    review: { ...pending("UE", "Verificar arts. 3.9, 10, 16 y 19 GPSR y art. 4 Reglamento 2019/1020. Seguro y recursos técnicos pendientes de confirmar (documento de revisión)."), updatedAt: "2026-11-30" },
  }),
  svc({
    slug: "abogados-ecommerce",
    navLabel: "Abogados ecommerce",
    metaTitle: "Abogados especializados en ecommerce y marketplaces",
    metaDescription:
      "Abogados para tiendas online y vendedores de Amazon: condiciones de venta, consumidores, protección de datos, contratos y conflictos con plataformas.",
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
    metaTitle: "Recuperación de IVA soportado en el extranjero",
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
