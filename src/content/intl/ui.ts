import { site } from "../site";
import { countryCodes, needCodes } from "./codes";
import type { FormLocale } from "./types";

export { countryCodes, needCodes };

/** Textos de interfaz por idioma. Revisión lingüística pendiente (docs/LEGAL-REVIEW.md, inbound). */
export type Ui = {
  langName: string;
  home: string;
  servicesMenu: string;
  phoneCta: string;
  quoteCta: string;
  skip: string;
  breadcrumbServices: string;
  forWhomTitle: string;
  scopeTitle: string;
  documentsTitle: string;
  documentsNote: string;
  processTitle: string;
  notThisTitle: string;
  providerTitle: string;
  faqTitle: string;
  sourcesTitle: string;
  updated: string;
  relatedTitle: string;
  toolsTitle: string;
  toolsNote: string;
  ctaTitle: string;
  ctaText: string;
  orCall: string;
  footerTagline: string;
  footerBacking: string;
  privacy: string;
  legalNotice: string;
  spanishSite: string;
  languages: string;
  cookieText: string;
  cookieMore: string;
  cookieAccept: string;
  cookieReject: string;
  notFoundTitle: string;
  notFoundText: string;
  /** Idiomas de atención (#64): frase para portada, páginas y pie. */
  served: string;
  modalitiesTitle: string;
  outcomesTitle: string;
  /** Honorarios distintos de tasas, impuestos y costes de terceros; sin precios publicados. */
  feesNote: string;
  /** Aceptación sujeta a evaluación y mandato escrito, sin tono alarmista (#65). */
  acceptanceNote: string;
  form: {
    eyebrow: string;
    steps: [string, string, string];
    stepOf: (n: number) => string;
    country: string;
    countryPlaceholder: string;
    role: string;
    roles: { code: string; label: string }[];
    channels: string;
    channelOptions: { code: string; label: string }[];
    /**
     * Variante para páginas que no son sobre España (países y canales ingleses, D-083): la pregunta de canales y las opciones
     * de «Amazon» y de IVA hablan de Europa, no de Amazon.es ni del IVA español. Solo el inglés la define.
     */
    europe?: { channels: string; channelOptions: { code: string; label: string }[]; needs: { code: string; label: string }[] };
    need: string;
    needs: { code: string; label: string }[];
    product: string;
    productPlaceholder: string;
    sales: string;
    salesOptions: { code: string; label: string }[];
    status: string;
    statusOptions: { code: string; label: string }[];
    urgency: string;
    urgencyOptions: { code: string; label: string }[];
    name: string;
    company: string;
    email: string;
    phone: string;
    contactHint: string;
    message: string;
    optional: string;
    privacyLabel: (link: string) => [string, string, string];
    marketing: string;
    back: string;
    next: string;
    send: string;
    sending: string;
    summary: string;
    edit: string;
    doneTitle: string;
    doneText: (ref: string) => string;
    doneUrgent: string;
    errors: { country: string; need: string; name: string; contact: string; email: string; privacy: string; generic: string };
    /** Preguntas del embudo EPR (#61), solo si se marca representación EPR o envases. */
    epr: {
      title: string;
      materials: string;
      materialOptions: { code: string; label: string }[];
      tonnes: string;
      tonnesOptions: { code: string; label: string }[];
      flow: string;
      flowOptions: { code: string; label: string }[];
      scheme: string;
      schemeOptions: { code: string; label: string }[];
    };
  };
  express: { title: string; text: string; problem: string; problemPlaceholder: string; urgent: string; send: string; done: (ref: string) => string };
};

const roles = {
  en: ["Manufacturer or brand owner", "Importer or distributor", "Marketplace seller", "Other"],
  fr: ["Fabricant ou titulaire de marque", "Importateur ou distributeur", "Vendeur sur marketplace", "Autre"],
  de: ["Hersteller oder Markeninhaber", "Importeur oder Händler", "Marktplatz-Verkäufer", "Sonstiges"],
  it: ["Produttore o titolare del marchio", "Importatore o distributore", "Venditore su marketplace", "Altro"],
  nl: ["Fabrikant of merkeigenaar", "Importeur of distributeur", "Verkoper op een marketplace", "Anders"],
  es: ["Fabricante o titular de la marca", "Importador o distribuidor", "Vendedor en marketplace", "Otro"],
};
const roleCodes = ["manufacturer", "importer", "seller", "other"];

const channelLabels = {
  en: ["Amazon.es", "Own online shop", "Other marketplaces", "Retail or B2B distributors"],
  fr: ["Amazon.es", "Boutique en ligne propre", "Autres marketplaces", "Distributeurs ou revendeurs B2B"],
  de: ["Amazon.es", "Eigener Onlineshop", "Andere Marktplätze", "Händler oder B2B-Vertrieb"],
  it: ["Amazon.es", "Negozio online proprio", "Altri marketplace", "Rivenditori o distributori B2B"],
  nl: ["Amazon.es", "Eigen webshop", "Andere marketplaces", "Retail of B2B-distributeurs"],
  es: ["Amazon.es", "Tienda online propia", "Otros marketplaces", "Distribuidores o minoristas B2B"],
};
const channelCodes = ["amazon", "shop", "marketplaces", "b2b"];

const needLabels = {
  en: ["EPR authorised representative", "Packaging registration", "Spanish VAT registration", "Fiscal representative", "GPSR / product safety", "E-commerce lawyer", "Selling on Amazon Spain", "Not sure yet"],
  fr: ["Mandataire REP", "Enregistrement des emballages", "Immatriculation TVA en Espagne", "Représentant fiscal", "RSGP / sécurité des produits", "Avocat e-commerce", "Vendre sur Amazon Espagne", "Je ne sais pas encore"],
  de: ["EPR-Bevollmächtigter", "Verpackungsregistrierung", "Umsatzsteuerregistrierung in Spanien", "Fiskalvertreter", "GPSR / Produktsicherheit", "E-Commerce-Anwalt", "Verkaufen auf Amazon Spanien", "Noch unklar"],
  it: ["Rappresentante autorizzato EPR", "Registrazione imballaggi", "Partita IVA spagnola", "Rappresentante fiscale", "GPSR / sicurezza dei prodotti", "Avvocato e-commerce", "Vendere su Amazon Spagna", "Non lo so ancora"],
  nl: ["Gemachtigde vertegenwoordiger EPR", "Registratie verpakkingen", "Spaans btw-nummer", "Fiscaal vertegenwoordiger", "GPSR / productveiligheid", "Advocaat e-commerce", "Verkopen op Amazon Spanje", "Weet ik nog niet"],
  es: ["Representante autorizado EPR", "Registro de envases", "Alta en el IVA español", "Representante fiscal", "GPSR / seguridad de producto", "Abogado ecommerce", "Vender en Amazon España", "Aún no lo sé"],
};

const salesLabels = {
  en: ["To consumers (B2C)", "To businesses (B2B)", "Both"],
  fr: ["Aux consommateurs (B2C)", "Aux entreprises (B2B)", "Les deux"],
  de: ["An Verbraucher (B2C)", "An Unternehmen (B2B)", "Beides"],
  it: ["A consumatori (B2C)", "Ad aziende (B2B)", "Entrambi"],
  nl: ["Aan consumenten (B2C)", "Aan bedrijven (B2B)", "Beide"],
  es: ["A consumidores (B2C)", "A empresas (B2B)", "Ambos"],
};
const salesCodes = ["b2c", "b2b", "both"];

const statusLabels = {
  en: ["Not selling in Spain yet", "Already selling, nothing registered", "Already registered, need ongoing compliance", "I received a notice or request"],
  fr: ["Je ne vends pas encore en Espagne", "Je vends déjà, sans enregistrement", "Déjà enregistré, besoin d'un suivi", "J'ai reçu une demande ou une notification"],
  de: ["Noch kein Verkauf in Spanien", "Verkaufe bereits, nichts registriert", "Bereits registriert, laufende Betreuung nötig", "Ich habe ein Schreiben oder eine Aufforderung erhalten"],
  it: ["Non vendo ancora in Spagna", "Vendo già, senza registrazioni", "Già registrato, mi serve assistenza continuativa", "Ho ricevuto una richiesta o una notifica"],
  nl: ["Nog niet actief in Spanje", "Verkoop al, niets geregistreerd", "Al geregistreerd, zoek doorlopende ondersteuning", "Ik heb een brief of verzoek ontvangen"],
  es: ["Aún no vendo en España", "Ya vendo y no tengo nada registrado", "Ya estoy registrado y necesito el servicio recurrente", "He recibido un requerimiento o notificación"],
};
const statusCodes = ["planning", "unregistered", "registered", "notice"];

const urgencyLabels = {
  en: ["In the next few weeks", "In the coming months", "Urgent: there is a deadline"],
  fr: ["Dans les prochaines semaines", "Dans les prochains mois", "Urgent : il y a un délai"],
  de: ["In den nächsten Wochen", "In den nächsten Monaten", "Dringend: Es läuft eine Frist"],
  it: ["Nelle prossime settimane", "Nei prossimi mesi", "Urgente: c'è una scadenza"],
  nl: ["In de komende weken", "In de komende maanden", "Dringend: er loopt een termijn"],
  es: ["En las próximas semanas", "En los próximos meses", "Urgente: hay un plazo"],
};
const urgencyCodes = ["weeks", "months", "deadline"];

const materialCodes = ["paper", "plastic", "glass", "metal", "wood", "composite"];
const tonnesCodes = ["lt1", "1-15", "15-50", "gt50", "unknown"];
const flowCodes = ["household", "commercial", "both"];
const schemeCodes = ["yes", "no", "unknown"];
const eprLabels = {
  en: { title: "About your packaging", materials: "Packaging materials", m: ["Paper and cardboard", "Plastic", "Glass", "Metal", "Wood", "Composite"], tonnes: "Approximate packaging placed in Spain per year", t: ["Under 1 tonne", "1 to 15 tonnes", "15 to 50 tonnes", "Over 50 tonnes", "I don't know yet"], flow: "Where does the packaging end up?", f: ["With households", "With businesses", "Both"], scheme: "Are you already in a Spanish collective scheme (SCRAP)?", s: ["Yes", "No", "Not sure"] },
  fr: { title: "Vos emballages", materials: "Matériaux d'emballage", m: ["Papier et carton", "Plastique", "Verre", "Métal", "Bois", "Composite"], tonnes: "Emballages mis sur le marché espagnol par an (approx.)", t: ["Moins d'une tonne", "1 à 15 tonnes", "15 à 50 tonnes", "Plus de 50 tonnes", "Je ne sais pas encore"], flow: "Où finissent les emballages ?", f: ["Chez les ménages", "Chez les professionnels", "Les deux"], scheme: "Adhérez-vous déjà à un éco-organisme espagnol (SCRAP) ?", s: ["Oui", "Non", "Je ne sais pas"] },
  de: { title: "Zu Ihren Verpackungen", materials: "Verpackungsmaterialien", m: ["Papier und Pappe", "Kunststoff", "Glas", "Metall", "Holz", "Verbund"], tonnes: "Verpackungsmenge in Spanien pro Jahr (ca.)", t: ["Unter 1 Tonne", "1 bis 15 Tonnen", "15 bis 50 Tonnen", "Über 50 Tonnen", "Noch unklar"], flow: "Wo fallen die Verpackungen an?", f: ["Bei Privathaushalten", "Bei Gewerbekunden", "Beides"], scheme: "Sind Sie bereits Mitglied eines spanischen Systems (SCRAP)?", s: ["Ja", "Nein", "Weiß nicht"] },
  it: { title: "I suoi imballaggi", materials: "Materiali di imballaggio", m: ["Carta e cartone", "Plastica", "Vetro", "Metallo", "Legno", "Poliaccoppiato"], tonnes: "Imballaggi immessi in Spagna all'anno (circa)", t: ["Meno di 1 tonnellata", "Da 1 a 15 tonnellate", "Da 15 a 50 tonnellate", "Oltre 50 tonnellate", "Non lo so ancora"], flow: "Dove finiscono gli imballaggi?", f: ["Presso le famiglie", "Presso aziende", "Entrambi"], scheme: "Aderisce già a un sistema collettivo spagnolo (SCRAP)?", s: ["Sì", "No", "Non so"] },
  nl: { title: "Over uw verpakkingen", materials: "Verpakkingsmaterialen", m: ["Papier en karton", "Kunststof", "Glas", "Metaal", "Hout", "Composiet"], tonnes: "Verpakkingen per jaar op de Spaanse markt (ongeveer)", t: ["Minder dan 1 ton", "1 tot 15 ton", "15 tot 50 ton", "Meer dan 50 ton", "Weet ik nog niet"], flow: "Waar komen de verpakkingen terecht?", f: ["Bij huishoudens", "Bij bedrijven", "Beide"], scheme: "Bent u al aangesloten bij een Spaans collectief systeem (SCRAP)?", s: ["Ja", "Nee", "Weet ik niet"] },
  es: { title: "Sobre tus envases", materials: "Materiales de los envases", m: ["Papel y cartón", "Plástico", "Vidrio", "Metal", "Madera", "Compuesto"], tonnes: "Envases puestos en el mercado español al año (aprox.)", t: ["Menos de 1 tonelada", "De 1 a 15 toneladas", "De 15 a 50 toneladas", "Más de 50 toneladas", "Aún no lo sé"], flow: "¿Dónde acaban los envases?", f: ["En hogares", "En empresas", "En ambos"], scheme: "¿Estás adherido ya a un SCRAP en España?", s: ["Sí", "No", "No lo sé"] },
};

const opts = (codes: readonly string[], labels: string[]) => codes.map((code, i) => ({ code, label: labels[i] }));
const epr = (l: FormLocale): Ui["form"]["epr"] => {
  const e = eprLabels[l];
  return {
    title: e.title,
    materials: e.materials,
    materialOptions: opts(materialCodes, e.m),
    tonnes: e.tonnes,
    tonnesOptions: opts(tonnesCodes, e.t),
    flow: e.flow,
    flowOptions: opts(flowCodes, e.f),
    scheme: e.scheme,
    schemeOptions: opts(schemeCodes, e.s),
  };
};

export const ui: Record<FormLocale, Ui> = {
  en: {
    langName: "English",
    home: "Home",
    servicesMenu: "Selling in Spain",
    phoneCta: "Call us",
    quoteCta: "Request a quote",
    skip: "Skip to content",
    breadcrumbServices: "Selling in Spain",
    forWhomTitle: "Who this is for",
    scopeTitle: "What we do for you",
    documentsTitle: "What we will usually ask for",
    documentsNote: "Only once you decide to go ahead. The first request form never asks for documents.",
    processTitle: "How it works",
    notThisTitle: "Not to be confused with",
    providerTitle: "Who provides the service",
    faqTitle: "Frequently asked questions",
    sourcesTitle: "Official sources",
    updated: "Sources checked on",
    relatedTitle: "Related services",
    toolsTitle: "Free self-assessment",
    toolsNote: "Currently available in Spanish.",
    ctaTitle: "Tell us how you sell in Spain",
    ctaText: "We review your case and reply with the steps you need and a written quote. No account, no obligation.",
    orCall: "or call",
    footerTagline: "Tax, EPR, product compliance and legal services for foreign companies selling in Spain.",
    footerBacking: "Legal and tax services provided by Praetoria Abogados, Spain.",
    privacy: "Privacy notice",
    legalNotice: "Legal notice (Spanish)",
    spanishSite: "Versión en español",
    languages: "Language",
    cookieText: "We use technical storage so the site works. With your consent we will also use analytics cookies to see which pages are useful.",
    cookieMore: "Privacy notice",
    cookieAccept: "Accept",
    cookieReject: "Reject",
    notFoundTitle: "Page not found",
    notFoundText: "The link may have changed. Go back to the start or tell us what you were looking for.",
    served: "We work in Spanish, English, French, Italian, German and Dutch.",
    modalitiesTitle: "Ways to work with us",
    outcomesTitle: "What you get",
    feesNote: "Indicative fees, excluding VAT. Every quote is written and tailored. Our fees are shown separately from official fees, taxes, environmental contributions and third-party costs, which are passed on at cost or paid by you directly.",
    acceptanceNote: "We take on each representation after reviewing your case and signing a written mandate, so you know exactly what we cover from day one.",
    form: {
      eyebrow: "Quote in 3 steps · no account needed",
      steps: ["Your company", "What you need", "Contact details"],
      stepOf: (n) => `Step ${n} of 3`,
      country: "Where is your company established?",
      countryPlaceholder: "Select a country",
      role: "Your role",
      roles: opts(roleCodes, roles.en),
      channels: "How do you sell, or plan to sell, in Spain?",
      channelOptions: opts(channelCodes, channelLabels.en),
      europe: {
        channels: "How do you sell, or plan to sell, in Europe?",
        channelOptions: opts(channelCodes, ["Amazon (EU marketplaces)", "Own online shop", "Other marketplaces", "Retail or B2B distributors"]),
        needs: opts(needCodes, ["EPR authorised representative", "Packaging registration", "VAT registration", "Fiscal representative", "GPSR / product safety", "E-commerce lawyer", "Selling on Amazon in Europe", "Not sure yet"]),
      },
      need: "What do you need?",
      needs: opts(needCodes, needLabels.en),
      product: "What products do you sell?",
      productPlaceholder: "e.g. cosmetics in glass jars, small electronics",
      sales: "Who do you sell to?",
      salesOptions: opts(salesCodes, salesLabels.en),
      status: "Where are you now?",
      statusOptions: opts(statusCodes, statusLabels.en),
      urgency: "When do you need it?",
      urgencyOptions: opts(urgencyCodes, urgencyLabels.en),
      name: "Name",
      company: "Company",
      email: "Email",
      phone: "Phone",
      contactHint: "Email or phone: one is enough.",
      message: "Anything else we should know?",
      optional: "(optional)",
      privacyLabel: (link) => ["I have read the ", link, ". We will only use your details to reply to this request. Sending it does not create a client relationship or stop any deadline."],
      marketing: "Send me regulatory updates by email (optional).",
      back: "Back",
      next: "Continue",
      send: "Send request",
      sending: "Sending…",
      summary: "Summary",
      edit: "Change",
      doneTitle: "Request received",
      doneText: (ref) => `Your reference is ${ref}. A professional will review it and reply on working days (Spanish time).`,
      doneUrgent: "If it is urgent, call +34 960 382 362 and quote the reference.",
      errors: {
        country: "Please select a country",
        need: "Choose at least one option, or “Not sure yet”",
        name: "Please enter your name",
        contact: "Please give an email or a phone number",
        email: "Please check the email address",
        privacy: "Please confirm you have read the privacy notice",
        generic: `We could not send your request. Please email ${site.email} or call +34 960 382 362.`,
      },
      epr: epr("en"),
    },
    express: {
      title: "Prefer to talk first?",
      text: "Leave a short message and a phone number and we will call you back.",
      problem: "What is it about?",
      problemPlaceholder: "e.g. Amazon asks us for a Spanish packaging registration number",
      urgent: "It is urgent (deadline, blocked listing, official request)",
      send: "Call me back",
      done: (ref) => `Received. Reference ${ref}. We will get back to you shortly.`,
    },
  },
  fr: {
    langName: "Français",
    home: "Accueil",
    servicesMenu: "Vendre en Espagne",
    phoneCta: "Appelez-nous",
    quoteCta: "Demander un devis",
    skip: "Aller au contenu",
    breadcrumbServices: "Vendre en Espagne",
    forWhomTitle: "Pour qui",
    scopeTitle: "Ce que nous faisons pour vous",
    documentsTitle: "Ce que nous vous demanderons en général",
    documentsNote: "Seulement si vous décidez d'avancer. Le premier formulaire ne demande aucun document.",
    processTitle: "Comment ça se passe",
    notThisTitle: "À ne pas confondre avec",
    providerTitle: "Qui fournit le service",
    faqTitle: "Questions fréquentes",
    sourcesTitle: "Sources officielles",
    updated: "Sources vérifiées le",
    relatedTitle: "Services liés",
    toolsTitle: "Auto-évaluation gratuite",
    toolsNote: "Disponible pour l'instant en espagnol.",
    ctaTitle: "Dites-nous comment vous vendez en Espagne",
    ctaText: "Nous étudions votre cas et vous répondons avec les démarches nécessaires et un devis écrit. Sans compte ni engagement.",
    orCall: "ou appelez le",
    footerTagline: "Fiscalité, REP, conformité des produits et services juridiques pour les entreprises étrangères qui vendent en Espagne.",
    footerBacking: "Services juridiques et fiscaux assurés par Praetoria Abogados, Espagne.",
    privacy: "Protection des données",
    legalNotice: "Mentions légales (espagnol)",
    spanishSite: "Versión en español",
    languages: "Langue",
    cookieText: "Nous utilisons un stockage technique pour que le site fonctionne. Avec votre accord, nous utiliserons aussi des cookies de mesure d'audience pour savoir quelles pages sont utiles.",
    cookieMore: "Protection des données",
    cookieAccept: "Accepter",
    cookieReject: "Refuser",
    notFoundTitle: "Page introuvable",
    notFoundText: "Le lien a peut-être changé. Revenez à l'accueil ou dites-nous ce que vous cherchiez.",
    served: "Nous vous accompagnons en espagnol, anglais, français, italien, allemand et néerlandais.",
    modalitiesTitle: "Formules d'accompagnement",
    outcomesTitle: "Ce que vous obtenez",
    feesNote: "Honoraires indicatifs, hors TVA. Chaque devis est écrit et personnalisé. Nos honoraires sont distincts des taxes, impôts, contributions environnementales et frais de tiers, refacturés à l'euro près ou réglés directement par vous.",
    acceptanceNote: "Nous acceptons chaque représentation après étude de votre dossier et signature d'un mandat écrit : vous savez dès le premier jour ce qui est couvert.",
    form: {
      eyebrow: "Devis en 3 étapes · sans création de compte",
      steps: ["Votre entreprise", "Votre besoin", "Vos coordonnées"],
      stepOf: (n) => `Étape ${n} sur 3`,
      country: "Où votre entreprise est-elle établie ?",
      countryPlaceholder: "Choisissez un pays",
      role: "Votre rôle",
      roles: opts(roleCodes, roles.fr),
      channels: "Comment vendez-vous, ou comptez-vous vendre, en Espagne ?",
      channelOptions: opts(channelCodes, channelLabels.fr),
      need: "De quoi avez-vous besoin ?",
      needs: opts(needCodes, needLabels.fr),
      product: "Quels produits vendez-vous ?",
      productPlaceholder: "ex. cosmétiques en pots de verre, petit électroménager",
      sales: "À qui vendez-vous ?",
      salesOptions: opts(salesCodes, salesLabels.fr),
      status: "Où en êtes-vous ?",
      statusOptions: opts(statusCodes, statusLabels.fr),
      urgency: "Pour quand ?",
      urgencyOptions: opts(urgencyCodes, urgencyLabels.fr),
      name: "Nom",
      company: "Entreprise",
      email: "E-mail",
      phone: "Téléphone",
      contactHint: "E-mail ou téléphone : l'un des deux suffit.",
      message: "Autre chose à nous dire ?",
      optional: "(facultatif)",
      privacyLabel: (link) => ["J'ai lu la ", link, ". Vos données ne serviront qu'à répondre à cette demande. Son envoi ne crée pas de relation client et n'interrompt aucun délai."],
      marketing: "Je souhaite recevoir l'actualité réglementaire par e-mail (facultatif).",
      back: "Retour",
      next: "Continuer",
      send: "Envoyer la demande",
      sending: "Envoi…",
      summary: "Récapitulatif",
      edit: "Modifier",
      doneTitle: "Demande reçue",
      doneText: (ref) => `Votre référence est ${ref}. Un professionnel l'étudiera et vous répondra les jours ouvrables (heure espagnole).`,
      doneUrgent: "En cas d'urgence, appelez le +34 960 382 362 en indiquant la référence.",
      errors: {
        country: "Choisissez un pays",
        need: "Choisissez au moins une option, ou « Je ne sais pas encore »",
        name: "Indiquez votre nom",
        contact: "Indiquez un e-mail ou un téléphone",
        email: "Vérifiez l'adresse e-mail",
        privacy: "Confirmez avoir lu la politique de protection des données",
        generic: `Votre demande n'a pas pu être envoyée. Écrivez à ${site.email} ou appelez le +34 960 382 362.`,
      },
      epr: epr("fr"),
    },
    express: {
      title: "Vous préférez en parler d'abord ?",
      text: "Laissez un court message et un numéro de téléphone, nous vous rappelons.",
      problem: "De quoi s'agit-il ?",
      problemPlaceholder: "ex. Amazon nous demande un numéro d'enregistrement des emballages en Espagne",
      urgent: "C'est urgent (délai, annonce bloquée, demande officielle)",
      send: "Être rappelé",
      done: (ref) => `Bien reçu. Référence ${ref}. Nous revenons vers vous rapidement.`,
    },
  },
  de: {
    langName: "Deutsch",
    home: "Start",
    servicesMenu: "Verkaufen in Spanien",
    phoneCta: "Anrufen",
    quoteCta: "Angebot anfordern",
    skip: "Zum Inhalt",
    breadcrumbServices: "Verkaufen in Spanien",
    forWhomTitle: "Für wen",
    scopeTitle: "Was wir für Sie übernehmen",
    documentsTitle: "Was wir in der Regel benötigen",
    documentsNote: "Erst wenn Sie sich für den Auftrag entscheiden. Das erste Formular fragt keine Unterlagen ab.",
    processTitle: "So läuft es ab",
    notThisTitle: "Nicht zu verwechseln mit",
    providerTitle: "Wer die Leistung erbringt",
    faqTitle: "Häufige Fragen",
    sourcesTitle: "Amtliche Quellen",
    updated: "Quellen geprüft am",
    relatedTitle: "Verwandte Leistungen",
    toolsTitle: "Kostenlose Selbsteinschätzung",
    toolsNote: "Derzeit auf Spanisch verfügbar.",
    ctaTitle: "Erzählen Sie uns, wie Sie in Spanien verkaufen",
    ctaText: "Wir prüfen Ihren Fall und antworten mit den nötigen Schritten und einem schriftlichen Angebot. Ohne Konto, unverbindlich.",
    orCall: "oder rufen Sie an:",
    footerTagline: "Steuern, EPR, Produktkonformität und Rechtsberatung für ausländische Unternehmen, die in Spanien verkaufen.",
    footerBacking: "Rechts- und Steuerleistungen durch Praetoria Abogados, Spanien.",
    privacy: "Datenschutz",
    legalNotice: "Impressum (Spanisch)",
    spanishSite: "Versión en español",
    languages: "Sprache",
    cookieText: "Wir nutzen technisch notwendige Speicherung, damit die Website funktioniert. Mit Ihrer Einwilligung setzen wir zusätzlich Analyse-Cookies ein, um zu sehen, welche Seiten hilfreich sind.",
    cookieMore: "Datenschutz",
    cookieAccept: "Akzeptieren",
    cookieReject: "Ablehnen",
    notFoundTitle: "Seite nicht gefunden",
    notFoundText: "Der Link hat sich vielleicht geändert. Gehen Sie zur Startseite oder schreiben Sie uns, was Sie gesucht haben.",
    served: "Wir betreuen Sie auf Spanisch, Englisch, Französisch, Italienisch, Deutsch und Niederländisch.",
    modalitiesTitle: "So können Sie mit uns arbeiten",
    outcomesTitle: "Was Sie erhalten",
    feesNote: "Richtwerte, zuzüglich Mehrwertsteuer. Jedes Angebot ist schriftlich und individuell. Unser Honorar wird getrennt von Gebühren, Steuern, Umweltbeiträgen und Drittkosten ausgewiesen, die zum Selbstkostenpreis weiterberechnet oder direkt von Ihnen gezahlt werden.",
    acceptanceNote: "Wir übernehmen jede Vertretung nach Prüfung Ihres Falls und Unterzeichnung einer schriftlichen Vollmacht. So wissen Sie vom ersten Tag an, was abgedeckt ist.",
    form: {
      eyebrow: "Angebot in 3 Schritten · ohne Konto",
      steps: ["Ihr Unternehmen", "Ihr Bedarf", "Kontakt"],
      stepOf: (n) => `Schritt ${n} von 3`,
      country: "Wo ist Ihr Unternehmen ansässig?",
      countryPlaceholder: "Land auswählen",
      role: "Ihre Rolle",
      roles: opts(roleCodes, roles.de),
      channels: "Wie verkaufen Sie in Spanien oder wie planen Sie es?",
      channelOptions: opts(channelCodes, channelLabels.de),
      need: "Was benötigen Sie?",
      needs: opts(needCodes, needLabels.de),
      product: "Welche Produkte verkaufen Sie?",
      productPlaceholder: "z. B. Kosmetik in Glasbehältern, Kleinelektronik",
      sales: "An wen verkaufen Sie?",
      salesOptions: opts(salesCodes, salesLabels.de),
      status: "Wo stehen Sie gerade?",
      statusOptions: opts(statusCodes, statusLabels.de),
      urgency: "Bis wann?",
      urgencyOptions: opts(urgencyCodes, urgencyLabels.de),
      name: "Name",
      company: "Unternehmen",
      email: "E-Mail",
      phone: "Telefon",
      contactHint: "E-Mail oder Telefon: eines genügt.",
      message: "Möchten Sie uns noch etwas mitteilen?",
      optional: "(optional)",
      privacyLabel: (link) => ["Ich habe die ", link, " gelesen. Wir verwenden Ihre Daten nur zur Beantwortung dieser Anfrage. Die Anfrage begründet kein Mandat und hemmt keine Fristen."],
      marketing: "Ich möchte regulatorische Neuigkeiten per E-Mail erhalten (optional).",
      back: "Zurück",
      next: "Weiter",
      send: "Anfrage senden",
      sending: "Wird gesendet…",
      summary: "Zusammenfassung",
      edit: "Ändern",
      doneTitle: "Anfrage erhalten",
      doneText: (ref) => `Ihre Referenz lautet ${ref}. Eine Fachperson prüft sie und antwortet an Werktagen (spanische Zeit).`,
      doneUrgent: "Bei Dringlichkeit rufen Sie +34 960 382 362 an und nennen die Referenz.",
      errors: {
        country: "Bitte wählen Sie ein Land",
        need: "Bitte wählen Sie mindestens eine Option oder „Noch unklar“",
        name: "Bitte geben Sie Ihren Namen an",
        contact: "Bitte geben Sie eine E-Mail-Adresse oder Telefonnummer an",
        email: "Bitte prüfen Sie die E-Mail-Adresse",
        privacy: "Bitte bestätigen Sie, dass Sie die Datenschutzhinweise gelesen haben",
        generic: `Ihre Anfrage konnte nicht gesendet werden. Schreiben Sie an ${site.email} oder rufen Sie +34 960 382 362 an.`,
      },
      epr: epr("de"),
    },
    express: {
      title: "Lieber zuerst sprechen?",
      text: "Hinterlassen Sie eine kurze Nachricht und eine Telefonnummer, wir rufen zurück.",
      problem: "Worum geht es?",
      problemPlaceholder: "z. B. Amazon verlangt eine spanische Verpackungsregistrierungsnummer",
      urgent: "Es ist dringend (Frist, gesperrtes Angebot, behördliche Aufforderung)",
      send: "Rückruf anfordern",
      done: (ref) => `Erhalten. Referenz ${ref}. Wir melden uns in Kürze.`,
    },
  },
  it: {
    langName: "Italiano",
    home: "Home",
    servicesMenu: "Vendere in Spagna",
    phoneCta: "Chiamaci",
    quoteCta: "Richiedi un preventivo",
    skip: "Vai al contenuto",
    breadcrumbServices: "Vendere in Spagna",
    forWhomTitle: "A chi è rivolto",
    scopeTitle: "Cosa facciamo per lei",
    documentsTitle: "Cosa le chiederemo di solito",
    documentsNote: "Solo se decide di procedere. Il primo modulo non chiede mai documenti.",
    processTitle: "Come funziona",
    notThisTitle: "Da non confondere con",
    providerTitle: "Chi presta il servizio",
    faqTitle: "Domande frequenti",
    sourcesTitle: "Fonti ufficiali",
    updated: "Fonti verificate il",
    relatedTitle: "Servizi collegati",
    toolsTitle: "Autovalutazione gratuita",
    toolsNote: "Al momento disponibile in spagnolo.",
    ctaTitle: "Ci racconti come vende in Spagna",
    ctaText: "Esaminiamo il suo caso e le rispondiamo con i passi necessari e un preventivo scritto. Senza registrazione e senza impegno.",
    orCall: "oppure chiami il",
    footerTagline: "Fiscalità, EPR, conformità dei prodotti e servizi legali per aziende estere che vendono in Spagna.",
    footerBacking: "Servizi legali e fiscali prestati da Praetoria Abogados, Spagna.",
    privacy: "Informativa privacy",
    legalNotice: "Note legali (in spagnolo)",
    spanishSite: "Versión en español",
    languages: "Lingua",
    cookieText: "Usiamo archiviazione tecnica per far funzionare il sito. Con il suo consenso useremo anche cookie analitici per capire quali pagine sono utili.",
    cookieMore: "Informativa privacy",
    cookieAccept: "Accetto",
    cookieReject: "Rifiuto",
    notFoundTitle: "Pagina non trovata",
    notFoundText: "Il link potrebbe essere cambiato. Torni alla home o ci scriva cosa stava cercando.",
    served: "La assistiamo in spagnolo, inglese, francese, italiano, tedesco e olandese.",
    modalitiesTitle: "Formule di servizio",
    outcomesTitle: "Cosa ottiene",
    feesNote: "Onorari indicativi, IVA esclusa. Ogni preventivo è scritto e su misura. I nostri onorari sono indicati separatamente da diritti, imposte, contributi ambientali e costi di terzi, che vengono riaddebitati al costo o pagati direttamente da lei.",
    acceptanceNote: "Accettiamo ogni rappresentanza dopo aver esaminato il suo caso e firmato un mandato scritto: sa fin dal primo giorno cosa copriamo.",
    form: {
      eyebrow: "Preventivo in 3 passaggi · senza registrazione",
      steps: ["La sua azienda", "Di cosa ha bisogno", "Contatti"],
      stepOf: (n) => `Passaggio ${n} di 3`,
      country: "Dove ha sede la sua azienda?",
      countryPlaceholder: "Scelga un paese",
      role: "Il suo ruolo",
      roles: opts(roleCodes, roles.it),
      channels: "Come vende, o intende vendere, in Spagna?",
      channelOptions: opts(channelCodes, channelLabels.it),
      need: "Di cosa ha bisogno?",
      needs: opts(needCodes, needLabels.it),
      product: "Quali prodotti vende?",
      productPlaceholder: "es. cosmetici in vasetti di vetro, piccoli elettrodomestici",
      sales: "A chi vende?",
      salesOptions: opts(salesCodes, salesLabels.it),
      status: "A che punto è?",
      statusOptions: opts(statusCodes, statusLabels.it),
      urgency: "Quando le serve?",
      urgencyOptions: opts(urgencyCodes, urgencyLabels.it),
      name: "Nome",
      company: "Azienda",
      email: "E-mail",
      phone: "Telefono",
      contactHint: "E-mail o telefono: ne basta uno.",
      message: "Altro che dovremmo sapere?",
      optional: "(facoltativo)",
      privacyLabel: (link) => ["Ho letto l'", link, ". Useremo i suoi dati solo per rispondere a questa richiesta. L'invio non crea un rapporto professionale e non sospende alcun termine."],
      marketing: "Desidero ricevere aggiornamenti normativi via e-mail (facoltativo).",
      back: "Indietro",
      next: "Continua",
      send: "Invia richiesta",
      sending: "Invio in corso…",
      summary: "Riepilogo",
      edit: "Modifica",
      doneTitle: "Richiesta ricevuta",
      doneText: (ref) => `Il suo riferimento è ${ref}. Un professionista la esaminerà e le risponderà nei giorni lavorativi (ora spagnola).`,
      doneUrgent: "Se è urgente, chiami il +34 960 382 362 indicando il riferimento.",
      errors: {
        country: "Scelga un paese",
        need: "Scelga almeno un'opzione, oppure «Non lo so ancora»",
        name: "Indichi il suo nome",
        contact: "Indichi un'e-mail o un numero di telefono",
        email: "Controlli l'indirizzo e-mail",
        privacy: "Confermi di aver letto l'informativa privacy",
        generic: `Non siamo riusciti a inviare la richiesta. Scriva a ${site.email} o chiami il +34 960 382 362.`,
      },
      epr: epr("it"),
    },
    express: {
      title: "Preferisce parlarne prima?",
      text: "Ci lasci un breve messaggio e un numero di telefono: la richiamiamo.",
      problem: "Di cosa si tratta?",
      problemPlaceholder: "es. Amazon ci chiede il numero di registrazione imballaggi spagnolo",
      urgent: "È urgente (scadenza, offerta bloccata, richiesta ufficiale)",
      send: "Richiamatemi",
      done: (ref) => `Ricevuto. Riferimento ${ref}. La ricontatteremo a breve.`,
    },
  },
  nl: {
    langName: "Nederlands",
    home: "Home",
    servicesMenu: "Verkopen in Spanje",
    phoneCta: "Bel ons",
    quoteCta: "Offerte aanvragen",
    skip: "Naar de inhoud",
    breadcrumbServices: "Verkopen in Spanje",
    forWhomTitle: "Voor wie",
    scopeTitle: "Wat wij voor u doen",
    documentsTitle: "Wat wij meestal opvragen",
    documentsNote: "Pas als u besluit door te gaan. Het eerste formulier vraagt nooit om documenten.",
    processTitle: "Zo werkt het",
    notThisTitle: "Niet te verwarren met",
    providerTitle: "Wie levert de dienst",
    faqTitle: "Veelgestelde vragen",
    sourcesTitle: "Officiële bronnen",
    updated: "Bronnen gecontroleerd op",
    relatedTitle: "Gerelateerde diensten",
    toolsTitle: "Gratis zelftest",
    toolsNote: "Op dit moment beschikbaar in het Spaans.",
    ctaTitle: "Vertel ons hoe u in Spanje verkoopt",
    ctaText: "Wij bekijken uw situatie en sturen u de nodige stappen en een schriftelijke offerte. Zonder account en zonder verplichting.",
    orCall: "of bel",
    footerTagline: "Belastingen, EPR, productconformiteit en juridische diensten voor buitenlandse bedrijven die in Spanje verkopen.",
    footerBacking: "Juridische en fiscale diensten geleverd door Praetoria Abogados, Spanje.",
    privacy: "Privacyverklaring",
    legalNotice: "Juridische kennisgeving (Spaans)",
    spanishSite: "Versión en español",
    languages: "Taal",
    cookieText: "Wij gebruiken technische opslag zodat de site werkt. Met uw toestemming gebruiken we ook analytische cookies om te zien welke pagina's nuttig zijn.",
    cookieMore: "Privacyverklaring",
    cookieAccept: "Accepteren",
    cookieReject: "Weigeren",
    notFoundTitle: "Pagina niet gevonden",
    notFoundText: "De link is misschien gewijzigd. Ga terug naar de startpagina of laat ons weten wat u zocht.",
    served: "Wij helpen u in het Spaans, Engels, Frans, Italiaans, Duits en Nederlands.",
    modalitiesTitle: "Zo kunt u met ons werken",
    outcomesTitle: "Wat u krijgt",
    feesNote: "Indicatieve tarieven, exclusief btw. Elke offerte is schriftelijk en op maat. Ons honorarium staat los van leges, belastingen, milieubijdragen en kosten van derden, die tegen kostprijs worden doorberekend of door u rechtstreeks worden betaald.",
    acceptanceNote: "Wij nemen elke vertegenwoordiging aan na beoordeling van uw situatie en ondertekening van een schriftelijk mandaat. Zo weet u vanaf dag één wat gedekt is.",
    form: {
      eyebrow: "Offerte in 3 stappen · zonder account",
      steps: ["Uw bedrijf", "Wat u nodig heeft", "Contactgegevens"],
      stepOf: (n) => `Stap ${n} van 3`,
      country: "Waar is uw bedrijf gevestigd?",
      countryPlaceholder: "Kies een land",
      role: "Uw rol",
      roles: opts(roleCodes, roles.nl),
      channels: "Hoe verkoopt u in Spanje, of hoe bent u dat van plan?",
      channelOptions: opts(channelCodes, channelLabels.nl),
      need: "Wat heeft u nodig?",
      needs: opts(needCodes, needLabels.nl),
      product: "Welke producten verkoopt u?",
      productPlaceholder: "bijv. cosmetica in glazen potjes, kleine elektronica",
      sales: "Aan wie verkoopt u?",
      salesOptions: opts(salesCodes, salesLabels.nl),
      status: "Waar staat u nu?",
      statusOptions: opts(statusCodes, statusLabels.nl),
      urgency: "Wanneer heeft u het nodig?",
      urgencyOptions: opts(urgencyCodes, urgencyLabels.nl),
      name: "Naam",
      company: "Bedrijf",
      email: "E-mail",
      phone: "Telefoon",
      contactHint: "E-mail of telefoon: één van beide is genoeg.",
      message: "Nog iets wat wij moeten weten?",
      optional: "(optioneel)",
      privacyLabel: (link) => ["Ik heb de ", link, " gelezen. Wij gebruiken uw gegevens alleen om op deze aanvraag te reageren. Het versturen schept geen opdrachtrelatie en schort geen termijnen op."],
      marketing: "Stuur mij juridische updates per e-mail (optioneel).",
      back: "Terug",
      next: "Verder",
      send: "Aanvraag versturen",
      sending: "Bezig met versturen…",
      summary: "Overzicht",
      edit: "Wijzigen",
      doneTitle: "Aanvraag ontvangen",
      doneText: (ref) => `Uw referentie is ${ref}. Een professional bekijkt uw aanvraag en antwoordt op werkdagen (Spaanse tijd).`,
      doneUrgent: "Is het dringend? Bel +34 960 382 362 en vermeld de referentie.",
      errors: {
        country: "Kies een land",
        need: "Kies minstens één optie, of „Weet ik nog niet”",
        name: "Vul uw naam in",
        contact: "Vul een e-mailadres of telefoonnummer in",
        email: "Controleer het e-mailadres",
        privacy: "Bevestig dat u de privacyverklaring heeft gelezen",
        generic: `Uw aanvraag kon niet worden verstuurd. Mail naar ${site.email} of bel +34 960 382 362.`,
      },
      epr: epr("nl"),
    },
    express: {
      title: "Liever eerst even overleggen?",
      text: "Laat een kort bericht en een telefoonnummer achter, dan bellen wij u terug.",
      problem: "Waar gaat het over?",
      problemPlaceholder: "bijv. Amazon vraagt om een Spaans registratienummer voor verpakkingen",
      urgent: "Het is dringend (termijn, geblokkeerd aanbod, officieel verzoek)",
      send: "Bel mij terug",
      done: (ref) => `Ontvangen. Referentie ${ref}. Wij nemen snel contact met u op.`,
    },
  },
  es: {
    langName: "Español",
    home: "Inicio",
    servicesMenu: "Vender en España",
    phoneCta: "Llámanos",
    quoteCta: "Pedir presupuesto",
    skip: "Saltar al contenido",
    breadcrumbServices: "Servicios",
    forWhomTitle: "Para quién es",
    scopeTitle: "Qué hacemos por ti",
    documentsTitle: "Qué te pediremos",
    documentsNote: "Solo si decides seguir adelante. El primer formulario no pide documentos.",
    processTitle: "Cómo funciona la contratación",
    notThisTitle: "No hay que confundirlo con",
    providerTitle: "Quién presta el servicio",
    faqTitle: "Preguntas frecuentes",
    sourcesTitle: "Fuentes oficiales",
    updated: "Fuentes comprobadas el",
    relatedTitle: "Servicios relacionados",
    toolsTitle: "Autoevaluación gratuita",
    toolsNote: "",
    ctaTitle: "Cuéntanos cómo vendes en España",
    ctaText: "Revisamos tu caso y te contestamos con los pasos y un presupuesto por escrito. Sin registro y sin compromiso.",
    orCall: "o llama al",
    footerTagline: "Fiscalidad, EPR, cumplimiento de producto y servicios jurídicos para vender en España y Europa.",
    footerBacking: "Servicios jurídicos y fiscales prestados por Praetoria Abogados.",
    privacy: "Política de privacidad",
    legalNotice: "Aviso legal",
    spanishSite: "Versión en español",
    languages: "Idioma",
    cookieText: "Usamos almacenamiento técnico para que la web funcione. Con tu consentimiento usaremos también cookies de analítica.",
    cookieMore: "Política de privacidad",
    cookieAccept: "Aceptar",
    cookieReject: "Rechazar",
    notFoundTitle: "Página no encontrada",
    notFoundText: "Puede que el enlace haya cambiado.",
    served: "Te atendemos en español, inglés, francés, italiano, alemán y neerlandés.",
    modalitiesTitle: "Modalidades de contratación",
    outcomesTitle: "Qué obtienes",
    feesNote: "Honorarios orientativos, sin IVA. Cada presupuesto es por escrito y a medida. Nuestros honorarios van separados de las tasas, impuestos, contribuciones a los sistemas de responsabilidad ampliada y costes de terceros, que se repercuten a coste o los pagas directamente.",
    acceptanceNote: "Asumimos cada representación tras revisar tu caso y firmar un mandato escrito. Así sabes desde el primer día qué cubrimos y qué te corresponde a ti.",
    form: {
      eyebrow: "Presupuesto en 3 pasos · sin registro",
      steps: ["Tu empresa", "Qué necesitas", "Contacto"],
      stepOf: (n) => `Paso ${n} de 3`,
      country: "¿Dónde está establecida tu empresa?",
      countryPlaceholder: "Elige un país",
      role: "Tu papel",
      roles: opts(roleCodes, roles.es),
      channels: "¿Cómo vendes, o vas a vender, en España?",
      channelOptions: opts(channelCodes, channelLabels.es),
      need: "¿Qué necesitas?",
      needs: opts(needCodes, needLabels.es),
      product: "¿Qué productos vendes?",
      productPlaceholder: "p. ej. cosmética en tarros de vidrio, pequeños electrodomésticos",
      sales: "¿A quién vendes?",
      salesOptions: opts(salesCodes, salesLabels.es),
      status: "¿En qué punto estás?",
      statusOptions: opts(statusCodes, statusLabels.es),
      urgency: "¿Para cuándo lo necesitas?",
      urgencyOptions: opts(urgencyCodes, urgencyLabels.es),
      name: "Nombre",
      company: "Empresa",
      email: "Correo electrónico",
      phone: "Teléfono",
      contactHint: "Correo o teléfono: con uno basta.",
      message: "¿Algo más que debamos saber?",
      optional: "(opcional)",
      privacyLabel: (link) => ["He leído la ", link, ". Solo usaremos tus datos para responder a esta solicitud. Enviarla no crea una relación profesional ni interrumpe plazos."],
      marketing: "Quiero recibir novedades normativas por correo (opcional).",
      back: "Atrás",
      next: "Continuar",
      send: "Enviar solicitud",
      sending: "Enviando…",
      summary: "Resumen",
      edit: "Cambiar",
      doneTitle: "Solicitud recibida",
      doneText: (ref) => `Tu referencia es ${ref}. Un profesional la revisará y te contestará en días laborables.`,
      doneUrgent: "Si es urgente, llama al 960 382 362 e indica la referencia.",
      errors: {
        country: "Elige un país",
        need: "Marca al menos una opción, o «Aún no lo sé»",
        name: "Escribe tu nombre",
        contact: "Indica un correo o un teléfono",
        email: "Revisa el correo electrónico",
        privacy: "Confirma que has leído la política de privacidad",
        generic: `No hemos podido enviar la solicitud. Escribe a ${site.email} o llama al 960 382 362.`,
      },
      epr: epr("es"),
    },
    express: {
      title: "¿Prefieres hablarlo antes?",
      text: "Déjanos un mensaje corto y un teléfono y te llamamos.",
      problem: "¿De qué se trata?",
      problemPlaceholder: "p. ej. Amazon nos pide el número de registro de envases",
      urgent: "Es urgente (plazo, ficha bloqueada, requerimiento)",
      send: "Que me llamen",
      done: (ref) => `Recibido. Referencia ${ref}. Te llamamos en breve.`,
    },
  },
};


const regionNames = (locale: FormLocale) => new Intl.DisplayNames([locale], { type: "region" });

export function countryLabel(code: string, locale: FormLocale): string {
  if (code === "OTHER") return { en: "Other", fr: "Autre", de: "Anderes Land", it: "Altro", nl: "Ander land", es: "Otro" }[locale];
  try {
    return regionNames(locale).of(code) ?? code;
  } catch {
    return code;
  }
}
