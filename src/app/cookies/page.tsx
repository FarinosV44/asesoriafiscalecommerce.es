import { LegalPage } from "@/components/layout/legal-page";
import { meta } from "@/lib/seo";

export const metadata = meta({ title: "Política de cookies | European Commerce Compliance", description: "Qué cookies y almacenamiento local usa asesoriafiscalecommerce.es y cómo gestionar tu consentimiento.", path: "/cookies/", index: false });

export default function Page() {
  return (
    <LegalPage title="Política de cookies" path="/cookies/">
      <p>Hoy este sitio no instala cookies de analítica ni de publicidad.</p>
      <h2>Almacenamiento técnico</h2>
      <ul>
        <li><code>ecc-consent-v1</code> (localStorage): guarda tu elección sobre cookies.</li>
        <li><code>ecc-quote</code>, <code>ecc-diagnosis</code>, <code>ecc-entry</code> (sessionStorage): conservan las opciones del formulario, el resultado de una herramienta y la página de entrada mientras dura la visita. Se borran al cerrar el navegador.</li>
      </ul>
      <h2>Analítica</h2>
      <p>Si en el futuro activamos analítica, solo se cargará después de que la aceptes en el aviso de cookies, y esta página se actualizará con el detalle.</p>
      <h2>Cómo cambiar tu elección</h2>
      <p>Borra el almacenamiento del sitio desde la configuración de tu navegador y el aviso volverá a aparecer.</p>
    </LegalPage>
  );
}
