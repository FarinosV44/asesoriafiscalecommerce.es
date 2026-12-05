import { site } from "../site";
import { legalPaths } from "./paths";
import type { LegalDoc, LegalLocale, LegalProcessor } from "./types";

/**
 * Contrato de encargo de tratamiento (art. 28 RGPD) para clientes empresa cuyos datos trata ECC por su cuenta
 * (ventas importadas, documentos, encargos). Los subencargados salen de lo que consta en el repositorio
 * (docs/EMAIL.md, docs/APP-DESIGN.md, docs/LAUNCH-PLAN.md, política de privacidad y de cookies). Todo dato de región o de
 * entidad contratante que no se haya podido confirmar sale como «a verificar»: el propietario lo confirma con cada
 * proveedor antes de abrir. Pendiente de revisión jurídica (docs/LEGAL-REVIEW.md).
 */
const TBD_ES = "A verificar";
const TBD_EN = "To verify";

function processorsEs(): LegalProcessor[] {
  return [
    {
      name: "Supabase",
      purpose: "Base de datos, autenticación y almacenamiento privado de archivos de la plataforma.",
      data: "Datos de la cuenta, de las empresas, de los registros fiscales, de las ventas importadas, documentos subidos y registro de correos enviados.",
      region: `${TBD_ES}. Está previsto un proyecto propio de ECC en la Unión Europea; la región se confirma al crearlo.`,
      status: "A verificar: región del proyecto, entidad contratante y acuerdo de tratamiento aceptado.",
    },
    {
      name: "Stripe",
      purpose: "Cobro de suscripciones, honorarios y ofertas; facturas e impuestos.",
      data: "Nombre o razón social, correo, país, NIF-IVA, datos de facturación e importes. Los datos de la tarjeta los recoge Stripe; ECC no los guarda.",
      region: `${TBD_ES}. Stripe trata datos dentro y fuera del Espacio Económico Europeo; se confirman las garantías de transferencia.`,
      status: "A verificar: entidad contratante, garantías de transferencia y reparto de funciones (Stripe también trata algunos datos como responsable propio por sus obligaciones regulatorias).",
    },
    {
      name: "Resend",
      purpose: "Envío de los correos de la plataforma (bienvenida, avisos de seguridad, ofertas, facturas y avisos del servicio).",
      data: "Dirección de correo, nombre cuando lo hay y contenido del mensaje.",
      region: `${TBD_ES}. El plan es configurar el dominio en la región de la Unión Europea; la política de privacidad recoge que Resend puede tratar datos en Estados Unidos con las garantías del artículo 46 del RGPD.`,
      status: "A verificar: región configurada en la cuenta y acuerdo de tratamiento aceptado en su panel.",
    },
    {
      name: "Google",
      purpose: "Inicio de sesión con Google para quien lo elija.",
      data: "Identificador de la cuenta de Google, nombre y correo. No se envía a Google ningún dato de ventas ni documentos.",
      region: `${TBD_ES}. Google trata datos dentro y fuera del Espacio Económico Europeo; se confirman las garantías.`,
      status: "A verificar: entidad contratante (Google Ireland Limited, según la política de cookies) y garantías de transferencia. La analítica de Google (GA4) de las páginas públicas solo se activa con consentimiento y se describe en la política de cookies; no trata el contenido de los clientes.",
    },
    {
      name: "Hostinger",
      purpose: "Alojamiento y ejecución de la aplicación web.",
      data: "Los datos que pasan por la aplicación mientras se ejecuta (peticiones, registros técnicos). Los datos de los clientes se guardan en Supabase.",
      region: `${TBD_ES}. Se confirma la ubicación del centro de datos del plan contratado.`,
      status: "A verificar: entidad contratante, ubicación del centro de datos y acuerdo de tratamiento.",
    },
  ];
}

function processorsEn(): LegalProcessor[] {
  return [
    {
      name: "Supabase",
      purpose: "Database, authentication and private file storage for the platform.",
      data: "Account data, company data, tax registrations, imported sales, uploaded documents and the log of emails sent.",
      region: `${TBD_EN}. ECC plans its own project in the European Union; the region is confirmed when it is created.`,
      status: "To verify: project region, contracting entity and the processing agreement accepted.",
    },
    {
      name: "Stripe",
      purpose: "Collecting subscriptions, fees and offers; invoices and taxes.",
      data: "Name or company name, email, country, VAT number, billing details and amounts. Stripe collects card details; ECC does not store them.",
      region: `${TBD_EN}. Stripe processes data inside and outside the European Economic Area; the transfer safeguards are confirmed.`,
      status: "To verify: contracting entity, transfer safeguards and split of roles (Stripe also processes some data as a controller in its own right because of its regulatory duties).",
    },
    {
      name: "Resend",
      purpose: "Sending the platform's emails (welcome, security notices, offers, invoices and service notices).",
      data: "Email address, name where there is one, and the content of the message.",
      region: `${TBD_EN}. The plan is to set up the domain in the European Union region; the privacy policy states that Resend may process data in the United States with the safeguards of Article 46 GDPR.`,
      status: "To verify: region configured in the account and the processing agreement accepted in its dashboard.",
    },
    {
      name: "Google",
      purpose: "Sign-in with Google for those who choose it.",
      data: "Google account identifier, name and email. No sales data or documents are sent to Google.",
      region: `${TBD_EN}. Google processes data inside and outside the European Economic Area; the safeguards are confirmed.`,
      status: "To verify: contracting entity (Google Ireland Limited, according to the cookie policy) and transfer safeguards. Google Analytics (GA4) on the public pages is only switched on with consent and is described in the cookie policy; it does not process customer content.",
    },
    {
      name: "Hostinger",
      purpose: "Hosting and running the web application.",
      data: "Data that passes through the application while it runs (requests, technical logs). Customer data is stored in Supabase.",
      region: `${TBD_EN}. The location of the data centre of the plan in use is confirmed.`,
      status: "To verify: contracting entity, data centre location and processing agreement.",
    },
  ];
}

function es(): LegalDoc {
  const p = site.provider;
  return {
    title: "Contrato de encargo de tratamiento de datos",
    lead: "Este contrato (art. 28 del Reglamento general de protección de datos) completa las condiciones de uso y contratación de la plataforma. Se aplica cuando ECC trata datos personales por cuenta de una empresa cliente.",
    sections: [
      {
        id: "ambito",
        h2: "Cuándo se aplica",
        p: [
          "Se aplica a los datos personales que tu empresa sube o genera en la plataforma y que ECC trata por su cuenta para prestarle el servicio: ventas importadas, documentos y la información de los encargos.",
          `No se aplica a los datos que ECC trata como responsable: los de tu cuenta, la facturación, las solicitudes y la seguridad del servicio. Esos se rigen por la política de privacidad (${site.url}/privacidad/).`,
        ],
        lawyer: "Si el contrato se limita a la plataforma o también cubre los encargos profesionales (Gestión), en los que el abogado puede actuar como responsable por su deber de secreto y sus obligaciones colegiales.",
      },
      {
        id: "partes",
        h2: "Partes",
        p: [
          "Responsable del tratamiento: la empresa titular de la cuenta (el cliente), que decide para qué y cómo se usan los datos.",
          `Encargado del tratamiento: ${p.legalName}, NIF ${p.taxId}, ${p.address}. Contacto: ${site.email}.`,
        ],
      },
      {
        id: "objeto",
        h2: "Objeto, naturaleza y finalidad",
        p: [
          "ECC trata los datos solo para prestar la plataforma y los encargos que el cliente contrate: alojarlos, organizarlos, calcular estimaciones a partir de ellos, mostrarlos al cliente y a sus usuarios y, en los encargos profesionales, preparar los trámites que el cliente encarga.",
        ],
      },
      {
        id: "duracion",
        h2: "Duración",
        p: ["Mientras el cliente tenga cuenta o un encargo en vigor, y hasta que se devuelvan o supriman los datos según la sección sobre el fin del encargo."],
      },
      {
        id: "datos",
        h2: "Datos y personas afectadas",
        bullets: [
          "Personas: usuarios y administradores de la empresa cliente, personas de contacto de sus registros fiscales y, si los archivos importados los incluyen, sus compradores.",
          "Datos: identificación y contacto; datos de pedidos como país, fecha, importe e identificador; y los documentos que el cliente suba (certificados, mandatos, justificantes).",
          "No se tratan categorías especiales de datos (art. 9 RGPD) ni datos de condenas e infracciones. No las subas.",
        ],
        p: [
          "El cliente se compromete a subir solo los datos personales necesarios y, cuando pueda, a quitar de los archivos de ventas las columnas con nombres, direcciones o correos de compradores antes de importarlos.",
        ],
        lawyer: "Confirmar las categorías de datos con el diseño final de las importaciones (Amazon y Shopify, unidad IMPORTS): los informes reales todavía no se han revisado y no consta qué columnas traen. Confirmar también si se conserva el archivo original o solo los agregados.",
      },
      {
        id: "obligaciones",
        h2: "Obligaciones de ECC como encargado",
        p: ["ECC se compromete a:"],
        bullets: [
          "tratar los datos solo siguiendo las instrucciones documentadas del cliente, que son estas condiciones, este contrato, el uso que haga de la plataforma y las instrucciones escritas que dé; si cree que una instrucción infringe la normativa de protección de datos, se lo comunicará;",
          "no usar los datos para fines propios distintos de prestar el servicio;",
          "garantizar que las personas autorizadas a tratar los datos están obligadas a confidencialidad, incluido el secreto profesional cuando corresponda;",
          "aplicar las medidas de seguridad del apartado siguiente (art. 32 RGPD);",
          "respetar las condiciones para contratar subencargados que se indican más abajo;",
          "asistir al cliente, con medidas técnicas y organizativas adecuadas, para atender los derechos de las personas afectadas: si recibe una solicitud de una persona sobre datos del cliente, se la trasladará sin dilación indebida y no la responderá por su cuenta;",
          "asistir al cliente en el cumplimiento de los artículos 32 a 36 del RGPD (seguridad, notificación de violaciones, evaluaciones de impacto y consulta previa), teniendo en cuenta la información de que disponga;",
          "notificar al cliente las violaciones de seguridad que afecten a sus datos sin dilación indebida y [en todo caso en un máximo de 48 horas desde que tenga conocimiento], con la información de que disponga;",
          "al terminar el servicio, suprimir o devolver los datos, a elección del cliente, y borrar las copias salvo que la ley exija conservarlas;",
          "poner a disposición del cliente la información necesaria para demostrar que cumple este contrato y permitir auditorías razonables, con preaviso y de forma que no perjudique a otros clientes.",
        ],
        lawyer: "Plazo de notificación de violaciones (se propone 48 horas: confirmar), régimen y coste de las auditorías, y que ECC no responda las solicitudes de derechos por su cuenta.",
      },
      {
        id: "subencargados",
        h2: "Subencargados",
        p: [
          "El cliente da una autorización general para que ECC use los subencargados de esta lista. ECC avisará al cliente de cualquier alta o sustitución con al menos [30] días de antelación, por correo o en la plataforma, para que pueda oponerse. Si el cliente se opone con motivos fundados y no hay alternativa razonable, podrá dar de baja el servicio.",
          "ECC firma con cada subencargado un contrato que le impone las mismas obligaciones de protección de datos que este contrato y responde ante el cliente si el subencargado las incumple.",
          "Lo que no se haya podido confirmar con la documentación del proveedor figura como «a verificar» y se actualiza aquí antes de que la plataforma abra al público.",
        ],
        processors: processorsEs(),
        lawyer: "Plazo de preaviso y derecho de oposición. El propietario confirma región y entidad contratante de cada proveedor y acepta su acuerdo de tratamiento; hasta entonces la lista queda «a verificar».",
      },
      {
        id: "transferencias",
        h2: "Transferencias internacionales",
        p: [
          "ECC no transfiere los datos fuera del Espacio Económico Europeo salvo que sea necesario para prestar el servicio y exista una garantía adecuada del capítulo V del RGPD (decisión de adecuación o cláusulas contractuales tipo). Las transferencias que ya se prevén son las de la lista de subencargados, cuyo estado figura en ella.",
        ],
        lawyer: "Garantías concretas de cada transferencia (Resend, Stripe y Google) y su documentación.",
      },
      {
        id: "seguridad",
        h2: "Medidas de seguridad",
        p: ["ECC aplica medidas técnicas y organizativas adecuadas al riesgo. Entre ellas:"],
        bullets: [
          "separación de los datos de cada empresa en la base de datos mediante políticas de seguridad por fila, de modo que una cuenta no puede leer los datos de otra;",
          "almacenamiento privado de documentos, accesible solo a quienes tienen acceso a esa empresa;",
          "acceso mediante sesión autenticada, con segundo factor de autenticación disponible;",
          "acceso del personal limitado a lo necesario y operaciones de administración con registro;",
          "comunicaciones cifradas entre el navegador y la plataforma.",
        ],
        lawyer: "Revisar con el propietario que cada medida está implantada el día de abrir (este resumen describe el diseño de la plataforma, no se ha auditado contra el entorno real) y completar con un anexo técnico si el cliente lo exige.",
      },
      {
        id: "responsabilidad",
        h2: "Responsabilidad",
        p: [
          "Cada parte responde conforme al RGPD y a la ley aplicable.",
          "[Reparto y límite de responsabilidad entre responsable y encargado: pendiente de redacción por el letrado.]",
        ],
        lawyer: "Marcador de posición: reparto de responsabilidad y su límite, coordinado con la cláusula de responsabilidad de las condiciones y con el seguro.",
      },
      {
        id: "fin",
        h2: "Fin del encargo",
        p: [
          "Al terminar la cuenta o el encargo, el cliente puede pedir la devolución de sus datos o su supresión. ECC los suprime o devuelve en un plazo de [30] días y borra las copias, salvo los datos que deba conservar por una obligación legal, que seguirán protegidos y no se tratarán para otros fines.",
          "El cliente puede exportar sus datos mientras tenga acceso a la plataforma [y durante el periodo de gracia posterior a la baja].",
        ],
        lawyer: "Plazos de devolución, supresión y periodo de gracia: preguntas abiertas del propietario, todavía sin decidir. También los plazos de conservación legal de lo probatorio.",
      },
      {
        id: "aceptacion",
        h2: "Aceptación y prelación",
        p: [
          `Este contrato se acepta junto con las condiciones de uso y contratación (${site.url}${legalPaths.terms.es}), al crear la cuenta. Si el cliente necesita una copia firmada, puede pedirla a ${site.email}.`,
          "En lo relativo al tratamiento de datos personales, si hay contradicción entre este contrato y las condiciones, prevalece este contrato.",
        ],
        lawyer: "Que la aceptación electrónica conjunta basta para el art. 28.3 RGPD (contrato por escrito, incluido el formato electrónico) y la prelación.",
      },
      {
        id: "ley",
        h2: "Ley aplicable",
        p: ["Este contrato se rige por la ley española y por el RGPD. Hay versión en español y en inglés; si difieren, prevalece la española."],
        lawyer: "Jurisdicción y qué versión prevalece (coherente con las condiciones).",
      },
    ],
  };
}

function en(): LegalDoc {
  const p = site.provider;
  return {
    title: "Data processing agreement",
    lead: "This agreement (Article 28 of the General Data Protection Regulation) supplements the terms of use and contracting for the platform. It applies when ECC processes personal data on behalf of a business customer.",
    sections: [
      {
        id: "ambito",
        h2: "When it applies",
        p: [
          "It applies to the personal data that your business uploads or generates on the platform and that ECC processes on its behalf to provide the service: imported sales, documents and the information in engagements.",
          `It does not apply to data that ECC processes as controller: your account, billing, enquiries and the security of the service. Those are governed by the privacy policy (${site.url}/en/privacy-notice/).`,
        ],
        lawyer: "Whether the agreement is limited to the platform or also covers professional engagements (Managed), where the lawyer may act as controller because of professional secrecy and bar obligations.",
      },
      {
        id: "partes",
        h2: "Parties",
        p: [
          "Controller: the business that owns the account (the customer), which decides why and how the data is used.",
          `Processor: ${p.legalName}, tax ID ${p.taxId}, ${p.address}. Contact: ${site.email}.`,
        ],
      },
      {
        id: "objeto",
        h2: "Subject matter, nature and purpose",
        p: [
          "ECC processes the data only to provide the platform and the engagements the customer buys: hosting it, organising it, calculating estimates from it, showing it to the customer and its users and, in professional engagements, preparing the formalities the customer has instructed.",
        ],
      },
      {
        id: "duracion",
        h2: "Duration",
        p: ["For as long as the customer has an account or an engagement in force, and until the data is returned or deleted as set out in the section on the end of the engagement."],
      },
      {
        id: "datos",
        h2: "Data and people concerned",
        bullets: [
          "People: users and administrators of the customer business, contact persons for its tax registrations and, if the imported files include them, its buyers.",
          "Data: identification and contact details; order data such as country, date, amount and identifier; and the documents the customer uploads (certificates, mandates, proofs).",
          "No special categories of data (Article 9 GDPR) and no data about criminal convictions and offences are processed. Do not upload them.",
        ],
        p: [
          "The customer agrees to upload only the personal data that is needed and, where it can, to remove columns with buyers' names, addresses or emails from sales files before importing them.",
        ],
        lawyer: "Confirm the categories of data against the final design of the imports (Amazon and Shopify, unit IMPORTS): the real reports have not been reviewed yet and it is not known which columns they carry. Also confirm whether the original file is kept or only the aggregates.",
      },
      {
        id: "obligaciones",
        h2: "ECC's obligations as processor",
        p: ["ECC undertakes to:"],
        bullets: [
          "process the data only on the customer's documented instructions, which are the terms, this agreement, the customer's use of the platform and any written instructions it gives; if it believes an instruction infringes data protection law, it will tell the customer;",
          "not use the data for its own purposes other than providing the service;",
          "ensure that the people authorised to process the data are bound by confidentiality, including professional secrecy where it applies;",
          "apply the security measures in the following section (Article 32 GDPR);",
          "respect the conditions for engaging sub-processors set out below;",
          "assist the customer, with appropriate technical and organisational measures, in responding to data subjects' rights: if it receives a request from an individual about the customer's data, it will pass it on without undue delay and will not answer it on its own;",
          "assist the customer in complying with Articles 32 to 36 GDPR (security, breach notification, impact assessments and prior consultation), taking into account the information available to it;",
          "notify the customer of security breaches affecting its data without undue delay and [in any case within 48 hours of becoming aware], with the information available;",
          "at the end of the service, delete or return the data, at the customer's choice, and delete existing copies unless the law requires them to be kept;",
          "make available to the customer the information needed to show compliance with this agreement and allow reasonable audits, on notice and in a way that does not harm other customers.",
        ],
        lawyer: "Breach notification period (48 hours proposed: confirm), audit regime and cost, and that ECC does not answer rights requests on its own.",
      },
      {
        id: "subencargados",
        h2: "Sub-processors",
        p: [
          "The customer gives general authorisation for ECC to use the sub-processors on this list. ECC will tell the customer of any addition or replacement at least [30] days beforehand, by email or on the platform, so that it can object. If the customer objects on reasonable grounds and there is no reasonable alternative, it may close the service.",
          "ECC signs with each sub-processor a contract that imposes the same data protection obligations as this agreement and remains liable to the customer if the sub-processor fails to meet them.",
          "Anything that could not be confirmed from the provider's documentation is marked \"to verify\" and will be updated here before the platform opens to the public.",
        ],
        processors: processorsEn(),
        lawyer: "Notice period and right to object. The owner confirms the region and contracting entity of each provider and accepts its processing agreement; until then the list stays \"to verify\".",
      },
      {
        id: "transferencias",
        h2: "International transfers",
        p: [
          "ECC does not transfer the data outside the European Economic Area unless it is needed to provide the service and an adequate safeguard under Chapter V GDPR exists (an adequacy decision or standard contractual clauses). The transfers already foreseen are those in the sub-processor list, whose status is shown there.",
        ],
        lawyer: "The specific safeguard for each transfer (Resend, Stripe and Google) and its documentation.",
      },
      {
        id: "seguridad",
        h2: "Security measures",
        p: ["ECC applies technical and organisational measures appropriate to the risk. They include:"],
        bullets: [
          "separation of each company's data in the database through row-level security policies, so that one account cannot read another's data;",
          "private document storage, accessible only to those who have access to that company;",
          "access through an authenticated session, with two-factor authentication available;",
          "staff access limited to what is needed and administrative operations that are logged;",
          "encrypted communications between the browser and the platform.",
        ],
        lawyer: "Check with the owner that each measure is in place on the day of opening (this summary describes the platform's design and has not been audited against the real environment) and add a technical annex if the customer requires one.",
      },
      {
        id: "responsabilidad",
        h2: "Liability",
        p: [
          "Each party is liable under the GDPR and the applicable law.",
          "[Allocation and cap of liability between controller and processor: pending drafting by the lawyer.]",
        ],
        lawyer: "Placeholder: allocation of liability and its cap, aligned with the liability clause in the terms and with the insurance.",
      },
      {
        id: "fin",
        h2: "End of the engagement",
        p: [
          "When the account or the engagement ends, the customer may ask for its data to be returned or deleted. ECC deletes or returns it within [30] days and deletes copies, except for data it must keep under a legal obligation, which stays protected and is not processed for other purposes.",
          "The customer can export its data while it has access to the platform [and during the grace period after closure].",
        ],
        lawyer: "Return, deletion and grace periods: open questions for the owner, not yet decided. Also the legal retention periods for evidential material.",
      },
      {
        id: "aceptacion",
        h2: "Acceptance and precedence",
        p: [
          `This agreement is accepted together with the terms of use and contracting (${site.url}${legalPaths.terms.en}), when the account is created. If the customer needs a signed copy, it can ask for one at ${site.email}.`,
          "As regards the processing of personal data, if this agreement and the terms conflict, this agreement prevails.",
        ],
        lawyer: "Whether joint electronic acceptance satisfies Article 28(3) GDPR (a written contract, including in electronic form) and the order of precedence.",
      },
      {
        id: "ley",
        h2: "Governing law",
        p: ["This agreement is governed by Spanish law and the GDPR. There is a Spanish and an English version; if they differ, the Spanish one prevails."],
        lawyer: "Jurisdiction and which version prevails (consistent with the terms).",
      },
    ],
  };
}

export const dpaDoc: Record<LegalLocale, () => LegalDoc> = { es, en };
