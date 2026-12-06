import { notFound } from "next/navigation";

// `/invitacion/` sola no existe: 404 dinámica, para recibir el nonce de la CSP estricta (src/proxy.ts; el not-found raíz es estático).
export const dynamic = "force-dynamic";

export default function Page() {
  notFound();
}
