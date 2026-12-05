"use client";

import { useSyncExternalStore } from "react";
import { buttonClasses } from "@/components/ui/button";
import { appCopy } from "@/content/platform/app-copy";
import type { PlatformLang } from "@/lib/platform-lang";

const subscribe = () => () => {};
const clientLang = (): PlatformLang => (document.documentElement.lang === "es" ? "es" : "en");
const serverLang = (): PlatformLang => "en";

/**
 * Error de una pestaña: aviso con «Reintentar», dentro del marco (el menú sigue disponible). El idioma se lee de `<html lang>`,
 * que la raíz de la plataforma fija según la persona. `useSyncExternalStore` lo lee en el primer pintado del cliente (sin efecto,
 * así que quien está en español no ve antes el texto en inglés); `retry` (Next 16.3+) vuelve a pedir el contenido al servidor,
 * a diferencia de `reset`, que solo repinta lo que ya falló. Sin el detalle del error: nada interno llega a la pantalla.
 */
export default function AppError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const lang = useSyncExternalStore(subscribe, clientLang, serverLang);
  const c = appCopy(lang).error;
  return (
    <div role="alert" className="mx-auto flex min-h-[calc(100dvh-7rem)] max-w-xl flex-col items-center justify-center px-4 py-8 text-center sm:min-h-[calc(100dvh-8rem)] lg:min-h-[calc(100dvh-5rem)]">
      <h1 className="font-display text-3xl font-semibold">{c.title}</h1>
      <p className="text-ink-700 mt-3">{c.text}</p>
      <button type="button" onClick={() => retry()} className={buttonClasses({ size: "lg", className: "mt-8" })}>
        {c.retry}
      </button>
    </div>
  );
}
