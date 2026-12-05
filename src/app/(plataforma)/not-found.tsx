import { buttonClasses } from "@/components/ui/button";
import { authCopy } from "@/content/platform/auth-copy";
import { platformLang } from "@/lib/platform-i18n";

/** 404 de la plataforma: sin cabecera comercial ni analítica (raíz propia). Dinámica: recibe el nonce de la CSP estricta. */
export default async function NotFound() {
  const c = authCopy(await platformLang()).notFound;
  return (
    <main id="contenido" className="mx-auto max-w-xl px-4 py-24 text-center">
      <p className="text-coral-600 text-sm font-semibold tracking-[0.14em] uppercase">404</p>
      <h1 className="font-display mt-3 text-3xl font-semibold">{c.title}</h1>
      <p className="text-ink-700 mt-3">{c.text}</p>
      <a href="/acceso/" className={buttonClasses({ size: "lg", className: "mt-8" })}>
        {c.link}
      </a>
    </main>
  );
}
