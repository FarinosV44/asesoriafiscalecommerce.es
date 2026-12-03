/**
 * «¿Cuál es tu situación?» de la portada: cuatro perfiles de cliente de ECC (D-046) con lo que suele tocarles y las páginas
 * y herramientas que ya existen. Cada enlace apunta a una página del registro o a una herramienta; lo comprueba
 * tests/unit/home.test.ts. Orientación general, sin cifras propias: los criterios están en cada página enlazada.
 */
export type SituationTask = { title: string; detail: string; href: string };

export type Situation = {
  id: "ue" | "fuera-ue" | "amazon" | "marca";
  label: string;
  summary: string;
  headline: string;
  tasks: SituationTask[];
  toolSlugs: string[];
  /** Servicio que se marca en el presupuesto al venir desde aquí (catálogo del formulario). */
  quoteHref: string;
};

export const situations: readonly Situation[] = [
  {
    id: "ue",
    label: "Empresa de la UE",
    summary: "Vendes desde otro país de la Unión a clientes en España o en varios países.",
    headline: "Vendes a consumidores de otros países de la UE desde tu país de origen",
    tasks: [
      {
        title: "Umbral de 10.000 € y ventanilla única",
        detail: "Por encima del umbral, el IVA es el del país del cliente y se declara por la OSS.",
        href: "/servicios/oss-ioss/",
      },
      {
        title: "NIF-IVA en España si guardas stock aquí",
        detail: "Un almacén propio o de Amazon en España obliga a darse de alta en el IVA español.",
        href: "/paises/espana/",
      },
      {
        title: "Registro de envases en cada país de destino",
        detail: "España, Alemania o Francia piden registro de productor a quien pone envases en su mercado.",
        href: "/servicios/epr-registro-envases/",
      },
      {
        title: "349, ROI e Intrastat al mover mercancía",
        detail: "Los traslados de stock entre países se declaran aunque no haya venta.",
        href: "/servicios/intrastat-roi-vies/",
      },
    ],
    toolSlugs: ["evaluador-oss-ioss", "evaluador-obligaciones-ecommerce", "calculadora-iva-paises-ue"],
    quoteHref: "/presupuesto/?establecimiento=EU&servicios=vat,oss",
  },
  {
    id: "fuera-ue",
    label: "Empresa de fuera de la UE",
    summary: "Estás en Reino Unido, Estados Unidos, China, Suiza u otro país y vendes en Europa.",
    headline: "Tu empresa está fuera de la UE y quiere vender en España y en Europa",
    tasks: [
      {
        title: "Representante fiscal en España",
        detail: "Con obligaciones de IVA en España, la ley lo exige en general a las empresas de fuera de la UE.",
        href: "/servicios/representacion-fiscal/",
      },
      {
        title: "NIF español y alta en el IVA",
        detail: "Si importas y guardas stock en España, necesitas número de IVA antes de empezar a vender.",
        href: "/servicios/iva-internacional/",
      },
      {
        title: "Importación, EORI e IOSS",
        detail: "Para envíos de hasta 150 €, el IOSS cobra el IVA al vender. Fuera de la UE se necesita un intermediario.",
        href: "/servicios/importaciones-eori/",
      },
      {
        title: "Operador responsable para el GPSR",
        detail: "Un producto de consumo vendido en la UE necesita un operador económico establecido en la Unión.",
        href: "/servicios/gpsr-seguridad-productos/",
      },
    ],
    toolSlugs: ["evaluador-representante-fiscal", "evaluador-fiscalidad-internacional", "calculadora-costes-expansion"],
    quoteHref: "/presupuesto/?establecimiento=NON_EU&servicios=rep,vat",
  },
  {
    id: "amazon",
    label: "Vendedor de Amazon paneuropeo",
    summary: "Usas FBA o el programa paneuropeo y Amazon reparte tu stock por varios países.",
    headline: "Amazon guarda tu stock en varios países y cada uno tiene sus obligaciones",
    tasks: [
      {
        title: "NIF-IVA donde Amazon almacena",
        detail: "Con el programa paneuropeo, el stock puede estar en Alemania, Polonia, Chequia, Francia, Italia y España.",
        href: "/marketplaces/amazon-paneuropeo/",
      },
      {
        title: "Números EPR que pide Seller Central",
        detail: "Envases, aparatos eléctricos y pilas, con el registro LUCID de Alemania como el más habitual.",
        href: "/soluciones/registro-lucid-alemania/",
      },
      {
        title: "Declaraciones periódicas en cada país",
        detail: "IVA nacional donde hay stock, OSS para el resto y declaraciones de traslados.",
        href: "/servicios/iva-internacional/",
      },
      {
        title: "Cuenta suspendida o fondos retenidos",
        detail: "Plan de acción y reclamación cuando Amazon bloquea la cuenta o retiene pagos.",
        href: "/soluciones/cuenta-amazon-suspendida/",
      },
    ],
    toolSlugs: ["evaluador-amazon-fba", "evaluador-dac7", "calculadora-margen-marketplace"],
    quoteHref: "/presupuesto/?canales=amazon_paneu&servicios=vat,epr",
  },
  {
    id: "marca",
    label: "Marca con obligaciones de producto",
    summary: "Fabricas o importas productos con envases, electrónica, pilas o textil.",
    headline: "Tus productos tienen obligaciones propias en cada mercado",
    tasks: [
      {
        title: "Responsabilidad ampliada del productor",
        detail: "Registro de envases, de aparatos eléctricos, de pilas y, según el país, de textil.",
        href: "/servicios/epr-registro-envases/",
      },
      {
        title: "Representante autorizado EPR",
        detail: "Si no estás establecido en el país, algunos registros exigen un representante local.",
        href: "/servicios/representante-autorizado-epr/",
      },
      {
        title: "Seguridad de los productos (GPSR)",
        detail: "Información obligatoria, análisis de riesgos, operador responsable y retiradas.",
        href: "/servicios/gpsr-seguridad-productos/",
      },
      {
        title: "Etiquetado y marcado CE",
        detail: "Qué directivas aplican a tu producto y qué debe figurar en la etiqueta.",
        href: "/servicios/etiquetado-marcado-ce/",
      },
    ],
    toolSlugs: ["evaluador-epr-envases", "evaluador-gpsr", "evaluador-etiquetado-marcado-ce"],
    quoteHref: "/presupuesto/?servicios=epr,gpsr",
  },
];
