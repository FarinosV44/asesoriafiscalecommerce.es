import type { DocumentCategory } from "@/lib/documents/rules";
import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Textos de los documentos de la empresa (unidad D8, docs/APP-DESIGN.md §1.6): lista, subida, detalle y errores. Inglés (primer
 * idioma, D-066) y español de España. Solo datos, sin imports de servidor: los componentes de cliente lo importan directamente.
 * Los errores de la base de datos y del almacenamiento NUNCA llegan aquí con su texto: cada fallo se reduce a un código (`DocErrorCode`).
 */
export const DOC_ERROR_CODES = [
  "sign_in",
  "too_many",
  "not_found",
  "forbidden",
  "locked",
  "empty",
  "too_large",
  "bad_type",
  "pdf_encrypted",
  "pdf_active",
  "pdf_uninspectable",
  "duplicate",
  "plan_limit",
  "count_limit",
  "storage_limit",
  "title_required",
  "title_long",
  "category_invalid",
  "date_invalid",
  "unavailable",
  "upload_failed",
  "delete_partial",
  "failed",
] as const;
export type DocErrorCode = (typeof DOC_ERROR_CODES)[number];

export type CategoryKey = DocumentCategory | "mandate" | "engagement_letter" | "payment_receipt";

export interface DocumentsCopy {
  page: { title: string; lead: string; privacy: string; retention: string; count: (n: number) => string; usage: (used: string, limit: string | null) => string; deleted: string };
  paging: { label: string; previous: string; next: string; pageOf: (page: number, pages: number) => string };
  upload: {
    title: string;
    lead: string;
    /** D-078: aviso de que todo PDF se vuelve a guardar en el servidor y qué no conserva la copia guardada. */
    resaved: string;
    file: string;
    fileHint: string;
    fileChosen: (name: string, size: string) => string;
    name: string;
    nameHint: string;
    category: string;
    categoryPlaceholder: string;
    expires: string;
    expiresHint: string;
    submit: string;
    uploading: string;
    progress: (pct: number) => string;
    done: (name: string) => string;
    another: string;
    chooseFile: string;
    viewerTitle: string;
    viewerText: string;
  };
  categories: Record<CategoryKey, string>;
  list: {
    caption: string;
    emptyTitle: string;
    emptyText: string;
    emptyViewer: string;
    cols: { name: string; type: string; size: string; added: string; by: string; expires: string; actions: string };
    types: Record<"application/pdf" | "image/jpeg" | "image/png" | "image/webp", string>;
    you: string;
    teammate: string;
    ecc: string;
    download: string;
    downloading: string;
    noExpiry: string;
    expired: string;
    expiresIn: (days: number) => string;
    validUntil: (date: string) => string;
  };
  detail: {
    back: string;
    title: string;
    editTitle: string;
    name: string;
    category: string;
    expires: string;
    expiresHint: string;
    save: string;
    saving: string;
    saved: string;
    readOnlyTitle: string;
    readOnlyText: string;
    lockedText: string;
    facts: { type: string; size: string; added: string; by: string; fingerprint: string };
    deleteTitle: string;
    deleteText: string;
    delete: string;
    deleteConfirmTitle: string;
    deleteConfirmText: string;
    deleteConfirm: string;
    deleting: string;
    cancel: string;
  };
  errors: Record<DocErrorCode, string>;
}

const en: DocumentsCopy = {
  page: {
    title: "Documents",
    lead: "Certificates, receipts, letters and contracts for this company, kept in one private place.",
    privacy: "The people in this company can see these documents. If you open a case or an engagement with us, the ECC adviser assigned to it can see them too. We do not open your documents otherwise.",
    retention: "Files stay until you delete them or the company is deleted. Documents ECC files for an engagement are kept for the legal period and cannot be deleted here.",
    count: (n) => (n === 1 ? "1 document" : `${n} documents`),
    usage: (used, limit) => (limit ? `${used} of ${limit} used` : `${used} used`),
    deleted: "Document deleted.",
  },
  paging: { label: "Document pages", previous: "Previous", next: "Next", pageOf: (page, pages) => `Page ${page} of ${pages}` },
  upload: {
    title: "Upload a document",
    lead: "PDF, JPEG, PNG or WebP, up to 10 MB each. We check what the file really is, not just its extension. Documents with scripts, attachments or passwords are refused. Please do not upload identity documents such as passports, ID cards or driving licences: we do not ask for them here.",
    resaved: "For security we re-save every PDF on our servers, and the stored copy is the one you download. It does not keep digital signatures, form fields, links or comments. PDFs with attachments are refused, including the XML inside e-invoices such as Factur-X or ZUGFeRD. If you need a signed original kept exactly as it is, contact the team.",
    file: "File",
    fileHint: "One file at a time.",
    fileChosen: (name, size) => `${name} (${size})`,
    name: "Name",
    nameHint: "How it appears in your list. If you leave it empty we use the file name.",
    category: "Category",
    categoryPlaceholder: "Choose a category",
    expires: "Expiry date",
    expiresHint: "Optional. We mark documents that are expired or about to expire.",
    submit: "Upload document",
    uploading: "Uploading…",
    progress: (pct) => `Uploading, ${pct}%`,
    done: (name) => `Uploaded: ${name}.`,
    another: "Upload another",
    chooseFile: "Choose a file first.",
    viewerTitle: "You can read documents but not add them",
    viewerText: "Your role in this company is viewer. Ask an owner or admin if you need to add something.",
  },
  categories: {
    registration_certificate: "Registration certificate",
    vat_certificate: "VAT certificate",
    tax_residence_certificate: "Tax residence certificate",
    power_of_attorney: "Power of attorney",
    filing_receipt: "Filing receipt",
    authority_letter: "Letter from an authority",
    product_technical: "Product technical file",
    declaration_of_conformity: "Declaration of conformity",
    contract: "Contract",
    other: "Other",
    mandate: "Representation mandate",
    engagement_letter: "Engagement letter",
    payment_receipt: "Payment receipt",
  },
  list: {
    caption: "Documents of this company",
    emptyTitle: "No documents yet",
    emptyText: "Upload the first one, for example a VAT certificate, a registration letter or a signed contract.",
    emptyViewer: "Nothing has been uploaded yet. People with edit access can add documents.",
    cols: { name: "Document", type: "Type", size: "Size", added: "Added", by: "Added by", expires: "Expiry", actions: "Actions" },
    types: { "application/pdf": "PDF", "image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WebP" },
    you: "You",
    teammate: "Team member",
    ecc: "ECC",
    download: "Download",
    downloading: "Preparing…",
    noExpiry: "No expiry",
    expired: "Expired",
    expiresIn: (d) => (d === 0 ? "Expires today" : d === 1 ? "Expires tomorrow" : `Expires in ${d} days`),
    validUntil: (date) => `Valid until ${date}`,
  },
  detail: {
    back: "All documents",
    title: "Document",
    editTitle: "Details",
    name: "Name",
    category: "Category",
    expires: "Expiry date",
    expiresHint: "Leave it empty if the document does not expire.",
    save: "Save changes",
    saving: "Saving…",
    saved: "Saved.",
    readOnlyTitle: "Read only",
    readOnlyText: "You can download this document but not change it.",
    lockedText: "This document was added by ECC or belongs to an engagement, so it cannot be changed or deleted here.",
    facts: { type: "Type", size: "Size", added: "Added", by: "Added by", fingerprint: "Fingerprint of the stored copy (SHA-256)" },
    deleteTitle: "Delete this document",
    deleteText: "The file and its entry are removed for everyone in the company. This cannot be undone.",
    delete: "Delete document",
    deleteConfirmTitle: "Delete this document for good?",
    deleteConfirmText: "You will not be able to get it back from us.",
    deleteConfirm: "Yes, delete it",
    deleting: "Deleting…",
    cancel: "Keep it",
  },
  errors: {
    sign_in: "Your session has ended. Sign in again to continue.",
    too_many: "Too many requests in a short time. Wait a minute and try again.",
    not_found: "We could not find that document.",
    forbidden: "Your role in this company does not allow this.",
    locked: "This document was added by ECC or belongs to an engagement, so it cannot be changed or deleted here.",
    empty: "The file is empty.",
    too_large: "The file is larger than 10 MB. Compress it or split it and try again.",
    bad_type: "This file type is not accepted. Upload a PDF, JPEG, PNG or WebP file.",
    pdf_encrypted: "The PDF is protected with a password or encrypted. Save an unprotected copy and upload that.",
    pdf_active: "The PDF contains scripts, forms, attachments (including the XML inside an e-invoice) or automatic actions, and we do not accept those. Print it to a new PDF and upload that.",
    pdf_uninspectable: "We could not check the inside of this PDF, so we cannot accept it. Print it to a new PDF and upload that.",
    duplicate: "This exact file is already in your documents.",
    plan_limit: "You have reached the storage included in your plan. Delete documents or change plan.",
    count_limit: "This company has reached the maximum of 2,000 documents.",
    storage_limit: "This account has reached the maximum storage. Delete documents to free space.",
    title_required: "Write a name for the document.",
    title_long: "The name can have up to 160 characters.",
    category_invalid: "Choose a category from the list.",
    date_invalid: "Enter a valid date.",
    unavailable: "Documents are not available right now. Try again in a few minutes.",
    upload_failed: "We could not save the file. Nothing was added. Try again.",
    delete_partial: "The file was removed but its entry is still in the list. Try deleting it again.",
    failed: "Something went wrong. Try again.",
  },
};

const es: DocumentsCopy = {
  page: {
    title: "Documentos",
    lead: "Certificados, justificantes, cartas y contratos de esta empresa, en un solo lugar privado.",
    privacy: "Las personas de esta empresa pueden ver estos documentos. Si abres un expediente o un encargo con nosotros, también los ve el asesor de ECC al que se asigne. Fuera de eso, no abrimos tus documentos.",
    retention: "Los archivos se conservan hasta que los borres o se borre la empresa. Los documentos que ECC aporta a un encargo se guardan durante el plazo legal y no se pueden borrar desde aquí.",
    count: (n) => (n === 1 ? "1 documento" : `${n} documentos`),
    usage: (used, limit) => (limit ? `${used} de ${limit} usados` : `${used} usados`),
    deleted: "Documento borrado.",
  },
  paging: { label: "Páginas de documentos", previous: "Anterior", next: "Siguiente", pageOf: (page, pages) => `Página ${page} de ${pages}` },
  upload: {
    title: "Subir un documento",
    lead: "PDF, JPEG, PNG o WebP, de hasta 10 MB cada uno. Comprobamos qué es el archivo de verdad, no solo su extensión. Los documentos con scripts, adjuntos o contraseña se rechazan. No subas documentos de identidad (DNI, NIE, pasaporte o carnet de conducir): aquí no los pedimos.",
    resaved: "Por seguridad volvemos a guardar cada PDF en nuestros servidores, y la copia guardada es la que descargas. No mantiene firmas digitales, campos de formulario, enlaces ni comentarios. Los PDF con archivos adjuntos se rechazan, también el XML de las facturas electrónicas como Factur-X o ZUGFeRD. Si necesitas conservar tal cual un original firmado, escríbenos.",
    file: "Archivo",
    fileHint: "De uno en uno.",
    fileChosen: (name, size) => `${name} (${size})`,
    name: "Nombre",
    nameHint: "Cómo aparece en tu lista. Si lo dejas vacío, usamos el nombre del archivo.",
    category: "Categoría",
    categoryPlaceholder: "Elige una categoría",
    expires: "Fecha de caducidad",
    expiresHint: "Opcional. Marcamos los documentos caducados o a punto de caducar.",
    submit: "Subir documento",
    uploading: "Subiendo…",
    progress: (pct) => `Subiendo, ${pct} %`,
    done: (name) => `Subido: ${name}.`,
    another: "Subir otro",
    chooseFile: "Elige primero un archivo.",
    viewerTitle: "Puedes leer los documentos, pero no añadirlos",
    viewerText: "Tu rol en esta empresa es lector. Pide a un propietario o administrador que lo añada si hace falta.",
  },
  categories: {
    registration_certificate: "Certificado de alta",
    vat_certificate: "Certificado de IVA",
    tax_residence_certificate: "Certificado de residencia fiscal",
    power_of_attorney: "Poder notarial",
    filing_receipt: "Justificante de presentación",
    authority_letter: "Carta de una administración",
    product_technical: "Ficha técnica de producto",
    declaration_of_conformity: "Declaración de conformidad",
    contract: "Contrato",
    other: "Otro",
    mandate: "Mandato de representación",
    engagement_letter: "Hoja de encargo",
    payment_receipt: "Justificante de pago",
  },
  list: {
    caption: "Documentos de esta empresa",
    emptyTitle: "Todavía no hay documentos",
    emptyText: "Sube el primero, por ejemplo un certificado de IVA, una carta de alta o un contrato firmado.",
    emptyViewer: "Todavía no se ha subido nada. Quien tiene permiso de edición puede añadir documentos.",
    cols: { name: "Documento", type: "Tipo", size: "Tamaño", added: "Añadido", by: "Añadido por", expires: "Caducidad", actions: "Acciones" },
    types: { "application/pdf": "PDF", "image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WebP" },
    you: "Tú",
    teammate: "Persona del equipo",
    ecc: "ECC",
    download: "Descargar",
    downloading: "Preparando…",
    noExpiry: "Sin caducidad",
    expired: "Caducado",
    expiresIn: (d) => (d === 0 ? "Caduca hoy" : d === 1 ? "Caduca mañana" : `Caduca en ${d} días`),
    validUntil: (date) => `Vigente hasta el ${date}`,
  },
  detail: {
    back: "Todos los documentos",
    title: "Documento",
    editTitle: "Detalles",
    name: "Nombre",
    category: "Categoría",
    expires: "Fecha de caducidad",
    expiresHint: "Déjala vacía si el documento no caduca.",
    save: "Guardar cambios",
    saving: "Guardando…",
    saved: "Guardado.",
    readOnlyTitle: "Solo lectura",
    readOnlyText: "Puedes descargar este documento, pero no cambiarlo.",
    lockedText: "Este documento lo ha aportado ECC o pertenece a un encargo, así que no se puede cambiar ni borrar desde aquí.",
    facts: { type: "Tipo", size: "Tamaño", added: "Añadido", by: "Añadido por", fingerprint: "Huella de la copia guardada (SHA-256)" },
    deleteTitle: "Borrar este documento",
    deleteText: "El archivo y su ficha se eliminan para todas las personas de la empresa. No se puede deshacer.",
    delete: "Borrar documento",
    deleteConfirmTitle: "¿Borrar este documento para siempre?",
    deleteConfirmText: "No podremos recuperarlo.",
    deleteConfirm: "Sí, borrarlo",
    deleting: "Borrando…",
    cancel: "Conservarlo",
  },
  errors: {
    sign_in: "Tu sesión ha terminado. Vuelve a entrar para continuar.",
    too_many: "Demasiadas peticiones en poco tiempo. Espera un minuto y prueba de nuevo.",
    not_found: "No hemos encontrado ese documento.",
    forbidden: "Tu rol en esta empresa no permite esta acción.",
    locked: "Este documento lo ha aportado ECC o pertenece a un encargo, así que no se puede cambiar ni borrar desde aquí.",
    empty: "El archivo está vacío.",
    too_large: "El archivo pesa más de 10 MB. Comprímelo o divídelo y prueba de nuevo.",
    bad_type: "Este tipo de archivo no se acepta. Sube un PDF, un JPEG, un PNG o un WebP.",
    pdf_encrypted: "El PDF está protegido con contraseña o cifrado. Guarda una copia sin protección y sube esa.",
    pdf_active: "El PDF lleva scripts, formularios, adjuntos (también el XML de una factura electrónica) o acciones automáticas, y no los aceptamos. Imprímelo a un PDF nuevo y sube ese.",
    pdf_uninspectable: "No hemos podido revisar el interior de este PDF y por eso no podemos aceptarlo. Imprímelo a un PDF nuevo y sube ese.",
    duplicate: "Este mismo archivo ya está en tus documentos.",
    plan_limit: "Has llegado al almacenamiento que incluye tu plan. Borra documentos o cambia de plan.",
    count_limit: "Esta empresa ha llegado al máximo de 2.000 documentos.",
    storage_limit: "Esta cuenta ha llegado al almacenamiento máximo. Borra documentos para liberar espacio.",
    title_required: "Escribe un nombre para el documento.",
    title_long: "El nombre puede tener hasta 160 caracteres.",
    category_invalid: "Elige una categoría de la lista.",
    date_invalid: "Introduce una fecha válida.",
    unavailable: "Los documentos no están disponibles ahora mismo. Inténtalo de nuevo en unos minutos.",
    upload_failed: "No hemos podido guardar el archivo. No se ha añadido nada. Inténtalo de nuevo.",
    delete_partial: "Se ha quitado el archivo, pero su ficha sigue en la lista. Prueba a borrarlo otra vez.",
    failed: "Algo ha salido mal. Inténtalo de nuevo.",
  },
};

const COPY: Record<PlatformLang, DocumentsCopy> = { en, es };
export const documentsCopy = (lang: PlatformLang): DocumentsCopy => COPY[lang];
