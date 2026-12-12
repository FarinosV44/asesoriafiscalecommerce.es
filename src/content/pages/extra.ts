import { pending, S } from "./review";
import type { Input } from "./services";

/**
 * Páginas que completan la fase 1 (#8, #9, #10, #12, #13): flujos EPR distintos de los envases, etiquetado y CE,
 * importaciones, regularizaciones, Bélgica, Polonia, WooCommerce y Miravia. Borradores en revisión: noindex.
 */
const svc = (p: Input) => ({ kind: "servicio", ...p }) as const;
const country = (p: Input) => ({ kind: "pais", ...p }) as const;
const mk = (p: Input) => ({ kind: "marketplace", ...p }) as const;
const sol = (p: Input) => ({ kind: "solucion", ...p }) as const;
const day = "2026-11-30";
const draft = (j: string, notes: string) => ({ ...pending(j, notes), updatedAt: day });

const raeeLaw = { label: "Real Decreto 110/2015 sobre residuos de aparatos eléctricos y electrónicos (BOE)", url: "https://www.boe.es/buscar/act.php?id=BOE-A-2015-2210" };
const weeeDirective = { label: "Directiva 2012/19/UE sobre RAEE (EUR-Lex)", url: "https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:32012L0019" };
const batteriesReg = { label: "Reglamento (UE) 2023/1542 relativo a las pilas y baterías (EUR-Lex)", url: "https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:32023R1542" };
const rii = { label: "Ministerio de Industria, Registro Integrado Industrial", url: "https://industria.gob.es/registros-industriales/RII/Paginas/Index.aspx" };
const nlf = { label: "Reglamento (CE) 765/2008 sobre acreditación y marcado CE (EUR-Lex)", url: "https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:32008R0765" };
const rdLabel = { label: "Real Decreto 1468/1988 sobre etiquetado de productos industriales (BOE)", url: "https://www.boe.es/buscar/act.php?id=BOE-A-1988-29001" };
const customsCode = { label: "Reglamento (UE) 952/2013, código aduanero de la Unión (EUR-Lex)", url: "https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:32013R0952" };
const aeatEori = { label: "Agencia Tributaria, número EORI", url: "https://sede.agenciatributaria.gob.es/Sede/aduanas/gestiones-aduaneras/numero-eori.html" };
const fostPlus = { label: "Fost Plus, envases domésticos en Bélgica", url: "https://www.fostplus.be/" };
const ivcie = { label: "Comisión Interregional del Embalaje (IVCIE), Bélgica", url: "https://www.ivcie.be/" };
const finBe = { label: "SPF Finances, IVA en Bélgica", url: "https://finances.belgium.be/" };
const finBeNonEstablished = { label: "SPF Finances, identificación a la TVA (incluye al sujeto pasivo no establecido, PDF en francés)", url: "https://www.minfin.fgov.be/myminfin-rest/finform/public/pdf/3704" };
const bdo = { label: "BDO, registro polaco de productos y envases", url: "https://bdo.mos.gov.pl/" };
const finPl = { label: "Ministerio de Finanzas de Polonia, IVA", url: "https://www.podatki.gov.pl/" };
const verifactu = { label: "Agencia Tributaria, sistemas informáticos de facturación (Verifactu)", url: "https://sede.agenciatributaria.gob.es/Sede/iva/sistemas-informaticos-facturacion-verifactu.html" };

export const extraServices = [
  svc({
    slug: "raee-aparatos-electricos",
    navLabel: "RAEE: aparatos eléctricos y electrónicos",
    metaTitle: "Registro RAEE para vender aparatos eléctricos online",
    metaDescription:
      "Qué exige vender aparatos eléctricos en España y la UE: registro de productores, sistema de gestión, contenedor tachado y representante autorizado.",
    eyebrow: "EPR · Aparatos eléctricos",
    h1: "RAEE: lo que exige vender aparatos eléctricos y electrónicos online",
    intro:
      "Si vendes algo con enchufe, batería o pila, desde un cargador hasta una lámpara o un juguete con luces, eres productor de aparatos eléctricos y electrónicos en el país donde llegan al consumidor. Eso implica registro, un sistema que financie la recogida, marcado del producto y declaraciones periódicas, además de lo que ya haces por los envases.",
    highlights: [
      "Registro de productores de aparatos eléctricos en España",
      "Adhesión a un sistema colectivo o individual",
      "Contenedor tachado y número de registro en el producto",
      "Representante autorizado si vendes desde otro país",
    ],
    sections: [
      {
        h2: "Quién es productor",
        body: [
          "El Real Decreto 110/2015, que traspone la Directiva 2012/19/UE, considera productor a quien fabrica, importa o pone por primera vez en el mercado español aparatos eléctricos y electrónicos, también si vende a distancia desde otro país directamente a usuarios en España. Cuenta tanto la marca propia como la reventa de productos importados.",
          "Quien vende desde otro Estado a usuarios finales en España tiene que designar un representante autorizado aquí, igual que un vendedor español que vende a distancia en otros países necesita uno en cada uno de ellos.",
        ],
      },
      {
        h2: "Qué hay que hacer",
        body: ["Las obligaciones habituales de un vendedor online son estas:"],
        bullets: [
          "Inscribirse en la sección de productores de aparatos eléctricos y electrónicos del Registro Integrado Industrial",
          "Adherirse a un sistema colectivo de responsabilidad ampliada o montar uno individual",
          "Marcar los aparatos con el contenedor tachado e indicar el número de registro en facturas",
          "Declarar periódicamente los aparatos puestos en el mercado por categoría",
          "Informar al consumidor de cómo devolver el aparato usado",
        ],
      },
      {
        h2: "Si vendes fuera de España",
        body: [
          "Cada país tiene su registro: en Alemania, la fundación EAR y un representante autorizado para quien no tiene sede allí; en Francia, la adhesión a un eco-organismo con su identificador único. Amazon y otros marketplaces piden esos números para dejarte vender.",
        ],
      },
    ],
    provider: "mixto",
    providerText:
      "La parte española la presta Praetoria Abogados. Los registros en otros países se coordinan con profesionales o representantes locales que te identificamos en el presupuesto.",
    faqs: [
      {
        q: "Vendo cables y cargadores. ¿Son aparatos eléctricos?",
        a: "Los cargadores sí. Los cables sueltos dependen de su función; lo revisamos con tu catálogo.",
      },
      {
        q: "¿Las pilas que incluyo van por aquí?",
        a: "No. Las pilas y baterías tienen su propio régimen y registro, aunque vayan dentro del aparato.",
      },
      {
        q: "¿Qué pasa si no me registro?",
        a: "Los marketplaces pueden bloquear tus fichas y la Administración puede sancionarte. Además, sin sistema de gestión estás incumpliendo la obligación de financiar la recogida.",
      },
    ],
    sources: [raeeLaw, weeeDirective, rii, S.lucid],
    related: ["/servicios/pilas-baterias/", "/servicios/epr-registro-envases/", "/servicios/etiquetado-marcado-ce/"],
    tools: ["evaluador-epr-envases", "evaluador-obligaciones-ecommerce"],
    quote: { services: ["epr"] },
    review: draft("España / UE", "Confirmar artículo del RD 110/2015 sobre representante autorizado, periodicidad de declaraciones y sección del RII."),
  }),
  svc({
    slug: "pilas-baterias",
    navLabel: "Pilas y baterías",
    metaTitle: "Pilas y baterías: obligaciones para vendedores online",
    metaDescription:
      "El Reglamento europeo de pilas y baterías: registro de productores, responsabilidad ampliada, etiquetado y representante autorizado en cada país.",
    eyebrow: "EPR · Pilas y baterías",
    h1: "Pilas y baterías: qué exige el nuevo reglamento a quien vende online",
    intro:
      "Si vendes pilas sueltas, aparatos con batería o baterías de bicicletas y patinetes, te afecta el Reglamento (UE) 2023/1542. Sustituye poco a poco a la directiva anterior con obligaciones nuevas de etiquetado, información y responsabilidad ampliada, que se aplican por fases.",
    highlights: [
      "Registro de productores en cada país de venta",
      "Responsabilidad ampliada y sistema de recogida",
      "Etiquetado, recogida separada y nuevas marcas",
      "Representante autorizado si no estás establecido",
    ],
    sections: [
      {
        h2: "Qué cambia con el reglamento europeo",
        body: [
          "El Reglamento (UE) 2023/1542 se aplica desde febrero de 2024, con obligaciones que entran en vigor en fechas distintas: etiquetado, información sobre capacidad, pasaporte digital para baterías industriales y de vehículos eléctricos, y diligencia debida en la cadena de suministro para los operadores más grandes.",
          "La responsabilidad ampliada del productor incluye registrarse en cada Estado donde comercializas por primera vez, financiar la recogida y, si no estás establecido allí, designar un representante autorizado. Hay propuestas europeas para simplificar parte de estas obligaciones; hasta que se aprueben, se aplican tal como se publicaron.",
        ],
      },
      {
        h2: "En España",
        body: [
          "Los productores de pilas y baterías se inscriben en el registro correspondiente del Registro Integrado Industrial y se adhieren a un sistema de gestión. Una pila dentro de un aparato también cuenta: el vendedor del aparato es productor de la pila que incluye.",
        ],
      },
    ],
    provider: "mixto",
    faqs: [
      {
        q: "Solo vendo aparatos con la batería incorporada. ¿Me afecta?",
        a: "Sí. Quien pone en el mercado un aparato con batería es productor de esa batería a efectos de este régimen.",
      },
      {
        q: "¿Se aplica todo ya?",
        a: "No. El reglamento tiene un calendario por fases. Te decimos qué fechas te afectan según el tipo de batería.",
      },
    ],
    sources: [batteriesReg, rii],
    related: ["/servicios/raee-aparatos-electricos/", "/servicios/gpsr-seguridad-productos/", "/servicios/etiquetado-marcado-ce/"],
    tools: ["evaluador-epr-envases"],
    quote: { services: ["epr"] },
    review: draft("UE / España", "Confirmar calendario de aplicación por obligación del Reglamento 2023/1542 y normativa española de desarrollo vigente."),
  }),
  svc({
    slug: "epr-textil",
    navLabel: "EPR textil",
    metaTitle: "EPR textil: responsabilidad del productor en ropa y calzado",
    metaDescription:
      "Responsabilidad ampliada del productor para textiles: qué países la exigen ya a quien vende ropa, calzado o textil hogar y qué hacer si vendes online.",
    eyebrow: "EPR · Textil",
    h1: "EPR textil: qué supone para quien vende ropa, calzado o textil hogar",
    intro:
      "La ropa, el calzado y el textil de hogar se suman a los envases y los aparatos eléctricos como productos con responsabilidad ampliada del productor. Francia lo aplica desde hace años y otros países, como los Países Bajos, ya lo han puesto en marcha. La normativa europea extiende la obligación a todos los Estados.",
    highlights: [
      "Ya obligatorio en Francia y Países Bajos",
      "Registro y contribución por cada prenda",
      "España, pendiente de su desarrollo reglamentario",
      "Marketplaces que comprueban el registro",
    ],
    sections: [
      {
        h2: "Dónde se aplica",
        body: [
          "En Francia los productores de textiles, calzado y ropa de hogar se adhieren a un eco-organismo y obtienen un identificador único que deben mostrar. En los Países Bajos existe un régimen específico para prendas desde 2023. La Directiva marco de residuos revisada en 2025 obliga a todos los Estados a crear regímenes de responsabilidad ampliada para textiles en los próximos años.",
          "En España, la Ley 7/2022 previó este régimen y su desarrollo reglamentario está pendiente a la fecha de esta página. Lo revisamos en cada presupuesto.",
        ],
      },
      {
        h2: "Qué tienes que preparar",
        body: ["Aunque tu país aún no lo exija, si vendes a otros ya puedes estar obligado:"],
        bullets: [
          "Lista de productos por categoría textil y peso aproximado",
          "Registro y adhesión en cada país donde ya aplica",
          "Identificador visible en tus condiciones de venta cuando se exige",
          "Calendario de declaraciones por país",
        ],
      },
    ],
    provider: "colaborador",
    faqs: [
      {
        q: "Vendo en Amazon.fr. ¿Necesito el registro textil francés?",
        a: "Si vendes ropa, calzado o textil de hogar a consumidores franceses, sí. Amazon lo pide.",
      },
      {
        q: "¿Ya es obligatorio en España?",
        a: "A la fecha de esta página, el régimen español está pendiente de desarrollo. Lo comprobamos cuando nos pidas presupuesto.",
      },
    ],
    sources: [S.ley7, S.ademe],
    related: ["/servicios/epr-registro-envases/", "/paises/francia/", "/paises/paises-bajos/"],
    tools: ["evaluador-epr-envases"],
    quote: { services: ["epr"], markets: ["FR", "NL"] },
    review: draft("UE / Francia / Países Bajos / España", "Confirmar número y plazos de la Directiva de residuos revisada en 2025 y estado del real decreto español de textiles."),
  }),
  svc({
    slug: "etiquetado-marcado-ce",
    navLabel: "Etiquetado y marcado CE",
    metaTitle: "Etiquetado y marcado CE para vender productos online",
    metaDescription:
      "Qué etiqueta y documentación necesita un producto para venderse en España y la UE: marcado CE si aplica, declaración de conformidad e idioma.",
    eyebrow: "Cumplimiento de productos",
    h1: "Etiquetado y marcado CE: qué necesita tu producto antes de venderlo",
    intro:
      "El marcado CE no es un sello de calidad: indica que el fabricante declara que el producto cumple la normativa europea que le aplica. Solo lo llevan los productos de las categorías reguladas (electrónica, juguetes, maquinaria, equipos de protección…). Todos, lleven CE o no, necesitan un etiquetado correcto en el idioma del país.",
    highlights: [
      "Qué normativa sectorial aplica a cada producto",
      "Declaración UE de conformidad y documentación técnica",
      "Etiquetado en castellano y datos obligatorios",
      "Coordinación con laboratorios cuando hacen falta ensayos",
    ],
    sections: [
      {
        h2: "Cuándo lleva marcado CE un producto",
        body: [
          "Solo cuando una norma de armonización europea lo exige: baja tensión, compatibilidad electromagnética, equipos radioeléctricos, juguetes, maquinaria o equipos de protección individual, entre otras. El Reglamento (CE) 765/2008 fija los principios del marcado. Poner el CE en un producto que no lo necesita, o sin haber hecho la evaluación, es una infracción.",
        ],
      },
      {
        h2: "Etiquetado en España",
        body: [
          "El Real Decreto 1468/1988 exige que el etiquetado, las instrucciones y las advertencias de los productos industriales que se venden en España estén al menos en castellano. A eso se suman los datos del fabricante y de la persona responsable en la UE que pide el GPSR, y las marcas de reciclaje y de aparatos eléctricos cuando proceden.",
        ],
        bullets: [
          "Identificación del producto (modelo, lote o número de serie)",
          "Fabricante y persona responsable en la UE",
          "Advertencias e instrucciones en castellano",
          "Marcado CE y número del organismo notificado si interviene",
        ],
      },
      {
        h2: "Qué hacemos y qué no",
        body: [
          "Identificamos qué normativa aplica, revisamos etiquetas, instrucciones y la declaración de conformidad, y te decimos qué falta. No somos laboratorio ni organismo notificado: si hacen falta ensayos, coordinamos con uno que te identificamos en el presupuesto.",
        ],
      },
    ],
    provider: "mixto",
    faqs: [
      {
        q: "Mi proveedor chino me da un certificado CE. ¿Es suficiente?",
        a: "Un «certificado CE» de un tercero no sustituye a la declaración UE de conformidad del fabricante ni a la documentación técnica. Conviene revisarlo antes de vender.",
      },
      {
        q: "¿Las instrucciones en inglés valen para España?",
        a: "No. Deben estar al menos en castellano.",
      },
    ],
    sources: [nlf, rdLabel, S.gpsr],
    related: ["/servicios/gpsr-seguridad-productos/", "/servicios/raee-aparatos-electricos/", "/servicios/abogados-ecommerce/"],
    tools: ["evaluador-etiquetado-marcado-ce", "evaluador-gpsr"],
    quote: { services: ["gpsr"] },
    review: draft("UE / España", "Revisar vigencia del RD 1468/1988 y lista de actos de armonización de ejemplo."),
  }),
  svc({
    slug: "importaciones-eori",
    navLabel: "Importaciones, aduanas y EORI",
    metaTitle: "Importar productos para vender online: EORI, aduana e IVA",
    metaDescription:
      "Qué necesita un vendedor online que importa de fuera de la UE: número EORI, despacho de aduana, IVA a la importación, IVA diferido, IOSS y aranceles.",
    eyebrow: "Fiscalidad e IVA",
    h1: "Importar productos para vender online: EORI, aduana e IVA a la importación",
    intro:
      "Si compras a un proveedor de fuera de la UE y la mercancía entra a tu nombre, eres importador. Necesitas un número EORI, un despacho de aduana, pagar o diferir el IVA a la importación y los aranceles que correspondan, y conservar la documentación. Elegir bien quién figura como importador evita problemas fiscales y de responsabilidad de producto.",
    highlights: [
      "Número EORI para operar en aduanas",
      "IVA a la importación y opción de IVA diferido",
      "IOSS para envíos de poco valor a consumidores",
      "Quién es importador a efectos de producto (GPSR)",
    ],
    sections: [
      {
        h2: "EORI y despacho",
        body: [
          "El número EORI identifica a los operadores ante las aduanas de la UE. En España lo asigna la Agencia Tributaria y suele coincidir con el NIF precedido de ES. La declaración de importación la presenta normalmente un representante aduanero o el transitario; tú respondes de los datos que facilitas.",
        ],
      },
      {
        h2: "IVA a la importación",
        body: [
          "El IVA se liquida en aduana, aunque quienes presentan declaraciones mensuales pueden optar por el IVA diferido e ingresarlo en el modelo 303, donde también lo deducen. Para envíos a consumidores de hasta 150 € existe el régimen IOSS. Las reglas de la franquicia arancelaria para envíos de poco valor están cambiando en la UE: revisamos las vigentes en tu caso.",
        ],
      },
      {
        h2: "Importador también a efectos de producto",
        body: [
          "Quien importa a su nombre es importador a efectos del GPSR y de la normativa de envases y aparatos eléctricos. Tiene obligaciones de verificación y su nombre debe figurar en el producto. No representamos aduaneramente ni actuamos como importador; te asesoramos sobre el papel que te conviene.",
        ],
      },
    ],
    provider: "mixto",
    providerText:
      "El asesoramiento fiscal y jurídico lo presta Praetoria Abogados. El despacho aduanero lo hace un representante aduanero o transitario: no asumimos esa representación ni la condición de importador.",
    faqs: [
      {
        q: "¿Cómo obtengo el EORI?",
        a: "En la sede de la Agencia Tributaria. Si ya tienes NIF, el trámite es sencillo.",
      },
      {
        q: "¿Me conviene el IVA diferido?",
        a: "Si importas con frecuencia, suele mejorar la tesorería, porque no adelantas el IVA en aduana. Exige presentar declaraciones mensuales.",
      },
    ],
    sources: [customsCode, aeatEori, S.liva],
    related: ["/servicios/iva-internacional/", "/servicios/oss-ioss/", "/servicios/gpsr-seguridad-productos/"],
    tools: ["evaluador-fiscalidad-internacional"],
    quote: { services: ["vat"] },
    review: draft("UE / España", "Confirmar requisitos vigentes del IVA diferido (art. 167.Dos LIVA) y estado de la reforma de la franquicia de 150 €."),
  }),
];

export const extraSolutions = [
  sol({
    slug: "regularizar-iva-ecommerce",
    navLabel: "Tengo que regularizar IVA atrasado",
    metaTitle: "Regularizar IVA atrasado de tu tienda online o Amazon",
    metaDescription:
      "Qué hacer si no declaraste bien el IVA de tus ventas online o del stock de Amazon en otros países: recargos, declaraciones complementarias y orden de los pasos.",
    eyebrow: "Soluciones",
    h1: "Tengo IVA atrasado sin declarar por mis ventas online: cómo regularizarlo",
    intro:
      "Es frecuente: se activa el programa paneuropeo de Amazon, se supera el umbral de 10.000 € sin darse cuenta o se olvida el modelo 349. Regularizar antes de que llegue un requerimiento cuesta mucho menos que esperar, porque los recargos por presentación voluntaria son más bajos que las sanciones.",
    highlights: [
      "Reconstruir ventas y traslados con los informes de Amazon",
      "Declaraciones complementarias en España",
      "Registros atrasados en otros países",
      "Recargos menores que las sanciones",
    ],
    sections: [
      {
        h2: "Por qué conviene hacerlo cuanto antes",
        body: [
          "Si presentas fuera de plazo sin requerimiento previo, el artículo 27 de la Ley General Tributaria aplica recargos que empiezan en el 1 % más un 1 % por mes completo de retraso y llegan al 15 % más intereses pasados doce meses, sin sanción. Si la Administración te requiere antes, puede haber sanciones bastante mayores.",
        ],
      },
      {
        h2: "Cómo lo hacemos",
        body: ["El orden importa:"],
        bullets: [
          "Descargar el informe de transacciones de IVA de Amazon y las ventas de tu tienda",
          "Reconstruir qué vendiste, desde dónde y a quién",
          "Calcular lo que falta en España: 303, 349, OSS",
          "Registrarte y regularizar en los países donde tuviste stock",
          "Presentar todo de forma coordinada y valorar compensaciones",
        ],
      },
      {
        h2: "En otros países",
        body: [
          "Cada país tiene sus propios recargos y procedimientos. Alemania, Francia o Italia permiten regularizar voluntariamente con condiciones distintas. Lo coordinamos con profesionales locales.",
        ],
      },
    ],
    provider: "mixto",
    faqs: [
      {
        q: "¿Puedo regularizar si ya me han enviado una carta?",
        a: "Depende de qué carta. Si es un requerimiento sobre ese impuesto y periodo, ya no es voluntario. Si es informativa, todavía puede serlo. Mándanos la fecha y el tipo de comunicación.",
      },
      {
        q: "¿Cuánto tiempo hacia atrás se puede regularizar?",
        a: "En España, en general, los periodos no prescritos: cuatro años. Otros países tienen plazos distintos.",
      },
    ],
    sources: [S.lgt, S.liva, S.amazonVat],
    related: ["/servicios/iva-internacional/", "/blog/stock-amazon-otros-paises-iva/", "/soluciones/inspeccion-fiscal-ecommerce/"],
    tools: ["evaluador-amazon-fba", "evaluador-fiscalidad-internacional"],
    quote: { services: ["vat", "tax"] },
    review: draft("España / UE", "Confirmar redacción vigente del art. 27 LGT (recargos por declaración extemporánea)."),
  }),
];

export const extraCountries = [
  country({
    slug: "belgica",
    navLabel: "Bélgica",
    metaTitle: "IVA en Bélgica para vender online: tipos, alta y envases",
    metaDescription:
      "Tipos de IVA en Bélgica (21 %, 12 % y 6 %), cuándo necesitas número de IVA belga, representante para empresas de fuera de la UE y envases con Fost Plus.",
    eyebrow: "Países",
    h1: "IVA en Bélgica para vender online desde España",
    intro:
      "Bélgica es un mercado pequeño pero con tres lenguas oficiales y un sistema de envases propio. Desde España, la mayoría de tiendas venden con OSS; si guardas stock allí o haces ventas locales, necesitas número de IVA belga.",
    highlights: [
      "OSS si envías desde España",
      "IVA belga con stock en Bélgica",
      "Envases: Fost Plus y declaración a la IVCIE",
      "Etiquetado en las lenguas de la región de venta",
    ],
    sections: [
      {
        h2: "Tipos de IVA en Bélgica",
        body: [
          "Bélgica tiene un tipo general del 21 % y dos reducidos, del 12 % y del 6 %, además del 0 % para casos concretos. El 6 % es el de muchos productos de primera necesidad y el 12 % se aplica a categorías como parte de la restauración. Antes de fijar precios, comprueba el tipo de tu producto con su código y la lista del SPF Finances.",
        ],
        table: {
          caption: "Tipos de IVA en Bélgica",
          head: ["Tipo", "Uso"],
          rows: [
            ["21 %", "Tipo general: la mayoría de productos y servicios"],
            ["12 %", "Tipo intermedio para categorías concretas"],
            ["6 %", "Tipo reducido, muchos productos de primera necesidad"],
            ["0 %", "Casos tasados por la ley belga"],
          ],
        },
      },
      {
        h2: "Cuándo necesitas número de IVA belga",
        body: [
          "Las ventas a distancia desde España a consumidores belgas van con IVA español hasta el umbral conjunto de 10.000 € y, después, con IVA belga declarado por la OSS, sin alta en Bélgica.",
          "Con stock en Bélgica, o con ventas locales que la OSS no cubre, necesitas número de IVA belga. Una empresa de fuera de la UE tiene que nombrar un representante responsable establecido en Bélgica, que responde solidariamente del IVA. Para una empresa de otro país de la UE el representante es voluntario.",
        ],
      },
      {
        h2: "Envases",
        body: [
          "Quien pone envases domésticos en el mercado belga se adhiere a Fost Plus o declara directamente ante la Comisión Interregional del Embalaje (IVCIE). Los envases industriales y comerciales tienen su propio sistema. Revisa si tu volumen supera los umbrales de declaración.",
        ],
      },
      {
        h2: "Idioma",
        body: [
          "La información al consumidor debe estar en la lengua de la región donde se vende: neerlandés en Flandes, francés en Valonia y ambas en Bruselas. Para venta online a todo el país, lo prudente es ofrecer las dos.",
        ],
      },
    ],
    provider: "colaborador",
    faqs: [
      {
        q: "¿Necesito número de IVA belga para vender en Amazon.com.be?",
        a: "Solo si Amazon guarda tu stock en Bélgica o haces operaciones locales. Si envías desde España, normalmente basta la OSS.",
      },
      {
        q: "¿Mi registro de envases en España vale para Bélgica?",
        a: "No. Cada país tiene su sistema.",
      },
    ],
    sources: [finBe, finBeNonEstablished, fostPlus, ivcie, S.ossPortal],
    related: ["/paises/paises-bajos/", "/paises/francia/", "/servicios/iva-internacional/"],
    tools: ["evaluador-fiscalidad-internacional", "calculadora-iva-paises-ue"],
    quote: { services: ["vat", "epr"], markets: ["BE"] },
    review: draft("Bélgica", "Confirmar umbrales de declaración de la IVCIE y exigencias lingüísticas vigentes. D-104 (12/12/2026): nuevas secciones de tipos y alta; confirmar con el SPF Finances qué bienes van al 6 % y al 12 % en 2026 y el régimen del representante responsable."),
  }),
  country({
    slug: "polonia",
    navLabel: "Polonia",
    metaTitle: "Vender online en Polonia: IVA, JPK y registro BDO",
    metaDescription:
      "Qué necesita un vendedor online para vender en Polonia: IVA con stock en almacenes polacos, declaraciones JPK, registro BDO y etiquetado en polaco.",
    eyebrow: "Países",
    h1: "Vender online en Polonia desde España",
    intro:
      "Muchos vendedores llegan a Polonia sin buscarlo: Amazon guarda stock en sus almacenes polacos con el programa paneuropeo. Desde ese momento hace falta número de IVA polaco, declaraciones mensuales en formato JPK y, si pones envases en el mercado polaco, registro en la BDO.",
    highlights: [
      "IVA polaco si hay stock en Polonia",
      "Declaraciones JPK_V7 con datos de cada operación",
      "Registro BDO de productos y envases",
      "Etiquetado e instrucciones en polaco",
    ],
    sections: [
      {
        h2: "IVA",
        body: [
          "Las ventas a distancia desde España a consumidores polacos siguen la regla general: IVA español hasta 10.000 € y, después, IVA polaco por la OSS. Con stock en Polonia, necesitas número de IVA polaco y presentar las declaraciones en formato estructurado JPK, que incluyen el detalle de las operaciones.",
        ],
      },
      {
        h2: "Envases y registro BDO",
        body: [
          "La base de datos BDO registra a productores e introductores de envases, aparatos eléctricos y baterías. Para vender productos envasados a consumidores polacos conviene comprobar si tienes que registrarte y con qué sistema cumplir la recogida.",
        ],
      },
      {
        h2: "Si Amazon movió tu stock sin avisarte",
        body: [
          "Es el caso más habitual. Se resuelve registrándose, declarando los traslados y las ventas pendientes y, si hace falta, desactivando el almacenamiento en Polonia. Tienes una página sobre regularizar IVA atrasado.",
        ],
      },
    ],
    provider: "colaborador",
    faqs: [
      {
        q: "¿Puedo evitar el IVA polaco?",
        a: "Sí, si limitas tu inventario a almacenes de otros países en la configuración de Amazon. Si ya hubo stock en Polonia, hay que regularizar ese periodo.",
      },
      {
        q: "¿El JPK es una declaración distinta?",
        a: "Es el formato electrónico en el que Polonia recibe la declaración de IVA y el registro de operaciones.",
      },
    ],
    sources: [bdo, finPl, S.amazonVat],
    related: ["/marketplaces/amazon-paneuropeo/", "/soluciones/regularizar-iva-ecommerce/", "/servicios/iva-internacional/"],
    tools: ["evaluador-amazon-fba"],
    quote: { services: ["vat"], markets: ["PL"], channel: "amazon_paneu" },
    review: draft("Polonia", "Confirmar obligación de registro BDO para vendedores a distancia y periodicidad JPK."),
  }),
];

export const extraMarketplaces = [
  mk({
    slug: "woocommerce",
    navLabel: "WooCommerce y tienda propia",
    metaTitle: "Tienda online con WooCommerce: requisitos legales y fiscales",
    metaDescription:
      "Qué necesita una tienda propia en WooCommerce o similar: textos legales, cookies, IVA y OSS, facturación, devoluciones, envases y seguridad de producto.",
    eyebrow: "Marketplaces",
    h1: "Tienda propia con WooCommerce: lo legal y lo fiscal que tienes que tener",
    intro:
      "Con tienda propia no hay marketplace que te avise: tú eres responsable de los textos legales, de cobrar bien el IVA de cada país, de facturar y de registrar envases y productos. A cambio, controlas la relación con el cliente.",
    highlights: [
      "Aviso legal, condiciones, privacidad y cookies",
      "IVA de destino y OSS al superar 10.000 €",
      "Facturación y sistemas de facturación",
      "Envases y GPSR, que nadie hace por ti",
    ],
    sections: [
      {
        h2: "Textos y proceso de compra",
        body: [
          "La LSSI exige identificar a la empresa en la web. La normativa de consumo pide información precontractual completa, un botón de compra que indique la obligación de pago, la confirmación del pedido y el derecho de desistimiento de 14 días. Las cookies no técnicas necesitan consentimiento previo.",
        ],
      },
      {
        h2: "IVA y facturación",
        body: [
          "Configura los impuestos por país de destino si superas los 10.000 € de ventas a consumidores de otros países de la UE, y declara por la OSS. Revisa también el calendario de los nuevos sistemas de facturación (Verifactu), que afectan al software con el que emites facturas.",
        ],
      },
      {
        h2: "Producto y envases",
        body: [
          "Tu ficha de producto debe cumplir el GPSR, y tus envíos te convierten en productor de envases en cada país donde llegan. En Amazon algunos de estos datos se piden en el alta; en tienda propia, nadie los comprueba hasta que llega una inspección.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      {
        q: "¿Sirven las plantillas de textos legales del tema?",
        a: "Suelen estar incompletas o pensadas para otro país. Conviene adaptarlas a tu negocio real.",
      },
      {
        q: "¿WooCommerce calcula bien el IVA de otros países?",
        a: "Puede hacerlo si lo configuras con los tipos de cada país y la lógica de la OSS. La herramienta no decide por ti cuándo superas el umbral.",
      },
    ],
    sources: [S.lssi, S.trlgdcu, S.aeatOss, verifactu],
    related: ["/soluciones/adaptar-tienda-online-normativa/", "/servicios/oss-ioss/", "/servicios/abogados-ecommerce/"],
    tools: ["auditoria-juridica-tienda-online", "evaluador-oss-ioss"],
    quote: { services: ["legal", "oss"], channel: "woocommerce" },
    review: draft("España / UE", "Confirmar calendario vigente de Verifactu."),
  }),
  mk({
    slug: "miravia",
    navLabel: "Miravia",
    metaTitle: "Vender en Miravia: requisitos fiscales y legales",
    metaDescription:
      "Qué necesitas para vender en Miravia: alta fiscal, IVA, lo que la plataforma comunica a Hacienda, envases, GPSR y condiciones de venta.",
    eyebrow: "Marketplaces",
    h1: "Vender en Miravia: lo fiscal y lo legal antes de abrir tu tienda",
    intro:
      "Miravia es el marketplace del grupo Alibaba centrado en España. Como cualquier plataforma, pide datos fiscales en el alta, informa a Hacienda de tus ventas y espera que cumplas con envases, seguridad de producto y derechos del consumidor.",
    highlights: [
      "Alta como empresa o autónomo",
      "IVA de tus ventas y facturas de comisiones",
      "DAC7: lo que la plataforma comunica a Hacienda",
      "Envases, GPSR y condiciones de venta",
    ],
    sections: [
      {
        h2: "Alta e IVA",
        body: [
          "Necesitas alta en Hacienda y Seguridad Social, o una sociedad. Las ventas a clientes españoles llevan IVA español que declaras tú. Revisa cómo te factura la plataforma sus comisiones para tratarlas bien en tus declaraciones.",
        ],
      },
      {
        h2: "Lo que sabe Hacienda",
        body: [
          "Por la normativa DAC7, los marketplaces comunican a la Administración los datos de sus vendedores y sus ingresos. Si vendes con regularidad sin estar dado de alta, la información le llegará igualmente.",
        ],
      },
      {
        h2: "Producto",
        body: [
          "Como vendedor eres productor de los envases que envías y, si importas, importador a efectos del GPSR. La plataforma puede pedirte datos del fabricante y de la persona responsable en la UE.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      {
        q: "¿Puedo vender en Miravia como particular?",
        a: "Para una actividad habitual necesitas estar dado de alta. La plataforma está pensada para vendedores profesionales y marcas.",
      },
      {
        q: "¿Qué datos envía Miravia a Hacienda?",
        a: "Los que exige la DAC7: identificación, ingresos, número de operaciones y comisiones, entre otros.",
      },
    ],
    sources: [S.dac7, S.liva, S.gpsr],
    related: ["/blog/dac7-que-informa-amazon-a-hacienda/", "/servicios/asesoria-fiscal-ecommerce/", "/marketplaces/woocommerce/"],
    tools: ["evaluador-dac7", "evaluador-obligaciones-ecommerce"],
    quote: { services: ["tax"], channel: "miravia" },
    review: draft("España", "Verificar condiciones vigentes de vendedor de Miravia."),
  }),
  mk({
    slug: "temu",
    navLabel: "Temu",
    metaTitle: "Vender en Temu desde España: IVA, envases y GPSR",
    metaDescription:
      "Qué te toca si vendes en Temu con stock en España: IVA, lo que la plataforma comunica a Hacienda, envases, GPSR y derechos del consumidor.",
    eyebrow: "Marketplaces",
    h1: "Vender en Temu desde España: IVA, envases y seguridad de producto",
    intro:
      "Temu es conocida por vender desde fábricas de fuera de la UE, pero también trabaja con vendedores con stock en Europa. Si es tu caso, las reglas son las de cualquier marketplace: el IVA de tus ventas lo declaras tú, la plataforma informa a Hacienda de lo que ingresas y tienes que cumplir con envases y seguridad de producto antes de publicar.",
    highlights: [
      "IVA español con stock en España; OSS si vendes a otros países por encima de 10.000 €",
      "DAC7: Temu comunica tus ingresos a Hacienda",
      "Envases: eres productor de lo que envías",
      "GPSR: fabricante, persona responsable en la UE y advertencias en la ficha",
    ],
    sections: [
      {
        h2: "IVA de tus ventas",
        body: [
          "Si tu empresa está establecida en España y envías desde un almacén en España a clientes españoles, cobras IVA español y lo declaras en tu 303. Las ventas a particulares de otros países de la UE siguen la regla de los 10.000 € al año: por debajo, IVA español; por encima, el IVA de cada país por la ventanilla única (OSS).",
          "El caso cambia si el vendedor no está establecido en la UE. Entonces la plataforma puede pasar a ser quien declara el IVA de esas ventas como proveedor presunto (art. 14 bis de la Directiva del IVA y art. 8 bis de la Ley del IVA). Si vendes con stock fuera de la UE, revisa tu caso antes de publicar.",
        ],
        cta: { text: "Si vendes o vas a vender a otros países de la UE:", label: "IVA intracomunitario: cómo tributan las ventas en la UE", href: "/blog/iva-intracomunitario/" },
      },
      {
        h2: "Lo que Temu comunica a Hacienda",
        body: [
          "Como cualquier marketplace, Temu está obligado por la normativa DAC7 a comunicar cada año los datos de sus vendedores y lo que han ingresado. La Agencia Tributaria lo cruza con tus declaraciones, así que conviene que las ventas de la plataforma cuadren con lo que declaras.",
        ],
      },
      {
        h2: "Envases y seguridad de producto",
        body: [
          "Eres productor de los envases con los que envías el producto al cliente y tienes que estar en el Registro de Productores de Producto. Si importas tú la mercancía de China u otro país de fuera de la UE, también eres el importador a efectos del Reglamento (UE) 2023/988 de seguridad general de los productos (GPSR).",
          "La ficha online tiene que mostrar el fabricante, la persona responsable en la UE, la identificación del producto y sus advertencias (art. 19 del GPSR). Los marketplaces tienen obligaciones propias con estos datos y pueden pedírtelos o retirar el anuncio.",
        ],
        cta: { text: "Comprueba qué te falta para tus productos:", label: "Evaluador GPSR", href: "/herramientas/evaluador-gpsr/" },
      },
      {
        h2: "Condiciones de venta y consumidor",
        body: [
          "Aunque la plataforma gestione el pago, el contrato de venta es tuyo. El cliente tiene 14 días para desistir de una compra online y la garantía legal de tres años de los productos nuevos. Tus condiciones de venta y tu política de devoluciones deben respetarlo.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      { q: "¿Necesito número de IVA para vender en Temu?", a: "Si eres empresa o autónomo en España, ya tienes NIF y declaras el IVA de tus ventas. Para vender a empresas de otros países o recibir sin IVA facturas de la plataforma, necesitas además el alta en el ROI." },
      { q: "¿Temu me cobra el IVA de mis ventas?", a: "Solo en casos concretos, sobre todo con vendedores de fuera de la UE. Si estás establecido en España, el IVA de tus ventas lo declaras tú." },
      { q: "¿Lo mismo vale para AliExpress?", a: "Las reglas de IVA, DAC7, envases y GPSR son las mismas para cualquier marketplace. Cambian las condiciones de cada plataforma, que conviene leer antes de dar de alta la tienda." },
    ],
    sources: [S.liva, S.ivaDirective, S.dac7, S.gpsr, S.rdEnvases, S.trlgdcu],
    related: ["/marketplaces/miravia/", "/marketplaces/dropshipping/", "/servicios/gpsr-seguridad-productos/", "/servicios/epr-registro-envases/"],
    tools: ["evaluador-dac7", "evaluador-gpsr"],
    quote: { services: ["tax"], channel: "other" },
    review: draft("España / UE", "D-105 (12/12/2026, oportunidad de la auditoría con IA de DinoRANK). Sin condiciones concretas de Temu: verificar si conviene citar su programa de vendedores locales y sus requisitos. Confirmar garantía de tres años y desistimiento de 14 días (TRLGDCU)."),
  }),
];
