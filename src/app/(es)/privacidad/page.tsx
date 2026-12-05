import Link from "next/link";
import { LegalPage } from "@/components/layout/legal-page";
import { legalPaths } from "@/content/legal/paths";
import { site } from "@/content/site";
import { meta } from "@/lib/seo";

export const metadata = meta({ title: "Política de privacidad | European Commerce Compliance", description: "Cómo tratamos los datos que nos envías al pedir presupuesto o contactar: responsable, finalidad, base jurídica, plazos y derechos.", path: "/privacidad/", index: false });

export default function Page() {
  return (
    <LegalPage title="Política de privacidad" path="/privacidad/">
            <h2>Responsable</h2>
      <p>{site.provider.legalName}, NIF {site.provider.taxId}, {site.provider.address}. Contacto: {site.email}.</p>
      <h2>Qué datos tratamos y para qué</h2>
      <p>Los que nos das en los formularios (nombre, correo, teléfono, empresa y la información de tu consulta, incluido, si lo autorizas, el resultado de una herramienta gratuita) para responder a tu solicitud y preparar un presupuesto. Base jurídica: aplicación de medidas precontractuales a petición tuya (art. 6.1.b RGPD).</p>
      <p>Si nos pides que te avisemos cuando abra la plataforma, usamos tu nombre y tu correo solo para ese aviso. Base jurídica: tu petición (art. 6.1.b RGPD). Puedes pedir que lo borremos en cualquier momento.</p>
      <p>Si marcas la casilla correspondiente, te enviaremos novedades normativas y comerciales. Base jurídica: tu consentimiento, que puedes retirar en cualquier momento.</p>
      <h2>Conservación</h2>
      <p>Las solicitudes que no se conviertan en encargo se conservan como máximo doce meses; las de aviso de apertura de la plataforma, hasta enviar el aviso y nunca más de doce meses. Si contratas, se aplican los plazos legales de la relación profesional.</p>
      <h2>Destinatarios</h2>
      <p>No cedemos tus datos salvo obligación legal. Si tu caso requiere un profesional en otro país, te lo pediremos antes. Usamos proveedores con contrato de encargo de tratamiento: Hostinger para el alojamiento y Resend para el envío de correos. Resend puede tratar datos en Estados Unidos con las garantías del artículo 46 del RGPD.</p>
      <h2>Plataforma, condiciones y encargo de tratamiento</h2>
      <p>
        Si usas la plataforma, se aplican las <Link href={legalPaths.terms.es} className="text-coral-700 underline">condiciones de uso y contratación</Link>. Los datos personales de terceros que subas (ventas importadas, documentos) los tratamos por cuenta de tu empresa conforme al{" "}
        <Link href={legalPaths.dpa.es} className="text-coral-700 underline">contrato de encargo de tratamiento</Link>, que incluye la lista de subencargados.
      </p>
      <h2>Tus derechos</h2>
      <p>Acceso, rectificación, supresión, oposición, limitación y portabilidad escribiendo a {site.email}. También puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es).</p>
      <h2>Herramientas gratuitas</h2>
      <p>Las respuestas de las herramientas se procesan en tu navegador y no se envían a ningún servidor salvo que decidas adjuntarlas a una solicitud.</p>
    </LegalPage>
  );
}
