import { pagesOf, pathOf } from "@/content/registry";
import { tools } from "@/content/tools";

export type NavItem = { label: string; href: string; hint?: string };
export type NavGroup = { title: string; items: NavItem[] };
export type NavMenu = { label: string; groups: NavGroup[]; feature?: { title: string; text: string; href: string; cta: string } };

const svc = Object.fromEntries(pagesOf("servicio").map((p) => [p.slug, { label: p.navLabel, href: pathOf(p) }]));
const pick = (...slugs: string[]) => slugs.map((s) => svc[s]).filter(Boolean) as NavItem[];

export function buildNav(): { menus: NavMenu[]; links: NavItem[] } {
  return {
    menus: [
      {
        label: "Servicios",
        groups: [
          { title: "Fiscalidad e IVA", items: pick("asesoria-fiscal-ecommerce", "iva-internacional", "oss-ioss", "intrastat-roi-vies", "representacion-fiscal", "importaciones-eori", "recuperacion-iva-extranjero") },
          { title: "Producto y medio ambiente", items: pick("epr-registro-envases", "representante-autorizado-epr", "raee-aparatos-electricos", "pilas-baterias", "epr-textil", "gpsr-seguridad-productos", "etiquetado-marcado-ce") },
          { title: "Jurídico", items: pick("abogados-ecommerce") },
        ],
        feature: {
          title: "¿No sabes por dónde empezar?",
          text: "Responde siete preguntas y obtén un mapa orientativo de tus obligaciones.",
          href: "/herramientas/evaluador-obligaciones-ecommerce/",
          cta: "Evaluar mis obligaciones",
        },
      },
      {
        label: "Países",
        groups: [{ title: "Mercados", items: pagesOf("pais").map((p) => ({ label: p.navLabel, href: pathOf(p) })) }],
      },
      {
        label: "Marketplaces",
        groups: [{ title: "Canales de venta", items: pagesOf("marketplace").map((p) => ({ label: p.navLabel, href: pathOf(p) })) }],
      },
      {
        label: "Soluciones",
        groups: [{ title: "Tengo un problema", items: pagesOf("solucion").map((p) => ({ label: p.navLabel, href: pathOf(p) })) }],
      },
      {
        label: "Herramientas",
        groups: [{ title: "Gratis y sin registro", items: tools.map((t) => ({ label: t.name, href: `/herramientas/${t.slug}/` })) }],
      },
    ],
    links: [{ label: "Tarifas", href: "/tarifas/" }, { label: "Blog", href: "/blog/" }, { label: "Quiénes somos", href: "/quienes-somos/" }],
  };
}
