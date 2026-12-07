import { access, mkdir } from "node:fs/promises";
import { constants } from "node:fs";
import path from "node:path";
import { connection } from "next/server";
import { siteEnv } from "@/content/site";
import { serviceClientConfigured } from "@/lib/supabase/service-config";
import { cronSecretConfigured } from "@/server/cron/auth";

/**
 * Comprobación tras desplegar en Hostinger (portado de Mobility, issue #3). Solo devuelve si cada
 * pieza está configurada, nunca valores, claves ni rutas, y `missing` lista NOMBRES de variables.
 * Queda fuera de la contraseña de staging para poder comprobarlo sin el navegador.
 *
 * Solicitudes web (D-087): el almacén principal es Supabase (`leadsDb`: solo dice si está configurado, no consulta la base) y el disco, la
 * copia de respaldo (`leadsWritable`). Con Supabase configurado LEADS_DIR es opcional y un disco no escribible no tumba la comprobación.
 */
export async function GET() {
  await connection(); // se evalúa en cada petición, no al compilar
  const env = process.env;
  const missing: string[] = [];

  const leadsDb = serviceClientConfigured(env);
  let leadsWritable = false;
  try {
    const dir = path.resolve(/*turbopackIgnore: true*/ env.LEADS_DIR ?? "./data/leads");
    await mkdir(dir, { recursive: true });
    await access(dir, constants.W_OK);
    leadsWritable = true;
  } catch {
    if (!leadsDb) missing.push("LEADS_DIR (carpeta con permiso de escritura)");
  }
  if (!leadsDb) missing.push("SUPABASE_SERVICE_ROLE_KEY / NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY (solicitudes web)");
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
