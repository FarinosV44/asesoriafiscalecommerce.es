import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Icon } from "@/components/ui/icon";
import { legalPaths } from "@/content/legal/paths";
import { pagesOf, pathOf } from "@/content/registry";
import { site } from "@/content/site";
import { tools } from "@/content/tools";

const col = (title: string, items: { label: string; href: string }[]) => ({ title, items });

/** Dirección partida en «@» para que pueda saltar de línea en pantallas estrechas. */
const [emailLocal, emailDomain] = site.email.split("@");

export function SiteFooter() {
  const cols = [
    col("Servicios", pagesOf("servicio").map((p) => ({ label: p.navLabel, href: pathOf(p) }))),
    col("Países", pagesOf("pais").map((p) => ({ label: p.navLabel, href: pathOf(p) }))),
    col("Marketplaces", pagesOf("marketplace").map((p) => ({ label: p.navLabel, href: pathOf(p) }))),
    col("Herramientas", [
      ...tools.map((t) => ({ label: t.name, href: `/herramientas/${t.slug}/` })),
      { label: "Insertar en tu web", href: "/herramientas/integrar/" },
      { label: "Blog", href: "/blog/" },
      { label: "Novedades normativas", href: "/novedades-normativas/" },
    ]),
  ];
  return (
    <footer className="bg-ink-900 text-cream-200">
      <div className="container-page py-16">
        <div className="grid gap-12 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <Logo tone="negative" className="h-10" />
            <p className="mt-6 max-w-sm leading-relaxed">
              Fiscalidad, EPR, cumplimiento de productos y servicios jurídicos para empresas que venden online en España y Europa.
            </p>
            <p className="text-cream-200/80 mt-3 text-sm">Te atendemos en español, inglés, francés, italiano, alemán y neerlandés.</p>
            <p className="text-cream-200/80 mt-4 text-sm">
              Respaldo jurídico de{" "}
              <a href={site.legalBackingUrl} className="text-cream-50 underline underline-offset-2 hover:no-underline">
                {site.legalBacking}, abogados en Valencia
              </a>
              . Desarrollo tecnológico de {site.techPartner}.
            </p>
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
          <div className="grid gap-10 sm:grid-cols-2 lg:col-span-8 lg:grid-cols-4">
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
            <li><Link href="/aviso-legal/" className="hover:underline">Aviso legal</Link></li>
            <li><Link href="/privacidad/" className="hover:underline">Privacidad</Link></li>
            <li><Link href="/cookies/" className="hover:underline">Cookies</Link></li>
            <li><Link href={legalPaths.terms.es} className="hover:underline">Condiciones</Link></li>
            <li><Link href={legalPaths.dpa.es} className="hover:underline">Encargo de tratamiento</Link></li>
            <li><Link href="/tarifas/" className="hover:underline">Tarifas</Link></li>
            <li><Link href="/quienes-somos/" className="hover:underline">Quiénes somos</Link></li>
            <li><Link href="/contacto/" className="hover:underline">Contacto</Link></li>
            <li><a href="/en/" hrefLang="en" lang="en" className="hover:underline">English</a></li>
            <li><a href="/fr/" hrefLang="fr" lang="fr" className="hover:underline">Français</a></li>
            <li><a href="/de/" hrefLang="de" lang="de" className="hover:underline">Deutsch</a></li>
            <li><a href="/it/" hrefLang="it" lang="it" className="hover:underline">Italiano</a></li>
            <li><a href="/nl/" hrefLang="nl" lang="nl" className="hover:underline">Nederlands</a></li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
