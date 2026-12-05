import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { appCopy } from "@/content/platform/app-copy";
import { platformLang } from "@/lib/platform-i18n";
import { requireAppUser } from "@/server/app/guard";

export async function generateMetadata(): Promise<Metadata> {
  return { title: appCopy(await platformLang()).security.title };
}

export const dynamic = "force-dynamic";

/**
 * Los correos de cuenta (`ACCOUNT_PATHS.security` en src/server/email/templates.ts) enlazan a `/app/ajustes/seguridad/`, la ruta que
 * se pensó antes de que existiera el área privada. La pestaña vive en `/app/seguridad/`: esta página solo reenvía, para que los
 * avisos ya enviados no lleven a un 404. Pasa antes por la guarda (sesión, condiciones, empresa) para conservar el destino.
 */
export default async function Page() {
  await requireAppUser("/app/ajustes/seguridad/");
  redirect("/app/seguridad/");
}
