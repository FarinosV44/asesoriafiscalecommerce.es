import { LegalPage } from "@/components/layout/legal-page";
import { site } from "@/content/site";
import { meta } from "@/lib/seo";

export const metadata = meta({ title: "Aviso legal | European Commerce Compliance", description: "Información general del titular del sitio web asesoriafiscalecommerce.es conforme al artículo 10 de la Ley 34/2002 (LSSI).", path: "/aviso-legal/", index: false });

export default function Page() {
  const p = site.provider;
  return (
    <LegalPage title="Aviso legal" path="/aviso-legal/">
      <h2>Titular del sitio web</h2>
      <ul>
        <li>Titular: {p.legalName}</li>
        <li>NIF: {p.taxId}</li>
        <li>Domicilio: {p.address}</li>
        <li>Datos registrales: {p.registry}</li>
        <li>Correo: {site.email} · Teléfono: {site.phone}</li>
      </ul>
      <p>Nombre comercial: {site.name}. Servicios jurídicos prestados por {site.legalBacking}.</p>
      <h2>Objeto</h2>
      <p>Este sitio informa sobre servicios fiscales, regulatorios y jurídicos para empresas de comercio electrónico y permite solicitar presupuesto. Los contenidos y las herramientas gratuitas tienen carácter informativo y orientativo; no constituyen asesoramiento sobre un caso concreto.</p>
      <h2>Propiedad intelectual</h2>
      <p>Los textos, diseños, logotipos y código de este sitio pertenecen a su titular o se usan con licencia. No se permite su reproducción sin autorización.</p>
      <h2>Legislación aplicable</h2>
      <p>Este sitio se rige por la legislación española.</p>
    </LegalPage>
  );
}
