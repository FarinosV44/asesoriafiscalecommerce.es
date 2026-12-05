import { pending, S } from "./review";
import type { Input } from "./services";

const country = (p: Input) => ({ kind: "pais", ...p }) as const;

export const countries = [
  country({
    slug: "espana",
    navLabel: "España",
    metaTitle: "Vender online en España: IVA, envases y obligaciones",
    metaDescription:
      "Obligaciones fiscales y regulatorias para vender en España por internet: NIF-IVA, OSS, registro de envases, impuesto al plástico y normativa de consumo.",
    eyebrow: "País · España",
    h1: "Vender online en España: IVA, registro de envases y normativa de consumo",
    intro:
      "Para una empresa española el punto de partida es conocido. Para una extranjera que vende en Amazon.es o tiene stock en Madrid o Barcelona, no tanto. Esta página resume lo que hay que tener en regla.",
    highlights: [
      "NIF-IVA para empresas no establecidas",
      "Registro de Productores de Producto (envases)",
      "Impuesto especial sobre envases de plástico no reutilizables",
      "Textos legales conforme a LSSI y consumidores",
    ],
    sections: [
      {
        h2: "Fiscalidad",
        body: [
          "Una empresa no establecida que almacena mercancía en España o realiza ventas locales necesita NIF y alta en el censo de empresarios (modelo 036), y presenta el IVA con los modelos 303 y 390. Si está fuera de la UE, en general debe nombrar representante fiscal.",
          "Una empresa española que vende a consumidores de otros países de la UE debe vigilar el umbral de 10.000 € y, superado, tributar en destino mediante la OSS (modelo 369).",
        ],
      },
      {
        h2: "Envases y residuos",
        body: [
          "El Real Decreto 1055/2022 obliga al productor de producto a inscribirse en la sección de envases del Registro de Productores de Producto y a declarar anualmente. Los envases comerciales, incluidas las cajas de envío al consumidor, entran en el sistema de responsabilidad ampliada.",
          "La Ley 7/2022 creó además un impuesto especial sobre los envases de plástico no reutilizables, que afecta a quien los fabrica, importa o adquiere en otro Estado de la UE.",
        ],
      },
      {
        h2: "Consumidores y protección de datos",
        body: [
          "La tienda tiene que mostrar la información de la LSSI, las condiciones de compra, el derecho de desistimiento de 14 días, la garantía legal y las políticas de privacidad y cookies.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      {
        q: "Vendo en Amazon.es desde Francia sin stock en España. ¿Necesito NIF español?",
        a: "Si solo haces ventas a distancia y estás en la OSS, normalmente no. Si Amazon traslada tu stock a almacenes españoles, sí.",
      },
      {
        q: "¿El impuesto al plástico me afecta si compro las cajas en España?",
        a: "El contribuyente es el fabricante, importador o adquirente intracomunitario. Si compras a un proveedor español, el impuesto va incluido y no lo autoliquidas tú, aunque conviene conservar la documentación.",
      },
    ],
    sources: [S.liva, S.rdEnvases, S.ley7, S.lssi, S.trlgdcu],
    related: ["/servicios/representacion-fiscal/", "/servicios/epr-registro-envases/", "/servicios/oss-ioss/"],
    tools: ["evaluador-obligaciones-ecommerce", "evaluador-epr-envases"],
    quote: { markets: ["ES"] },
    review: pending("España"),
  }),
  country({
    slug: "alemania",
    navLabel: "Alemania",
    metaTitle: "IVA en Alemania para vender online: registro y declaraciones",
    metaDescription:
      "Número de IVA alemán (USt-IdNr.), declaraciones, registro LUCID de envases y sistema dual para vender en Amazon.de y tiendas online en Alemania.",
    eyebrow: "País · Alemania",
    h1: "IVA en Alemania: registro, declaraciones y LUCID para vender online",
    intro:
      "Alemania es el mayor mercado ecommerce de la UE y también uno de los más estrictos. Si tienes stock allí necesitas número de IVA alemán. Si vendes a consumidores, LUCID y un sistema dual antes del primer envío.",
    highlights: [
      "Alta de IVA ante la oficina tributaria competente",
      "Declaraciones periódicas y anual",
      "Registro LUCID y contrato con sistema dual",
      "Certificado fiscal para marketplaces",
    ],
    sections: [
      {
        h2: "IVA en Alemania",
        body: [
          "Las empresas extranjeras se registran en una oficina tributaria asignada según su país de origen. Para empresas españolas es el Finanzamt de Kassel-Hofgeismar. Tras el alta recibes un número fiscal y, si procede, el número de IVA intracomunitario (USt-IdNr.).",
          "Las declaraciones anticipadas se presentan, por lo general, mensual o trimestralmente según el volumen, y hay una declaración anual. Los marketplaces pueden pedir prueba de registro y la responsabilidad por IVA no ingresado puede alcanzarles.",
        ],
      },
      {
        h2: "Envases: LUCID y sistema dual",
        body: [
          "La ley alemana de envases (VerpackG) obliga a registrarse en LUCID, el registro de la Zentrale Stelle Verpackungsregister, antes de poner envases en el mercado. Para envases que acaban en hogares hay que contratar además un sistema dual y declarar las cantidades en ambos sitios.",
          "Desde julio de 2022 los marketplaces deben comprobar que sus vendedores están registrados.",
        ],
      },
      {
        h2: "Otras obligaciones habituales",
        body: [
          "Aparatos eléctricos (ElektroG, registro en stiftung ear) y pilas (BattG) tienen registros propios, con representante autorizado si no estás establecido en Alemania.",
        ],
      },
    ],
    provider: "colaborador",
    faqs: [
      {
        q: "¿Puedo registrarme en LUCID yo mismo?",
        a: "Sí, el registro es personal y no se puede delegar en un tercero. Te preparamos los datos y te guiamos en el proceso, y gestionamos el sistema dual y las declaraciones.",
      },
      {
        q: "¿Necesito asesor en Alemania si estoy en la OSS?",
        a: "Si no tienes stock en Alemania, la OSS cubre tus ventas a distancia. En cuanto hay almacén allí, necesitas registro y declaraciones alemanas.",
      },
    ],
    sources: [S.bzst, S.lucid, S.ivaDirective],
    related: ["/blog/requisitos-vender-amazon-alemania/", "/soluciones/registro-lucid-alemania/", "/servicios/iva-internacional/", "/marketplaces/amazon-paneuropeo/"],
    tools: ["evaluador-epr-envases", "evaluador-obligaciones-ecommerce"],
    quote: { services: ["vat", "epr"], markets: ["DE"] },
    review: pending("Alemania", "Verificar oficina competente para empresas españolas y periodicidad vigente."),
  }),
  country({
    slug: "francia",
    navLabel: "Francia",
    metaTitle: "IVA en Francia para ecommerce: registro y EPR (IDU)",
    metaDescription:
      "Registro de IVA en Francia, representante fiscal para no comunitarios e identificador único REP (IDU) para envases y otros productos vendidos online.",
    eyebrow: "País · Francia",
    h1: "IVA en Francia: registro para vendedores online e identificador único de la REP",
    intro:
      "Francia fue pionera en la responsabilidad ampliada del productor y tiene más categorías REP que ningún otro país. Si vendes allí, el número que más te van a pedir es el identificador único (IDU).",
    highlights: [
      "Alta de IVA en el servicio de empresas extranjeras",
      "Representante fiscal para empresas de fuera de la UE",
      "Identificador único (IDU) por categoría REP",
      "Logo Triman e información de clasificación",
    ],
    sections: [
      {
        h2: "IVA en Francia",
        body: [
          "Las empresas extranjeras con obligaciones en Francia se registran en el servicio de impuestos de empresas extranjeras de la DGFiP. Las empresas establecidas fuera de la UE deben, en general, designar un representante fiscal acreditado.",
        ],
      },
      {
        h2: "REP y el identificador único",
        body: [
          "Cada productor sujeto a una categoría REP (envases, aparatos eléctricos, textiles, muebles, juguetes y otras) debe adherirse a un eco-organismo y obtener un IDU, que tiene que figurar en sus condiciones de venta. Los marketplaces deben recoger el IDU de sus vendedores o asumir la contribución.",
          "Los productos sujetos a señalización llevan el logotipo Triman y la información de clasificación de residuos.",
        ],
      },
    ],
    provider: "colaborador",
    faqs: [
      {
        q: "¿Un IDU sirve para todas mis categorías?",
        a: "No. Se obtiene un IDU por cada categoría REP en la que pones productos en el mercado.",
      },
      {
        q: "¿Qué pasa si no tengo IDU?",
        a: "El marketplace puede bloquear tus productos o declarar y repercutirte la contribución. Además hay sanciones administrativas.",
      },
    ],
    sources: [S.impots, S.ademe],
    related: ["/servicios/epr-registro-envases/", "/servicios/representacion-fiscal/", "/servicios/iva-internacional/"],
    tools: ["evaluador-epr-envases"],
    quote: { services: ["vat", "epr"], markets: ["FR"] },
    review: pending("Francia"),
  }),
  country({
    slug: "italia",
    navLabel: "Italia",
    metaTitle: "IVA en Italia para vendedores online: partita IVA y envases",
    metaDescription:
      "Registro de IVA en Italia para vendedores de Amazon y tiendas online, identificación directa o representante fiscal, y etiquetado ambiental de envases.",
    eyebrow: "País · Italia",
    h1: "IVA en Italia: registro para vendedores online y etiquetado ambiental",
    intro:
      "Italia exige registro de IVA a quien almacena mercancía en su territorio y tiene un sistema propio de etiquetado ambiental de envases. Las empresas de la UE pueden identificarse directamente.",
    highlights: [
      "Identificación directa o representante fiscal",
      "Declaraciones periódicas y comunicaciones",
      "Etiquetado ambiental de envases",
      "Adhesión a CONAI y consorcios",
    ],
    sections: [
      {
        h2: "IVA en Italia",
        body: [
          "Una empresa establecida en otro Estado de la UE puede obtener número de IVA italiano por identificación directa ante la Agenzia delle Entrate. Las empresas de fuera de la UE nombran, en general, un representante fiscal.",
        ],
      },
      {
        h2: "Envases",
        body: [
          "Los envases destinados al mercado italiano deben llevar información de etiquetado ambiental sobre su composición y destino de reciclaje. La gestión de la EPR de envases pasa por CONAI y sus consorcios.",
        ],
      },
    ],
    provider: "colaborador",
    faqs: [
      {
        q: "¿La identificación directa obliga a tener oficina en Italia?",
        a: "No. Es precisamente la vía para empresas de la UE sin establecimiento en Italia.",
      },
      {
        q: "¿Tengo que reetiquetar mis cajas para vender en Italia?",
        a: "Si tus envases no llevan la información ambiental exigida, sí. Revisamos qué datos tienen que constar y si puede darse en formato digital.",
      },
    ],
    sources: [S.agenzia, S.ivaDirective],
    related: ["/servicios/iva-internacional/", "/servicios/epr-registro-envases/"],
    tools: ["evaluador-obligaciones-ecommerce"],
    quote: { services: ["vat"], markets: ["IT"] },
    review: pending("Italia"),
  }),
  country({
    slug: "portugal",
    navLabel: "Portugal",
    metaTitle: "IVA en Portugal para vendedores online: registro y obligaciones",
    metaDescription:
      "Cuándo necesitas número de IVA portugués, cómo funciona la OSS para ventas a Portugal y qué obligaciones de envases tienes al vender online allí.",
    eyebrow: "País · Portugal",
    h1: "IVA en Portugal: cuándo registrarte y qué declarar si vendes online",
    intro:
      "Para muchas tiendas españolas Portugal es el primer mercado exterior. Si envías desde España a consumidores portugueses, normalmente basta con la OSS. Si tienes stock allí, necesitas número de IVA portugués.",
    highlights: [
      "Ventas a distancia desde España con OSS",
      "Registro de IVA si hay almacén en Portugal",
      "Tipos de IVA del continente, Azores y Madeira",
      "Envases y gestión de residuos",
    ],
    sections: [
      {
        h2: "Ventas desde España",
        body: [
          "Las ventas a consumidores portugueses desde un almacén en España son ventas a distancia. Cuentan para el umbral comunitario de 10.000 € y, superado, se aplica el IVA portugués declarándolo en la OSS desde España.",
          "Ojo con los tipos: Portugal tiene tipos distintos en el continente y en las regiones autónomas de Azores y Madeira, y la dirección de entrega decide cuál se aplica.",
        ],
      },
      {
        h2: "Stock en Portugal",
        body: [
          "Si guardas mercancía en Portugal y vendes desde allí, la venta es interior y necesitas registrarte ante la Autoridade Tributária e Aduaneira. Las empresas de otros Estados de la UE no suelen necesitar representante fiscal.",
        ],
      },
      {
        h2: "Envases",
        body: [
          "Portugal tiene su propio sistema de responsabilidad ampliada para envases. Revisamos si tus envíos te convierten en productor allí y con qué entidad gestora debes adherirte.",
        ],
      },
    ],
    provider: "colaborador",
    faqs: [
      {
        q: "¿Puedo vender a Portugal sin número de IVA portugués?",
        a: "Sí, si envías desde España y no tienes stock allí. Bajo el umbral aplicas IVA español; por encima, IVA portugués mediante la OSS.",
      },
      {
        q: "¿Qué tipo aplico a un cliente de Madeira?",
        a: "El de Madeira, que es distinto del continental. Tu tienda debe aplicar el tipo según la dirección de entrega.",
      },
    ],
    sources: [S.ivaDirective, S.ossPortal, { label: "Autoridade Tributária e Aduaneira (Portal das Finanças)", url: "https://www.portaldasfinancas.gov.pt/" }],
    related: ["/servicios/oss-ioss/", "/servicios/iva-internacional/", "/paises/espana/"],
    tools: ["evaluador-fiscalidad-internacional", "evaluador-oss-ioss"],
    quote: { services: ["vat", "oss"], markets: ["PT"] },
    review: pending("Portugal", "Confirmar entidad gestora de envases y tipos regionales vigentes."),
  }),
  country({
    slug: "reino-unido",
    navLabel: "Reino Unido",
    metaTitle: "Vender en Reino Unido tras el Brexit: IVA, EORI y aduanas",
    metaDescription:
      "Registro de IVA británico, EORI, envíos de bajo valor y obligaciones para vendedores online españoles que venden en Amazon.co.uk o a clientes británicos.",
    eyebrow: "País · Reino Unido",
    h1: "Vender en Reino Unido tras el Brexit: IVA británico, EORI y aduanas",
    intro:
      "Reino Unido es ahora un país tercero. Cada envío es una exportación y una importación. Antes de enviar stock a Amazon UK o vender a clientes británicos hay que decidir quién importa y quién paga el IVA.",
    highlights: [
      "Registro de IVA en HMRC",
      "EORI español y británico",
      "Envíos de hasta 135 libras",
      "Coordinación con transitarios",
    ],
    sections: [
      {
        h2: "IVA británico",
        body: [
          "Las empresas no establecidas que almacenan bienes en Reino Unido o los venden desde allí se registran en HMRC sin umbral mínimo. Para envíos de valor no superior a 135 libras vendidos a consumidores, el IVA se cobra en el punto de venta y, si interviene un marketplace, es este quien lo liquida.",
        ],
      },
      {
        h2: "Aduanas",
        body: [
          "Necesitas EORI en la UE para exportar y, si importas en Reino Unido a tu nombre, EORI británico. Hay que definir el incoterm, quién actúa como importador y cómo se recuperará el IVA de importación.",
        ],
      },
    ],
    provider: "colaborador",
    faqs: [
      {
        q: "¿Puedo usar la OSS para Reino Unido?",
        a: "No. La OSS es un régimen de la UE. Reino Unido tiene su propio sistema.",
      },
      {
        q: "¿Sigue vigente el EORI que tengo para la UE?",
        a: "Sirve para la exportación desde la UE. Para importar en Gran Bretaña se necesita un EORI que empiece por GB.",
      },
    ],
    sources: [S.hmrc],
    related: ["/servicios/iva-internacional/", "/marketplaces/amazon-fba/"],
    tools: ["evaluador-obligaciones-ecommerce"],
    quote: { services: ["vat"], markets: ["GB"] },
    review: pending("Reino Unido"),
  }),
  country({
    slug: "paises-bajos",
    navLabel: "Países Bajos",
    metaTitle: "Vender en Países Bajos: IVA, envases y bol.com",
    metaDescription:
      "Registro de IVA en Países Bajos, EPR de envases con Afvalfonds y obligaciones para vendedores online que usan bol.com, Amazon.nl o tienda propia.",
    eyebrow: "País · Países Bajos",
    h1: "Vender en Países Bajos: registro de IVA y envases",
    intro:
      "Países Bajos es puerta de entrada logística a Europa. Muchas importaciones se despachan en Róterdam y muchos vendedores tienen stock allí sin haber revisado qué implica para su IVA.",
    highlights: [
      "Registro de IVA para no residentes",
      "Importación con licencia de diferimiento",
      "Declaración de envases ante Afvalfonds",
      "Venta en bol.com y Amazon.nl",
    ],
    sections: [
      {
        h2: "IVA y aduanas",
        body: [
          "Las empresas extranjeras con stock o importaciones en Países Bajos se registran en la oficina de no residentes de la Belastingdienst. Para importaciones existe un sistema que permite diferir el IVA de importación a la declaración periódica, normalmente a través de un representante.",
        ],
      },
      {
        h2: "Envases",
        body: [
          "Los productores e importadores de envases deben declarar ante Afvalfonds Verpakkingen y pagar la contribución cuando superan los umbrales establecidos.",
        ],
      },
    ],
    provider: "colaborador",
    faqs: [
      {
        q: "Importo por Róterdam pero vendo en España. ¿Necesito IVA holandés?",
        a: "Depende de quién figure como importador y de si se usa un régimen aduanero que difiera el IVA hasta destino. Hay que estudiarlo con tu transitario.",
      },
      {
        q: "¿Afvalfonds aplica a vendedores pequeños?",
        a: "Hay umbrales por debajo de los cuales no se paga contribución, aunque sí puede haber obligación de registro. Lo revisamos con tus cifras.",
      },
    ],
    sources: [S.belasting, S.afvalfonds],
    related: ["/servicios/iva-internacional/", "/servicios/epr-registro-envases/"],
    tools: ["evaluador-epr-envases"],
    quote: { services: ["vat"], markets: ["NL"] },
    review: pending("Países Bajos"),
  }),
];
