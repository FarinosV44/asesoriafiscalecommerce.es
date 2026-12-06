import { LegalPage } from "@/components/layout/legal-page";
import { meta } from "@/lib/seo";

export const metadata = meta({ title: "Política de cookies | European Commerce Compliance", description: "Qué cookies y almacenamiento local usa asesoriafiscalecommerce.es y cómo gestionar tu consentimiento.", path: "/cookies/", index: false });

export default function Page() {
  return (
    <LegalPage title="Política de cookies" path="/cookies/">
      <p>Este sitio no instala cookies de publicidad. Las de analítica solo se instalan si las aceptas.</p>
      <h2>Cookies funcionales</h2>
      <p>No necesitan consentimiento porque son imprescindibles para prestar lo que pides. Las usa la plataforma (acceso, registro y área privada), no el sitio público.</p>
      <ul>
        <li><code>ecc_lang</code> (cookie propia, un año, solo la lee el servidor): guarda el idioma de la plataforma que has elegido, inglés o español.</li>
        <li><code>ecc_entity</code> (cookie propia, un año, httpOnly, ruta <code>/app</code>, solo la lee el servidor): recuerda cuál de tus empresas tienes abierta en el área privada. Es una preferencia: el servidor comprueba cada vez que sigues siendo miembro de esa empresa.</li>
        <li><code>__Host-ecc_invite</code> (cookie propia, httpOnly, segura, ruta <code>/</code>, dos horas, solo la lee el servidor; en un entorno local sin https se llama <code>ecc_invite</code>): guarda el código de la invitación a una empresa que has abierto desde el correo mientras inicias sesión o creas tu cuenta. Es estrictamente necesaria para aceptar la invitación; se borra al aceptarla y caduca sola a las dos horas.</li>
        <li>Cookies de sesión de Supabase Auth (cookie propia, solo se envían por conexión cifrada): mantienen abierta tu sesión una vez que entras en tu cuenta. No se instalan antes de entrar ni de registrarte.</li>
      </ul>
      <h2>Almacenamiento técnico</h2>
      <ul>
        <li><code>ecc-consent-v1</code> (localStorage): guarda tu elección sobre cookies.</li>
        <li><code>ecc-quote</code>, <code>ecc-diagnosis</code>, <code>ecc-entry</code> (sessionStorage): conservan las opciones del formulario, el resultado de una herramienta y la página de entrada mientras dura la visita. Se borran al cerrar el navegador.</li>
      </ul>
      <h2>Analítica</h2>
      <p>Si aceptas la analítica usamos Google Analytics 4 (Google Ireland Ltd.) con IP anonimizada y sin señales publicitarias. Instala las cookies <code>_ga</code> y <code>_ga_&lt;id&gt;</code>, que duran hasta dos años. No enviamos a Google tu nombre, correo, teléfono ni lo que escribes en los formularios.</p>
      <h2>Cómo cambiar tu elección</h2>
      <p>Borra el almacenamiento del sitio desde la configuración de tu navegador y el aviso volverá a aparecer.</p>
    </LegalPage>
  );
}
