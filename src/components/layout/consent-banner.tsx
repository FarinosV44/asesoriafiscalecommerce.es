"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { captureEntry } from "@/components/forms/lead-source";

const KEY = "ecc-consent-v1";

/**
 * Banner de cookies. Hoy el sitio no carga analítica: el banner guarda la elección para que,
 * cuando se active (GA4 / Search Console no necesita cookies), solo se cargue con consentimiento.
 */
export type ConsentCopy = { text: string; more: string; moreHref: string; accept: string; reject: string; label: string };

const esCopy: ConsentCopy = {
  text: "Usamos cookies técnicas para que la web funcione. Con tu permiso, también usaremos cookies de analítica para saber qué páginas resultan útiles.",
  more: "Más información sobre cookies",
  moreHref: "/cookies/",
  accept: "Aceptar",
  reject: "Rechazar",
  label: "Preferencias de cookies",
};

export function ConsentBanner({ copy = esCopy }: { copy?: ConsentCopy }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    captureEntry();
    try {
      setShow(!localStorage.getItem(KEY));
    } catch {
      setShow(false);
    }
  }, []);
  const save = (v: "accepted" | "rejected") => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ analytics: v === "accepted", at: new Date().toISOString() }));
    } catch {}
    window.dispatchEvent(new Event("ecc-consent"));
    setShow(false);
  };
  if (!show) return null;
  return (
    <div role="dialog" aria-label={copy.label} className="fixed inset-x-3 bottom-3 z-50 sm:inset-x-auto sm:right-4 sm:bottom-4 sm:max-w-md">
      <div className="border-sand-300 bg-cream-50 rounded-[var(--radius-card)] border p-5 shadow-[var(--shadow-card)]">
        <p className="text-ink-700 text-sm leading-relaxed">
          {copy.text}{" "}
          <Link href={copy.moreHref} className="text-coral-700 underline">{copy.more}</Link>
        </p>
        <div className="mt-4 flex gap-2">
          <Button variant="ghost" onClick={() => save("rejected")} className="flex-1">{copy.reject}</Button>
          <Button variant="secondary" onClick={() => save("accepted")} className="flex-1">{copy.accept}</Button>
        </div>
      </div>
    </div>
  );
}
