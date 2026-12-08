/**
 * Textos en español de la hoja de ruta de lanzamiento (D-090). Redacción técnica pendiente de revisión jurídica
 * (docs/LEGAL-REVIEW.md); el estado de revisión no se enseña al visitante (D-039). Las cifras salen de `src/rules/roadmap.ts`
 * (umbrales y banderas); aquí no se escribe ningún importe de honorarios.
 */
import type { RoadmapContext, RoadmapCountry, RoadmapText } from "@/rules/roadmap";
import { DISTANCE_SALES_THRESHOLD, dispatchOnlySpain, FORM_349_QUARTERLY_LIMIT } from "@/rules/roadmap";
import { levelLabel } from "@/rules/engine";
import { sister } from "./site";

const nf = new Intl.NumberFormat("es-ES");
const eur = (n: number) => `${nf.format(n)} €`;
const dmy = (iso: string) => iso.split("-").reverse().join("/");

const countryNames: Record<RoadmapCountry, string> = {
  ES: "España",
  DE: "Alemania",
  FR: "Francia",
  IT: "Italia",
  NL: "Países Bajos",
  PT: "Portugal",
  PL: "Polonia",
  BE: "Bélgica",
  AT: "Austria",
  OTHER_EU: "otros países de la UE",
};
const list = (codes: readonly string[]) => codes.map((c) => countryNames[c as RoadmapCountry] ?? c).join(", ");

const nonDeDestinations = (c: RoadmapContext) => c.input.targets.filter((t) => t !== "ES" && t !== "DE");

export const roadmapEs: RoadmapText = {
  lang: "es",
  htmlLocale: "es-ES",
  levels: levelLabel,
  phases: { setup: "Antes de vender", first: "Antes de tu primer envío o venta", recurring: "Cada periodo", watch: "Vigilar y revisar" },
  flags: {
    "not-available": "No disponible a fecha de hoy",
    "pending-publication": "Pendiente de publicación",
    draft: "Proyecto, aún no vigente",
    "pending-review": "Revisión jurídica pendiente",
  },
  services: {
    vat: "IVA internacional: alta y declaraciones",
    oss: "Ventanilla única OSS e IOSS",
    roi: "ROI, VIES, modelo 349 e Intrastat",
    "fiscal-rep": "Representación fiscal en España",
    eori: "Importaciones y EORI",
    lucid: "Registro LUCID en Alemania",
    packaging: "EPR y registro de envases",
    "epr-rep": "Representante autorizado de envases",
    weee: "RAEE: aparatos eléctricos y electrónicos",
    batteries: "Pilas y baterías",
    textiles: "EPR textil",
    gpsr: "GPSR y persona responsable",
    labelling: "Etiquetado y marcado CE",
    amazon: "Amazon paneuropeo",
    germany: "Vender en Alemania",
  },
  sources: {
    vatDirective: "Directiva 2006/112/CE del IVA (EUR-Lex)",
    aeatOss: "Agencia Tributaria, regímenes especiales de ventanilla única",
    aeat369: "Agencia Tributaria, modelo 369, régimen de la Unión",
    aeatRoi: "Agencia Tributaria, identificación para operar con empresarios de la UE: ROI, VIES y NIF-IVA",
    aeat349: "Agencia Tributaria, Manual práctico del IVA 2025: modelo 349, plazo de presentación",
    aeatIntrastat: "Agencia Tributaria, declaración Intrastat",
    hacienda041: "Ministerio de Hacienda, proyecto de orden de los modelos 041 y 350 (13/11/2025)",
    ihkSme: "IHK Rhein-Neckar, franquicia de IVA de la UE (Alemania)",
    lucid: "Zentrale Stelle Verpackungsregister (LUCID)",
    lucidMailOrder: "Verpackungsregister, información para el comercio a distancia y el online",
    lucidRep: "Verpackungsregister, representante autorizado (Bevollmächtigung)",
    ppwr: "Reglamento (UE) 2025/40 de envases y residuos de envases (EUR-Lex)",
    ppwrDeal: "Packaging Europe, acuerdo provisional del 01/12/2026 sobre el representante autorizado",
    rd1055: "Real Decreto 1055/2022 de envases (BOE)",
    mitecoRpp: "MITECO, Registro de Productores de Producto, sección envases",
    gpsr: "Reglamento (UE) 2023/988 de seguridad general de los productos (EUR-Lex)",
    weeeDirective: "Directiva 2012/19/UE sobre residuos de aparatos eléctricos y electrónicos, RAEE (EUR-Lex)",
    batteriesReg: "Reglamento (UE) 2023/1542 sobre pilas y baterías (EUR-Lex)",
    ceLvd: "Directiva 2014/35/UE de baja tensión (EUR-Lex)",
    ceEmc: "Directiva 2014/30/UE de compatibilidad electromagnética (EUR-Lex)",
    ceRed: "Directiva 2014/53/UE de equipos radioeléctricos (EUR-Lex)",
    ceRohs: "Directiva 2011/65/UE sobre sustancias peligrosas, RoHS (EUR-Lex)",
    eudr: "Reglamento (UE) 2025/2650, modificación del reglamento antideforestación (EUR-Lex)",
    fnmt: "FNMT, lista de precios del certificado de representante",
  },
  options: {
    establishment: [
      { code: "ES", label: "España" },
      { code: "EU", label: "Otro país de la UE" },
      { code: "NON_EU", label: "Fuera de la UE" },
    ],
    homeCountry: [
      { code: "DE", label: "Alemania" },
      { code: "FR", label: "Francia" },
      { code: "IT", label: "Italia" },
      { code: "NL", label: "Países Bajos" },
      { code: "PT", label: "Portugal" },
      { code: "PL", label: "Polonia" },
      { code: "BE", label: "Bélgica" },
      { code: "AT", label: "Austria" },
      { code: "OTHER_EU", label: "Otro país de la UE" },
    ],
    product: [
      { code: "general", label: "Producto físico en general" },
      { code: "electronics", label: "Aparatos eléctricos o electrónicos" },
      { code: "batteries", label: "Pilas o baterías" },
      { code: "textiles", label: "Ropa, calzado o textil del hogar" },
      { code: "specialist", label: "Cosmética o alimentación (requiere especialista)" },
    ],
    supply: [
      { code: "own-eu", label: "Marca propia o fabricante en la UE" },
      { code: "import", label: "Fabricante fuera de la UE" },
      { code: "resell", label: "Revendo producto de un fabricante de la UE" },
    ],
    channels: [
      { code: "own_b2c", label: "Tienda propia a consumidores" },
      { code: "b2b_eu", label: "Venta a comercios de otros países de la UE (B2B)" },
      { code: "marketplace", label: "Marketplaces (Amazon FBM, TikTok Shop, eBay…)" },
      { code: "amazon_paneu", label: "Amazon FBA paneuropeo, con stock en varios países" },
    ],
    targets: [
      { code: "ES", label: "España" },
      { code: "DE", label: "Alemania" },
      { code: "FR", label: "Francia" },
      { code: "IT", label: "Italia" },
      { code: "NL", label: "Países Bajos" },
      { code: "PT", label: "Portugal" },
      { code: "PL", label: "Polonia" },
      { code: "BE", label: "Bélgica" },
      { code: "AT", label: "Austria" },
      { code: "OTHER_EU", label: "Otros países de la UE" },
    ],
    stock: [
      { code: "ES", label: "España" },
      { code: "DE", label: "Alemania" },
      { code: "FR", label: "Francia" },
      { code: "IT", label: "Italia" },
      { code: "NL", label: "Países Bajos" },
      { code: "PT", label: "Portugal" },
      { code: "PL", label: "Polonia" },
      { code: "BE", label: "Bélgica" },
      { code: "AT", label: "Austria" },
      { code: "OTHER_EU", label: "Otro país de la UE" },
      { code: "OUTSIDE_EU", label: "Fuera de la UE (se importa)" },
    ],
    distance: [
      { code: "none", label: "Aún no vendo a otros países" },
      { code: "lt10k", label: "Hasta 10.000 € al año" },
      { code: "gt10k", label: "Más de 10.000 € al año" },
      { code: "unknown", label: "No lo sé" },
    ],
    eudr: [
      { code: "no", label: "No" },
      { code: "yes", label: "Sí o no lo sé" },
    ],
  },
  deadline: (key) => {
    if (key.startsWith("rm-lucid")) return { title: "Informe anual de envases en Alemania", period: "1 de junio" };
    if (key.startsWith("rm-rpp")) return { title: "Declaración anual de envases simplificada en España", period: "hasta el 31 de marzo" };
    if (key === "rm-eudr-large") return { title: "Antideforestación (EUDR): empieza a aplicarse a grandes y medianos operadores y comerciantes", period: "30/12/2026" };
    return { title: "Antideforestación (EUDR): empieza a aplicarse a micro y pequeñas empresas", period: "30/06/2027" };
  },
  steps: {
    fnmt: () => ({
      title: "Certificado digital de representante de la sociedad (FNMT)",
      why: "Las altas censales, el ROI, la OSS y las declaraciones se firman por vía electrónica. Con un administrador único o solidario se pide en línea, sin desplazamientos.",
      form: "FNMT, certificado de representante de administrador único o solidario. Solicitud en línea con DNI electrónico o certificado de persona física.",
      deadline: "Antes de tu primer trámite con la Agencia Tributaria.",
      cost: "24 € + IVA, con validez de 2 años (lista de precios de la FNMT, consultada el 08/12/2026).",
      note: "Si los administradores actúan de forma mancomunada el certificado es otro: compruébalo en la sede de la FNMT.",
    }),
    "vat-es-registration": () => ({
      title: "Alta en el IVA español con representante fiscal",
      why: "Una empresa no establecida en la UE que vende desde stock en España tributa por el IVA español. Hay que identificarse ante la Agencia Tributaria y, salvo que haya asistencia mutua equivalente, nombrar un representante fiscal que responda del impuesto.",
      form: "Modelo 036 (alta censal) a través del representante. Después, modelo 303 trimestral y modelo 390 anual.",
      deadline: "Antes de la primera venta sujeta al IVA español.",
      note: "Si tu país tiene un acuerdo de asistencia mutua con España puede no hacer falta representante: se revisa país por país.",
    }),
    "import-goods": (c) => ({
      title: "EORI e importación de la mercancía",
      why: c.euEstablished
        ? `La mercancía que llega de fuera de la UE se importa: necesita número EORI, declaración de aduanas y pago del IVA de importación. Para envíos a consumidores de hasta 150 € el IOSS permite cobrar el IVA del país del cliente en la venta; al estar establecido en la UE, te registras en tu propio Estado. Una importación no es una venta a distancia dentro de la UE: el umbral de ${eur(DISTANCE_SALES_THRESHOLD)} y la OSS de ventas a distancia no se aplican a esa mercancía.`
        : c.stockEu.length
          ? "Si el stock llega de fuera de la UE, cada entrada es una importación: necesita número EORI, declaración de aduanas y pago del IVA de importación. Conviene fijar por escrito quién figura como importador."
          : "Si vendes a consumidores de la UE desde fuera, cada paquete es una importación. Para envíos de hasta 150 € el IOSS permite cobrar el IVA en la venta; una empresa de fuera de la UE necesita para ello un intermediario establecido en la Unión.",
      form: c.euEstablished
        ? "Registro EORI en la aduana de tu país, declaración de importación y, si usas el IOSS, el alta en ese régimen en la administración tributaria de tu Estado."
        : "Registro EORI en la aduana del país por el que importas (en España, la Agencia Tributaria) y declaración de importación.",
      deadline: "Antes del primer envío a la UE.",
    }),
    "b2b-import": () => ({
      title: "Venta B2B con la mercancía fuera de la UE: es una importación, no una entrega exenta",
      why: "Si todo tu stock está fuera de la UE, vender a una empresa de otro Estado no es una entrega intracomunitaria exenta: la mercancía se importa. La importa tu cliente B2B, o tú si la envías con derechos e impuestos pagados. Quién figura como importador decide quién paga el IVA de importación y presenta la declaración de aduanas, y de eso depende también si necesitas el ROI y el modelo 349.",
      form: "Pacto por escrito sobre quién importa (condiciones de entrega o incoterm), registro EORI de quien importe y declaración de importación.",
      deadline: "Antes del primer pedido.",
      note: "Si más adelante tienes stock en la UE, esos envíos sí pueden ser entregas intracomunitarias.",
    }),
    "nonEu-marketplace": (c) => ({
      title: "El marketplace puede ser quien liquide el IVA de tus ventas",
      why: `Cuando una empresa de fuera de la UE vende por un marketplace desde stock en la UE (${list(c.stockEu)}), la Directiva del IVA (art. 14 bis) considera que la plataforma compra y vende los bienes. Tu venta a la plataforma sigue siendo una entrega que hay que documentar, y tu alta de IVA en cada Estado con stock${c.stockEu.includes("ES") ? " y tu representante fiscal en España siguen haciendo falta" : " sigue haciendo falta"}.`,
      form: "Contrato con el marketplace, facturación a la plataforma y declaración de IVA de cada Estado con stock (en España, el modelo 303).",
      deadline: "Antes de la primera venta; confírmalo con la plataforma y con tu asesor.",
      note: "El reparto exacto depende de cada operación y de cada plataforma.",
    }),
    "vat-foreign-registration": (c) => ({
      title: `Alta de IVA donde tienes stock: ${list([...c.vatStock, ...(c.uncertainStock ? ["OTHER_EU"] : [])])}`,
      why: "Vender desde un almacén de otro Estado es una entrega interior de ese Estado, no una venta a distancia. Hace falta número de IVA allí y declaraciones periódicas; las ventas desde ese almacén a clientes del mismo país no entran en la OSS.",
      form: c.euEstablished
        ? "Alta de IVA ante la administración tributaria de cada país. Mover tu propia mercancía a ese país se declara además como transferencia de stock."
        : "Alta de IVA ante la administración tributaria de cada país. Si la mercancía entra directamente desde fuera de la UE en ese país, es una importación, no una transferencia de stock.",
      deadline: "Antes de que la mercancía entre en el almacén.",
      note: c.euEstablished ? undefined : "Algunos Estados exigen a las empresas de fuera de la UE un representante fiscal: compruébalo en cada país.",
    }),
    "roi-vies": () => ({
      title: "Alta en el ROI (registro de operadores intracomunitarios)",
      why: "Para vender sin IVA a empresas de otros Estados tienes que darte de alta en el ROI: así tu número de IVA se valida en el sistema VIES y tus clientes pueden comprobarlo. El alta en el ROI se pide con el modelo 036, marcando la casilla de operador intracomunitario.",
      form: "Modelo 036 (declaración censal): alta en el ROI, con certificado digital en la sede de la Agencia Tributaria.",
      deadline: "Antes de tu primera factura intracomunitaria.",
      note: "Comprueba también el número de IVA de cada comprador en VIES antes de facturar.",
    }),
    "vat-b2c-regime": (c) => {
      const home = c.home ? "el IVA español (tipo general del 21 %)" : "el IVA de tu país";
      const base = { form: "No es un trámite: es el régimen que decide qué hacer a continuación.", note: "Los tipos reducidos dependen del producto." };
      if (c.regime === "home")
        return {
          ...base,
          title: `Ventas a consumidores de otros países: ${c.home ? "IVA español" : "IVA de tu país"} mientras no superes ${eur(DISTANCE_SALES_THRESHOLD)}`,
          why: `Hay un único umbral de ${eur(DISTANCE_SALES_THRESHOLD)} al año para toda la UE (ventas a distancia a consumidores más servicios de telecomunicaciones, radiodifusión y electrónicos). Si no lo superas ni el año anterior ni el actual y envías solo desde ${c.home ? "España" : "tu país"}, aplicas ${home}. Desde la operación que lo supera, tributas con el IVA del país del cliente. También puedes optar por el IVA de destino desde el principio; la opción obliga al menos dos años.`,
          deadline: "Vigila el acumulado del año en curso y del anterior.",
        };
      if (c.regime === "destination")
        return {
          ...base,
          title: `Superas ${eur(DISTANCE_SALES_THRESHOLD)}: IVA del país del cliente`,
          why: "Aplicas el tipo del país de destino a cada venta a consumidores y lo declaras todo por la OSS desde tu país, sin registrarte en cada Estado.",
          deadline: "Desde la operación que supera el umbral.",
        };
      if (c.regime === "stock")
        return {
          ...base,
          title: `Con stock en más de un Estado, el umbral de ${eur(DISTANCE_SALES_THRESHOLD)} no te sirve`,
          why: "El umbral solo vale si envías desde un único Estado. Con stock en otro país, las ventas a distancia llevan el IVA del país del cliente y las de ese almacén a clientes del mismo país son entregas interiores, con su propio alta de IVA.",
          deadline: "Desde la primera venta con stock en otro Estado.",
        };
      return {
        ...base,
        title: `Averigua si superas ${eur(DISTANCE_SALES_THRESHOLD)} de ventas a consumidores de otros países`,
        why: `Suma las ventas a distancia a consumidores de otros Estados de la UE del año anterior y del actual. Si no sabes cuánto serán, planifica como si fueras a superarlo: el alta en la OSS es el camino habitual.`,
        deadline: "Antes de tu primera venta a otro país.",
      };
    },
    "sme-scheme": (c) => {
      const f = c.flags.spainSmeCrossBorder;
      const de = c.input.targets.includes("DE");
      if (f.available)
        return {
          title: "Franquicia de IVA en otros países de la UE",
          why: "La Agencia Tributaria ha habilitado el régimen de franquicia transfronteriza. Antes de decidir, comprueba en su sede los requisitos y el procedimiento (modelos 041 y 350).",
          form: "Modelo 041 (solicitud) y modelo 350 (declaración informativa trimestral).",
          deadline: `Dato revisado el ${dmy(f.checkedAt)}.`,
        };
      return {
        title: "Franquicia de IVA en otros países de la UE: no disponible para empresas españolas a fecha de hoy",
        why: `La Directiva (UE) 2020/285 permite a una pequeña empresa usar la franquicia de otro Estado. España no ha puesto en marcha ese mecanismo: el proyecto de orden de los modelos 041 y 350 (13/11/2025) depende de una ley que no está aprobada. Por debajo de ${eur(DISTANCE_SALES_THRESHOLD)} de ventas a distancia no cambia nada, porque ya tributas con el IVA español.${de ? " Como contexto, Alemania aplica su franquicia si la facturación no pasó de 25.000 € el año anterior ni pasa de 100.000 € en el actual, con un máximo de 100.000 € en toda la UE, y exige el número de identificación con sufijo EX del Estado donde estás establecido." : ""}`,
        form: "Modelos 041 (solicitud) y 350 (informativa trimestral): solo en proyecto.",
        deadline: `Dato revisado el ${dmy(f.checkedAt)}; próxima revisión: ${dmy(f.reviewBy)}.`,
      };
    },
    "oss-register": (c) => {
      if (!c.euEstablished) {
        const from = list(c.stockEu);
        return {
          title: `OSS de la Unión desde tu stock en ${from}`,
          why: `Si desde tu stock en ${from} vendes también a consumidores de otros Estados de la UE, esas ventas a distancia se declaran por la OSS. Las empresas no establecidas en la UE no tienen el umbral de ${eur(DISTANCE_SALES_THRESHOLD)}: el IVA de destino se aplica desde la primera venta.`,
          form: dispatchOnlySpain(c)
            ? "Modelo 035 (alta en el régimen de la Unión) en España, que es el Estado desde el que salen los bienes."
            : `Alta en el régimen de la Unión de la OSS del Estado desde el que salen los bienes (${from}). Si salen de varios, se elige uno: confirma el procedimiento con su administración tributaria.`,
          deadline: "Antes de la primera venta a otro Estado. Plazo de efectos del alta: por confirmar en la administración tributaria del Estado.",
          note: "La OSS de la Unión no exige intermediario; el IOSS sí. Según el Estado, una empresa de fuera de la UE puede necesitar además otros trámites o un representante: confírmalo con un asesor.",
        };
      }
      return {
        title: c.regime === "unknown" ? "Alta en la OSS si superas el umbral" : "Alta en la ventanilla única (OSS, régimen de la Unión)",
        why: "Te permite declarar en una sola declaración trimestral el IVA de todos tus clientes de la UE, sin registrarte en cada país.",
        form: c.home ? "Modelo 035 (alta en el régimen de la Unión) en la sede de la Agencia Tributaria." : "Alta en la OSS de tu Estado de establecimiento (en España sería el modelo 035).",
        deadline: "Antes de la primera venta con IVA de destino. Plazo de efectos del alta: por confirmar en la AEAT.",
      };
    },
    "oss-return": (c) => ({
      title: c.home ? "Declaración trimestral de la OSS (modelo 369)" : "Declaración trimestral de la OSS",
      why: "Declaras y pagas el IVA de todos los países de la UE a la vez, con un desglose por país de destino y tipo.",
      form: c.home || (!c.euEstablished && dispatchOnlySpain(c)) ? "Modelo 369, régimen de la Unión." : c.euEstablished ? "Declaración de la OSS de tu Estado." : "Declaración de la OSS del Estado desde el que salen los bienes.",
      deadline: "Último día del mes siguiente al trimestre: 30 de abril, 31 de julio, 31 de octubre y 31 de enero. No se traslada si cae en fin de semana o festivo. Orientativo: confírmalo en la AEAT.",
    }),
    "b2b-supply": (c) => ({
      title: "Facturar entregas intracomunitarias exentas a comercios de otros países",
      why: `La venta de bienes a una empresa de otro Estado, con transporte a ese Estado, está exenta de IVA (${c.home ? "art. 25 LIVA" : "art. 138 de la Directiva del IVA"}) si el comprador te da un número de IVA válido en VIES y puedes probar el transporte. Si falta algo, tributa como una venta con IVA de tu país.`,
      form: "Comprobación en VIES, factura con ambos números de IVA y la mención de exención, y prueba del transporte (albarán o CMR firmado, factura del transportista).",
      deadline: "En cada factura.",
    }),
    "form-349": (c) => ({
      title: c.home ? "Declaración recapitulativa de operaciones intracomunitarias (modelo 349)" : "Declaración recapitulativa de operaciones intracomunitarias",
      why: "Las entregas exentas a empresas de otros Estados y los traslados de tu propio stock se declaran aparte, aunque no lleven IVA.",
      form: c.home ? "Modelo 349." : "Declaración recapitulativa de tu Estado (en España, el modelo 349).",
      deadline: `Trimestral si en el trimestre y los cuatro anteriores no superas ${eur(FORM_349_QUARTERLY_LIMIT)} (IVA excluido); si no, mensual. Hasta el día 20 del mes siguiente; el último trimestre, hasta el 30 de enero.`,
    }),
    intrastat: (c) => {
      const now = c.intrastat.find((x) => x.status === "in-force");
      const next = c.intrastat.find((x) => x.status === "draft");
      return {
        title: "Intrastat: vigila el umbral estadístico",
        why: "Si tus expediciones de mercancía a otros Estados superan el umbral anual del flujo, tienes que presentar una declaración estadística mensual.",
        form: "Declaración Intrastat (Agencia Tributaria).",
        deadline: "Cuando lo superes: mensual, hasta el día 12 del mes siguiente (traslado al siguiente día hábil).",
        note: `Umbral de expediciones en España: ${eur(now!.amount)} por flujo en ${now!.year}. Para ${next!.year} hay un proyecto que lo sube a ${eur(next!.amount)}: está pendiente de aprobación, no lo des por vigente.`,
      };
    },
    "amazon-paneu": (c) => ({
      title: "Amazon FBA paneuropeo: IVA en cada país donde Amazon guarda tu stock",
      why: "Amazon decide en qué almacenes de qué países coloca tu stock. Cada Estado con stock exige número de IVA, y llevar mercancía de un país a otro es una transferencia de stock que se declara.",
      form: c.home ? "Alta de IVA en cada país con stock y modelo 349 en España por los traslados." : "Alta de IVA en cada país con stock y la declaración recapitulativa de cada Estado de salida por los traslados.",
      deadline: "Antes de activar el programa.",
    }),
    "pack-de-b2c": () => ({
      title: "Alemania: registro LUCID y sistema dual",
      why: "Si envías directamente a consumidores alemanes, eres tú el «productor» de los envases, incluidas las cajas y el relleno de envío. Debes registrarte en LUCID antes del primer envío, adherirte a un sistema dual que incluya los envases de envío y presentar el informe anual.",
      form: "Registro LUCID (Zentrale Stelle Verpackungsregister) y contrato con un sistema dual.",
      deadline: "Registro antes del primer envío. Informe anual: 1 de junio.",
      cost: "El registro en LUCID es gratuito. El sistema dual cobra según el peso y el tipo de envase.",
    }),
    "pack-de-rep": (c) => {
      if (!c.euEstablished)
        return {
          title: "Alemania: representante autorizado de envases (obligatorio)",
          why: "Desde el 12/08/2026 (Reglamento (UE) 2025/40) un productor de fuera de la UE que vende directamente a usuarios finales en Alemania debe nombrar un representante autorizado allí. El registro en LUCID no se puede delegar; el resto de obligaciones, sí.",
          form: "Contrato escrito con el representante y su indicación al registrarte en LUCID.",
          deadline: "Antes del primer envío.",
        };
      return {
        title: "Alemania: representante autorizado de envases, suspensión pendiente de publicación",
        why: `Desde el 12/08/2026 el Reglamento (UE) 2025/40 exige representante autorizado a quien vende directamente a usuarios finales de otro Estado sin estar establecido en él. El 01/12/2026 el Consejo y el Parlamento acordaron provisionalmente suspender esa obligación hasta 2032 para productores establecidos en la UE que colocan menos de ${c.flags.ppwrRepSuspension.thresholdTonnes} t de envases al año en ese Estado. Falta la publicación en el Diario Oficial de la UE: hasta entonces, la obligación sigue siendo aplicable.`,
        form: "Contrato escrito con el representante y su indicación al registrarte en LUCID.",
        deadline: "Antes del primer envío, salvo que la suspensión se publique y te alcance.",
        note: "Aunque se suspenda, sigues obligado a registrarte en LUCID y a participar en un sistema dual.",
      };
    },
    "pack-de-b2b": (c) => ({
      title: "Alemania: ventas a revendedores alemanes",
      why: `Si vendes envasado a un comercio alemán que inicia la cadena de venta nacional, el productor de esos envases suele ser el revendedor, no tú${c.b2c ? ". Tu envío directo a consumidores sí te convierte en productor (paso anterior)" : ", salvo que además envíes directamente a usuarios finales"}.`,
      form: "Acuerdo escrito con tu cliente sobre quién se registra en LUCID.",
      deadline: "Antes del primer pedido.",
    }),
    "pack-es": (c) => ({
      title: "España: Registro de Productores de Producto, sección envases",
      why: "La obligación se refiere solo a los envases que pones en el mercado español: si vendes a clientes en España, debes inscribirte y declarar cada año (Real Decreto 1055/2022).",
      form: "Registro de Productores de Producto, sección envases (MITECO) y declaración anual. Con menos de 15 t de envases, declaración simplificada del 1 de enero al 31 de marzo.",
      deadline: "Inscripción antes de poner envases en el mercado español; declaración anual del 1 de enero al 31 de marzo.",
      note: c.home ? undefined : "Si no estás establecido en España, revisa si debes nombrar un representante autorizado de envases.",
    }),
    "pack-es-na": () => ({
      title: "España: el registro de envases no te afecta si no vendes en España",
      why: "El registro español se refiere solo a los envases que se ponen en el mercado español. Si envasas en España pero vendes fuera, esos envases se ponen en el mercado del país de destino.",
      note: "Cambia si empiezas a vender a clientes en España.",
    }),
    "pack-other": (c) => ({
      title: `Envases en ${list(nonDeDestinations(c))}`,
      why: "Casi todos los Estados de la UE tienen su propio sistema de responsabilidad ampliada del productor de envases: registro, sistema colectivo e informes. El reglamento europeo armoniza reglas, pero el registro sigue siendo nacional.",
      form: "Registro nacional de cada país.",
      deadline: "Antes del primer envío a cada país.",
    }),
    weee: () => ({
      title: "Aparatos eléctricos y electrónicos: registro RAEE en cada país",
      why: "Quien vende aparatos a consumidores de otro país suele deber registrarse allí como productor, a veces con representante autorizado, y financiar la gestión de los residuos.",
      form: "Registro de productores de aparatos de cada país (por ejemplo, Stiftung EAR en Alemania).",
      deadline: "Antes del primer envío a cada país.",
    }),
    batt: (c) => ({
      title: c.input.product === "batteries" ? "Pilas y baterías: registro de productor y etiquetado" : "Baterías incorporadas a los aparatos",
      why: "Las pilas y baterías, también las incorporadas, exigen registro de productor, adhesión a un sistema de gestión y etiquetado en cada país (Reglamento (UE) 2023/1542).",
      form: "Registro de pilas de cada país.",
      deadline: "Antes del primer envío a cada país.",
    }),
    textile: () => ({
      title: "Textiles y calzado: responsabilidad ampliada del productor",
      why: "Francia ya tiene un régimen de textiles con su propio identificador y otros países lo están implantando. Hay que revisar cada mercado.",
      deadline: "Antes del primer envío a cada país.",
    }),
    specialist: () => ({
      title: "Cosmética o alimentación: necesitas un especialista",
      why: "La cosmética exige persona responsable en la UE, notificación en el portal CPNP, informe de seguridad y etiquetado. La alimentación, registro sanitario, etiquetado alimentario y requisitos de cada país. Esta hoja de ruta no los cubre.",
      form: "Portal CPNP (cosmética) y registro sanitario del país (alimentación).",
      deadline: "Antes de fabricar o importar la primera partida.",
    }),
    gpsr: (c) => ({
      title: "Seguridad de producto (GPSR): etiquetado y datos en tu ficha online",
      why:
        c.input.supply === "own-eu"
          ? "Un fabricante establecido en la UE es él mismo el operador económico responsable. Debe figurar en el producto el tipo o lote, tu nombre, tu dirección postal y electrónica y las advertencias en el idioma del comprador."
          : c.input.supply === "import"
            ? "Con el fabricante fuera de la UE, el producto necesita un operador establecido en la Unión (importador o persona responsable) cuyos datos consten en el producto. Debe figurar el tipo o lote, el nombre y la dirección postal y electrónica del fabricante y del operador, y las advertencias en el idioma del comprador."
            : "Como distribuidor compruebas que el fabricante cumple y que su nombre, dirección y el tipo o lote constan en el producto. Si lo vendes con tu marca pasas a ser fabricante a efectos legales.",
      form: "Etiqueta del producto o del envase, y ficha de cada oferta online con los datos del art. 19 del Reglamento (UE) 2023/988: fabricante, dirección, identificación del producto, advertencias.",
      deadline: "Antes de la primera venta, en el idioma de cada país de destino.",
    }),
    "ce-electronics": () => ({
      title: "Marcado CE de aparatos eléctricos y electrónicos",
      why: "Según el producto se aplican baja tensión, compatibilidad electromagnética, equipos radioeléctricos y la directiva de sustancias peligrosas (RoHS). El fabricante hace la evaluación y firma la declaración UE de conformidad.",
      form: "Declaración UE de conformidad y expediente técnico.",
      deadline: "Antes de la primera venta.",
    }),
    eudr: () => ({
      title: "Reglamento antideforestación (EUDR): clasifica tu código aduanero",
      why: "Afecta a productos de madera, papel y cartón (capítulo 48), cuero, caucho, cacao, café, soja o aceite de palma, entre otros. El Reglamento (UE) 2025/2650 sacó los productos impresos del capítulo 49, pero mantiene el papel y el cartón del capítulo 48. Hay que clasificar el producto con su código HS para saber si estás dentro.",
      form: "Código HS del producto y, si entra, declaración de diligencia debida.",
      deadline: "30/12/2026 para grandes y medianos operadores y comerciantes; 30/06/2027 para micro y pequeñas empresas.",
    }),
  },
  later: {
    "later-vat-stock": () => ({
      title: "IVA en cada país donde Amazon guarde tu stock",
      text: "Con FBA paneuropeo, Amazon reparte el stock entre almacenes de varios países. Cada Estado con stock exige número de IVA y declaraciones propias. Hay que tenerlo antes de activar el programa.",
    }),
    "later-threshold": () => ({
      title: `El umbral de ${eur(DISTANCE_SALES_THRESHOLD)} deja de valerte`,
      text: "Con stock en más de un Estado, las ventas a consumidores de otros países llevan el IVA del país del cliente desde la primera venta, y la OSS pasa a ser imprescindible.",
    }),
    "later-transfers": (c) => ({
      title: "Cada traslado de stock se declara",
      text: `Llevar tu mercancía a un almacén de Amazon en otro país es una transferencia: se declara en origen (${c.home ? "en España, en el modelo 349" : "en la declaración recapitulativa de tu Estado"}) y como adquisición en destino.`,
    }),
    "later-packaging": () => ({
      title: "Envases, aparatos y pilas en cada país con stock",
      text: "Los registros de envases (LUCID en Alemania, el de cada país) y de aparatos o pilas son tuyos aunque Amazon almacene y envíe. Los marketplaces suelen comprobar que estás registrado.",
    }),
    "later-listing": () => ({
      title: "Fichas de producto y datos del vendedor",
      text: "Cada oferta debe llevar los datos del GPSR (art. 19). Amazon y otros marketplaces comunican tus ventas a la Hacienda de tu país (DAC7): lo que declares debe cuadrar.",
    }),
  },
  ui: {
    legends: {
      establishment: "¿Dónde está establecida tu empresa?",
      homeCountry: "¿En qué país de la UE?",
      product: "¿Qué vendes?",
      supply: "¿Quién fabrica el producto?",
      channels: "¿Cómo vas a vender?",
      targets: "¿A qué países vendes?",
      distance: "Ventas a consumidores de otros países de la UE (previstas, al año)",
      stock: "¿Dónde estará tu stock?",
      eudr: "¿Lleva madera, papel, cartón, cuero, caucho, cacao, café, soja o aceite de palma?",
    },
    multipleHint: "· puedes marcar varias",
    choose: "Indica dónde está establecida tu empresa y verás tu hoja de ruta.",
    resultTitle: (n) => `Tu hoja de ruta: ${n} ${n === 1 ? "paso" : "pasos"}`,
    resultIntro: "En orden: lo que hay que hacer antes de vender, antes del primer envío, cada periodo y lo que conviene vigilar.",
    why: "Por qué",
    form: "Formulario o registro",
    deadline: "Plazo",
    cost: "Coste de terceros",
    service: "Cómo te ayudamos",
    seeService: "Ver servicio",
    laterTitle: "Qué cambia si añades Amazon FBA paneuropeo más adelante",
    laterIntro: "Hoy no los has marcado. Si los activas después, esto se suma a tu hoja de ruta.",
    sourcesTitle: "Fuentes",
    sourcesIntro: (date) => `Consultadas el ${date}.`,
    scope: "Esta hoja de ruta cubre IVA transfronterizo, envases y residuos, y cumplimiento de producto. No cubre la constitución de la sociedad ni su contabilidad.",
    scopeDomestic: "No cubre alta de autónomo societario, cuota, pluriactividad, gastos de constitución, contabilidad ni Impuesto sobre Sociedades.",
    disclaimer: (v) => `Resultado orientativo con las reglas de la hoja de ruta (versión ${v}). No es un dictamen jurídico ni fiscal: confirma cada paso con un profesional antes de actuar. Los plazos y requisitos cambian; las fuentes enlazadas son las que mandan.`,
    print: "Guardar o imprimir en PDF",
    ics: "Añadir los plazos a mi calendario",
    icsFile: "hoja-de-ruta-lanzamiento.ics",
    icsNote: "Plazo de tu hoja de ruta de lanzamiento. Fecha orientativa: confírmala en el organismo correspondiente.",
    icsNoteUnconfirmed: "Fecha por confirmar: no hemos podido comprobarla en una fuente oficial. Verifícala en el organismo correspondiente antes de fiarte de ella.",
    icsNoteStart: "Fecha de inicio de aplicación de la norma, no un último día. Confírmala en el reglamento o en el organismo correspondiente.",
    toConfirm: "por confirmar",
    icsEmpty: "Con tus respuestas no hay plazos con fecha fija que añadir.",
    quoteCta: "Pedir presupuesto con estos datos",
    nextDeadlines: "Plazos con fecha",
    smeFlagNote: (d) => `Dato revisado periódicamente; próxima revisión: ${dmy(d)}.`,
    referral: {
      title: "¿Te falta el lado nacional de la empresa?",
      text: `Alta como autónomo societario, cuota, pluriactividad, gastos de constitución, contabilidad e Impuesto sobre Sociedades los lleva ${sister.name}, ${sister.description}.`,
      linkLabel: `Ver ${sister.name}`,
      newTab: "se abre en una pestaña nueva",
    },
    noSteps: "Con tus respuestas no sale ningún paso: revisa los países y los canales.",
  },
};
