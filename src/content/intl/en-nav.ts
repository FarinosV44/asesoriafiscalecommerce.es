/**
 * Navegación y pie de la versión inglesa (D-083): misma estructura que la española (src/components/layout/nav-model.ts) pero
 * solo con páginas que existen en inglés. Las secciones que todavía no tienen páginas en inglés (países, marketplaces,
 * soluciones, blog, quiénes somos, contacto, página de presupuesto, novedades normativas) viven en `enRegistry`: mientras
 * estén vacías o en `null`, el menú y el pie las omiten; en cuanto una unidad registre allí sus rutas /en/…, aparecen solas.
 * Nunca se enlaza a una página española desde un menú inglés.
 */
import { enAccountCopy } from "@/components/layout/account-copy";
import type { HeaderCopy } from "@/components/layout/site-header";
import type { NavItem, NavMenu } from "@/components/layout/nav-model";
import { EN_BLOG_HUB, isEnBlogNavVisible } from "./en-blog";
import { enPagesOf, enPathOf, type EnKind } from "./en-content";
import { enStaticByKey } from "./en-static";
import { intlByKey, intlPath } from "./index";
import { toolEnPath, toolsEn, TOOLS_EN_HUB } from "./tools-en";
import type { IntentKey } from "./types";

/** Registro de páginas inglesas que aún no existen. Quien cree una ruta /en/… la añade aquí (tests/unit/en-nav.test.ts vigila que sean rutas inglesas). */
export type EnRegistry = {
  countries: NavItem[];
  marketplaces: NavItem[];
  solutions: NavItem[];
  blog: NavItem | null;
  about: NavItem | null;
  contact: NavItem | null;
  /** Página propia de presupuesto; mientras no exista, el formulario de la portada inglesa (/en/#quote). */
  quote: string | null;
  regulatory: NavItem | null;
};

/** Páginas inglesas de países, marketplaces y soluciones (src/content/intl/en-content.ts): aparecen en menú y pie al existir. */
const enItems = (kind: EnKind): NavItem[] => enPagesOf(kind).map((p) => ({ label: p.navLabel, href: enPathOf(p) }));

export const enRegistry: EnRegistry = {
  countries: enItems("pais"),
  marketplaces: enItems("marketplace"),
  solutions: enItems("solucion"),
  // Blog inglés (D-098): aparece solo con artículos ingleses (`EN_BLOG_NAV_MIN`); sin ellos, ni enlace ni índice.
  blog: isEnBlogNavVisible() ? { label: "Blog", href: EN_BLOG_HUB } : null,
  about: { label: enStaticByKey("about").label, href: enStaticByKey("about").en },
  contact: { label: enStaticByKey("contact").label, href: enStaticByKey("contact").en },
  quote: enStaticByKey("quote").en,
  regulatory: null,
};

export const EN_PLANS_HREF = "/en/plans/";
export const EN_HOME_HREF = "/en/";

export const enQuoteHref = (r: EnRegistry = enRegistry) => r.quote ?? `${EN_HOME_HREF}#quote`;

const svc = (...keys: IntentKey[]): NavItem[] =>
  keys.flatMap((k) => {
    const p = intlByKey("en", k);
    return p ? [{ label: p.navLabel, href: intlPath(p) }] : [];
  });

const toolItems = (): NavItem[] => toolsEn.map((t) => ({ label: t.name, href: toolEnPath(t) }));

/** Herramienta que hace de «¿por dónde empiezo?» (la evaluación integral). */
const assessment = () => toolsEn.find((t) => t.withPlan);

export function buildEnNav(r: EnRegistry = enRegistry): { menus: NavMenu[]; links: NavItem[] } {
  const a = assessment();
  const menus: NavMenu[] = [
    {
      label: "Services",
      groups: [
        { title: "Tax and VAT", items: svc("vat", "fiscal-rep") },
        { title: "Product and environment", items: svc("epr-rep", "packaging", "gpsr") },
        { title: "Legal and marketplaces", items: svc("lawyer", "amazon") },
      ].filter((g) => g.items.length > 0),
      feature: a
        ? {
            title: "Not sure where to start?",
            text: "Answer seven questions and get a first map of your obligations in Spain and the EU.",
            href: toolEnPath(a),
            cta: "Assess my obligations",
          }
        : undefined,
    },
  ];
  if (r.countries.length) menus.push({ label: "Countries", groups: [{ title: "Markets", items: r.countries }] });
  if (r.marketplaces.length) menus.push({ label: "Marketplaces", groups: [{ title: "Sales channels", items: r.marketplaces }] });
  if (r.solutions.length) menus.push({ label: "Solutions", groups: [{ title: "I have a problem", items: r.solutions }] });
  menus.push({ label: "Tools", groups: [{ title: "Free, no sign-up", items: toolItems() }] });
  const links: NavItem[] = [{ label: "Plans", href: EN_PLANS_HREF }];
  if (r.blog) links.push(r.blog);
  if (r.about) links.push(r.about);
  return { menus, links };
}

export type EnFooterColumn = { title: string; items: NavItem[] };

export function buildEnFooter(r: EnRegistry = enRegistry): { columns: EnFooterColumn[]; legal: NavItem[] } {
  const services = svc("vat", "fiscal-rep", "epr-rep", "packaging", "gpsr", "lawyer", "amazon");
  const resources: NavItem[] = [
    ...toolItems(),
    { label: "All free tools", href: TOOLS_EN_HUB },
    ...(r.blog ? [r.blog] : []),
    ...(r.regulatory ? [r.regulatory] : []),
  ];
  const columns: EnFooterColumn[] = [{ title: "Services", items: services }];
  if (r.countries.length) columns.push({ title: "Countries", items: r.countries });
  if (r.marketplaces.length) columns.push({ title: "Marketplaces", items: r.marketplaces });
  columns.push({ title: "Tools and resources", items: resources });
  const legal: NavItem[] = [{ label: "Plans", href: EN_PLANS_HREF }];
  if (r.about) legal.push(r.about);
  if (r.contact) legal.push(r.contact);
  return { columns, legal };
}

/** Textos y destinos de la cabecera inglesa (tipo HeaderCopy de site-header.tsx). */
export const enHeaderCopy: HeaderCopy = {
  homeHref: EN_HOME_HREF,
  homeLabel: "European Commerce Compliance, home",
  navLabel: "Main",
  mobileNavLabel: "Mobile menu",
  openMenu: "Open menu",
  closeMenu: "Close menu",
  langLabel: "Language",
  langCurrent: "EN",
  login: "Log in",
  loginHref: "/acceso/",
  signup: "Create a free account",
  signupHref: "/registro/",
  quote: "Request a quote",
  quoteHref: enQuoteHref(),
  call: "Call",
  account: enAccountCopy,
};
