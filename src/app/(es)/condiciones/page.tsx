import { LegalDocument } from "@/components/layout/legal-document";
import { legalAlternates, legalPaths } from "@/content/legal/paths";
import { legalDocsPublished } from "@/content/legal/visibility";
import { meta } from "@/lib/seo";

export const metadata = meta({
  title: "Condiciones de uso y contratación | European Commerce Compliance",
  description: "Condiciones de la plataforma de ECC: cuenta, planes, suscripción y cancelación, ofertas personalizadas y alcance de las estimaciones.",
  path: legalPaths.terms.es,
  index: legalDocsPublished(),
  languages: legalAlternates("terms"),
});

export default function Page() {
  return <LegalDocument docKey="terms" locale="es" />;
}
