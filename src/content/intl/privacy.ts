import { privacyPlatform, privacyViesFree } from "../legal/privacy-platform";
import type { IntlLocale } from "./types";

/**
 * Avisos de privacidad localizados (#40). Misma sustancia que /privacidad/ (texto de referencia en español);
 * pendientes de revisión jurídica y lingüística. Noindex siempre.
 */
export type PrivacyCopy = { title: string; metaDescription: string; note: string; sections: { h2: string; p: string[] }[] };

type P = { legalName: string; taxId: string; address: string; email: string };

export const privacyCopy: Record<IntlLocale, (p: P) => PrivacyCopy> = {
  en: (p) => ({
    title: "Privacy notice",
    metaDescription: "How we handle the details you send when you request a quote or a call back: controller, purpose, legal basis, retention and your rights.",
    note: "This is a translation for convenience. The Spanish version of the privacy policy prevails.",
    sections: [
      { h2: "Controller", p: [`${p.legalName}, tax ID ${p.taxId}, ${p.address}. Contact: ${p.email}.`] },
      {
        h2: "What we collect and why",
        p: [
          "The details you enter in our forms (name, email, phone, company and what you tell us about your case) so we can answer your request and prepare a quote. We never ask for documents or data about third parties at this stage. Legal basis: steps taken at your request before entering into a contract (Article 6(1)(b) GDPR).",
          "If you ask us to tell you when the platform opens, we use your name and email only for that notice. Legal basis: your request (Article 6(1)(b) GDPR). You can ask us to delete it at any time.",
          "If you tick the box, we will email you regulatory updates. Legal basis: your consent, which you can withdraw at any time.",
        ],
      },
      {
        h2: "How long we keep it",
        p: [
          "Requests that do not become an engagement are kept for up to twelve months; requests to be notified when the platform opens, until we send the notice and never for more than twelve months. If you instruct us, the statutory retention periods for the professional relationship apply.",
        ],
      },
      {
        h2: "Who receives it",
        p: [
          "We do not share your details unless the law requires it. If your case needs a professional in another country, we will ask you first. We use Hostinger (hosting) and Resend (email) as processors; the data processing agreement with each provider is still to be verified. Resend may process data in the United States with the safeguards of Article 46 GDPR.",
        ],
      },
      { h2: "Your rights", p: [`Access, rectification, erasure, objection, restriction and portability, by writing to ${p.email}. You can also complain to the Spanish Data Protection Agency (aepd.es) or to the authority of your own country.`] },
      { h2: "Analytics", p: ["Analytics cookies are only loaded if you accept them in the banner. Statistics never include your name, email or company."] },
      {
        h2: "Free tools",
        p: [
          "The answers to the calculation and diagnostic tools are processed in your browser and are not sent to any server unless you decide to attach them to a request.",
          privacyViesFree.en,
        ],
      },
      ...privacyPlatform.en(),
    ],
  }),
  fr: (p) => ({
    title: "Protection des données",
    metaDescription: "Comment nous traitons les informations envoyées pour un devis ou un rappel : responsable, finalité, base juridique, durée de conservation et droits.",
    note: "Traduction fournie pour votre confort. La version espagnole de la politique de confidentialité fait foi.",
    sections: [
      { h2: "Responsable du traitement", p: [`${p.legalName}, NIF ${p.taxId}, ${p.address}. Contact : ${p.email}.`] },
      {
        h2: "Données collectées et finalités",
        p: [
          "Les informations saisies dans nos formulaires (nom, e-mail, téléphone, entreprise et description de votre besoin) afin de répondre à votre demande et d'établir un devis. Nous ne demandons à ce stade ni documents ni données concernant des tiers. Base juridique : mesures précontractuelles prises à votre demande (article 6, paragraphe 1, point b) du RGPD).",
          "Si vous cochez la case prévue, nous vous enverrons des actualités réglementaires par e-mail. Base juridique : votre consentement, que vous pouvez retirer à tout moment.",
        ],
      },
      { h2: "Durée de conservation", p: ["Les demandes qui n'aboutissent pas à une mission sont conservées douze mois au maximum. En cas de mission, les durées légales de la relation professionnelle s'appliquent."] },
      {
        h2: "Destinataires",
        p: [
          "Nous ne communiquons pas vos données, sauf obligation légale. Si votre dossier nécessite un professionnel dans un autre pays, nous vous le demanderons d'abord. Nos sous-traitants sont Hostinger (hébergement) et Resend (envoi des e-mails) ; l'accord de sous-traitance avec chacun reste à vérifier. Resend peut traiter des données aux États-Unis avec les garanties de l'article 46 du RGPD.",
        ],
      },
      { h2: "Vos droits", p: [`Accès, rectification, effacement, opposition, limitation et portabilité en écrivant à ${p.email}. Vous pouvez aussi saisir l'Agence espagnole de protection des données (aepd.es) ou l'autorité de votre pays, comme la CNIL.`] },
      { h2: "Mesure d'audience", p: ["Les cookies de mesure d'audience ne sont chargés que si vous les acceptez dans le bandeau. Les statistiques ne contiennent jamais votre nom, votre e-mail ni votre entreprise."] },
    ],
  }),
  de: (p) => ({
    title: "Datenschutzhinweise",
    metaDescription: "Wie wir die Angaben verarbeiten, die Sie für ein Angebot oder einen Rückruf senden: Verantwortlicher, Zweck, Rechtsgrundlage, Speicherdauer und Rechte.",
    note: "Diese Übersetzung dient Ihrer Information. Maßgeblich ist die spanische Fassung der Datenschutzerklärung.",
    sections: [
      { h2: "Verantwortlicher", p: [`${p.legalName}, Steuernummer ${p.taxId}, ${p.address}. Kontakt: ${p.email}.`] },
      {
        h2: "Welche Daten und wozu",
        p: [
          "Die Angaben aus unseren Formularen (Name, E-Mail, Telefon, Unternehmen und Ihre Schilderung des Anliegens), um Ihre Anfrage zu beantworten und ein Angebot zu erstellen. In diesem Schritt fragen wir weder Dokumente noch Daten Dritter ab. Rechtsgrundlage: vorvertragliche Maßnahmen auf Ihre Anfrage (Art. 6 Abs. 1 lit. b DSGVO).",
          "Wenn Sie das Kästchen ankreuzen, senden wir Ihnen regulatorische Neuigkeiten per E-Mail. Rechtsgrundlage: Ihre Einwilligung, die Sie jederzeit widerrufen können.",
        ],
      },
      { h2: "Speicherdauer", p: ["Anfragen, aus denen kein Mandat entsteht, speichern wir höchstens zwölf Monate. Bei einem Mandat gelten die gesetzlichen Aufbewahrungsfristen."] },
      {
        h2: "Empfänger",
        p: [
          "Wir geben Ihre Daten nur weiter, wenn das Gesetz es verlangt. Braucht Ihr Fall einen Berater in einem anderen Land, fragen wir Sie vorher. Wir setzen Hostinger (Hosting) und Resend (E-Mail-Versand) als Auftragsverarbeiter ein; der Auftragsverarbeitungsvertrag mit jedem Anbieter ist noch zu überprüfen. Resend kann Daten in den USA mit den Garantien nach Art. 46 DSGVO verarbeiten.",
        ],
      },
      { h2: "Ihre Rechte", p: [`Auskunft, Berichtigung, Löschung, Widerspruch, Einschränkung und Datenübertragbarkeit per E-Mail an ${p.email}. Sie können sich außerdem bei der spanischen Datenschutzbehörde (aepd.es) oder bei der Aufsichtsbehörde Ihres Landes beschweren.`] },
      { h2: "Reichweitenmessung", p: ["Analyse-Cookies werden nur geladen, wenn Sie sie im Banner akzeptieren. Die Statistiken enthalten nie Ihren Namen, Ihre E-Mail oder Ihr Unternehmen."] },
    ],
  }),
  it: (p) => ({
    title: "Informativa privacy",
    metaDescription: "Come trattiamo i dati che invia per un preventivo o una richiamata: titolare, finalità, base giuridica, conservazione e diritti.",
    note: "Traduzione fornita per comodità. Prevale la versione spagnola dell'informativa.",
    sections: [
      { h2: "Titolare del trattamento", p: [`${p.legalName}, codice fiscale spagnolo ${p.taxId}, ${p.address}. Contatto: ${p.email}.`] },
      {
        h2: "Quali dati e perché",
        p: [
          "I dati inseriti nei moduli (nome, e-mail, telefono, azienda e descrizione del caso) per rispondere alla richiesta e preparare un preventivo. In questa fase non chiediamo documenti né dati di terzi. Base giuridica: misure precontrattuali adottate su sua richiesta (art. 6, par. 1, lett. b, GDPR).",
          "Se spunta la casella, le invieremo aggiornamenti normativi via e-mail. Base giuridica: il suo consenso, revocabile in qualsiasi momento.",
        ],
      },
      { h2: "Per quanto tempo", p: ["Le richieste che non diventano un incarico sono conservate al massimo dodici mesi. In caso di incarico si applicano i termini di legge del rapporto professionale."] },
      {
        h2: "Destinatari",
        p: [
          "Non comunichiamo i suoi dati salvo obbligo di legge. Se il suo caso richiede un professionista in un altro paese, glielo chiederemo prima. Ci avvaliamo di Hostinger (hosting) e Resend (invio delle e-mail) come responsabili del trattamento; l'accordo di trattamento con ciascun fornitore è ancora da verificare. Resend può trattare dati negli Stati Uniti con le garanzie dell'art. 46 GDPR.",
        ],
      },
      { h2: "I suoi diritti", p: [`Accesso, rettifica, cancellazione, opposizione, limitazione e portabilità scrivendo a ${p.email}. Può anche proporre reclamo all'Agenzia spagnola per la protezione dei dati (aepd.es) o al Garante per la protezione dei dati personali.`] },
      { h2: "Statistiche", p: ["I cookie analitici si caricano solo se li accetta nel banner. Le statistiche non contengono mai nome, e-mail o azienda."] },
    ],
  }),
  nl: (p) => ({
    title: "Privacyverklaring",
    metaDescription: "Hoe wij omgaan met de gegevens die u stuurt voor een offerte of terugbelverzoek: verwerkingsverantwoordelijke, doel, grondslag, bewaartermijn en rechten.",
    note: "Deze vertaling is bedoeld voor uw gemak. De Spaanse versie van het privacybeleid is leidend.",
    sections: [
      { h2: "Verwerkingsverantwoordelijke", p: [`${p.legalName}, Spaans fiscaal nummer ${p.taxId}, ${p.address}. Contact: ${p.email}.`] },
      {
        h2: "Welke gegevens en waarom",
        p: [
          "De gegevens uit onze formulieren (naam, e-mail, telefoon, bedrijf en uw omschrijving van de zaak) om uw aanvraag te beantwoorden en een offerte op te stellen. In deze fase vragen wij geen documenten of gegevens van derden. Grondslag: maatregelen op uw verzoek voorafgaand aan een overeenkomst (art. 6, lid 1, onder b AVG).",
          "Als u het vakje aanvinkt, sturen wij u juridische updates per e-mail. Grondslag: uw toestemming, die u altijd kunt intrekken.",
        ],
      },
      { h2: "Bewaartermijn", p: ["Aanvragen die geen opdracht worden, bewaren wij maximaal twaalf maanden. Bij een opdracht gelden de wettelijke bewaartermijnen."] },
      {
        h2: "Ontvangers",
        p: [
          "Wij delen uw gegevens niet, tenzij de wet dat vereist. Heeft uw zaak een professional in een ander land nodig, dan vragen wij dat eerst aan u. Wij gebruiken Hostinger (hosting) en Resend (e-mail) als verwerkers; de verwerkersovereenkomst met elke aanbieder moet nog worden gecontroleerd. Resend kan gegevens in de Verenigde Staten verwerken met de waarborgen van art. 46 AVG.",
        ],
      },
      { h2: "Uw rechten", p: [`Inzage, rectificatie, wissing, bezwaar, beperking en overdraagbaarheid via ${p.email}. U kunt ook een klacht indienen bij de Spaanse toezichthouder (aepd.es) of bij de Autoriteit Persoonsgegevens of de Belgische Gegevensbeschermingsautoriteit.`] },
      { h2: "Statistieken", p: ["Analytische cookies worden alleen geladen als u ze in de banner accepteert. De statistieken bevatten nooit uw naam, e-mail of bedrijf."] },
    ],
  }),
};
