import { notFound } from "next/navigation";

// 404 bajo /app/ con la CSP estricta: dinámica para recibir el nonce de la petición (src/proxy.ts). No tapa rutas reales: las
// exactas ganan a esta. Sin sesión, el proxy ya redirige a /acceso/ antes de llegar aquí.
export const dynamic = "force-dynamic";

export default function Page() {
  notFound();
}
