import "@fontsource-variable/outfit";
import "@fontsource-variable/inter";
import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Página no encontrada · Page not found | European Commerce Compliance",
  robots: { index: false, follow: false },
};

const links = [
  { lang: "es", text: "Página no encontrada", cta: "Ir al inicio", href: "/" },
  { lang: "en", text: "Page not found", cta: "Go to the English home page", href: "/en/" },
  { lang: "fr", text: "Page introuvable", cta: "Aller à l'accueil en français", href: "/fr/" },
  { lang: "de", text: "Seite nicht gefunden", cta: "Zur deutschen Startseite", href: "/de/" },
  { lang: "it", text: "Pagina non trovata", cta: "Vai alla home in italiano", href: "/it/" },
  { lang: "nl", text: "Pagina niet gevonden", cta: "Naar de Nederlandse startpagina", href: "/nl/" },
];

/** 404 para rutas sin coincidencia: el sitio tiene varias raíces (español e internacional), ver experimental.globalNotFound. */
export default function GlobalNotFound() {
  return (
    <html lang="es-ES">
      <body className="min-h-dvh antialiased">
        <main className="container-page py-20 lg:py-28">
          <p className="text-coral-700 font-display text-sm font-semibold tracking-[0.14em] uppercase">404</p>
          <h1 className="text-display-lg mt-4 font-bold">Página no encontrada</h1>
          <ul className="mt-10 grid gap-4 sm:grid-cols-2">
            {links.map((l) => (
              <li key={l.lang} lang={l.lang} className="border-sand-300 rounded-[var(--radius-card)] border p-6">
                <p className="font-display font-semibold">{l.text}</p>
                <a href={l.href} className="text-coral-700 mt-2 inline-block font-semibold underline">
                  {l.cta}
                </a>
              </li>
            ))}
          </ul>
        </main>
      </body>
    </html>
  );
}
