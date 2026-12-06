import { notFound } from "next/navigation";

// Cualquier ruta más profunda que `/invitacion/<token>/` (y `/invitacion/continuar/x/`) es una 404 dinámica: recibe el nonce de la CSP
// estricta (src/proxy.ts). No tapa rutas reales: la ruta exacta de `[token]` y `continuar` ganan a esta.
export const dynamic = "force-dynamic";

export default function Page() {
  notFound();
}
