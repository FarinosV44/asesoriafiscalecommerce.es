import { AppLink } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { appCopy } from "@/content/platform/app-copy";
import { platformLang } from "@/lib/platform-i18n";

/** 404 dentro del marco del área privada (se ve con el menú). Dinámica: recibe el nonce de la CSP estricta. */
export default async function NotFound() {
  const c = appCopy(await platformLang()).notFound;
  return (
    <div className="mx-auto max-w-xl px-4 py-16 text-center">
      <p className="text-coral-600 text-sm font-semibold tracking-[0.14em] uppercase">404</p>
      <h1 className="font-display mt-3 text-3xl font-semibold">{c.title}</h1>
      <p className="text-ink-700 mt-3">{c.text}</p>
      <AppLink href="/app/" className={buttonClasses({ size: "lg", className: "mt-8" })}>
        {c.link}
      </AppLink>
    </div>
  );
}
