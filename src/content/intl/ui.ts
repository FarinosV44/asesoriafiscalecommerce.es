import type { IntlLocale } from "./types";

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
  };
  express: { title: string; text: string; problem: string; problemPlaceholder: string; urgent: string; send: string; done: (ref: string) => string };
};

const roles = {
  en: ["Manufacturer or brand owner", "Importer or distributor", "Marketplace seller", "Other"],
  fr: ["Fabricant ou titulaire de marque", "Importateur ou distributeur", "Vendeur sur marketplace", "Autre"],
  de: ["Hersteller oder Markeninhaber", "Importeur oder Händler", "Marktplatz-Verkäufer", "Sonstiges"],
};
const roleCodes = ["manufacturer", "importer", "seller", "other"];

const channelLabels = {
  en: ["Amazon.es", "Own online shop", "Other marketplaces", "Retail or B2B distributors"],
  fr: ["Amazon.es", "Boutique en ligne propre", "Autres marketplaces", "Distributeurs ou revendeurs B2B"],
  de: ["Amazon.es", "Eigener Onlineshop", "Andere Marktplätze", "Händler oder B2B-Vertrieb"],
};
const channelCodes = ["amazon", "shop", "marketplaces", "b2b"];

const needLabels = {
  en: ["EPR authorised representative", "Packaging registration", "Spanish VAT registration", "Fiscal representative", "GPSR / product safety", "E-commerce lawyer", "Selling on Amazon Spain", "Not sure yet"],
  fr: ["Mandataire REP", "Enregistrement des emballages", "Immatriculation TVA en Espagne", "Représentant fiscal", "RSGP / sécurité des produits", "Avocat e-commerce", "Vendre sur Amazon Espagne", "Je ne sais pas encore"],
  de: ["EPR-Bevollmächtigter", "Verpackungsregistrierung", "Umsatzsteuerregistrierung in Spanien", "Fiskalvertreter", "GPSR / Produktsicherheit", "E-Commerce-Anwalt", "Verkaufen auf Amazon Spanien", "Noch unklar"],
};
export const needCodes = ["epr-rep", "packaging", "vat", "fiscal-rep", "gpsr", "lawyer", "amazon", "unsure"] as const;

const salesLabels = {
  en: ["To consumers (B2C)", "To businesses (B2B)", "Both"],
  fr: ["Aux consommateurs (B2C)", "Aux entreprises (B2B)", "Les deux"],
  de: ["An Verbraucher (B2C)", "An Unternehmen (B2B)", "Beides"],
};
const salesCodes = ["b2c", "b2b", "both"];

const statusLabels = {
  en: ["Not selling in Spain yet", "Already selling, nothing registered", "Already registered, need ongoing compliance", "I received a notice or request"],
  fr: ["Je ne vends pas encore en Espagne", "Je vends déjà, sans enregistrement", "Déjà enregistré, besoin d'un suivi", "J'ai reçu une demande ou une notification"],
  de: ["Noch kein Verkauf in Spanien", "Verkaufe bereits, nichts registriert", "Bereits registriert, laufende Betreuung nötig", "Ich habe ein Schreiben oder eine Aufforderung erhalten"],
};
const statusCodes = ["planning", "unregistered", "registered", "notice"];

const urgencyLabels = {
  en: ["In the next few weeks", "In the coming months", "Urgent: there is a deadline"],
  fr: ["Dans les prochaines semaines", "Dans les prochains mois", "Urgent : il y a un délai"],
  de: ["In den nächsten Wochen", "In den nächsten Monaten", "Dringend: Es läuft eine Frist"],
};
const urgencyCodes = ["weeks", "months", "deadline"];

const opts = (codes: readonly string[], labels: string[]) => codes.map((code, i) => ({ code, label: labels[i] }));

export const ui: Record<IntlLocale, Ui> = {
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
        generic: "We could not send your request. Please email info@praetoriaabogados.es or call +34 960 382 362.",
      },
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
        generic: "Votre demande n'a pas pu être envoyée. Écrivez à info@praetoriaabogados.es ou appelez le +34 960 382 362.",
      },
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
        generic: "Ihre Anfrage konnte nicht gesendet werden. Schreiben Sie an info@praetoriaabogados.es oder rufen Sie +34 960 382 362 an.",
      },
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
};

/** Países de establecimiento habituales de las empresas que venden en España. */
export const countryCodes = [
  "DE", "FR", "IT", "PT", "NL", "BE", "AT", "IE", "PL", "SE", "DK", "FI", "CZ", "LU",
  "GB", "CH", "NO", "US", "CA", "CN", "HK", "TW", "KR", "JP", "TR", "IN", "AU", "AE", "IL", "OTHER",
] as const;

const regionNames = (locale: IntlLocale | "es") => new Intl.DisplayNames([locale], { type: "region" });

export function countryLabel(code: string, locale: IntlLocale | "es"): string {
  if (code === "OTHER") return { en: "Other", fr: "Autre", de: "Anderes Land", es: "Otro" }[locale];
  try {
    return regionNames(locale).of(code) ?? code;
  } catch {
    return code;
  }
}
