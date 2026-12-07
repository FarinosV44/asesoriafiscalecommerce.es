import { plansHref } from "../../lib/platform";
import { site, TERMS_VERSION } from "../site";
import { legalPaths } from "./paths";
import type { LegalDoc, LegalLocale } from "./types";

/**
 * Condiciones de uso y contratación de la plataforma (ES) y terms of use and contracting (EN). Estructura de AFD
 * (condiciones de contratación) como referencia; identidad, planes, ofertas y reglas son los de ECC. Cada cláusula con
 * `lawyer` necesita al letrado antes de abrir la plataforma (docs/LEGAL-REVIEW.md, «Condiciones y encargo de tratamiento»).
 * Ningún importe va escrito aquí (F4): el precio de Control está en la página de planes y en el importe que muestra Stripe
 * Checkout; un test comprueba que el texto renderizado no lleva cifras de dinero. Texto y versión van atados por un hash
 * (tests/unit/legal-docs.test.ts): cambiar el texto obliga a subir `TERMS_VERSION`.
 */
const plansUrl = (l: LegalLocale) => `${site.url}${plansHref(l)}`;

const registryEs = () => (site.provider.registry ? ` Datos registrales: ${site.provider.registry}.` : "");
const registryEn = () => (site.provider.registry ? ` Commercial registry details: ${site.provider.registry}.` : "");

function es(): LegalDoc {
  const p = site.provider;
  return {
    title: "Condiciones de uso y contratación de la plataforma",
    lead: "Estas condiciones regulan el uso de la plataforma de European Commerce Compliance (ECC) y la contratación de sus planes y de las ofertas personalizadas. Léelas antes de crear la cuenta o de pagar.",
    sections: [
      {
        id: "prestador",
        h2: "Quién presta el servicio",
        p: [
          `La plataforma la presta ${p.legalName} (${p.tradeName}), con NIF ${p.taxId} y domicilio en ${p.address}, bajo la marca ${p.brand}. En estas condiciones, «ECC» es esa marca: designa a ${p.legalName} como prestadora de la plataforma. Contacto: ${site.email}.${registryEs()}`,
          `Los servicios jurídicos y fiscales profesionales los presta ${site.legalBacking}, bajo la responsabilidad profesional de ${p.lawyer}, abogado colegiado n.º ${p.barNumber} del ${p.bar}, como figura en el aviso legal (${site.url}/aviso-legal/), donde constan también los datos del seguro de responsabilidad civil. La parte contratante de cada encargo profesional es la que figura en su hoja de encargo.`,
        ],
        lawyer: "Datos de inscripción registral pendientes (no constan en el aviso legal de praetoriaabogados.es). Confirmar la definición de «ECC» como marca de PRAETORIA SL y quién es la contraparte del encargo profesional: PRAETORIA SL o el letrado a título individual (la póliza vigente es la individual del letrado; la de la sociedad está en negociación). Los datos del letrado son los del aviso legal.",
      },
      {
        id: "destinatarios",
        h2: "A quién se dirige",
        p: [
          "La plataforma es para empresas y profesionales que actúan en el ámbito de su actividad. Al crear la cuenta declaras que la usas con ese fin y que tienes capacidad para obligar a la empresa que representas.",
        ],
        lawyer: "Decidir si se excluyen expresamente los consumidores o si se añade el derecho de desistimiento de 14 días del TRLGDCU para quien contrate como consumidor (hoy se parte de que todo cliente es empresa o profesional).",
      },
      {
        id: "cuenta",
        h2: "La cuenta",
        p: [
          "Para usar la plataforma hace falta una cuenta, que se crea con correo y contraseña o con Google. Los datos que das al registrarte deben ser veraces y actuales.",
          "Eres responsable de las credenciales y de lo que se haga desde la cuenta, también por los usuarios que añadas dentro del límite de tu plan, salvo que se deba a un fallo de seguridad de ECC. Si sospechas un acceso no autorizado, escríbenos de inmediato a " + site.email + ".",
          `Al registrarte aceptas estas condiciones en su versión vigente (${TERMS_VERSION}) y el contrato de encargo de tratamiento que las acompaña. Guardamos la versión aceptada y la fecha.`,
          "Podemos suspender la cuenta si se incumplen estas condiciones o si es necesario para proteger la seguridad de la plataforma o de otros clientes. Cuando sea posible, te avisaremos antes y te diremos el motivo.",
        ],
        lawyer: "Valor probatorio de la aceptación electrónica y supuestos de suspensión sin preaviso.",
      },
      {
        id: "planes",
        h2: "Planes",
        bullets: [
          `Gratis: sin coste. Incluye las funciones que la página de planes (${plansUrl("es")}) indica para este plan.`,
          `Control: autoservicio, con suscripción mensual o anual y sin IVA. Su precio vigente figura en la página de planes (${plansUrl("es")}) y, antes de pagar, en el importe que muestra Stripe Checkout. Incluye las funciones que la página de planes indica para este plan.`,
          "Gestión: servicio con asesor. No es una suscripción de autoservicio: se contrata mediante una oferta personalizada o una hoja de encargo, con los honorarios que figuren en ella. Incluye el plan Control mientras dure el encargo.",
          "Empresa: a medida (varias sociedades, usuarios y límites propios). Se contrata mediante una oferta personalizada.",
        ],
        p: [
          "Los importes se muestran sin IVA. El IVA aplicable, o su inversión del sujeto pasivo cuando proceda, se determina con el país y el NIF-IVA que indiques al pagar y aparece en la factura.",
        ],
        lawyer: "Tratamiento del IVA de los honorarios y del plan Control (decisión D-065: lo calcula Stripe Tax con país y NIF-IVA del cliente). Pendiente de consulta fiscal sobre inversión del sujeto pasivo y facturación electrónica antes del cobro real.",
      },
      {
        id: "suscripcion",
        h2: "Suscripción a Control: pago y renovación",
        p: [
          "El plan Control se contrata desde la plataforma y se paga por adelantado, cada mes o cada año según elijas, a través de Stripe. No guardamos los datos de tu tarjeta.",
          "La suscripción se renueva automáticamente al final de cada periodo por el mismo periodo y el precio vigente, hasta que la canceles.",
          "Si cambiamos el precio, te lo comunicaremos con al menos 30 días de antelación y se aplicará desde la siguiente renovación. Si no estás de acuerdo, puedes cancelar antes de que se aplique.",
          "Si un cobro no se completa, podemos suspender las funciones de pago hasta que se regularice.",
        ],
        lawyer: "Preaviso de cambio de precio (se propone 30 días: confirmar), consecuencias del impago y renovación automática de contratos con empresas.",
      },
      {
        id: "cancelacion",
        h2: "Cancelación de Control",
        p: [
          "Puedes cancelar Control cuando quieras desde la pantalla de tu plan en el área privada (/app/plan/), con efecto al final del periodo ya pagado. No hay permanencia. El portal de cliente de Stripe sirve para el método de pago, las facturas y los datos de facturación, no para dar de baja.",
          "La cancelación surte efecto al final del periodo ya pagado: hasta entonces conservas el acceso y no se vuelve a cobrar.",
          "Si no puedes cancelar desde la plataforma, escríbenos a " + site.email + " y ECC gestiona la baja con el mismo efecto.",
        ],
        lawyer: "Efectos de la cancelación sobre los datos y las funciones al terminar el periodo (relacionado con el periodo de gracia, pregunta abierta del propietario).",
      },
      {
        id: "reembolsos",
        h2: "Reembolsos",
        p: [
          "La cancelación de Control, mensual o anual, surte efecto al final del periodo ya pagado. Los periodos ya iniciados no se reembolsan, ni total ni parcialmente.",
          "Como excepción, te devolvemos lo que corresponda si se te ha cobrado por error o dos veces por lo mismo, y la parte proporcional del periodo ya pagado y no disfrutado si ECC resuelve el contrato sin que haya un incumplimiento tuyo.",
          "Lo previsto para los servicios que se pagan mediante una oferta está en las secciones siguientes.",
        ],
        lawyer: "Marcador de posición: el letrado redacta la política de reembolsos de la suscripción (periodos iniciados, plan anual, impagos). No se ha definido ninguna.",
      },
      {
        id: "ofertas",
        h2: "Ofertas personalizadas",
        p: [
          "ECC puede enviarte una oferta personalizada para un servicio puntual, una cuota recurrente o un plan Empresa. Cada oferta tiene una referencia y se abre desde un enlace personal.",
        ],
        bullets: [
          "Ver y aceptar. Cualquiera que tenga el enlace puede ver la oferta, así que no lo compartas. Para aceptarla y pagar hace falta una cuenta; si no la tienes, puedes crearla en el mismo proceso.",
          "Validez. Cada oferta indica hasta cuándo puede aceptarse. Pasada esa fecha, o si ECC la cancela o la sustituye por otra, ya no se puede aceptar. Si te la reenviamos, el enlace anterior deja de funcionar.",
          "Contenido. La oferta detalla las partidas, el importe sin IVA, si el pago es único o recurrente (mensual, trimestral o anual), las condiciones particulares y la versión de estas condiciones que se le aplica. Lo que figura en una oferta enviada no cambia: cualquier modificación exige una oferta nueva.",
          "Versión aplicable. Antes de aceptar, la plataforma te muestra la versión de estas condiciones que rige la oferta y, al aceptar, ECC registra esa versión y la fecha de aceptación.",
          "Pago. Se paga con Stripe desde tu cuenta. La plataforma muestra el importe que fija ECC; no puede modificarlo quien paga.",
        ],
        lawyer: "Formación del contrato por aceptación de una oferta en línea, validez y caducidad, y que el contenido enviado sea inalterable.",
      },
      {
        id: "encargo",
        h2: "Pagar no inicia el encargo profesional",
        p: [
          "Cuando la oferta incluye un servicio profesional (por ejemplo, un registro de IVA, una representación fiscal o un asesoramiento jurídico), pagar no inicia por sí solo el encargo. El encargo empieza cuando ECC lo acepta, después de sus comprobaciones previas: conflicto de intereses, identificación del cliente y, cuando proceda, hoja de encargo y mandato firmados y seguro que cubra la actividad.",
          "ECC acepta o rechaza el encargo en un máximo de 5 días hábiles desde el pago y te lo comunica por correo. Si en ese plazo no te ha respondido, el encargo se entiende rechazado y se aplica la devolución del párrafo siguiente.",
          "Si ECC no acepta el encargo, devuelve íntegro lo que hayas pagado por él, en un máximo de 10 días hábiles desde que te comunique que no lo acepta. Si la oferta incluía una cuota recurrente, esa suscripción se cancela y no se te vuelve a cobrar.",
          "Hasta que ECC acepte el encargo, no presta el servicio profesional ni actúa en tu nombre ante ninguna administración. Por eso, hasta esa aceptación, los plazos de presentación de declaraciones y de otras obligaciones ante las administraciones siguen siendo responsabilidad tuya: si un plazo se acerca, no esperes a nuestra respuesta.",
        ],
        lawyer: "Redacción de la reserva de aceptación del encargo y de la devolución íntegra (decisión D-045), encaje con el Estatuto General de la Abogacía, y plazos (marcados [X]) en que ECC debe aceptar o rechazar el encargo y devolver el importe, con la consecuencia de no responder en plazo.",
      },
      {
        id: "cuotas",
        h2: "Cuotas recurrentes contratadas por oferta",
        p: [
          "Las cuotas recurrentes de una oferta (por ejemplo, la gestión periódica de un país) no se cancelan desde el portal de Stripe. Se dan de baja solo a través de ECC: escríbenos a " + site.email + " y ECC cierra el encargo y la cuota a la vez.",
          "Mientras dure el encargo, tu cuenta incluye el plan Control. Al cerrarse, vuelve al plan que corresponda.",
          "Puedes pedir la baja de una cuota recurrente en cualquier momento, sin preaviso. Surte efecto al final del periodo ya pagado y no se vuelve a cobrar; te confirmaremos esa fecha por escrito. Los periodos ya iniciados no se reembolsan, salvo en los casos de la sección «Reembolsos». Los plazos de conservación y de acceso a tus datos tras el cierre se indican en el contrato de encargo de tratamiento.",
        ],
        lawyer: "Efecto de la baja desde la fecha de la solicitud (criterio del propietario para la redacción), parte ya pagada del periodo, preaviso y periodo de gracia al terminar un encargo (pregunta abierta del propietario: plazos aún sin decidir). Revisar que reservar la baja a ECC sea válido frente a clientes que contraten en línea.",
      },
      {
        id: "servicio-profesional",
        h2: "Servicios profesionales y hoja de encargo",
        p: [
          "Los servicios jurídicos y fiscales de ECC son una actividad regulada. Se rigen, además de por estas condiciones, por la hoja de encargo que se firme para cada servicio. Si hay contradicción en lo relativo a ese servicio, prevalece la hoja de encargo.",
          "ECC solo actúa como representante o mandatario tuyo tras un mandato escrito y con un seguro que cubra esa actividad. Algunos trámites en otros países los hace un profesional local, que se te identifica antes de empezar.",
        ],
        lawyer: "Orden de prelación entre condiciones, oferta y hoja de encargo. La póliza de PRAETORIA SL sigue en negociación: ninguna representación se acepta sin ella.",
      },
      {
        id: "alcance",
        h2: "Qué hace el software y qué no",
        p: [
          "La plataforma ofrece estimaciones y orientación a partir de los datos que tú introduces y de las reglas vigentes en la fecha indicada en cada resultado. No presenta declaraciones ni hace registros ante ninguna administración, y no es asesoramiento jurídico ni fiscal sobre tu caso concreto.",
          "Los resultados pueden ser incompletos o desactualizarse si cambia la norma o tu situación. Antes de decidir o presentar nada, compruébalos o consúltalos con un profesional. Las declaraciones y los pagos a cada administración siguen siendo tu responsabilidad, salvo que hayas contratado un encargo que los incluya.",
        ],
        lawyer: "Alcance de la exclusión de asesoramiento y de las estimaciones (cada módulo de estimación tiene su entrada en LEGAL-REVIEW).",
      },
      {
        id: "uso-aceptable",
        h2: "Uso aceptable",
        p: ["Te comprometes a no hacer lo siguiente:"],
        bullets: [
          "acceder a cuentas, datos o sistemas que no son tuyos, o intentar eludir la seguridad o los límites de tu plan;",
          "subir contenido ilícito, programas maliciosos o datos que no tengas derecho a tratar;",
          "subir más datos personales de terceros de los necesarios para usar la función, como nombres, direcciones o correos de compradores que no hagan falta;",
          "extraer datos de forma automatizada o masiva, copiar el software o intentar obtener su código;",
          "revender o ceder el acceso a terceros fuera de lo que permita tu plan;",
          "usar la plataforma de forma que sobrecargue el servicio o perjudique a otros clientes.",
        ],
        lawyer: "Consecuencias del incumplimiento y alcance de la prohibición de extracción de datos.",
      },
      {
        id: "datos",
        h2: "Tus datos y la privacidad",
        p: [
          `Los datos de tu cuenta, facturación y solicitudes los tratamos como responsables, según la política de privacidad (${site.url}/privacidad/). Los datos personales de terceros que subas a la plataforma (por ejemplo, ventas importadas o documentos) los tratamos por cuenta de tu empresa conforme al contrato de encargo de tratamiento (${site.url}${legalPaths.dpa.es}), que forma parte de estas condiciones.`,
          "Los datos que subes siguen siendo tuyos. ECC solo los usa para prestarte el servicio.",
        ],
        lawyer: "Que el contrato de encargo se acepte junto con las condiciones y quede incorporado a ellas.",
      },
      {
        id: "propiedad",
        h2: "Propiedad intelectual",
        p: [
          "El software, los textos, las reglas, los diseños y las marcas de la plataforma pertenecen a ECC o a sus licenciantes. Mientras tengas cuenta, te damos una licencia de uso personal, no exclusiva e intransferible, limitada a tu actividad. No adquieres ningún otro derecho sobre ellos.",
        ],
      },
      {
        id: "disponibilidad",
        h2: "Disponibilidad y cambios del servicio",
        p: [
          "Trabajamos para que la plataforma esté disponible, pero no garantizamos un funcionamiento ininterrumpido: puede haber paradas por mantenimiento, incidencias de proveedores o causas ajenas a nuestro control.",
          "Podemos mejorar, cambiar o retirar funciones. Si retiramos una función de pago que tengas contratada, te avisaremos con antelación suficiente y, si dejas de recibir lo que pagaste, te corresponde la parte proporcional del periodo.",
        ],
        lawyer: "Si se promete un nivel de disponibilidad (hoy ninguno) y la compensación por funciones retiradas.",
      },
      {
        id: "responsabilidad",
        h2: "Responsabilidad",
        p: [
          "Nada de lo dispuesto en estas condiciones limita la responsabilidad que no pueda limitarse conforme a la ley.",
          "La responsabilidad total de ECC frente a ti se limita a las cantidades que le hayas pagado en los doce meses anteriores al hecho que da lugar a la reclamación. ECC no responde de los daños indirectos ni del lucro cesante.",
          "Este límite y esta exclusión no se aplican en caso de dolo o culpa grave de ECC.",
          "Respondes de la exactitud y de la integridad de los datos que introduces o importas: las estimaciones de la plataforma se calculan con ellos. Los servicios profesionales se rigen por su hoja de encargo y están cubiertos por el seguro de responsabilidad civil que figura en el aviso legal.",
        ],
        lawyer: "Marcador de posición. El letrado redacta la limitación de responsabilidad dentro de lo que permite el Derecho español y de lo que cubra el seguro.",
      },
      {
        id: "duracion",
        h2: "Duración y fin del contrato",
        p: [
          "El contrato dura mientras tengas la cuenta. Puedes darla de baja cuando quieras escribiéndonos a " + site.email + ", sin perjuicio de lo dicho sobre las suscripciones y las cuotas recurrentes.",
          "ECC puede resolver el contrato con 30 días de preaviso, y de inmediato si incumples gravemente estas condiciones. Si ECC lo resuelve sin que haya un incumplimiento tuyo, te devuelve la parte proporcional del periodo ya pagado y no disfrutado. Al terminar, tendrás 30 días para exportar tus datos antes de que los borremos, salvo lo que debamos conservar por ley.",
        ],
        lawyer: "Preaviso, plazo de exportación y de conservación tras la baja: depende del periodo de gracia y de los plazos de conservación, preguntas abiertas del propietario.",
      },
      {
        id: "cambios",
        h2: "Cambios de estas condiciones",
        p: [
          `Cada versión lleva su fecha. La vigente es la ${TERMS_VERSION}. Si las modificamos, te avisaremos por correo o en la plataforma con al menos 30 días de antelación y, si el cambio es relevante, te pediremos que aceptes la nueva versión para seguir usando la plataforma. Si no la aceptas, puedes dar de baja la cuenta y la suscripción y te devolvemos la parte proporcional del periodo ya pagado y no disfrutado.`,
          "A cada oferta personalizada se le aplica la versión de estas condiciones vigente cuando ECC la envía.",
        ],
        lawyer: "Preaviso para modificar condiciones con clientes empresa y reembolso proporcional si no se acepta la nueva versión (también si ECC resuelve sin causa).",
      },
      {
        id: "comunicaciones",
        h2: "Comunicaciones",
        p: [`Nos comunicamos contigo por correo y en la plataforma. Puedes escribirnos a ${site.email}. Mantén tu correo actualizado: lo usamos para avisos de servicio, facturas y seguridad.`],
      },
      {
        id: "ley",
        h2: "Ley aplicable, idiomas y jurisdicción",
        p: [
          "Estas condiciones se rigen por la ley española.",
          "Hay versión en español y en inglés. Si difieren, prevalece la inglesa.",
          "Para cualquier controversia, las partes se someten a los juzgados y tribunales de Valencia (España), salvo que la ley imponga otro fuero.",
        ],
        lawyer: "Jurisdicción y fuero aplicables (cliente empresa de otro país) y qué versión prevalece: el texto no lo decide, porque el inglés es el primer idioma de la plataforma (D-066) y la decisión es del letrado y del propietario.",
      },
    ],
  };
}

function en(): LegalDoc {
  const p = site.provider;
  return {
    title: "Terms of use and contracting for the platform",
    lead: "These terms govern the use of the European Commerce Compliance (ECC) platform and the purchase of its plans and personalised offers. Please read them before you create an account or pay.",
    sections: [
      {
        id: "prestador",
        h2: "Who provides the service",
        p: [
          `The platform is provided by ${p.legalName} (${p.tradeName}), tax ID ${p.taxId}, ${p.address}, under the brand ${p.brand}. In these terms, "ECC" means that brand: it refers to ${p.legalName} as the provider of the platform. Contact: ${site.email}.${registryEn()}`,
          `Professional legal and tax services are provided by ${site.legalBacking}, under the professional responsibility of ${p.lawyer}, a lawyer registered with the ${p.bar} (member no. ${p.barNumber}), as stated in the legal notice (${site.url}/aviso-legal/, in Spanish), which also gives the professional indemnity insurance details. The contracting party for each professional engagement is the one named in its engagement letter.`,
        ],
        lawyer: "Commercial registry details are pending (they are not in the legal notice of praetoriaabogados.es either). Confirm the definition of \"ECC\" as the brand of PRAETORIA SL and who the counterparty to the professional engagement is: PRAETORIA SL or the lawyer individually (the current policy is the lawyer's individual one; the company's is being negotiated). The lawyer's details are those of the legal notice.",
      },
      {
        id: "destinatarios",
        h2: "Who this is for",
        p: [
          "The platform is for businesses and professionals acting in the course of their activity. By creating an account you declare that you use it for that purpose and that you have authority to bind the business you represent.",
        ],
        lawyer: "Decide whether consumers are expressly excluded or whether the 14-day withdrawal right under the Spanish consumer law (TRLGDCU) is added for anyone who buys as a consumer. For now every customer is assumed to be a business or professional.",
      },
      {
        id: "cuenta",
        h2: "Your account",
        p: [
          "You need an account to use the platform. You create it with an email and password or with Google. The details you give when you register must be accurate and up to date.",
          `You are responsible for your credentials and for everything done from your account, including by the users you add within your plan's limit, unless it results from a security failure on ECC's side. If you suspect unauthorised access, write to us straight away at ${site.email}.`,
          `By registering you accept these terms in their current version (${TERMS_VERSION}) and the data processing agreement that goes with them. We keep the version you accepted and the date.`,
          "We may suspend an account if these terms are breached or if it is necessary to protect the security of the platform or of other customers. Where possible we will warn you first and tell you why.",
        ],
        lawyer: "Evidential value of electronic acceptance, and the cases in which an account can be suspended without notice.",
      },
      {
        id: "planes",
        h2: "Plans",
        bullets: [
          `Free: no charge. It includes the features that the plans page (${plansUrl("en")}) lists for this plan.`,
          `Control: self-service, on a monthly or yearly subscription, excluding VAT. Its current price is on the plans page (${plansUrl("en")}) and, before you pay, in the amount shown by Stripe Checkout. It includes the features that the plans page lists for this plan.`,
          "Managed (Gestión): a service with an adviser. It is not a self-service subscription: it is bought through a personalised offer or an engagement letter, at the fees stated there. It includes the Control plan for as long as the engagement lasts.",
          "Enterprise (Empresa): tailored (several companies, your own users and limits). It is bought through a personalised offer.",
        ],
        p: [
          "Amounts are shown excluding VAT. The VAT that applies, or the reverse charge where it applies, is determined from the country and VAT number you give at payment and appears on the invoice.",
        ],
        lawyer: "VAT treatment of fees and of the Control plan (decision D-065: Stripe Tax calculates it from the customer's country and VAT number). A tax opinion on the reverse charge and e-invoicing is pending before real payments start.",
      },
      {
        id: "suscripcion",
        h2: "Control subscription: payment and renewal",
        p: [
          "You buy the Control plan on the platform and pay in advance, monthly or yearly as you choose, through Stripe. We do not store your card details.",
          "The subscription renews automatically at the end of each period for the same period and at the price then in force, until you cancel.",
          "If we change the price, we will tell you at least 30 days beforehand and it will apply from the next renewal. If you disagree, you can cancel before it applies.",
          "If a payment does not go through, we may suspend the paid features until it is settled.",
        ],
        lawyer: "Notice period for price changes (30 days proposed: confirm), consequences of non-payment, and automatic renewal in business contracts.",
      },
      {
        id: "cancelacion",
        h2: "Cancelling Control",
        p: [
          "You can cancel Control at any time from your plan screen in the private area (/app/plan/), effective at the end of the period already paid. There is no minimum term. The Stripe customer portal is for your payment method, invoices and billing details, not for cancelling.",
          "Cancellation takes effect at the end of the period you have already paid for: until then you keep access and you are not charged again.",
          `If you cannot cancel from the platform, write to ${site.email} and ECC will process the cancellation with the same effect.`,
        ],
        lawyer: "Effect of cancellation on data and features when the period ends (linked to the grace period, an open question for the owner).",
      },
      {
        id: "reembolsos",
        h2: "Refunds",
        p: [
          "Cancelling Control, monthly or yearly, takes effect at the end of the period you have already paid for. Periods that have already started are not refunded, in whole or in part.",
          "As exceptions, we refund what is due if you were charged in error or charged twice for the same thing, and the proportionate part of the period you have already paid for and not used if ECC terminates the contract without any breach on your part.",
          "What applies to services paid through an offer is in the following sections.",
        ],
        lawyer: "Placeholder: the lawyer drafts the subscription refund policy (periods already started, the annual plan, non-payment). None has been defined.",
      },
      {
        id: "ofertas",
        h2: "Personalised offers",
        p: [
          "ECC may send you a personalised offer for a one-off service, a recurring fee or an Enterprise plan. Each offer has a reference and opens from a personal link.",
        ],
        bullets: [
          "Viewing and accepting. Anyone with the link can view the offer, so do not share it. You need an account to accept and pay; if you do not have one, you can create it in the same process.",
          "Validity. Each offer states the date until which it can be accepted. After that date, or if ECC cancels it or replaces it with another, it can no longer be accepted. If we resend it, the previous link stops working.",
          "Content. The offer sets out the items, the amount excluding VAT, whether payment is one-off or recurring (monthly, quarterly or yearly), the specific conditions and the version of these terms that applies to it. What an offer says once sent does not change: any change needs a new offer.",
          "Version that applies. Before you accept, the platform shows you the version of these terms that governs the offer and, when you accept, ECC records that version and the date of acceptance.",
          "Payment. You pay with Stripe from your account. The platform shows the amount ECC has set; the person paying cannot alter it.",
        ],
        lawyer: "Formation of a contract by accepting an online offer, validity and expiry, and the immutability of the content once sent.",
      },
      {
        id: "encargo",
        h2: "Paying does not start the professional engagement",
        p: [
          "When an offer includes a professional service (for example a VAT registration, tax representation or legal advice), paying does not by itself start the engagement. The engagement starts when ECC accepts it, after its prior checks: conflict of interest, identification of the client and, where relevant, a signed engagement letter and mandate and insurance that covers the activity.",
          "ECC accepts or declines the engagement within 5 working days of payment and tells you by email. If you have had no answer within that period, the engagement is treated as declined and the refund in the next paragraph applies.",
          "If ECC does not accept the engagement, it refunds in full what you paid for it, within 10 working days of telling you that it does not accept. If the offer included a recurring fee, that subscription is cancelled and you are not charged again.",
          "Until ECC accepts the engagement, it does not provide the professional service or act on your behalf before any authority. For that reason, until it accepts, the deadlines for filing returns and for other obligations before the authorities remain your responsibility: if a deadline is near, do not wait for our answer.",
        ],
        lawyer: "Wording of the reservation of acceptance and of the full refund (decision D-045), fit with the General Statute of the Spanish Legal Profession, and the periods (marked [X]) within which ECC must accept or decline the engagement and refund the amount, with the consequence of not answering in time.",
      },
      {
        id: "cuotas",
        h2: "Recurring fees bought through an offer",
        p: [
          `Recurring fees from an offer (for example periodic management of a country) cannot be cancelled from the Stripe portal. They are cancelled only through ECC: write to ${site.email} and ECC closes the engagement and the fee at the same time.`,
          "While the engagement lasts, your account includes the Control plan. When it closes, the account returns to the plan that applies.",
          "You can ask to cancel a recurring fee at any time, without notice. It takes effect at the end of the period you have already paid for and you are not charged again; we will confirm that date in writing. Periods that have already started are not refunded, except in the cases in the \"Refunds\" section. Retention periods and access to your data after closure are set out in the data processing agreement.",
        ],
        lawyer: "Effect of cancellation from the date of the request (drafting assumption), the part of the period already paid, notice, and grace period when an engagement ends (open question for the owner: periods not yet decided). Check that reserving cancellation to ECC is valid against customers who buy online.",
      },
      {
        id: "servicio-profesional",
        h2: "Professional services and the engagement letter",
        p: [
          "ECC's legal and tax services are a regulated activity. Besides these terms, they are governed by the engagement letter signed for each service. If the two conflict on that service, the engagement letter prevails.",
          "ECC acts as your representative or agent only under a written mandate and with insurance that covers the activity. Some formalities in other countries are handled by a local professional, who is identified to you before work starts.",
        ],
        lawyer: "Order of precedence between terms, offer and engagement letter. PRAETORIA SL's own policy is still being negotiated: no representation is accepted without it.",
      },
      {
        id: "alcance",
        h2: "What the software does and does not do",
        p: [
          "The platform gives estimates and guidance from the data you enter and from the rules in force on the date shown with each result. It does not file returns or make registrations with any authority, and it is not legal or tax advice on your particular case.",
          "Results may be incomplete or go out of date if the rules or your situation change. Before you decide or file anything, check them or consult a professional. Returns and payments to each authority remain your responsibility unless you have bought an engagement that includes them.",
        ],
        lawyer: "Scope of the exclusion of advice and of the estimates (each estimate module has its own entry in LEGAL-REVIEW).",
      },
      {
        id: "uso-aceptable",
        h2: "Acceptable use",
        p: ["You agree not to:"],
        bullets: [
          "access accounts, data or systems that are not yours, or try to get around security or the limits of your plan;",
          "upload unlawful content, malicious code or data you have no right to process;",
          "upload more personal data about third parties than the feature needs, such as buyers' names, addresses or emails that are not required;",
          "scrape data at scale, copy the software or try to obtain its source code;",
          "resell or hand over access to others beyond what your plan allows;",
          "use the platform in a way that overloads the service or harms other customers.",
        ],
        lawyer: "Consequences of breach and the reach of the ban on data extraction.",
      },
      {
        id: "datos",
        h2: "Your data and privacy",
        p: [
          `We process your account, billing and enquiry data as controller, as described in the privacy policy (${site.url}/privacidad/, in Spanish; ${site.url}/en/privacy-notice/ in English). Personal data about third parties that you upload to the platform (for example imported sales or documents) is processed on behalf of your business under the data processing agreement (${site.url}${legalPaths.dpa.en}), which forms part of these terms.`,
          "The data you upload remains yours. ECC uses it only to provide the service to you.",
        ],
        lawyer: "That the processing agreement is accepted together with the terms and incorporated into them.",
      },
      {
        id: "propiedad",
        h2: "Intellectual property",
        p: [
          "The software, texts, rules, designs and brands of the platform belong to ECC or its licensors. While you have an account we give you a personal, non-exclusive, non-transferable licence to use them, limited to your business. You acquire no other rights in them.",
        ],
      },
      {
        id: "disponibilidad",
        h2: "Availability and changes to the service",
        p: [
          "We work to keep the platform available, but we do not guarantee uninterrupted operation: there may be downtime for maintenance, supplier incidents or causes beyond our control.",
          "We may improve, change or withdraw features. If we withdraw a paid feature you have bought, we will give you reasonable notice and, if you stop receiving what you paid for, you are entitled to the proportionate part of the period.",
        ],
        lawyer: "Whether any availability level is promised (none today) and the compensation for withdrawn features.",
      },
      {
        id: "responsabilidad",
        h2: "Liability",
        p: [
          "Nothing in these terms limits any liability that cannot be limited by law.",
          "ECC's total liability to you is limited to the amounts you have paid ECC in the twelve months before the event giving rise to the claim. ECC is not liable for indirect or consequential loss or for loss of profit.",
          "This cap and this exclusion do not apply in cases of wilful misconduct or gross negligence by ECC.",
          "You are responsible for the accuracy and completeness of the data you enter or import: the platform's estimates are calculated from it. Professional services are governed by their engagement letter and covered by the professional indemnity insurance stated in the legal notice.",
        ],
        lawyer: "Placeholder. The lawyer drafts the limitation of liability within what Spanish law allows and what the insurance covers.",
      },
      {
        id: "duracion",
        h2: "Term and ending the contract",
        p: [
          `The contract lasts as long as you have the account. You can close it whenever you like by writing to ${site.email}, without prejudice to what is said about subscriptions and recurring fees.`,
          "ECC may terminate the contract on 30 days' notice, and immediately if you seriously breach these terms. If ECC terminates it without any breach on your part, it refunds the proportionate part of the period you have already paid for and not used. When it ends, you will have 30 days to export your data before we delete it, except for what we must keep by law.",
        ],
        lawyer: "Notice, export period and retention after closure: depends on the grace period and retention periods, open questions for the owner.",
      },
      {
        id: "cambios",
        h2: "Changes to these terms",
        p: [
          `Each version carries its date. The current one is ${TERMS_VERSION}. If we change the terms, we will tell you by email or on the platform at least 30 days beforehand and, if the change is significant, we will ask you to accept the new version to keep using the platform. If you do not accept it, you can close the account and the subscription and we refund the proportionate part of the period you have already paid for and not used.`,
          "Each personalised offer is subject to the version of these terms in force when ECC sends it.",
        ],
        lawyer: "Notice for amending terms with business customers and the proportionate refund if the new version is not accepted (also if ECC terminates without cause).",
      },
      {
        id: "comunicaciones",
        h2: "Communications",
        p: [`We contact you by email and on the platform. You can write to us at ${site.email}. Keep your email up to date: we use it for service notices, invoices and security.`],
      },
      {
        id: "ley",
        h2: "Governing law, languages and jurisdiction",
        p: [
          "These terms are governed by Spanish law.",
          "There is a Spanish and an English version. If they differ, the English version prevails.",
          "Any dispute is submitted to the courts of Valencia (Spain), unless the law requires another venue.",
        ],
        lawyer: "Jurisdiction and venue (business customer in another country) and which version prevails: the text does not decide it, because English is the platform's first language (D-066) and the decision is for the lawyer and the owner.",
      },
    ],
  };
}

export const termsDoc: Record<LegalLocale, () => LegalDoc> = { es, en };
