import { access, mkdir } from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";
import { connection } from "next/server";
import { siteEnv } from "@/content/site";
import { probeLeadsDb } from "@/lib/leads/db-probe";
import { cronSecretConfigured } from "@/server/cron/auth";

/**
 * Comprobación tras desplegar en Hostinger (portado de Mobility, issue #3). Solo devuelve si cada
 * pieza está configurada, nunca valores, claves ni rutas, y `missing` lista NOMBRES de variables.
 * Queda fuera de la contraseña de staging para poder comprobarlo sin el navegador.
 *
 * Solicitudes web (D-087): el almacén principal es Supabase (`leadsDb`: true solo si está configurado Y la tabla web_leads contesta a una
 * consulta de cabeceras; el resultado se memoriza 60 s, db-probe.ts) y el disco, la copia de respaldo (`leadsWritable`). Mientras la sonda
 * falle, `leadsDb` es false y LEADS_DIR vuelve a contar como necesario. Con la tabla respondiendo, LEADS_DIR es opcional.
 */
export async function GET() {
  await connection(); // se evalúa en cada petición, no al compilar
  const env = process.env;
  const missing: string[] = [];

  const probe = await probeLeadsDb();
  const leadsDb = probe === "ok";
  let leadsWritable = false;
  try {
    const dir = path.resolve(/*turbopackIgnore: true*/ env.LEADS_DIR ?? "./data/leads");
    await mkdir(dir, { recursive: true });
    await access(dir, constants.W_OK);
    leadsWritable = true;
  } catch {
    if (!leadsDb) missing.push("LEADS_DIR (carpeta con permiso de escritura)");
  }
  if (probe === "unconfigured") missing.push("SUPABASE_SERVICE_ROLE_KEY / NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY (solicitudes web)");
  if (probe === "failed") missing.push("tabla web_leads de Supabase (migración 20261207220000 sin aplicar o clave de servicio incorrecta)");
  if (!env.LEADS_DIR && !leadsDb) missing.push("LEADS_DIR");
  // Alguno de los dos almacenes debe poder guardar solicitudes.
  const leadsStore = leadsDb || leadsWritable;
  const email = !!(env.RESEND_API_KEY && env.EMAIL_FROM && env.EMAIL_TEAM_TO);
  if (!email) missing.push("RESEND_API_KEY / EMAIL_FROM / EMAIL_TEAM_TO");
  if (!env.NEXT_PUBLIC_SITE_URL) missing.push("NEXT_PUBLIC_SITE_URL");

  return Response.json(
    {
      ok: leadsStore,
      siteEnv,
      leadsDb,
      leadsWritable,
      teamEmail: email,
      clientConfirmation: email && env.SEND_CLIENT_CONFIRMATION === "true",
      stagingPassword: !!(env.STAGING_USER && env.STAGING_PASSWORD),
      adminList: !!(env.ADMIN_USER && env.ADMIN_PASSWORD),
      analytics: !!env.NEXT_PUBLIC_GA_ID,
      cron: cronSecretConfigured(env.CRON_SECRET),
      missing,
    },
    { status: leadsStore ? 200 : 503, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } },
  );
}
