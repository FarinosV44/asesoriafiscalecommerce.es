import { Breadcrumbs, CtaBand, Eyebrow } from "@/components/sections/blocks";
import { CopySnippet } from "@/components/tools/copy-snippet";
import { EMBED_MESSAGE } from "@/components/tools/embed-context";
import { site } from "@/content/site";
import { tools } from "@/content/tools";
import { meta } from "@/lib/seo";

export const metadata = meta({
  title: "Inserta nuestras herramientas gratuitas en tu web | ECC",
  description:
    "Inserta en tu web, blog o área de clientes el calendario fiscal, la calculadora de IVA y los evaluadores de obligaciones ecommerce. Gratis y sin registro.",
  path: "/herramientas/integrar/",
});

const resizer = `<script>
addEventListener("message", function (e) {
  if (e.origin !== "${site.url}" || !e.data || e.data.type !== "${EMBED_MESSAGE}") return;
  document.querySelectorAll('iframe[src^="${site.url}/embed/"]').forEach(function (f) {
    if (f.contentWindow === e.source) f.style.height = e.data.height + "px";
  });
});
</script>`;

const iframe = (slug: string, name: string) =>
  `<iframe src="${site.url}/embed/${slug}/" title="${name}" loading="lazy" style="width:100%;min-height:640px;border:0"></iframe>`;

export default function IntegratePage() {
  return (
    <>
      <section className="container-page pt-8 pb-12 lg:pt-12">
        <Breadcrumbs
          items={[
            { name: "Inicio", path: "/" },
            { name: "Herramientas", path: "/herramientas/" },
            { name: "Insertar en tu web", path: "/herramientas/integrar/" },
          ]}
        />
        <div className="mt-8 max-w-3xl">
          <Eyebrow>Para gestorías, agencias y blogs</Eyebrow>
          <h1 className="text-display-lg font-bold">Pon nuestras herramientas en tu web</h1>
          <p className="text-ink-700 mt-5 text-lg leading-relaxed">
            Copia el código y pégalo donde quieras que aparezca. Es gratis y no hace falta registrarse. Las respuestas de tus visitantes se quedan en su navegador: no las vemos ni las
            guardamos, y no se carga ninguna cookie de analítica. El comprobador de números de IVA (VIES) no se ofrece para insertar, porque envía el número a nuestro servidor y al VIES de la Comisión Europea.
          </p>
        </div>
      </section>

      <section className="container-page grid gap-10 pb-12 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <h2 className="text-display-md font-bold">1. Pega este código una vez</h2>
          <p className="text-ink-700 mt-3 leading-relaxed">Hace que el recuadro crezca con el resultado. Va al final de la página o en la plantilla.</p>
        </div>
        <div className="lg:col-span-8">
          <CopySnippet label="Ajuste de altura" code={resizer} />
        </div>
      </section>

      <section className="container-page grid gap-10 pb-8 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <h2 className="text-display-md font-bold">2. Elige la herramienta</h2>
          <p className="text-ink-700 mt-3 leading-relaxed">Cada una lleva un enlace a esta web al pie. Te pedimos que no lo quites.</p>
        </div>
        <ul className="grid gap-8 lg:col-span-8">
          {tools
            .filter((t) => t.kind !== "vies")
            .map((t) => (
            <li key={t.slug}>
              <p className="font-display text-xl font-semibold">{t.name}</p>
              <p className="text-ink-700 mt-1 mb-3 text-[0.95rem]">{t.metaDescription}</p>
              <CopySnippet label="Código del recuadro" code={iframe(t.slug, t.name)} />
            </li>
            ))}
        </ul>
      </section>

      <CtaBand title="¿Quieres una versión con tu marca para tus clientes?" text="Cuéntanos qué necesitas y lo vemos." href="/contacto/" cta="Escríbenos" />
    </>
  );
}
