import { hubPath, intlPages, intlPath, privacySlug } from "@/content/intl";
import { enHubPath, enKinds, enPages, enPagesOf, enPathOf, esHubPath, esPathOfEn } from "@/content/intl/en-content";
import { enStatic } from "@/content/intl/en-static";
import { esPairs } from "@/content/intl/blog-en";
import { EN_BLOG_HUB, enBlogPosts, enPostPath, ES_BLOG_HUB, esPostPath, isEnBlogLive } from "@/content/intl/en-blog";
import { articlesByDate } from "@/content/registry";
import { TOOLS_EN_HUB, toolEnPath, toolsEn } from "@/content/intl/tools-en";
import { intlLocales } from "@/content/intl/types";
import { legalKeys, legalPaths } from "@/content/legal/paths";
import type { LangLink } from "./lang-switch";

/** Equivalencias por ruta para el selector de idioma (solo páginas que existen de verdad). */
export function buildLangMap(): Record<string, Record<string, string>> {
  const map: Record<string, Record<string, string>> = {};
  const hubs = Object.fromEntries(intlLocales.map((l) => [l, hubPath(l)]));
  for (const l of intlLocales) map[hubPath(l)] = { ...hubs, es: "/" };
  const priv = Object.fromEntries(intlLocales.map((l) => [l, `/${l}/${privacySlug[l]}/`]));
  for (const l of intlLocales) map[`/${l}/${privacySlug[l]}/`] = { ...priv, es: "/privacidad/" };
  for (const p of intlPages) {
    const group = intlPages.filter((q) => q.key === p.key);
    const eq: Record<string, string> = Object.fromEntries(group.map((q) => [q.locale, intlPath(q)]));
    if (p.esPath) eq.es = p.esPath;
    map[intlPath(p)] = eq;
    if (p.esPath) map[p.esPath] = eq;
  }
  // Planes: solo existen en español e inglés; el resto de idiomas va a su portada.
  const plansEq = { ...hubs, en: "/en/plans/", es: "/planes/" };
  map["/planes/"] = plansEq;
  map["/en/plans/"] = plansEq;
  // Herramientas gratuitas: la española y la inglesa son equivalentes; el resto de idiomas no tiene herramientas y va a su portada.
  map[TOOLS_EN_HUB] = { ...hubs, en: TOOLS_EN_HUB, es: "/herramientas/" };
  map["/herramientas/"] = map[TOOLS_EN_HUB];
  for (const t of toolsEn) {
    const eq = { ...hubs, en: toolEnPath(t), es: `/herramientas/${t.esSlug}/` };
    map[toolEnPath(t)] = eq;
    map[`/herramientas/${t.esSlug}/`] = eq;
  }
  // Países, marketplaces y soluciones (D-083): español e inglés; el resto de idiomas va a su portada.
  for (const kind of enKinds) {
    if (!enPagesOf(kind).length) continue;
    const eq = { ...hubs, en: enHubPath(kind), es: esHubPath(kind) };
    map[enHubPath(kind)] = eq;
    map[esHubPath(kind)] = eq;
  }
  for (const p of enPages) {
    const eq = { ...hubs, en: enPathOf(p), es: esPathOfEn(p) };
    map[enPathOf(p)] = eq;
    map[esPathOfEn(p)] = eq;
  }
  // Blog (D-098): el índice y los artículos con gemelo van de uno a otro; un artículo inglés sin gemelo lleva al índice español, y uno
  // español sin gemelo, al índice inglés. Sin artículos ingleses no se mapea nada (el índice inglés no existe).
  if (isEnBlogLive()) {
    const hubEq = { ...hubs, en: EN_BLOG_HUB, es: ES_BLOG_HUB };
    map[EN_BLOG_HUB] = hubEq;
    map[ES_BLOG_HUB] = hubEq;
    for (const p of enBlogPosts()) {
      const esSlug = esPairs[p.slug];
      const eq = { ...hubs, en: enPostPath(p), es: esSlug ? esPostPath(esSlug) : ES_BLOG_HUB };
      map[enPostPath(p)] = eq;
      if (esSlug) map[esPostPath(esSlug)] = eq;
    }
    for (const a of articlesByDate()) if (!map[esPostPath(a.slug)]) map[esPostPath(a.slug)] = { ...hubs, es: esPostPath(a.slug), en: EN_BLOG_HUB };
  }
  // Quiénes somos, contacto y presupuesto (D-083): español e inglés; el resto de idiomas va a su portada.
  for (const p of enStatic) {
    const eq = { ...hubs, en: p.en, es: p.es };
    map[p.en] = eq;
    map[p.es] = eq;
  }
  // Condiciones y encargo de tratamiento: solo español e inglés; el resto de idiomas va a su portada.
  for (const key of legalKeys) {
    const eq = { ...hubs, ...legalPaths[key] };
    map[legalPaths[key].es] = eq;
    map[legalPaths[key].en] = eq;
  }
  return map;
}

export const langFallback: LangLink[] = [
  { code: "es", label: "Español", href: "/" },
  { code: "en", label: "English", href: "/en/" },
  { code: "fr", label: "Français", href: "/fr/" },
  { code: "de", label: "Deutsch", href: "/de/" },
  { code: "it", label: "Italiano", href: "/it/" },
  { code: "nl", label: "Nederlands", href: "/nl/" },
];
