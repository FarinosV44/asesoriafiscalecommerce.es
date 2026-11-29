import { NextResponse } from "next/server";
import { notify } from "@/lib/leads/notify";
import { listLeads, updateNotification } from "@/lib/leads/store";

/**
 * Reintenta el aviso al equipo de las solicitudes cuyo correo no salió (protegido por src/proxy.ts).
 * Las claves de idempotencia de Resend evitan duplicados si alguno ya se había entregado.
 */
export async function POST(req: Request) {
  const pending = (await listLeads()).filter((l) => l.notification.team !== "enviado");
  for (const l of pending) await updateNotification(l.reference, await notify(l));
  return NextResponse.redirect(new URL(`/interno/solicitudes/?reintentadas=${pending.length}`, req.url), 303);
}
