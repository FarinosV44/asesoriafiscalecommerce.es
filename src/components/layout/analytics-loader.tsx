"use client";

import { useEffect } from "react";
import { hasAnalyticsConsent, track } from "@/lib/analytics";
import { isAnalyticsExcludedPath } from "@/lib/security/private-paths";

/** D-055: propiedad GA4 «European Commerce Compliance» (cuenta de Praetoria), autorizada por el propietario el 05/12/2026.
 * El ID es público; NEXT_PUBLIC_GA_ID lo sustituye si se define, y `off` desactiva la analítica. */
const GA_ID = process.env.NEXT_PUBLIC_GA_ID === "off" ? undefined : process.env.NEXT_PUBLIC_GA_ID || "G-LGXYJQYT6K";

function load() {
  // Nunca en la plataforma (área privada, acceso, /admin): sus URL no salen hacia terceros. Su CSP tampoco lo permitiría.
  if (!GA_ID || window.gtag || isAnalyticsExcludedPath(window.location.pathname)) return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() {
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };
  window.gtag("js", new Date());
  window.gtag("config", GA_ID, { anonymize_ip: true, allow_google_signals: false, allow_ad_personalization_signals: false });
  const s = document.createElement("script");
  s.async = true;
  s.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
  document.head.appendChild(s);
}

/** Carga GA4 solo si existe NEXT_PUBLIC_GA_ID y el visitante ha aceptado la analítica. */
export function AnalyticsLoader() {
  useEffect(() => {
    if (hasAnalyticsConsent()) load();
    const onConsent = () => hasAnalyticsConsent() && load();
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest("a");
      if (a?.href.startsWith("tel:")) track("click_phone");
      if (a?.href.startsWith("mailto:")) track("click_email");
    };
    window.addEventListener("ecc-consent", onConsent);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("ecc-consent", onConsent);
      document.removeEventListener("click", onClick);
    };
  }, []);
  return null;
}
