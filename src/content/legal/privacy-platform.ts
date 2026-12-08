import { site } from "../site";
import type { LegalLocale } from "./types";

/**
 * Parte de la política de privacidad que cubre la plataforma (área privada, D-062): cuenta, inicio de sesión con Google,
 * proveedores, bases jurídicas, conservación, derechos y papel de encargado. La leen la página española
 * (src/app/(es)/privacidad/page.tsx) y el aviso inglés (src/content/intl/privacy.ts), para que no se separen.
 * Pendiente de revisión jurídica (docs/LEGAL-REVIEW.md, «Privacidad de la plataforma»). No se ha subido
 * `PRIVACY_POLICY_VERSION`: hacerlo exige decisión del propietario y del letrado y la migración de aceptación de la política.
 * Cada dato de este texto sale de lo que existe en el repositorio (supabase/migrations, docs/EMAIL.md, docs/APP-DESIGN.md);
 * lo que no consta (acuerdos de tratamiento, ubicación de servidores, plazo del registro de auditoría) se dice como pendiente.
 */
export type PrivacyPlatformSection = { h2: string; p: string[] };

/**
 * Excepción a «las herramientas gratuitas se procesan en tu navegador»: el comprobador de números de IVA (VIES). Corrección de exactitud
 * (D-097): el número sale de tu navegador hacia nuestro servidor y de él al VIES de la Comisión Europea. Pendiente de revisión jurídica
 * (docs/LEGAL-REVIEW.md, «Vigilancia VIES y comprobador»). La leen la política española y la inglesa.
 */
export const privacyViesFree: Record<LegalLocale, string> = {
  es: "Excepción: el comprobador de números de IVA (VIES). El número que escribes sale de tu navegador hacia nuestro servidor y, desde él, hacia el VIES de la Comisión Europea, que lo consulta a la administración tributaria del Estado miembro correspondiente y nos devuelve el resultado. La Comisión Europea es la destinataria de la consulta y trata los datos según sus propias condiciones. Nosotros no guardamos el número ni la respuesta del VIES, ni los registramos. Para limitar los abusos, mantenemos tu dirección IP solo en la memoria del servidor durante diez minutos, y después se olvida.",
  en: "Exception: the VAT number checker (VIES). The number you type goes from your browser to our server and from there to VIES, the European Commission system, which queries the tax authority of the relevant member state and returns the result. The European Commission is the recipient of the query and handles the data under its own terms. We do not store or log the number or the answer from VIES. To limit abuse, we keep your IP address only in the server's memory for ten minutes, and then it is forgotten.",
};

export const privacyPlatform: Record<LegalLocale, () => PrivacyPlatformSection[]> = {
  es: () => [
    {
      h2: "Cookies de la plataforma",
      p: [
        "La plataforma (acceso, registro y área privada) usa solo cookies estrictamente necesarias, que no requieren consentimiento. Son propias, las lee únicamente el servidor y no se usan para publicidad ni analítica.",
        "ecc_lang (un año): recuerda el idioma de la plataforma que has elegido, inglés o español.",
        "ecc_entity (un año, httpOnly, ruta /app): recuerda cuál de tus empresas tienes abierta en el área privada. Es una preferencia: el servidor comprueba cada vez que sigues siendo miembro de esa empresa.",
        "__Host-ecc_invite (dos horas, httpOnly, segura, ruta /): guarda el código de la invitación a una empresa que has abierto desde el correo mientras inicias sesión o creas tu cuenta. Es estrictamente necesaria para aceptar la invitación, se borra al aceptarla y caduca sola a las dos horas.",
        "Las cookies de sesión de Supabase Auth mantienen abierta tu sesión una vez que entras en tu cuenta; solo se envían por conexión cifrada y no se instalan antes de entrar ni de registrarte.",
      ],
    },
    {
      h2: "Plataforma: cuenta, inicio de sesión y pagos",
      p: [
        "Si creas una cuenta en la plataforma, tratamos como responsables el correo, el nombre, el nombre de la empresa, el país de establecimiento y el NIF-IVA que nos das, tu idioma, tus consentimientos (con la versión y la fecha de lo que aceptas), los datos de acceso y seguridad (por ejemplo, los avisos de inicio de sesión y si has activado el segundo factor) y los datos de tu suscripción y de facturación. No vemos tu contraseña ni la guardamos en claro: la gestiona el sistema de autenticación.",
        "Si inicias sesión con Google, recibimos de Google el identificador de tu cuenta, tu nombre y tu correo. No enviamos a Google ningún dato de ventas ni documentos. Google trata los datos de tu cuenta de Google como responsable, según su propia política.",
        "Si usas la vigilancia VIES (plan Control), guardamos los números de IVA que nos pides vigilar (los tuyos y, si tienes un motivo legítimo para hacerlo, los de tus clientes y proveedores), el estado que figura en el VIES y la fecha de cada cambio. Una vez al día enviamos cada número al VIES de la Comisión Europea, que lo consulta a la administración tributaria del Estado miembro correspondiente y que es destinataria de la consulta. Cuando cambia el estado de un número, avisamos por correo a los propietarios y administradores de la empresa y también al equipo de ECC, con el número enmascarado, para poder ayudarte si lo necesitas. Si los números son de terceros, los tratamos por cuenta de tu empresa conforme al contrato de encargo de tratamiento. Si quitas un número que ya se había comprobado, conservamos su historial 30 días y después lo borramos; si quitas uno que nunca se comprobó, o borras la empresa o la cuenta, se borra de inmediato.",
        "Los pagos de planes, honorarios y ofertas los procesa Stripe. No guardamos los datos de tu tarjeta. Stripe actúa como encargado nuestro para cobrar y como responsable independiente de una parte de los datos (por ejemplo, para prevenir el fraude y cumplir sus propias obligaciones regulatorias), según su política de privacidad.",
      ],
    },
    {
      h2: "Datos de usuario de Google (inicio de sesión con Google)",
      p: [
        "Qué recibimos. Cuando eliges «Iniciar sesión con Google», pedimos a Google solo los permisos básicos openid, email y profile. Con ellos Google nos facilita el identificador de tu cuenta de Google, tu correo y si está verificado, tu nombre y, si la tienes, la dirección de tu foto de perfil. No pedimos acceso a Gmail, Google Drive, Contactos, Calendar ni a ningún otro servicio de Google, y no podemos leer ni cambiar nada de tu cuenta de Google.",
        "Para qué los usamos. Solo para crear tu cuenta en la plataforma, iniciar tu sesión y mostrar tu nombre y tu correo dentro de tu cuenta. No los usamos para publicidad, no los vendemos, no hacemos perfiles con ellos ni los usamos para entrenar modelos de inteligencia artificial.",
        "Con quién los compartimos. No compartimos los datos de usuario de Google con terceros, salvo con Supabase, el proveedor de autenticación y base de datos que guarda tu cuenta por cuenta nuestra como encargado. Solo podríamos comunicarlos cuando lo exija la ley.",
        "Cuánto tiempo los guardamos y cómo borrarlos. Los guardamos mientras exista tu cuenta. Si la borras, o nos lo pides en la dirección de contacto que figura en esta política, los eliminamos, salvo lo que debamos conservar por ley. También puedes retirarnos el acceso en cualquier momento desde la configuración de tu cuenta de Google (myaccount.google.com/permissions).",
        "El uso que ECC hace de la información recibida de las API de Google, y su transferencia a cualquier otra aplicación, se ajusta a la Política de datos de usuario de los servicios de API de Google (Google API Services User Data Policy), incluidos los requisitos de uso limitado (Limited Use).",
      ],
    },
    {
      h2: "Proveedores de la plataforma",
      p: [
        "Para prestar la plataforma usamos como encargados de tratamiento a Supabase (base de datos, autenticación y, cuando esa función esté disponible, almacenamiento de archivos), Hostinger (alojamiento de la aplicación), Resend (correos de la plataforma) y Stripe (pagos). Supabase y Resend son empresas de Estados Unidos y Hostinger puede tener su centro de datos fuera del Espacio Económico Europeo: las transferencias se amparan en las garantías del capítulo V del RGPD que se detallan en el contrato de encargo de tratamiento. El acuerdo de tratamiento con cada proveedor, la región de sus servidores y esas garantías están pendientes de verificar y se confirmarán antes de abrir la plataforma.",
      ],
    },
    {
      h2: "Bases jurídicas en la plataforma",
      p: [
        "Contrato (art. 6.1.b RGPD): crear y mantener tu cuenta, darte las funciones de tu plan (incluida la vigilancia VIES), cobrar y gestionar suscripciones y ofertas, y enviarte los avisos del servicio, también al equipo de ECC cuando cambia el estado de un número que vigilas.",
        "Obligación legal (art. 6.1.c RGPD): emitir facturas y cumplir las obligaciones contables y tributarias.",
        "Interés legítimo (art. 6.1.f RGPD): la seguridad de tu cuenta y de la plataforma, la prevención de abusos y del fraude y los registros de auditoría de las operaciones de administración.",
      ],
    },
    {
      h2: "Cuánto conservamos en la plataforma",
      p: [
        "Los datos de tu cuenta, mientras la tengas. Cuando la cierres, los eliminamos, salvo lo que la ley nos obligue a conservar.",
        "Los datos de facturación, durante los plazos que fijan las normas tributarias y mercantiles.",
        "Los números de la vigilancia VIES y su historial de estados, mientras los vigiles; 30 días tras quitar un número que ya se había comprobado, y al instante si borras la empresa o la cuenta.",
        "El registro de correos enviados guarda solo el tipo de correo, a quién corresponde, su estado y las fechas, no el destinatario ni el contenido, y se elimina a los doce meses.",
        "El registro de las operaciones de administración (quién las hizo, cuándo y sobre qué, sin datos fiscales ni contenido) se conserva el tiempo necesario para la seguridad y la auditoría; el plazo concreto se fijará antes de abrir la plataforma.",
      ],
    },
    {
      h2: "Tus derechos y nuestro papel de encargados",
      p: [
        `Puedes ejercer tus derechos de acceso, rectificación, supresión, oposición, limitación y portabilidad sobre los datos de tu cuenta escribiendo a ${site.email}, y reclamar ante la Agencia Española de Protección de Datos (aepd.es).`,
        "Si usas la plataforma como empresa y subes datos personales de terceros (por ejemplo, ventas o documentos), tu empresa es la responsable y ECC es encargada: los tratamos solo para prestarte el servicio y siguiendo tus instrucciones, conforme al contrato de encargo de tratamiento. Si una persona nos pide acceso a esos datos, se lo trasladamos a tu empresa.",
      ],
    },
  ],
  en: () => [
    {
      h2: "Platform cookies",
      p: [
        "The platform (sign-in, sign-up and private area) uses only strictly necessary cookies, which need no consent. They are our own, readable only by the server, and are not used for advertising or analytics.",
        "ecc_lang (one year): remembers the platform language you chose, English or Spanish.",
        "ecc_entity (one year, httpOnly, path /app): remembers which of your companies you have open in the private area. It is a preference: the server checks every time that you are still a member of that company.",
        "__Host-ecc_invite (two hours, httpOnly, secure, path /): holds the code of a company invitation you opened from the email while you sign in or create your account. It is strictly necessary to accept the invitation, is deleted when you accept it and expires by itself after two hours.",
        "The Supabase Auth session cookies keep you signed in once you are in your account; they are only sent over an encrypted connection and are not set before you sign in or sign up.",
      ],
    },
    {
      h2: "Platform: account, sign-in and payments",
      p: [
        "If you create an account on the platform, we process as controller the email, name, company name, country of establishment and VAT number you give us, your language, your consents (with the version and the date of what you accept), sign-in and security data (for example sign-in alerts and whether you have turned on two-factor authentication) and your subscription and billing data. We do not see your password and we do not store it in plain text: the authentication system manages it.",
        "If you sign in with Google, we receive from Google your account identifier, name and email. We send Google no sales data or documents. Google processes your Google account data as controller, under its own policy.",
        "If you use VIES monitoring (Control plan), we store the VAT numbers you ask us to watch (your own and, if you have a legitimate reason to do so, those of your customers and suppliers), the status shown in VIES and the date of each change. Once a day we send each number to VIES, the European Commission system, which queries the tax authority of the relevant member state and is the recipient of the query. When the status of a number changes, we email the owners and administrators of the company and also the ECC team, with the number masked, so that we can help you if you need it. If the numbers belong to third parties, we process them on behalf of your company under the data processing agreement. If you remove a number that was already checked, we keep its history for 30 days and then delete it; if you remove one that was never checked, or you delete the company or the account, it is deleted straight away.",
        "Payments for plans, fees and offers are processed by Stripe. We do not store your card details. Stripe acts as our processor to collect payments and as an independent controller for part of the data (for example to prevent fraud and meet its own regulatory duties), under its own privacy policy.",
      ],
    },
    {
      h2: "Google user data (Sign in with Google)",
      p: [
        "What we access. When you choose “Sign in with Google”, we ask Google only for the basic scopes openid, email and profile. With them Google shares your Google account identifier, your email address and whether it is verified, your name and, if you have one, the address of your profile picture. We do not request access to Gmail, Google Drive, Contacts, Calendar or any other Google service, and we cannot read or change anything in your Google account.",
        "How we use it. We use these data only to create your platform account, to sign you in and to show your name and email inside your account. We do not use them for advertising, we do not sell them, we do not use them to build profiles and we do not use them to train artificial intelligence models.",
        "Who we share it with. We do not share Google user data with third parties, except with Supabase, the authentication and database provider that stores your account for us as processor. We may disclose them only where the law requires it.",
        "How long we keep it and how to delete it. We keep these data while your account exists. If you delete your account, or ask us to by writing to the contact address given in this notice, we delete them, except what we must keep by law. You can also remove our access at any time in your Google account settings (myaccount.google.com/permissions).",
        "ECC’s use and transfer to any other app of information received from Google APIs will adhere to the Google API Services User Data Policy, including the Limited Use requirements.",
      ],
    },
    {
      h2: "Platform providers",
      p: [
        "To provide the platform we use as processors Supabase (database, authentication and, when that feature is available, file storage), Hostinger (hosting of the application), Resend (the platform's emails) and Stripe (payments). Supabase and Resend are United States companies and Hostinger may have its data centre outside the European Economic Area: transfers rely on the Chapter V GDPR safeguards set out in the data processing agreement. The processing agreement with each provider, the region of its servers and those safeguards are still to be verified and will be confirmed before the platform opens.",
      ],
    },
    {
      h2: "Legal bases on the platform",
      p: [
        "Contract (Article 6(1)(b) GDPR): creating and keeping your account, giving you the features of your plan (including VIES monitoring), collecting payment and managing subscriptions and offers, and sending you service notices, also to the ECC team when the status of a number you monitor changes.",
        "Legal obligation (Article 6(1)(c) GDPR): issuing invoices and meeting accounting and tax obligations.",
        "Legitimate interest (Article 6(1)(f) GDPR): the security of your account and of the platform, preventing abuse and fraud, and audit logs of administrative operations.",
      ],
    },
    {
      h2: "How long we keep data on the platform",
      p: [
        "Your account data, for as long as you have the account. When you close it, we delete the data, except what the law requires us to keep.",
        "Billing data, for the periods set by tax and commercial law.",
        "VIES monitoring numbers and their status history, while you monitor them; 30 days after you remove a number that was already checked, and immediately if you delete the company or the account.",
        "The log of emails sent keeps only the type of email, whom it belongs to, its status and the dates, not the recipient or the content, and is deleted after twelve months.",
        "The log of administrative operations (who did what, when and on what, with no tax data or content) is kept for as long as security and audit require; the specific period will be set before the platform opens.",
      ],
    },
    {
      h2: "Your rights, and our role as processor",
      p: [
        `You can exercise your rights of access, rectification, erasure, objection, restriction and portability over your account data by writing to ${site.email}, and you can complain to the Spanish Data Protection Agency (aepd.es) or to the authority of your own country.`,
        "If you use the platform as a business and upload personal data about third parties (for example sales or documents), your business is the controller and ECC is the processor: we process that data only to provide the service to you and on your instructions, under the data processing agreement. If an individual asks us for access to that data, we pass the request on to your business.",
      ],
    },
  ],
};
