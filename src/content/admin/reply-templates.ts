/**
 * Respuestas tipo del personal (D-088): textos para contestar rápido y de forma coherente a las preguntas que más se repiten en las
 * consultas, en español y en inglés. SOLO para el panel: nada de este módulo se importa desde una página pública ni desde un componente
 * del navegador (el panel lo lee en el servidor y entrega los textos ya guardados por requireAdmin; ver tests/unit/reply-templates.test.ts).
 *
 * Reglas de redacción (CLAUDE.md, D-039, docs/LEGAL-REVIEW.md):
 *  - Todo texto jurídico o fiscal es conservador y se limita a lo que dice la fuente oficial citada (AEAT, BOE, MITECO, FNMT). Donde una cifra,
 *    un modelo o un plazo no están confirmados, el texto lleva una variable `{{...}}` que el personal rellena tras comprobarlo.
 *  - Ninguna respuesta lleva importes: los honorarios y suplidos salen de la oferta (src/content/fees.ts, prices.ts, service-catalog.ts).
 *  - Las respuestas fuera del alcance de ECC (D-044, D-046) solo existen en la categoría `fuera-de-alcance` y derivan sin compartir datos.
 *  - Todas están en `pending` hasta que un revisor real las apruebe (docs/LEGAL-REVIEW.md); aprobar exige revisor y fecha.
 */

export type ReplyLang = "es" | "en";
export const REPLY_LANGS: readonly ReplyLang[] = ["es", "en"];

export type ReplyCategory = "registros" | "tramites" | "declaraciones" | "producto" | "honorarios" | "fuera-de-alcance";

export const REPLY_CATEGORIES: readonly ReplyCategory[] = ["registros", "tramites", "declaraciones", "producto", "honorarios", "fuera-de-alcance"];

export const CATEGORY_LABEL: Record<ReplyCategory, Record<ReplyLang, string>> = {
  registros: { es: "Registros y NIF", en: "Registrations and tax IDs" },
  tramites: { es: "Trámites y representación", en: "Procedures and representation" },
  declaraciones: { es: "Declaraciones", en: "Tax returns" },
  producto: { es: "Producto y envases", en: "Product and packaging" },
  honorarios: { es: "Honorarios y gastos", en: "Fees and expenses" },
  "fuera-de-alcance": { es: "Fuera de nuestro alcance", en: "Outside our scope" },
};

export type ReplyReview =
  | { status: "pending"; reviewer: null; lastReviewed: null }
  | { status: "approved"; reviewer: string; lastReviewed: string };

export interface ReplyTemplate {
  id: string;
  category: ReplyCategory;
  title: Record<ReplyLang, string>;
  body: Record<ReplyLang, string>;
  /** Fuentes oficiales que el personal comprueba antes de enviar (tipo de fuente, sin números inventados). Solo para el personal: no viaja en el texto. */
  sources: string[];
  review: ReplyReview;
}

/** Variables que admiten las respuestas. `auto`: las rellena el sistema; el resto las escribe el personal. */
export const REPLY_VARIABLES = {
  cliente: { es: "Nombre del cliente", en: "Client name" },
  empresa: { es: "Empresa del cliente", en: "Client company" },
  pais: { es: "País afectado", en: "Country concerned" },
  plazo: { es: "Plazo o fecha que confirma el personal", en: "Deadline or date confirmed by staff" },
  referencia: { es: "Referencia o justificante", en: "Reference or filing receipt" },
  documentos: { es: "Documentos que se piden", en: "Documents requested" },
  via: { es: "Vía recomendada para este caso", en: "Route recommended for this case" },
  modelo: { es: "Modelo o procedimiento que confirma la AEAT", en: "Form or procedure confirmed by the tax authority" },
  periodicidad: { es: "Periodicidad confirmada por el personal", en: "Frequency confirmed by staff" },
  conclusion: { es: "Conclusión para este caso", en: "Conclusion for this case" },
  firmante: { es: "Nombre de quien firma", en: "Name of the sender" },
  enlace_afd: { es: "Enlace a Asesoría Fiscal Digital (automático, solo si la derivación está activa)", en: "Link to Asesoría Fiscal Digital (automatic, only when referral is enabled)" },
} as const;
export type ReplyVariable = keyof typeof REPLY_VARIABLES;
export const AUTO_VARIABLES: readonly ReplyVariable[] = ["enlace_afd"];

/** Saludo y despedida opcionales al copiar (no al insertar en una oferta). */
export const REPLY_FRAME: Record<ReplyLang, { open: string; close: string }> = {
  es: { open: "Hola {{cliente}}:", close: "Un saludo,\n{{firmante}}" },
  en: { open: "Hello {{cliente}},", close: "Kind regards,\n{{firmante}}" },
};

const pending = { status: "pending", reviewer: null, lastReviewed: null } as const;

export const REPLY_TEMPLATES: readonly ReplyTemplate[] = [
  {
    id: "roi-plazo",
    category: "registros",
    title: { es: "Alta en el ROI/VIES: cuánto tarda y qué pasa si piden más información", en: "VAT/VIES registration (ROI): how long it takes and what if more information is requested" },
    body: {
      es: `El alta en el Registro de Operadores Intracomunitarios (ROI) se solicita a la AEAT con la declaración censal (modelo 036). Como referencia, la AEAT indica un plazo máximo de resolución de tres meses. Es un máximo, no una estimación: no podemos prometer una fecha, porque depende de la carga de la oficina y de que el expediente esté completo. Para su caso, el plazo que le podemos dar es: {{plazo}}.

Si la AEAT necesita más información, lo notifica con un requerimiento y hay que contestar dentro del plazo que fije. Si no se contesta, o si pasan los tres meses sin respuesta expresa, la solicitud puede entenderse denegada (silencio negativo). Por eso, en cuanto recibamos cualquier notificación sobre {{empresa}}, le diremos qué hay que aportar y hasta cuándo.

Una vez concedida el alta, el número de IVA puede validarse en el sistema VIES; esa actualización puede no ser inmediata.`,
      en: `Registration in the Spanish register of intra-EU operators (ROI) is requested from the tax authority (AEAT) with the census declaration (form 036). As a reference, the AEAT gives a maximum resolution period of three months. That is a maximum, not an estimate: we cannot promise a date, because it depends on the office's workload and on the file being complete. For your case, the timing we can give you is: {{plazo}}.

If the AEAT needs more information, it sends a formal request and you must reply within the period it sets. If there is no reply, or if three months pass without an express decision, the application can be treated as refused (administrative silence counts as a refusal). So as soon as we receive any notification about {{empresa}}, we will tell you what has to be provided and by when.

Once the registration is granted, the VAT number can be checked in the VIES system; that update may not be immediate.`,
    },
    sources: ["AEAT, sede electrónica: Registro de Operadores Intracomunitarios y modelo 036 (plazo de resolución y efecto del silencio)", "BOE: Ley 58/2003 General Tributaria (silencio administrativo y plazos de resolución); a verificar el artículo antes de citarlo al cliente"],
    review: pending,
  },
  {
    id: "roi-solicitud-previa",
    category: "registros",
    title: { es: "¿Hay ya una solicitud presentada? Pedir el justificante", en: "Has an application already been filed? Ask for the receipt" },
    body: {
      es: `Antes de presentar nada necesitamos saber si ya existe una solicitud de alta en el ROI, o una declaración censal, de {{empresa}}, aunque la presentase otra persona o siga pendiente. Si existe, envíenos el justificante de presentación (el PDF con el código seguro de verificación o el número de referencia): {{referencia}}.

Presentar una segunda solicitud para lo mismo puede duplicar el trámite, provocar requerimientos contradictorios o retrasar la resolución de la primera. Si no está seguro de si se presentó, díganos quién pudo hacerlo y cuándo, y lo aclaramos antes de continuar.`,
      en: `Before we file anything we need to know whether an application for ROI registration, or a census declaration, already exists for {{empresa}}, even if someone else filed it or it is still pending. If it does, please send us the filing receipt (the PDF with the secure verification code, or the reference number): {{referencia}}.

Filing a second application for the same thing can duplicate the procedure, lead to conflicting requests from the authority or delay the decision on the first one. If you are not sure whether anything was filed, tell us who may have done it and when, and we will clear it up before going further.`,
    },
    sources: ["AEAT, sede electrónica: consulta de trámites presentados y justificantes de presentación"],
    review: pending,
  },
  {
    id: "nif-m-administrador",
    category: "registros",
    title: { es: "NIF personal (tipo M) para un administrador no residente sin NIE", en: "Personal tax ID (type M) for a non-resident director without an NIE" },
    body: {
      es: `Si el administrador no tiene NIE, la AEAT puede asignarle un número de identificación fiscal propio, el que empieza por la letra M, para identificarlo en los trámites tributarios en los que figure como persona física. Es un número fiscal: no acredita residencia en España ni sustituye al NIE, que es otro procedimiento y lo gestiona la autoridad de extranjería.

El procedimiento y la documentación exactos los fija la AEAT y pueden cambiar; antes de presentar la solicitud los comprobamos y se los confirmamos. Para este caso: {{modelo}}. Normalmente hará falta un documento de identidad o pasaporte en vigor, y la AEAT puede pedir más: {{documentos}}.`,
      en: `If the director does not have an NIE, the tax authority (AEAT) can assign them their own tax identification number, the one starting with the letter M, to identify them in tax procedures where they appear as an individual. It is a tax number only: it does not prove residence in Spain and it does not replace the NIE, which is a different procedure handled by the immigration authority.

The exact procedure and documents are set by the AEAT and can change; we check them before filing and will confirm them to you. For this case: {{modelo}}. You will normally need a valid identity document or passport, and the AEAT may ask for more: {{documentos}}.`,
    },
    sources: ["AEAT, sede electrónica: número de identificación fiscal de personas físicas extranjeras sin NIE", "BOE: Real Decreto 1065/2007 (reglamento de gestión e inspección tributaria) y Orden EHA/451/2008 (composición del NIF); a verificar artículos"],
    review: pending,
  },
  {
    id: "nif-n-sociedad-extranjera",
    category: "registros",
    title: { es: "NIF de sociedad extranjera (tipo N)", en: "Tax ID for a foreign company (type N)" },
    body: {
      es: `Una sociedad extranjera que tiene que operar ante la AEAT recibe un NIF de entidad no residente, el que empieza por la letra N. Se solicita con la declaración censal (modelo 036), y el alta en IVA o en el ROI puede pedirse en la misma presentación cuando procede.

La documentación depende de la sociedad y del país, y se la confirmamos antes de presentar. Suele incluir un certificado de existencia o de registro de {{empresa}}, sus estatutos o documento equivalente, la identificación del administrador o representante y prueba de sus facultades. Los documentos públicos extranjeros pueden necesitar apostilla o legalización y, si no están en castellano, traducción jurada. Para este caso: {{documentos}}.`,
      en: `A foreign company that has to deal with the tax authority (AEAT) is given a non-resident entity tax ID, the one starting with the letter N. It is requested with the census declaration (form 036), and VAT registration or ROI registration can be requested in the same filing when it applies.

The documents depend on the company and its country, and we will confirm them before filing. They usually include a certificate of existence or registration of {{empresa}}, its articles of association or an equivalent document, the identification of the director or representative and proof of their authority. Foreign public documents may need an apostille or legalisation and, if they are not in Spanish, a sworn translation. For this case: {{documentos}}.`,
    },
    sources: ["AEAT, sede electrónica: NIF de entidades extranjeras y modelo 036", "BOE: Orden EHA/451/2008 (composición del NIF); a verificar artículos"],
    review: pending,
  },
  {
    id: "tramites-a-distancia",
    category: "tramites",
    title: { es: "¿Se puede hacer todo a distancia desde el extranjero?", en: "Can everything be done remotely from abroad?" },
    body: {
      es: `Sí, la mayor parte del proceso puede hacerse a distancia: la AEAT admite la presentación electrónica y la firma y el envío de documentos pueden hacerse por vía digital, sin que usted tenga que viajar a España. Hay puntos que dependen del caso y que le confirmaremos antes de empezar:

- Documentos de identidad o de la sociedad que haya que presentar con apostilla o legalización y, si no están en castellano, con traducción jurada.
- Poderes de representación: según el trámite puede bastar un documento de representación sencillo o un apoderamiento registrado en la AEAT, o hacer falta un poder notarial, que se puede otorgar en su país (normalmente con apostilla) o ante un consulado de España.
- Certificados electrónicos, como el de representante de la FNMT, cuya emisión exige acreditar la identidad según el procedimiento que fije la FNMT.

Para {{empresa}} necesitaríamos: {{documentos}}.`,
      en: `Yes, most of the process can be done remotely: the tax authority (AEAT) accepts electronic filing, and signing and sending documents can be done digitally, so you do not have to travel to Spain. Some points depend on the case and we will confirm them before starting:

- Identity or company documents that have to be filed with an apostille or legalisation and, if they are not in Spanish, with a sworn translation.
- Powers of representation: depending on the procedure, a simple representation form or an authorisation recorded with the AEAT may be enough, or a notarial power of attorney may be needed, which can be granted in your country (normally with an apostille) or before a Spanish consulate.
- Electronic certificates, such as the FNMT company-representative certificate, where issuing requires proving your identity under the procedure the FNMT sets.

For {{empresa}} we would need: {{documentos}}.`,
    },
    sources: ["AEAT, sede electrónica: presentación electrónica y representación", "FNMT: requisitos de acreditación de identidad del certificado de representante", "BOE: Convenio de La Haya de 5/10/1961 (apostilla); a verificar si el país del cliente es parte"],
    review: pending,
  },
  {
    id: "certificado-representante-fnmt",
    category: "tramites",
    title: { es: "Certificado electrónico de representante (FNMT) y acceso propio del cliente", en: "Company representative electronic certificate (FNMT) and the client's own access" },
    body: {
      es: `Para presentar con certificado electrónico, la sociedad necesita el de representante de persona jurídica, que emite la FNMT (Fábrica Nacional de Moneda y Timbre) al representante legal, por ejemplo el administrador, tras acreditar su identidad y su cargo. Los requisitos exactos, incluida la forma de acreditar la identidad cuando el representante vive fuera de España, los fija la FNMT y algunos pasos pueden exigir presencia en una oficina de acreditación. Los comprobamos con usted antes de iniciar la solicitud: {{modelo}}.

El acceso sigue siendo suyo. El certificado se emite a nombre de {{empresa}} y de su representante, y la clave es suya: no le pedimos que nos la entregue ni su contraseña. Para actuar en su nombre ante la AEAT lo habitual es la representación: usted nos autoriza, queda registrada y usted mantiene su propio acceso en paralelo, de modo que puede entrar, ver lo presentado y revocar la representación cuando quiera.`,
      en: `To file with an electronic certificate, the company needs the legal-entity representative certificate issued by the FNMT (the Spanish Royal Mint) to the legal representative, for example the director, after proving their identity and their position. The exact requirements, including how identity is proven when the representative lives outside Spain, are set by the FNMT, and some steps may require attending an accreditation office. We check them with you before starting the application: {{modelo}}.

The access stays yours. The certificate is issued in the name of {{empresa}} and its representative, and the private key is yours: we do not ask you to hand it over, nor your password. To act on your behalf before the tax authority (AEAT) the usual route is representation: you authorise us, it is registered, and you keep your own access in parallel, so you can log in, see what has been filed and revoke the representation whenever you want.`,
    },
    sources: ["FNMT: certificado de representante de persona jurídica (requisitos, acreditación de identidad y oficinas)", "AEAT, sede electrónica: apoderamientos y representación registrada"],
    review: pending,
  },
  {
    id: "representacion-aeat",
    category: "tramites",
    title: { es: "Cómo actuamos ante la AEAT: colaboración social, modelo de representación o apoderamiento", en: "How we act before the AEAT: the \"social collaboration\" filing scheme, a representation form or a power of attorney" },
    body: {
      es: `Hay tres vías habituales para que actuemos ante la AEAT en nombre de {{empresa}}, y la adecuada depende del trámite:

1. Colaboración social (art. 92 de la Ley General Tributaria): presentamos por vía electrónica determinadas declaraciones y trámites en su nombre, con su autorización. Solo sirve para los modelos y trámites que la normativa y la AEAT incluyen en esa vía.
2. Documento de representación de la AEAT para un trámite concreto: vale para presentar ese trámite y nada más. Lo usamos cuando la gestión es puntual y no hace falta una representación continuada.
3. Apoderamiento amplio y continuado: puede ser un apoderamiento registrado en el Registro de apoderamientos de la sede electrónica de la AEAT, que permite una autorización general sin pasar por notario, o un poder notarial. El poder notarial es necesario cuando el trámite exige un poder especial o la AEAT no admite la otra vía. Si el poder se otorga fuera de España suele necesitar apostilla o legalización y, si no está en castellano, traducción.

Una representación limitada a un trámite no nos permite presentar después otros distintos, como las declaraciones periódicas. Para su caso le recomendamos: {{via}}.`,
      en: `There are three usual ways for us to act before the AEAT on behalf of {{empresa}}, and the right one depends on the procedure:

1. The AEAT's "social collaboration" scheme for authorised filers (colaboración social, art. 92 of the General Tax Act): we file certain returns and procedures electronically on your behalf, with your authorisation. It only works for the forms and procedures that the rules and the AEAT include in that route.
2. AEAT representation form for one specific procedure: it is valid for filing that procedure and nothing else. We use it when the task is a one-off and no continuing representation is needed.
3. Broad, continuing authorisation: this can be an authorisation recorded in the AEAT electronic office's register of powers (Registro de apoderamientos), which allows a general authorisation without a notary, or a notarial power of attorney. A notarial power is needed when the procedure requires a special power or the AEAT does not accept the other route. If the power is granted outside Spain it usually needs an apostille or legalisation and, if it is not in Spanish, a translation.

A representation limited to one procedure does not allow us to file different ones later, such as periodic returns. For your case we recommend: {{via}}.`,
    },
    sources: ["BOE: Ley 58/2003 General Tributaria, arts. 46 (representación) y 92 (colaboración social)", "AEAT, sede electrónica: representación, Registro de apoderamientos y modelos de representación por trámite; a verificar cuáles admiten un trámite concreto y cuáles exigen poder notarial"],
    review: pending,
  },
  {
    id: "representacion-fiscal-obligatoria",
    category: "tramites",
    title: { es: "¿Cuándo es obligatorio nombrar representante fiscal?", en: "When is a fiscal representative legally required?" },
    body: {
      es: `Depende de dónde esté establecida {{empresa}}:

- Empresa establecida en otro país de la UE: no es obligatorio. La AEAT indica que quienes operan en la Península y Baleares no necesitan actuar a través de representante. Se puede nombrar uno de forma voluntaria como interlocutor ante la AEAT.
- Empresa no establecida en la UE: el IVA español exige nombrar representante con domicilio en España (art. 164.Uno.7.º de la Ley del IVA), salvo establecimiento en Canarias, Ceuta o Melilla, o en un Estado con el que haya asistencia mutua análoga a la de la UE. Qué países cuentan hoy como tales lo indica la AEAT y lo comprobamos para {{pais}}.
- Los regímenes de ventanilla única (OSS e IOSS) tienen reglas propias sobre el representante o el intermediario, que revisamos en cada caso: no damos por hecho que haya una exención general.
- El Impuesto sobre la Renta de no Residentes tiene su propia regla de representación (art. 10 del texto refundido), que es independiente de la del IVA.

Con los datos que tenemos de su caso, le diríamos: {{conclusion}}.`,
      en: `It depends on where {{empresa}} is established:

- Company established in another EU country: it is not mandatory. The tax authority (AEAT) states that businesses operating in mainland Spain and the Balearic Islands do not need to act through a representative. One can be appointed voluntarily as your contact with the AEAT.
- Company not established in the EU: Spanish VAT requires appointing a representative resident in Spain (art. 164.Uno.7.º of the VAT Act), unless it is established in the Canary Islands, Ceuta or Melilla, or in a country with mutual assistance equivalent to the EU's. Which countries count today is stated by the AEAT, and we will check it for {{pais}}.
- The one-stop-shop schemes (OSS and IOSS) have their own rules on representatives and intermediaries, which we review case by case: we do not assume there is a general exemption.
- Non-resident income tax has its own representation rule (art. 10 of the consolidated text), which is separate from VAT.

With what we know about your case, our view is: {{conclusion}}.`,
    },
    sources: ["BOE: Ley 37/1992 del IVA, art. 164.Uno.7.º; Ley 58/2003 General Tributaria, art. 47", "BOE: Real Decreto Legislativo 5/2004 (renta de no residentes), art. 10", "AEAT: guía del modelo 036 y página de no establecidos (lista de Estados con asistencia mutua)", "docs/LEGAL-MATRIX.md, filas 1b, 1c y hallazgos 1 y 2"],
    review: pending,
  },
  {
    id: "declaraciones-a-cero",
    category: "declaraciones",
    title: { es: "Declaraciones de IVA a cero en inactividad: ¿las presenta el cliente?", en: "Nil VAT returns during inactivity: can the client file them?" },
    body: {
      es: `En general, mientras {{empresa}} siga dada de alta en IVA, la AEAT espera las autoliquidaciones periódicas aunque no haya habido operaciones: se presentan sin actividad o con resultado cero. No presentarlas puede acarrear requerimientos y sanciones aunque el importe sea cero. Si no se prevé actividad, se puede estudiar la baja censal o un cambio de situación, pero lo valoramos antes de recomendarlo porque tiene consecuencias, por ejemplo volver a darse de alta más adelante.

¿Puede presentarlas usted? Sí. Las declaraciones son suyas y puede presentarlas en la sede electrónica de la AEAT con el certificado electrónico de representante de la sociedad o a través de un representante autorizado. Si las presenta usted y también las presentamos nosotros, se duplican: indíquenos quién las presenta en cada periodo. Si las lleva usted, tenga en cuenta las fechas: {{plazo}}. Si nos las encarga, constarán en la oferta.`,
      en: `In general, while {{empresa}} remains registered for VAT, the tax authority (AEAT) expects the periodic returns even when there has been no activity: they are filed as inactive or with a zero result. Not filing them can lead to requests and penalties even if the amount is zero. If no activity is expected, we can look at deregistration or a change of status, but we assess it before recommending it because it has consequences, for example having to register again later.

Can you file them yourself? Yes. The returns are yours and you can file them on the AEAT's electronic office with the company's representative electronic certificate or through an authorised representative. If you file them and we also file them, they are duplicated: tell us who files them for each period. If you handle them, mind the dates: {{plazo}}. If you hire us to do it, it will be set out in the offer.`,
    },
    sources: ["AEAT, sede electrónica: modelo 303 (declaración sin actividad) y calendario del contribuyente", "BOE: Real Decreto 1624/1992 (reglamento del IVA), art. 71; a verificar el contenido exacto sobre la obligación sin operaciones antes de citarlo"],
    review: pending,
  },
  {
    id: "modelos-303-349-390",
    category: "declaraciones",
    title: { es: "Declaraciones trimestrales y anual: 303, 349 y 390", en: "Quarterly and annual returns: forms 303, 349 and 390" },
    body: {
      es: `Estas son las tres declaraciones que suelen aparecer en una empresa no establecida con IVA en España:

- Modelo 303: autoliquidación del IVA. En general es trimestral; es mensual para quien esté obligado a ello, entre otros las grandes empresas y quienes estén inscritos en el REDEME.
- Modelo 349: declaración recapitulativa de operaciones intracomunitarias. Su periodicidad (mensual, trimestral o anual) depende de los importes de las operaciones y se determina según la normativa; para {{empresa}} la periodicidad es: {{periodicidad}}.
- Modelo 390: resumen anual del IVA, que se presenta en enero. Hay supuestos en los que no hay que presentarlo; lo comprobamos.

Las presentaciones trimestrales del 303 y del 349 se hacen, en general, en los primeros veinte días del mes siguiente al cierre del periodo; el cuarto trimestre y el resumen anual, en enero. El día límite exacto lo marca el calendario del contribuyente de la AEAT, que le enviamos con las fechas de {{empresa}}. Nosotros presentamos con los datos que usted aporta y en los plazos acordados: las cifras son responsabilidad del cliente.`,
      en: `These are the three returns that usually come up for a non-established company with VAT in Spain:

- Form 303: the VAT self-assessment. In general it is quarterly; it is monthly for those required to do so, among others large companies and businesses enrolled in the REDEME monthly VAT refund register.
- Form 349: the recapitulative statement of intra-EU transactions. Its frequency (monthly, quarterly or annual) depends on the amounts of the transactions and is set by the rules; for {{empresa}} the frequency is: {{periodicidad}}.
- Form 390: the annual VAT summary, filed in January. In some cases it does not have to be filed; we check.

Quarterly 303 and 349 filings are generally made within the first twenty days of the month after the period ends; the fourth quarter and the annual summary, in January. The exact last day is set by the AEAT's taxpayer calendar, and we will send you the dates for {{empresa}}. We file using the data you provide and within the agreed deadlines: the figures are the client's responsibility.`,
    },
    sources: ["AEAT, sede electrónica: modelos 303, 349 y 390 y calendario del contribuyente (plazos del ejercicio en curso)", "BOE: Real Decreto 1624/1992 (reglamento del IVA), arts. 71 y 78 a 81; Orden HAC que regula el 390 y exoneraciones; a verificar", "docs/LEGAL-MATRIX.md, fila 2"],
    review: pending,
  },
  {
    id: "traslado-stock-propio",
    category: "declaraciones",
    title: { es: "Traslados de stock propio entre países de la UE", en: "Moving your own stock between EU countries" },
    body: {
      es: `Enviar mercancía propia de un país de la UE a otro, por ejemplo a un almacén de un marketplace, no es una venta, pero el IVA lo trata como si lo fuera: se considera una entrega intracomunitaria exenta en el país de salida y una adquisición intracomunitaria en el de llegada (art. 17 de la Directiva 2006/112/CE, que cada país traspone a su ley). En la práctica suele significar:

- Estar dado de alta en IVA en el país de destino, con su número de IVA, si aún no lo está.
- Declarar la adquisición en ese país, en su declaración periódica, y repercutir el IVA local cuando se vendan allí las mercancías.
- Cumplir las obligaciones informativas que correspondan (declaración recapitulativa, estadística de intercambios), cuyos umbrales y formatos varían por país.
- Documentar cada traslado: transporte e inventario.

Las reglas exactas dependen del país de origen y de destino y de si se aplica algún régimen especial. Las revisamos para {{pais}} antes de que envíe el stock.`,
      en: `Sending your own goods from one EU country to another, for example to a marketplace warehouse, is not a sale, but VAT treats it as if it were one: it counts as an exempt intra-EU supply in the country of departure and an intra-EU acquisition in the country of arrival (art. 17 of Directive 2006/112/EC, which each country transposes into its own law). In practice it usually means:

- Being registered for VAT in the destination country, with its VAT number, if you are not already.
- Declaring the acquisition in that country, in its periodic return, and charging local VAT when the goods are sold there.
- Meeting the reporting duties that apply (recapitulative statement, trade statistics), whose thresholds and formats vary by country.
- Documenting each transfer: transport and inventory.

The exact rules depend on the countries of origin and destination and on whether any special scheme applies. We review them for {{pais}} before you send the stock.`,
    },
    sources: ["Directiva 2006/112/CE del IVA, art. 17 (EUR-Lex; el BOE y EUR-Lex pueden rechazar la lectura automática: a verificar el artículo)", "BOE: Ley 37/1992 del IVA (transferencia de bienes y adquisiciones intracomunitarias asimiladas); a verificar artículos", "Agencia tributaria o ministerio del país de destino"],
    review: pending,
  },
  {
    id: "envases-epr-impuesto-plastico",
    category: "producto",
    title: { es: "Envases: responsabilidad ampliada (EPR) e impuesto sobre envases de plástico", en: "Packaging: extended producer responsibility (EPR) and the plastic packaging tax" },
    body: {
      es: `Con los envases de su mercancía pueden aplicar dos obligaciones distintas, y cumplir una no cubre la otra:

1. Responsabilidad ampliada del productor (EPR) de envases (Ley 7/2022 y Real Decreto 1055/2022): quien pone envases en el mercado español como productor debe inscribirse en el Registro de Productores del MITECO, informar de los envases comercializados y financiar su gestión, normalmente a través de un sistema colectivo (SCRAP). El real decreto prevé la designación de un representante autorizado en España para productores establecidos fuera de España. Quién es el productor en su caso, y si hace falta representante, lo analizamos: desde el 12 de agosto de 2026 también es aplicable el Reglamento (UE) 2025/40 y puede cambiar quién tiene esa condición.
2. Impuesto especial sobre los envases de plástico no reutilizables (Ley 7/2022): lo gestiona la AEAT, grava la fabricación, la importación y la adquisición intracomunitaria de esos envases y se calcula por el peso de plástico no reciclado. El tipo por kilo lo fija la ley y lo calculamos con sus datos.

Para decirle si le afectan y en qué medida necesitamos: tipo de envase y material, peso por unidad, unidades al año y país de origen. En concreto: {{documentos}}.`,
      en: `Your goods' packaging can trigger two separate obligations, and meeting one does not cover the other:

1. Extended producer responsibility (EPR) for packaging (Law 7/2022 and Royal Decree 1055/2022): whoever places packaging on the Spanish market as a producer must register in the MITECO Producer Register, report the packaging placed on the market and fund its management, normally through a collective scheme (SCRAP). The royal decree provides for appointing an authorised representative in Spain for producers established outside Spain. Who the producer is in your case, and whether a representative is needed, is something we will analyse: since 12 August 2026 Regulation (EU) 2025/40 also applies and it may change who has that status.
2. Special tax on non-reusable plastic packaging (Law 7/2022): it is managed by the AEAT, applies to the manufacture, import and intra-EU acquisition of that packaging and is calculated on the weight of non-recycled plastic. The rate per kilo is set by law and we calculate it with your data.

To tell you whether they apply and to what extent we need: type of packaging and material, weight per unit, units per year and country of origin. Specifically: {{documentos}}.`,
    },
    sources: ["BOE: Ley 7/2022 de residuos y suelos contaminados (título VII, impuesto; art. 40, representante)", "BOE: Real Decreto 1055/2022 de envases y residuos de envases, arts. 15 a 17", "MITECO: Registro de Productores (sección de envases) y nota interpretativa vigente de productor (la de 13/08/2026 a comprobar)", "AEAT: impuesto especial sobre los envases de plástico no reutilizables", "docs/LEGAL-MATRIX.md, fila 4 y hallazgos 3 y 4"],
    review: pending,
  },
  {
    id: "honorarios-y-suplidos",
    category: "honorarios",
    title: { es: "Qué incluyen los honorarios y qué son gastos de terceros", en: "What the fee includes and what third-party expenses are" },
    body: {
      es: `Los honorarios de la oferta cubren el trabajo descrito en ella y nada más: lo que no aparezca en la oferta no está incluido, y se lo planteamos antes de hacerlo. Los importes son los de la oferta; no los repetimos aquí para evitar discrepancias.

Los honorarios no incluyen el IVA, las tasas y los impuestos oficiales, las contribuciones a sistemas colectivos (SCRAP) ni los costes de terceros. Los costes de terceros más habituales son apostillas y legalizaciones, traducciones juradas, notaría, mensajería y, si interviene un colaborador local en otro país, sus honorarios. Solo son suplidos los gastos que se pagan en su nombre y por su cuenta (art. 78.Tres.3.º de la Ley del IVA): los de un colaborador local lo son únicamente si se pagan así, y no si el colaborador factura a nuestra firma. Los que ya conocemos figuran por separado en la oferta. Si surge otro, se lo comunicamos antes de incurrir en él.`,
      en: `The fees in the offer cover the work described in it and nothing else: anything not in the offer is not included, and we will raise it with you before doing it. The amounts are the ones in the offer; we do not repeat them here to avoid discrepancies.

The fees do not include VAT, official fees and taxes, contributions to collective schemes (SCRAP) or third-party costs. The most common third-party costs are apostilles and legalisations, sworn translations, notary fees, courier costs and, if a local partner in another country is involved, their fees. Only expenses paid in your name and on your behalf are disbursements (suplidos, art. 78.Tres.3.º of the Spanish VAT Act): a local partner's fees are disbursements only if paid that way, and not if the partner invoices our firm. The ones we already know about are listed separately in the offer. If another one comes up, we will tell you before incurring it.`,
    },
    sources: ["src/content/fees.ts y src/content/prices.ts (qué excluyen los honorarios publicados)", "src/content/service-catalog.ts (alcance de cada servicio)", "BOE: Ley 37/1992 del IVA, art. 78.Tres.3.º (suplidos: gastos pagados en nombre y por cuenta del cliente); a verificar el artículo"],
    review: pending,
  },
  {
    id: "derivacion-asesoria-fiscal-digital",
    category: "fuera-de-alcance",
    title: { es: "Fuera de nuestro alcance: derivar a Asesoría Fiscal Digital", en: "Outside our scope: refer to Asesoría Fiscal Digital" },
    body: {
      es: `Gracias por su consulta. Esto queda fuera de lo que hacemos en European Commerce Compliance, que se centra en empresas de ecommerce que venden en España y en Europa (IVA de no establecidos, OSS e IOSS, envases, GPSR y similares). Lo que plantea, como la cuota de autónomos, el alta como autónomo societario, la pluriactividad o los gastos anteriores a la constitución de la sociedad, lo lleva Asesoría Fiscal Digital, otro despacho de nuestro grupo especializado en autónomos y pymes de España.

Si le interesa, puede contactar con ellos aquí: {{enlace_afd}}. Es solo una recomendación: no hemos compartido sus datos con ese despacho ni lo haremos sin su consentimiento, y el enlace no lleva datos personales. Si más adelante necesita algo de nuestro ámbito, aquí estamos.`,
      en: `Thank you for your enquiry. This is outside what we do at European Commerce Compliance, which focuses on ecommerce businesses selling in Spain and Europe (VAT for non-established businesses, OSS and IOSS, packaging, GPSR and similar). What you raise, such as self-employed contributions, registering as a self-employed company owner, being employed and self-employed at the same time or expenses incurred before a company is incorporated, is handled by Asesoría Fiscal Digital, another firm in our group that specialises in self-employed people and small businesses in Spain.

If you are interested, you can contact them here: {{enlace_afd}}. It is only a recommendation: we have not shared your data with that firm and will not do so without your consent, and the link carries no personal data. If you later need something within our field, we are here.`,
    },
    sources: ["docs/DECISIONS.md D-044 y D-046 (delimitación con Asesoría Fiscal Digital)", "src/lib/sister.ts (interruptor sisterLive y enlace con UTM sin datos personales)"],
    review: pending,
  },
];
