import { LegalDocument } from "@/components/layout/legal-document";
import { legalAlternates, legalPaths } from "@/content/legal/paths";
import { meta } from "@/lib/seo";

export const metadata = meta({
  title: "Condiciones de uso y contratación | European Commerce Compliance",
  description: "Condiciones de la plataforma de ECC: cuenta, planes Gratis, Control y Gestión, suscripción, cancelación, ofertas personalizadas y alcance de las estimaciones.",
  path: legalPaths.terms.es,
  index: true,
  languages: legalAlternates("terms"),
});

export default function Page() {
  return <LegalDocument docKey="terms" locale="es" />;
}
