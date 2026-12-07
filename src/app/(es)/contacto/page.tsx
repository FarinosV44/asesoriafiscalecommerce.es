import { ExpressContact } from "@/components/forms/express-contact";
import { Breadcrumbs, Eyebrow } from "@/components/sections/blocks";
import { Icon } from "@/components/ui/icon";
import { site } from "@/content/site";
import { alternatesForEsPath } from "@/content/intl";
import { meta } from "@/lib/seo";

export const metadata = meta({
  title: "Contacto | European Commerce Compliance",
  description: "Habla con un especialista en fiscalidad y derecho del ecommerce: teléfono +34 960 382 362, correo comercial@asesoriafiscalecommerce.es o formulario exprés.",
  path: "/contacto/",
  languages: alternatesForEsPath("/contacto/"),
});

export default function Contact() {
  return (
    <section className="container-page grid gap-12 pt-8 pb-20 lg:grid-cols-12 lg:pt-12">
      <div className="lg:col-span-5">
        <Breadcrumbs items={[{ name: "Inicio", path: "/" }, { name: "Contacto", path: "/contacto/" }]} />
        <div className="mt-8">
          <Eyebrow>Contacto exprés</Eyebrow>
        </div>
        <h1 className="text-display-lg font-bold">Habla con un especialista</h1>
        <p className="text-ink-700 mt-5 text-lg leading-relaxed">Para urgencias o si prefieres explicarlo de palabra. Si nos dejas tu teléfono, te llamamos.</p>
        <ul className="mt-10 grid gap-4">
          <li>
            <a href={site.phoneHref} className="border-sand-300 bg-cream-50 hover:border-ink-900 flex items-center gap-4 rounded-[var(--radius-card)] border p-5">
              <span className="bg-coral-500 inline-flex size-11 items-center justify-center rounded-full"><Icon name="phone" /></span>
              <span><span className="text-ink-500 block text-sm">Teléfono</span><span className="font-display text-xl font-semibold">{site.phone}</span></span>
            </a>
          </li>
          <li>
            <a href={`mailto:${site.email}`} className="border-sand-300 bg-cream-50 hover:border-ink-900 flex items-center gap-4 rounded-[var(--radius-card)] border p-5">
              <span className="bg-ink-900 text-cream-50 inline-flex size-11 items-center justify-center rounded-full"><Icon name="mail" /></span>
              <span><span className="text-ink-500 block text-sm">Correo</span><span className="font-display text-[0.9rem] font-semibold [overflow-wrap:anywhere] min-[360px]:text-base min-[400px]:text-lg sm:text-xl">{site.email}</span></span>
            </a>
          </li>
        </ul>
      </div>
      <div className="lg:col-span-7">
        <ExpressContact />
      </div>
    </section>
  );
}
