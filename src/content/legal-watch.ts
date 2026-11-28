import type { ContentPage } from "./schema";
import { pending, S } from "./pages/review";

/**
 * Novedades normativas para vendedores online (registro portado de Mobility, «legal-watch»).
 * Cada entrada lleva su norma y su fecha de aplicación. `verified: false` se muestra en pantalla
 * como pendiente de verificación. La página entera queda en noindex hasta revisión.
 */
export type WatchItem = {
  id: string;
  date: string; // fecha de aplicación AAAA-MM-DD
  title: string;
  summary: string;
  affects: string;
  verified: boolean;
  source: { label: string; url: string };
  link?: string;
};

export const legalWatchReview: ContentPage["review"] = pending("UE y España");

export const legalWatch: WatchItem[] = [
  {
    id: "dac7",
    date: "2024-01-31",
    title: "Primeras declaraciones DAC7 de las plataformas",
    summary:
      "Amazon, Etsy, Wallapop y el resto de plataformas informan cada enero a Hacienda de lo que vendieron sus vendedores el año anterior. La primera declaración recogió las ventas de 2023.",
    affects: "Cualquier vendedor que supere 30 ventas o 2.000 € al año en una plataforma.",
    verified: true,
    source: S.dac7,
    link: "/blog/dac7-que-informa-amazon-a-hacienda/",
  },
  {
    id: "gpsr",
    date: "2024-12-13",
    title: "Se aplica el Reglamento de seguridad general de los productos (GPSR)",
    summary:
      "Cada producto vendido en la UE necesita un operador económico responsable establecido en la Unión, y la ficha online debe mostrar fabricante, responsable, identificación del producto y advertencias.",
    affects: "Tiendas y vendedores de marketplace de productos de consumo no alimentarios.",
    verified: true,
    source: S.gpsr,
    link: "/servicios/gpsr-seguridad-productos/",
  },
  {
    id: "eaa",
    date: "2025-06-28",
    title: "Accesibilidad obligatoria en el comercio electrónico",
    summary:
      "La Directiva europea de accesibilidad (en España, Ley 11/2023) exige que las tiendas online puedan usarse con lector de pantalla, teclado y otras ayudas técnicas. Las microempresas que prestan servicios quedan fuera.",
    affects: "Tiendas online con 10 o más trabajadores o más de 2 millones de euros de facturación.",
    verified: true,
    source: { label: "Directiva (UE) 2019/882 de accesibilidad (EUR-Lex)", url: "https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:32019L0882" },
    link: "/soluciones/adaptar-tienda-online-normativa/",
  },
  {
    id: "ppwr",
    date: "2026-08-12",
    title: "Empieza a aplicarse el Reglamento europeo de envases (PPWR)",
    summary:
      "Sustituye poco a poco a las normas nacionales de envases. Trae requisitos de reciclabilidad, límites al espacio vacío en los envíos de ecommerce y un etiquetado armonizado que llega por fases en los años siguientes.",
    affects: "Quien pone envases en el mercado de la UE, incluidas las cajas de envío.",
    verified: true,
    source: S.ppwr,
    link: "/servicios/epr-registro-envases/",
  },
  {
    id: "vida-2028",
    date: "2028-07-01",
    title: "IVA en la era digital (ViDA): registro único",
    summary:
      "La ventanilla única se amplía para que menos empresas tengan que darse de alta a efectos de IVA en otros países, también en algunos traslados de stock propio.",
    affects: "Vendedores con stock o ventas en varios países de la UE.",
    verified: false,
    source: { label: "Directiva (UE) 2025/516 (ViDA) (EUR-Lex)", url: "https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:32025L0516" },
    link: "/servicios/oss-ioss/",
  },
  {
    id: "vida-2030",
    date: "2030-07-01",
    title: "ViDA: factura electrónica en las operaciones intracomunitarias",
    summary:
      "Las facturas entre empresas de distintos países de la UE pasan a ser electrónicas y se comunican a la administración casi en tiempo real, en sustitución del actual modelo 349.",
    affects: "Empresas que venden o compran a otras empresas de la UE.",
    verified: false,
    source: { label: "Directiva (UE) 2025/516 (ViDA) (EUR-Lex)", url: "https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:32025L0516" },
    link: "/servicios/intrastat-roi-vies/",
  },
];
