"use client";

import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";

/** Dentro de /embed/ (portado de Mobility): lo que sale de la herramienta se abre en otra pestaña, porque el resto del sitio no se deja enmarcar. */
const Embedded = createContext(false);
export const useEmbedded = () => useContext(Embedded);
export const useLeaveTarget = () => (useContext(Embedded) ? ({ target: "_blank", rel: "noopener" } as const) : {});

export const EMBED_MESSAGE = "ecc-embed-height";

/** Avisa a la página que nos inserta de nuestra altura para que el iframe crezca con el resultado. Solo se envía un número. */
export function EmbedFrame({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.parent === window) return;
    const post = () => window.parent.postMessage({ type: EMBED_MESSAGE, height: el.scrollHeight + 8 }, "*");
    const ro = new ResizeObserver(post);
    ro.observe(el);
    post();
    return () => ro.disconnect();
  }, []);
  return (
    <Embedded.Provider value={true}>
      <div ref={ref}>{children}</div>
    </Embedded.Provider>
  );
}
