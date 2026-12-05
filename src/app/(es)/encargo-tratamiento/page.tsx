import { LegalDocument } from "@/components/layout/legal-document";
import { legalAlternates, legalPaths } from "@/content/legal/paths";
import { legalDocsPublished } from "@/content/legal/visibility";
import { meta } from "@/lib/seo";

export const metadata = meta({
  title: "Contrato de encargo de tratamiento | European Commerce Compliance",
  description: "Contrato de encargo de tratamiento (art. 28 RGPD) para empresas cliente de la plataforma de ECC: datos, obligaciones, subencargados y fin del encargo.",
  path: legalPaths.dpa.es,
  index: legalDocsPublished(),
  languages: legalAlternates("dpa"),
});

export default function Page() {
  return <LegalDocument docKey="dpa" locale="es" />;
}
