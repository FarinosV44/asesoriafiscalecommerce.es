/**
 * Versión de la política de privacidad que acepta quien se registra en la plataforma (se guarda con el consentimiento en
 * `profiles.privacy_policy_version`). Debe coincidir con `app_private.current_privacy_version()` en supabase/migrations
 * (lo comprueba tests/unit/privacy-acceptance.test.ts): si se cambia aquí, hace falta una migración que redefina esa
 * función. El alta solo registra la aceptación si envía exactamente esta versión. Fijada el 03/12/2026 (D-062); el texto de la política para la plataforma lo revisa la
 * unidad de acceso (U4) y su revisión jurídica sigue pendiente (docs/LEGAL-REVIEW.md).
 */
export const PRIVACY_POLICY_VERSION = "2026-12-03";

/**
 * Versión de las condiciones de uso y contratación de la plataforma (/condiciones/ y /en/terms/) y del contrato de
 * encargo de tratamiento que las acompaña (/encargo-tratamiento/ y /en/dpa/): una sola versión para los dos documentos.
 * Es la que acepta quien se registra y la que queda congelada en cada oferta personalizada. Fecha de la última
 * modificación del texto (AAAA-MM-DD). Quien guarde la aceptación (migración `terms`) debe usar exactamente este valor;
 * cualquier cambio del texto de los dos documentos exige subirla, y subirla obliga a pedir una nueva aceptación.
 * Texto pendiente de revisión jurídica (docs/LEGAL-REVIEW.md).
 */
export const TERMS_VERSION = "2026-12-05";

export const site = {
  name: "European Commerce Compliance",
  shortName: "ECC",
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? "https://asesoriafiscalecommerce.es").replace(/\/$/, ""),
  phone: "+34 960 382 362",
  phoneHref: "tel:+34960382362",
  email: "comercial@asesoriafiscalecommerce.es",
  legalBacking: "Praetoria Abogados",
  /** Web del despacho que presta los servicios jurídicos (enlace en pie y «Quiénes somos»). */
  legalBackingUrl: "https://praetoriaabogados.es/",
  techPartner: "Praetoria Tecnológica",
  /** Web de Praetoria Tecnológica (dato del propietario). */
  techPartnerUrl: "https://www.praetoriatecnologica.es/",
  /** Logotipos de las dos empresas del grupo (propios del propietario; copia de los de praetoria-web, recortados a 480 px). */
  legalBackingLogo: { src: "/brand/partners/praetoria-abogados.webp", width: 480, height: 89 },
  techPartnerLogo: { src: "/brand/partners/praetoria-tecnologica.webp", width: 480, height: 97 },
  locale: "es-ES",
  /**
   * Datos del prestador confirmados por el propietario el 2026-11-28 y alineados el 2026-11-30 con el aviso legal
   * de praetoriaabogados.es (D-035). Los datos de inscripción registral no figuran tampoco allí: `registry` queda
   * vacío y la línea no se muestra hasta tenerlos (pendiente en el documento de revisión).
   */
  provider: {
    legalName: "PRAETORIA SL",
    tradeName: "Praetoria División Jurídica",
    taxId: "B21810452",
    address: "Calle Pintor Francisco Ribalta, 4A, 46540 El Puig de Santa María, Valencia, España",
    registry: null as string | null,
    lawyer: "Juan José Farinós Ibáñez",
    lawyerRole: "Administrador y responsable del ejercicio profesional",
    bar: "Ilustre Colegio de Abogados de Valencia (ICAV)",
    barNumber: "13.981",
    brand: "EUROPEAN COMMERCE COMPLIANCE",
    /**
     * Seguro de responsabilidad civil profesional (Ley 17/2009, art. 22). Póliza individual del letrado, certificado
     * de la aseguradora de 17/07/2026; sin DNI ni número de póliza en la web. La de PRAETORIA SL está en negociación.
     */
    insurance: {
      insurer: "XL Insurance Company SE, Sucursal en España (AXA XL)",
      insured: "Juan José Farinós Ibáñez, abogado n.º 13981 del ICAV",
      scope: "actividad profesional de la abogacía",
      limit: "500.000 € por siniestro y en el agregado anual",
      validUntil: "2027-07-01",
      company: "PRAETORIA SL está contratando su propia póliza de responsabilidad civil.",
    },
  },
} as const;

/**
 * D-044 (30/11/2026): despacho del mismo grupo, con marca, dominio y captación propios. Solo se le deriva cuando el
 * visitante tiene una necesidad que aquí no cubrimos (IRPF, IVA nacional, cuota de autónomos y renta de quien vende
 * desde España): formulario de presupuesto, página de asesoría fiscal ecommerce y calendario fiscal. Nunca en el pie
 * ni en todas las páginas. Enlaces y condición en `src/lib/sister.ts`.
 */
export const sister = {
  name: "Asesoría Fiscal Digital",
  url: "https://asesoriafiscaldigital.es",
  calendarPath: "/calendario-fiscal/",
  description: "despacho del mismo grupo especializado en autónomos en España",
} as const;

/**
 * D-027: SITE_ENV manda si está definida. Sin definir, un servidor compilado (`next build` /
 * `next start`) es producción y `next dev` es staging. Así el dominio publicado en Hostinger es
 * indexable sin tocar el panel; un staging se marca con SITE_ENV=staging. La misma regla está en
 * next.config.ts.
 */
export const siteEnv: "production" | "staging" =
  (process.env.SITE_ENV ?? (process.env.NODE_ENV === "production" ? "production" : "staging")) === "production" ? "production" : "staging";
export const isProduction = siteEnv === "production";
/**
 * D-039 (30/11/2026): el propietario decide indexar todo el contenido aunque la revisión formal siga pendiente;
 * la prioridad es captar. INDEX_UNREVIEWED ya no se lee (el panel de Hostinger lo tenía a `false`); para volver a
 * cerrar lo no revisado, HOLD_UNREVIEWED=true. Staging sigue entero en `noindex` por SITE_ENV.
 */
export const indexUnreviewed = process.env.HOLD_UNREVIEWED !== "true";
