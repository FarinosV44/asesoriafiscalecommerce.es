import { vatFormatTable } from "../vat-formats";
import { pending, S } from "./review";
import type { Input } from "./services";

/**
 * Plan editorial de diciembre de 2026 (docs/EDITORIAL.md, D-052): piezas elegidas con DinoRANK y repartidas
 * según docs/SEO-SEGMENTATION.md. Nada de alta de autónomos, cuotas ni IVA nacional como tema principal (AFD).
 */
/** Revisadas y aprobadas por el letrado responsable el 02/12/2026 (D-053). */
const approved = (jurisdiction: string) => ({
  status: "approved" as const,
  jurisdiction,
  author: "Redacción ECC (borrador técnico)",
  reviewer: "Juan José Farinós Ibáñez, abogado ICAV n.º 13.981",
  updatedAt: "2026-12-02",
  nextReview: "2027-06-02",
});

const art = (p: Input & { article: NonNullable<Input["article"]> }) => ({ kind: "articulo", ...p }) as const;

const vies = { label: "Comisión Europea, comprobación de números de IVA (VIES)", url: "https://ec.europa.eu/taxation_customs/vies/" };
const aeatRoi = {
  label: "Agencia Tributaria, guía del modelo 036: Registro de operadores intracomunitarios",
  url: "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/guia-practica-cumplimentacion-modelo-censal-036/capitulo-06-impuesto-sobre-valor-anadido/registros/registro-operadores-intracomunitarios.html",
};
const aeatRoiPlazo = {
  label: "Agencia Tributaria, guía del modelo 036: plazo de la solicitud de alta en el ROI",
  url: "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/guia-practica-cumplimentacion-modelo-censal-036/capitulo-01-cuestiones-generales/plazos-presentacion/declaracion-modificacion-modelo-036.html",
};
const aeatIntraConsulta = {
  label: "Agencia Tributaria, operaciones intracomunitarias y consulta de operadores",
  url: "https://sede.agenciatributaria.gob.es/Sede/no-residentes/iva-empresarios-profesionales-no-establecidos/operaciones-intracomunitarias-consulta-operadores.html",
};
const aeat036 = { label: "Agencia Tributaria, procedimiento del modelo 036", url: "https://sede.agenciatributaria.gob.es/Sede/procedimientos/G322.shtml" };
const aeatNoEstablecidos = {
  label: "Agencia Tributaria, identificación de empresarios no establecidos (IVA)",
  url: "https://sede.agenciatributaria.gob.es/Sede/no-residentes/iva-empresarios-profesionales-no-establecidos/identificacion-empresarios-no-establecidos.html",
};
const aeat349 = {
  label: "Agencia Tributaria, Manual práctico del IVA 2026: modelo 349",
  url: "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/manual-iva-2026/capitulo-09-declaraciones-informativas-iva-379/declaracion-recapitulativa-operac-intracomunitarias-modelo-349.html",
};
const aeat349Plazo = {
  label: "Agencia Tributaria, modelo 349: plazo de presentación",
  url: "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/manual-iva-2026/capitulo-09-declaraciones-informativas-iva-379/declaracion-recapitulativa-operac-intracomunitarias-modelo-349/plazo-presentacion.html",
};
const rgat = { label: "Real Decreto 1065/2007, Reglamento de gestión e inspección tributaria, arts. 24, 25 y 146 (BOE)", url: "https://www.boe.es/buscar/act.php?id=BOE-A-2007-15984" };
const aeatNifEntidades = {
  label: "Agencia Tributaria, composición del NIF de personas jurídicas y entidades",
  url: "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/guia-practica-cumplimentacion-modelo-censal-036/anexos/anexo-01-solicitud-nif-documentacion-aportar/informacion-sobre-numero-identificacion-fiscal/composicion-nif/personas-juridicas-entidades.html",
};
const ordenNif = { label: "Orden EHA/451/2008, composición del NIF (BOE), art. 4", url: "https://www.boe.es/buscar/act.php?id=BOE-A-2008-3580" };
const aeatDocExtranjeras = {
  label: "Agencia Tributaria, documentación para el NIF de entidades extranjeras",
  url: "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/guia-practica-cumplimentacion-modelo-censal-036/anexos/anexo-01-solicitud-nif-documentacion-aportar/documentacion-solicitud-nif-personas-juridicas-entidades/entidades-extranjeras-sucursales-establecimientos-permanentes-espana.html",
};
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
    metaTitle: "Número de IVA intracomunitario: qué es, formato y alta",
    metaDescription:
      "Qué es el NIF-IVA, qué forma tiene en cada país de la UE, cuándo lo necesita un vendedor online, cómo se pide con el ROI y cómo se comprueba en VIES.",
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
        cta: { text: "Puedes hacerlo desde aquí, con el mismo servicio de la Comisión Europea:", label: "Comprobar un NIF-IVA en el VIES", href: "/herramientas/comprobar-nif-iva-vies/" },
      },
      {
        h2: "Qué forma tiene el número de IVA en cada país",
        body: [
          "Todos empiezan por el código del país en dos letras. La Directiva del IVA usa el código ISO, salvo Grecia, que pone EL (art. 215). Detrás va el número nacional, y cada país tiene su forma: Alemania usa 9 cifras, Italia las 11 de la partita IVA y Países Bajos mezcla cifras con una B.",
          "En España es el NIF de la empresa con ES delante. Una sociedad limitada española, por ejemplo, tiene un NIF que empieza por B, así que su número de IVA intracomunitario tiene la forma ESB y ocho caracteres más. Si te dan un número que no encaja con su país, casi siempre falta o sobra un carácter.",
          "Que la forma sea correcta no quiere decir que el número esté activo. Eso solo lo dice el VIES.",
        ],
        table: vatFormatTable("es"),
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
      { q: "¿Cómo sé cuál es mi número de IVA intracomunitario?", a: "Es tu NIF con ES delante. Para saber si está activo, búscalo en el VIES: si aparece como válido, estás en el ROI. Si no aparece, todavía no te han dado de alta o te han dado de baja." },
      { q: "¿El número de IVA de otro país tiene la misma forma que el español?", a: "No. Todos llevan delante el código del país, pero el resto cambia: 9 cifras en Alemania, 11 en Italia, cifras y una B en Países Bajos. La tabla de esta guía recoge la forma de cada país." },
      { q: "¿Lo necesito si solo vendo a particulares de otros países?", a: "Para esas ventas no hace falta, pero sí para recibir sin IVA las facturas de Amazon y de proveedores europeos y para declararlas bien." },
    ],
    sources: [S.liva, S.ivaDirective, aeatRoi, vies],
    related: ["/servicios/intrastat-roi-vies/", "/blog/alta-en-el-roi/", "/blog/facturas-amazon-iva/", "/blog/inversion-sujeto-pasivo-ventas-ue/"],
    tools: ["comprobar-nif-iva-vies", "evaluador-fiscalidad-internacional"],
    quote: { services: ["vat"] },
    review: {
      ...pending(
        "España / UE",
        "Aprobada el 02/12/2026 (D-053). Ampliada el 12/12/2026 (D-102): sección de formatos por país con tabla, enlace al comprobador VIES y dos preguntas nuevas. Revisar solo lo nuevo; la regla de cada país sale de src/lib/vies/format.ts (lista de la Comisión).",
      ),
      updatedAt: "2026-12-12",
    },
    article: { publishedAt: "2026-12-02", category: "fiscalidad", readingMinutes: 5 },
  }),
  art({
    slug: "alta-en-el-roi",
    navLabel: "Alta en el ROI para empresas que venden en la UE",
    metaTitle: "Alta en el ROI para empresas: modelo 036, plazos y VIES",
    metaDescription:
      "Cómo dar de alta a una sociedad en el ROI para vender bienes en la UE: modelo 036, casillas 582 y 584, plazo de tres meses, consulta en VIES y modelo 349.",
    eyebrow: "Fiscalidad e IVA",
    h1: "Alta en el ROI para empresas que venden bienes en la UE: pasos, plazos y comprobación",
    intro:
      "El ROI es el Registro de Operadores Intracomunitarios de la Agencia Tributaria. Una sociedad, española o extranjera, que vende mercancía a empresas de otros países de la UE o mueve stock propio a otro Estado miembro tiene que estar en él. Se entra con el modelo 036, el número que se recibe es el NIF con el prefijo ES y desde entonces la empresa figura en VIES. Esta guía explica cómo se pide el alta, cuánto puede tardar, cómo se comprueba y qué se declara después.",
    highlights: [
      "Se pide con el modelo 036: casilla 582 y fecha prevista en la 584",
      "La solicitud se presenta antes de la primera operación",
      "A los tres meses sin respuesta, la asignación puede considerarse denegada",
      "Dentro del ROI, el modelo 349 es trimestral o mensual según el importe",
    ],
    sections: [
      {
        h2: "Qué es el ROI y qué tiene que ver con VIES",
        body: [
          "La Agencia Tributaria define el registro como el formado por las personas y entidades que tienen asignado el NIF a efectos del IVA y que están en alguno de los supuestos que prevé el reglamento. Forma parte del Censo de Empresarios, Profesionales y Retenedores.",
          "Cuando te incluyen, el número de IVA intracomunitario es tu NIF con el prefijo ES y pasas a constar en el censo VIES. VIES es el sistema de la Comisión Europea donde proveedores, clientes y plataformas comprueban si un número de IVA está activo. Sin el alta no hay número válido y la factura sin IVA a una empresa de otro país no se sostiene.",
        ],
      },
      {
        h2: "Quién tiene que estar en el ROI",
        body: ["La Agencia Tributaria enumera los supuestos en su guía del modelo 036. Los que importan a una empresa que vende productos son los dos primeros:"],
        bullets: [
          "Quien va a hacer entregas o adquisiciones intracomunitarias de bienes sujetas al IVA. La Agencia incluye en el modelo 349 los traslados de bienes propios a otro Estado miembro, por ejemplo el stock que se manda a un almacén de Amazon en Alemania",
          "Quien recibe servicios de empresarios no establecidos en España y es el sujeto pasivo, como las comisiones de plataformas facturadas desde otro país",
          "Quien presta servicios que se entienden realizados en otro Estado miembro cuando el sujeto pasivo es el cliente",
          "Las personas jurídicas que no actúan como empresarios y hacen adquisiciones intracomunitarias sujetas",
        ],
        cta: {
          text: "Esta guía trata la venta de bienes. Si tu caso es el de una tienda o un vendedor de marketplace con ventas a empresas de la UE:",
          label: "Mira el servicio de alta en el ROI, 349 e Intrastat",
          href: "/servicios/intrastat-roi-vies/",
        },
      },
      {
        h2: "Cómo se pide: modelo 036 paso a paso",
        body: [
          "El alta se pide con el modelo 036, el mismo de las altas y modificaciones censales. La casilla 130 es la del ROI y agrupa la solicitud de alta (casilla 582) y la de baja (583). Para el alta se marca la 582 y en la 584 se escribe la fecha prevista de la primera operación.",
          "Las sociedades anónimas y de responsabilidad limitada tienen que presentar el 036 por vía electrónica. Si quien firma en nombre de la empresa no tiene NIF español, tiene que pedirlo antes con el modelo 030.",
          "Si la sociedad se está constituyendo y tiene un NIF provisional, tiene que aportar la escritura y la inscripción en el registro público en el plazo de un mes desde que se produzcan (artículo 24.3 del Real Decreto 1065/2007). Si no lo hace, la Agencia puede darla de baja en el ROI (artículo 146.1.b).",
        ],
        bullets: [
          "Comprueba que la empresa tiene NIF definitivo, o que aportas a tiempo lo que falta para pasar de NIF provisional a definitivo",
          "Describe las operaciones intracomunitarias que vas a hacer y con quién",
          "Indica en la 584 la fecha en que prevés la primera operación",
          "Guarda el justificante y revisa la sede electrónica, donde llegan los requerimientos",
        ],
      },
      {
        h2: "Si la empresa es extranjera o de otro país de la UE",
        body: [
          "Una sociedad que no está constituida en España pide primero su NIF de entidad extranjera, que empieza por N, con el modelo 036. La Agencia Tributaria exige acreditar la existencia de la sociedad con un documento de su país, apostillado o legalizado y traducido al castellano cuando no esté en español.",
          "En cuanto al IVA, según la Agencia, las empresas establecidas en la UE que hacen operaciones sujetas en la Península y Baleares no necesitan actuar a través de representante. Las de fuera de la UE sí, salvo que estén establecidas en un país con instrumentos de asistencia mutua análogos a los comunitarios, que hoy es solo Noruega. El 036 de un no residente se presenta en la oficina correspondiente al domicilio fiscal de su representante o, si no lo tiene, a la del lugar donde opere.",
        ],
        cta: {
          text: "¿Tu empresa está fuera de la UE o no sabes si necesita representante?",
          label: "Representante fiscal en España",
          href: "/servicios/representacion-fiscal/",
        },
      },
      {
        h2: "Plazos: cuándo pedirlo y qué pasa si Hacienda no contesta",
        body: [
          "La solicitud de alta en el ROI se presenta antes de que se produzcan las circunstancias que la justifican. No sirve el plazo de un mes que rige con carácter general para otras modificaciones censales: la guía de la Agencia Tributaria recoge el alta y la baja en el ROI entre las excepciones a esa regla.",
          "La Agencia tiene tres meses para resolver. Si no lo ha hecho en ese plazo, el reglamento dice que podrá considerarse denegada la asignación del número (artículo 25.1 del Real Decreto 1065/2007). Es decir, el silencio no te da el número ni el alta. No hay un plazo medio oficial, así que conviene no planificar el primer envío intracomunitario contando con una fecha.",
          "La Agencia puede comprobar que los datos comunicados son veraces. Si de la comprobación resulta que no lo son, tras un trámite de audiencia de diez días puede denegar la asignación (artículo 24.1). Por eso importa describir bien la actividad y acompañar lo que la acredite: un contrato con un marketplace, pedidos o presupuestos de proveedores europeos, la web de la tienda.",
          "Si la Agencia te pide información o documentos, responde dentro del plazo que figure en el requerimiento y con pruebas de la actividad real. Los requerimientos llegan a la sede electrónica: si nadie la revisa, se pierde el plazo.",
        ],
      },
      {
        h2: "Cómo comprobar que estás dado de alta",
        body: [
          "Hay dos comprobaciones y conviene hacer las dos. En VIES, el sistema de la Comisión Europea, eliges el país y escribes el número sin el prefijo. En la sede de la Agencia Tributaria hay una consulta de operadores intracomunitarios españoles y otra de no españoles, que sirve para comprobar a un cliente de otro país.",
          "Si tu número no aparece, lo primero que hay que mirar es si la solicitud de alta se presentó y si la Agencia ha contestado. El NIF a secas no consta en VIES: tiene que estar el alta en el ROI. Antes de facturar sin IVA a un cliente, comprueba su número y guarda el resultado con la fecha.",
        ],
      },
      {
        h2: "Después del alta: el modelo 349",
        body: [
          "Quien hace entregas o adquisiciones intracomunitarias presenta el modelo 349, con independencia de su régimen de IVA, y no lo presenta en los períodos sin esas operaciones. No se incluyen las entregas a destinatarios que no tienen NIF-IVA en otro Estado miembro, así que las ventas a particulares no van en el 349.",
          "Si ni en el trimestre ni en cada uno de los cuatro anteriores el importe de las entregas de bienes y prestaciones de servicios que se declaran supera 50.000 euros sin IVA, el 349 es trimestral. Si se supera, pasa a mensual. Si el importe se supera en el primer mes del trimestre, se presenta una declaración mensual de ese mes; si se supera en el segundo, una mensual con los dos primeros meses, marcada como trimestre truncado.",
        ],
        table: {
          caption: "Plazos del modelo 349 según la Agencia Tributaria",
          head: ["Periodicidad", "Cuándo se presenta"],
          rows: [
            ["Trimestral (1.º, 2.º y 3.er trimestre)", "Los veinte primeros días de abril, julio y octubre"],
            ["Trimestral (4.º trimestre)", "Los treinta primeros días de enero"],
            ["Mensual (general)", "Los veinte primeros días del mes siguiente"],
            ["Mensual (julio)", "Durante agosto y hasta el 20 de septiembre"],
            ["Mensual (diciembre)", "Los treinta primeros días de enero"],
          ],
        },
        cta: {
          text: "El calendario de la empresa, con todos los plazos intracomunitarios:",
          label: "Calendario de OSS, IOSS, 349 e Intrastat",
          href: "/herramientas/calendario-fiscal-ecommerce/",
        },
      },
    ],
    provider: "directo",
    faqs: [
      {
        q: "¿Qué pasa si la Agencia Tributaria no resuelve en tres meses?",
        a: "A los tres meses sin respuesta, la asignación del número puede considerarse denegada: el silencio no da el alta. No existe un plazo medio oficial. Una solicitud que explica bien la actividad y aporta pruebas reduce el riesgo de requerimientos.",
      },
      {
        q: "¿Se puede pedir el alta en el ROI con efectos retroactivos?",
        a: "La guía de la Agencia Tributaria pide presentar la solicitud antes de que se produzcan las operaciones, con la fecha prevista de la primera en la casilla 584. Pedirla después de haber empezado a operar sin estar en el ROI es otra situación: hay que revisar qué operaciones se hicieron, con quién y cómo se declararon antes de decidir cómo regularizar.",
      },
      {
        q: "¿Cómo sé si estoy dado de alta en el ROI?",
        a: "Busca tu número, el NIF con el prefijo ES, en VIES, la base de datos de la Comisión Europea, y en la consulta de operadores intracomunitarios de la sede de la Agencia Tributaria. Si no figura, falta el alta o todavía no se ha resuelto.",
      },
      {
        q: "¿Una empresa extranjera puede estar en el ROI español?",
        a: "Sí. Necesita un NIF español, que para una entidad extranjera empieza por N, y operaciones de las que dan derecho al alta, por ejemplo ventas desde un almacén en España a empresas de otros países de la UE. Si está establecida fuera de la UE, en general también necesita representante fiscal.",
      },
      {
        q: "¿Necesito el ROI si solo vendo a consumidores de otros países de la UE?",
        a: "Por sí solas, las ventas a consumidores no son entregas intracomunitarias: se declaran con IVA o por la OSS. El alta sí pesa si compras a proveedores de la UE sin IVA, recibes facturas sin IVA de plataformas de otros países o vendes además a empresas.",
      },
      {
        q: "¿Cada cuánto se presenta el modelo 349?",
        a: "Cada trimestre, durante los veinte primeros días del mes siguiente y los treinta primeros de enero en el cuarto trimestre, salvo que en el trimestre o en alguno de los cuatro anteriores se superen 50.000 euros sin IVA: entonces es mensual.",
      },
    ],
    sources: [aeatRoi, aeatRoiPlazo, aeatIntraConsulta, aeat036, aeatNoEstablecidos, aeat349, aeat349Plazo, rgat, aeatNifEntidades, ordenNif, aeatDocExtranjeras, vies, S.liva],
    related: ["/servicios/intrastat-roi-vies/", "/blog/numero-iva-intracomunitario/", "/blog/intrastat-que-es-umbral/", "/servicios/representacion-fiscal/"],
    tools: ["calendario-fiscal-ecommerce", "evaluador-fiscalidad-internacional"],
    quote: { services: ["vat"] },
    review: {
      ...pending(
        "España / UE",
        "Confirmar: (1) casillas 130, 582, 583 y 584 del 036 vigente; (2) plazo de tres meses y silencio (art. 25.1 RD 1065/2007; la guía de la AEAT dice «podrá considerarse denegada»); (3) arts. 24.1 y 146.1.b leídos en el BOE el 08/12/2026; (4) la frase sobre ventas a consumidores y ROI no sale literal de la Agencia; (5) efectos retroactivos: no se cita doctrina de la DGT ni del TEAC porque no se ha podido verificar ninguna resolución; (6) la oficina de presentación del 036 de no residentes procede del procedimiento G322.",
      ),
      updatedAt: "2026-12-08",
      nextReview: "2027-06-08",
    },
    article: { publishedAt: "2026-12-08", category: "fiscalidad", readingMinutes: 7 },
  }),
  art({
    slug: "que-es-ioss",
    navLabel: "Qué es el IOSS",
    metaTitle: "Qué es el IOSS y cuándo le conviene a tu tienda online",
    metaDescription:
      "IOSS en envíos de hasta 150 € de fuera de la UE: IVA cobrado al comprar, declaración mensual, intermediario y derecho de aduana de 3 € desde julio de 2026.",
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
    review: approved("UE"),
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
    review: approved("España"),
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
    review: approved("España / UE"),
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
    review: approved("España / UE"),
    article: { publishedAt: "2026-12-02", category: "fiscalidad", readingMinutes: 5 },
  }),
  art({
    slug: "intrastat-que-es-umbral",
    navLabel: "Intrastat: qué es y quién está obligado",
    metaTitle: "Intrastat: qué es, umbral de 400.000 € y quién lo presenta",
    metaDescription:
      "Qué es la declaración Intrastat, el umbral de 400.000 € por flujo, la subida prevista a 800.000 € en 2027, plazos mensuales y su diferencia con el modelo 349.",
    eyebrow: "Fiscalidad e IVA",
    h1: "Intrastat: qué es, quién está obligado y qué cambia en 2027",
    intro:
      "Intrastat es la declaración estadística de los movimientos de mercancías entre España y otros países de la UE. Solo la presentan las empresas que superan 400.000 € al año en compras (introducciones) o en ventas (expediciones) intracomunitarias, y se cuenta cada flujo por separado. Hacienda tramita subir ese umbral a 800.000 € desde 2027.",
    highlights: [
      "Umbral vigente: 400.000 € al año por flujo",
      "Proyecto para 2027: 800.000 € por flujo",
      "Declaración mensual, hasta el día 12 del mes siguiente",
      "No sustituye al modelo 349, que va desde el primer euro",
    ],
    sections: [
      {
        h2: "Quién tiene que presentarla",
        body: [
          "La empresa cuyas introducciones de mercancías desde otros países de la UE, o cuyas expediciones hacia ellos, superen 400.000 € en el año anterior o en el año en curso. Si solo superas uno de los dos flujos, solo declaras ese.",
          "Para una tienda online que vende a particulares de otros países, las expediciones también cuentan. Un vendedor de Amazon que envía stock a almacenes de Alemania o Francia mueve mercancía propia entre países, y esos traslados suman.",
        ],
      },
      {
        h2: "La subida a 800.000 € prevista para 2027",
        body: [
          "En septiembre de 2026 Hacienda sometió a información pública un proyecto de orden que modifica la Orden HFP/1480/2021 para duplicar el umbral, de 400.000 € a 800.000 €, en los dos flujos. Según la propia memoria, liberaría de la obligación a cerca de un 30 % de las empresas.",
          "Hasta que se publique en el BOE, el umbral sigue siendo 400.000 €. Si este año estás entre las dos cifras, revisa la publicación antes de enero.",
        ],
      },
      {
        h2: "Plazos y cómo se presenta",
        body: [
          "Es mensual y se presenta por vía electrónica en la sede de la Agencia Tributaria hasta el día 12 del mes siguiente. Cada línea lleva el código de la nomenclatura combinada del producto, el país de origen o destino, el valor, la masa neta y la naturaleza de la transacción.",
          "Una vez que superas el umbral, sigues obligado durante el resto del año y el siguiente, aunque bajes de la cifra.",
        ],
      },
      {
        h2: "Intrastat y modelo 349 no son lo mismo",
        body: [
          "El modelo 349 es una declaración fiscal: recoge las operaciones con empresas de otros países con número de IVA, desde el primer euro. Intrastat es estadística y depende del volumen. Muchas empresas presentan el 349 sin estar obligadas a Intrastat; al revés es raro.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      { q: "¿Las ventas a particulares de otros países cuentan para Intrastat?", a: "Sí, en el flujo de expediciones, porque la mercancía sale de España. Para el modelo 349, en cambio, no cuentan." },
      { q: "¿Qué pasa si no la presento?", a: "Es una infracción de la normativa estadística, con multa. Además, la Agencia Tributaria cruza Intrastat con el 349 y con el IVA." },
    ],
    sources: [
      S.aeatIntrastat,
      { label: "Orden HFP/1480/2021, Intrastat (BOE)", url: "https://www.boe.es/eli/es/o/2021/12/28/hfp1480/con" },
      { label: "Ministerio de Hacienda, proyecto de orden de umbrales Intrastat (septiembre de 2026)", url: "https://www.hacienda.gob.es/sgt/normativadoctrina/proyectos/25092026-proyecto-om-modelo-1480-2021.pdf" },
    ],
    related: ["/servicios/intrastat-roi-vies/", "/blog/numero-iva-intracomunitario/", "/blog/stock-amazon-otros-paises-iva/"],
    tools: ["calendario-fiscal-ecommerce", "evaluador-fiscalidad-internacional"],
    quote: { services: ["vat"] },
    review: { ...pending("España", "Confirmar si la orden de 800.000 € se ha publicado en el BOE antes de enero de 2027."), updatedAt: "2026-12-05" },
    article: { publishedAt: "2026-12-05", category: "fiscalidad", readingMinutes: 4 },
  }),
  art({
    slug: "es-rentable-vender-en-amazon",
    navLabel: "¿Es rentable vender en Amazon?",
    metaTitle: "¿Es rentable vender en Amazon? Lo que cuesta de verdad",
    metaDescription:
      "Cuánto cuesta vender en Amazon España: plan de 39 €/mes, tarifa por referencia, logística, publicidad, IVA y obligaciones fiscales. Con calculadora de margen.",
    eyebrow: "Marketplaces",
    h1: "¿Es rentable vender en Amazon? Lo que cuesta de verdad",
    intro:
      "Puede serlo, pero el margen se va en cosas que no aparecen en la ficha del producto: la tarifa por referencia, la logística, la publicidad, las devoluciones y el IVA, que no es tuyo. Antes de lanzar un producto, haz la cuenta por unidad con todos esos costes.",
    highlights: [
      "Plan Individual: 0,99 € por venta; Profesional: 39 € al mes sin IVA",
      "Tarifa por referencia: un porcentaje del precio total, según categoría",
      "El IVA se descuenta del precio: no es margen",
      "Vender en otros países añade registros y declaraciones",
    ],
    sections: [
      {
        h2: "Los costes de Amazon",
        body: [
          "Amazon cobra el plan de ventas (0,99 € por unidad en el Individual o 39 € al mes sin IVA en el Profesional), una tarifa por referencia en cada venta que va según la categoría, y, si usas FBA, la tarifa de logística por unidad y el almacenaje mensual. La tarifa por referencia se calcula sobre el precio total que paga el cliente, IVA incluido.",
          "A eso súmale la publicidad (Sponsored Products), que en muchos productos es la partida que más pesa, y las devoluciones.",
        ],
      },
      {
        h2: "El IVA y las obligaciones que cuestan dinero",
        body: [
          "Si vendes a 29,99 € con IVA español, 5,20 € son del IVA. Y si superas 10.000 € de ventas a particulares de otros países de la UE, o tienes stock en almacenes de otros países, el IVA es el de esos países y hay que declararlo allí o por la OSS.",
          "Las obligaciones también tienen coste: registros de envases en Alemania y Francia, registros RAEE o de pilas si vendes aparatos, y la persona responsable del GPSR si el fabricante está fuera de la UE. Conviene meterlas en la cuenta desde el principio.",
        ],
      },
      {
        h2: "Cómo hacer la cuenta",
        body: [
          "Por unidad: precio sin IVA, menos coste del producto, menos tarifa por referencia, menos logística y envío, menos publicidad. Lo que queda es tu beneficio antes de impuestos. Si es menor del 15-20 % del precio sin IVA, cualquier subida de tarifas o una mala racha de devoluciones lo deja en negativo.",
          "Nuestra calculadora de margen lo hace con el IVA del país del comprador y la comisión que tú indiques.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      { q: "¿Qué plan conviene, Individual o Profesional?", a: "El Individual cobra 0,99 € por unidad; el Profesional, 39 € al mes. A partir de unas 40 ventas al mes, sale más barato el Profesional, que además da acceso a publicidad e informes." },
      { q: "¿Las tarifas de Amazon llevan IVA?", a: "Sí, salvo que tengas un número de IVA intracomunitario válido: entonces Amazon factura sin IVA desde Luxemburgo y tú lo declaras por inversión del sujeto pasivo." },
    ],
    sources: [S.amazonPricing, S.amazonSell, S.liva],
    related: ["/blog/comisiones-gastos-almacenaje-amazon-fba/", "/blog/facturas-amazon-iva/", "/marketplaces/amazon-fba/"],
    tools: ["calculadora-margen-marketplace", "evaluador-amazon-fba"],
    quote: { services: ["tax"], channel: "amazon_fba" },
    review: { ...pending("España", "Confirmar tarifas de planes de Amazon.es vigentes."), updatedAt: "2026-12-05" },
    article: { publishedAt: "2026-12-05", category: "marketplaces", readingMinutes: 4 },
  }),
  art({
    slug: "plazos-oss-ioss-349-intrastat-2027",
    navLabel: "Plazos de OSS, IOSS, 349 e Intrastat en 2027",
    metaTitle: "Plazos de OSS, IOSS, modelo 349 e Intrastat en 2027",
    metaDescription:
      "Fechas de 2027 para el modelo 369 (OSS e IOSS), el 349 mensual y trimestral e Intrastat, para tiendas online que venden a otros países de la UE.",
    eyebrow: "Fiscalidad e IVA",
    h1: "Plazos de OSS, IOSS, 349 e Intrastat en 2027",
    intro:
      "Si vendes a otros países de la UE, además del IVA trimestral tienes cuatro calendarios propios: la OSS cada trimestre, el IOSS cada mes, el modelo 349 mensual o trimestral e Intrastat cada mes si superas el umbral. Estas son las fechas de 2027.",
    highlights: [
      "OSS (modelo 369): hasta el último día del mes siguiente al trimestre",
      "IOSS (modelo 369): hasta el último día del mes siguiente",
      "Modelo 349: del 1 al 20, y en enero hasta el 30",
      "Intrastat: hasta el día 12 del mes siguiente",
    ],
    sections: [
      {
        h2: "OSS: ventas a distancia dentro de la UE",
        body: ["El modelo 369 del régimen de la Unión se presenta por trimestres, hasta el último día del mes siguiente al trimestre."],
        table: {
          caption: "Modelo 369 (OSS, régimen de la Unión) en 2027",
          head: ["Periodo", "Plazo"],
          rows: [
            ["4.º trimestre de 2026", "Hasta el 31 de enero de 2027"],
            ["1.er trimestre de 2027", "Hasta el 30 de abril"],
            ["2.º trimestre de 2027", "Hasta el 31 de julio"],
            ["3.er trimestre de 2027", "Hasta el 31 de octubre"],
          ],
        },
      },
      {
        h2: "IOSS: importaciones de hasta 150 €",
        body: [
          "El régimen de importación del modelo 369 es mensual: se presenta hasta el último día del mes siguiente. Las ventas de diciembre de 2026, hasta el 31 de enero de 2027, y así cada mes.",
        ],
      },
      {
        h2: "Modelo 349",
        body: [
          "Es mensual si tus operaciones intracomunitarias pasan de 50.000 € en el trimestre o en cualquiera de los cuatro anteriores; si no, trimestral. El mensual se presenta del 1 al 20 del mes siguiente. El trimestral, del 1 al 20 de abril, julio y octubre, y el del cuarto trimestre del 1 al 30 de enero.",
          "Las ventas a particulares de otros países que van por la OSS no se incluyen en el 349.",
        ],
      },
      {
        h2: "Intrastat",
        body: [
          "Solo si superas el umbral de 400.000 € en introducciones o en expediciones. Es mensual y se presenta hasta el día 12 del mes siguiente; si cae en día inhábil, pasa al siguiente hábil. Hacienda tramita subir el umbral a 800.000 € desde 2027: comprueba si se ha publicado antes de enero.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      { q: "¿Qué pasa si presento la OSS tarde?", a: "Hacienda te requiere y aplica recargos sobre el IVA. Si la falta de presentación se repite, puede excluirte del régimen y tendrías que registrarte en cada país." },
      { q: "¿Tengo que presentar la OSS si en un trimestre no vendo nada?", a: "Sí. Mientras estés dado de alta, hay que presentar la declaración aunque sea sin operaciones." },
    ],
    sources: [S.aeatOss, S.aeatIntrastat, { label: "Agencia Tributaria, calendario del contribuyente 2026", url: "https://sede.agenciatributaria.gob.es/Sede/ayuda/calendario-contribuyente/calendario-contribuyente-2026/plazos-presentacion-autoliquidaciones-domiciliacion-bancaria.html" }],
    related: ["/servicios/oss-ioss/", "/servicios/intrastat-roi-vies/", "/blog/intrastat-que-es-umbral/"],
    tools: ["calendario-fiscal-ecommerce", "evaluador-oss-ioss"],
    quote: { services: ["oss", "vat"] },
    review: { ...pending("España / UE", "Comprobar con el calendario del contribuyente de 2027 cuando se publique."), updatedAt: "2026-12-05" },
    article: { publishedAt: "2026-12-05", category: "fiscalidad", readingMinutes: 3 },
  }),
  art({
    slug: "etiquetado-en-castellano",
    navLabel: "Etiquetado en castellano: qué exige la ley",
    metaTitle: "Etiquetado en castellano: qué exige la ley al vender en España",
    metaDescription:
      "Qué datos del etiquetado tienen que ir en castellano para vender en España, quién responde si el producto viene de fuera y qué cambia con el GPSR en Amazon.",
    eyebrow: "Envases y producto",
    h1: "Etiquetado en castellano: qué exige la ley para vender en España",
    intro:
      "Todo producto que se vende a consumidores en España tiene que llevar los datos obligatorios de su etiquetado, sus instrucciones y sus advertencias al menos en castellano. Da igual que lo vendas en tu tienda o en Amazon, y da igual dónde se fabricó.",
    highlights: [
      "Datos obligatorios, instrucciones y advertencias, al menos en castellano",
      "Se puede añadir otro idioma, no sustituir el castellano",
      "Responde quien pone el producto en el mercado español",
      "Amazon retira fichas sin la información del GPSR",
    ],
    sections: [
      {
        h2: "Qué tiene que ir en castellano",
        body: [
          "La Ley General para la Defensa de los Consumidores exige que los datos obligatorios del etiquetado figuren al menos en castellano. Para productos industriales lo concreta el Real Decreto 1468/1988, y cada tipo de producto tiene su norma: composición textil, cosméticos, juguetes, aparatos eléctricos.",
          "En la práctica: nombre del producto, fabricante o importador con dirección, instrucciones de uso, advertencias de seguridad y, si procede, composición. Una pegatina en castellano sobre la etiqueta original suele bastar si es legible y no se despega.",
        ],
      },
      {
        h2: "Quién responde",
        body: [
          "El que pone el producto en el mercado español: el fabricante si está en la UE, el importador si lo trae de fuera, o tú si lo vendes con tu marca. Si haces dropshipping desde China, el vendedor ante el consumidor eres tú.",
        ],
      },
      {
        h2: "El GPSR y Amazon",
        body: [
          "Desde diciembre de 2024, el Reglamento de seguridad general de los productos exige que la ficha online muestre el fabricante, el operador responsable en la UE y las advertencias en el idioma del país. Amazon bloquea fichas que no tienen esos datos. Si vendes en Amazon.es, las advertencias tienen que estar en castellano también en la ficha.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      { q: "¿Puedo vender un producto con la etiqueta solo en inglés?", a: "No a consumidores en España. Hay que añadir la información obligatoria en castellano antes de venderlo." },
      { q: "¿Basta con poner las instrucciones en castellano en la web?", a: "No. La información obligatoria tiene que acompañar al producto. La ficha online es un requisito adicional del GPSR, no un sustituto." },
    ],
    sources: [S.trlgdcu, { label: "Real Decreto 1468/1988 sobre etiquetado de productos industriales (BOE)", url: "https://www.boe.es/buscar/act.php?id=BOE-A-1988-29001" }, S.gpsr],
    related: ["/servicios/etiquetado-marcado-ce/", "/servicios/gpsr-seguridad-productos/", "/marketplaces/dropshipping/"],
    tools: ["evaluador-etiquetado-marcado-ce", "evaluador-gpsr"],
    quote: { services: ["gpsr"] },
    review: { ...pending("España", "Confirmar art. 18 TRLGDCU y alcance del RD 1468/1988."), updatedAt: "2026-12-05" },
    article: { publishedAt: "2026-12-05", category: "envases-producto", readingMinutes: 3 },
  }),
];
