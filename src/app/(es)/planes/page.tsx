import { connection } from "next/server";
import { PlansPage } from "@/components/plans/plans-page";
import { CONTROL_PRICE } from "@/content/plans";
import { site } from "@/content/site";
import { meta } from "@/lib/seo";

export const metadata = meta({
  title: "Planes: Gratis, Control y servicios con asesor | ECC",
  description: `Planes de la plataforma de cumplimiento para ecommerce: Gratis, Control (${CONTROL_PRICE.monthly} €/mes o ${CONTROL_PRICE.yearly} €/año sin IVA), Gestión con asesor y Empresa a medida.`,
  path: "/planes/",
  index: true,
  languages: { "es-ES": `${site.url}/planes/`, en: `${site.url}/en/plans/`, "x-default": `${site.url}/planes/` },
});

/**
 * /planes está bajo la CSP estricta con nonce (src/lib/security/private-paths.ts): el nonce lo genera el proxy en cada petición
 * y Next solo lo pone en los scripts de una página renderizada por petición. `connection()` la saca del prerenderizado.
 */
export default async function Planes() {
  await connection();
  return <PlansPage locale="es" />;
}
