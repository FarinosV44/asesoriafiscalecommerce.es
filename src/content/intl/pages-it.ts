import { SRC, pendingIntl, type IntlPageInput } from "./types";

/**
 * Pagine in italiano (#64). Adattate al venditore italiano (CONAI, Agenzia delle Entrate, partita IVA),
 * non tradotte dall'inglese. Parole chiave verificate con DinoRANK (docs/SEO.md). Revisione linguistica umana pendente.
 */
const provider =
  "PRAETORIA SL (Praetoria Abogados, El Puig de Santa María, Valencia) presta direttamente la rappresentanza autorizzata EPR e la rappresentanza fiscale, dopo aver verificato i requisiti del suo caso e firmato un mandato scritto. Per la sicurezza dei prodotti (GPSR) offriamo consulenza diretta e assumiamo il ruolo di persona responsabile solo dopo una valutazione individuale, con partner tecnici specializzati quando il prodotto lo richiede. L'avvocato responsabile è iscritto all'Ordine degli Avvocati di Valencia (ICAV n. 13981).";

const eurlex = (url: string) => url.replace("/EN/", "/IT/");

export const pagesIt: IntlPageInput[] = [
  {
    key: "epr-rep",
    locale: "it",
    slug: "rappresentante-autorizzato-epr-spagna",
    navLabel: "Rappresentante autorizzato EPR",
    keyword: "rappresentante autorizzato EPR imballaggi Spagna",
    metaTitle: "Rappresentante autorizzato EPR in Spagna per aziende italiane",
    metaDescription:
      "Vende prodotti imballati a clienti spagnoli dall'estero? Le diciamo se serve un rappresentante autorizzato EPR e gestiamo mandato, registro e dichiarazioni.",
    eyebrow: "Spagna · Responsabilità estesa del produttore",
    h1: "Il suo rappresentante autorizzato per gli imballaggi in Spagna",
    intro:
      "Se spedisce prodotti imballati direttamente a consumatori spagnoli senza una società in Spagna, per la normativa spagnola il produttore è lei. In Italia lo risolve con CONAI; in Spagna servono iscrizione al registro, dichiarazioni annuali e, oggi, un rappresentante autorizzato con sede nel paese. Possiamo esserlo noi, con un unico interlocutore per tutto.",
    highlights: [
      "Verifica se in Spagna il produttore è lei o il suo distributore",
      "Mandato scritto di rappresentanza, con perimetro chiaro",
      "Iscrizione al Registro dei produttori, sezione imballaggi",
      "Coordinamento con il sistema collettivo (SCRAP) e dichiarazioni",
    ],
    forWhom: [
      "E-commerce italiani che spediscono direttamente a clienti finali in Spagna",
      "Marchi extra UE che vendono su Amazon.es o sul proprio sito",
      "Venditori a cui Amazon o un'altra piattaforma chiede il numero di registrazione spagnolo",
    ],
    sections: [
      {
        h2: "Quando la Spagna richiede un rappresentante autorizzato",
        body: [
          "Il Regio Decreto 1055/2022 considera produttore chi immette per primo sul mercato spagnolo prodotti imballati, compreso chi vende a distanza dall'estero a utenti finali in Spagna. Il Regolamento (UE) 2025/40, applicabile dal 12 agosto 2026, impone a questi produttori di designare con mandato scritto un rappresentante autorizzato per la responsabilità estesa in ciascuno Stato membro in cui non sono stabiliti (articolo 45).",
          "La nota interpretativa del Ministero spagnolo di luglio 2026 lo conferma: un fabbricante stabilito all'estero che vende direttamente a utenti finali in Spagna deve designarlo. Se invece vende a un importatore o distributore spagnolo, di solito il produttore è quest'ultimo. Una succursale non basta; una società controllata spagnola evita la designazione.",
        ],
      },
      {
        h2: "Cosa cambia rispetto all'Italia",
        body: [
          "Il contributo ambientale CONAI copre gli imballaggi immessi in Italia, non quelli venduti in Spagna. In Spagna lei deve essere iscritto alla sezione imballaggi del Registro dei produttori del Ministero per la Transizione ecologica, aderire a un sistema collettivo per gli imballaggi domestici e dichiarare ogni anno le quantità per materiale.",
          "Il rappresentante deve avere un codice fiscale spagnolo e agisce con certificato digitale di rappresentante o tramite il registro elettronico delle procure. All'inizio di dicembre 2026 il Consiglio e il Parlamento europeo hanno raggiunto un accordo provvisorio per sospendere l'obbligo del rappresentante autorizzato per i produttori che immettono meno di una tonnellata di imballaggi all'anno in uno Stato membro. Mancano l'adozione formale e la pubblicazione: oggi non è diritto applicabile.",
        ],
      },
      {
        h2: "Non solo imballaggi",
        body: [
          "Apparecchiature elettriche ed elettroniche, pile e batterie e, sempre più, tessili hanno registri propri in Spagna. Le indichiamo quali flussi riguardano il suo catalogo, senza estendere automaticamente il servizio a categorie che non ha chiesto.",
        ],
      },
    ],
    scope: [
      "Analisi della qualifica di produttore per canale (sito, Amazon, B2B)",
      "Preparazione della rappresentanza: codice fiscale spagnolo e procura elettronica",
      "Iscrizione al Registro dei produttori, sezione imballaggi",
      "Coordinamento dell'adesione allo SCRAP più adatto",
      "Dichiarazione annuale degli imballaggi per materiale",
      "Gestione di comunicazioni e richieste del Ministero",
    ],
    documents: [
      "Visura camerale e partita IVA italiana",
      "Elenco dei prodotti e dei materiali di imballaggio, con pesi indicativi",
      "Canali di vendita e unità stimate spedite in Spagna",
      "Procura del firmatario",
    ],
    process: [
      { title: "Ci racconti come vende", text: "Modulo breve: paese, prodotti, imballaggi, canali e situazione attuale." },
      { title: "Valutazione", text: "Confermiamo se il produttore è lei e quali obblighi si applicano." },
      { title: "Preventivo e mandato", text: "Perimetro, consegne, dati che lei fornisce e durata, per iscritto." },
      { title: "Iscrizione e calendario", text: "Registriamo, coordiniamo lo SCRAP e teniamo le scadenze." },
    ],
    modalities: [
      { name: "Iscrizione e avvio", text: "Verifica della qualifica di produttore, preparazione della rappresentanza e iscrizione al registro spagnolo." },
      { name: "Rappresentanza annuale", text: "Agiamo come suo rappresentante autorizzato in Spagna: comunicazioni, richieste, promemoria e rinnovi, nei limiti del mandato." },
      { name: "Dichiarazioni", text: "Dichiarazione annuale degli imballaggi immessi in Spagna o dichiarazione semplificata se i volumi lo consentono." },
      { name: "Pacchetto annuale completo", text: "Avvio, mandato, coordinamento SCRAP e dichiarazione annuale, con un solo interlocutore." },
    ],
    outcomes: [
      "Numero di iscrizione spagnolo da comunicare ad Amazon, piattaforme e clienti",
      "Mandato scritto con ciò che facciamo e i dati che lei fornisce",
      "Adesione allo SCRAP coordinata, con contributi indicati a parte",
      "Calendario di dichiarazioni e rinnovi",
      "Un solo interlocutore per le comunicazioni delle autorità spagnole",
    ],
    notThis:
      "Il rappresentante autorizzato EPR non è il rappresentante fiscale ai fini IVA né l'operatore economico responsabile richiesto dal GPSR. Sono ruoli distinti, con norme proprie. Non raccogliamo né gestiamo rifiuti: lo fa il sistema collettivo.",
    provider,
    faqs: [
      {
        q: "Pago già il contributo CONAI. Copre anche la Spagna?",
        a: "No. CONAI copre gli imballaggi immessi sul mercato italiano. Per quelli che arrivano a consumatori spagnoli servono iscrizione e adesione a un sistema in Spagna.",
      },
      {
        q: "Amazon può occuparsi dell'EPR spagnolo al posto mio?",
        a: "Amazon deve verificare che il produttore sia iscritto, ma l'obbligo resta suo. Se vende anche dal proprio sito, nessun altro dichiara quegli imballaggi.",
      },
      {
        q: "Il rappresentante si assume tutta la mia responsabilità?",
        a: "No. Agisce in suo nome per gli adempimenti indicati nel mandato, ma la correttezza dei dati resta sua. Il mandato stabilisce chi fa cosa e cosa succede se i dati cambiano.",
      },
    ],
    sources: [
      { label: "Real Decreto 1055/2022 sugli imballaggi (BOE, in spagnolo)", url: SRC.rd1055 },
      { label: "Regolamento (UE) 2025/40 sugli imballaggi e i rifiuti di imballaggio (EUR-Lex)", url: eurlex(SRC.ppwr) },
      { label: "Registro dei produttori, sezione imballaggi (MITECO, in spagnolo)", url: SRC.miteco },
      { label: "Ministero federale tedesco dell'Ambiente (BMUKN), sospensione della regola sul rappresentante autorizzato (04/12/2026, in tedesco)", url: "https://www.bundesumweltministerium.de/ME12010" },
      {
        label: "Packaging Europe, accordo provvisorio sul rappresentante autorizzato del PPWR (02/12/2026, in inglese)",
        url: "https://www.packagingeurope.com/eu-council-and-parliament-simplify-ppwrs-authorized-representative-rules/",
      },
    ],
    esPath: "/servicios/representante-autorizado-epr/",
    related: ["packaging", "gpsr", "amazon"],
    esTools: ["evaluador-epr-envases"],
    quote: { service: "epr", need: "epr-rep" },
    review: { ...pendingIntl("Verificare art. 17.2 RD 1055/2022, artt. 44–45 Reg. 2025/40 e nota MITECO 27/07/2026. Revisione linguistica italiana."), updatedAt: "2026-12-08" },
  },
  {
    key: "packaging",
    locale: "it",
    slug: "registrazione-imballaggi-spagna",
    navLabel: "Registrazione imballaggi",
    keyword: "registrazione imballaggi Spagna",
    metaTitle: "Registrazione imballaggi in Spagna per venditori italiani",
    metaDescription:
      "Iscrizione al Registro spagnolo dei produttori (sezione imballaggi), adesione a uno SCRAP e dichiarazioni annuali per aziende che vendono in Spagna dall'estero.",
    eyebrow: "Spagna · Imballaggi",
    h1: "Registrazione degli imballaggi in Spagna per chi vende dall'estero",
    intro:
      "Ogni pacco che arriva a un cliente spagnolo è un imballaggio immesso sul mercato spagnolo. La registrazione, l'adesione a un sistema collettivo e la dichiarazione annuale sono tre passi distinti, e i marketplace chiedono sempre più spesso la prova. La aiutiamo a fare tutti e tre.",
    highlights: [
      "Iscrizione al Registro dei produttori, sezione imballaggi",
      "Scelta e adesione al sistema collettivo (SCRAP)",
      "Dichiarazione annuale per materiale",
      "Verifica di etichettatura e imposta sulla plastica",
    ],
    forWhom: [
      "Negozi online italiani con clienti in Spagna",
      "Venditori Amazon con spedizioni verso Amazon.es",
      "Produttori che iniziano a vendere direttamente a consumatori spagnoli",
    ],
    sections: [
      {
        h2: "Tre passi, non uno",
        body: [
          "L'iscrizione al registro la identifica come produttore. L'adesione a uno SCRAP finanzia la raccolta degli imballaggi domestici. La dichiarazione annuale comunica quantità e materiali. Saltarne uno lascia scoperta l'impresa anche se ha un numero di registro.",
        ],
        bullets: [
          "Iscrizione tramite la sede elettronica del Ministero",
          "Adesione allo SCRAP per gli imballaggi che finiscono nelle famiglie",
          "Dichiarazione semplificata possibile sotto determinate soglie",
        ],
      },
      {
        h2: "Se il produttore è all'estero",
        body: [
          "Chi vende direttamente a consumatori spagnoli dall'estero deve normalmente agire tramite un rappresentante autorizzato con sede in Spagna. In quel caso registrazione e rappresentanza vanno insieme: lo vede nella pagina sul rappresentante autorizzato EPR.",
        ],
      },
      {
        h2: "Imposta sugli imballaggi di plastica",
        body: [
          "La Spagna applica un'imposta speciale sugli imballaggi di plastica non riutilizzabili (Legge 7/2022). Non coincide con l'EPR e ha regole proprie per gli acquisti intracomunitari: verifichiamo se la riguarda.",
        ],
      },
    ],
    scope: [
      "Analisi di prodotti, imballaggi e flussi verso la Spagna",
      "Iscrizione nella sezione imballaggi del registro",
      "Coordinamento dell'adesione allo SCRAP",
      "Dichiarazione annuale per materiale",
      "Verifica di etichette e imposta sulla plastica",
    ],
    documents: [
      "Dati societari e partita IVA",
      "Elenco imballaggi per materiale e peso",
      "Volumi di vendita stimati in Spagna",
    ],
    process: [
      { title: "Raccolta dati", text: "Prodotti, imballaggi e canali." },
      { title: "Valutazione", text: "Chi è il produttore e quali passi servono." },
      { title: "Preventivo scritto", text: "Con onorari separati dai contributi dello SCRAP." },
      { title: "Iscrizione e dichiarazioni", text: "Registriamo e teniamo il calendario." },
    ],
    modalities: [
      { name: "Iscrizione", text: "Verifica della qualifica di produttore e iscrizione al registro spagnolo." },
      { name: "Iscrizione e SCRAP", text: "Iscrizione più coordinamento dell'adesione a un sistema collettivo per gli imballaggi domestici." },
      { name: "Dichiarazioni continuative", text: "Dichiarazione annuale e aggiornamenti quando cambiano prodotti, materiali o canali." },
    ],
    outcomes: [
      "Numero di registro da mostrare ai marketplace",
      "Quadro chiaro di quali imballaggi contano e chi li dichiara",
      "Adesione allo SCRAP coordinata",
      "Promemoria prima di ogni scadenza",
    ],
    notThis:
      "La registrazione degli imballaggi non equivale all'adempimento completo né a una rappresentanza: se il produttore è all'estero serve anche il rappresentante autorizzato. Non gestiamo la raccolta dei rifiuti.",
    provider,
    faqs: [
      {
        q: "Esiste una soglia minima di vendite?",
        a: "Per l'iscrizione no. Alcune modalità di dichiarazione dipendono dai volumi, come la dichiarazione semplificata.",
      },
      {
        q: "Vendo solo a imprese spagnole. Devo registrarmi?",
        a: "Dipende da chi immette per primo il prodotto sul mercato spagnolo. Spesso è il cliente importatore. Lo verifichiamo con i suoi flussi.",
      },
      {
        q: "Quanto costano i contributi?",
        a: "Li stabilisce ciascun sistema collettivo in base a materiali e peso. Nel preventivo li indichiamo separati dai nostri onorari.",
      },
    ],
    sources: [
      { label: "Real Decreto 1055/2022 sugli imballaggi (BOE, in spagnolo)", url: SRC.rd1055 },
      { label: "Legge 7/2022 sui rifiuti e l'imposta sulla plastica (BOE, in spagnolo)", url: SRC.ley7 },
      { label: "Registro dei produttori, sezione imballaggi (MITECO)", url: SRC.miteco },
    ],
    related: ["epr-rep", "vat", "amazon"],
    esTools: ["evaluador-epr-envases"],
    quote: { service: "epr", need: "packaging" },
    review: pendingIntl("Verificare soglie della dichiarazione semplificata (15 t RD / 10 t Reg.). Revisione linguistica italiana."),
  },
  {
    key: "vat",
    locale: "it",
    slug: "partita-iva-spagnola",
    navLabel: "Partita IVA spagnola",
    keyword: "partita IVA spagnola / partita IVA Spagna / partita IVA in Spagna",
    metaTitle: "Partita IVA spagnola per aziende italiane: guida",
    metaDescription:
      "Come aprire la partita IVA in Spagna per un'azienda italiana: quando serve il numero IVA spagnolo e quando basta l'OSS; NIF, modello 036, ROI e VIES.",
    eyebrow: "Spagna · IVA",
    h1: "Partita IVA spagnola: quando serve e come aprirla in Spagna",
    intro:
      "Non sempre serve. Se un'azienda italiana vende a privati spagnoli spedendo dall'Italia, di solito basta lo sportello OSS, che si usa con l'Agenzia delle Entrate. La partita IVA in Spagna, cioè il numero IVA spagnolo (NIF-IVA), serve quando c'è merce in un magazzino spagnolo, si fanno vendite locali o si importa a proprio nome. Le diciamo in quale caso si trova e, se serve, ci occupiamo noi della registrazione.",
    highlights: [
      "Analisi dell'obbligo di registrazione in Spagna",
      "NIF spagnolo (per le società estere inizia con N) e modello 036",
      "Iscrizione al ROI per un numero valido nel VIES",
      "Dichiarazioni periodiche e riepilogo annuale",
    ],
    forWhom: [
      "Venditori con stock in Spagna, anche nei magazzini Amazon",
      "Aziende che importano merce in Spagna a proprio nome",
      "Imprese che effettuano vendite locali in Spagna senza inversione contabile",
    ],
    sections: [
      {
        h2: "OSS o partita IVA spagnola?",
        body: [
          "L'OSS copre le vendite a distanza intracomunitarie a consumatori finali. Fino a 10.000 euro l'anno di vendite a distanza verso tutta l'UE si applica l'IVA italiana; oltre questa soglia l'IVA spagnola si dichiara tramite l'OSS. Lo sportello non copre le vendite da un magazzino situato in Spagna, né le importazioni, né i trasferimenti della propria merce verso la Spagna. In questi casi serve un numero IVA spagnolo, anche se in Italia è già registrato all'OSS.",
        ],
        bullets: [
          "Spedizioni dall'Italia a privati spagnoli: di norma OSS",
          "Stock in Spagna (Amazon FBA, Pan-europeo): partita IVA spagnola",
          "Importazioni sdoganate in Spagna a suo nome: partita IVA spagnola",
        ],
      },
      {
        h2: "Come aprire la partita IVA in Spagna",
        body: [
          "In Spagna si fa tutto con il modello 036 dell'Agencia Tributaria: serve sia per il codice fiscale sia per l'iscrizione censuale all'IVA e al registro degli operatori intracomunitari (ROI), che dà il numero IVA. I passaggi sono questi:",
        ],
        bullets: [
          "NIF: la società italiana, in quanto entità straniera, riceve un NIF che inizia con la lettera N. Si chiede con il modello 036 allegando atto costitutivo o visura camerale, apostillati o legalizzati e, se richiesto, con traduzione ufficiale in spagnolo.",
          "Se il legale rappresentante non ha un codice fiscale spagnolo, deve chiederlo prima con il modello 030.",
          "ROI e numero IVA: nel modello 036 si spunta la casella 582 e nella 584 si indica la data prevista della prima operazione. Il numero IVA spagnolo è il NIF preceduto da ES e da quel momento compare nel VIES.",
          "Rappresentante fiscale: un'impresa stabilita in Italia, come in qualsiasi altro Stato dell'UE, non ha bisogno di agire tramite un rappresentante per l'IVA spagnola. Molte ne nominano comunque uno in Spagna per ricevere le notifiche elettroniche.",
        ],
      },
      {
        h2: "Tempi: quando chiederla e cosa succede se l'Agencia non risponde",
        body: [
          "L'iscrizione al ROI si chiede prima di iniziare le operazioni. L'Agencia Tributaria ha tre mesi per decidere: se entro quel termine non risponde, l'assegnazione del numero può considerarsi negata. Per questo conviene presentare la domanda con la descrizione precisa delle operazioni previste e con documenti che le provino.",
        ],
      },
      {
        h2: "Dopo la registrazione",
        body: [
          "Arrivano le dichiarazioni periodiche (modello 303), il riepilogo annuale (modello 390) e, con movimenti tra Stati membri, l'elenco riepilogativo (modello 349). Teniamo il calendario e confrontiamo i report del marketplace con quanto dichiarato.",
        ],
      },
    ],
    scope: [
      "Analisi del fatto generatore e delle possibilità OSS",
      "NIF spagnolo e registrazione IVA (modello 036)",
      "Iscrizione al ROI per il VIES",
      "Dichiarazioni trimestrali o mensili e riepiloghi",
      "Riconciliazione con i report IVA di Amazon",
      "Gestione delle notifiche elettroniche",
    ],
    documents: [
      "Visura camerale e statuto, spesso con apostille",
      "Certificato di attribuzione della partita IVA italiana",
      "Documenti d'identità degli amministratori e procura",
      "Descrizione delle operazioni previste in Spagna",
    ],
    process: [
      { title: "Analisi", text: "Verifichiamo se serve davvero un numero IVA spagnolo." },
      { title: "Preventivo", text: "Alta, dichiarazioni e servizio continuativo, separati." },
      { title: "Registrazione", text: "Prepariamo e presentiamo il modello 036." },
      { title: "Calendario", text: "Dichiarazioni e notifiche, mese per mese." },
    ],
    modalities: [
      { name: "NIF e registrazione IVA", text: "Codice fiscale spagnolo per la società e identificazione IVA con il modello 036." },
      { name: "Dichiarazioni periodiche", text: "Dichiarazioni IVA e riepilogo annuale quando ce li affida, riconciliati con i report del marketplace." },
      { name: "Gestione fiscale continuativa", text: "Dichiarazioni, notifiche dell'Agencia Tributaria e variazioni della registrazione, mese per mese." },
    ],
    outcomes: [
      "Numero IVA spagnolo e, se serve, iscrizione al VIES",
      "Calendario delle dichiarazioni adattato alle sue operazioni",
      "Notifiche elettroniche ricevute e spiegate",
      "Un interlocutore davanti all'Agencia Tributaria",
    ],
    notThis:
      "La partita IVA spagnola non è l'iscrizione al registro degli imballaggi né una rappresentanza EPR. Non svolgiamo la funzione di intermediario IOSS, rappresentante doganale o importatore.",
    provider,
    faqs: [
      {
        q: "Come aprire la partita IVA in Spagna per un'azienda italiana?",
        a: "Si chiede il NIF spagnolo (per una società estera inizia con N) con il modello 036 e, con lo stesso modello, l'iscrizione al ROI per ottenere il numero IVA, che è il NIF preceduto da ES. Si allegano atto costitutivo o visura camerale con apostille (o legalizzazione) e, se richiesto, traduzione ufficiale in spagnolo. Prima verifichiamo se il numero spagnolo serve davvero: con spedizioni dall'Italia a privati spagnoli di solito basta l'OSS.",
      },
      {
        q: "Che differenza c'è tra NIF, partita IVA spagnola e NIF-IVA?",
        a: "Il NIF è il codice fiscale spagnolo. Quella che in Italia si chiama partita IVA spagnola è il numero IVA intracomunitario, o NIF-IVA: il NIF preceduto da ES, valido solo se la società è iscritta al ROI. Se il numero non compare nel VIES, di solito manca l'iscrizione.",
      },
      {
        q: "Serve la partita IVA spagnola per vendere in Spagna con l'OSS?",
        a: "Di norma no. Per le vendite a distanza da un magazzino italiano a privati spagnoli si usa l'OSS, con dichiarazione in Italia. Il numero IVA spagnolo serve invece con stock in Spagna, vendite locali o importazioni a proprio nome. Per cessioni a imprese di altri Stati UE dall'Italia si usa il numero IVA italiano.",
      },
      {
        q: "Uso Amazon Pan-europeo. Mi serve la partita IVA spagnola?",
        a: "Se Amazon può immagazzinare la sua merce in Spagna, sì: ogni vendita da quel magazzino è un'operazione interna spagnola.",
      },
      {
        q: "Quanto tempo ci vuole?",
        a: "Dipende dalla documentazione e dai tempi dell'Agencia Tributaria, che per l'iscrizione al ROI ha tre mesi: se non risponde entro quel termine, l'assegnazione del numero può considerarsi negata. Non promettiamo numeri immediati; le indichiamo una stima realistica dopo aver visto i documenti.",
      },
      {
        q: "Come si verifica una partita IVA spagnola?",
        a: "Il numero intracomunitario spagnolo si controlla nel VIES della Commissione europea. Se non risulta, di solito manca l'iscrizione al ROI.",
      },
    ],
    sources: [
      { label: "Legge 37/1992 sull'IVA (BOE, in spagnolo)", url: SRC.liva },
      { label: "Agencia Tributaria, non residenti", url: SRC.aeatNonResident },
      { label: "Sportello unico OSS (Commissione europea)", url: SRC.oss.replace("index_en", "index_it") },
      {
        label: "Agencia Tributaria, guida al modello 036: registro degli operatori intracomunitari (in spagnolo)",
        url: "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/guia-practica-cumplimentacion-modelo-censal-036/capitulo-06-impuesto-sobre-valor-anadido/registros/registro-operadores-intracomunitarios.html",
      },
      {
        label: "Agencia Tributaria, NIF e documentazione delle entità straniere (in spagnolo)",
        url: "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/guia-practica-cumplimentacion-modelo-censal-036/anexos/anexo-01-solicitud-nif-documentacion-aportar/documentacion-solicitud-nif-personas-juridicas-entidades/entidades-extranjeras-sucursales-establecimientos-permanentes-espana.html",
      },
      {
        label: "Agencia Tributaria, identificazione delle imprese non stabilite ai fini IVA (in spagnolo)",
        url: "https://sede.agenciatributaria.gob.es/Sede/no-residentes/iva-empresarios-profesionales-no-establecidos/identificacion-empresarios-no-establecidos.html",
      },
    ],
    related: ["fiscal-rep", "amazon", "packaging"],
    esTools: ["evaluador-fiscalidad-internacional", "calculadora-iva-paises-ue"],
    quote: { service: "vat", need: "vat" },
    review: {
      ...pendingIntl("Revisione fiscale e linguistica italiana. Aggiornato 08/12/2026: NIF con lettera N, modello 030, caselle 582/584, tre mesi per il ROI e rappresentante non obbligatorio per imprese UE letti sul sito dell'Agencia Tributaria. Non verificato: la frase sulle cessioni intracomunitarie con il numero IVA italiano."),
      updatedAt: "2026-12-08",
      sourcesCheckedAt: "2026-12-08",
    },
  },
  {
    key: "fiscal-rep",
    locale: "it",
    slug: "rappresentante-fiscale-spagna",
    navLabel: "Rappresentante fiscale",
    keyword: "rappresentante fiscale Spagna",
    metaTitle: "Rappresentante fiscale in Spagna per aziende estere",
    metaDescription:
      "Rappresentante fiscale in Spagna: quando è obbligatorio, quando è volontario e cosa fa davanti all'Agencia Tributaria. NIF, IVA, notifiche e dichiarazioni.",
    eyebrow: "Spagna · Rappresentanza fiscale",
    h1: "Il suo rappresentante fiscale in Spagna",
    intro:
      "Un'azienda italiana di norma non è obbligata a nominare un rappresentante fiscale in Spagna; una società svizzera, britannica, statunitense o cinese che deve adempiere all'IVA spagnola, quasi sempre sì. In entrambi i casi possiamo essere il suo interlocutore con l'Agencia Tributaria, dopo aver esaminato le sue operazioni.",
    highlights: [
      "Analisi dell'obbligo di nomina",
      "NIF, registrazione IVA e designazione del rappresentante",
      "Ricezione e gestione delle notifiche",
      "Dichiarazioni periodiche se le affida a noi",
    ],
    forWhom: [
      "Aziende extra UE che vendono in Spagna o su Amazon.es",
      "Aziende UE che vogliono un interlocutore in Spagna per le notifiche",
      "Venditori che hanno ricevuto una richiesta dell'Agencia Tributaria",
    ],
    sections: [
      {
        h2: "Obbligatorio o volontario",
        body: [
          "L'articolo 164.Uno.7.º della legge spagnola sull'IVA obbliga i soggetti passivi non stabiliti nell'Unione a nominare un rappresentante, salvo che siano stabiliti in un paese con strumenti di assistenza reciproca analoghi. L'Agencia Tributaria indica oggi solo la Norvegia. La Legge generale tributaria (artt. 46 e 47) disciplina la rappresentanza volontaria e quella dei non residenti.",
          "Per le imprese UE che vendono nella Spagna peninsulare e alle Baleari la nomina non è obbligatoria: può però convenire un rappresentante volontario che riceva le notifiche elettroniche, che in Spagna decorrono anche se nessuno le apre.",
        ],
      },
      {
        h2: "Cosa fa e cosa non fa",
        body: [
          "Il rappresentante agisce davanti all'Agencia Tributaria nei limiti del mandato: riceve le notifiche, presenta le dichiarazioni affidate e risponde alle richieste. Non si assume automaticamente tutta la responsabilità fiscale dell'azienda, che resta il soggetto passivo. Per questo prima di accettare esaminiamo il modello di business e gli adempimenti pendenti.",
        ],
      },
    ],
    scope: [
      "Analisi del caso: obbligo, eccezioni e regimi speciali",
      "Procure e designazione del rappresentante nel modello 036",
      "Ricezione delle notifiche e calendario",
      "Dichiarazioni periodiche affidate",
      "Risposta alle richieste dell'Agencia Tributaria",
    ],
    documents: [
      "Atto costitutivo e certificato di registro, con apostille se necessario",
      "Documento fiscale del paese di origine",
      "Procura notarile al rappresentante",
      "Descrizione delle operazioni in Spagna",
    ],
    process: [
      { title: "Valutazione", text: "Obbligo, operazioni e rischi." },
      { title: "Preventivo e mandato", text: "Perimetro, durata, fondi da anticipare e cessazione." },
      { title: "Procure e registrazione", text: "Designazione davanti all'Agencia Tributaria." },
      { title: "Gestione", text: "Notifiche e dichiarazioni concordate." },
    ],
    modalities: [
      { name: "Avvio", text: "Verifichiamo se la rappresentanza è obbligatoria o volontaria, prepariamo le procure e presentiamo la designazione." },
      { name: "Rappresentanza fiscale annuale", text: "Riceviamo le notifiche e agiamo davanti all'Agencia Tributaria nei limiti del mandato." },
      { name: "Dichiarazioni e gestione continuativa", text: "Dichiarazioni periodiche, richieste e variazioni, quando ce le affida." },
      { name: "Consulenza fiscale internazionale", text: "Analisi delle operazioni tra paesi, con fiscalisti specializzati quando il caso lo richiede." },
    ],
    outcomes: [
      "Rappresentante registrato presso l'Agencia Tributaria",
      "Notifiche ricevute, spiegate e gestite nei termini",
      "Calendario delle dichiarazioni affidate",
      "Mandato scritto con perimetro, durata e cessazione",
    ],
    notThis:
      "Il rappresentante fiscale non è intermediario IOSS, rappresentante doganale né importatore: per ora non assumiamo questi ruoli. La rappresentanza ordinaria non trasferisce al rappresentante tutta la sua responsabilità fiscale.",
    provider,
    faqs: [
      {
        q: "La mia società è italiana. Devo nominare un rappresentante fiscale?",
        a: "Di norma no. Può registrarsi direttamente. Un rappresentante volontario serve se vuole qualcuno in Spagna che riceva e gestisca le notifiche.",
      },
      {
        q: "Rappresentante fiscale e rappresentante autorizzato EPR sono la stessa cosa?",
        a: "No. Il primo è tributario; il secondo riguarda gli imballaggi e la responsabilità estesa del produttore. Possiamo assumere entrambi, con mandati separati.",
      },
      {
        q: "Chiedete una garanzia?",
        a: "Dipende dal caso. Nel preventivo indichiamo se servono fondi anticipati per imposte o tasse, separati dagli onorari.",
      },
    ],
    sources: [
      { label: "Legge 37/1992 sull'IVA, art. 164 (BOE)", url: SRC.liva },
      { label: "Legge 58/2003 generale tributaria, artt. 46–47 (BOE)", url: SRC.lgt },
      { label: "Agencia Tributaria, non residenti", url: SRC.aeatNonResident },
    ],
    esPath: "/servicios/representacion-fiscal/",
    related: ["vat", "amazon", "lawyer"],
    esTools: ["evaluador-fiscalidad-internacional"],
    quote: { service: "rep", need: "fiscal-rep" },
    review: pendingIntl("Verificare eccezioni Canarie/Ceuta/Melilla e Regno Unito e Irlanda del Nord. Revisione linguistica italiana."),
  },
  {
    key: "lawyer",
    locale: "it",
    slug: "avvocato-e-commerce-spagna",
    navLabel: "Avvocato e-commerce in Spagna",
    keyword: "avvocato e-commerce Spagna / avvocato in Spagna per aziende",
    metaTitle: "Avvocato e-commerce in Spagna per aziende italiane",
    metaDescription:
      "Studio legale spagnolo per aziende estere che vendono online in Spagna: condizioni, consumatori, privacy, contratti e controversie. Assistenza in italiano.",
    eyebrow: "Spagna · Servizi legali",
    h1: "Avvocati e-commerce in Spagna per aziende che vendono dall'estero",
    intro:
      "Vendere a consumatori spagnoli significa applicare il diritto spagnolo dei consumatori, anche se il negozio è in Italia. Rivediamo condizioni, informazioni obbligatorie e contratti, e la assistiamo con marketplace, clienti e autorità spagnole, in italiano.",
    highlights: [
      "Condizioni generali e informazioni precontrattuali",
      "Protezione dei dati e cookie per il mercato spagnolo",
      "Contratti di distribuzione, logistica e agenzia",
      "Sospensioni, fondi trattenuti e reclami",
    ],
    forWhom: [
      "Negozi online italiani con clienti spagnoli",
      "Marchi che entrano in Spagna con distributori o marketplace",
      "Venditori con un problema concreto: account sospeso, reclamo, ispezione",
    ],
    sections: [
      {
        h2: "Cosa rivediamo",
        body: [
          "Testo unico spagnolo dei consumatori, legge sui servizi della società dell'informazione, GDPR e norme sulle piattaforme. Adattiamo i suoi testi alla Spagna senza riscrivere tutto da zero.",
        ],
        bullets: [
          "Recesso, garanzia legale e consegna",
          "Avviso legale, privacy e cookie",
          "Rapporti con Amazon e altri marketplace (Regolamento P2B)",
        ],
      },
      {
        h2: "Quando c'è un problema",
        body: [
          "Account sospeso, fondi trattenuti, richiesta di un'autorità di consumo o reclamo di un cliente: analizziamo il caso, le diciamo le opzioni e, se serve, la rappresentiamo davanti ad autorità e tribunali spagnoli.",
        ],
      },
    ],
    scope: [
      "Revisione legale del negozio per la Spagna",
      "Condizioni di vendita e testi obbligatori",
      "Contratti con distributori, agenti e logistici",
      "Assistenza in controversie con marketplace e clienti",
      "Difesa davanti ad autorità e tribunali spagnoli",
    ],
    documents: ["URL del negozio e testi attuali", "Contratti in essere", "Comunicazioni ricevute, se c'è un problema"],
    process: [
      { title: "Prima analisi", text: "Ci descrive il caso o ci manda il link al negozio." },
      { title: "Preventivo", text: "Perimetro e onorari per iscritto." },
      { title: "Lavoro", text: "Revisione, testi o strategia di difesa." },
    ],
    notThis:
      "Non sostituiamo il suo avvocato italiano per il diritto italiano. Ci occupiamo del diritto spagnolo e, dove serve, coordiniamo con professionisti di altri paesi.",
    provider,
    faqs: [
      {
        q: "Posso usare in Spagna le stesse condizioni del mio sito italiano?",
        a: "La base europea è comune, ma ci sono differenze spagnole su garanzie, lingua e informazioni. Conviene una revisione specifica.",
      },
      {
        q: "Mi assistete in italiano?",
        a: "Sì. Lo studio lavora in spagnolo, inglese, francese, italiano, tedesco e olandese. Gli atti davanti ad autorità e tribunali spagnoli sono in spagnolo.",
      },
      {
        q: "Gestite anche controversie con Amazon?",
        a: "Sì, in particolare sospensioni e trattenute. Analizziamo le condizioni del servizio e le vie di reclamo disponibili.",
      },
    ],
    sources: [
      { label: "Testo unico spagnolo per la tutela dei consumatori (BOE)", url: SRC.trlgdcu },
      { label: "Legge 34/2002 sui servizi della società dell'informazione (BOE)", url: SRC.lssi },
      { label: "Regolamento (UE) 2019/1150 (P2B) (EUR-Lex)", url: eurlex(SRC.p2b) },
    ],
    related: ["amazon", "gpsr", "vat"],
    esTools: ["auditoria-juridica-tienda-online"],
    quote: { service: "legal", need: "lawyer" },
    review: pendingIntl("Revisione linguistica italiana."),
  },
  {
    key: "gpsr",
    locale: "it",
    slug: "conformita-gpsr-spagna",
    navLabel: "Conformità GPSR",
    keyword: "conformità GPSR Spagna / persona responsabile UE",
    metaTitle: "Conformità GPSR per vendere in Spagna e nell'UE",
    metaDescription:
      "Revisione legale GPSR di schede ed etichette, coordinamento tecnico e, previa valutazione, ruolo di persona responsabile nell'UE per chi vende in Spagna.",
    eyebrow: "UE · Sicurezza dei prodotti",
    h1: "Conformità GPSR e persona responsabile nell'UE",
    intro:
      "Dal 13 dicembre 2024 il Regolamento (UE) 2023/988 chiede che ogni offerta online indichi il fabbricante e, se è extra UE, un operatore economico responsabile stabilito nell'Unione. Rivediamo schede ed etichette, coordiniamo la documentazione e, dopo una valutazione individuale, possiamo assumere il ruolo di persona responsabile.",
    highlights: [
      "Revisione legale di schede, etichette e informazioni di sicurezza",
      "Distinzione tra fabbricante, importatore e rappresentante autorizzato",
      "Coordinamento con partner tecnici quando serve",
      "Persona responsabile nell'UE solo previa valutazione",
    ],
    forWhom: [
      "Marchi extra UE che vendono su Amazon.es e marketplace europei",
      "Aziende che importano e rivendono con marchio proprio",
      "Venditori a cui il marketplace chiede i dati dell'operatore responsabile",
    ],
    sections: [
      {
        h2: "Chi è l'operatore economico responsabile",
        body: [
          "L'articolo 4 del Regolamento (UE) 2019/1020 e l'articolo 16 del GPSR richiedono un operatore stabilito nell'UE per i prodotti immessi sul mercato: il fabbricante, l'importatore, un rappresentante autorizzato con mandato scritto o, in mancanza, un fornitore di servizi di logistica. Il suo nome e i suoi contatti devono comparire sul prodotto o sull'imballaggio.",
        ],
      },
      {
        h2: "Cosa deve indicare la scheda online",
        body: ["L'articolo 19 del GPSR chiede che l'offerta online mostri in modo chiaro:"],
        bullets: [
          "Nome e contatti del fabbricante",
          "Dati della persona responsabile nell'UE se il fabbricante è extra UE",
          "Informazioni che identificano il prodotto, con immagine",
          "Avvertenze e informazioni di sicurezza nella lingua del paese",
        ],
      },
      {
        h2: "Quando accettiamo il ruolo",
        body: [
          "Solo dopo aver esaminato documentazione tecnica, analisi del rischio, fabbricante verificabile, procedure per incidenti e richiami e copertura assicurativa. Il nostro nome non può comparire su etichette od offerte prima della firma del mandato. Giocattoli, prodotti elettrici, batterie, macchine, cosmetici e prodotti sanitari richiedono uno studio settoriale e possono essere rifiutati.",
        ],
      },
    ],
    scope: [
      "Revisione delle schede prodotto e delle etichette",
      "Mappa dei ruoli nella catena di fornitura",
      "Elenco della documentazione tecnica mancante",
      "Coordinamento con laboratori o ingegneri esterni, se servono",
      "Ruolo di persona responsabile, previa valutazione e mandato",
    ],
    documents: [
      "Elenco dei prodotti e categorie",
      "Dati del fabbricante e documentazione tecnica disponibile",
      "Etichette, istruzioni e immagini delle schede",
    ],
    process: [
      { title: "Valutazione iniziale", text: "Prodotti, ruoli e mercati." },
      { title: "Revisione documentale", text: "Cosa c'è e cosa manca." },
      { title: "Piano e preventivo", text: "Consulenza, coordinamento ed eventuale rappresentanza." },
      { title: "Mandato, se accettato", text: "Solo dopo la valutazione individuale." },
    ],
    modalities: [
      { name: "Revisione legale GPSR", text: "Schede, etichette e informazioni di sicurezza verificate rispetto al Regolamento (UE) 2023/988." },
      { name: "Coordinamento della conformità", text: "Revisione documentale, piano correttivo e coordinamento con partner tecnici quando un prodotto richiede prove o competenze di settore." },
      { name: "Persona responsabile nell'UE", text: "Solo dopo valutazione individuale di documentazione, rischio, capacità e assicurazione. Nome e indirizzo sui prodotti solo dopo la firma del mandato." },
    ],
    outcomes: [
      "Elenco di cosa deve indicare ogni scheda ed etichetta",
      "Piano dei documenti da completare, per prodotto",
      "Ruoli chiari: fabbricante, importatore, rappresentante",
      "Interlocutore per autorità e marketplace, se accettiamo il ruolo",
    ],
    notThis:
      "Siamo uno studio legale, non un'ingegneria, un laboratorio di prova o un organismo di certificazione. Non rilasciamo marcature CE né garanzie di conformità.",
    provider,
    faqs: [
      {
        q: "Il GPSR sostituisce la marcatura CE?",
        a: "No. Il GPSR è la rete di sicurezza generale. Se il prodotto ha una normativa di settore, quella continua ad applicarsi.",
      },
      {
        q: "Posso indicare subito il vostro nome come persona responsabile?",
        a: "No. Solo dopo la valutazione e la firma del mandato. Prima di allora non autorizziamo l'uso del nostro nome o indirizzo.",
      },
      {
        q: "Fate le prove di laboratorio?",
        a: "No. Se un prodotto ne ha bisogno, coordiniamo con un laboratorio o un tecnico esterno identificato nel preventivo.",
      },
    ],
    sources: [
      { label: "Regolamento (UE) 2023/988 sulla sicurezza generale dei prodotti (EUR-Lex)", url: eurlex(SRC.gpsr) },
      { label: "Regolamento (UE) 2019/1020 sulla vigilanza del mercato (EUR-Lex)", url: eurlex(SRC.surveillance) },
      { label: "Safety Gate, allerte UE sui prodotti pericolosi", url: SRC.safetyGate },
    ],
    esPath: "/servicios/gpsr-seguridad-productos/",
    related: ["epr-rep", "amazon", "lawyer"],
    esTools: ["evaluador-gpsr"],
    quote: { service: "gpsr", need: "gpsr" },
    review: pendingIntl("Verificare artt. 3.9, 10, 16 e 19 GPSR. Revisione tecnica, assicurativa e linguistica."),
  },
  {
    key: "amazon",
    locale: "it",
    slug: "vendere-su-amazon-spagna",
    navLabel: "Vendere su Amazon Spagna",
    keyword: "vendere su Amazon Spagna",
    metaTitle: "Vendere su Amazon Spagna: IVA, EPR e obblighi legali",
    metaDescription:
      "Cosa serve a un venditore italiano su Amazon.es: IVA con FBA, EFN o Pan-europeo, registrazione imballaggi, GPSR e condizioni legali. Un solo interlocutore.",
    eyebrow: "Spagna · Amazon.es",
    h1: "Vendere su Amazon Spagna senza sorprese fiscali e legali",
    intro:
      "Aprire il marketplace spagnolo da Seller Central è facile. Il difficile arriva dopo: IVA se la merce finisce in un magazzino spagnolo, numero di registro degli imballaggi, dati GPSR sulle schede e condizioni conformi al diritto spagnolo. La aiutiamo a sistemare tutto prima che Amazon blocchi l'offerta.",
    highlights: [
      "Posizione IVA con FBA, EFN o Pan-europeo",
      "Registrazione imballaggi e rappresentanza EPR",
      "Dati GPSR e operatore responsabile",
      "Sospensioni e fondi trattenuti",
    ],
    forWhom: [
      "Venditori italiani che attivano Amazon.es",
      "Marchi che valutano il programma Pan-europeo",
      "Venditori con un'offerta bloccata o una richiesta di documenti",
    ],
    sections: [
      {
        h2: "La logistica decide l'IVA",
        body: [
          "Con la Rete europea di logistica (EFN) la merce parte dall'Italia: di solito basta l'OSS. Con il Pan-europeo o lo stock in Spagna, serve una partita IVA spagnola. Verifichiamo la sua configurazione prima di attivarla.",
        ],
      },
      {
        h2: "Cosa chiede Amazon e cosa chiede la legge",
        body: [
          "Amazon verifica alcuni numeri, ma l'obbligo è del venditore. Le diciamo cosa serve per la legge spagnola, non solo per superare un controllo della piattaforma.",
        ],
        bullets: ["Numero IVA spagnolo se c'è stock in Spagna", "Iscrizione al registro imballaggi", "Dati del fabbricante e della persona responsabile UE"],
      },
    ],
    scope: [
      "Diagnosi fiscale e regolatoria per Amazon.es",
      "Partita IVA spagnola e dichiarazioni",
      "Imballaggi e rappresentanza EPR",
      "Revisione GPSR delle schede",
      "Assistenza legale per sospensioni e trattenute",
    ],
    documents: ["Report di Seller Central (vendite e magazzini)", "Elenco dei prodotti", "Comunicazioni di Amazon, se ce ne sono"],
    process: [
      { title: "Diagnosi", text: "Configurazione logistica e catalogo." },
      { title: "Piano", text: "Cosa serve e in che ordine." },
      { title: "Preventivo", text: "Per servizio, con costi esterni separati." },
      { title: "Esecuzione", text: "Registrazioni e assistenza continuativa." },
    ],
    notThis:
      "Non gestiamo campagne pubblicitarie, logistica o trasporti. Ci occupiamo della parte fiscale, regolatoria e legale della vendita su Amazon.es.",
    provider,
    faqs: [
      {
        q: "Se uso solo FBA in Italia, posso vendere in Spagna senza partita IVA spagnola?",
        a: "Spesso sì, con l'OSS, finché la merce non viene immagazzinata in Spagna. Va verificato con le impostazioni di Seller Central.",
      },
      {
        q: "Amazon mi chiede un numero di registro imballaggi spagnolo. Cosa faccio?",
        a: "Verifichiamo se il produttore è lei e, se sì, gestiamo iscrizione e rappresentanza. Se il produttore è un altro, lo documentiamo.",
      },
      {
        q: "Il mio account è sospeso. Potete aiutarmi?",
        a: "Analizziamo la causa, le condizioni del servizio e le vie di reclamo. Non promettiamo riattivazioni, ma le diciamo con chiarezza le opzioni.",
      },
    ],
    sources: [
      { label: "Amazon Seller Central Europa", url: SRC.amazonEs },
      { label: "Legge 37/1992 sull'IVA (BOE)", url: SRC.liva },
      { label: "Regolamento (UE) 2019/1150 (P2B) (EUR-Lex)", url: eurlex(SRC.p2b) },
    ],
    related: ["vat", "packaging", "gpsr"],
    esTools: ["evaluador-amazon-fba"],
    quote: { service: "marketplace", need: "amazon" },
    review: pendingIntl("Verificare condizioni vigenti EFN/Pan-europeo. Revisione linguistica italiana."),
  },
];
