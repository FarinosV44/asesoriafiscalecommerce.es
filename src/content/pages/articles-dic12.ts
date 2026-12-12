import { pending, S } from "./review";
import type { Input } from "./services";

/**
 * Artículos del 12/12/2026 (D-104, competir con marosavat.com y hellotax.com según el content gap de DinoRANK).
 * «iva intracomunitario» (1.900/mes; marosavat en el puesto 7) es una guía de conjunto para empresas que venden bienes
 * en la UE. No compite con /blog/numero-iva-intracomunitario/ (el número y el ROI) ni con /blog/inversion-sujeto-pasivo-ventas-ue/
 * (el mecanismo): los enlaza. Sin autónomos ni IVA nacional como tema (D-044). Revisión pendiente del letrado; se indexa por D-039.
 */
const art = (p: Input & { article: NonNullable<Input["article"]> }) => ({ kind: "articulo", ...p }) as const;

const review = (jurisdiction: string, notes: string) => ({
  ...pending(jurisdiction, notes),
  updatedAt: "2026-12-12",
  nextReview: "2027-06-12",
});

const aeatConceptos = {
  label: "Agencia Tributaria, manual del IVA 2026: adquisiciones intracomunitarias e importaciones, conceptos generales",
  url: "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/manual-iva-2026/capitulo-03-entregas-realizadas-empresarios-profesionales/adquisiciones-intracomunitarias-importaciones-bienes/conceptos-generales.html",
};
const aeat349Contenido = {
  label: "Agencia Tributaria, manual del IVA 2026: operaciones que se declaran en el modelo 349",
  url: "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/manual-iva-2026/capitulo-09-declaraciones-informativas-iva-379/declaracion-recapitulativa-operac-intracomunitarias-modelo-349/contenido-modelo-349.html",
};
const vies = { label: "Comisión Europea, comprobación de números de IVA (VIES)", url: "https://ec.europa.eu/taxation_customs/vies/" };

export const dec12Articles = [
  art({
    slug: "iva-intracomunitario",
    navLabel: "IVA intracomunitario",
    metaTitle: "IVA intracomunitario: cómo tributan las ventas en la UE",
    metaDescription:
      "Qué es el IVA intracomunitario, cuándo se factura sin IVA a otra empresa de la UE y qué pasa con las ventas a particulares, el stock en otro país y el 349.",
    eyebrow: "Fiscalidad e IVA",
    h1: "IVA intracomunitario: qué es y cómo se aplica cuando vendes a otros países de la UE",
    intro:
      "El IVA intracomunitario no es un impuesto aparte. Es el conjunto de reglas del IVA para las operaciones entre países de la UE. La idea de fondo es que el IVA se pague donde se consume: si vendes a una empresa de Francia, el IVA lo declara ella en Francia; si vendes a un particular francés, a partir de cierto volumen cobras el IVA francés. Esta guía repasa las cinco situaciones que se encuentra una empresa que vende productos online y qué tiene que declarar en cada una.",
    highlights: [
      "Venta a una empresa de otro país: factura sin IVA si el cliente tiene NIF-IVA válido en VIES",
      "Compra a un proveedor de la UE: el IVA te lo declaras tú en el modelo 303",
      "Venta a particulares de la UE: IVA del país del comprador por encima de 10.000 € al año, con la OSS",
      "Stock propio en otro país: alta de IVA allí desde el primer envío",
    ],
    sections: [
      {
        h2: "Vender a una empresa de otro país de la UE",
        body: [
          "Es la entrega intracomunitaria de bienes. La factura va sin IVA español porque la operación está exenta (art. 25 de la Ley del IVA) y el comprador declara el IVA de su país como adquisición intracomunitaria.",
          "La exención no es automática. La mercancía tiene que salir de España hacia otro país de la UE, el cliente tiene que haberte dado un número de IVA de otro Estado miembro que esté activo en VIES, y la venta tiene que constar en tu modelo 349. Si falla uno de esos puntos, la venta lleva IVA español.",
        ],
        bullets: [
          "Comprueba el NIF-IVA del cliente en VIES y guarda el resultado con la fecha",
          "Pon en la factura que la entrega está exenta por el artículo 25 de la Ley del IVA",
          "Guarda la prueba del transporte: albarán, CMR o seguimiento del envío",
          "Declara la venta en el modelo 349 con la clave E",
        ],
        cta: { text: "Comprueba el número de tu cliente antes de facturar:", label: "Comprobar un NIF-IVA en el VIES", href: "/herramientas/comprobar-nif-iva-vies/" },
      },
      {
        h2: "Comprar a un proveedor de otro país de la UE",
        body: [
          "Es la adquisición intracomunitaria de bienes. El proveedor te factura sin IVA si le das tu número de IVA intracomunitario, y tú te repercutes el IVA español en el modelo 303 y, si tienes derecho, te lo deduces en la misma declaración. El efecto en caja suele ser cero.",
          "Para eso necesitas estar dado de alta en el Registro de Operadores Intracomunitarios (ROI). Sin el alta, tu número no aparece en VIES y el proveedor tiene que cobrarte el IVA de su país, que luego es difícil de recuperar. Estas compras también van al modelo 349, con la clave A.",
        ],
        cta: { text: "Cómo se pide el número y qué forma tiene:", label: "Número de IVA intracomunitario y alta en el ROI", href: "/blog/numero-iva-intracomunitario/" },
      },
      {
        h2: "Vender a particulares de otros países",
        body: [
          "Aquí la regla general es tributar en el país del comprador. Una empresa establecida solo en España puede seguir cobrando IVA español mientras sus ventas a particulares de otros países de la UE no pasen de 10.000 € al año en total, sumando todos los países (art. 73 de la Ley del IVA).",
          "Por encima de esa cifra cobras el IVA de cada país de destino. Para no darte de alta en cada uno, la ventanilla única (OSS) permite declararlo todo desde España en el modelo 369, cada trimestre.",
        ],
        cta: { text: "Si ya pasas del umbral o estás cerca:", label: "Alta en la OSS y modelo 369", href: "/servicios/oss-ioss/" },
      },
      {
        h2: "Mover tu propio stock a otro país",
        body: [
          "Cuando envías mercancía propia a un almacén de otro país de la UE, por ejemplo a Amazon en Alemania, no hay venta pero sí una operación de IVA. En España se trata como una entrega intracomunitaria exenta y en el país de llegada como una adquisición intracomunitaria. Va al modelo 349 igual que una venta.",
          "Eso obliga a tener número de IVA en el país del almacén antes del primer envío. Y las ventas que salgan desde allí a clientes de ese mismo país son ventas locales: no entran en la OSS.",
        ],
        cta: { text: "El caso típico es Amazon FBA con stock en varios países:", label: "Stock de Amazon en otros países e IVA", href: "/blog/stock-amazon-otros-paises-iva/" },
      },
      {
        h2: "Servicios entre empresas: comisiones de Amazon y otras plataformas",
        body: [
          "Los servicios que te presta una empresa de otro país de la UE, como las comisiones de Amazon Europe o una herramienta de marketing facturada desde Irlanda, tributan en España. La factura llega sin IVA y tú te lo repercutes y deduces en el 303. Es la inversión del sujeto pasivo.",
          "Estas operaciones también se declaran en el 349 cuando cumplen los requisitos. Si no estás en el ROI, la plataforma suele cobrarte IVA de su país.",
        ],
        cta: { text: "El mecanismo, con ejemplos de facturas de Amazon:", label: "Inversión del sujeto pasivo en ventas a la UE", href: "/blog/inversion-sujeto-pasivo-ventas-ue/" },
      },
      {
        h2: "Resumen por tipo de operación",
        body: ["La tabla resume dónde tributa cada operación de una empresa establecida en España y qué declara."],
        table: {
          caption: "IVA intracomunitario de una empresa establecida en España que vende bienes",
          head: ["Operación", "Dónde tributa", "Qué declara la empresa española", "Modelos"],
          rows: [
            ["Venta a empresa de otro país de la UE", "Destino (la declara el cliente)", "Entrega exenta", "349 (clave E) y 303"],
            ["Compra a proveedor de otro país de la UE", "España", "Se repercute y deduce el IVA", "303 y 349 (clave A)"],
            ["Venta a particulares de la UE hasta 10.000 € al año", "España", "IVA español", "303"],
            ["Venta a particulares de la UE por encima de 10.000 €", "País del comprador", "IVA de cada país", "369 (OSS)"],
            ["Envío de stock propio a otro país", "Destino", "Transferencia exenta en España; alta de IVA en destino", "349 (clave E) y declaraciones del país de destino"],
            ["Servicios de empresas de la UE (comisiones)", "España", "Se repercute y deduce el IVA", "303 y, si procede, 349"],
          ],
        },
      },
      {
        h2: "Errores que vemos a menudo",
        body: [
          "Facturar sin IVA a un cliente de otro país que no tiene número válido en VIES. Si la Agencia Tributaria lo revisa, te reclama el IVA español de esa venta.",
          "Olvidar el 349. La exención de la entrega depende de declararla, y las sanciones del 349 van por cada dato omitido.",
          "Pensar que la OSS cubre el stock en otro país. La OSS es para ventas a distancia; las ventas desde un almacén a clientes del mismo país necesitan alta de IVA local.",
        ],
      },
    ],
    provider: "directo",
    faqs: [
      { q: "¿El IVA intracomunitario es otro impuesto?", a: "No. Es el mismo IVA, con reglas propias para las operaciones entre países de la UE. Lo que cambia es dónde se paga y quién lo declara." },
      { q: "¿Cuándo puedo facturar sin IVA a una empresa de otro país de la UE?", a: "Cuando la mercancía sale de España hacia otro país de la UE, el cliente te ha dado un número de IVA activo en VIES y declaras la venta en el modelo 349." },
      { q: "¿Necesito estar en el ROI para comprar sin IVA a proveedores de la UE?", a: "Sí. Sin el alta en el ROI tu número no aparece en VIES y el proveedor tiene que cobrarte el IVA de su país." },
      { q: "¿Las ventas a particulares de otros países son IVA intracomunitario?", a: "Son ventas a distancia intracomunitarias. Hasta 10.000 € al año en total, IVA español; por encima, IVA del país de cada comprador, normalmente a través de la OSS." },
    ],
    sources: [S.liva, S.ivaDirective, aeatConceptos, aeat349Contenido, vies, S.aeatOss],
    related: ["/servicios/intrastat-roi-vies/", "/blog/numero-iva-intracomunitario/", "/blog/inversion-sujeto-pasivo-ventas-ue/", "/blog/umbral-10000-euros-ventas-a-distancia/"],
    tools: ["comprobar-nif-iva-vies", "evaluador-oss-ioss"],
    quote: { services: ["vat"] },
    review: review(
      "España / UE",
      "Comprobar: (1) requisitos del art. 25 LIVA tras el RDL 3/2020 (NIF-IVA comunicado y 349 como condiciones de la exención); (2) que las prestaciones de servicios del 349 se describen con prudencia («cuando cumplen los requisitos»); (3) la mención de factura para entregas exentas; (4) la afirmación sobre sanciones del 349 por dato omitido (art. 198 LGT), sin cifras.",
    ),
    article: { publishedAt: "2026-12-12", category: "fiscalidad", readingMinutes: 7, topics: ["/servicios/intrastat-roi-vies/", "/servicios/oss-ioss/"] },
  }),
];
