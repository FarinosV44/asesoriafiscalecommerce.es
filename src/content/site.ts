export const site = {
  name: "European Commerce Compliance",
  shortName: "ECC",
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? "https://asesoriafiscalecommerce.es").replace(/\/$/, ""),
  phone: "+34 960 382 362",
  phoneHref: "tel:+34960382362",
  email: "info@praetoriaabogados.es",
  legalBacking: "Praetoria Abogados",
  techPartner: "Praetoria Tecnológica",
  locale: "es-ES",
  /** Datos del prestador confirmados por el propietario el 2026-11-28. */
  provider: {
    legalName: "PRAETORIA SL",
    taxId: "B21810452",
    address: "Calle Pintor Francisco Ribalta, 4A, 46540 El Puig de Santa María, Valencia, España",
    registry: "PENDIENTE DE VALIDAR (Registro Mercantil de Valencia, tomo, folio y hoja)",
    lawyer: "Juan José Farinós Ibáñez",
    bar: "Ilustre Colegio de Abogados de Valencia (ICAV)",
    barNumber: "13981",
    brand: "EUROPEAN COMMERCE COMPLIANCE",
  },
} as const;

/**
 * D-022: SITE_ENV manda si está definida. Sin definir, un servidor compilado (`next build` /
 * `next start`) es producción y `next dev` es staging. Así el dominio publicado en Hostinger es
 * indexable sin tocar el panel; un staging se marca con SITE_ENV=staging. La misma regla está en
 * next.config.ts.
 */
export const siteEnv: "production" | "staging" =
  (process.env.SITE_ENV ?? (process.env.NODE_ENV === "production" ? "production" : "staging")) === "production" ? "production" : "staging";
export const isProduction = siteEnv === "production";
export const indexUnreviewed = process.env.INDEX_UNREVIEWED === "true";
