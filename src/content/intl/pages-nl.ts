import { SRC, pendingIntl, type IntlPageInput } from "./types";

/**
 * Pagina's in het Nederlands (#64), voor Nederland en Vlaanderen. Aangepast aan de lezer (Afvalfonds Verpakkingen,
 * Fost Plus, Belastingdienst), niet vertaald uit het Engels. Zoekwoorden gecontroleerd met DinoRANK (docs/SEO.md).
 * Menselijke taalkundige controle nog niet uitgevoerd.
 */
const provider =
  "PRAETORIA SL (Praetoria Abogados, El Puig de Santa María, Valencia) treedt zelf op als gemachtigde vertegenwoordiger voor EPR en als fiscaal vertegenwoordiger, nadat wij de voorwaarden van uw situatie hebben gecontroleerd en een schriftelijk mandaat is ondertekend. Voor productveiligheid (GPSR) adviseren wij rechtstreeks en nemen wij de rol van verantwoordelijke persoon alleen op ons na een individuele beoordeling, zo nodig met gespecialiseerde technische partners. De verantwoordelijke advocaat is ingeschreven bij de Orde van Advocaten van Valencia (ICAV nr. 13981).";

const eurlex = (url: string) => url.replace("/EN/", "/NL/");

export const pagesNl: IntlPageInput[] = [
  {
    key: "epr-rep",
    locale: "nl",
    slug: "epr-vertegenwoordiger-spanje",
    navLabel: "EPR-vertegenwoordiger",
    keyword: "gemachtigde vertegenwoordiger EPR verpakkingen Spanje / gemachtigd vertegenwoordiger EPR",
    metaTitle: "Gemachtigde vertegenwoordiger EPR in Spanje voor webwinkels",
    metaDescription:
      "Verkoopt u verpakte producten in Spanje? Wij toetsen of u een gemachtigde vertegenwoordiger voor EPR nodig heeft en regelen mandaat, registratie en meldingen.",
    eyebrow: "Spanje · Uitgebreide producentenverantwoordelijkheid",
    h1: "Gemachtigde vertegenwoordiger voor EPR in Spanje: verpakkingen en registratie",
    intro:
      "Een gemachtigde vertegenwoordiger voor EPR is de persoon of onderneming in Spanje die namens een buitenlandse producent de producentenverantwoordelijkheid voor verpakkingen invult. Stuurt u verpakte producten rechtstreeks naar consumenten in Spanje zonder Spaanse vestiging? Dan bent u volgens de Spaanse regels de producent. In Nederland regelt u dat via Afvalfonds Verpakkingen, in België via Fost Plus. In Spanje heeft u een registratie, jaarlijkse meldingen en inmiddels een gemachtigde vertegenwoordiger ter plaatse nodig. Die rol kunnen wij op ons nemen, met één aanspreekpunt voor alles.",
    highlights: [
      "Beoordeling of u of uw distributeur in Spanje de producent is",
      "Schriftelijk mandaat met een duidelijke afbakening",
      "Inschrijving in het Producentenregister, afdeling verpakkingen",
      "Afstemming met het collectieve systeem (SCRAP) en meldingen",
    ],
    forWhom: [
      "Nederlandse en Belgische webwinkels die rechtstreeks aan Spaanse consumenten leveren",
      "Merken van buiten de EU die via Amazon.es of hun eigen site verkopen",
      "Verkopers aan wie Amazon of een ander platform een Spaans registratienummer vraagt",
    ],
    sections: [
      {
        h2: "Wanneer Spanje een gemachtigde vertegenwoordiger verwacht",
        body: [
          "Het Koninklijk Besluit 1055/2022 beschouwt als producent wie verpakte producten als eerste op de Spaanse markt brengt, ook wie vanuit het buitenland op afstand aan eindgebruikers in Spanje verkoopt. Verordening (EU) 2025/40, van toepassing sinds 12 augustus 2026, verplicht die producenten om per schriftelijk mandaat een gemachtigde vertegenwoordiger voor de producentenverantwoordelijkheid aan te wijzen in elke lidstaat waar zij niet gevestigd zijn (artikel 45).",
          "De interpretatieve nota van het Spaanse ministerie van juli 2026 bevestigt dat: een in het buitenland gevestigde fabrikant die rechtstreeks aan eindgebruikers in Spanje verkoopt, moet er een aanwijzen. Verkoopt u aan een Spaanse importeur of distributeur, dan is die meestal de producent. Een bijkantoor volstaat niet; een Spaanse dochteronderneming maakt de aanwijzing overbodig.",
        ],
      },
      {
        h2: "Wat anders is dan in Nederland of België",
        body: [
          "Uw bijdrage aan Afvalfonds of Fost Plus geldt voor verpakkingen op de Nederlandse of Belgische markt, niet voor pakketten naar Spanje. In Spanje moet u ingeschreven zijn in de afdeling verpakkingen van het Producentenregister van het ministerie voor Ecologische Transitie, aangesloten zijn bij een collectief systeem voor huishoudelijke verpakkingen en jaarlijks de hoeveelheden per materiaal melden.",
          "De vertegenwoordiger heeft een Spaans fiscaal nummer nodig en handelt met een digitaal vertegenwoordigerscertificaat of via het elektronische register van volmachten. Begin december 2026 bereikten de Raad en het Europees Parlement een voorlopig akkoord om de plicht tot het aanwijzen van een gemachtigde op te schorten voor producenten die minder dan één ton verpakkingen per jaar in een lidstaat op de markt brengen. Het akkoord moet nog formeel worden aangenomen en gepubliceerd en is nog geen toepasselijk recht.",
        ],
      },
      {
        h2: "Niet alleen verpakkingen",
        body: [
          "Elektrische en elektronische apparatuur, batterijen en steeds vaker textiel hebben in Spanje eigen registers. Wij zeggen u welke stromen voor uw assortiment gelden, zonder de dienst automatisch uit te breiden naar categorieën die u niet heeft gevraagd.",
        ],
      },
    ],
    scope: [
      "Analyse van de producentenstatus per kanaal (webshop, Amazon, B2B)",
      "Voorbereiding van de vertegenwoordiging: Spaans fiscaal nummer en elektronische volmacht",
      "Inschrijving in het Producentenregister, afdeling verpakkingen",
      "Afstemming van de aansluiting bij het passende SCRAP",
      "Jaarlijkse melding van verpakkingen per materiaal",
      "Afhandeling van berichten en verzoeken van het ministerie",
    ],
    documents: [
      "Uittreksel uit de Kamer van Koophandel of de KBO en btw-nummer",
      "Overzicht van producten en verpakkingsmaterialen met indicatieve gewichten",
      "Verkoopkanalen en geschatte aantallen naar Spanje",
      "Volmacht van de ondertekenaar",
    ],
    process: [
      { title: "Vertel ons hoe u verkoopt", text: "Kort formulier: land, producten, verpakkingen, kanalen en huidige situatie." },
      { title: "Beoordeling", text: "Wij bevestigen of u de producent bent en welke verplichtingen gelden." },
      { title: "Offerte en mandaat", text: "Afbakening, resultaten, gegevens die u aanlevert en looptijd, op papier." },
      { title: "Inschrijving en kalender", text: "Wij schrijven in, stemmen af met het SCRAP en bewaken de termijnen." },
    ],
    modalities: [
      { name: "Inschrijving en opstart", text: "Controle van de producentenstatus, voorbereiding van de vertegenwoordiging en inschrijving in het Spaanse register." },
      { name: "Jaarlijkse vertegenwoordiging", text: "Wij treden op als uw gemachtigde vertegenwoordiger in Spanje: berichten, verzoeken, herinneringen en verlengingen, binnen het mandaat." },
      { name: "Meldingen", text: "Jaarlijkse melding van de verpakkingen op de Spaanse markt of een vereenvoudigde melding als uw volumes dat toelaten." },
      { name: "Volledig jaarpakket", text: "Opstart, mandaat, afstemming met het SCRAP en de jaarlijkse melding, met één aanspreekpunt." },
    ],
    outcomes: [
      "Spaans registratienummer voor Amazon, platforms en klanten",
      "Schriftelijk mandaat met wat wij doen en welke gegevens u aanlevert",
      "Aansluiting bij een SCRAP geregeld, bijdragen apart vermeld",
      "Kalender van meldingen en verlengingen",
      "Eén aanspreekpunt voor brieven van Spaanse instanties",
    ],
    notThis:
      "Een gemachtigde EPR-vertegenwoordiger is geen fiscaal vertegenwoordiger voor de btw en ook niet de verantwoordelijke marktdeelnemer die de GPSR vereist. Het zijn aparte rollen met eigen regels. Wij zamelen geen afval in: dat doet het collectieve systeem.",
    provider,
    faqs: [
      {
        q: "Wat doet een gemachtigde vertegenwoordiger voor EPR in Spanje en wie moet er een aanwijzen?",
        a: "Die persoon of onderneming treedt in Spanje op namens een producent die in een ander land is gevestigd, voor de taken uit het schriftelijke mandaat: inschrijving, afstemming met het collectieve systeem en meldingen. Aanwijzen moet de buitenlandse producent die verpakte producten rechtstreeks aan eindgebruikers in Spanje verkoopt. Het is niet de fiscaal vertegenwoordiger voor de btw en ook niet de verantwoordelijke marktdeelnemer van de GPSR.",
      },
      {
        q: "Wij betalen al aan Afvalfonds Verpakkingen. Dekt dat Spanje?",
        a: "Nee. Afvalfonds dekt verpakkingen op de Nederlandse markt. Voor pakketten naar Spaanse consumenten heeft u een Spaanse inschrijving en aansluiting nodig.",
      },
      {
        q: "Kan Amazon de Spaanse EPR voor ons regelen?",
        a: "Amazon moet controleren of de producent is ingeschreven, maar de verplichting blijft bij u. Verkoopt u ook via uw eigen webshop, dan meldt niemand anders die verpakkingen.",
      },
      {
        q: "Neemt de vertegenwoordiger al onze verantwoordelijkheid over?",
        a: "Nee. Hij handelt namens u voor de taken in het mandaat, maar de juistheid van de gegevens blijft uw zaak. Het mandaat legt vast wie wat doet en wat er gebeurt als cijfers veranderen.",
      },
    ],
    sources: [
      { label: "Real Decreto 1055/2022 over verpakkingen (BOE, Spaans)", url: SRC.rd1055 },
      { label: "Verordening (EU) 2025/40 betreffende verpakking en verpakkingsafval (EUR-Lex)", url: eurlex(SRC.ppwr) },
      { label: "Producentenregister, afdeling verpakkingen (MITECO, Spaans)", url: SRC.miteco },
      { label: "Duits federaal ministerie van Milieu (BMUKN), opschorting van de regel voor de gemachtigde (04/12/2026, Duits)", url: "https://www.bundesumweltministerium.de/ME12010" },
      {
        label: "Packaging Europe, voorlopig akkoord over de gemachtigde onder de PPWR (02/12/2026, Engels)",
        url: "https://www.packagingeurope.com/eu-council-and-parliament-simplify-ppwrs-authorized-representative-rules/",
      },
    ],
    esPath: "/servicios/representante-autorizado-epr/",
    related: ["packaging", "gpsr", "amazon"],
    esTools: ["evaluador-epr-envases"],
    quote: { service: "epr", need: "epr-rep" },
    review: { ...pendingIntl("Controleren: art. 17.2 RD 1055/2022, art. 44–45 Verordening 2025/40 en MITECO-nota van 27/07/2026. Nederlandse taalcontrole."), updatedAt: "2026-12-08" },
  },
  {
    key: "packaging",
    locale: "nl",
    slug: "registratie-verpakkingen-spanje",
    navLabel: "Registratie verpakkingen",
    keyword: "registratie verpakkingen Spanje",
    metaTitle: "Registratie van verpakkingen in Spanje voor webwinkels",
    metaDescription:
      "Inschrijving in het Spaanse Producentenregister (verpakkingen), aansluiting bij een SCRAP en jaarlijkse meldingen voor buitenlandse verkopers in Spanje.",
    eyebrow: "Spanje · Verpakkingen",
    h1: "Verpakkingen registreren in Spanje als u vanuit het buitenland verkoopt",
    intro:
      "Elk pakket dat bij een Spaanse klant aankomt, is een verpakking op de Spaanse markt. Inschrijving, aansluiting bij een collectief systeem en de jaarlijkse melding zijn drie aparte stappen, en marketplaces vragen steeds vaker om bewijs. Wij helpen u met alle drie.",
    highlights: [
      "Inschrijving in het Producentenregister, afdeling verpakkingen",
      "Keuze en aansluiting bij een collectief systeem (SCRAP)",
      "Jaarlijkse melding per materiaal",
      "Controle van etikettering en plastic belasting",
    ],
    forWhom: [
      "Nederlandse en Vlaamse webwinkels met klanten in Spanje",
      "Amazon-verkopers die naar Amazon.es leveren",
      "Fabrikanten die rechtstreeks aan Spaanse consumenten gaan verkopen",
    ],
    sections: [
      {
        h2: "Drie stappen, geen één",
        body: [
          "De inschrijving maakt u bekend als producent. De aansluiting bij een SCRAP financiert de inzameling van huishoudelijke verpakkingen. De jaarlijkse melding geeft hoeveelheden en materialen door. Wie er één overslaat, is niet in orde, ook met een registratienummer.",
        ],
        bullets: [
          "Inschrijving via het elektronische loket van het ministerie",
          "Aansluiting bij een SCRAP voor verpakkingen die bij huishoudens terechtkomen",
          "Vereenvoudigde melding mogelijk onder bepaalde drempels",
        ],
      },
      {
        h2: "Als de producent in het buitenland zit",
        body: [
          "Wie vanuit het buitenland rechtstreeks aan Spaanse consumenten verkoopt, handelt normaal via een gemachtigde vertegenwoordiger in Spanje. Inschrijving en vertegenwoordiging gaan dan samen: zie de pagina over de EPR-vertegenwoordiger.",
        ],
      },
      {
        h2: "Belasting op kunststof verpakkingen",
        body: [
          "Spanje heft een bijzondere belasting op niet-herbruikbare kunststof verpakkingen (Wet 7/2022). Die staat los van de EPR en heeft eigen regels voor intracommunautaire verwervingen. Wij controleren of die op u van toepassing is.",
        ],
      },
    ],
    scope: [
      "Analyse van producten, verpakkingen en stromen naar Spanje",
      "Inschrijving in de afdeling verpakkingen van het register",
      "Afstemming van de aansluiting bij een SCRAP",
      "Jaarlijkse melding per materiaal",
      "Controle van etiketten en plastic belasting",
    ],
    documents: ["Bedrijfsgegevens en btw-nummer", "Overzicht van verpakkingen per materiaal en gewicht", "Geschatte verkoopvolumes in Spanje"],
    process: [
      { title: "Gegevens verzamelen", text: "Producten, verpakkingen en kanalen." },
      { title: "Beoordeling", text: "Wie de producent is en welke stappen nodig zijn." },
      { title: "Schriftelijke offerte", text: "Ons honorarium apart van de SCRAP-bijdragen." },
      { title: "Inschrijving en meldingen", text: "Wij schrijven in en bewaken de kalender." },
    ],
    modalities: [
      { name: "Inschrijving", text: "Controle van de producentenstatus en inschrijving in het Spaanse register." },
      { name: "Inschrijving en SCRAP", text: "Inschrijving plus afstemming van de aansluiting bij een collectief systeem voor huishoudelijke verpakkingen." },
      { name: "Doorlopende meldingen", text: "Jaarlijkse melding en aanpassingen wanneer producten, materialen of kanalen veranderen." },
    ],
    outcomes: [
      "Registratienummer om aan marketplaces te tonen",
      "Duidelijk welke verpakkingen meetellen en wie ze meldt",
      "Aansluiting bij een SCRAP geregeld",
      "Herinnering vóór elke termijn",
    ],
    notThis:
      "Registratie van verpakkingen is niet hetzelfde als volledige naleving of vertegenwoordiging: zit de producent in het buitenland, dan is ook een gemachtigde vertegenwoordiger nodig. Wij zamelen geen afval in.",
    provider,
    faqs: [
      {
        q: "Geldt er een minimumomzet?",
        a: "Voor de inschrijving niet. Sommige vormen van melden hangen af van volumes, zoals de vereenvoudigde melding.",
      },
      {
        q: "Wij verkopen alleen aan Spaanse bedrijven. Moeten wij ons registreren?",
        a: "Dat hangt af van wie het product als eerste op de Spaanse markt brengt. Vaak is dat de importerende klant. Wij controleren het aan de hand van uw stromen.",
      },
      {
        q: "Wat kosten de bijdragen?",
        a: "Die stelt elk collectief systeem vast op basis van materiaal en gewicht. In de offerte vermelden wij ze apart van ons honorarium.",
      },
    ],
    sources: [
      { label: "Real Decreto 1055/2022 over verpakkingen (BOE, Spaans)", url: SRC.rd1055 },
      { label: "Wet 7/2022 over afval en plastic belasting (BOE, Spaans)", url: SRC.ley7 },
      { label: "Producentenregister, afdeling verpakkingen (MITECO)", url: SRC.miteco },
    ],
    related: ["epr-rep", "vat", "amazon"],
    esTools: ["evaluador-epr-envases"],
    quote: { service: "epr", need: "packaging" },
    review: pendingIntl("Drempels vereenvoudigde melding controleren (15 t KB / 10 t verordening). Nederlandse taalcontrole."),
  },
  {
    key: "vat",
    locale: "nl",
    slug: "spaans-btw-nummer",
    navLabel: "Spaans btw-nummer",
    keyword: "btw-nummer Spanje / btw Spanje",
    metaTitle: "Spaans btw-nummer aanvragen: wanneer het nodig is",
    metaDescription:
      "Wanneer heeft een Nederlands of Belgisch bedrijf een Spaans btw-nummer (NIF-IVA) nodig en volstaat OSS? Registratie, aangiften en post van de fiscus.",
    eyebrow: "Spanje · Btw",
    h1: "Een Spaans btw-nummer: wanneer u het echt nodig heeft",
    intro:
      "Niet altijd. Verkopen op afstand vanuit Nederland of België aan Spaanse particulieren lopen meestal via het OSS-loket dat u al bij de Belastingdienst of de FOD Financiën gebruikt. Maar met voorraad in een Spaans magazijn, lokale verkopen of invoer moet u zich in Spanje voor de btw registreren. Wij zeggen u welke situatie op u van toepassing is en regelen het.",
    highlights: [
      "Analyse of registratie in Spanje verplicht is",
      "Spaans fiscaal nummer en btw-registratie (formulier 036)",
      "Inschrijving in het ROI voor een geldig nummer in VIES",
      "Periodieke aangiften en jaaroverzicht",
    ],
    forWhom: [
      "Verkopers met voorraad in Spanje, ook in Amazon-magazijnen",
      "Bedrijven die goederen op eigen naam in Spanje invoeren",
      "Bedrijven met lokale verkopen in Spanje zonder verleggingsregeling",
    ],
    sections: [
      {
        h2: "OSS of Spaans btw-nummer?",
        body: [
          "OSS dekt intracommunautaire afstandsverkopen aan consumenten. Het dekt geen verkopen vanuit een magazijn in Spanje, geen invoer en geen overbrenging van eigen voorraad naar Spanje. Dan heeft u een Spaans btw-nummer nodig, ook als u thuis al bij OSS bent aangesloten.",
        ],
        bullets: [
          "Zendingen vanuit Nederland of België naar Spaanse particulieren: meestal OSS",
          "Voorraad in Spanje (Amazon FBA, Pan-Europees): Spaans btw-nummer",
          "Invoer op uw naam in Spanje: Spaans btw-nummer",
        ],
      },
      {
        h2: "Hoe u het krijgt",
        body: [
          "Het bedrijf vraagt het fiscale nummer (NIF) aan met formulier 036 bij de Agencia Tributaria. Heeft de bestuurder geen Spaans fiscaal nummer, dan moet hij dat apart aanvragen. EU-bedrijven hebben voor de btw geen fiscaal vertegenwoordiger nodig, maar veel bedrijven kiezen een aanspreekpunt in Spanje voor de elektronische berichten.",
        ],
      },
      {
        h2: "Na de registratie",
        body: [
          "Daarna volgen de periodieke aangiften (modelo 303), het jaaroverzicht (modelo 390) en, bij verkeer tussen lidstaten, de opgaaf intracommunautaire prestaties (modelo 349). Wij bewaken de kalender en sluiten de rapporten van de marketplace aan op de aangiften.",
        ],
      },
    ],
    scope: [
      "Analyse van het belastbare feit en de OSS-mogelijkheden",
      "Spaans fiscaal nummer en btw-registratie (formulier 036)",
      "Inschrijving in het ROI voor VIES",
      "Kwartaal- of maandaangiften en overzichten",
      "Aansluiting met de btw-rapporten van Amazon",
      "Afhandeling van elektronische berichten",
    ],
    documents: [
      "Uittreksel uit de Kamer van Koophandel of de KBO en statuten, vaak met apostille",
      "Bewijs van uw Nederlandse of Belgische btw-registratie",
      "Identiteitsbewijzen van bestuurders en volmacht",
      "Beschrijving van de geplande activiteiten in Spanje",
    ],
    process: [
      { title: "Analyse", text: "Wij controleren of u echt een Spaans btw-nummer nodig heeft." },
      { title: "Offerte", text: "Registratie, aangiften en doorlopende dienst, apart vermeld." },
      { title: "Registratie", text: "Wij stellen formulier 036 op en dienen het in." },
      { title: "Kalender", text: "Aangiften en berichten, maand na maand." },
    ],
    modalities: [
      { name: "NIF en btw-registratie", text: "Spaans fiscaal nummer voor het bedrijf en registratie voor de btw met formulier 036." },
      { name: "Periodieke aangiften", text: "Btw-aangiften en jaaroverzicht als u ze aan ons toevertrouwt, aangesloten op de rapporten van de marketplace." },
      { name: "Doorlopend fiscaal beheer", text: "Aangiften, berichten van de Agencia Tributaria en wijzigingen in uw registratie, maand na maand." },
    ],
    outcomes: [
      "Spaans btw-nummer en, waar nodig, inschrijving in VIES",
      "Kalender van aangiften afgestemd op uw activiteiten",
      "Elektronische berichten ontvangen en uitgelegd",
      "Eén aanspreekpunt richting de Spaanse fiscus",
    ],
    notThis:
      "Een Spaans btw-nummer is geen registratie voor verpakkingen en geen EPR-vertegenwoordiging. Wij treden niet op als IOSS-tussenpersoon, douanevertegenwoordiger of importeur.",
    provider,
    faqs: [
      {
        q: "Wij gebruiken Amazon Pan-Europees. Hebben wij een Spaans btw-nummer nodig?",
        a: "Als Amazon uw voorraad in Spanje mag opslaan, ja: elke verkoop vanuit dat magazijn is een binnenlandse Spaanse levering.",
      },
      {
        q: "Hoe lang duurt het?",
        a: "Dat hangt af van de documenten en van de Agencia Tributaria. Wij beloven geen direct nummer en geven u een realistische inschatting zodra wij de stukken hebben gezien.",
      },
      {
        q: "Hoe controleer ik een Spaans btw-nummer?",
        a: "Het intracommunautaire nummer controleert u in VIES van de Europese Commissie. Staat het er niet in, dan ontbreekt meestal de inschrijving in het ROI.",
      },
    ],
    sources: [
      { label: "Wet 37/1992 op de btw (BOE, Spaans)", url: SRC.liva },
      { label: "Agencia Tributaria, niet-ingezetenen", url: SRC.aeatNonResident },
      { label: "Eén loket OSS (Europese Commissie)", url: SRC.oss.replace("index_en", "index_nl") },
    ],
    related: ["fiscal-rep", "amazon", "packaging"],
    esTools: ["evaluador-fiscalidad-internacional", "calculadora-iva-paises-ue"],
    quote: { service: "vat", need: "vat" },
    review: pendingIntl("Fiscale en Nederlandse taalcontrole."),
  },
  {
    key: "fiscal-rep",
    locale: "nl",
    slug: "fiscaal-vertegenwoordiger-spanje",
    navLabel: "Fiscaal vertegenwoordiger",
    keyword: "fiscaal vertegenwoordiger Spanje",
    metaTitle: "Fiscaal vertegenwoordiger in Spanje voor buitenlandse bedrijven",
    metaDescription:
      "Fiscaal vertegenwoordiger in Spanje: wanneer verplicht, wanneer vrijwillig en wat hij doet bij de Agencia Tributaria. NIF, btw, berichten en aangiften.",
    eyebrow: "Spanje · Fiscale vertegenwoordiging",
    h1: "Uw fiscaal vertegenwoordiger in Spanje",
    intro:
      "Een Nederlands of Belgisch bedrijf hoeft in Spanje meestal geen fiscaal vertegenwoordiger aan te stellen; een Zwitsers, Brits, Amerikaans of Chinees bedrijf met Spaanse btw-verplichtingen bijna altijd wel. In beide gevallen kunnen wij uw aanspreekpunt bij de Agencia Tributaria zijn, nadat wij uw activiteiten hebben bekeken.",
    highlights: [
      "Analyse of aanstelling verplicht is",
      "NIF, btw-registratie en aanwijzing van de vertegenwoordiger",
      "Ontvangst en afhandeling van berichten",
      "Periodieke aangiften als u die aan ons toevertrouwt",
    ],
    forWhom: [
      "Bedrijven van buiten de EU die in Spanje of op Amazon.es verkopen",
      "EU-bedrijven die een Spaans aanspreekpunt willen voor fiscale berichten",
      "Verkopers die een verzoek van de Agencia Tributaria hebben ontvangen",
    ],
    sections: [
      {
        h2: "Verplicht of vrijwillig",
        body: [
          "Artikel 164.Uno.7.º van de Spaanse btw-wet verplicht belastingplichtigen die niet in de EU zijn gevestigd een vertegenwoordiger aan te stellen, tenzij zij gevestigd zijn in een land met vergelijkbare instrumenten voor wederzijdse bijstand. De Agencia Tributaria noemt op dit moment alleen Noorwegen. De Algemene Belastingwet (art. 46 en 47) regelt de vrijwillige vertegenwoordiging en die van niet-ingezetenen.",
          "Voor EU-bedrijven die op het Spaanse vasteland en de Balearen verkopen is aanstelling niet verplicht. Een vrijwillige vertegenwoordiger die de elektronische berichten ontvangt kan wel verstandig zijn: in Spanje gaan termijnen ook lopen als niemand het bericht opent.",
        ],
      },
      {
        h2: "Wat hij wel en niet doet",
        body: [
          "De vertegenwoordiger handelt bij de Agencia Tributaria binnen het mandaat: hij ontvangt berichten, dient de toevertrouwde aangiften in en beantwoordt verzoeken. Hij neemt niet automatisch de volledige fiscale verantwoordelijkheid van uw bedrijf over; u blijft de belastingplichtige. Daarom bekijken wij vóór aanvaarding uw bedrijfsmodel en openstaande verplichtingen.",
        ],
      },
    ],
    scope: [
      "Analyse: verplichting, uitzonderingen en bijzondere regelingen",
      "Volmachten en aanwijzing van de vertegenwoordiger in formulier 036",
      "Ontvangst van berichten en kalender",
      "Toevertrouwde periodieke aangiften",
      "Beantwoording van verzoeken van de Agencia Tributaria",
    ],
    documents: [
      "Oprichtingsakte en uittreksel uit het handelsregister, zo nodig met apostille",
      "Fiscaal document uit het land van vestiging",
      "Notariële volmacht voor de vertegenwoordiger",
      "Beschrijving van de activiteiten in Spanje",
    ],
    process: [
      { title: "Beoordeling", text: "Verplichting, activiteiten en risico's." },
      { title: "Offerte en mandaat", text: "Afbakening, looptijd, voorschotten en beëindiging." },
      { title: "Volmachten en registratie", text: "Aanwijzing bij de Agencia Tributaria." },
      { title: "Beheer", text: "Berichten en afgesproken aangiften." },
    ],
    modalities: [
      { name: "Opstart", text: "Wij controleren of de vertegenwoordiging verplicht of vrijwillig is, stellen de volmachten op en dienen de aanwijzing in." },
      { name: "Jaarlijkse fiscale vertegenwoordiging", text: "Wij ontvangen berichten en handelen bij de Agencia Tributaria binnen het mandaat." },
      { name: "Aangiften en doorlopend beheer", text: "Periodieke aangiften, verzoeken en wijzigingen, als u die aan ons toevertrouwt." },
      { name: "Internationaal fiscaal advies", text: "Analyse van uw grensoverschrijdende activiteiten, zo nodig met gespecialiseerde fiscalisten." },
    ],
    outcomes: [
      "Vertegenwoordiger geregistreerd bij de Agencia Tributaria",
      "Berichten ontvangen, uitgelegd en op tijd afgehandeld",
      "Kalender van de toevertrouwde aangiften",
      "Schriftelijk mandaat met afbakening, looptijd en beëindiging",
    ],
    notThis:
      "Een fiscaal vertegenwoordiger is geen IOSS-tussenpersoon, douanevertegenwoordiger of importeur: die rollen nemen wij voorlopig niet op ons. Gewone vertegenwoordiging betekent niet dat de vertegenwoordiger al uw fiscale aansprakelijkheid overneemt.",
    provider,
    faqs: [
      {
        q: "Ons bedrijf is Nederlands. Moeten wij een fiscaal vertegenwoordiger aanstellen?",
        a: "Meestal niet. U kunt zich rechtstreeks registreren. Een vrijwillige vertegenwoordiger is handig als u iemand in Spanje wilt die berichten ontvangt en afhandelt.",
      },
      {
        q: "Zijn fiscaal vertegenwoordiger en EPR-vertegenwoordiger hetzelfde?",
        a: "Nee. De eerste is fiscaal; de tweede gaat over verpakkingen en producentenverantwoordelijkheid. Wij kunnen beide op ons nemen, met aparte mandaten.",
      },
      {
        q: "Vragen jullie een zekerheid?",
        a: "Dat hangt van het geval af. In de offerte staat of er voorschotten voor belastingen of leges nodig zijn, apart van het honorarium.",
      },
    ],
    sources: [
      { label: "Wet 37/1992 op de btw, art. 164 (BOE)", url: SRC.liva },
      { label: "Wet 58/2003, Algemene Belastingwet, art. 46–47 (BOE)", url: SRC.lgt },
      { label: "Agencia Tributaria, niet-ingezetenen", url: SRC.aeatNonResident },
    ],
    esPath: "/servicios/representacion-fiscal/",
    related: ["vat", "amazon", "lawyer"],
    esTools: ["evaluador-fiscalidad-internacional"],
    quote: { service: "rep", need: "fiscal-rep" },
    review: pendingIntl("Uitzonderingen Canarische Eilanden/Ceuta/Melilla en VK/Noord-Ierland controleren. Nederlandse taalcontrole."),
  },
  {
    key: "lawyer",
    locale: "nl",
    slug: "advocaat-e-commerce-spanje",
    navLabel: "Advocaat e-commerce in Spanje",
    keyword: "advocaat e-commerce Spanje / advocaat in Spanje voor bedrijven",
    metaTitle: "Advocaat e-commerce in Spanje, Nederlandstalige begeleiding",
    metaDescription:
      "Spaans advocatenkantoor voor buitenlandse webwinkels in Spanje: voorwaarden, consumentenrecht, privacy, contracten en geschillen. In het Nederlands.",
    eyebrow: "Spanje · Juridische diensten",
    h1: "Advocaten e-commerce in Spanje voor bedrijven die vanuit het buitenland verkopen",
    intro:
      "Verkopen aan Spaanse consumenten betekent Spaans consumentenrecht toepassen, ook als uw webwinkel in Nederland of België staat. Wij controleren voorwaarden, verplichte informatie en contracten, en staan u bij tegenover marketplaces, klanten en Spaanse instanties, in het Nederlands.",
    highlights: [
      "Algemene voorwaarden en precontractuele informatie",
      "Gegevensbescherming en cookies voor de Spaanse markt",
      "Distributie-, logistiek- en agentuurovereenkomsten",
      "Opschortingen, ingehouden betalingen en klachten",
    ],
    forWhom: [
      "Nederlandse en Belgische webwinkels met Spaanse klanten",
      "Merken die Spanje betreden via distributeurs of marketplaces",
      "Verkopers met een concreet probleem: geblokkeerd account, klacht, inspectie",
    ],
    sections: [
      {
        h2: "Wat wij controleren",
        body: [
          "De Spaanse consumentenwet, de wet op de diensten van de informatiemaatschappij, de AVG en de regels voor platforms. Wij passen uw teksten aan Spanje aan zonder alles opnieuw te schrijven.",
        ],
        bullets: ["Herroeping, wettelijke garantie en levering", "Juridische kennisgeving, privacy en cookies", "Relatie met Amazon en andere marketplaces (P2B-verordening)"],
      },
      {
        h2: "Als er een probleem is",
        body: [
          "Geblokkeerd account, ingehouden betalingen, een verzoek van een consumentenautoriteit of een klacht van een klant: wij analyseren de zaak, zetten de opties op een rij en vertegenwoordigen u zo nodig bij Spaanse instanties en rechtbanken.",
        ],
      },
    ],
    scope: [
      "Juridische controle van de webwinkel voor Spanje",
      "Verkoopvoorwaarden en verplichte teksten",
      "Contracten met distributeurs, agenten en logistieke partners",
      "Bijstand bij geschillen met marketplaces en klanten",
      "Verdediging bij Spaanse instanties en rechtbanken",
    ],
    documents: ["URL van de webwinkel en huidige teksten", "Lopende contracten", "Ontvangen berichten, als er een probleem is"],
    process: [
      { title: "Eerste analyse", text: "U beschrijft de zaak of stuurt de link van uw webwinkel." },
      { title: "Offerte", text: "Afbakening en honorarium op papier." },
      { title: "Uitvoering", text: "Controle, teksten of verdedigingsstrategie." },
    ],
    notThis:
      "Wij vervangen uw Nederlandse of Belgische advocaat niet voor het recht van uw eigen land. Wij behandelen het Spaanse recht en stemmen waar nodig af met professionals in andere landen.",
    provider,
    faqs: [
      {
        q: "Kan ik in Spanje dezelfde voorwaarden gebruiken als op mijn Nederlandse site?",
        a: "De Europese basis is gelijk, maar er zijn Spaanse verschillen op het gebied van garanties, taal en informatie. Een specifieke controle is verstandig.",
      },
      {
        q: "Helpen jullie in het Nederlands?",
        a: "Ja. Het kantoor werkt in het Spaans, Engels, Frans, Italiaans, Duits en Nederlands. Stukken voor Spaanse instanties en rechtbanken zijn in het Spaans.",
      },
      {
        q: "Behandelen jullie ook geschillen met Amazon?",
        a: "Ja, vooral opschortingen en ingehouden betalingen. Wij analyseren de servicevoorwaarden en de beschikbare klachtwegen.",
      },
    ],
    sources: [
      { label: "Spaanse consumentenwet, Real Decreto Legislativo 1/2007 (BOE)", url: SRC.trlgdcu },
      { label: "Wet 34/2002 op de diensten van de informatiemaatschappij (BOE)", url: SRC.lssi },
      { label: "Verordening (EU) 2019/1150 (P2B) (EUR-Lex)", url: eurlex(SRC.p2b) },
    ],
    related: ["amazon", "gpsr", "vat"],
    esTools: ["auditoria-juridica-tienda-online"],
    quote: { service: "legal", need: "lawyer" },
    review: pendingIntl("Nederlandse taalcontrole."),
  },
  {
    key: "gpsr",
    locale: "nl",
    slug: "gpsr-conformiteit-spanje",
    navLabel: "GPSR-conformiteit",
    keyword: "GPSR-conformiteit Spanje / EU-verantwoordelijke persoon",
    metaTitle: "GPSR-conformiteit voor verkopen in Spanje en de EU",
    metaDescription:
      "Juridische GPSR-controle van productpagina's, etiketten en documenten, technische afstemming en, na beoordeling, de rol van verantwoordelijke persoon in de EU.",
    eyebrow: "EU · Productveiligheid",
    h1: "GPSR-conformiteit en verantwoordelijke persoon in de EU",
    intro:
      "Sinds 13 december 2024 vraagt Verordening (EU) 2023/988 dat elk online aanbod de fabrikant vermeldt en, als die buiten de EU zit, een verantwoordelijke marktdeelnemer in de Unie. Wij controleren productpagina's en etiketten, stemmen de documentatie af en kunnen na een individuele beoordeling de rol van verantwoordelijke persoon op ons nemen.",
    highlights: [
      "Juridische controle van productpagina's, etiketten en veiligheidsinformatie",
      "Onderscheid tussen fabrikant, importeur en gemachtigde",
      "Afstemming met technische partners waar nodig",
      "Verantwoordelijke persoon in de EU alleen na beoordeling",
    ],
    forWhom: [
      "Merken van buiten de EU die op Amazon.es en Europese marketplaces verkopen",
      "Bedrijven die importeren en onder eigen merk verkopen",
      "Verkopers aan wie de marketplace de gegevens van de verantwoordelijke marktdeelnemer vraagt",
    ],
    sections: [
      {
        h2: "Wie de verantwoordelijke marktdeelnemer is",
        body: [
          "Artikel 4 van Verordening (EU) 2019/1020 en artikel 16 van de GPSR vereisen een in de EU gevestigde marktdeelnemer voor producten op de markt: de fabrikant, de importeur, een gemachtigde met schriftelijk mandaat of, bij gebrek daaraan, een fulfilmentdienstverlener. Naam en contactgegevens moeten op het product of de verpakking staan.",
        ],
      },
      {
        h2: "Wat de online productpagina moet tonen",
        body: ["Artikel 19 van de GPSR vraagt dat het online aanbod duidelijk vermeldt:"],
        bullets: [
          "Naam en contactgegevens van de fabrikant",
          "Gegevens van de verantwoordelijke persoon in de EU als de fabrikant buiten de EU zit",
          "Informatie om het product te identificeren, met afbeelding",
          "Waarschuwingen en veiligheidsinformatie in de taal van het land",
        ],
      },
      {
        h2: "Wanneer wij de rol aanvaarden",
        body: [
          "Pas na controle van de technische documentatie, risicoanalyse, verifieerbare fabrikant, procedures voor incidenten en terugroepacties en verzekeringsdekking. Onze naam mag niet op etiketten of aanbiedingen staan vóór ondertekening van het mandaat. Speelgoed, elektrische producten, batterijen, machines, cosmetica en medische producten vergen een sectorstudie en kunnen worden geweigerd.",
        ],
      },
    ],
    scope: [
      "Controle van productpagina's en etiketten",
      "Overzicht van de rollen in de toeleveringsketen",
      "Lijst van ontbrekende technische documentatie",
      "Afstemming met externe laboratoria of ingenieurs, als dat nodig is",
      "Rol van verantwoordelijke persoon, na beoordeling en mandaat",
    ],
    documents: ["Overzicht van producten en categorieën", "Gegevens van de fabrikant en beschikbare technische documentatie", "Etiketten, handleidingen en afbeeldingen van de productpagina's"],
    process: [
      { title: "Eerste beoordeling", text: "Producten, rollen en markten." },
      { title: "Documentcontrole", text: "Wat er is en wat ontbreekt." },
      { title: "Plan en offerte", text: "Advies, afstemming en eventuele vertegenwoordiging." },
      { title: "Mandaat, als het wordt aanvaard", text: "Alleen na individuele beoordeling." },
    ],
    modalities: [
      { name: "Juridische GPSR-controle", text: "Productpagina's, etiketten en veiligheidsinformatie getoetst aan Verordening (EU) 2023/988." },
      { name: "Afstemming van de naleving", text: "Documentcontrole, verbeterplan en afstemming met technische partners als een product tests of sectorkennis vraagt." },
      { name: "Verantwoordelijke persoon in de EU", text: "Alleen na individuele beoordeling van documentatie, risico, capaciteit en verzekering. Naam en adres op producten pas na ondertekening van het mandaat." },
    ],
    outcomes: [
      "Overzicht van wat elke productpagina en elk etiket moet vermelden",
      "Plan van ontbrekende documenten per product",
      "Duidelijke rollen: fabrikant, importeur, gemachtigde",
      "Aanspreekpunt voor instanties en marketplaces, als wij de rol aanvaarden",
    ],
    notThis:
      "Wij zijn een advocatenkantoor, geen ingenieursbureau, testlaboratorium of certificatie-instelling. Wij verlenen geen CE-markering en geven geen conformiteitsgarantie.",
    provider,
    faqs: [
      {
        q: "Vervangt de GPSR de CE-markering?",
        a: "Nee. De GPSR is het algemene vangnet. Heeft uw product sectorale wetgeving, dan blijft die gelden.",
      },
      {
        q: "Mag ik jullie naam al als verantwoordelijke persoon vermelden?",
        a: "Nee. Pas na de beoordeling en ondertekening van het mandaat. Daarvoor staan wij het gebruik van onze naam of ons adres niet toe.",
      },
      {
        q: "Voeren jullie laboratoriumtests uit?",
        a: "Nee. Heeft een product die nodig, dan stemmen wij af met een extern laboratorium of technicus die in de offerte staat.",
      },
    ],
    sources: [
      { label: "Verordening (EU) 2023/988 inzake algemene productveiligheid (EUR-Lex)", url: eurlex(SRC.gpsr) },
      { label: "Verordening (EU) 2019/1020 betreffende markttoezicht (EUR-Lex)", url: eurlex(SRC.surveillance) },
      { label: "Safety Gate, EU-waarschuwingen voor gevaarlijke producten", url: SRC.safetyGate },
    ],
    esPath: "/servicios/gpsr-seguridad-productos/",
    related: ["epr-rep", "amazon", "lawyer"],
    esTools: ["evaluador-gpsr"],
    quote: { service: "gpsr", need: "gpsr" },
    review: pendingIntl("Art. 3.9, 10, 16 en 19 GPSR controleren. Technische, verzekerings- en Nederlandse taalcontrole."),
  },
  {
    key: "amazon",
    locale: "nl",
    slug: "verkopen-op-amazon-spanje",
    navLabel: "Verkopen op Amazon Spanje",
    keyword: "verkopen op Amazon Spanje",
    metaTitle: "Verkopen op Amazon Spanje: btw, EPR en juridische plichten",
    metaDescription:
      "Wat een Nederlandse of Belgische verkoper nodig heeft voor Amazon.es: btw bij FBA, EFN of Pan-Europees, verpakkingsregistratie, GPSR en juridische voorwaarden.",
    eyebrow: "Spanje · Amazon.es",
    h1: "Verkopen op Amazon Spanje zonder fiscale of juridische verrassingen",
    intro:
      "De Spaanse marketplace aanzetten in Seller Central is eenvoudig. Het lastige komt daarna: btw als uw voorraad in een Spaans magazijn belandt, een registratienummer voor verpakkingen, GPSR-gegevens op de productpagina's en voorwaarden volgens Spaans recht. Wij helpen u alles te regelen voordat Amazon uw aanbod blokkeert.",
    highlights: ["Btw-positie bij FBA, EFN of Pan-Europees", "Registratie verpakkingen en EPR-vertegenwoordiging", "GPSR-gegevens en verantwoordelijke marktdeelnemer", "Opschortingen en ingehouden betalingen"],
    forWhom: [
      "Nederlandse en Belgische verkopers die Amazon.es activeren",
      "Merken die het Pan-Europese programma overwegen",
      "Verkopers met een geblokkeerd aanbod of een documentverzoek",
    ],
    sections: [
      {
        h2: "De logistiek bepaalt de btw",
        body: [
          "Met het Europese Fulfilmentnetwerk (EFN) vertrekt de voorraad uit uw eigen land: meestal volstaat OSS. Met Pan-Europees of voorraad in Spanje heeft u een Spaans btw-nummer nodig. Wij controleren uw instellingen voordat u ze activeert.",
        ],
      },
      {
        h2: "Wat Amazon vraagt en wat de wet vraagt",
        body: ["Amazon controleert sommige nummers, maar de verplichting ligt bij de verkoper. Wij vertellen u wat de Spaanse wet vraagt, niet alleen wat nodig is om een platformcontrole te halen."],
        bullets: ["Spaans btw-nummer bij voorraad in Spanje", "Inschrijving in het verpakkingsregister", "Gegevens van fabrikant en verantwoordelijke persoon in de EU"],
      },
    ],
    scope: [
      "Fiscale en regelgevende diagnose voor Amazon.es",
      "Spaans btw-nummer en aangiften",
      "Verpakkingen en EPR-vertegenwoordiging",
      "GPSR-controle van productpagina's",
      "Juridische bijstand bij opschortingen en inhoudingen",
    ],
    documents: ["Rapporten uit Seller Central (verkopen en magazijnen)", "Productoverzicht", "Berichten van Amazon, als die er zijn"],
    process: [
      { title: "Diagnose", text: "Logistieke instellingen en assortiment." },
      { title: "Plan", text: "Wat nodig is en in welke volgorde." },
      { title: "Offerte", text: "Per dienst, met externe kosten apart." },
      { title: "Uitvoering", text: "Registraties en doorlopende ondersteuning." },
    ],
    notThis: "Wij beheren geen advertentiecampagnes, logistiek of transport. Wij zorgen voor de fiscale, regelgevende en juridische kant van verkopen op Amazon.es.",
    provider,
    faqs: [
      {
        q: "Kan ik zonder Spaans btw-nummer in Spanje verkopen als ik alleen FBA in Nederland gebruik?",
        a: "Vaak wel, via OSS, zolang de voorraad niet in Spanje wordt opgeslagen. Dat moet worden gecontroleerd aan de hand van uw instellingen in Seller Central.",
      },
      {
        q: "Amazon vraagt een Spaans registratienummer voor verpakkingen. Wat nu?",
        a: "Wij controleren of u de producent bent en regelen zo ja de inschrijving en vertegenwoordiging. Is een ander de producent, dan leggen wij dat vast.",
      },
      {
        q: "Mijn account is opgeschort. Kunnen jullie helpen?",
        a: "Wij analyseren de oorzaak, de servicevoorwaarden en de klachtwegen. Wij beloven geen heractivering, maar zetten de opties helder op een rij.",
      },
    ],
    sources: [
      { label: "Amazon Seller Central Europa", url: SRC.amazonEs },
      { label: "Wet 37/1992 op de btw (BOE)", url: SRC.liva },
      { label: "Verordening (EU) 2019/1150 (P2B) (EUR-Lex)", url: eurlex(SRC.p2b) },
    ],
    related: ["vat", "packaging", "gpsr"],
    esTools: ["evaluador-amazon-fba"],
    quote: { service: "marketplace", need: "amazon" },
    review: pendingIntl("Actuele voorwaarden EFN/Pan-Europees controleren. Nederlandse taalcontrole."),
  },
];
