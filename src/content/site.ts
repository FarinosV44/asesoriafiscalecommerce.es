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
  /**
   * Datos del prestador para aviso legal y privacidad. Se muestran tal cual hasta que
   * el despacho los confirme (no se inventa CIF, domicilio ni colegiación).
   */
  provider: {
    legalName: "PENDIENTE DE VALIDAR (razón social del prestador)",
    taxId: "PENDIENTE DE VALIDAR",
    address: "PENDIENTE DE VALIDAR",
    registry: "PENDIENTE DE VALIDAR",
  },
} as const;

export const isProduction = process.env.SITE_ENV === "production";
export const indexUnreviewed = process.env.INDEX_UNREVIEWED === "true";
