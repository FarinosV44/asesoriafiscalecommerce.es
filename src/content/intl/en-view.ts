/**
 * Resuelve lo que una página inglesa de países, marketplaces o soluciones enlaza (D-083): migas, páginas relacionadas, herramientas
 * y honorarios. Parte de lo que hereda de la página española y solo conserva lo que existe en inglés: nunca se enlaza a una página
 * española desde una inglesa. Las guías del blog no tienen versión inglesa y se omiten.
 */
import type { EnView } from "@/components/content/content-page";
import { pricesByEsSlug, type PriceItem } from "@/content/prices";
import { intlPages, intlPath } from "./index";
import { enByEsPath, enHubPath, enKindLabel, enPages, enPathOf, priceLabelEn, type EnContentPage, type EnKind } from "./en-content";
import { getEnPost, enPostPath } from "./en-blog";
import { toolEnForEsSlug, toolEnPath, toolsEn } from "./tools-en";

/**
 * Páginas de servicio inglesas por ruta española. Las tres con `esPath` (EPR, representación fiscal, GPSR) y la de abogados de
 * ecommerce, que es el equivalente real de «Abogados ecommerce». «IVA internacional» no se mapea a «VAT registration in Spain»: es otro servicio.
 */
const equivalentKey: Record<string, string> = { "/servicios/abogados-ecommerce/": "lawyer" };
const serviceByEsPath = (esPath: string) => intlPages.find((p) => p.locale === "en" && (p.esPath === esPath || p.key === equivalentKey[esPath]));

export function enPrices(p: Pick<EnContentPage, "esSlug">): PriceItem[] | null {
  const items = pricesByEsSlug[p.esSlug];
  if (!items) return null;
  return items.map((it) => ({ ...it, label: priceLabelEn[it.label] ?? it.label }));
}

export function enRelated(p: Pick<EnContentPage, "related">): EnView["related"] {
  const out: EnView["related"] = [];
  for (const esPath of p.related) {
    const svc = serviceByEsPath(esPath);
    if (svc) {
      out.push({ path: intlPath(svc), label: svc.navLabel, kind: "Services" });
      continue;
    }
    const sib = enByEsPath(esPath);
    if (sib) out.push({ path: enPathOf(sib), label: sib.navLabel, kind: enKindLabel[sib.kind as EnKind] });
  }
  return out;
}

/**
 * Páginas relacionadas de una guía inglesa, que ya declara rutas /en/… (D-098, D-057): servicios, países, marketplaces,
 * soluciones, herramientas y otras guías. Solo se conserva lo que existe; una ruta rota se omite y nunca se enlaza a una página
 * española desde una inglesa.
 */
export function enRelatedByPath(paths: string[]): EnView["related"] {
  const out: EnView["related"] = [];
  for (const path of paths) {
    const svc = intlPages.find((p) => p.locale === "en" && intlPath(p) === path);
    if (svc) {
      out.push({ path, label: svc.navLabel, kind: "Services" });
      continue;
    }
    const sib = enPages.find((p) => enPathOf(p) === path);
    if (sib) {
      out.push({ path, label: sib.navLabel, kind: enKindLabel[sib.kind as EnKind] });
      continue;
    }
    const tool = toolsEn.find((t) => toolEnPath(t) === path);
    if (tool) {
      out.push({ path, label: tool.name, kind: "Tools" });
      continue;
    }
    const post = getEnPost(path.replace(/^\/en\/blog\/([a-z0-9-]+)\/$/, "$1"));
    if (post && enPostPath(post) === path) out.push({ path, label: post.navLabel, kind: "Guides" });
  }
  return out;
}

export function enTools(p: Pick<EnContentPage, "tools">): EnView["tools"] {
  return p.tools.flatMap((s) => {
    const t = toolEnForEsSlug(s);
    return t ? [{ href: toolEnPath(t), name: t.name }] : [];
  });
}

export function resolveEnView(p: EnContentPage): EnView {
  const kind = p.kind as EnKind;
  return {
    crumbs: [
      { name: "Home", path: "/en/" },
      { name: enKindLabel[kind], path: enHubPath(kind) },
      { name: p.navLabel, path: enPathOf(p) },
    ],
    related: enRelated(p),
    tools: enTools(p),
    prices: enPrices(p),
    need: p.need,
  };
}
