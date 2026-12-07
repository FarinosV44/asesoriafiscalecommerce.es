"use client";

import { buttonClasses } from "@/components/ui/button";
import { AppIcon } from "../ui/icons";

/** Abre el diálogo de impresión del navegador (también sirve para «Guardar como PDF»). Es la acción principal de la ficha. */
export function PrintButton({ label }: { label: string }) {
  return (
    <button type="button" onClick={() => window.print()} className={buttonClasses({ className: "w-full sm:w-auto" })} data-testid="print-button">
      <AppIcon name="print" className="size-4" />
      {label}
    </button>
  );
}
