"use client";

import { createContext, useContext, type ReactNode } from "react";

/**
 * Textos fijos de los controles («(opcional)», mostrar contraseña, «Un momento…», los del selector). Por defecto, español
 * (sitio público y panel de administración); la plataforma (D-066) envuelve sus páginas en `FormLabelsProvider` con el idioma
 * de la persona. Vive aparte de form.tsx porque también lo lee el selector premium (app/ui/premium-select), que form.tsx
 * a su vez usa: así no hay importaciones circulares.
 */
export interface FormLabels {
  optional: string;
  showPassword: string;
  hidePassword: string;
  loading: string;
  choose: string;
  /** Marcador del buscador de un selector con muchas opciones. */
  search?: string;
  /** Texto cuando la búsqueda de un selector no encuentra nada. */
  noResults?: string;
  /** Aviso (lectores de pantalla) de cuántas opciones quedan al buscar; `{n}` es la cantidad. */
  results?: string;
}

const DEFAULT_LABELS: Required<FormLabels> = {
  optional: "(opcional)",
  showPassword: "Mostrar contraseña",
  hidePassword: "Ocultar contraseña",
  loading: "Un momento…",
  choose: "Elige una opción",
  search: "Buscar…",
  noResults: "Sin resultados",
  results: "Resultados disponibles: {n}",
};
const FormLabelsContext = createContext<Required<FormLabels>>(DEFAULT_LABELS);

export function FormLabelsProvider({ labels, children }: { labels: FormLabels; children: ReactNode }) {
  return <FormLabelsContext.Provider value={{ ...DEFAULT_LABELS, ...labels }}>{children}</FormLabelsContext.Provider>;
}

export function useFormLabels(): Required<FormLabels> {
  return useContext(FormLabelsContext);
}
