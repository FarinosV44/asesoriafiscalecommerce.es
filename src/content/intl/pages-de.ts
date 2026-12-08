import { SRC, pendingIntl, type IntlPageInput } from "./types";

const provider =
  "Die PRAETORIA SL (Praetoria Abogados, El Puig de Santa María, Valencia) übernimmt die EPR-Bevollmächtigung und die Fiskalvertretung selbst, nachdem die Voraussetzungen Ihres Falls geprüft und eine schriftliche Vollmacht unterzeichnet ist. Bei der Produktsicherheit (GPSR) beraten wir direkt und übernehmen die Rolle der verantwortlichen Person nur nach einer Einzelprüfung, bei Bedarf mit spezialisierten technischen Partnern. Der verantwortliche Anwalt ist bei der Rechtsanwaltskammer Valencia zugelassen (ICAV Nr. 13981).";

export const pagesDe: IntlPageInput[] = [
  {
    key: "epr-rep",
    locale: "de",
    slug: "epr-bevollmaechtigter-spanien",
    navLabel: "EPR-Bevollmächtigter in Spanien",
    keyword: "EPR-Bevollmächtigter Spanien",
    metaTitle: "EPR-Bevollmächtigter in Spanien für ausländische Unternehmen",
    metaDescription:
      "Sie liefern verpackte Ware nach Spanien? Wir prüfen, ob Sie einen EPR-Bevollmächtigten brauchen, und übernehmen Vollmacht, Registrierung und Meldungen.",
    eyebrow: "Spanien · Erweiterte Herstellerverantwortung",
    h1: "EPR-Bevollmächtigter in Spanien für Unternehmen mit Sitz im Ausland",
    intro:
      "Aus Deutschland kennen Sie LUCID, die Systembeteiligung und die Datenmeldungen. In Spanien gilt dieselbe Logik, aber mit eigenem Register, eigenen Systemen und eigenen Fristen. Wer ohne spanische Niederlassung verpackte Ware an spanische Endkunden liefert, ist dort Hersteller im Sinne des Verpackungsrechts. Ein Bevollmächtigter vor Ort ist dafür der übliche Weg, und mit der EU-Verpackungsverordnung wird er zur Regel.",
    highlights: [
      "Prüfung Ihrer Herstellerstellung in Spanien",
      "Bevollmächtigung mit schriftlich festgelegtem Umfang",
      "Registrierung und jährliche Mengenmeldungen",
      "Abstimmung mit einem spanischen Rücknahmesystem",
    ],
    forWhom: [
      "Onlinehändler aus Deutschland oder Österreich, die direkt an spanische Verbraucher liefern",
      "Marken außerhalb der EU, die über Amazon.es oder den eigenen Shop verkaufen",
      "Marktplatz-Verkäufer, von denen Amazon oder eine andere Plattform eine spanische Registrierungsnummer verlangt",
    ],
    sections: [
      {
        h2: "Wann Spanien einen Bevollmächtigten erwartet",
        body: [
          "Das Königliche Dekret 1055/2022 sieht als Hersteller an, wer verpackte Produkte erstmals auf dem spanischen Markt bereitstellt, auch wenn er in einem anderen Staat ansässig ist und im Fernabsatz an spanische Endkunden verkauft. Solche Hersteller können ihre Pflichten über einen in Spanien ansässigen Bevollmächtigten erfüllen.",
          "Die Verordnung (EU) 2025/40 gilt seit dem 12. August 2026. Wer in einem Mitgliedstaat, in dem er nicht niedergelassen ist, erstmals Verpackungen bereitstellt, muss dort per schriftlicher Vollmacht einen Bevollmächtigten für die Herstellerverantwortung benennen (Artikel 45). Die Auslegungshinweise des spanischen Ministeriums vom Juli 2026 bestätigen: Ein im Ausland ansässiger Hersteller, der direkt an Endnutzer in Spanien verkauft, braucht einen. Verkaufen Sie an einen spanischen Importeur oder Händler, ist in der Regel dieser der Hersteller.",
          "In der Praxis braucht der Bevollmächtigte eine spanische Steuernummer und handelt über ein elektronisches Vertreterzertifikat oder das elektronische Vollmachtsregister. Eine Zweigniederlassung reicht nicht; eine spanische Tochtergesellschaft macht die Benennung überflüssig. Anfang Dezember 2026 haben sich der Rat und das Europäische Parlament vorläufig darauf geeinigt, die Pflicht zur Benennung eines Bevollmächtigten für Hersteller auszusetzen, die weniger als eine Tonne Verpackungen pro Jahr in einem Mitgliedstaat in Verkehr bringen. Die förmliche Annahme und die Veröffentlichung stehen noch aus; geltendes Recht ist das noch nicht.",
        ],
      },
      {
        h2: "Ihre LUCID-Nummer gilt nicht in Spanien",
        body: [
          "LUCID und die Systembeteiligung in Deutschland decken nur den deutschen Markt ab. Für Spanien brauchen Sie eine Eintragung im spanischen Herstellerregister und die Beteiligung an einem spanischen kollektiven System (SCRAP). Elektrogeräte, Batterien und zunehmend Textilien haben eigene Register mit ähnlichen Vertretungsregeln.",
        ],
      },
      {
        h2: "Was der Bevollmächtigte übernimmt",
        body: [
          "Der Bevollmächtigte handelt in Ihrem Namen gegenüber den spanischen Behörden für die in der Vollmacht festgelegten Pflichten: Registrierung, Mengenmeldung, Systembeteiligung. Für die Richtigkeit der Daten bleiben Sie verantwortlich; die Vollmacht regelt, was Sie wann liefern.",
        ],
      },
    ],
    scope: [
      "Prüfung Ihrer Herstellerstellung je Vertriebskanal (Shop, Amazon, B2B)",
      "Übersicht der spanischen EPR-Bereiche, die Sie betreffen",
      "Entwurf der Vollmacht: Umfang, Laufzeit, Datenfluss, Haftung",
      "Eintragung im Herstellerregister, Bereich Verpackungen",
      "Jährliche Meldung der in Spanien in Verkehr gebrachten Verpackungen",
      "Abstimmung mit dem gewählten Rücknahmesystem",
    ],
    documents: [
      "Handelsregisterauszug und USt-IdNr.",
      "Beschreibung der Produkte und Verpackungen (Materialien, ungefähre Gewichte)",
      "Vertriebskanäle und geschätzte Mengen nach Spanien",
      "Vollmacht des Unterzeichners",
    ],
    process: [
      { title: "Kurzes Formular", text: "Land, Produkte, Kanäle und aktueller Stand." },
      { title: "Prüfung", text: "Herstellerstellung und betroffene Bereiche in Spanien." },
      { title: "Angebot und Vollmacht", text: "Umfang, Leistungen, wer handelt und welche Daten Sie liefern." },
      { title: "Registrierung und Meldungen", text: "Wir reichen die Eintragung ein und führen den Fristenkalender." },
    ],
    modalities: [{"name": "Registrierung und Einrichtung", "text": "Wir bestätigen Ihre Herstellereigenschaft in Spanien, bereiten die Vertretung vor (spanische Steuernummer und elektronische Vollmacht) und registrieren Sie im Herstellerregister, Bereich Verpackungen."}, {"name": "Jährliche Bevollmächtigung", "text": "Wir handeln als Ihr Bevollmächtigter in Spanien: Kontakt mit dem Ministerium, Anfragen, Erinnerungen und Verlängerungen im Rahmen der schriftlichen Vollmacht."}, {"name": "Verpackungsmeldungen", "text": "Jährliche Meldung der in Spanien in Verkehr gebrachten Verpackungen nach Material oder vereinfachte Meldung, wenn Ihre Mengen es zulassen."}, {"name": "Komplettpaket pro Jahr", "text": "Einrichtung, Vollmacht, Abstimmung mit Ihrem Rücknahmesystem (SCRAP) und Jahresmeldung, mit einem Ansprechpartner in Spanien."}],
    outcomes: ["Spanische Registrierungsnummer für Amazon, Plattformen und Kunden", "Schriftliche Vollmacht mit genauem Umfang und Ihren Datenpflichten", "Teilnahme an einem Rücknahmesystem abgestimmt, Beiträge getrennt ausgewiesen", "Kalender für Meldungen und Verlängerungen", "Ein Ansprechpartner für Schreiben spanischer Behörden"],
    notThis:
      "Der EPR-Bevollmächtigte ist weder Fiskalvertreter für die Umsatzsteuer noch der nach der Produktsicherheitsverordnung (GPSR) erforderliche Wirtschaftsakteur.",
    provider,
    faqs: [
      {
        q: "Deckt unsere LUCID-Registrierung auch Spanien ab?",
        a: "Nein. LUCID ist das deutsche Verpackungsregister. Spanien hat ein eigenes Herstellerregister und eigene Systeme.",
      },
      {
        q: "Übernimmt Amazon die spanische EPR für uns?",
        a: "Amazon bietet je nach Land und Kategorie EPR-Dienste an, die rechtliche Pflicht bleibt aber bei Ihnen, insbesondere für Verkäufe über den eigenen Shop.",
      },
      {
        q: "Ist der Bevollmächtigte schon jetzt Pflicht?",
        a: "Das spanische Recht sieht die Vertretung ausländischer Hersteller bereits vor, die EU-Verordnung macht sie ab August 2026 zur Regel, mit gestaffelten Fristen. Wir klären die Lage für Ihre Produkte.",
      },
    ],
    sources: [
      { label: "Königliches Dekret 1055/2022 über Verpackungen (BOE, Spanisch)", url: SRC.rd1055 },
      { label: "Verordnung (EU) 2025/40 über Verpackungen (EUR-Lex)", url: SRC.ppwr.replace("/EN/", "/DE/") },
      { label: "Herstellerregister, Bereich Verpackungen (MITECO, Spanisch)", url: SRC.miteco },
      { label: "Königliches Dekret 110/2015 über Elektro- und Elektronikgeräte (BOE)", url: SRC.raee },
      { label: "Bundesumweltministerium (BMUKN), Aussetzung der Bevollmächtigtenregelung (04.12.2026)", url: "https://www.bundesumweltministerium.de/ME12010" },
      {
        label: "Packaging Europe, vorläufige Einigung zur Bevollmächtigtenregelung der PPWR (02.12.2026, Englisch)",
        url: "https://www.packagingeurope.com/eu-council-and-parliament-simplify-ppwrs-authorized-representative-rules/",
      },
    ],
    esPath: "/servicios/representante-autorizado-epr/",
    related: ["packaging", "gpsr", "amazon"],
    esTools: ["evaluador-epr-envases"],
    quote: { service: "epr", need: "epr-rep" },
    review: { ...pendingIntl("Sprachliche Prüfung DE. Artikel RD 1055/2022 und PPWR-Fristen prüfen. Vertretungskapazität bestätigen."), updatedAt: "2026-12-08" },
  },
  {
    key: "packaging",
    locale: "de",
    slug: "verpackungsregistrierung-spanien",
    navLabel: "Verpackungsregistrierung",
    keyword: "Verpackungsregistrierung Spanien",
    metaTitle: "Verpackungsregistrierung in Spanien für ausländische Händler",
    metaDescription:
      "Eintragung im spanischen Herstellerregister (Verpackungen), Systembeteiligung und jährliche Mengenmeldungen für Unternehmen, die nach Spanien verkaufen.",
    eyebrow: "Spanien · Verpackungen",
    h1: "Verpackungsregistrierung in Spanien für Unternehmen aus dem Ausland",
    intro:
      "Jedes Paket an einen spanischen Kunden gilt als in Spanien in Verkehr gebrachte Verpackung. Registrierung, Systembeteiligung und Mengenmeldung sind getrennte Schritte, und Marktplätze verlangen zunehmend Nachweise. Wir begleiten Sie durch jeden Schritt.",
    highlights: [
      "Eintragung im Herstellerregister, Bereich Verpackungen",
      "Wahl zwischen kollektivem und individuellem System",
      "Jährliche Mengenmeldung nach Materialien",
      "Prüfung von Kennzeichnung und Kunststoffverpackungssteuer",
    ],
    forWhom: [
      "Onlinemarken, die aus einem Lager außerhalb Spaniens versenden",
      "Händler, deren Ware in spanischen Amazon-Lagern liegt",
      "Hersteller, die erstmals an spanische Händler liefern",
    ],
    sections: [
      {
        h2: "Vier Schritte, die oft verwechselt werden",
        body: ["Die spanische Herstellerverantwortung für Verpackungen hat mehrere Ebenen. Die Registrierung allein genügt nicht."],
        bullets: [
          "Eintragung im Herstellerregister, Bereich Verpackungen",
          "Beteiligung an einem kollektiven System (SCRAP) oder individuelles System",
          "Jährliche Meldung der in Verkehr gebrachten Verpackungen",
          "Bevollmächtigter, wenn Sie nicht in Spanien ansässig sind",
        ],
      },
      {
        h2: "Was als Ihre Verpackung zählt",
        body: [
          "Verkaufsverpackung, Versandkarton und Füllmaterial, die beim Verbraucher ankommen. Wer meldet, hängt davon ab, wer das verpackte Produkt erstmals in Spanien bereitstellt: Direktversand, Lager in Spanien oder Verkauf über einen Händler.",
          "Enthalten Ihre Verpackungen Einwegkunststoff, prüfen Sie die spanische Sondersteuer auf nicht wiederverwendbare Kunststoffverpackungen (Gesetz 7/2022), die Hersteller, Importeure und innergemeinschaftliche Erwerber trifft.",
        ],
      },
      {
        h2: "Unterschiede zu Deutschland",
        body: [
          "Es gibt kein spanisches Gegenstück zur Zentralen Stelle mit LUCID-Nummer, sondern ein Register des Umweltministeriums und eigene Systeme. Die Logik der Herstellerverantwortung ist vergleichbar, Verfahren und Meldungen sind spanisch.",
        ],
      },
    ],
    scope: [
      "Prüfung Ihrer Rolle je Vertriebskanal",
      "Eintragung und Aktualisierung im Register",
      "Begleitung beim Beitritt zu einem kollektiven System",
      "Berechnung und Einreichung der Jahresmeldung",
      "Prüfung der Verpackungskennzeichnung für Spanien",
      "Prüfung der Kunststoffverpackungssteuer",
    ],
    documents: [
      "Unternehmensdaten und USt-IdNr.",
      "Verpackungsliste nach Materialien mit Stückgewichten",
      "Versandmengen nach Spanien oder Prognose",
      "Bestehende EPR-Registrierungen in anderen Ländern",
    ],
    process: [
      { title: "Kurzer Fragebogen", text: "Produkte, Verpackungen, Kanäle und Mengen." },
      { title: "Übersicht", text: "Welche Schritte Sie in Spanien brauchen und in welcher Reihenfolge." },
      { title: "Registrierung und Systembeteiligung", text: "Wir reichen ein und stimmen uns mit dem System ab." },
      { title: "Jährliche Meldung", text: "Vorbereitung mit Ihren Zahlen und Erinnerung an Fristen." },
    ],
    modalities: [{"name": "Registrierung", "text": "Prüfung der Herstellereigenschaft und Eintragung im spanischen Herstellerregister, Bereich Verpackungen."}, {"name": "Registrierung und System", "text": "Eintragung plus Abstimmung der Teilnahme an einem Rücknahmesystem (SCRAP) für Haushaltsverpackungen."}, {"name": "Laufende Meldungen", "text": "Jahresmeldung und Anpassungen, wenn sich Produkte, Materialien oder Kanäle ändern."}],
    outcomes: ["Registrierungsnummer für Marktplätze", "Klarheit, welche Verpackungen zählen und wer sie meldet", "Teilnahme am Rücknahmesystem abgestimmt", "Erinnerung vor jeder Frist"],
    notThis:
      "Die Verpackungsregistrierung ist nicht die Benennung eines Bevollmächtigten und deckt weder Umsatzsteuer noch Produktsicherheit ab.",
    provider,
    faqs: [
      {
        q: "Gibt es eine Mindestmenge für die Registrierung?",
        a: "Die Registrierung hängt nicht von einer Mindestmenge ab. Manche Meldepflichten und Beiträge richten sich nach den Mengen.",
      },
      {
        q: "Können wir uns selbst registrieren?",
        a: "Ja, aber das Verfahren ist auf Spanisch, erfordert eine spanische elektronische Identifizierung oder einen Vertreter und muss mit der Meldung an das System übereinstimmen.",
      },
      {
        q: "Was droht ohne Registrierung?",
        a: "Verwaltungsstrafen, und Marktplätze können einen Registrierungsnachweis verlangen.",
      },
    ],
    sources: [
      { label: "Königliches Dekret 1055/2022 über Verpackungen (BOE, Spanisch)", url: SRC.rd1055 },
      { label: "Herstellerregister, Bereich Verpackungen (MITECO, Spanisch)", url: SRC.miteco },
      { label: "Gesetz 7/2022, Kunststoffverpackungssteuer (BOE, Spanisch)", url: SRC.ley7 },
      { label: "Verordnung (EU) 2025/40 über Verpackungen (EUR-Lex)", url: SRC.ppwr.replace("/EN/", "/DE/") },
    ],
    related: ["epr-rep", "amazon", "vat"],
    esTools: ["evaluador-epr-envases"],
    quote: { service: "epr", need: "packaging" },
    review: pendingIntl("Sprachliche Prüfung DE. Meldefrist und Kennzeichnungspflichten prüfen."),
  },
  {
    key: "vat",
    locale: "de",
    slug: "umsatzsteuerregistrierung-spanien",
    navLabel: "Umsatzsteuer-ID Spanien",
    keyword: "Umsatzsteuer-ID Spanien / Umsatzsteuerregistrierung Spanien",
    metaTitle: "Umsatzsteuer-ID in Spanien für ausländische Unternehmen",
    metaDescription:
      "Wann ausländische Unternehmen eine spanische Umsatzsteuer-ID brauchen, was das OSS-Verfahren abdeckt und wie wir Registrierung und Meldungen übernehmen.",
    eyebrow: "Spanien · Umsatzsteuer",
    h1: "Umsatzsteuerregistrierung in Spanien für Unternehmen aus dem Ausland",
    intro:
      "Eine spanische Umsatzsteuer-ID ist nicht immer nötig. Fernverkäufe aus Deutschland an spanische Verbraucher laufen über das OSS-Verfahren beim BZSt. Lager in Spanien, Inlandsumsätze oder Einfuhren führen dagegen meist zur Registrierung bei der spanischen Steuerverwaltung. Wir sagen Ihnen, welcher Fall vorliegt, und übernehmen Registrierung und Erklärungen.",
    highlights: [
      "Prüfung der Registrierungspflicht in Spanien",
      "Spanische Steuernummer (NIF) und Umsatzsteuerregistrierung",
      "Eintragung im ROI für eine gültige VIES-Nummer",
      "Laufende Voranmeldungen und Jahreserklärung",
    ],
    forWhom: [
      "Händler mit Ware in Spanien, auch über Amazon FBA oder Pan-EU",
      "Unternehmen, die in eigenem Namen nach Spanien einführen",
      "Unternehmen mit Inlandsumsätzen in Spanien ohne Reverse-Charge",
    ],
    sections: [
      {
        h2: "Wann die Registrierung in der Regel nötig ist",
        body: [
          "Die Regel folgt der Ware. Wird sie in Spanien gelagert und von dort verkauft, ist der Umsatz in Spanien steuerbar und der Verkäufer muss sich dort registrieren. Das OSS-Verfahren deckt nur innergemeinschaftliche Fernverkäufe an Verbraucher und bestimmte Dienstleistungen ab, nicht Verkäufe aus einem spanischen Lager.",
        ],
        bullets: [
          "Ware in Spanien, auch in Logistikzentren von Marktplätzen",
          "Einfuhren in Spanien mit Ihnen als Importeur",
          "Verbringung eigener Ware nach Spanien",
          "Inlandsumsätze B2C oder B2B ohne Reverse-Charge",
        ],
      },
      {
        h2: "Unternehmen außerhalb der EU",
        body: [
          "Unternehmen mit Sitz außerhalb der EU müssen für die Registrierung in der Regel einen Fiskalvertreter in Spanien benennen. Außerdem können Marktplätze für bestimmte Umsätze als Steuerschuldner gelten. Beides klären wir vorab.",
        ],
      },
      {
        h2: "Nach der Registrierung",
        body: [
          "Es folgen die Voranmeldungen (Modelo 303), die Jahreserklärung (Modelo 390) und bei Warenbewegungen zwischen Mitgliedstaaten die Zusammenfassende Meldung (Modelo 349). Wir führen den Kalender und gleichen Ihre Marktplatzberichte mit den Erklärungen ab.",
        ],
      },
    ],
    scope: [
      "Prüfung des Registrierungsanlasses und der OSS-Möglichkeiten",
      "Steuerliche Erfassung und spanische NIF (Modelo 036)",
      "Eintragung im ROI für eine gültige VIES-Nummer",
      "Quartals- oder Monatsvoranmeldungen und Jahreserklärung",
      "Abgleich mit den Amazon-Umsatzsteuerberichten",
      "Abstimmung mit Ihrem Steuerberater in Deutschland",
    ],
    documents: [
      "Handelsregisterauszug und Gesellschaftsvertrag, oft mit Apostille",
      "Bescheinigung über die Eintragung als Steuerpflichtiger (z. B. vom Finanzamt)",
      "Ausweisdokumente der Geschäftsführung und Vollmacht",
      "Beschreibung der geplanten Umsätze in Spanien",
    ],
    process: [
      { title: "Kurzes Formular", text: "Land, Lagerort, Kanäle und Zeitplan." },
      { title: "Diagnose", text: "Registrierungspflicht ja oder nein, und reicht OSS für einen Teil der Umsätze." },
      { title: "Registrierung", text: "Vorbereitung und Einreichung bei der spanischen Steuerverwaltung." },
      { title: "Laufende Erklärungen", text: "Fristgerechte Abgaben mit gemeinsamem Kalender." },
    ],
    modalities: [{"name": "NIF und Umsatzsteuerregistrierung", "text": "Spanische Steuernummer (NIF) für Ihr Unternehmen und Registrierung zur Umsatzsteuer mit Formular 036."}, {"name": "Periodische Erklärungen", "text": "Umsatzsteuererklärungen und Jahreszusammenfassung, wenn Sie uns damit beauftragen, abgeglichen mit Ihren Marktplatzberichten."}, {"name": "Laufende Steuerbetreuung", "text": "Erklärungen, Schreiben der Steuerbehörde und Änderungen Ihrer Registrierung, Monat für Monat."}],
    outcomes: ["Spanische Umsatzsteuer-ID und, wo nötig, Eintragung im VIES", "Erklärungskalender passend zu Ihren Umsätzen", "Elektronische Zustellungen empfangen und erläutert", "Ein Ansprechpartner gegenüber der spanischen Steuerbehörde"],
    notThis:
      "Die spanische Umsatzsteuerregistrierung ist nicht die OSS-Teilnahme beim BZSt und deckt weder Verpackungspflichten noch Produktsicherheit ab.",
    provider,
    faqs: [
      {
        q: "Wie lange dauert es bis zur spanischen Umsatzsteuer-ID?",
        a: "Das hängt von den Unterlagen und der zuständigen Stelle ab. Einen festen Termin sagen wir nicht zu. Beginnen Sie am besten, bevor Ware in Spanien eingelagert wird.",
      },
      {
        q: "Wir nehmen am OSS-Verfahren beim BZSt teil. Brauchen wir trotzdem Spanien?",
        a: "Nur wenn Ihre Ware in Spanien lagert oder Sie dort Inlandsumsätze tätigen. Reine Fernverkäufe aus Deutschland laufen über OSS.",
      },
      {
        q: "Wie ist die spanische Umsatzsteuer-ID aufgebaut?",
        a: "Sie beginnt mit dem Länderkürzel ES, gefolgt von der spanischen Steuernummer. Gültig für innergemeinschaftliche Umsätze ist sie erst nach Eintragung im ROI.",
      },
    ],
    sources: [
      { label: "Spanisches Umsatzsteuergesetz, Gesetz 37/1992 (BOE, Spanisch)", url: SRC.liva },
      { label: "Spanische Steuerverwaltung, Nichtansässige (Englisch)", url: SRC.aeatNonResident },
      { label: "Richtlinie 2006/112/EG über die Mehrwertsteuer (EUR-Lex)", url: SRC.vatDirective.replace("/EN/", "/DE/") },
      { label: "Europäische Kommission, One-Stop-Shop", url: SRC.oss.replace("index_en", "index_de") },
    ],
    related: ["fiscal-rep", "amazon", "packaging"],
    esTools: ["evaluador-fiscalidad-internacional", "calculadora-iva-paises-ue"],
    quote: { service: "vat", need: "vat" },
    review: pendingIntl("Sprachliche Prüfung DE. Unterlagen für Nichtansässige prüfen."),
  },
  {
    key: "fiscal-rep",
    locale: "de",
    slug: "fiskalvertreter-spanien",
    navLabel: "Fiskalvertreter in Spanien",
    keyword: "Fiskalvertreter Spanien",
    metaTitle: "Fiskalvertreter in Spanien für ausländische Unternehmen",
    metaDescription:
      "Wann Spanien einen Fiskalvertreter für die Umsatzsteuer verlangt, wann er freiwillig ist und wie wir Ihren Fall prüfen, bevor wir das Mandat annehmen.",
    eyebrow: "Spanien · Fiskalvertretung",
    h1: "Fiskalvertreter in Spanien: wann Sie ihn brauchen und wie es funktioniert",
    intro:
      "Unternehmen mit Sitz außerhalb der EU müssen für die spanische Umsatzsteuerregistrierung häufig einen Fiskalvertreter benennen. Unternehmen aus Deutschland oder Österreich in der Regel nicht, manche benennen dennoch einen Empfangsvertreter für Bescheide. Weil der Vertreter in Ihrem Namen gegenüber der Steuerverwaltung auftritt, prüfen wir Ihre Umsätze, bevor wir zusagen.",
    highlights: [
      "Prüfung, ob die Vertretung für Sie Pflicht ist",
      "Vertretung gegenüber der spanischen Steuerverwaltung",
      "Spanische NIF und Umsatzsteuerregistrierung",
      "Abstimmung mit Vertretern in anderen Ländern",
    ],
    forWhom: [
      "Unternehmen aus der Schweiz, dem Vereinigten Königreich, den USA oder Asien, die in Spanien verkaufen",
      "EU-Unternehmen, die einen spanischen Ansprechpartner für Bescheide wünschen",
      "Händler, die ein Schreiben der spanischen Steuerverwaltung erhalten haben",
    ],
    sections: [
      {
        h2: "Wann die Vertretung Pflicht ist",
        body: [
          "Artikel 164.Eins.7 des spanischen Umsatzsteuergesetzes verpflichtet nicht in der EU ansässige Steuerpflichtige, einen Vertreter zu benennen, wenn sie in Spanien umsatzsteuerliche Pflichten haben, es sei denn, sie sind in einem Staat mit vergleichbaren Amtshilfeinstrumenten ansässig. Nach der Abgabenordnung (Ley General Tributaria, Art. 47) müssen Nichtansässige nur dann einen Vertreter benennen, wenn das Steuerrecht dies ausdrücklich vorschreibt. Für die Einkommensteuer der Nichtansässigen verlangt Art. 10.1 des entsprechenden Gesetzes einen Vertreter bei Tätigkeit in Spanien über eine Betriebsstätte oder auf Verlangen der Steuerverwaltung.",
          "Die spanische Steuerbehörde nennt derzeit nur Norwegen als Land mit gleichwertiger Amtshilfe. Unternehmen aus der Schweiz, dem Vereinigten Königreich oder den USA brauchen daher in der Regel einen Vertreter. EU-Unternehmen, die auf das spanische Festland und die Balearen liefern, nicht. Sonderregelungen wie der OSS haben eigene Regeln, die wir für Ihre Warenflüsse prüfen.",
        ],
      },
      {
        h2: "Pflicht, freiwillig oder Beratung",
        body: ["Vertretung kann Unterschiedliches bedeuten:"],
        bullets: [
          "Pflicht-Fiskalvertretung für die Umsatzsteuerregistrierung",
          "Freiwilliger Empfangsvertreter für Zustellungen in Spanien",
          "Steuerberatung ohne Vertretung",
          "IOSS-Vertreter für Einfuhren mit geringem Wert: ein eigenes Verfahren, das wir derzeit nicht übernehmen",
        ],
      },
      {
        h2: "Warum wir zuerst prüfen",
        body: [
          "Der Vertreter steht gegenüber der Steuerverwaltung ein. Deshalb sehen wir uns Geschäftsmodell, offene Pflichten und Unterlagen an, bevor wir zusagen, und können Sicherheiten verlangen. Die Bedingungen stehen in einem schriftlichen Vertrag.",
        ],
      },
    ],
    scope: [
      "Prüfung der Vertretungspflicht",
      "Schriftlicher Vertretungsvertrag",
      "Spanische NIF und Umsatzsteuerregistrierung",
      "Empfang und Bearbeitung von Bescheiden",
      "Laufende Voranmeldungen, wenn Sie sie beauftragen",
      "Antworten auf Auskunftsersuchen und Prüfungen",
    ],
    documents: [
      "Gesellschaftsunterlagen und steuerliche Bescheinigung des Herkunftslands",
      "Beschreibung der Umsätze in Spanien und erwartete Mengen",
      "Frühere spanische Erklärungen, falls vorhanden",
      "Schreiben der spanischen Behörden, falls erhalten",
    ],
    process: [
      { title: "Kurzes Formular", text: "Land, Umsätze, Registrierungen und erhaltene Schreiben." },
      { title: "Bedarfsprüfung", text: "Pflicht, freiwillig oder nicht nötig." },
      { title: "Schriftlicher Vertrag", text: "Umfang, Haftung, Sicherheiten und Honorar." },
      { title: "Registrierung und Vertretung", text: "Wir reichen ein und sind Ihr Ansprechpartner." },
    ],
    modalities: [{"name": "Einrichtung", "text": "Wir prüfen, ob die Vertretung für Sie Pflicht oder freiwillig ist, bereiten die Vollmachten vor und reichen die Registrierung mit Benennung des Vertreters ein."}, {"name": "Jährliche Fiskalvertretung", "text": "Wir empfangen Zustellungen und handeln gegenüber der spanischen Steuerbehörde im Rahmen der Vollmacht."}, {"name": "Erklärungen und laufende Betreuung", "text": "Periodische Erklärungen, Anfragen und Änderungen, wenn beauftragt."}, {"name": "Internationale Steuerberatung", "text": "Analyse Ihrer grenzüberschreitenden Umsätze, bei Bedarf mit spezialisierten Steuerpartnern."}],
    outcomes: ["Bei der spanischen Steuerbehörde registrierter Vertreter", "Zustellungen empfangen, erläutert und fristgerecht beantwortet", "Kalender der beauftragten Erklärungen", "Schriftliche Vollmacht mit Umfang, Laufzeit und Beendigung"],
    notThis: "Ein Fiskalvertreter ist weder IOSS-Vertreter noch Zollvertreter oder Importeur; diese Rollen übernehmen wir derzeit nicht. Die gewöhnliche Vertretung bedeutet nicht, dass der Vertreter Ihre gesamte steuerliche Verantwortung übernimmt: Sie bleiben Steuerpflichtiger, die Vollmacht regelt die Aufgaben beider Seiten.",
    provider,
    faqs: [
      {
        q: "Braucht eine deutsche GmbH einen Fiskalvertreter in Spanien?",
        a: "In der Regel nicht. EU-Unternehmen können sich direkt registrieren und bei Bedarf einen Empfangsvertreter benennen.",
      },
      {
        q: "Und ein Unternehmen aus der Schweiz?",
        a: "Die Schweiz gehört nicht zur EU. Entscheidend sind die geltenden Amtshilfeabkommen; wir prüfen die aktuelle Lage vor der Registrierung.",
      },
      {
        q: "Haftet der Vertreter für unsere Umsatzsteuer?",
        a: "Er übernimmt Pflichten gegenüber der Steuerverwaltung. Deshalb prüfen wir den Fall und können Sicherheiten verlangen. Der Vertrag regelt die Einzelheiten.",
      },
    ],
    sources: [
      { label: "Spanisches Umsatzsteuergesetz, Art. 164 (BOE, Spanisch)", url: SRC.liva },
      { label: "Gesetz über die Einkommensteuer von Gebietsfremden, Art. 10 (BOE, Spanisch)", url: SRC.trlirnr },
      { label: "Spanische Steuerverwaltung, Nichtansässige (Englisch)", url: SRC.aeatNonResident },
    ],
    esPath: "/servicios/representacion-fiscal/",
    related: ["vat", "epr-rep", "amazon"],
    esTools: ["evaluador-fiscalidad-internacional"],
    quote: { service: "rep", need: "fiscal-rep" },
    review: pendingIntl("Sprachliche Prüfung DE. Art. 164.Uno.7.º LIVA, Schweiz und UK prüfen. Vertretungskapazität bestätigen."),
  },
  {
    key: "gpsr",
    locale: "de",
    slug: "gpsr-konformitaet-spanien",
    navLabel: "GPSR und Produktsicherheit",
    keyword: "GPSR Konformität Spanien",
    metaTitle: "GPSR-Konformität für den Verkauf von Produkten in Spanien",
    metaDescription:
      "Was die GPSR für den Verkauf in Spanien verlangt: Wirtschaftsakteur in der EU, Angaben im Online-Angebot, Sicherheitshinweise auf Spanisch und Rückrufe.",
    eyebrow: "Spanien · Produktsicherheit",
    h1: "GPSR-Konformität für den Verkauf von Verbraucherprodukten in Spanien",
    intro:
      "Seit dem 13. Dezember 2024 gilt die Verordnung über die allgemeine Produktsicherheit (GPSR) in der ganzen EU. Für den Verkauf in Spanien müssen Produkt und Online-Angebot den Hersteller, bei Herstellern außerhalb der EU einen in der EU ansässigen Wirtschaftsakteur und Sicherheitsinformationen auf Spanisch nennen.",
    highlights: [
      "Prüfung Ihres Wirtschaftsakteurs in der EU",
      "Pflichtangaben im Online-Angebot (Artikel 19)",
      "Warnhinweise und Anleitungen auf Spanisch",
      "Verfahren für Vorfälle und Rückrufe",
    ],
    forWhom: [
      "Hersteller außerhalb der EU, die über Amazon.es oder den eigenen Shop verkaufen",
      "Marken, die unter eigenem Namen importieren und damit rechtlich Hersteller werden",
      "EU-Händler, die ihre Angebote für Spanien prüfen lassen möchten",
    ],
    sections: [
      {
        h2: "Nicht unbedingt jemand in Spanien",
        body: [
          "Die GPSR verlangt einen in der EU ansässigen Wirtschaftsakteur, nicht zwingend in Spanien. Sitzen Sie in Deutschland, kann diese Rolle bereits abgedeckt sein. Wir prüfen je Produkt, wer sie wahrnimmt und ob Angaben auf Produkt und im Angebot übereinstimmen.",
        ],
      },
      {
        h2: "Was Ihr Angebot zeigen muss",
        body: ["Artikel 19 verlangt im Online-Angebot klar sichtbar:"],
        bullets: [
          "Name, Marke und Kontaktdaten des Herstellers",
          "Angaben zur verantwortlichen Person in der EU, wenn der Hersteller außerhalb sitzt",
          "Angaben zur Identifizierung des Produkts mit Abbildung und Typ",
          "Warn- und Sicherheitshinweise in der Landessprache, für Spanien also Spanisch",
        ],
      },
      {
        h2: "Rechtliche Prüfung ist keine Produktprüfung",
        body: [
          "Wir prüfen Pflichten, Unterlagen und Angebote. Laborprüfungen, CE-Konformität nach Sektorrecht und die Übernahme der Rolle als Wirtschaftsakteur sind getrennte Leistungen von technischen Partnern oder von Ihnen; wir sagen klar, wer was übernimmt.",
        ],
      },
    ],
    scope: [
      "Einordnung Ihrer Rolle: Hersteller, Importeur, Händler",
      "Ermittlung von Sektorrecht (Spielzeug, Elektro, Kosmetik)",
      "Prüfung von Etiketten und Online-Angeboten für Spanien",
      "Spanische Sicherheitstexte und Warnhinweise",
      "Verfahren für Vorfälle und Rückrufe",
      "Abstimmung mit dem Wirtschaftsakteur in der EU",
    ],
    documents: [
      "Produktliste mit Kategorien und Fotos der Etiketten",
      "Vorhandene technische Unterlagen oder Risikoanalyse",
      "Angaben zu Ihrem aktuellen Wirtschaftsakteur",
      "Links zu Ihren Angeboten",
    ],
    process: [
      { title: "Kurzes Formular", text: "Rolle, Produkte, Kanäle und aktueller Wirtschaftsakteur." },
      { title: "Lückenanalyse", text: "Was für Spanien fehlt, Produkt für Produkt." },
      { title: "Schriftliches Angebot", text: "Zu erstellende Unterlagen und Texte, mit Leistungserbringer je Teil." },
      { title: "Umsetzung", text: "Korrigierte Angebote und eingerichtete Verfahren." },
    ],
    modalities: [{"name": "GPSR-Rechtsprüfung", "text": "Prüfung Ihrer Angebote, Etiketten und Sicherheitsinformationen nach der Verordnung (EU) 2023/988."}, {"name": "Koordination der Konformität", "text": "Dokumentenprüfung, Maßnahmenplan und Abstimmung mit technischen Partnern, wenn ein Produkt Prüfungen oder Branchenwissen braucht."}, {"name": "Verantwortliche Person in der EU", "text": "Nur nach Einzelprüfung der technischen Unterlagen, des Risikos, unserer Kapazität und der Versicherung. Unser Name und unsere Anschrift dürfen erst nach Unterzeichnung der Vollmacht auf Produkten erscheinen."}],
    outcomes: ["Liste der Pflichtangaben je Angebot und Etikett", "Plan der fehlenden Unterlagen je Produkt", "Klare Rollenverteilung: Hersteller, Importeur, Bevollmächtigter", "Ansprechpartner für Behörden und Marktplätze, wenn wir die Rolle übernehmen"],
    notThis: "Wir sind eine Anwaltskanzlei, kein Ingenieurbüro, Prüflabor oder Zertifizierungsstelle. GPSR-Beratung ist etwas anderes als die Tätigkeit als Bevollmächtigter oder als verantwortliche Person in der EU.",
    provider,
    faqs: [
      {
        q: "Braucht jedes ausländische Unternehmen eine verantwortliche Person in Spanien?",
        a: "Nein. Gefordert ist ein Wirtschaftsakteur mit Sitz in der EU; er kann in einem anderen Mitgliedstaat ansässig sein.",
      },
      {
        q: "Ersetzt die GPSR die CE-Kennzeichnung?",
        a: "Nein. Sie ist das allgemeine Sicherheitsnetz; Produkte mit Sektorrecht unterliegen weiter diesen Regeln.",
      },
      {
        q: "Müssen die Hinweise auf Spanisch sein?",
        a: "Sicherheitsinformationen müssen in einer für Verbraucher des Verkaufslands leicht verständlichen Sprache vorliegen, in Spanien also auf Spanisch.",
      },
    ],
    sources: [
      { label: "Verordnung (EU) 2023/988 über die allgemeine Produktsicherheit (EUR-Lex)", url: SRC.gpsr.replace("/EN/", "/DE/") },
      { label: "Verordnung (EU) 2019/1020 über Marktüberwachung (EUR-Lex)", url: SRC.surveillance.replace("/EN/", "/DE/") },
      { label: "Safety Gate, EU-Schnellwarnsystem", url: SRC.safetyGate },
    ],
    esPath: "/servicios/gpsr-seguridad-productos/",
    related: ["epr-rep", "amazon", "lawyer"],
    esTools: ["evaluador-gpsr"],
    quote: { service: "gpsr", need: "gpsr" },
    review: pendingIntl("Sprachliche Prüfung DE. Spanische Marktüberwachungsbehörden und technische Partner bestätigen."),
  },
  {
    key: "lawyer",
    locale: "de",
    slug: "e-commerce-anwalt-spanien",
    navLabel: "E-Commerce-Anwalt in Spanien",
    keyword: "E-Commerce Anwalt Spanien / Anwalt Spanien Unternehmen",
    metaTitle: "E-Commerce-Anwalt in Spanien für ausländische Onlinehändler",
    metaDescription:
      "Rechtsberatung in Spanien für ausländische Onlinehändler: AGB für spanische Verbraucher, Datenschutz, Vertriebs- und Logistikverträge, Streit mit Marktplätzen.",
    eyebrow: "Spanien · Rechtsberatung",
    h1: "E-Commerce-Anwalt in Spanien für Unternehmen beim Markteintritt",
    intro:
      "Wer an spanische Verbraucher verkauft, unterliegt spanischem Verbraucherrecht, Datenschutzregeln und im Streitfall spanischen Behörden oder Gerichten. Praetoria Abogados prüft Ihre Bedingungen, entwirft Verträge mit spanischen Partnern und vertritt Sie, wenn es Probleme gibt.",
    highlights: [
      "AGB und Informationspflichten für spanische Verbraucher",
      "Datenschutzerklärung, Cookies, Auftragsverarbeitung",
      "Vertriebs-, Logistik- und Lieferverträge",
      "Streit mit Marktplätzen und behördliche Anfragen",
    ],
    forWhom: [
      "Onlineshops, die eine spanische Version eröffnen",
      "Marken, die einen spanischen Vertriebspartner oder Logistiker beauftragen",
      "Händler mit Verbraucherbeschwerde, gesperrtem Konto oder behördlicher Anfrage in Spanien",
    ],
    sections: [
      {
        h2: "Spanisches Verbraucherrecht",
        body: [
          "14 Tage Widerrufsrecht, drei Jahre gesetzliche Gewährleistung für Neuware und ausführliche vorvertragliche Informationspflichten: Das spanische Verbraucherschutzgesetz hat eigene Details. Fehlt die Widerrufsbelehrung, verlängert sich die Frist auf bis zu zwölf Monate. Wir passen AGB und Bestellprozess an Spanien an.",
        ],
      },
      {
        h2: "Verträge mit spanischen Partnern",
        body: [
          "Vertrieb, Handelsvertretung, Lagerhaltung, Transport: Verträge nach spanischem Recht oder mit Klauseln, die vor spanischen Gerichten Bestand haben, zu Produkthaftung, Bestandsverlusten, Zahlungsbedingungen, Gerichtsstand und anwendbarem Recht.",
        ],
      },
      {
        h2: "Wenn es Probleme gibt",
        body: [
          "Kontosperrungen, einbehaltene Marktplatzauszahlungen, Verbraucherbeschwerden, Anfragen von Verbraucher- oder Datenschutzbehörden. Die P2B-Verordnung gibt Händlern Rechte auf Begründung und internes Beschwerdeverfahren, die wir vor einem Gerichtsverfahren nutzen.",
        ],
      },
    ],
    scope: [
      "Prüfung und Entwurf von AGB für Spanien",
      "Datenschutzerklärung, Cookie-Richtlinie, Auftragsverarbeitungsverträge",
      "Handelsverträge mit spanischen Partnern",
      "Bearbeitung von Beschwerden und Behördenanfragen",
      "Streitigkeiten und Ansprüche gegenüber Marktplätzen",
      "Laufende Rechtsberatung für Ihr Spaniengeschäft",
    ],
    documents: [
      "Aktuelle AGB, Richtlinien und Screenshots des Bestellprozesses",
      "Vertragsentwürfe oder bestehende Verträge mit spanischen Partnern",
      "Erhaltene Beschwerden, Schreiben oder Korrespondenz",
    ],
    process: [
      { title: "Kurzes Formular", text: "Unternehmen, Branche, Kanal und Anliegen." },
      { title: "Ersteinschätzung", text: "Was es bedeutet und ob eine Frist läuft." },
      { title: "Schriftliches Angebot", text: "Umfang und Honorar vor Arbeitsbeginn vereinbart." },
      { title: "Bearbeitung", text: "Entwurf, Verhandlung oder Vertretung." },
    ],
    notThis:
      "Rechtsberatung umfasst nicht die Rolle als Fiskalvertreter oder EPR-Bevollmächtigter, außer sie wird gesondert schriftlich vereinbart.",
    provider,
    faqs: [
      {
        q: "Können wir mit Ihnen auf Deutsch arbeiten?",
        a: "Ja. Die Kanzlei arbeitet auf Spanisch, Englisch, Französisch, Italienisch, Deutsch und Niederländisch. Schriftsätze an spanische Behörden und Gerichte sind auf Spanisch.",
      },
      {
        q: "Können Sie uns vor spanischen Gerichten vertreten?",
        a: "Praetoria Abogados ist eine spanische Anwaltskanzlei. Ob ein Verfahren sinnvoll ist und was es kostet, klären wir vorher mit Ihnen.",
      },
      {
        q: "Gelten unsere deutschen AGB in Spanien?",
        a: "Nur teilweise. Das spanische Recht ergänzt Widerruf, Gewährleistung und Informationspflichten um Details, die deutsche Vorlagen nicht abdecken.",
      },
      {
        q: "Sollen wir mit der ersten Anfrage Unterlagen senden?",
        a: "Nein. Beschreiben Sie die Lage kurz; Unterlagen fordern wir an, wenn klar ist, was gebraucht wird.",
      },
    ],
    sources: [
      { label: "Spanisches Verbraucherschutzgesetz, RDL 1/2007 (BOE, Spanisch)", url: SRC.trlgdcu },
      { label: "Gesetz 34/2002 über den elektronischen Geschäftsverkehr (BOE, Spanisch)", url: SRC.lssi },
      { label: "Spanische Datenschutzbehörde (AEPD)", url: SRC.aepd },
      { label: "Verordnung (EU) 2019/1150, Plattform-zu-Unternehmen (EUR-Lex)", url: SRC.p2b.replace("/EN/", "/DE/") },
    ],
    related: ["amazon", "gpsr", "fiscal-rep"],
    esTools: ["auditoria-juridica-tienda-online"],
    quote: { service: "legal", need: "lawyer" },
    review: pendingIntl("Arbeitssprachen am 29.11.2026 bestätigt (ES, EN, FR, IT, DE, NL), ohne individuelle Sprachniveaus. Sprachliche Prüfung DE ausstehend."),
  },
  {
    key: "amazon",
    locale: "de",
    slug: "auf-amazon-spanien-verkaufen",
    navLabel: "Auf Amazon Spanien verkaufen",
    keyword: "auf Amazon Spanien verkaufen / Amazon Spanien Umsatzsteuer",
    metaTitle: "Auf Amazon Spanien verkaufen: Umsatzsteuer, EPR, Konformität",
    metaDescription:
      "Die steuerliche und rechtliche Seite des Verkaufs auf Amazon.es aus Deutschland: Umsatzsteuer bei FBA und Pan-EU, Verpackungspflichten, GPSR-Angaben und DAC7.",
    eyebrow: "Spanien · Amazon.es",
    h1: "Auf Amazon Spanien verkaufen: Steuern und Compliance",
    intro:
      "Amazon.es im europäischen Konto freizuschalten geht schnell. Was Sie in Spanien schulden, hängt davon ab, wo Ihre Ware liegt, wer versendet und was Sie verkaufen. Wir prüfen Ihr Logistikmodell und sagen Ihnen, welche Registrierungen Sie vor dem ersten spanischen Verkauf brauchen.",
    highlights: [
      "Umsatzsteuer bei FBA, EFN oder Pan-EU",
      "Verpackungspflichten für Lieferungen nach Spanien",
      "GPSR-Angaben in Ihren Angeboten",
      "Abgleich von Amazon-Umsatzsteuer- und DAC7-Berichten",
    ],
    forWhom: [
      "Händler auf Amazon.de, die Spanien hinzunehmen",
      "Marken außerhalb der EU, die auf Amazon Europa starten",
      "Händler, deren Ware Amazon in spanische Lager verlagert",
    ],
    sections: [
      {
        h2: "Ihr Logistikmodell bestimmt die Umsatzsteuer",
        body: [
          "Mit dem Europäischen Versandnetzwerk (EFN) bleibt die Ware in Deutschland, spanische Bestellungen sind Fernverkäufe und laufen in der Regel über OSS. Mit Pan-EU kann Amazon Ihre Ware in Spanien lagern; das bedeutet normalerweise eine spanische Umsatzsteuerregistrierung und Meldungen der Warenverbringungen.",
        ],
      },
      {
        h2: "Plattformregeln und Gesetz sind zweierlei",
        body: [
          "Amazon verlangt bestimmte Nummern und Unterlagen, bevor Programme oder Kategorien freigeschaltet werden. Das sind Plattformanforderungen. Die gesetzlichen Pflichten ergeben sich aus spanischem und EU-Recht und gelten auch dann, wenn Amazon nicht nachfragt. Wir trennen beides.",
        ],
      },
      {
        h2: "Mehr als Umsatzsteuer",
        body: [
          "Ihre spanischen Verpackungspflichten, Sicherheitsangaben in den Angeboten und die Meldung Ihrer Umsätze durch Amazon an die Steuerbehörden nach DAC7 müssen zu Ihren eigenen Erklärungen passen.",
        ],
      },
    ],
    scope: [
      "Analyse Ihres Logistikmodells und der Lagerorte",
      "Spanische Umsatzsteuerregistrierung und Erklärungen, wo nötig",
      "Verpackungsregistrierung und EPR-Meldungen",
      "GPSR-Prüfung Ihrer Angebote für Spanien",
      "Abgleich der Amazon-Umsatzsteuertransaktionsberichte",
      "Antworten auf Anfragen von Amazon oder der Steuerverwaltung",
    ],
    documents: [
      "Seller-Central-Berichte (Umsatzsteuertransaktionen, Bestand je Land)",
      "Produkt- und Verpackungsliste",
      "Bestehende Umsatzsteuer- und EPR-Registrierungen",
    ],
    process: [
      { title: "Kurzes Formular", text: "Marktplätze, Programm, Lager und Starttermin." },
      { title: "Pflichtenübersicht", text: "Umsatzsteuer, EPR und Produktregeln für Spanien in der richtigen Reihenfolge." },
      { title: "Schriftliches Angebot", text: "Registrierungen und laufende Erklärungen vorab kalkuliert." },
      { title: "Start und Betreuung", text: "Registrierungen erledigt, Fristenkalender eingerichtet." },
    ],
    notThis:
      "Wir sind nicht mit Amazon verbunden und betreuen weder Verkäuferkonten noch Werbung. Wir kümmern uns um die steuerlichen und rechtlichen Pflichten beim Verkauf auf Amazon.es.",
    provider,
    faqs: [
      {
        q: "Führt Amazon die spanische Umsatzsteuer für uns ab?",
        a: "Nur in bestimmten Fällen, etwa bei manchen Verkäufen von Händlern außerhalb der EU oder Einfuhren mit geringem Wert. Ansonsten erklären Sie selbst.",
      },
      {
        q: "Können wir Spanien von Pan-EU ausnehmen?",
        a: "Die Programmregeln ändern sich. Prüfen Sie die aktuellen Optionen in Seller Central vor der Aktivierung und teilen Sie uns Ihre Wahl mit.",
      },
      {
        q: "Brauchen wir eine spanische Gesellschaft für Amazon.es?",
        a: "Nein. Entscheidend ist, welche spanischen Registrierungen Ihr Modell auslöst.",
      },
    ],
    sources: [
      { label: "Richtlinie 2006/112/EG über die Mehrwertsteuer (EUR-Lex)", url: SRC.vatDirective.replace("/EN/", "/DE/") },
      { label: "Spanisches Umsatzsteuergesetz, Gesetz 37/1992 (BOE, Spanisch)", url: SRC.liva },
      { label: "Königliches Dekret 1055/2022 über Verpackungen (BOE, Spanisch)", url: SRC.rd1055 },
      { label: "Amazon Seller Central Europa", url: SRC.amazonEs },
    ],
    related: ["vat", "packaging", "gpsr"],
    esTools: ["evaluador-amazon-fba"],
    quote: { service: "marketplace", need: "amazon" },
    review: pendingIntl("Sprachliche Prüfung DE. Pan-EU-Lagerländer prüfen."),
  },
];
