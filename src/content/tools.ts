import { S } from "./pages/review";
import { sisterLive } from "@/lib/sister";
import { ROADMAP_SOURCES } from "@/rules/roadmap";
import { roadmapEs } from "./roadmap-es";
import { viesEs } from "./vies-es";

export type ToolKind = "integral" | "oss" | "epr" | "gpsr" | "audit" | "fiscal" | "amazon" | "expansion" | "calendar" | "vat" | "dac7" | "fiscal-rep" | "margin" | "labelling" | "roadmap" | "vies";

export type Tool = {
  slug: string;
  kind: ToolKind;
  name: string;
  metaTitle: string;
  metaDescription: string;
  h1: string;
  intro: string;
  minutes: number;
  /** Pasos del formulario que muestra la herramienta. */
  steps: ("establishment" | "markets" | "stock" | "channels" | "volume" | "products" | "brand" | "amazon")[];
  faqs: { q: string; a: string }[];
  sources: { label: string; url: string }[];
};

export const tools: Tool[] = [
  {
    slug: "evaluador-obligaciones-ecommerce",
    kind: "integral",
    name: "Evaluador de obligaciones ecommerce",
    metaTitle: "Evaluador gratuito de obligaciones para tiendas online",
    metaDescription:
      "Responde unas preguntas sobre tu empresa, mercados, canales y productos y obtén un mapa orientativo de obligaciones de IVA, EPR, GPSR y normativa de consumo.",
    h1: "Evaluador de obligaciones para vender online en España y Europa",
    intro:
      "Siete preguntas sobre dónde estás, dónde vendes y qué vendes. Al final tienes un mapa de obligaciones fiscales, medioambientales, de producto y jurídicas, separadas por grado de certeza.",
    minutes: 4,
    steps: ["establishment", "markets", "stock", "channels", "volume", "products", "brand"],
    faqs: [
      {
        q: "¿El resultado es un informe jurídico?",
        a: "No. Es una orientación automática basada en reglas generales. Sirve para saber qué preguntar y qué revisar; el análisis definitivo lo hace un profesional con tus datos.",
      },
      {
        q: "¿Guardáis mis respuestas?",
        a: "No, salvo que decidas enviarlas con una solicitud de presupuesto. Las respuestas se quedan en tu navegador.",
      },
    ],
    sources: [S.ivaDirective, S.rdEnvases, S.gpsr, S.ppwr],
  },
  {
    slug: "evaluador-oss-ioss",
    kind: "oss",
    name: "Evaluador OSS e IOSS",
    metaTitle: "¿Debo darme de alta en la OSS? Evaluador gratuito OSS/IOSS",
    metaDescription:
      "Comprueba en dos minutos si superas el umbral de 10.000 € de ventas a distancia en la UE, si te conviene la OSS o el IOSS y qué ventas quedan fuera.",
    h1: "¿Tengo que darme de alta en la OSS o en el IOSS?",
    intro:
      "Comprueba si tus ventas a consumidores de otros países de la UE superan el umbral, si tienes ventas que la ventanilla única no cubre y si te sirve el IOSS para importaciones.",
    minutes: 2,
    steps: ["establishment", "markets", "stock", "volume"],
    faqs: [
      {
        q: "¿Qué ventas cuentan para el umbral de 10.000 €?",
        a: "Las ventas a distancia intracomunitarias de bienes a consumidores y los servicios de telecomunicaciones, radiodifusión y electrónicos a consumidores de otros Estados.",
      },
      {
        q: "¿Las ventas de Amazon desde su almacén en mi país cuentan?",
        a: "Si el cliente está en otro país de la UE y el bien sale desde tu país, sí son ventas a distancia. Si el almacén está en el país del cliente, es una venta local.",
      },
    ],
    sources: [S.ivaDirective, S.ossPortal, S.aeatOss],
  },
  {
    slug: "evaluador-epr-envases",
    kind: "epr",
    name: "Evaluador EPR y registro de envases",
    metaTitle: "Evaluador EPR: registro de envases, LUCID e IDU por país",
    metaDescription:
      "Descubre qué registros de envases y de responsabilidad ampliada del productor necesitas en España, Alemania, Francia y otros países donde vendes online.",
    h1: "¿Qué registros de envases y EPR necesito para vender online?",
    intro:
      "Indica dónde vendes y qué tipo de productos. Te decimos qué registros de envases, aparatos eléctricos, pilas o textiles te corresponden en cada país.",
    minutes: 2,
    steps: ["establishment", "markets", "products"],
    faqs: [
      {
        q: "¿Hay un registro europeo único de envases?",
        a: "No. Cada Estado tiene su propio registro y su sistema colectivo. El reglamento europeo armoniza reglas, pero el registro sigue siendo nacional.",
      },
      {
        q: "¿Las cajas de envío cuentan como envase?",
        a: "Sí. Los envases de transporte que llegan al consumidor final entran en la EPR de envases.",
      },
    ],
    sources: [S.rdEnvases, S.lucid, S.ademe, S.ppwr],
  },
  {
    slug: "evaluador-gpsr",
    kind: "gpsr",
    name: "Evaluador GPSR",
    metaTitle: "Evaluador GPSR: ¿cumplen tus productos el nuevo reglamento?",
    metaDescription:
      "Comprueba qué exige el Reglamento (UE) 2023/988 a tus productos y fichas: operador económico responsable, información obligatoria y normativa sectorial.",
    h1: "¿Cumplen tus productos el Reglamento general de seguridad (GPSR)?",
    intro:
      "Tres preguntas sobre dónde vendes, qué vendes y quién fabrica. Te decimos qué debe figurar en tus fichas y si tus productos tienen normativa específica.",
    minutes: 2,
    steps: ["markets", "products", "brand"],
    faqs: [
      {
        q: "¿Desde cuándo se aplica el GPSR?",
        a: "Desde el 13 de diciembre de 2024.",
      },
      {
        q: "¿Afecta a productos de segunda mano?",
        a: "Sí, con matices, salvo antigüedades o productos que se venden expresamente para reparar.",
      },
    ],
    sources: [S.gpsr, S.surveillance],
  },
  {
    slug: "auditoria-juridica-tienda-online",
    kind: "audit",
    name: "Auditoría jurídica básica de tienda online",
    metaTitle: "Auditoría legal gratuita de tu tienda online en 10 preguntas",
    metaDescription:
      "Diez preguntas para comprobar si tu tienda online cumple la LSSI, la normativa de consumidores, el RGPD, cookies y el GPSR. Resultado inmediato y sin registro.",
    h1: "Auditoría jurídica básica de tu tienda online",
    intro:
      "Diez preguntas con respuesta sí, no o no lo sé. El resultado te dice qué puntos tienes cubiertos y cuáles conviene revisar antes de que lo haga un cliente o una autoridad.",
    minutes: 3,
    steps: [],
    faqs: [
      {
        q: "¿Sustituye a una auditoría completa?",
        a: "No. Revisa los puntos más frecuentes. Una auditoría completa analiza tus textos, tu proceso de compra y tus herramientas.",
      },
      {
        q: "¿Sirve para tiendas fuera de España?",
        a: "Las preguntas siguen la normativa española, que en buena parte traspone directivas europeas. Para otros países hay que revisar las particularidades locales.",
      },
    ],
    sources: [S.lssi, S.trlgdcu, S.rgpd, S.gpsr],
  },
  {
    slug: "evaluador-fiscalidad-internacional",
    kind: "fiscal",
    name: "Evaluador de fiscalidad internacional",
    metaTitle: "Evaluador de IVA internacional para vender online en Europa",
    metaDescription:
      "Descubre en qué países necesitas número de IVA, si te corresponde la OSS o el IOSS y qué declaraciones tendrás al vender online fuera de España. Gratis.",
    h1: "¿Dónde tengo que registrarme y declarar IVA si vendo fuera de España?",
    intro:
      "Cinco preguntas sobre tu empresa, tus mercados, tu stock y tus canales. Te decimos qué registros de IVA, regímenes especiales y declaraciones te corresponden en cada país.",
    minutes: 3,
    steps: ["establishment", "markets", "stock", "channels", "volume"],
    faqs: [
      {
        q: "¿Tener stock en otro país obliga siempre a registrarse allí?",
        a: "Como regla general, sí: las ventas desde ese almacén son ventas interiores de ese país y la ventanilla única no las cubre.",
      },
      {
        q: "¿Y si vendo a empresas y no a consumidores?",
        a: "Las ventas B2B intracomunitarias suelen ir con inversión del sujeto pasivo. La herramienta se centra en la venta a consumidores, que es donde aparecen los registros.",
      },
    ],
    sources: [S.ivaDirective, S.liva, S.ossPortal, S.dac7],
  },
  {
    slug: "evaluador-amazon-fba",
    kind: "amazon",
    name: "Evaluador de obligaciones Amazon FBA",
    metaTitle: "Evaluador Amazon FBA: IVA, EPR y GPSR según tu programa",
    metaDescription:
      "Comprueba qué obligaciones de IVA, envases y seguridad de producto tienes según uses FBA local, la Red Europea de Logística o Pan-European FBA.",
    h1: "¿Qué obligaciones tengo como vendedor de Amazon FBA?",
    intro:
      "Tu programa logístico en Amazon decide dónde está tu stock, y eso decide dónde pagas IVA. Indica cómo trabajas con Amazon y qué vendes; te damos el mapa de obligaciones.",
    minutes: 3,
    steps: ["establishment", "amazon", "markets", "products", "brand"],
    faqs: [
      {
        q: "¿Qué diferencia hay entre EFN y Pan-European FBA?",
        a: "Con la Red Europea de Logística tu stock se queda en un país y Amazon envía desde allí a otros mercados. Con Pan-European, Amazon reparte el stock entre almacenes de varios países, y eso obliga a registrarte en ellos.",
      },
      {
        q: "¿Amazon me da de alta en el IVA de otros países?",
        a: "Ofrece servicios de terceros para hacerlo, pero la obligación y la responsabilidad son tuyas.",
      },
    ],
    sources: [S.ivaDirective, S.amazonVat, S.lucid, S.gpsr],
  },
  {
    slug: "calculadora-costes-expansion",
    kind: "expansion",
    name: "Calculadora de costes de expansión internacional",
    metaTitle: "Calculadora de expansión ecommerce: trámites por país al año",
    metaDescription:
      "Calcula cuántas altas, declaraciones de IVA y de envases tendrás cada año al vender o almacenar en otros países de Europa. Sin registro.",
    h1: "¿Cuántos trámites supone vender en otros países?",
    intro:
      "Elige los países donde quieres vender y dónde tendrás stock. Te calculamos las altas iniciales y las declaraciones de cada año, país por país, para que sepas qué supone crecer antes de hacerlo.",
    minutes: 2,
    steps: ["establishment", "markets", "stock", "volume", "products"],
    faqs: [
      {
        q: "¿Por qué no aparecen importes?",
        a: "Cada país y volumen cambia el coste. Te enviamos un presupuesto cerrado con estos mismos datos; pídelo desde el resultado sin repetir nada.",
      },
      {
        q: "¿Incluye el IVA que tendré que pagar?",
        a: "No. Calcula los trámites de cumplimiento, no el impuesto, que depende de tus ventas en cada país.",
      },
    ],
    sources: [S.ivaDirective, S.rdEnvases, S.lucid],
  },
  {
    slug: "calendario-fiscal-ecommerce",
    kind: "calendar",
    name: "Calendario de OSS, IOSS, 349 e Intrastat",
    metaTitle: "Calendario de OSS, IOSS, 349 e Intrastat para vender en la UE",
    metaDescription:
      "Plazos del modelo 369 (OSS e IOSS), del 349 y de Intrastat según cómo vendes a otros países de la UE. Descárgalos en Google Calendar, Outlook o iPhone.",
    h1: "Calendario fiscal de la venta online internacional: OSS, IOSS, 349 e Intrastat",
    intro:
      "Marca qué obligaciones internacionales te aplican y te sale cada plazo del año con su modelo. Los españoles se trasladan si caen en fin de semana o festivo; los de la OSS y el IOSS, no. Lo descargas en tu calendario con un clic.",
    minutes: 1,
    steps: [],
    faqs: [
      {
        q: "¿Por qué no salen el 303, el 130 ni la renta?",
        // D-044 y revisión final H3: el despacho hermano solo se nombra con la derivación encendida (src/lib/sister.ts).
        a: `Porque son plazos nacionales: dependen de tu actividad en España, no de vender fuera. Este calendario se centra en lo que trae vender a otros países. ${sisterLive ? "Los plazos nacionales están en el calendario fiscal de Asesoría Fiscal Digital, despacho del mismo grupo especializado en autónomos en España: asesoriafiscaldigital.es/calendario-fiscal/. " : "Los plazos nacionales no se calculan aquí. "}Si tu empresa está fuera de España y tiene NIF de IVA español, marca esa opción y te salen el 303 y el 390.`,
      },
      {
        q: "¿Sirve para cualquier empresa?",
        a: "Para régimen general y ejercicio natural, que es lo habitual en tiendas online. Si facturas más de 6 millones o estás en el SII, el IVA es mensual y el calendario cambia.",
      },
      {
        q: "¿Incluye los festivos de mi comunidad?",
        a: "No. Traslada los plazos españoles que acaban en sábado, domingo o festivo nacional; si en tu comunidad es festivo, pueden acabar un día después. Los de la OSS y el IOSS (modelo 369) no se trasladan nunca: si el último día es domingo, ese domingo es el plazo.",
      },
      {
        q: "¿Se actualiza en mi calendario si cambia algo?",
        a: "No. El archivo es una copia. Si cambias de situación o empieza un año nuevo, vuelve a generarlo.",
      },
    ],
    sources: [
      { label: "Agencia Tributaria, calendario del contribuyente", url: "https://sede.agenciatributaria.gob.es/Sede/calendario-contribuyente.html" },
      S.aeatOss,
      { label: "INE, estadística Intrastat", url: "https://www.ine.es/" },
    ],
  },
  {
    slug: "calculadora-iva-paises-ue",
    kind: "vat",
    name: "Calculadora de IVA por país de la UE",
    metaTitle: "Tipos de IVA en la UE: calculadora por país para ventas con OSS",
    metaDescription:
      "Calcula el IVA de una venta en cualquier país de la UE y compara cuánto te queda neto si cobras el mismo precio en todos. Tipos generales de los 27.",
    h1: "Tipos de IVA de los 27 países de la UE y cuánto te queda en cada uno",
    intro:
      "Escribe un precio, elige el país del comprador y verás el IVA y el neto. Debajo, la comparación con los 27 países para el mismo precio final.",
    minutes: 1,
    steps: [],
    faqs: [
      {
        q: "¿Qué tipo de IVA tengo que cobrar a un cliente de Francia?",
        a: "Si tus ventas a consumidores de otros países de la UE no pasan de 10.000 € al año, el IVA español. Si pasan, el francés, y lo declaras por la OSS.",
      },
      {
        q: "¿Por qué no salen los tipos reducidos?",
        a: "Porque dependen del producto y cada país los aplica a cosas distintas. Si vendes libros, alimentación o productos infantiles, revisa el tipo concreto.",
      },
    ],
    sources: [{ label: "Comisión Europea, base de datos TEDB de tipos de IVA", url: "https://ec.europa.eu/taxation_customs/tedb/" }, S.ivaDirective, S.ossPortal],
  },
  {
    slug: "evaluador-dac7",
    kind: "dac7",
    name: "Evaluador DAC7 para vendedores en plataformas",
    metaTitle: "¿Informa Amazon, Etsy o eBay de mis ventas? Evaluador DAC7",
    metaDescription:
      "Comprueba si el marketplace donde vendes comunicará tus datos e ingresos a Hacienda por la DAC7: umbral de 30 ventas y 2.000 €, excepciones y qué revisar.",
    h1: "¿Comunicará la plataforma mis ventas a Hacienda?",
    intro: "Cuatro datos y sabrás si Amazon, Etsy, eBay, Wallapop o cualquier marketplace tiene que informar de ti por la DAC7, y qué conviene revisar antes de que llegue esa información.",
    minutes: 1,
    steps: [],
    faqs: [
      { q: "¿El umbral de 30 ventas es por plataforma?", a: "Sí. Cada plataforma lo cuenta con sus propios datos. Si vendes en tres, cada una decide por separado." },
      { q: "¿Que no me comuniquen significa que no tengo que declarar?", a: "No. La DAC7 solo regula lo que informa la plataforma. Tus obligaciones fiscales dependen de si vendes con habitualidad." },
    ],
    sources: [S.dac7, S.lgt],
  },
  {
    slug: "evaluador-representante-fiscal",
    kind: "fiscal-rep",
    name: "Evaluador de representante fiscal",
    metaTitle: "¿Necesito representante fiscal para el IVA? Evaluador gratis",
    metaDescription:
      "Comprueba si tu empresa necesita representante fiscal para registrarse a efectos de IVA en España u otros países de la UE, según dónde está establecida.",
    h1: "¿Necesito representante fiscal para registrarme en el IVA?",
    intro: "Depende de dónde esté establecida tu empresa y de en qué países te registras. Marca las dos cosas y verás la regla general y las excepciones que hay que revisar.",
    minutes: 1,
    steps: [],
    faqs: [
      { q: "¿Una empresa española necesita representante fiscal en Alemania?", a: "Por regla general no. Se registra directamente, aunque en la práctica conviene un asesor local que presente las declaraciones." },
      { q: "¿Y una empresa china que vende en Amazon.es?", a: "Sí. Las empresas establecidas fuera de la UE y sin acuerdo de asistencia mutua tienen que nombrar representante fiscal en España." },
    ],
    sources: [S.ivaDirective, S.liva],
  },
  {
    slug: "calculadora-margen-marketplace",
    kind: "margin",
    name: "Calculadora de margen en Amazon, Shopify y marketplaces",
    metaTitle: "Calculadora de margen para Amazon y Shopify con IVA",
    metaDescription:
      "Calcula el beneficio real por unidad en Amazon, Shopify u otro marketplace: IVA del país, comisión editable, tarifas fijas, envío y publicidad.",
    h1: "Calculadora de margen por unidad en marketplaces",
    intro: "Pon tu precio, el coste y las comisiones que te cobran. Verás cuánto te queda de verdad después del IVA del país del comprador.",
    minutes: 1,
    steps: [],
    faqs: [
      { q: "¿Amazon calcula la comisión con o sin IVA?", a: "La tarifa por referencia de Amazon se calcula sobre el precio total que paga el cliente, IVA incluido. Por eso la opción viene marcada así." },
      { q: "¿Por qué el IVA cambia según el país?", a: "Si superas los 10.000 € de ventas a consumidores de otros países de la UE, cobras el IVA del país del comprador y te queda menos neto." },
    ],
    sources: [S.amazonPricing, { label: "Comisión Europea, base de datos TEDB de tipos de IVA", url: "https://ec.europa.eu/taxation_customs/tedb/" }],
  },
  {
    slug: "evaluador-etiquetado-marcado-ce",
    kind: "labelling",
    name: "Evaluador de etiquetado y marcado CE",
    metaTitle: "¿Mi producto necesita marcado CE? Evaluador de etiquetado",
    metaDescription:
      "Comprueba qué normas de marcado CE y etiquetado se aplican a tu producto según lo que es y si lo fabricas, importas o revendes. Con fuentes oficiales.",
    h1: "¿Qué marcado y etiquetado necesita mi producto?",
    intro: "Elige qué es tu producto y qué papel tienes. Verás las directivas y reglamentos que se le aplican, si lleva marcado CE y qué te toca como fabricante, importador o distribuidor.",
    minutes: 2,
    steps: [],
    faqs: [
      { q: "¿El marcado CE lo pone cualquiera?", a: "Lo pone el fabricante después de evaluar la conformidad. Poner el marcado sin haberlo hecho es una infracción." },
      { q: "¿Los textiles llevan marcado CE?", a: "No. Llevan etiqueta de composición. Pero tienen que ser seguros y cumplir el GPSR como cualquier producto." },
    ],
    sources: [S.gpsr, S.surveillance, { label: "Real Decreto 1468/1988 sobre etiquetado de productos industriales (BOE)", url: "https://www.boe.es/buscar/act.php?id=BOE-A-1988-29001" }],
  },
  {
    slug: "hoja-ruta-vender-europa",
    kind: "roadmap",
    name: "Hoja de ruta para vender online en Europa desde España",
    metaTitle: "Hoja de ruta para vender online en Europa desde España",
    metaDescription:
      "Pasos ordenados para vender online en la UE: IVA, OSS, ROI, envases (LUCID) y GPSR, con formulario, plazo y costes de terceros cuando están confirmados. Gratis.",
    h1: "Hoja de ruta para vender online en Europa desde España",
    intro:
      "Dinos dónde está tu empresa, qué vendes, cómo y a qué países. Te damos los pasos en orden, con el porqué, el formulario o registro oficial, el plazo y el coste de terceros cuando está comprobado, y qué cambia si añades Amazon más adelante.",
    minutes: 3,
    steps: [],
    faqs: [
      {
        q: "¿Sirve si mi empresa está fuera de España?",
        a: "Sí. Elige «Fuera de la UE» u «Otro país de la UE» y marca España como destino o como lugar del stock. Los formularios concretos son los españoles; para otro Estado el fondo es el mismo, pero los modelos y los plazos los fija ese país.",
      },
      {
        q: "¿Qué no cubre?",
        a: "No cubre la constitución de la sociedad, la contabilidad, el alta como autónomo societario ni el Impuesto sobre Sociedades. Tampoco la cosmética ni la alimentación, que necesitan un especialista.",
      },
      {
        q: "¿Se guardan mis respuestas?",
        a: "No. Todo se calcula en tu navegador. Si pides presupuesto desde el resultado, el formulario recibe tus datos sin que los repitas.",
      },
      {
        q: "¿Los plazos y las normas son definitivos?",
        a: "Son orientativos. Hay normas aún sin publicar o sin aprobar, y están marcadas como tales en cada paso. Confirma cada plazo en el organismo que corresponda antes de actuar.",
      },
    ],
    sources: (Object.keys(ROADMAP_SOURCES) as (keyof typeof ROADMAP_SOURCES)[]).map((id) => ({ label: roadmapEs.sources[id], url: ROADMAP_SOURCES[id] })),
  },
  {
    slug: "comprobar-nif-iva-vies",
    kind: "vies",
    name: "Comprobar NIF-IVA en el VIES",
    metaTitle: "Comprobar NIF-IVA en el VIES: ¿está activo el número?",
    metaDescription:
      "Comprueba gratis si un número de IVA intracomunitario está activo en el VIES de la Comisión Europea y qué mirar en el ROI si un NIF español sale no válido.",
    h1: "Comprobar un número de IVA en el VIES",
    intro:
      "Elige el país, escribe el número de IVA y lo consultamos en el VIES, el sistema oficial de la Comisión Europea. Verás si está activo, y el nombre y la dirección cuando el país los facilita. Útil antes de facturar sin IVA a una empresa de otro país o para saber si la tuya ya consta.",
    minutes: 1,
    steps: [],
    faqs: [
      {
        q: "¿Qué significa «no válido» en el VIES?",
        a: "Que el VIES no tiene ese número como activo en ese momento. Puede estar mal escrito, que la empresa no esté dada de alta para operar con IVA intracomunitario o que el alta aún se esté tramitando. No dice por qué.",
      },
      {
        q: "¿Por qué mi NIF español sale no válido si tengo la empresa de alta?",
        a: "Para constar en el VIES hace falta estar en el Registro de Operadores Intracomunitarios (ROI), no basta con el NIF ni con el alta en el IVA. La Agencia Tributaria tiene un plazo máximo de tres meses para resolver el alta; si no contesta, puede considerarse denegada.",
      },
      {
        q: "¿Qué pasa si sale «servicio no disponible»?",
        a: "Que el VIES o el país consultado no ha podido responder. No quiere decir que el número sea inválido. Vuelve a intentarlo más tarde: los países ceden sus datos con horarios y caídas propios.",
      },
      {
        q: "¿Guardáis los números que compruebo?",
        a: "No. El número va solo al VIES de la Comisión Europea a través de nuestro servidor, no lo guardamos ni lo registramos. Si entras en el área privada, puedes guardar tus propios números para vigilarlos.",
      },
    ],
    sources: [
      { label: "Comisión Europea, comprobación de números de IVA (VIES)", url: "https://ec.europa.eu/taxation_customs/vies/" },
      { label: "Agencia Tributaria, guía del modelo 036: Registro de operadores intracomunitarios", url: viesEs.roi.sourceHref },
      S.ivaDirective,
    ],
  },
];

export const getTool = (slug: string) => tools.find((t) => t.slug === slug);
