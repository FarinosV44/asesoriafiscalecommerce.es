import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Textos de acceso de la plataforma (D-066): inglés (primer idioma) y español de España. Adaptados al mercado, no traducidos
 * palabra por palabra. Los formularios de cliente importan este módulo directamente (solo datos, sin imports de servidor).
 * Los mensajes de `validation` y `server` son los que devuelve la validación, en el navegador y en el servidor.
 */
export interface ValidationMessages {
  emailRequired: string;
  emailFormat: string;
  passwordRequired: string;
  currentPasswordRequired: string;
  passwordMin: (min: number, len: number) => string;
  passwordMax: (max: number) => string;
  companyRequired: string;
  companyTooLong: string;
  countryRequired: string;
  countryInvalid: string;
  vatFormat: string;
  totpRequired: string;
  totpFormat: string;
  consentContinue: string;
  /** Condiciones de uso y encargo de tratamiento (LEGAL-2), en /aceptar-condiciones/ (el alta ya no lleva casillas: D-072). */
  termsContinue: string;
  /** Declaración de uso empresarial o profesional (B2B). */
  businessContinue: string;
}

export interface ServerMessages {
  unavailable: string;
  tooMany: string;
  temporarilyUnavailable: string;
  failed: string;
  passwordRequirements: string;
  passwordChangeFailed: string;
  signInAgain: string;
}

export interface AuthCopy {
  common: {
    optional: string;
    showPassword: string;
    hidePassword: string;
    loading: string;
    chooseOption: string;
    /** Marcador del buscador y aviso sin resultados de los selectores con muchas opciones. */
    searchOptions: string;
    noOptionsFound: string;
    /** Aviso para lectores de pantalla al buscar en un selector; `{n}` es la cantidad de opciones. */
    resultsAvailable: string;
    newTab: string;
    skipToContent: string;
    backToSite: string;
    languageLabel: string;
    languageEn: string;
    languageEs: string;
    brand: string;
    signedInAs: string;
  };
  validation: ValidationMessages;
  server: ServerMessages;
  shell: { asideLabel: string; kicker: string; headline: string; points: string[] };
  fields: {
    email: string;
    password: string;
    newPassword: string;
    company: string;
    companyHint: string;
    country: string;
    countryPlaceholder: string;
    vat: string;
    vatHint: string;
    passwordHint: string;
    passwordLongEnough: string;
    passwordProgress: (len: number, min: number) => string;
    newPasswordHint: (min: number) => string;
    resetEmailHint: string;
  };
  signin: { title: string; lead: string; footer: [string, string]; deleted: string; unavailable: string; submit: string; forgot: string; googleNote: string; googleNoteNew: string; or: string };
  signup: {
    title: string;
    lead: string;
    footer: [string, string];
    unavailable: string;
    submit: string;
    yourCompany: string;
    yourAccount: string;
    googleNote: string;
    /** Nota informativa del alta (D-072: sin casillas; todo se acepta en /aceptar-condiciones/ tras confirmar el correo). */
    legalNote: (terms: string, dpa: string, privacy: string) => [string, string, string, string, string, string, string];
  };
  google: { button: string; busy: string; failed: string; separator: string };
  urlErrors: Record<"enlace" | "google" | "google_cancelado", string>;
  verify: { title: string; sent: (email: string) => [string, string, string]; steps: string[]; openMail: string; resend: string; resendNote: string; resending: string; wait: (s: number) => string; resent: string; resendFailed: string; resendLimit: string; wrongEmail: string; spam: string };
  consent: {
    label: (legal: string, privacy: string) => [string, string, string, string, string];
    legal: string;
    privacy: string;
    /** Condiciones de uso y encargo de tratamiento (una sola versión, TERMS_VERSION). */
    contract: { label: (terms: string, dpa: string) => [string, string, string, string, string]; terms: string; dpa: string };
    /** Declaración de que se usa la plataforma en el ámbito de una actividad empresarial o profesional. */
    business: string;
  };
  protection: { controller: string; purpose: string; purposeText: string; basis: string; basisText: string; rights: string; rightsText: string; more: string; policy: string };
  reset: { title: string; lead: string; footer: [string, string]; submit: string; sentTitle: string; sentText: string };
  newPassword: { title: string; lead: string; submit: string; failed: string };
  confirm: {
    invalidTitle: string;
    invalidText: string;
    signinLink: string;
    resetLink: string;
    pageTitle: string;
    signupTitle: string;
    signupLead: string;
    recoveryTitle: string;
    recoveryLead: string;
    signupButton: string;
    recoveryButton: string;
    againSignup: string;
    againRecovery: string;
    expired: string;
  };
  accept: { title: string; lead: string; signedInAs: string; submit: string; rejected: string; decline: (email: string) => [string, string, string]; signOut: string; mailSubject: string };
  mfa: { title: string; lead: string; code: string; codeHint: string; verify: string; checking: string; loadingFactor: string; loadFailed: string; enrolTitle: string; enrolLead: string; scan: string; manualKey: string; enrolCode: string; enrolSubmit: string; enrolSkip: string; enrolDone: string; enrolFailed: string; qrAlt: string; start: string; starting: string; cancel: string; friendlyName: string };
  /** Contraseña de emergencia del segundo factor de los administradores (D-085): solo la ve quien es administrador y le falta ese paso. */
  backup: { title: string; lead: string; prompt: string; link: string; back: string; label: string; help: string; submit: string; checking: string; failed: string; locked: string; enrol: string };
  errors: { invalidCredentials: string; alreadyRegistered: string; passwordPolicy: string; rate: string; generic: string; mfaInvalid: string; mfaRate: string; mfaAal: string };
  signOutLabel: string;
  notFound: { title: string; text: string; link: string };
}

const en: AuthCopy = {
  common: {
    optional: "(optional)",
    showPassword: "Show password",
    hidePassword: "Hide password",
    loading: "One moment…",
    chooseOption: "Choose an option",
    searchOptions: "Search…",
    noOptionsFound: "No results",
    resultsAvailable: "Results available: {n}",
    newTab: "(opens in a new tab)",
    skipToContent: "Skip to content",
    backToSite: "European Commerce Compliance home",
    languageLabel: "Language",
    languageEn: "English",
    languageEs: "Español",
    brand: "European Commerce Compliance",
    signedInAs: "You are signed in as",
  },
  validation: {
    emailRequired: "Enter your email address.",
    emailFormat: "Check the email address: it should look like name@company.com.",
    passwordRequired: "Choose a password.",
    currentPasswordRequired: "Enter your password.",
    passwordMin: (min, len) => `Your password needs at least ${min} characters (it has ${len}).`,
    passwordMax: (max) => `Your password is too long: ${max} bytes at most (accented letters count double).`,
    companyRequired: "Enter your company name.",
    companyTooLong: "The company name can have 160 characters at most.",
    countryRequired: "Choose the country where your company is established.",
    countryInvalid: "Choose a country from the list.",
    vatFormat: "Check the VAT number: letters and digits only, 2 to 20 characters (spaces and dashes are fine).",
    totpRequired: "Enter the 6-digit code from your authenticator app.",
    totpFormat: "The code has 6 digits, no letters.",
    consentContinue: "To continue you need to accept the legal notice and the privacy notice.",
    termsContinue: "To continue you need to accept the terms of use and the data processing agreement.",
    businessContinue: "To continue you need to confirm that you use the platform for a business or professional activity.",
  },
  server: {
    unavailable: "Sign-in is not available in this environment.",
    tooMany: "Too many attempts. Please wait a few minutes.",
    temporarilyUnavailable: "This is temporarily unavailable. Please try again later.",
    failed: "We could not complete that. Please try again.",
    passwordRequirements: "That password does not meet the security requirements.",
    passwordChangeFailed: "We could not change the password. Request a new link.",
    signInAgain: "We could not complete that. Sign in again and retry.",
  },
  shell: {
    asideLabel: "Why create an account",
    kicker: "European Commerce Compliance",
    headline: "Sell across Europe, with your paperwork in order.",
    points: [
      "Free diagnosis of your VAT, OSS, EPR and product obligations by country.",
      "Two-step verification to protect your account.",
      "Nothing is filed on your behalf without your written instruction.",
    ],
  },
  fields: {
    email: "Email address",
    password: "Password",
    newPassword: "New password",
    company: "Company name",
    companyHint: "The legal name of the business that sells.",
    country: "Country of establishment",
    countryPlaceholder: "Choose a country",
    vat: "VAT number",
    vatHint: "If you have one, with its country prefix. You can add it later.",
    passwordHint: "A passphrase you can remember works well.",
    passwordLongEnough: "Long enough",
    passwordProgress: (len, min) => `${len} of ${min} characters`,
    newPasswordHint: (min) => `At least ${min} characters.`,
    resetEmailHint: "The email address you signed up with.",
  },
  signin: {
    title: "Sign in",
    lead: "Your countries, registrations and deadlines, where you left them.",
    footer: ["New here?", "Create an account"],
    deleted: "Your account has been deleted. Any subscription has been cancelled and your data removed. We keep only the records that billing and tax law require us to hold, and nothing else.",
    unavailable: "Sign-in is not open in this environment yet.",
    submit: "Sign in",
    forgot: "Forgot your password?",
    googleNote: "If you do not have an account yet, one will be created when you continue. ",
    googleNoteNew: "Before you enter we will ask you to accept the terms of use, the data processing agreement and the privacy notice.",
    or: "or with your email",
  },
  signup: {
    title: "Create your account",
    lead: "Free to start. Tell us where your company is established and we will tailor the checklist to you.",
    footer: ["Already registered?", "Sign in"],
    unavailable: "Registration is not open in this environment yet.",
    submit: "Create account",
    yourCompany: "Your company",
    yourAccount: "Your account",
    googleNote: "Before you enter we will ask you to accept the terms of use, the data processing agreement and the privacy notice.",
    legalNote: (terms, dpa, privacy) => ["After you confirm your email, and before you use the platform, we will ask you to accept the ", terms, ", the ", dpa, " and the ", privacy, "."],
  },
  google: { button: "Continue with Google", busy: "Opening Google…", failed: "We could not open Google. Try again or use your email.", separator: "or with your email" },
  urlErrors: {
    enlace: "The link has expired or has already been used. Sign in with your email or request a new one.",
    google: "We could not sign you in with Google. Try again or sign in with your email.",
    google_cancelado: "You cancelled the Google sign-in. You can try again or sign in with your email.",
  },
  verify: {
    title: "Check your email",
    sent: (email) => ["We have sent a link to ", email, " to confirm your account."],
    steps: ["Open the email from European Commerce Compliance.", "Click the link to confirm your account.", "You will land in your workspace to finish setting it up."],
    openMail: "Open my inbox",
    resend: "Resend the email",
    resendNote: "If you resend the email, the link will ask you to choose a new password: the one you typed here stops working.",
    resending: "Sending…",
    wait: (s) => `You can resend it in ${s} s.`,
    resent: "Email sent again. Check your spam folder too.",
    resendFailed: "We could not resend the email. Please try again in a moment.",
    resendLimit: "You have requested too many emails. Wait a few minutes before trying again.",
    wrongEmail: "I used the wrong email address",
    spam: "If it does not arrive within a few minutes, look in your spam or junk folder.",
  },
  consent: {
    label: (legal, privacy) => ["I have read and accept the ", legal, " and the ", privacy, "."],
    legal: "legal notice",
    privacy: "privacy notice",
    contract: {
      label: (terms, dpa) => ["I have read and accept the ", terms, " and the ", dpa, "."],
      terms: "terms of use",
      dpa: "data processing agreement",
    },
    business: "I confirm that I will use the platform in the course of a business or professional activity, not as a consumer.",
  },
  protection: {
    controller: "Controller:",
    purpose: "Purpose:",
    purposeText: "managing your account and providing the service.",
    basis: "Legal basis:",
    basisText: "the contract (Art. 6(1)(b) GDPR).",
    rights: "Rights:",
    rightsText: "access, erasure and your other rights, at",
    more: "More information in the",
    policy: "privacy notice",
  },
  reset: {
    title: "Reset your password",
    lead: "We will email you a link to choose a new one.",
    footer: ["Remembered it?", "Back to sign in"],
    submit: "Send the link",
    sentTitle: "Check your email",
    sentText: "If an account exists for that address, you will receive a link to choose a new password.",
  },
  newPassword: { title: "Choose a new password", lead: "Pick a password you do not use anywhere else.", submit: "Save password", failed: "We could not change the password. Request a new link." },
  confirm: {
    pageTitle: "Confirm link",
    invalidTitle: "Link not valid",
    invalidText: "The link is not valid or is incomplete. Copy the whole link from the email, or request a new one.",
    signinLink: "Sign in",
    resetLink: "Reset your password",
    signupTitle: "Confirm your account",
    signupLead: "Press the button to confirm your email address and sign in.",
    recoveryTitle: "Choose a new password",
    recoveryLead: "Press the button to continue and choose your new password.",
    signupButton: "Confirm my account",
    recoveryButton: "Continue to change my password",
    againSignup: "Go to sign in",
    againRecovery: "Request another link",
    expired: "The link has expired or has already been used. Request a new one.",
  },
  accept: {
    title: "Before you continue",
    lead: "To use your account you need to accept our terms of use and data processing agreement, and confirm that you act as a business. We ask again whenever they change.",
    signedInAs: "You are signed in as",
    submit: "Accept and continue",
    rejected: "We could not record your acceptance. Please try again; if it keeps failing, sign out and sign in again.",
    decline: (email) => ["If you prefer not to accept, we will not use your account: sign out. To have the data it was created with deleted, write to ", email, "."],
    signOut: "Sign out",
    mailSubject: "Delete my account",
  },
  mfa: {
    title: "Verify it is you",
    lead: "Enter the code from your authenticator app to continue.",
    code: "Verification code",
    codeHint: "The 6 digits shown in your authenticator app. They change every 30 seconds.",
    verify: "Verify",
    checking: "Checking…",
    loadingFactor: "Loading…",
    loadFailed: "We could not load the verification. Sign in again with your password.",
    enrolTitle: "Turn on two-step verification",
    enrolLead: "Scan the QR code with an authenticator app, then enter the 6-digit code it shows.",
    scan: "Scan this QR code with your authenticator app.",
    manualKey: "Or type this key into the app:",
    enrolCode: "Code from the app",
    enrolSubmit: "Turn on",
    enrolSkip: "Not now",
    enrolDone: "Two-step verification is on.",
    enrolFailed: "We could not start the setup. Try again.",
    qrAlt: "QR code to add this account to your authenticator app",
    start: "Start setup",
    starting: "Preparing…",
    cancel: "Cancel",
    friendlyName: "Authenticator app",
  },
  backup: {
    title: "Emergency password",
    lead: "It replaces the code from your authenticator app, only to enter the administration area.",
    prompt: "Cannot use the code?",
    link: "Use the emergency password",
    back: "Back to the verification code",
    label: "Emergency password",
    help: "Only for administrators who cannot use the code. Every attempt is recorded.",
    submit: "Continue with the emergency password",
    checking: "Checking…",
    failed: "We could not verify it. Check the password and try again.",
    locked: "Too many attempts. Wait 15 minutes and try again.",
    enrol: "Set up two-step verification",
  },
  errors: {
    invalidCredentials: "The email address or the password is not correct.",
    alreadyRegistered: "An account with that email already exists. Try signing in.",
    passwordPolicy: "That password does not meet the security requirements.",
    rate: "Too many attempts. Please wait a few minutes.",
    generic: "We could not complete that. Please try again.",
    mfaInvalid: "The code is not correct or has expired. Wait for the next one and try again.",
    mfaRate: "Too many attempts. Please wait a few minutes.",
    mfaAal: "Confirm it is you with a code to make this change.",
  },
  signOutLabel: "Sign out",
  notFound: { title: "Page not found", text: "That page does not exist.", link: "Go to sign in" },
};

const es: AuthCopy = {
  common: {
    optional: "(opcional)",
    showPassword: "Mostrar contraseña",
    hidePassword: "Ocultar contraseña",
    loading: "Un momento…",
    chooseOption: "Elige una opción",
    searchOptions: "Buscar…",
    noOptionsFound: "Sin resultados",
    resultsAvailable: "Resultados disponibles: {n}",
    newTab: "(se abre en una pestaña nueva)",
    skipToContent: "Saltar al contenido",
    backToSite: "Inicio de European Commerce Compliance",
    languageLabel: "Idioma",
    languageEn: "English",
    languageEs: "Español",
    brand: "European Commerce Compliance",
    signedInAs: "Has entrado como",
  },
  validation: {
    emailRequired: "Escribe tu correo electrónico.",
    emailFormat: "Revisa el correo: debe tener el formato nombre@empresa.com.",
    passwordRequired: "Elige una contraseña.",
    currentPasswordRequired: "Escribe tu contraseña.",
    passwordMin: (min, len) => `La contraseña necesita al menos ${min} caracteres (ahora tiene ${len}).`,
    passwordMax: (max) => `La contraseña es demasiado larga: como máximo ${max} bytes (las tildes y las eñes cuentan doble).`,
    companyRequired: "Escribe el nombre de tu empresa.",
    companyTooLong: "El nombre de la empresa puede tener 160 caracteres como máximo.",
    countryRequired: "Elige el país donde está establecida tu empresa.",
    countryInvalid: "Elige un país de la lista.",
    vatFormat: "Revisa el NIF-IVA: solo letras y cifras, de 2 a 20 caracteres (los espacios y los guiones no importan).",
    totpRequired: "Escribe el código de 6 dígitos de tu aplicación.",
    totpFormat: "El código tiene 6 dígitos, sin letras.",
    consentContinue: "Para continuar tienes que aceptar el aviso legal y la política de privacidad.",
    termsContinue: "Para continuar tienes que aceptar las condiciones de uso y el encargo de tratamiento.",
    businessContinue: "Para continuar tienes que declarar que usas la plataforma en el ámbito de una actividad empresarial o profesional.",
  },
  server: {
    unavailable: "El acceso no está disponible en este entorno.",
    tooMany: "Demasiados intentos. Espera unos minutos.",
    temporarilyUnavailable: "Ahora mismo no está disponible. Inténtalo de nuevo más tarde.",
    failed: "No se ha podido completar. Inténtalo de nuevo.",
    passwordRequirements: "La contraseña no cumple los requisitos de seguridad.",
    passwordChangeFailed: "No se ha podido cambiar la contraseña. Pide un enlace nuevo.",
    signInAgain: "No se ha podido completar. Vuelve a entrar e inténtalo de nuevo.",
  },
  shell: {
    asideLabel: "Por qué crear una cuenta",
    kicker: "European Commerce Compliance",
    headline: "Vende en Europa con tus obligaciones en orden.",
    points: [
      "Diagnóstico gratuito de tus obligaciones de IVA, OSS, EPR y producto por país.",
      "Verificación en dos pasos para proteger tu cuenta.",
      "No presentamos nada en tu nombre sin tu instrucción por escrito.",
    ],
  },
  fields: {
    email: "Correo electrónico",
    password: "Contraseña",
    newPassword: "Contraseña nueva",
    company: "Nombre de la empresa",
    companyHint: "La razón social de la empresa que vende.",
    country: "País de establecimiento",
    countryPlaceholder: "Elige un país",
    vat: "NIF-IVA",
    vatHint: "Si lo tienes, con el prefijo del país. Puedes añadirlo después.",
    passwordHint: "Una frase fácil de recordar vale.",
    passwordLongEnough: "Longitud suficiente",
    passwordProgress: (len, min) => `${len} de ${min} caracteres`,
    newPasswordHint: (min) => `Mínimo ${min} caracteres.`,
    resetEmailHint: "El correo con el que te registraste.",
  },
  signin: {
    title: "Entra en tu cuenta",
    lead: "Tus países, registros y plazos, donde los dejaste.",
    footer: ["¿No tienes cuenta?", "Créala"],
    deleted: "Tu cuenta se ha borrado. Hemos cancelado tu suscripción, si la tenías, y eliminado tus datos. Solo conservamos, bloqueado y por obligación legal, lo que exige la normativa de facturación.",
    unavailable: "El acceso todavía no está abierto en este entorno.",
    submit: "Entrar",
    forgot: "¿Has olvidado tu contraseña?",
    googleNote: "Si aún no tienes cuenta, se creará al continuar. ",
    googleNoteNew: "Antes de entrar te pediremos que aceptes las condiciones de uso, el encargo de tratamiento y la política de privacidad.",
    or: "o con tu correo",
  },
  signup: {
    title: "Crea tu cuenta",
    lead: "Gratis para empezar. Dinos dónde está establecida tu empresa y adaptaremos la lista de tareas.",
    footer: ["¿Ya tienes cuenta?", "Entra"],
    unavailable: "El registro todavía no está abierto en este entorno.",
    submit: "Crear cuenta",
    yourCompany: "Tu empresa",
    yourAccount: "Tu cuenta",
    googleNote: "Antes de entrar te pediremos que aceptes las condiciones de uso, el encargo de tratamiento y la política de privacidad.",
    legalNote: (terms, dpa, privacy) => ["Cuando confirmes tu correo, y antes de usar la plataforma, te pediremos que aceptes las ", terms, ", el ", dpa, " y la ", privacy, "."],
  },
  google: { button: "Continuar con Google", busy: "Abriendo Google…", failed: "No hemos podido abrir Google. Inténtalo de nuevo o usa tu correo.", separator: "o con tu correo" },
  urlErrors: {
    enlace: "El enlace ha caducado o ya se ha usado. Entra con tu correo o pide uno nuevo.",
    google: "No hemos podido iniciar sesión con Google. Inténtalo de nuevo o entra con tu correo.",
    google_cancelado: "Has cancelado el acceso con Google. Puedes volver a intentarlo o entrar con tu correo.",
  },
  verify: {
    title: "Revisa tu correo",
    sent: (email) => ["Te hemos enviado un enlace a ", email, " para confirmar tu cuenta."],
    steps: ["Abre el correo de European Commerce Compliance.", "Pulsa el enlace para confirmar la cuenta.", "Entrarás en tu área para terminar de configurarla."],
    openMail: "Abrir mi correo",
    resend: "Reenviar el correo",
    resendNote: "Si lo reenvías, el enlace te pedirá elegir una contraseña nueva: la que has escrito aquí dejará de valer.",
    resending: "Enviando…",
    wait: (s) => `Podrás reenviarlo en ${s} s.`,
    resent: "Correo reenviado. Revisa también el spam.",
    resendFailed: "No se ha podido reenviar el correo. Inténtalo de nuevo en un momento.",
    resendLimit: "Has pedido demasiados correos. Espera unos minutos antes de volver a intentarlo.",
    wrongEmail: "Me he equivocado de correo",
    spam: "Si no lo ves en unos minutos, mira en la carpeta de spam o correo no deseado.",
  },
  consent: {
    label: (legal, privacy) => ["He leído y acepto el ", legal, " y la ", privacy, "."],
    legal: "aviso legal",
    privacy: "política de privacidad",
    contract: {
      label: (terms, dpa) => ["He leído y acepto las ", terms, " y el ", dpa, "."],
      terms: "condiciones de uso",
      dpa: "encargo de tratamiento",
    },
    business: "Declaro que usaré la plataforma en el ámbito de una actividad empresarial o profesional, y no como consumidor.",
  },
  protection: {
    controller: "Responsable:",
    purpose: "Finalidad:",
    purposeText: "gestionar tu cuenta y prestarte el servicio.",
    basis: "Base jurídica:",
    basisText: "el contrato (art. 6.1.b RGPD).",
    rights: "Derechos:",
    rightsText: "acceso, supresión y demás, en",
    more: "Más información en la",
    policy: "política de privacidad",
  },
  reset: {
    title: "Recupera tu contraseña",
    lead: "Te enviaremos un enlace para crear una nueva.",
    footer: ["¿Ya la recuerdas?", "Vuelve a entrar"],
    submit: "Enviar enlace",
    sentTitle: "Revisa tu correo",
    sentText: "Si existe una cuenta con ese correo, recibirás un enlace para crear una contraseña nueva.",
  },
  newPassword: { title: "Elige una contraseña nueva", lead: "Usa una que no tengas en ningún otro sitio.", submit: "Guardar contraseña", failed: "No se ha podido cambiar la contraseña. Pide un enlace nuevo." },
  confirm: {
    pageTitle: "Confirmar enlace",
    invalidTitle: "Enlace no válido",
    invalidText: "El enlace no es válido o está incompleto. Copia el enlace completo del correo o pide uno nuevo.",
    signinLink: "Entrar",
    resetLink: "Crear una contraseña nueva",
    signupTitle: "Confirma tu cuenta",
    signupLead: "Pulsa el botón para confirmar tu correo y entrar en tu cuenta.",
    recoveryTitle: "Crea una contraseña nueva",
    recoveryLead: "Pulsa el botón para continuar y elegir tu contraseña nueva.",
    signupButton: "Confirmar mi cuenta",
    recoveryButton: "Continuar para cambiar la contraseña",
    againSignup: "Volver a entrar",
    againRecovery: "Pedir otro enlace",
    expired: "El enlace ha caducado o ya se ha usado. Pide uno nuevo.",
  },
  accept: {
    title: "Antes de continuar",
    lead: "Para usar tu cuenta tienes que aceptar las condiciones de uso y el encargo de tratamiento, y declarar que actúas como empresa o profesional. Te lo volveremos a pedir cuando cambien.",
    signedInAs: "Has entrado como",
    submit: "Aceptar y continuar",
    rejected: "No hemos podido registrar tu aceptación. Inténtalo de nuevo; si sigue fallando, cierra la sesión y vuelve a entrar.",
    decline: (email) => ["Si no quieres aceptar las condiciones, no usaremos tu cuenta: cierra la sesión. Para que eliminemos los datos con los que se creó, escribe a ", email, "."],
    signOut: "Cerrar sesión",
    mailSubject: "Baja de mi cuenta",
  },
  mfa: {
    title: "Verifica tu identidad",
    lead: "Introduce el código de tu aplicación de autenticación para continuar.",
    code: "Código de verificación",
    codeHint: "Los 6 dígitos que muestra tu aplicación de autenticación. Cambian cada 30 segundos.",
    verify: "Verificar",
    checking: "Comprobando…",
    loadingFactor: "Cargando…",
    loadFailed: "No se ha podido cargar la verificación. Vuelve a entrar con tu contraseña.",
    enrolTitle: "Activa la verificación en dos pasos",
    enrolLead: "Escanea el código QR con una aplicación de autenticación y escribe el código de 6 dígitos que te muestra.",
    scan: "Escanea este código QR con tu aplicación de autenticación.",
    manualKey: "O escribe esta clave en la aplicación:",
    enrolCode: "Código de la aplicación",
    enrolSubmit: "Activar",
    enrolSkip: "Ahora no",
    enrolDone: "La verificación en dos pasos está activada.",
    enrolFailed: "No se ha podido empezar la activación. Inténtalo de nuevo.",
    qrAlt: "Código QR para añadir esta cuenta a tu aplicación de autenticación",
    start: "Empezar",
    starting: "Preparando…",
    cancel: "Cancelar",
    friendlyName: "Aplicación de autenticación",
  },
  backup: {
    title: "Contraseña de emergencia",
    lead: "Sustituye al código de tu aplicación de autenticación solo para entrar en la administración.",
    prompt: "¿No puedes usar el código?",
    link: "Usar la contraseña de emergencia",
    back: "Volver al código de verificación",
    label: "Contraseña de emergencia",
    help: "Solo para administradores que no pueden usar el código. Cada intento queda registrado.",
    submit: "Continuar con la contraseña de emergencia",
    checking: "Comprobando…",
    failed: "No se ha podido verificar. Comprueba la contraseña e inténtalo de nuevo.",
    locked: "Demasiados intentos. Espera 15 minutos y vuelve a probar.",
    enrol: "Activar la verificación en dos pasos",
  },
  errors: {
    invalidCredentials: "El correo o la contraseña no son correctos.",
    alreadyRegistered: "Ya existe una cuenta con ese correo. Prueba a entrar.",
    passwordPolicy: "La contraseña no cumple los requisitos de seguridad.",
    rate: "Demasiados intentos. Espera unos minutos.",
    generic: "No se ha podido completar. Inténtalo de nuevo.",
    mfaInvalid: "El código no es correcto o ha caducado. Espera al siguiente y vuelve a probar.",
    mfaRate: "Demasiados intentos. Espera unos minutos.",
    mfaAal: "Confirma tu identidad con un código para hacer este cambio.",
  },
  signOutLabel: "Cerrar sesión",
  notFound: { title: "Página no encontrada", text: "Esa página no existe.", link: "Volver a entrar" },
};

const CATALOGUE: Record<PlatformLang, AuthCopy> = { en, es };

export const authCopy = (lang: PlatformLang): AuthCopy => CATALOGUE[lang];
