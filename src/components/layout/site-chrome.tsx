"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** Cabecera, pie, aviso de cookies y analítica: fuera de los widgets embebidos de /embed/. */
export function SiteChrome({ children }: { children: ReactNode }) {
  const path = usePathname() ?? "";
  return path.startsWith("/embed/") ? null : <>{children}</>;
}
