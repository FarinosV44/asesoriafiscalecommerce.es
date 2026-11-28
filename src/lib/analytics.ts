"use client";

/**
 * Medición del embudo (#18). Sin consentimiento de analítica no se envía nada.
 * Nunca se envían correo, teléfono, nombre, texto libre ni datos fiscales: solo códigos.
 */
type Params = Record<string, string | number | boolean | undefined>;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export function hasAnalyticsConsent(): boolean {
  try {
    return JSON.parse(localStorage.getItem("ecc-consent-v1") ?? "{}").analytics === true;
  } catch {
    return false;
  }
}

export function track(event: string, params: Params = {}) {
  if (typeof window === "undefined" || !hasAnalyticsConsent()) return;
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined));
  window.gtag?.("event", event, { ...clean, page_path: window.location.pathname });
}
