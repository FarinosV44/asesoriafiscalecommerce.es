"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Avatar de la cuenta: la foto de Google si hay y carga; si falta o falla (red, caducada, bloqueada por la CSP), la inicial. Decorativo
 * (`alt=""`): el nombre de la cuenta va al lado. `referrerPolicy="no-referrer"`: Google no recibe la ruta del área privada. El fallo
 * puede ocurrir antes de la hidratación (el `<img>` llega ya pintado en el HTML), así que al montar también se mira si la imagen ya
 * terminó sin datos, no solo el evento `error`.
 */
export function AccountAvatar({ initial, src }: { initial: string; src: string | null }) {
  const [failed, setFailed] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const el = img.current;
    if (el && el.complete && el.naturalWidth === 0) setFailed(true);
  }, [src]);
  const box = "grid size-10 shrink-0 place-items-center overflow-hidden rounded-full border";
  if (src && !failed) {
    // eslint-disable-next-line @next/next/no-img-element -- origen externo que fija la CSP; next/image exigiría configurar dominios y optimizar la foto
    return <img ref={img} src={src} alt="" width={40} height={40} referrerPolicy="no-referrer" onError={() => setFailed(true)} className={`${box} border-sand-300 bg-cream-200 object-cover`} data-testid="account-avatar-photo" />;
  }
  return (
    <span aria-hidden className={`${box} bg-coral-50 text-coral-700 border-coral-100 text-base font-semibold`}>
      {initial}
    </span>
  );
}
