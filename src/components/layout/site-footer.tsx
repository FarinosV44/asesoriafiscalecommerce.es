import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Icon } from "@/components/ui/icon";
import { buildEnFooter, enRegistry } from "@/content/intl/en-nav";
import { legalFooterLinks } from "@/content/legal/visibility";
import { pagesOf, pathOf } from "@/content/registry";
import { site } from "@/content/site";
import { tools } from "@/content/tools";

const col = (title: string, items: { label: string; href: string }[]) => ({ title, items });

/** Dirección partida en «@» para que pueda saltar de línea en pantallas estrechas. */
const [emailLocal, emailDomain] = site.email.split("@");

type FooterLink = { label: string; href: string; lang?: string };
type FooterModel = {
  cols: { title: string; items: { label: string; href: string }[] }[];
  tagline: string;
  served: string;
  backing: React.ReactNode;
  /** Franja inferior: enlaces propios (antes de los documentos legales publicados) y de idioma. */
  legalLead: FooterLink[];
  legalTail: FooterLink[];
  languages: FooterLink[];
};

const gridCols: Record<number, string> = { 1: "lg:grid-cols-1", 2: "lg:grid-cols-2", 3: "lg:grid-cols-3", 4: "lg:grid-cols-4" };

function esModel(): FooterModel {
  return {
    cols: [
      col("Servicios", pagesOf("servicio").map((p) => ({ label: p.navLabel, href: pathOf(p) }))),
      col("Países", pagesOf("pais").map((p) => ({ label: p.navLabel, href: pathOf(p) }))),
      col("Marketplaces", pagesOf("marketplace").map((p) => ({ label: p.navLabel, href: pathOf(p) }))),
      col("Herramientas", [
        ...tools.map((t) => ({ label: t.name, href: `/herramientas/${t.slug}/` })),
        { label: "Insertar en tu web", href: "/herramientas/integrar/" },
        { label: "Blog", href: "/blog/" },
        { label: "Novedades normativas", href: "/novedades-normativas/" },
      ]),
    ],
    tagline: "Fiscalidad, EPR, cumplimiento de productos y servicios jurídicos para empresas que venden online en España y Europa.",
    served: "Te atendemos en español, inglés, francés, italiano, alemán y neerlandés.",
    backing: (
      <>
        Respaldo jurídico de{" "}
        <a href={site.legalBackingUrl} className="text-cream-50 underline underline-offset-2 hover:no-underline">
          {site.legalBacking}, abogados en Valencia
        </a>
        . Desarrollo tecnológico de {site.techPartner}.
      </>
    ),
    legalLead: [
      { label: "Aviso legal", href: "/aviso-legal/" },
      { label: "Privacidad", href: "/privacidad/" },
      { label: "Cookies", href: "/cookies/" },
    ],
    legalTail: [
      { label: "Tarifas", href: "/tarifas/" },
      { label: "Quiénes somos", href: "/quienes-somos/" },
      { label: "Contacto", href: "/contacto/" },
    ],
    languages: [
      { label: "English", href: "/en/", lang: "en" },
      { label: "Français", href: "/fr/", lang: "fr" },
      { label: "Deutsch", href: "/de/", lang: "de" },
      { label: "Italiano", href: "/it/", lang: "it" },
      { label: "Nederlands", href: "/nl/", lang: "nl" },
    ],
  };
}

/** Pie de la versión inglesa (D-083): mismas columnas que el español, solo con páginas que existen en inglés. */
function enModel(): FooterModel {
  const { columns, legal } = buildEnFooter(enRegistry);
  return {
    cols: columns,
    tagline: "Tax, EPR, product compliance and legal services for companies selling online in Spain and across Europe.",
    served: "We work in Spanish, English, French, Italian, German and Dutch.",
    backing: (
      <>
        Legal backing from{" "}
        <a href={site.legalBackingUrl} className="text-cream-50 underline underline-offset-2 hover:no-underline">
          {site.legalBacking}, a law firm in Valencia
        </a>
        . Technology development by {site.techPartner}.
      </>
    ),
    legalLead: [
      { label: "Privacy notice", href: "/en/privacy-notice/" },
      // El aviso legal solo existe en español (datos del prestador); se enlaza con su idioma indicado.
      { label: "Legal notice (Spanish)", href: "/aviso-legal/", lang: "es" },
    ],
    legalTail: legal,
    languages: [
      { label: "Español", href: "/", lang: "es" },
      { label: "Français", href: "/fr/", lang: "fr" },
      { label: "Deutsch", href: "/de/", lang: "de" },
      { label: "Italiano", href: "/it/", lang: "it" },
      { label: "Nederlands", href: "/nl/", lang: "nl" },
    ],
  };
}

const legalLink = (l: FooterLink) => (
  <li key={l.href}>
    {l.lang ? (
      <a href={l.href} hrefLang={l.lang} lang={l.lang} className="hover:underline">
        {l.label}
      </a>
    ) : (
      <Link href={l.href} className="hover:underline">
        {l.label}
      </Link>
    )}
  </li>
);

export function SiteFooter({ locale = "es" }: { locale?: "es" | "en" }) {
  const m = locale === "en" ? enModel() : esModel();
  const cols = m.cols;
  return (
    <footer className="bg-ink-900 text-cream-200">
      <div className="container-page py-16">
        <div className="grid gap-12 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <Logo tone="negative" className="h-10" />
            <p className="mt-6 max-w-sm leading-relaxed">{m.tagline}</p>
            <p className="text-cream-200/80 mt-3 text-sm">{m.served}</p>
            <p className="text-cream-200/80 mt-4 text-sm">{m.backing}</p>
            <ul className="mt-6 grid gap-2">
              <li>
                <a href={site.phoneHref} className="text-cream-50 inline-flex items-center gap-2 font-semibold hover:underline">
                  <Icon name="phone" className="text-coral-500 size-4.5" />
                  {site.phone}
                </a>
              </li>
              <li>
                <a href={`mailto:${site.email}`} className="text-cream-50 inline-flex items-center gap-2 font-semibold [overflow-wrap:anywhere] hover:underline">
                  <Icon name="mail" className="text-coral-500 size-4.5 shrink-0" />
                  <span>
                    {emailLocal}@<wbr />{emailDomain}
                  </span>
                </a>
              </li>
            </ul>
          </div>
          <div className={`grid gap-10 sm:grid-cols-2 lg:col-span-8 ${gridCols[cols.length] ?? "lg:grid-cols-4"}`}>
            {cols.map((c) => (
              <div key={c.title}>
                <p className="text-cream-50 font-display mb-4 font-semibold">{c.title}</p>
                <ul className="grid gap-2 text-[0.93rem]">
                  {c.items.map((it) => (
                    <li key={it.href}>
                      <Link href={it.href} className="hover:text-cream-50 hover:underline">
                        {it.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
        <div className="border-cream-50/15 text-cream-200/80 mt-14 flex flex-col gap-4 border-t pt-8 text-sm md:flex-row md:items-center md:justify-between">
          <p>© {new Date().getFullYear()} European Commerce Compliance</p>
          <ul className="flex flex-wrap gap-x-6 gap-y-2">
            {m.legalLead.map(legalLink)}
            {legalFooterLinks(locale).map((l) => (
              <li key={l.href}><Link href={l.href} className="hover:underline">{l.label}</Link></li>
            ))}
            {m.legalTail.map(legalLink)}
            {m.languages.map(legalLink)}
          </ul>
        </div>
      </div>
    </footer>
  );
}
