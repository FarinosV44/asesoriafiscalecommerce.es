import { AppLink } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { appCopy } from "@/content/platform/app-copy";
import { platformLang } from "@/lib/platform-i18n";

/** 404 dentro del marco del área privada (se ve con el menú). Dinámica: recibe el nonce de la CSP estricta. */
export default async function NotFound() {
  const c = appCopy(await platformLang()).notFound;
  return (
    <div className="mx-auto flex min-h-[calc(100dvh-7rem)] max-w-xl flex-col items-center justify-center px-4 py-8 text-center sm:min-h-[calc(100dvh-8rem)] lg:min-h-[calc(100dvh-5rem)]">
      <p className="text-coral-600 text-sm font-semibold tracking-[0.14em] uppercase">404</p>
      <h1 className="font-display mt-3 text-3xl font-semibold">{c.title}</h1>
      <p className="text-ink-700 mt-3">{c.text}</p>
      <AppLink href="/app/" className={buttonClasses({ size: "lg", className: "mt-8" })}>
        {c.link}
      </AppLink>
    </div>
  );
}
