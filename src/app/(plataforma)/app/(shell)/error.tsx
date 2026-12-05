"use client";

import { useEffect, useState } from "react";
import { buttonClasses } from "@/components/ui/button";
import { appCopy } from "@/content/platform/app-copy";
import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Error de una pestaña: aviso con «Reintentar», dentro del marco (el menú sigue disponible). El idioma se lee de `<html lang>`,
 * que la raíz de la plataforma fija según la persona; sin el detalle del error (nada interno llega a la pantalla).
 */
export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const [lang, setLang] = useState<PlatformLang>("en");
  useEffect(() => setLang(document.documentElement.lang === "es" ? "es" : "en"), []);
  const c = appCopy(lang).error;
  return (
    <div role="alert" className="mx-auto max-w-xl px-4 py-16 text-center">
      <h1 className="font-display text-3xl font-semibold">{c.title}</h1>
      <p className="text-ink-700 mt-3">{c.text}</p>
      <button type="button" onClick={reset} className={buttonClasses({ size: "lg", className: "mt-8" })}>
        {c.retry}
      </button>
    </div>
  );
}
