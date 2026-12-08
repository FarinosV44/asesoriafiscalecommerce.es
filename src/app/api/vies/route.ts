import { handleViesCheck } from "@/lib/vies/handler";

/**
 * Comprobador público de NIF-IVA en el VIES (D-093). Toda la lógica y la privacidad (nada se guarda ni se registra) están en
 * `src/lib/vies/handler.ts`. Solo POST: cualquier otro método recibe el 405 de Next.
 */
export async function POST(req: Request) {
  return handleViesCheck(req);
}
