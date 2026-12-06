import { NextResponse, type NextRequest } from "next/server";
import { site } from "@/content/site";
import { notify } from "@/lib/leads/notify";
import { limitIp } from "@/lib/client-ip";
import { groupIpKey } from "@/server/auth/ip-group";
import { allow } from "@/lib/leads/rate-limit";
import { leadSchema } from "@/lib/leads/schema";
import { newReference, saveLead, updateNotification, type StoredLead } from "@/lib/leads/store";

export async function POST(req: NextRequest) {
  // Sin IP identificable no se limita por IP (fail-open); el formulario conserva honeypot y tiempo mínimo.
  const ip = limitIp(req.headers);
  // IPv6 agrupada por /56 (R1, D-077): quien controla un /56 no fabrica 65.000 claves cambiando de /64.
  if (ip && !allow(`lead:${groupIpKey(ip, 56)}`)) {
    return NextResponse.json({ ok: false, error: "Demasiadas solicitudes. Llámanos al +34 960 382 362." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Solicitud no válida." }, { status: 400 });
  }

  const parsed = leadSchema.safeParse(body);
  if (!parsed.success) {
    const fields = Object.fromEntries(parsed.error.issues.map((i) => [i.path.join("."), i.message]));
    return NextResponse.json({ ok: false, error: "Revisa los campos marcados.", fields }, { status: 422 });
  }
  const data = parsed.data;

  // Bots: honeypot relleno o envío en menos de 2 segundos. Se responde como si nada para no dar pistas.
  if (data.website || (data.startedAt && Date.now() - data.startedAt < 2000)) {
    return NextResponse.json({ ok: true, reference: newReference() });
  }

  const lead: StoredLead = {
    ...data,
    website: undefined,
    reference: newReference(),
    receivedAt: new Date().toISOString(),
    status: "nuevo",
    notification: { team: "pendiente", client: "pendiente" },
  };

  try {
    await saveLead(lead);
  } catch (e) {
    console.error("lead_store_failed", (e as Error).message);
    return NextResponse.json(
      { ok: false, error: `No hemos podido registrar la solicitud. Escríbenos a ${site.email} o llama al +34 960 382 362.` },
      { status: 500 },
    );
  }

  const notification = await notify(lead);
  await updateNotification(lead.reference, notification).catch(() => undefined);
  return NextResponse.json({ ok: true, reference: lead.reference });
}
