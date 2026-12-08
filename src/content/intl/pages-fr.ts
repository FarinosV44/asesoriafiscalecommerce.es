import { SRC, pendingIntl, type IntlPageInput } from "./types";

const provider =
  "PRAETORIA SL (Praetoria Abogados, El Puig de Santa María, Valence) assure directement la représentation autorisée REP et la représentation fiscale, après vérification des conditions de votre dossier et signature d'un mandat écrit. Pour la sécurité des produits (RSGP), nous conseillons directement et n'acceptons le rôle de personne responsable qu'après une évaluation individuelle, avec des partenaires techniques spécialisés si le produit l'exige. L'avocat responsable est inscrit au barreau de Valence (ICAV n° 13981).";

export const pagesFr: IntlPageInput[] = [
  {
    key: "epr-rep",
    locale: "fr",
    slug: "mandataire-rep-espagne",
    navLabel: "Mandataire REP en Espagne",
    keyword: "mandataire REP emballages Espagne",
    metaTitle: "Mandataire REP en Espagne pour les entreprises étrangères",
    metaDescription:
      "Vous vendez des produits emballés en Espagne depuis l'étranger ? Nous vérifions s'il vous faut un mandataire REP et gérons mandat, inscription et déclarations.",
    eyebrow: "Espagne · Responsabilité élargie du producteur",
    h1: "Mandataire REP en Espagne pour les vendeurs établis à l'étranger",
    intro:
      "Vous connaissez la REP française, l'IDU et les éco-organismes. En Espagne, le principe est le même mais tout est distinct : registre, systèmes collectifs, déclarations. Si vous expédiez des produits emballés vers l'Espagne sans y être établi, vous êtes le producteur au sens espagnol, et le recours à un représentant autorisé local devient la règle avec le règlement européen sur les emballages.",
    highlights: [
      "Analyse de votre statut de producteur en Espagne",
      "Mandat de représentant autorisé, défini par écrit",
      "Inscription au registre et déclarations annuelles",
      "Coordination avec un système collectif espagnol",
    ],
    forWhom: [
      "E-commerçants français ou belges qui livrent directement des clients en Espagne",
      "Marques hors UE vendant sur Amazon.es ou sur leur propre site",
      "Vendeurs sur marketplace à qui Amazon ou une autre plateforme demande un numéro d’inscription espagnol",
    ],
    sections: [
      {
        h2: "Quand l'Espagne attend un représentant autorisé",
        body: [
          "Le décret royal 1055/2022 considère comme producteur celui qui met en premier les produits emballés sur le marché espagnol, y compris le vendeur établi dans un autre pays qui vend à distance à des consommateurs espagnols. Ce producteur peut remplir ses obligations par l'intermédiaire d'un représentant autorisé établi en Espagne.",
          "Le règlement (UE) 2025/40, applicable depuis le 12 août 2026, impose au producteur qui met des emballages à disposition pour la première fois dans un État membre où il n'est pas établi de désigner, par mandat écrit, un représentant autorisé pour la REP (article 45). La note interprétative du ministère espagnol de juillet 2026 confirme qu'un fabricant établi à l'étranger qui vend directement aux utilisateurs finaux en Espagne doit en désigner un. Si vous vendez à un importateur ou distributeur espagnol, c'est en général lui le producteur.",
          "En pratique, le représentant doit disposer d'un NIF espagnol et agit au moyen d'un certificat électronique de représentant ou du registre électronique des procurations. Une succursale ne suffit pas ; une filiale espagnole évite la désignation. Début décembre 2026, le Conseil et le Parlement européen sont parvenus à un accord provisoire pour suspendre l'obligation de désigner un représentant autorisé pour les producteurs qui mettent moins d'une tonne d'emballages par an sur le marché d'un État membre. Il reste à l'adopter formellement et à le publier : ce n'est pas du droit applicable aujourd'hui.",
        ],
      },
      {
        h2: "Votre IDU français ne vaut pas en Espagne",
        body: [
          "L'identifiant unique et l'adhésion à un éco-organisme français couvrent le marché français. Pour l'Espagne, il faut une inscription au registre espagnol des producteurs et une adhésion à un système collectif espagnol (SCRAP). Les équipements électriques, les piles et, de plus en plus, les textiles ont leurs propres filières.",
        ],
      },
      {
        h2: "Ce que prend en charge le représentant",
        body: [
          "Le représentant autorisé agit en votre nom auprès de l'administration espagnole pour les obligations prévues au mandat : inscription, déclaration des quantités, adhésion au système collectif. Vous restez responsable de l'exactitude des données transmises ; le mandat précise ce que vous fournissez et à quel moment.",
        ],
      },
    ],
    scope: [
      "Analyse de votre statut de producteur selon le canal (site propre, Amazon, B2B)",
      "Liste des filières REP espagnoles qui vous concernent",
      "Projet de mandat : périmètre, durée, flux de données, responsabilités",
      "Inscription au registre des producteurs, section emballages",
      "Déclaration annuelle des emballages mis sur le marché espagnol",
      "Coordination avec le système collectif choisi",
    ],
    documents: [
      "Extrait Kbis ou équivalent et numéro de TVA",
      "Description des produits et des emballages (matériaux, poids approximatifs)",
      "Canaux de vente et volumes estimés vers l'Espagne",
      "Pouvoir du signataire",
    ],
    process: [
      { title: "Formulaire court", text: "Pays, produits, canaux et situation actuelle." },
      { title: "Analyse", text: "Statut de producteur et filières concernées en Espagne." },
      { title: "Devis et mandat écrits", text: "Périmètre, livrables, qui agit et quelles données vous fournissez." },
      { title: "Inscription et déclarations", text: "Nous déposons l'inscription et tenons le calendrier des déclarations." },
    ],
    modalities: [{"name": "Inscription et mise en place", "text": "Nous confirmons votre statut de producteur en Espagne, préparons la représentation (NIF espagnol et procuration électronique) et vous inscrivons au registre des producteurs, section emballages."}, {"name": "Représentation annuelle", "text": "Nous agissons comme votre mandataire en Espagne : échanges avec le ministère, demandes, rappels et renouvellements, dans le cadre du mandat écrit."}, {"name": "Déclarations d'emballages", "text": "Déclaration annuelle des emballages mis sur le marché espagnol par matériau, ou déclaration simplifiée si vos volumes le permettent."}, {"name": "Formule annuelle complète", "text": "Mise en place, mandat, coordination avec votre éco-organisme (SCRAP) et déclaration annuelle, avec un seul interlocuteur en Espagne."}],
    outcomes: ["Numéro d'inscription espagnol à communiquer à Amazon, aux plateformes et aux clients", "Mandat écrit précisant ce que nous faisons et les données que vous fournissez", "Adhésion à un éco-organisme coordonnée, contributions présentées à part", "Calendrier des déclarations et renouvellements", "Un interlocuteur pour tout courrier des autorités espagnoles"],
    notThis:
      "Le mandataire REP n'est ni le représentant fiscal pour la TVA, ni l'opérateur économique exigé par le règlement sur la sécurité des produits (RSGP).",
    provider,
    faqs: [
      {
        q: "Notre IDU et Citeo couvrent-ils nos ventes en Espagne ?",
        a: "Non. Ils concernent le marché français. L'Espagne a son propre registre et ses propres systèmes collectifs.",
      },
      {
        q: "Amazon gère-t-il la REP espagnole pour nous ?",
        a: "Amazon propose parfois des services REP selon les pays et les catégories, mais l'obligation légale reste la vôtre, notamment pour les ventes sur votre propre site.",
      },
      {
        q: "Le représentant est-il obligatoire dès maintenant ?",
        a: "Le droit espagnol prévoit déjà la représentation des producteurs étrangers et le règlement européen en fait la règle à partir d'août 2026, avec un calendrier progressif. Nous faisons le point pour vos produits.",
      },
    ],
    sources: [
      { label: "Décret royal 1055/2022 sur les emballages (BOE, en espagnol)", url: SRC.rd1055 },
      { label: "Règlement (UE) 2025/40 relatif aux emballages (EUR-Lex)", url: SRC.ppwr.replace("/EN/", "/FR/") },
      { label: "Registre des producteurs, section emballages (MITECO, en espagnol)", url: SRC.miteco },
      { label: "Décret royal 110/2015 sur les équipements électriques (BOE)", url: SRC.raee },
      { label: "Ministère fédéral allemand de l'Environnement (BMUKN), suspension de la règle du représentant autorisé (04/12/2026, en allemand)", url: "https://www.bundesumweltministerium.de/ME12010" },
      {
        label: "Packaging Europe, accord provisoire sur le représentant autorisé du PPWR (02/12/2026, en anglais)",
        url: "https://www.packagingeurope.com/eu-council-and-parliament-simplify-ppwrs-authorized-representative-rules/",
      },
    ],
    esPath: "/servicios/representante-autorizado-epr/",
    related: ["packaging", "gpsr", "amazon"],
    esTools: ["evaluador-epr-envases"],
    quote: { service: "epr", need: "epr-rep" },
    review: { ...pendingIntl("Relecture linguistique FR. Vérifier article du RD 1055/2022 et calendrier PPWR. Confirmer capacité de représentation."), updatedAt: "2026-12-08" },
  },
  {
    key: "packaging",
    locale: "fr",
    slug: "enregistrement-emballages-espagne",
    navLabel: "Enregistrement des emballages",
    keyword: "enregistrement emballages Espagne",
    metaTitle: "Enregistrement des emballages en Espagne pour vendeurs étrangers",
    metaDescription:
      "Inscription au registre espagnol des producteurs (emballages), adhésion à un éco-organisme et déclarations annuelles des entreprises vendant en Espagne.",
    eyebrow: "Espagne · Emballages",
    h1: "Enregistrer vos emballages en Espagne quand vous vendez depuis l'étranger",
    intro:
      "Chaque colis envoyé à un client espagnol compte comme emballage mis sur le marché espagnol. Inscription, adhésion et déclarations sont trois démarches distinctes, et les marketplaces demandent de plus en plus des justificatifs. Nous les prenons en charge une par une.",
    highlights: [
      "Inscription au registre des producteurs, section emballages",
      "Choix d'un système collectif ou individuel",
      "Déclaration annuelle des quantités par matériau",
      "Vérification du marquage et de la taxe sur les plastiques",
    ],
    forWhom: [
      "Marques en ligne qui expédient depuis un entrepôt hors d'Espagne",
      "Vendeurs dont le stock est dans des entrepôts Amazon en Espagne",
      "Fabricants qui commencent à vendre à des distributeurs espagnols",
    ],
    sections: [
      {
        h2: "Quatre démarches souvent confondues",
        body: ["La REP emballages espagnole comporte plusieurs niveaux. L'inscription seule ne suffit pas."],
        bullets: [
          "Inscription au registre des producteurs, section emballages",
          "Adhésion à un système collectif (SCRAP) ou système individuel",
          "Déclaration annuelle des emballages mis sur le marché",
          "Représentant autorisé lorsque vous n'êtes pas établi en Espagne",
        ],
      },
      {
        h2: "Ce qui compte comme vos emballages",
        body: [
          "Emballage de vente, carton d'expédition et calage envoyés au consommateur sont concernés. Qui déclare dépend de qui met le produit emballé en premier sur le marché espagnol : expédition directe, stock en Espagne ou vente via un distributeur.",
          "Si vos emballages contiennent du plastique non réutilisable, vérifiez la taxe spéciale espagnole sur les emballages plastiques non réutilisables (loi 7/2022), due par les fabricants, importateurs et acquéreurs intracommunautaires.",
        ],
      },
      {
        h2: "Différences avec la France",
        body: [
          "Pas d'IDU ni de logo Triman en Espagne : le registre, les systèmes collectifs et le marquage suivent des règles espagnoles propres. La logique de responsabilité du producteur reste la même.",
        ],
      },
    ],
    scope: [
      "Analyse de votre rôle selon le canal de vente",
      "Inscription et mise à jour au registre",
      "Accompagnement pour adhérer à un système collectif",
      "Calcul et dépôt de la déclaration annuelle",
      "Vérification du marquage des emballages pour l'Espagne",
      "Vérification de la taxe sur les emballages plastiques",
    ],
    documents: [
      "Coordonnées de l'entreprise et numéro de TVA",
      "Liste des emballages par matériau et poids unitaires",
      "Volumes expédiés vers l'Espagne ou prévisions",
      "Inscriptions REP existantes dans d'autres pays",
    ],
    process: [
      { title: "Questionnaire court", text: "Produits, emballages, canaux et volumes." },
      { title: "Cartographie", text: "Démarches nécessaires en Espagne et ordre à suivre." },
      { title: "Inscription et adhésion", text: "Dépôt de l'inscription et coordination avec le système collectif." },
      { title: "Déclarations annuelles", text: "Préparation avec vos chiffres et rappel des échéances." },
    ],
    modalities: [{"name": "Inscription", "text": "Vérification du statut de producteur et inscription au registre espagnol des producteurs, section emballages."}, {"name": "Inscription et éco-organisme", "text": "Inscription et coordination de l'adhésion à un système collectif (SCRAP) pour les emballages ménagers."}, {"name": "Suivi des déclarations", "text": "Déclaration annuelle et mises à jour quand vos produits, matériaux ou canaux changent."}],
    outcomes: ["Numéro d'inscription à présenter aux marketplaces", "Vision claire des emballages concernés et de qui les déclare", "Adhésion à l'éco-organisme coordonnée", "Rappels avant chaque échéance"],
    notThis:
      "L'enregistrement des emballages n'est pas la désignation d'un représentant autorisé et ne couvre ni la TVA ni la sécurité des produits.",
    provider,
    faqs: [
      {
        q: "Y a-t-il un seuil minimum avant de s'inscrire ?",
        a: "L'inscription ne dépend pas d'un volume minimum. Certaines modalités de déclaration et contributions dépendent des quantités.",
      },
      {
        q: "Pouvons-nous nous inscrire nous-mêmes ?",
        a: "Oui, mais la procédure est en espagnol, demande une identification électronique espagnole ou un représentant, et doit concorder avec la déclaration au système collectif.",
      },
      {
        q: "Que risque-t-on sans inscription ?",
        a: "Des sanctions administratives, et des marketplaces peuvent exiger une preuve d'inscription.",
      },
    ],
    sources: [
      { label: "Décret royal 1055/2022 sur les emballages (BOE, en espagnol)", url: SRC.rd1055 },
      { label: "Registre des producteurs, section emballages (MITECO, en espagnol)", url: SRC.miteco },
      { label: "Loi 7/2022, taxe sur les emballages plastiques (BOE, en espagnol)", url: SRC.ley7 },
      { label: "Règlement (UE) 2025/40 relatif aux emballages (EUR-Lex)", url: SRC.ppwr.replace("/EN/", "/FR/") },
    ],
    related: ["epr-rep", "amazon", "vat"],
    esTools: ["evaluador-epr-envases"],
    quote: { service: "epr", need: "packaging" },
    review: pendingIntl("Relecture linguistique FR. Vérifier échéance de déclaration et règles de marquage."),
  },
  {
    key: "vat",
    locale: "fr",
    slug: "immatriculation-tva-espagne",
    navLabel: "Immatriculation TVA en Espagne",
    keyword: "numéro de TVA espagnol / immatriculation TVA Espagne",
    metaTitle: "Numéro de TVA espagnol : immatriculation pour entreprises étrangères",
    metaDescription:
      "Quand une entreprise étrangère doit obtenir un numéro de TVA espagnol, ce que couvre le guichet unique OSS et comment nous gérons les déclarations.",
    eyebrow: "Espagne · TVA",
    h1: "Obtenir un numéro de TVA espagnol quand on vend en Espagne depuis l'étranger",
    intro:
      "Un numéro de TVA espagnol n'est pas toujours nécessaire. Les ventes à distance depuis la France vers des particuliers espagnols passent par le guichet unique OSS. En revanche, un stock en Espagne, des ventes locales ou des importations obligent en général à s'immatriculer auprès de l'administration fiscale espagnole. Nous vous disons dans quel cas vous êtes et nous gérons l'immatriculation et les déclarations.",
    highlights: [
      "Analyse de l'obligation d'immatriculation en Espagne",
      "NIF espagnol et immatriculation à la TVA",
      "Inscription au ROI pour un numéro valide dans VIES",
      "Déclarations périodiques et récapitulatif annuel",
    ],
    forWhom: [
      "Vendeurs dont le stock est en Espagne, notamment via Amazon FBA ou Pan-européen",
      "Entreprises qui importent en Espagne en leur nom",
      "Sociétés qui réalisent des ventes locales en Espagne hors autoliquidation",
    ],
    sections: [
      {
        h2: "Quand l'immatriculation est en général exigée",
        body: [
          "La règle suit la marchandise. Si les biens sont stockés en Espagne et vendus depuis l'Espagne, la vente y est localisée et le vendeur doit s'y immatriculer. L'OSS ne couvre que les ventes à distance intracommunautaires aux particuliers et certains services, pas les ventes depuis un entrepôt local.",
        ],
        bullets: [
          "Stock en Espagne, y compris dans les centres logistiques des marketplaces",
          "Importations dédouanées en Espagne à votre nom",
          "Transferts de votre propre stock vers l'Espagne",
          "Ventes locales B2C ou B2B hors autoliquidation",
        ],
      },
      {
        h2: "Entreprises hors UE",
        body: [
          "Une entreprise établie hors de l'UE doit en général désigner un représentant fiscal en Espagne pour s'immatriculer. Les marketplaces peuvent en outre être redevables de la TVA sur certaines ventes. Nous faisons le point sur les deux avant de démarrer.",
        ],
      },
      {
        h2: "Après l'immatriculation",
        body: [
          "Viennent ensuite les déclarations périodiques (modèle 303), le récapitulatif annuel (modèle 390) et, en cas de mouvements entre États membres, l'état récapitulatif (modèle 349). Nous tenons le calendrier et rapprochons vos rapports de marketplace des montants déclarés.",
        ],
      },
    ],
    scope: [
      "Analyse du fait générateur et des possibilités OSS",
      "Inscription au recensement et NIF espagnol (modèle 036)",
      "Inscription au ROI pour un numéro valide dans VIES",
      "Déclarations de TVA trimestrielles ou mensuelles et récapitulatif",
      "Rapprochement avec les rapports de TVA d'Amazon",
      "Coordination avec votre expert-comptable",
    ],
    documents: [
      "Kbis et statuts, souvent apostillés",
      "Attestation de TVA ou de situation fiscale en France",
      "Pièces d'identité des dirigeants et pouvoir",
      "Description des opérations prévues en Espagne",
    ],
    process: [
      { title: "Formulaire court", text: "Pays, lieu du stock, canaux et calendrier." },
      { title: "Diagnostic", text: "Faut-il s'immatriculer, et l'OSS suffit-il pour une partie des ventes." },
      { title: "Immatriculation", text: "Préparation et dépôt auprès de l'administration fiscale espagnole." },
      { title: "Déclarations", text: "Dépôts périodiques avec un calendrier partagé." },
    ],
    modalities: [{"name": "NIF et immatriculation TVA", "text": "NIF espagnol pour votre société et immatriculation à la TVA par le modèle 036."}, {"name": "Déclarations périodiques", "text": "Déclarations de TVA et récapitulatif annuel lorsque vous nous les confiez, rapprochés de vos rapports de marketplace."}, {"name": "Suivi fiscal récurrent", "text": "Déclarations, notifications de l'administration et modifications de votre immatriculation, mois après mois."}],
    outcomes: ["Numéro de TVA espagnol et, le cas échéant, inscription au VIES", "Calendrier des déclarations adapté à vos opérations", "Notifications électroniques reçues et expliquées", "Un interlocuteur face à l'administration fiscale espagnole"],
    notThis:
      "L'immatriculation à la TVA espagnole n'est pas l'inscription à l'OSS en France et ne couvre pas la REP emballages ni la sécurité des produits.",
    provider,
    faqs: [
      {
        q: "Combien de temps faut-il pour obtenir le numéro ?",
        a: "Cela dépend des documents et du bureau compétent. Nous ne promettons pas de date fixe. Il vaut mieux commencer avant l'arrivée du stock en Espagne.",
      },
      {
        q: "Nous sommes inscrits à l'OSS en France. Faut-il aussi l'Espagne ?",
        a: "Seulement si vos biens sont stockés en Espagne ou si vous y réalisez des opérations locales. Les ventes à distance depuis la France passent par l'OSS.",
      },
      {
        q: "Le taux de TVA en Espagne est-il le même qu'en France ?",
        a: "Non. Le taux normal est de 21 % en Espagne, avec des taux réduits par catégorie. La bonne configuration de vos prix en dépend.",
      },
    ],
    sources: [
      { label: "Loi 37/1992 sur la TVA espagnole (BOE, en espagnol)", url: SRC.liva },
      { label: "Agence fiscale espagnole, non-résidents (en anglais)", url: SRC.aeatNonResident },
      { label: "Directive 2006/112/CE relative à la TVA (EUR-Lex)", url: SRC.vatDirective.replace("/EN/", "/FR/") },
      { label: "Commission européenne, guichet unique OSS", url: SRC.oss.replace("index_en", "index_fr") },
    ],
    related: ["fiscal-rep", "amazon", "packaging"],
    esTools: ["evaluador-fiscalidad-internacional", "calculadora-iva-paises-ue"],
    quote: { service: "vat", need: "vat" },
    review: pendingIntl("Relecture linguistique FR. Vérifier taux et documents exigés pour non-résidents."),
  },
  {
    key: "fiscal-rep",
    locale: "fr",
    slug: "representant-fiscal-espagne",
    navLabel: "Représentant fiscal en Espagne",
    keyword: "représentant fiscal Espagne",
    metaTitle: "Représentant fiscal en Espagne pour les entreprises étrangères",
    metaDescription:
      "Quand l'Espagne impose un représentant fiscal pour la TVA, quand il est facultatif, et comment nous étudions votre dossier avant d'accepter le mandat.",
    eyebrow: "Espagne · Représentation fiscale",
    h1: "Représentant fiscal en Espagne : dans quels cas et comment ça fonctionne",
    intro:
      "Une entreprise établie hors de l'UE doit souvent désigner un représentant fiscal pour s'immatriculer à la TVA en Espagne. Une entreprise française ou belge, en général non, même si certaines en nomment un pour recevoir les notifications. Le représentant agissant auprès de l'administration en votre nom, nous étudions vos opérations avant d'accepter.",
    highlights: [
      "Analyse du caractère obligatoire de la représentation",
      "Représentation auprès de l'administration fiscale espagnole",
      "NIF espagnol et immatriculation à la TVA",
      "Coordination avec vos représentants dans d'autres pays",
    ],
    forWhom: [
      "Entreprises suisses, britanniques, nord-américaines ou asiatiques qui vendent en Espagne",
      "Entreprises de l'UE qui veulent un interlocuteur espagnol pour les notifications",
      "Vendeurs ayant reçu une demande de l'administration espagnole sans contact local",
    ],
    sections: [
      {
        h2: "Quand elle est obligatoire",
        body: [
          "L'article 164.Un.7 de la loi espagnole sur la TVA impose aux assujettis non établis dans l'UE de désigner un représentant lorsqu'ils ont des obligations de TVA en Espagne, sauf s'ils sont établis dans un pays disposant d'instruments d'assistance mutuelle comparables à ceux de l'UE. Selon la loi générale fiscale (article 47), les non-résidents ne doivent désigner un représentant que lorsque la législation fiscale le prévoit expressément. Pour l'impôt sur le revenu des non-résidents, l'article 10.1 de cette loi l'exige en cas d'activité en Espagne par un établissement stable ou à la demande de l'administration fiscale.",
          "L'administration fiscale espagnole ne cite aujourd'hui que la Norvège comme pays disposant d'une assistance mutuelle équivalente : une entreprise suisse, britannique ou américaine a donc en principe besoin d'un représentant. Les entreprises de l'UE qui vendent en Espagne péninsulaire et aux Baléares n'en ont pas besoin. Les régimes spéciaux comme l'OSS ont leurs propres règles, que nous vérifions pour vos flux.",
        ],
      },
      {
        h2: "Obligatoire, facultatif ou simple conseil",
        body: ["Le mot « représentation » recouvre des réalités différentes :"],
        bullets: [
          "Représentation fiscale obligatoire pour l'immatriculation à la TVA",
          "Représentant facultatif pour recevoir les notifications en Espagne",
          "Conseil fiscal sans représentation",
          "Intermédiaire IOSS pour les importations de faible valeur : régime distinct que nous n’assumons pas à ce stade",
        ],
      },
      {
        h2: "Pourquoi nous étudions d'abord votre dossier",
        body: [
          "Le représentant répond devant l'administration. Nous examinons donc votre modèle d'affaires, vos obligations en cours et vos registres avant d'accepter, et pouvons demander des garanties. Les conditions figurent dans un contrat écrit.",
        ],
      },
    ],
    scope: [
      "Analyse du caractère obligatoire de la représentation",
      "Contrat de représentation écrit",
      "NIF espagnol et immatriculation à la TVA",
      "Réception et traitement des notifications de l'administration",
      "Déclarations périodiques de TVA si vous les confiez",
      "Réponses aux demandes et contrôles",
    ],
    documents: [
      "Documents de la société et attestation fiscale du pays d'origine",
      "Description des opérations en Espagne et volumes prévus",
      "Déclarations espagnoles antérieures, le cas échéant",
      "Toute notification reçue de l'administration espagnole",
    ],
    process: [
      { title: "Formulaire court", text: "Pays, opérations, immatriculations et notifications reçues." },
      { title: "Étude du besoin", text: "Obligatoire, facultative ou inutile." },
      { title: "Contrat écrit", text: "Périmètre, responsabilités, garanties et honoraires." },
      { title: "Immatriculation et représentation", text: "Nous déposons et devenons votre interlocuteur." },
    ],
    modalities: [{"name": "Mise en place", "text": "Nous vérifions si la représentation est obligatoire ou volontaire dans votre cas, préparons les pouvoirs et déposons la déclaration censitaire désignant le représentant."}, {"name": "Représentation fiscale annuelle", "text": "Nous recevons les notifications et agissons auprès de l'administration fiscale espagnole dans le cadre du mandat."}, {"name": "Déclarations et suivi récurrent", "text": "Déclarations périodiques, demandes et modifications, lorsque vous les confiez."}, {"name": "Conseil fiscal international", "text": "Analyse de vos opérations entre pays, avec des partenaires fiscalistes spécialisés lorsque le dossier l'exige."}],
    outcomes: ["Représentant enregistré auprès de l'administration fiscale espagnole", "Notifications reçues, expliquées et traitées dans les délais", "Calendrier des déclarations confiées", "Mandat écrit : périmètre, durée et fin de mission"],
    notThis: "Un représentant fiscal n'est ni intermédiaire IOSS, ni représentant en douane, ni importateur ; nous n'assumons pas ces rôles à ce stade. La représentation ordinaire ne transfère pas toute votre responsabilité fiscale : vous restez le redevable et le mandat précise ce que fait chacun.",
    provider,
    faqs: [
      {
        q: "Une société française a-t-elle besoin d'un représentant fiscal en Espagne ?",
        a: "En général non : une entreprise de l'UE peut s'immatriculer directement. Elle peut toutefois désigner un représentant pour gérer les notifications.",
      },
      {
        q: "Et une société suisse ?",
        a: "La Suisse n'est pas dans l'UE. Tout dépend des accords d'assistance mutuelle applicables ; nous vérifions la situation en vigueur avant l'immatriculation.",
      },
      {
        q: "Le représentant est-il responsable de notre TVA ?",
        a: "Il assume des obligations envers l'administration, c'est pourquoi nous étudions le dossier et pouvons demander des garanties. Le contrat précise les modalités.",
      },
    ],
    sources: [
      { label: "Loi 37/1992 sur la TVA, art. 164 (BOE, en espagnol)", url: SRC.liva },
      { label: "Loi sur l’impôt des non-résidents, art. 10 (BOE, en espagnol)", url: SRC.trlirnr },
      { label: "Agence fiscale espagnole, non-résidents (en anglais)", url: SRC.aeatNonResident },
    ],
    esPath: "/servicios/representacion-fiscal/",
    related: ["vat", "epr-rep", "amazon"],
    esTools: ["evaluador-fiscalidad-internacional"],
    quote: { service: "rep", need: "fiscal-rep" },
    review: pendingIntl("Relecture linguistique FR. Vérifier art. 164.Uno.7.º LIVA, cas suisse et britannique. Confirmer capacité de représentation."),
  },
  {
    key: "gpsr",
    locale: "fr",
    slug: "conformite-rsgp-espagne",
    navLabel: "RSGP et sécurité des produits",
    keyword: "conformité RSGP Espagne",
    metaTitle: "Conformité RSGP (GPSR) pour vendre des produits en Espagne",
    metaDescription:
      "Ce qu'exige le RSGP pour vendre en Espagne : opérateur économique dans l'UE, informations sur l'offre en ligne, consignes en espagnol et rappels de produits.",
    eyebrow: "Espagne · Sécurité des produits",
    h1: "Conformité RSGP pour vendre des produits de consommation en Espagne",
    intro:
      "Depuis le 13 décembre 2024, le règlement relatif à la sécurité générale des produits (RSGP, ou GPSR) s'applique dans toute l'UE. Pour vendre en Espagne, produits et annonces en ligne doivent identifier le fabricant, un opérateur économique établi dans l'UE si le fabricant est hors UE, et des informations de sécurité en espagnol.",
    highlights: [
      "Vérification de votre opérateur économique dans l'UE",
      "Informations obligatoires des offres en ligne (article 19)",
      "Avertissements et notices en espagnol",
      "Procédures d'incident et de rappel",
    ],
    forWhom: [
      "Fabricants hors UE vendant sur Amazon.es ou sur leur site",
      "Marques qui importent sous leur nom et deviennent fabricant au sens légal",
      "Vendeurs français ou belges qui veulent faire vérifier leurs fiches pour l'Espagne",
    ],
    sections: [
      {
        h2: "Pas forcément quelqu'un en Espagne",
        body: [
          "Le RSGP exige un opérateur économique établi dans l'UE, pas nécessairement en Espagne. Si vous êtes établi en France, ce rôle peut déjà être couvert. Nous vérifions qui l'assume pour chaque produit et si les informations du produit et de l'annonce concordent.",
        ],
      },
      {
        h2: "Ce que doit afficher votre annonce",
        body: ["L'article 19 impose d'indiquer clairement dans l'offre en ligne :"],
        bullets: [
          "Nom, marque et coordonnées du fabricant",
          "Coordonnées de la personne responsable dans l'UE si le fabricant est hors UE",
          "Informations d'identification du produit, avec image et type",
          "Avertissements et consignes de sécurité en espagnol pour le marché espagnol",
        ],
      },
      {
        h2: "Analyse juridique, pas essais en laboratoire",
        body: [
          "Nous analysons vos obligations, votre documentation et vos annonces. Les essais, le marquage CE selon les règles sectorielles et l'exercice de la fonction d'opérateur économique sont des prestations distinctes, assurées par des partenaires techniques ou par vous ; nous indiquons clairement qui fait quoi.",
        ],
      },
    ],
    scope: [
      "Qualification de votre rôle : fabricant, importateur, distributeur",
      "Identification des règles sectorielles (jouets, électrique, cosmétiques)",
      "Revue des étiquettes et des annonces pour l'Espagne",
      "Textes de sécurité et avertissements en espagnol",
      "Procédure d'incident et de rappel",
      "Coordination avec l'opérateur économique dans l'UE",
    ],
    documents: [
      "Liste des produits avec catégories et photos des étiquettes",
      "Documentation technique ou analyse de risques existante",
      "Coordonnées de votre opérateur économique actuel",
      "Liens vers vos annonces",
    ],
    process: [
      { title: "Formulaire court", text: "Rôle, produits, canaux et opérateur actuel." },
      { title: "Analyse des écarts", text: "Ce qui manque pour l'Espagne, produit par produit." },
      { title: "Devis écrit", text: "Documents et textes à préparer, avec le prestataire de chaque partie." },
      { title: "Mise en œuvre", text: "Annonces corrigées et procédures en place." },
    ],
    modalities: [{"name": "Revue juridique RSGP", "text": "Revue de vos fiches, étiquettes et informations de sécurité au regard du règlement (UE) 2023/988."}, {"name": "Coordination de la conformité", "text": "Revue documentaire, plan d'action et coordination avec des partenaires techniques si un produit nécessite des essais ou une expertise sectorielle."}, {"name": "Personne responsable dans l'UE", "text": "Uniquement après une évaluation individuelle de la documentation technique, du risque, de notre capacité et de l'assurance. Notre nom et notre adresse ne figurent sur les produits qu'après signature du mandat."}],
    outcomes: ["Liste de ce que chaque fiche et étiquette doit indiquer", "Plan des documents à compléter, produit par produit", "Répartition claire des rôles : fabricant, importateur, mandataire", "Interlocuteur des autorités et marketplaces, si nous acceptons le rôle"],
    notThis: "Nous sommes un cabinet d'avocats, pas un bureau d'ingénierie, un laboratoire d'essais ni un organisme de certification. Conseiller sur le RSGP n'est pas la même chose qu'agir comme mandataire ou comme personne responsable dans l'UE.",
    provider,
    faqs: [
      {
        q: "Une entreprise française a-t-elle besoin d'une personne responsable en Espagne ?",
        a: "Non. L'exigence porte sur un opérateur établi dans l'UE. Une entreprise établie en France peut remplir ce rôle pour ses propres produits.",
      },
      {
        q: "Le RSGP remplace-t-il le marquage CE ?",
        a: "Non. C'est le filet de sécurité général ; les produits soumis à des règles sectorielles y restent soumis.",
      },
      {
        q: "Les consignes doivent-elles être en espagnol ?",
        a: "Les informations de sécurité doivent être dans une langue facilement comprise par les consommateurs du pays de vente, donc en espagnol pour l'Espagne.",
      },
    ],
    sources: [
      { label: "Règlement (UE) 2023/988 relatif à la sécurité générale des produits (EUR-Lex)", url: SRC.gpsr.replace("/EN/", "/FR/") },
      { label: "Règlement (UE) 2019/1020 sur la surveillance du marché (EUR-Lex)", url: SRC.surveillance.replace("/EN/", "/FR/") },
      { label: "Safety Gate, système d'alerte rapide de l'UE", url: SRC.safetyGate },
    ],
    esPath: "/servicios/gpsr-seguridad-productos/",
    related: ["epr-rep", "amazon", "lawyer"],
    esTools: ["evaluador-gpsr"],
    quote: { service: "gpsr", need: "gpsr" },
    review: pendingIntl("Relecture linguistique FR. Confirmer autorités espagnoles et partenaires techniques."),
  },
  {
    key: "lawyer",
    locale: "fr",
    slug: "avocat-ecommerce-espagne",
    navLabel: "Avocat e-commerce en Espagne",
    keyword: "avocat e-commerce Espagne / avocat en Espagne pour entreprise",
    metaTitle: "Avocat e-commerce en Espagne pour les entreprises étrangères",
    metaDescription:
      "Avocats en Espagne pour e-commerçants étrangers : CGV, données personnelles, contrats de distribution et de logistique, litiges avec les marketplaces.",
    eyebrow: "Espagne · Services juridiques",
    h1: "Avocat e-commerce en Espagne pour les entreprises qui s'y implantent",
    intro:
      "Vendre aux consommateurs espagnols, c'est appliquer le droit espagnol de la consommation, les règles de protection des données et, parfois, gérer un litige devant une autorité ou un tribunal espagnol. Praetoria Abogados revoit vos conditions, rédige vos contrats avec vos partenaires espagnols et intervient quand un problème survient.",
    highlights: [
      "Conditions de vente et obligations d'information pour l'Espagne",
      "Politique de confidentialité, cookies, contrats de sous-traitance",
      "Contrats de distribution, logistique et approvisionnement",
      "Litiges avec les marketplaces et demandes des autorités",
    ],
    forWhom: [
      "Boutiques en ligne qui ouvrent une version espagnole",
      "Marques qui désignent un distributeur ou un logisticien espagnol",
      "Vendeurs confrontés à une réclamation, un compte bloqué ou une demande d'une autorité espagnole",
    ],
    sections: [
      {
        h2: "Droit espagnol de la consommation",
        body: [
          "Droit de rétractation de 14 jours, garantie légale de trois ans pour les biens neufs, informations précontractuelles détaillées : la loi espagnole sur la consommation a ses particularités. Sans information sur la rétractation, le délai peut aller jusqu'à douze mois. Nous adaptons vos conditions et votre tunnel de commande.",
        ],
      },
      {
        h2: "Contrats avec vos partenaires espagnols",
        body: [
          "Distribution, agence, entreposage, transport : des contrats régis par le droit espagnol ou dont les clauses tiennent devant les juridictions espagnoles, sur la responsabilité produit, les pertes de stock, les paiements, la compétence et le droit applicable.",
        ],
      },
      {
        h2: "Quand un problème survient",
        body: [
          "Suspension de compte, fonds retenus par une marketplace, réclamation d'un consommateur, demande d'une autorité de consommation ou de protection des données. Le règlement européen P2B donne aux vendeurs des droits à motivation et à réclamation interne, que nous utilisons avant d'envisager une action en justice.",
        ],
      },
    ],
    scope: [
      "Revue et rédaction des conditions de vente pour l'Espagne",
      "Politique de confidentialité, cookies, contrats de sous-traitance",
      "Contrats commerciaux avec vos partenaires espagnols",
      "Gestion des réclamations et demandes des autorités",
      "Litiges et réclamations contre les marketplaces",
      "Conseil juridique récurrent pour vos opérations en Espagne",
    ],
    documents: [
      "Conditions, politiques et captures du tunnel de commande actuels",
      "Projets ou contrats existants avec vos partenaires espagnols",
      "Toute réclamation, notification ou correspondance reçue",
    ],
    process: [
      { title: "Formulaire court", text: "Entreprise, secteur, canal et sujet." },
      { title: "Premier avis", text: "Ce que cela implique et s'il existe un délai." },
      { title: "Devis écrit", text: "Périmètre et honoraires convenus avant tout travail." },
      { title: "Travail et suivi", text: "Rédaction, négociation ou représentation." },
    ],
    notThis:
      "Le conseil juridique n'inclut pas la fonction de représentant fiscal ou de mandataire REP, sauf accord écrit distinct.",
    provider,
    faqs: [
      {
        q: "Pouvons-nous travailler avec vous en français ?",
        a: "Oui. Le cabinet travaille en espagnol, anglais, français, italien, allemand et néerlandais. Les actes devant les autorités et tribunaux espagnols sont rédigés en espagnol.",
      },
      {
        q: "Pouvez-vous nous représenter devant les tribunaux espagnols ?",
        a: "Praetoria Abogados est un cabinet d'avocats espagnol. L'opportunité d'une action en justice et son coût sont étudiés et convenus avec vous au préalable.",
      },
      {
        q: "Nos conditions générales françaises sont-elles valables en Espagne ?",
        a: "En partie seulement. Le droit espagnol ajoute des précisions sur la rétractation, la garantie et l'information que les modèles français ne couvrent pas.",
      },
      {
        q: "Faut-il joindre des documents à la première demande ?",
        a: "Non. Décrivez brièvement la situation ; nous demandons les documents une fois le besoin identifié.",
      },
    ],
    sources: [
      { label: "Loi espagnole sur la consommation, RDL 1/2007 (BOE, en espagnol)", url: SRC.trlgdcu },
      { label: "Loi 34/2002 sur le commerce électronique (BOE, en espagnol)", url: SRC.lssi },
      { label: "Agence espagnole de protection des données (AEPD)", url: SRC.aepd },
      { label: "Règlement (UE) 2019/1150, plateformes en ligne (EUR-Lex)", url: SRC.p2b.replace("/EN/", "/FR/") },
    ],
    related: ["amazon", "gpsr", "fiscal-rep"],
    esTools: ["auditoria-juridica-tienda-online"],
    quote: { service: "legal", need: "lawyer" },
    review: pendingIntl("Langues de travail confirmées le 29/11/2026 (ES, EN, FR, IT, DE, NL), sans niveau individuel affirmé. Relecture linguistique FR en attente."),
  },
  {
    key: "amazon",
    locale: "fr",
    slug: "vendre-sur-amazon-espagne",
    navLabel: "Vendre sur Amazon Espagne",
    keyword: "vendre sur Amazon Espagne / TVA Amazon Espagne",
    metaTitle: "Vendre sur Amazon Espagne : TVA, REP et conformité",
    metaDescription:
      "Le volet fiscal et juridique de la vente sur Amazon.es depuis la France : TVA avec FBA et Pan-européen, REP emballages, fiches RSGP et déclarations DAC7.",
    eyebrow: "Espagne · Amazon.es",
    h1: "Vendre sur Amazon Espagne depuis la France : fiscalité et conformité",
    intro:
      "Ouvrir Amazon.es depuis votre compte européen se fait en quelques clics. Ce que vous devez en Espagne dépend de l'endroit où se trouve votre stock, de qui expédie les commandes et de ce que vous vendez. Nous analysons votre modèle logistique et vous indiquons les démarches nécessaires avant votre première vente espagnole.",
    highlights: [
      "TVA selon FBA, EFN ou Pan-européen",
      "REP emballages pour les envois vers l'Espagne",
      "Informations RSGP sur vos fiches produit",
      "Rapprochement des rapports TVA d'Amazon et DAC7",
    ],
    forWhom: [
      "Vendeurs déjà présents sur Amazon.fr qui ajoutent l'Espagne",
      "Marques hors UE qui lancent leurs produits sur Amazon Europe",
      "Vendeurs dont Amazon déplace le stock vers des entrepôts espagnols",
    ],
    sections: [
      {
        h2: "Votre logistique décide de votre TVA",
        body: [
          "Avec le réseau logistique européen (EFN), votre stock reste en France et les commandes espagnoles sont des ventes à distance, en général déclarées via l'OSS. Avec le programme Pan-européen, Amazon peut stocker vos produits en Espagne, ce qui implique normalement une immatriculation à la TVA espagnole et la déclaration des transferts de stock.",
        ],
      },
      {
        h2: "Règles d'Amazon et règles de droit",
        body: [
          "Amazon demande certains numéros et documents avant d'activer des programmes ou des catégories : ce sont des exigences de la plateforme. Les obligations légales viennent du droit espagnol et européen et s'appliquent même si Amazon ne les demande pas. Nous faisons la distinction pour que vous sachiez ce qui est obligatoire.",
        ],
      },
      {
        h2: "Au-delà de la TVA",
        body: [
          "Vos obligations d'emballages en Espagne, les informations de sécurité sur vos fiches et la déclaration de vos ventes par Amazon aux administrations fiscales (DAC7) doivent concorder avec vos propres déclarations.",
        ],
      },
    ],
    scope: [
      "Analyse de votre modèle logistique et de la localisation du stock",
      "Immatriculation et déclarations de TVA espagnole si nécessaire",
      "Enregistrement des emballages et déclarations REP",
      "Revue RSGP de vos fiches pour l'Espagne",
      "Rapprochement des rapports de transactions TVA d'Amazon",
      "Réponses aux demandes d'Amazon ou de l'administration",
    ],
    documents: [
      "Rapports Seller Central (transactions TVA, stock par pays)",
      "Liste des produits et des emballages",
      "Immatriculations TVA et REP existantes",
    ],
    process: [
      { title: "Formulaire court", text: "Marketplaces, programme, stock et date de lancement." },
      { title: "Cartographie des obligations", text: "TVA, REP et règles produit pour l'Espagne, dans l'ordre." },
      { title: "Devis écrit", text: "Immatriculations et déclarations chiffrées à l'avance." },
      { title: "Lancement et suivi", text: "Démarches faites et calendrier des déclarations." },
    ],
    notThis:
      "Nous ne sommes pas affiliés à Amazon et ne gérons ni les comptes vendeurs ni la publicité. Nous traitons les obligations fiscales et juridiques liées à la vente sur Amazon.es.",
    provider,
    faqs: [
      {
        q: "Amazon collecte-t-il la TVA espagnole pour nous ?",
        a: "Seulement dans des cas précis, comme certaines ventes de vendeurs hors UE ou des importations de faible valeur. Sinon, c'est à vous de la déclarer.",
      },
      {
        q: "Peut-on exclure l'Espagne du programme Pan-européen ?",
        a: "Les règles du programme évoluent. Vérifiez les options en vigueur dans Seller Central avant l'activation et indiquez-nous votre choix.",
      },
      {
        q: "Faut-il une société espagnole pour vendre sur Amazon.es ?",
        a: "Non. La question est de savoir quelles démarches espagnoles votre modèle déclenche.",
      },
    ],
    sources: [
      { label: "Directive 2006/112/CE relative à la TVA (EUR-Lex)", url: SRC.vatDirective.replace("/EN/", "/FR/") },
      { label: "Loi 37/1992 sur la TVA espagnole (BOE, en espagnol)", url: SRC.liva },
      { label: "Décret royal 1055/2022 sur les emballages (BOE, en espagnol)", url: SRC.rd1055 },
      { label: "Amazon Seller Central Europe", url: SRC.amazonEs },
    ],
    related: ["vat", "packaging", "gpsr"],
    esTools: ["evaluador-amazon-fba"],
    quote: { service: "marketplace", need: "amazon" },
    review: pendingIntl("Relecture linguistique FR. Vérifier pays de stockage Pan-EU."),
  },
];
