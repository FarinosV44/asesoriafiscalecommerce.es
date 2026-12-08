/**
 * Forma de los textos del comprobador de NIF-IVA (herramienta pública y área privada, D-097). Solo tipos: el español vive en
 * `src/content/vies-es.ts` y el inglés en `src/content/intl/vies-en.ts` (que solo cargan las páginas /en/tools/, como el resto del
 * inglés de las herramientas). Sin imports de servidor.
 */
import type { UnavailableReason } from "./client";
import type { VatIssue } from "./format";

export type ViesApiError = "rate_limited" | "forbidden" | "too_large" | "bad_request" | "network";

export interface ViesText {
  lang: "es" | "en";
  /** Configuración regional para fechas y horas (siempre en la hora de Madrid, como el resto del sitio). */
  locale: "es-ES" | "en-GB";
  form: {
    legend: string;
    country: string;
    number: string;
    numberHint: string;
    submit: string;
    submitting: string;
    privacy: string;
  };
  issues: Record<VatIssue, string>;
  apiErrors: Record<ViesApiError, string>;
  states: {
    valid: { title: string; text: string };
    invalid: { title: string; text: string };
    badInput: { title: string; text: string };
    unavailable: { title: string; text: string; reasons: Record<UnavailableReason, string>; retry: string };
  };
  data: { number: string; name: string; address: string; date: string; reference: string; notProvided: string };
  /** Título del bloque «cómo leer el resultado» bajo el formulario. */
  guideTitle: string;
  /** Qué dice la herramienta y qué no. */
  disclaimer: string;
  /** Bloque que se enseña con un número español «no válido». Redacción conservadora y pendiente de revisión jurídica (docs/LEGAL-REVIEW.md). */
  roi: {
    title: string;
    intro: string;
    points: string[];
    outro: string;
    links: { label: string; href: string }[];
    sourceLabel: string;
    sourceHref: string;
  };
}
