import { notFound } from "next/navigation";

// Destino de la reescritura del proxy para toda petición a /admin sin sesión (src/lib/supabase/proxy.ts, ADMIN_FIXED_404)
// o sin ADMIN_USER configurado (src/proxy.ts). Es una 404 DINÁMICA: recibe el nonce de la CSP estricta de la petición
// original. Vive fuera de /admin a propósito: junto a las páginas reales, Next incluiría en el flujo RSC de la 404 los
// nombres de las carpetas hermanas. noindex y Cache-Control private, no-store los pone el proxy (isNoindexPath).
export const dynamic = "force-dynamic";

export default function Page() {
  notFound();
}
