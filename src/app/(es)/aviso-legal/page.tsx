import { LegalPage } from "@/components/layout/legal-page";
import { site } from "@/content/site";
import { meta } from "@/lib/seo";

export const metadata = meta({ title: "Aviso legal | European Commerce Compliance", description: "Información general del titular del sitio web asesoriafiscalecommerce.es conforme al artículo 10 de la Ley 34/2002 (LSSI).", path: "/aviso-legal/", index: true });

export default function Page() {
  const p = site.provider;
  return (
    <LegalPage title="Aviso legal" path="/aviso-legal/">
      <h2>Titular del sitio web</h2>
      <ul>
        <li>Titular: {p.legalName} ({p.tradeName})</li>
        <li>NIF: {p.taxId}</li>
        <li>Domicilio: {p.address}</li>
        {p.registry ? <li>Datos registrales: {p.registry}</li> : null}
        <li>{p.lawyerRole}: {p.lawyer}</li>
        <li>Correo: {site.email} · Teléfono: {site.phone}</li>
        <li>Marca comercial: {p.brand}</li>
      </ul>
      <h2>Profesión regulada</h2>
      <p>
        Letrado responsable: {p.lawyer}, abogado colegiado n.º {p.barNumber} del {p.bar}. Título: Licenciado en Derecho, expedido en España. Está sujeto al Estatuto General de la Abogacía Española (Real Decreto 135/2021) y al Código Deontológico de la Abogacía Española, disponibles en{" "}
        <a href="https://www.abogacia.es/" rel="noopener noreferrer" target="_blank" className="underline">abogacia.es</a>.
      </p>
      <h2>Seguro de responsabilidad civil profesional</h2>
      <p>
        El letrado responsable tiene contratado un seguro de responsabilidad civil profesional con {p.insurance.insurer} para la {p.insurance.scope}, con un límite de {p.insurance.limit}, vigente hasta el 1 de julio de 2027. {p.insurance.company}
      </p>
      <p>Los servicios jurídicos los presta {site.legalBacking}. Algunos trámites en otros países se coordinan con profesionales locales, que se identifican al cliente antes de empezar.</p>
      <h2>Objeto</h2>
      <p>Este sitio informa sobre servicios fiscales, regulatorios y jurídicos para empresas de comercio electrónico y permite solicitar presupuesto. Los contenidos y las herramientas gratuitas tienen carácter informativo y orientativo; no constituyen asesoramiento sobre un caso concreto.</p>
      <h2>Propiedad intelectual</h2>
      <p>Los textos, diseños, logotipos y código de este sitio pertenecen a su titular o se usan con licencia. No se permite su reproducción sin autorización.</p>
      <h2>Legislación aplicable</h2>
      <p>Este sitio se rige por la legislación española.</p>
    </LegalPage>
  );
}
