import { site } from "../site";
import { legalPaths } from "./paths";
import type { LegalDoc, LegalLocale, LegalProcessor } from "./types";

/**
 * Contrato de encargo de tratamiento (art. 28 RGPD) para clientes empresa cuyos datos trata ECC por su cuenta. Los
 * subencargados son solo los que tocan contenido de clientes (Supabase, Hostinger y, si los correos llevan datos del
 * cliente, Resend). Stripe (cobros: ECC y Stripe, cada uno por su parte) y Google (inicio de sesión) están en la política de
 * privacidad, no aquí. Todo dato de región, entidad contratante o acuerdo de tratamiento que no se haya podido confirmar sale
 * como «a verificar»: el propietario lo confirma con cada proveedor antes de abrir. Pendiente de revisión jurídica
 * (docs/LEGAL-REVIEW.md). Texto y `TERMS_VERSION` van atados por un hash (tests/unit/legal-docs.test.ts).
 */
const TBD_ES = "A verificar";
const TBD_EN = "To verify";

function processorsEs(): LegalProcessor[] {
  return [
    {
      name: "Supabase",
      purpose: "Base de datos, autenticación y, cuando esa función esté disponible, almacenamiento privado de archivos de la plataforma.",
      data: "Datos de la cuenta, de las empresas, de los registros fiscales, ventas agregadas, documentos subidos y registro de correos enviados.",
      region: `${TBD_ES}. Está previsto un proyecto propio de ECC en la Unión Europea; la región se confirma al crearlo. Supabase es una empresa de Estados Unidos: ver transferencias.`,
      status: "A verificar: región del proyecto, entidad contratante y acuerdo de tratamiento aceptado.",
    },
    {
      name: "Hostinger",
      purpose: "Alojamiento y ejecución de la aplicación web.",
      data: "Los datos que pasan por la aplicación mientras se ejecuta (peticiones, registros técnicos). Los datos de los clientes se guardan en Supabase.",
      region: `${TBD_ES}. Se confirma la ubicación del centro de datos del plan contratado.`,
      status: "A verificar: entidad contratante, ubicación del centro de datos y acuerdo de tratamiento.",
    },
    {
      name: "Resend",
      purpose: "Envío de los correos de la plataforma (bienvenida, avisos de seguridad, ofertas, facturas y avisos del servicio).",
      data: "Dirección de correo, nombre cuando lo hay y contenido del mensaje.",
      region: `${TBD_ES}. El plan es configurar el dominio en la región de la Unión Europea; la política de privacidad recoge que Resend puede tratar datos en Estados Unidos con las garantías del artículo 46 del RGPD.`,
      status: "A verificar: región configurada en la cuenta, acuerdo de tratamiento aceptado en su panel y si algún correo lleva datos que el cliente haya subido (si ninguno los lleva, Resend no es subencargado de este contrato y queda solo en la política de privacidad).",
    },
  ];
}

function processorsEn(): LegalProcessor[] {
  return [
    {
      name: "Supabase",
      purpose: "Database, authentication and, when that feature is available, private file storage for the platform.",
      data: "Account data, company data, tax registrations, aggregated sales, uploaded documents and the log of emails sent.",
      region: `${TBD_EN}. ECC plans its own project in the European Union; the region is confirmed when it is created. Supabase is a United States company: see transfers.`,
      status: "To verify: project region, contracting entity and the processing agreement accepted.",
    },
    {
      name: "Hostinger",
      purpose: "Hosting and running the web application.",
      data: "Data that passes through the application while it runs (requests, technical logs). Customer data is stored in Supabase.",
      region: `${TBD_EN}. The location of the data centre of the plan in use is confirmed.`,
      status: "To verify: contracting entity, data centre location and processing agreement.",
    },
    {
      name: "Resend",
      purpose: "Sending the platform's emails (welcome, security notices, offers, invoices and service notices).",
      data: "Email address, name where there is one, and the content of the message.",
      region: `${TBD_EN}. The plan is to set up the domain in the European Union region; the privacy policy states that Resend may process data in the United States with the safeguards of Article 46 GDPR.`,
      status: "To verify: region configured in the account, the processing agreement accepted in its dashboard, and whether any email carries data that the customer has uploaded (if none does, Resend is not a sub-processor under this agreement and stays only in the privacy policy).",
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
          "Se aplica a los datos personales que tu empresa sube o genera en la plataforma y que ECC trata por su cuenta para prestarle el servicio: por ejemplo, las ventas importadas (solo como agregados, ver «Datos y personas afectadas») y los documentos que subas cuando esa función esté disponible.",
          "Este contrato se refiere solo a los datos de la plataforma. Los datos de los encargos profesionales (plan Gestión y ofertas) se rigen por su hoja de encargo, porque en ellos el abogado puede actuar como responsable por su deber de secreto profesional y sus obligaciones colegiales.",
          `No se aplica a los datos que ECC trata como responsable: los de tu cuenta, la facturación, las solicitudes y la seguridad del servicio. Esos se rigen por la política de privacidad (${site.url}/privacidad/).`,
        ],
        lawyer: "Cuestión abierta: si el contrato se limita a la plataforma o también cubre los encargos profesionales (Gestión), en los que el abogado puede actuar como responsable por su deber de secreto y sus obligaciones colegiales. El texto no lo decide: lo deja entre corchetes.",
      },
      {
        id: "partes",
        h2: "Partes",
        p: [
          "Responsable del tratamiento: la empresa titular de la cuenta (el cliente), que decide para qué y cómo se usan los datos.",
          `Encargado del tratamiento: ${p.legalName}, NIF ${p.taxId}, ${p.address}. Contacto: ${site.email}. «ECC» es la marca bajo la que ${p.legalName} presta la plataforma.`,
        ],
        lawyer: "Confirmar la definición de «ECC» como marca de PRAETORIA SL y que el encargado es la sociedad (no el letrado a título individual).",
      },
      {
        id: "objeto",
        h2: "Objeto, naturaleza y finalidad",
        p: [
          "ECC trata los datos solo para prestar la plataforma y lo que el cliente contrate a través de ella: alojarlos, organizarlos, calcular estimaciones a partir de ellos y mostrarlos al cliente y a sus usuarios.",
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
          "Personas: usuarios y administradores de la empresa cliente, personas de contacto de sus registros fiscales y las personas que figuren en los documentos que suba. Los compradores del cliente solo aparecen de forma transitoria, si un archivo de ventas importado los incluye: la plataforma lee el archivo para calcular agregados y no guarda sus datos.",
          "Datos: identificación y contacto; ventas agregadas (país, mes e importe y datos agregados equivalentes, como el tipo de operación y el número de operaciones), sin identificadores de pedido; de cada importación, solo su huella (hash), tamaño, periodos y recuentos, no el archivo original; y los documentos que el cliente suba (certificados, mandatos, justificantes) cuando esa función esté disponible.",
          "No se tratan categorías especiales de datos (art. 9 RGPD) ni datos de condenas e infracciones. No las subas.",
        ],
        p: [
          "El cliente se compromete a subir solo los datos personales necesarios y, cuando pueda, a quitar de los archivos de ventas las columnas con nombres, direcciones o correos de compradores antes de importarlos.",
        ],
        lawyer: "Inventario basado en el diseño (docs/APP-DESIGN.md §5: no se guarda el archivo, solo agregados, huella y recuentos). Volver a comprobarlo con el diseño final de las importaciones (Amazon y Shopify, unidad IMPORTS): los informes reales todavía no se han revisado y no consta qué columnas traen. Revisar también qué datos personales llevarán los documentos (unidad D8).",
      },
      {
        id: "responsable",
        h2: "Obligaciones y garantías del cliente",
        p: ["El cliente, como responsable del tratamiento, garantiza que:"],
        bullets: [
          "tiene una base jurídica para tratar los datos que sube y para encargar su tratamiento a ECC (art. 6 RGPD);",
          "ha informado a las personas afectadas conforme a los artículos 13 y 14 RGPD, en particular a sus compradores cuando sus datos no se obtienen directamente de ellos (art. 14), incluido que se sirve de proveedores como ECC;",
          "sube solo datos exactos y los necesarios para la función, y ninguna categoría especial de datos;",
          "sus instrucciones son lícitas y conformes con el RGPD y la LOPDGDD;",
          "atiende, como responsable, los derechos de las personas afectadas y las notificaciones a la autoridad de control y a los afectados que le correspondan.",
        ],
        lawyer: "Redacción de las garantías del responsable (base jurídica, información del art. 14 a compradores) y su relación con la cláusula de responsabilidad.",
      },
      {
        id: "obligaciones",
        h2: "Obligaciones de ECC como encargado",
        p: ["ECC se compromete a:"],
        bullets: [
          "tratar los datos solo siguiendo las instrucciones documentadas del cliente, que son estas condiciones, este contrato, el uso que haga de la plataforma y las instrucciones escritas que dé, también respecto de las transferencias a un tercer país o a una organización internacional, salvo que el Derecho de la Unión o de un Estado miembro le obligue a otra cosa; en ese caso, ECC informará al cliente de esa exigencia legal antes del tratamiento, salvo que la ley lo prohíba por razones importantes de interés público;",
          "informar inmediatamente al cliente si, en su opinión, una instrucción infringe el RGPD u otra norma de protección de datos;",
          "no usar los datos para fines propios distintos de prestar el servicio;",
          "garantizar que las personas autorizadas a tratar los datos están obligadas a confidencialidad, incluido el secreto profesional cuando corresponda;",
          "aplicar las medidas de seguridad del apartado siguiente (art. 32 RGPD);",
          "respetar las condiciones para contratar subencargados que se indican más abajo;",
          "asistir al cliente, con medidas técnicas y organizativas adecuadas, para atender los derechos de las personas afectadas: si recibe una solicitud de una persona sobre datos del cliente, se la trasladará sin dilación indebida y no la responderá por su cuenta;",
          "asistir al cliente en el cumplimiento de los artículos 32 a 36 del RGPD (seguridad, notificación de violaciones, evaluaciones de impacto y consulta previa), teniendo en cuenta la información de que disponga;",
          "notificar al cliente las violaciones de seguridad que afecten a sus datos sin dilación indebida y, en todo caso, en un máximo de 48 horas desde que tenga conocimiento de ellas, con la información de que disponga;",
          "al terminar el servicio, suprimir o devolver los datos, a elección del cliente, y borrar las copias en los términos de «Fin del encargo»;",
          "poner a disposición del cliente toda la información necesaria para demostrar que cumple este contrato, y permitir y contribuir a las auditorías, incluidas las inspecciones, realizadas por el cliente o por otro auditor designado por él, con preaviso razonable de al menos 15 días, en horario laboral, con deber de confidencialidad del auditor y sin acceso a datos de otros clientes. El cliente asume el coste de la auditoría, salvo que revele un incumplimiento de este contrato por parte de ECC.",
        ],
        lawyer: "Plazo de notificación de violaciones (se propone 48 horas: confirmar), régimen y coste de las auditorías (preaviso, frecuencia, auditor designado por el cliente) y que ECC no responda las solicitudes de derechos por su cuenta.",
      },
      {
        id: "subencargados",
        h2: "Subencargados",
        p: [
          "El cliente da una autorización general para que ECC use los subencargados de esta lista. ECC avisará al cliente de cualquier alta o sustitución con al menos 30 días de antelación, por correo o en la plataforma, para que pueda oponerse. Si el cliente se opone con motivos fundados y no hay alternativa razonable, podrá dar de baja el servicio.",
          "ECC celebra con cada subencargado un contrato, o acepta sus condiciones de tratamiento, que le impone obligaciones de protección de datos equivalentes en lo esencial a las de este contrato (art. 28.4 RGPD). Algunos proveedores solo ofrecen un acuerdo de tratamiento estándar y no negociable: en ese caso, ECC comprueba que cubre lo que exige el art. 28.4 y sigue respondiendo ante el cliente del cumplimiento del subencargado.",
          "Lo que no se haya podido confirmar con la documentación del proveedor, incluido el acuerdo de tratamiento de cada uno, figura como «a verificar» y se actualiza aquí antes de que la plataforma abra al público. La política de privacidad dice lo mismo.",
          "Profesionales locales colaboradores, si los hubiera: se identifican en cada encargo y se listan en la hoja de encargo.",
          `Stripe (cobros) y Google (inicio de sesión) no tratan contenido de clientes por cuenta de ECC; se describen en la política de privacidad (${site.url}/privacidad/).`,
        ],
        processors: processorsEs(),
        lawyer: "Plazo de preaviso y derecho de oposición; redacción del traslado de obligaciones a subencargados con acuerdos estándar; tratamiento de los profesionales locales como subencargados. El propietario confirma región, entidad contratante y acuerdo de tratamiento de cada proveedor; hasta entonces la lista queda «a verificar» (igual que la política de privacidad).",
      },
      {
        id: "transferencias",
        h2: "Transferencias internacionales",
        p: [
          "ECC solo transfiere datos a un tercer país o a una organización internacional siguiendo instrucciones documentadas del cliente o cuando lo exija el Derecho de la Unión o de un Estado miembro (en ese caso, informará antes al cliente, como se indica arriba), y siempre con una garantía adecuada del capítulo V del RGPD (decisión de adecuación o cláusulas contractuales tipo). Con este contrato, el cliente da instrucción documentada para las transferencias previstas, que son estas, todas pendientes de verificar:",
        ],
        bullets: [
          "Supabase: Supabase es una empresa de Estados Unidos. Aunque el proyecto se aloje en la Unión Europea (a verificar), un acceso de su personal de soporte desde fuera del Espacio Económico Europeo sería una transferencia. Garantía a verificar.",
          "Hostinger: la ubicación del centro de datos está por verificar; si estuviera fuera del Espacio Económico Europeo, haría falta una garantía.",
          "Resend: puede tratar datos en Estados Unidos con las garantías del artículo 46 del RGPD, según la política de privacidad; a verificar.",
        ],
        lawyer: "Garantía concreta de cada transferencia (Supabase por acceso de soporte, Hostinger según la ubicación del centro de datos y Resend) y su documentación; que el propio contrato valga como instrucción documentada.",
      },
      {
        id: "seguridad",
        h2: "Medidas de seguridad",
        p: ["ECC aplica medidas técnicas y organizativas adecuadas al riesgo. Entre ellas:"],
        bullets: [
          "separación de los datos de cada empresa en la base de datos mediante políticas de seguridad por fila, de modo que una cuenta no puede leer los datos de otra;",
          "acceso mediante sesión autenticada, con segundo factor de autenticación (TOTP) disponible;",
          "el acceso de administración se limita al personal registrado y cada operación de administración queda en un registro de auditoría;",
          "comunicaciones cifradas en tránsito entre el navegador y la plataforma;",
          "cuando la función de documentos esté disponible, los archivos se guardarán en almacenamiento privado, accesible solo a quienes tienen acceso a esa empresa.",
        ],
        lawyer: "Este resumen solo recoge medidas que existen en el diseño y el código actuales; no se ha auditado contra el entorno real. Comprobar con el propietario que cada una está implantada el día de abrir (el almacenamiento privado, cuando exista la función de documentos) y completar con un anexo técnico si el cliente lo exige.",
      },
      {
        id: "responsabilidad",
        h2: "Responsabilidad",
        p: [
          "Cada parte responde conforme al RGPD y a la ley aplicable.",
          "Entre las partes, la responsabilidad de ECC por este contrato está sujeta al límite y a las exclusiones de la cláusula de responsabilidad de las condiciones de uso, salvo en lo que el RGPD o la ley no permitan limitar.",
        ],
        lawyer: "Marcador de posición: reparto de responsabilidad y su límite, coordinado con la cláusula de responsabilidad de las condiciones y con el seguro.",
      },
      {
        id: "fin",
        h2: "Fin del encargo",
        p: [
          "Al terminar la cuenta o el encargo, el cliente puede pedir la devolución de sus datos o su supresión. ECC los suprime o devuelve en un plazo de 30 días. Las copias de seguridad se eliminan por caducidad en un máximo de 30 días más; hasta entonces permanecen protegidas y no se usan para otros fines.",
          "Los datos que ECC deba conservar por una obligación legal quedan bloqueados (art. 32 de la LOPDGDD): se conservan solo a disposición de jueces y tribunales, del Ministerio Fiscal y de las administraciones públicas competentes, para atender posibles responsabilidades, y se suprimen cuando acabe el plazo de prescripción. No se tratan para otros fines.",
          "El cliente puede exportar sus datos mientras tenga acceso a la plataforma y durante los 30 días siguientes a la baja.",
        ],
        lawyer: "Plazos de devolución, supresión, caducidad de copias y periodo de gracia: preguntas abiertas del propietario, todavía sin decidir. También los plazos de conservación legal de lo probatorio, que fijan la duración del bloqueo.",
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
        p: ["Este contrato se rige por la ley española y por el RGPD. Hay versión en español y en inglés; si difieren, prevalece la inglesa. Para cualquier controversia, las partes se someten a los juzgados y tribunales de Valencia (España), salvo que la ley imponga otro fuero."],
        lawyer: "Jurisdicción y qué versión prevalece: el texto no lo decide, porque el inglés es el primer idioma de la plataforma (D-066). Coherente con las condiciones.",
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
          "It applies to the personal data that your business uploads or generates on the platform and that ECC processes on its behalf to provide the service: for example, imported sales (only as aggregates, see \"Data and people concerned\") and the documents you upload once that feature is available.",
          "This agreement refers only to the platform's data. The data in professional engagements (the Managed plan and offers) is governed by their engagement letter, because there the lawyer may act as controller under professional secrecy and bar obligations.",
          `It does not apply to data that ECC processes as controller: your account, billing, enquiries and the security of the service. Those are governed by the privacy policy (${site.url}/en/privacy-notice/).`,
        ],
        lawyer: "Open question: whether the agreement is limited to the platform or also covers professional engagements (Managed), where the lawyer may act as controller because of professional secrecy and bar obligations. The text does not decide it: it leaves it in brackets.",
      },
      {
        id: "partes",
        h2: "Parties",
        p: [
          "Controller: the business that owns the account (the customer), which decides why and how the data is used.",
          `Processor: ${p.legalName}, tax ID ${p.taxId}, ${p.address}. Contact: ${site.email}. "ECC" is the brand under which ${p.legalName} provides the platform.`,
        ],
        lawyer: "Confirm the definition of \"ECC\" as the brand of PRAETORIA SL and that the processor is the company (not the lawyer individually).",
      },
      {
        id: "objeto",
        h2: "Subject matter, nature and purpose",
        p: [
          "ECC processes the data only to provide the platform and what the customer buys through it: hosting it, organising it, calculating estimates from it and showing it to the customer and its users.",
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
          "People: users and administrators of the customer business, contact persons for its tax registrations and the people named in the documents it uploads. The customer's buyers appear only transiently, if an imported sales file includes them: the platform reads the file to calculate aggregates and does not store their data.",
          "Data: identification and contact details; aggregated sales (country, month and amount, and equivalent aggregated data such as the type of transaction and the number of transactions), with no order identifiers; for each import, only its hash, size, periods and counts, not the original file; and the documents the customer uploads (certificates, mandates, proofs) once that feature is available.",
          "No special categories of data (Article 9 GDPR) and no data about criminal convictions and offences are processed. Do not upload them.",
        ],
        p: [
          "The customer agrees to upload only the personal data that is needed and, where it can, to remove columns with buyers' names, addresses or emails from sales files before importing them.",
        ],
        lawyer: "Inventory based on the design (docs/APP-DESIGN.md section 5: the file is not stored, only aggregates, hash and counts). Re-check it against the final design of the imports (Amazon and Shopify, unit IMPORTS): the real reports have not been reviewed yet and it is not known which columns they carry. Also review what personal data the documents will carry (unit D8).",
      },
      {
        id: "responsable",
        h2: "The customer's obligations and warranties",
        p: ["The customer, as controller, warrants that:"],
        bullets: [
          "it has a legal basis to process the data it uploads and to instruct ECC to process it (Article 6 GDPR);",
          "it has informed the data subjects as required by Articles 13 and 14 GDPR, in particular its buyers where their data is not collected directly from them (Article 14), including that it uses providers such as ECC;",
          "it uploads only accurate data and only what the feature needs, and no special categories of data;",
          "its instructions are lawful and comply with the GDPR and Spanish data protection law (LOPDGDD);",
          "it deals, as controller, with data subjects' rights and with the notifications to the supervisory authority and to data subjects that fall to it.",
        ],
        lawyer: "Wording of the controller's warranties (legal basis, Article 14 information to buyers) and how it relates to the liability clause.",
      },
      {
        id: "obligaciones",
        h2: "ECC's obligations as processor",
        p: ["ECC undertakes to:"],
        bullets: [
          "process the data only on the customer's documented instructions, which are the terms, this agreement, the customer's use of the platform and any written instructions it gives, including as regards transfers to a third country or an international organisation, unless Union or Member State law requires otherwise; in that case ECC will inform the customer of that legal requirement before the processing, unless the law prohibits it on important grounds of public interest;",
          "inform the customer immediately if, in its opinion, an instruction infringes the GDPR or other data protection law;",
          "not use the data for its own purposes other than providing the service;",
          "ensure that the people authorised to process the data are bound by confidentiality, including professional secrecy where it applies;",
          "apply the security measures in the following section (Article 32 GDPR);",
          "respect the conditions for engaging sub-processors set out below;",
          "assist the customer, with appropriate technical and organisational measures, in responding to data subjects' rights: if it receives a request from an individual about the customer's data, it will pass it on without undue delay and will not answer it on its own;",
          "assist the customer in complying with Articles 32 to 36 GDPR (security, breach notification, impact assessments and prior consultation), taking into account the information available to it;",
          "notify the customer of security breaches affecting its data without undue delay and in any case within 48 hours of becoming aware of them, with the information available;",
          "at the end of the service, delete or return the data, at the customer's choice, and delete copies on the terms of \"End of the engagement\";",
          "make available to the customer all the information needed to show compliance with this agreement, and allow for and contribute to audits, including inspections, carried out by the customer or by another auditor appointed by it, on reasonable notice of at least 15 days, during working hours, with the auditor bound by confidentiality and without access to other customers' data. The customer bears the cost of the audit, unless it reveals a breach of this agreement by ECC.",
        ],
        lawyer: "Breach notification period (48 hours proposed: confirm), audit regime and cost (notice, frequency, auditor appointed by the customer) and that ECC does not answer rights requests on its own.",
      },
      {
        id: "subencargados",
        h2: "Sub-processors",
        p: [
          "The customer gives general authorisation for ECC to use the sub-processors on this list. ECC will tell the customer of any addition or replacement at least 30 days beforehand, by email or on the platform, so that it can object. If the customer objects on reasonable grounds and there is no reasonable alternative, it may close the service.",
          "ECC enters into a contract with each sub-processor, or accepts its processing terms, that imposes data protection obligations essentially equivalent to those of this agreement (Article 28(4) GDPR). Some providers only offer a standard, non-negotiable processing agreement: in that case ECC checks that it covers what Article 28(4) requires and remains liable to the customer for the sub-processor's compliance.",
          "Anything that could not be confirmed from the provider's documentation, including each provider's processing agreement, is marked \"to verify\" and will be updated here before the platform opens to the public. The privacy policy says the same.",
          "Local collaborating professionals, if any: they are identified in each engagement and listed in the engagement letter.",
          `Stripe (payments) and Google (sign-in) do not process customer content on ECC's behalf; they are described in the privacy policy (${site.url}/en/privacy-notice/).`,
        ],
        processors: processorsEn(),
        lawyer: "Notice period and right to object; wording of the flow-down to sub-processors on standard agreements; whether local professionals count as sub-processors. The owner confirms the region, contracting entity and processing agreement of each provider; until then the list stays \"to verify\" (as does the privacy policy).",
      },
      {
        id: "transferencias",
        h2: "International transfers",
        p: [
          "ECC transfers data to a third country or an international organisation only on the customer's documented instructions or where Union or Member State law requires it (in which case it will inform the customer first, as set out above), and always with an adequate safeguard under Chapter V GDPR (an adequacy decision or standard contractual clauses). By this agreement the customer gives documented instructions for the transfers foreseen, which are these, all still to be verified:",
        ],
        bullets: [
          "Supabase: Supabase is a United States company. Even if the project is hosted in the European Union (to verify), access by its support staff from outside the European Economic Area would be a transfer. Safeguard to verify.",
          "Hostinger: the data centre location is still to be verified; if it were outside the European Economic Area, a safeguard would be needed.",
          "Resend: it may process data in the United States with the safeguards of Article 46 GDPR, according to the privacy policy; to verify.",
        ],
        lawyer: "The specific safeguard for each transfer (Supabase for support access, Hostinger depending on the data centre location, and Resend) and its documentation; whether the agreement itself counts as documented instructions.",
      },
      {
        id: "seguridad",
        h2: "Security measures",
        p: ["ECC applies technical and organisational measures appropriate to the risk. They include:"],
        bullets: [
          "separation of each company's data in the database through row-level security policies, so that one account cannot read another's data;",
          "access through an authenticated session, with two-factor authentication (TOTP) available;",
          "administrative access is limited to registered staff and every administrative operation is recorded in an audit log;",
          "encrypted communications in transit between the browser and the platform;",
          "when the documents feature is available, files will be kept in private storage, accessible only to those who have access to that company.",
        ],
        lawyer: "This summary lists only measures that exist in the current design and code; it has not been audited against the real environment. Check with the owner that each one is in place on the day of opening (private storage, once the documents feature exists) and add a technical annex if the customer requires one.",
      },
      {
        id: "responsabilidad",
        h2: "Liability",
        p: [
          "Each party is liable under the GDPR and the applicable law.",
          "Between the parties, ECC's liability under this agreement is subject to the cap and exclusions in the liability clause of the terms of use, except where the GDPR or the law does not allow it to be limited.",
        ],
        lawyer: "Placeholder: allocation of liability and its cap, aligned with the liability clause in the terms and with the insurance.",
      },
      {
        id: "fin",
        h2: "End of the engagement",
        p: [
          "When the account or the engagement ends, the customer may ask for its data to be returned or deleted. ECC deletes or returns it within 30 days. Backups are removed by expiry within no more than a further 30 days; until then they stay protected and are not used for other purposes.",
          "Data that ECC must keep under a legal obligation is blocked (Article 32 of the Spanish data protection law, LOPDGDD): it is kept only at the disposal of judges and courts, the public prosecutor and the competent public authorities, to deal with possible liabilities, and is deleted when the limitation period ends. It is not processed for other purposes.",
          "The customer can export its data while it has access to the platform and for 30 days after closure.",
        ],
        lawyer: "Return, deletion, backup expiry and grace periods: open questions for the owner, not yet decided. Also the legal retention periods for evidential material, which set how long the blocking lasts.",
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
        p: ["This agreement is governed by Spanish law and the GDPR. There is a Spanish and an English version; if they differ, the English version prevails. Any dispute is submitted to the courts of Valencia (Spain), unless the law requires another venue."],
        lawyer: "Jurisdiction and which version prevails: the text does not decide it, because English is the platform's first language (D-066). Consistent with the terms.",
      },
    ],
  };
}

export const dpaDoc: Record<LegalLocale, () => LegalDoc> = { es, en };
