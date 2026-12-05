import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Textos del área privada /app/ (D-066): inglés (primer idioma) y español de España. Solo datos, sin imports de servidor, para
 * que los componentes de cliente puedan importarlo. Los textos de validación y los errores de acceso viven en `auth-copy.ts` y
 * se reutilizan tal cual (empresa, país, NIF-IVA, código TOTP, contraseña). Las etiquetas del menú están en `nav-config.ts`.
 */
export interface AppCopy {
  shell: {
    mainNav: string;
    openMenu: string;
    closeMenu: string;
    menu: string;
    homeLink: string;
  };
  home: {
    title: string;
    titleNamed: (company: string) => string;
    lead: string;
    companyTitle: string;
    company: string;
    country: string;
    vat: string;
    vatNone: string;
    edit: string;
    nextTitle: string;
    nextEmptyTitle: string;
    nextEmptyText: string;
    securityTitle: string;
    securityText: string;
    securityCta: string;
    securityOnTitle: string;
    securityOnText: string;
  };
  company: {
    fullName: string;
    fullNameHint: string;
    save: string;
    saving: string;
    saved: string;
    failed: string;
    vatDeclared: string;
  };
  onboarding: {
    title: string;
    lead: string;
    submit: string;
    googleNote: string;
    signOut: string;
  };
  settings: {
    title: string;
    lead: string;
    companyTitle: string;
    companyLead: string;
    accountTitle: string;
    accountEmail: string;
    accountSecurityLink: string;
    languageTitle: string;
    languageLead: string;
  };
  security: {
    title: string;
    lead: string;
    passwordTitle: string;
    passwordLead: string;
    passwordSubmit: string;
    passwordLinkSending: string;
    passwordLinkAgain: string;
    passwordLinkSent: (email: string) => string;
    mfaTitle: string;
    mfaOffLead: string;
    mfaOnLead: string;
    mfaStatus: string;
    mfaOff: string;
    mfaOn: string;
    mfaEnable: string;
    mfaStep1: string;
    mfaStep1Text: string;
    mfaStep2: string;
    mfaManual: string;
    mfaManualHint: string;
    mfaConfirm: string;
    mfaFactorsTitle: string;
    mfaFactorName: string;
    mfaFactorAdded: (date: string) => string;
    mfaDisableLabel: string;
    mfaDisableHint: string;
    mfaDisable: string;
    mfaEnabledNotice: string;
    mfaDisabledNotice: string;
    mfaUnavailable: string;
    mfaLoading: string;
    accessTitle: string;
    accessLead: string;
    lastSignIn: string;
    lastSignInUnknown: string;
    methods: string;
    methodNames: Record<"email" | "google" | "other", string>;
    signOutAllTitle: string;
    signOutAllText: string;
    signOutAll: string;
    signOutAllFailed: string;
  };
  notFound: { title: string; text: string; link: string };
  error: { title: string; text: string; retry: string };
}

const en: AppCopy = {
  shell: {
    mainNav: "Private area",
    openMenu: "Open menu",
    closeMenu: "Close",
    menu: "Menu",
    homeLink: "European Commerce Compliance home",
  },
  home: {
    title: "Home",
    titleNamed: (company) => `Welcome, ${company}`,
    lead: "This is your private workspace with European Commerce Compliance.",
    companyTitle: "Your company",
    company: "Company",
    country: "Country of establishment",
    vat: "VAT number",
    vatNone: "Not provided",
    edit: "Edit company details",
    nextTitle: "Next steps",
    nextEmptyTitle: "Your workspace is being built",
    nextEmptyText: "Country status, deadlines and registrations will appear here as soon as they are available. For now you can keep your company details and your account security up to date.",
    securityTitle: "Protect your account",
    securityText: "Add a second step when you sign in: a 6-digit code from an authenticator app.",
    securityCta: "Set up two-step verification",
    securityOnTitle: "Two-step verification is on",
    securityOnText: "Your account asks for a code from your authenticator app when you sign in.",
  },
  company: {
    fullName: "Your name",
    fullNameHint: "The person we should address. Optional.",
    save: "Save changes",
    saving: "Saving…",
    saved: "Changes saved.",
    failed: "We could not save your details. Please try again.",
    vatDeclared: "Declared by you. We do not check it against VIES at this stage.",
  },
  onboarding: {
    title: "Tell us about your company",
    lead: "We need these details to set up your workspace. You can change them later in Settings.",
    submit: "Save and continue",
    googleNote: "You signed in with Google, which does not share company details with us.",
    signOut: "Sign out",
  },
  settings: {
    title: "Settings",
    lead: "Your company details and your account.",
    companyTitle: "Company",
    companyLead: "These details identify your company in your workspace and in any engagement with us.",
    accountTitle: "Account",
    accountEmail: "Email address",
    accountSecurityLink: "Password, two-step verification and sign-in activity",
    languageTitle: "Language",
    languageLead: "The language of the platform and of the emails we send you.",
  },
  security: {
    title: "Security",
    lead: "Your password, two-step verification and sign-in activity.",
    passwordTitle: "Password",
    passwordLead: "We email you a link to set a new password. If you sign in with Google, this is also how you add a password. When you use the link, we sign you out of your other devices.",
    passwordSubmit: "Email me a link to set a new password",
    passwordLinkSending: "Sending…",
    passwordLinkAgain: "Send the link again",
    passwordLinkSent: (email) => `We have sent a link to ${email}. It works for a short time. If it does not arrive, check your spam folder.`,
    mfaTitle: "Two-step verification",
    mfaOffLead: "Add a second check when you sign in: besides your password, a 6-digit code from an app on your phone. It protects your account even if someone learns your password.",
    mfaOnLead: "When you sign in we ask for the code from your authenticator app.",
    mfaStatus: "Status:",
    mfaOff: "off",
    mfaOn: "on",
    mfaEnable: "Turn on two-step verification",
    mfaStep1: "1. Scan the QR code",
    mfaStep1Text: "Use an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password, Aegis…).",
    mfaStep2: "2. Enter the code the app shows",
    mfaManual: "Cannot scan it? Type the key by hand",
    mfaManualHint: "Key type: time-based. Treat it like a password and do not share it.",
    mfaConfirm: "Turn on",
    mfaFactorsTitle: "Authenticator apps",
    mfaFactorName: "Authenticator app",
    mfaFactorAdded: (date) => `added ${date}`,
    mfaDisableLabel: "6-digit code to turn it off",
    mfaDisableHint: "For your safety, turning it off needs a current code. Enter a current code from any of the apps listed above; turning it off removes all of them.",
    mfaDisable: "Turn off two-step verification",
    mfaEnabledNotice: "Two-step verification is on.",
    mfaDisabledNotice: "Two-step verification is off.",
    mfaUnavailable: "We could not load your two-step verification settings. Reload the page or try again later.",
    mfaLoading: "Loading…",
    accessTitle: "Sign-in activity",
    accessLead: "What we know about how you sign in.",
    lastSignIn: "Last sign-in",
    lastSignInUnknown: "Not available",
    methods: "Sign-in methods",
    methodNames: { email: "Email and password", google: "Google", other: "Other" },
    signOutAllTitle: "Sign out everywhere",
    signOutAllText: "Ends your session on every device, this one included. Use it if you lost a device or think someone else had access.",
    signOutAll: "Sign out of all devices",
    signOutAllFailed: "We could not sign you out of all devices, so your sessions are still open. Please try again.",
  },
  notFound: { title: "Page not found", text: "That page does not exist in your private area.", link: "Go to home" },
  error: { title: "Something went wrong", text: "We could not load this page. Try again in a moment.", retry: "Try again" },
};

const es: AppCopy = {
  shell: {
    mainNav: "Área privada",
    openMenu: "Abrir menú",
    closeMenu: "Cerrar",
    menu: "Menú",
    homeLink: "Inicio de European Commerce Compliance",
  },
  home: {
    title: "Inicio",
    titleNamed: (company) => `Te damos la bienvenida, ${company}`,
    lead: "Este es tu espacio privado con European Commerce Compliance.",
    companyTitle: "Tu empresa",
    company: "Empresa",
    country: "País de establecimiento",
    vat: "NIF-IVA",
    vatNone: "Sin indicar",
    edit: "Editar los datos de la empresa",
    nextTitle: "Siguientes pasos",
    nextEmptyTitle: "Estamos preparando tu espacio",
    nextEmptyText: "El estado por país, los plazos y los registros aparecerán aquí en cuanto estén disponibles. Mientras tanto, puedes mantener al día los datos de tu empresa y la seguridad de tu cuenta.",
    securityTitle: "Protege tu cuenta",
    securityText: "Añade un segundo paso al entrar: un código de 6 dígitos de una aplicación de autenticación.",
    securityCta: "Activar la verificación en dos pasos",
    securityOnTitle: "La verificación en dos pasos está activada",
    securityOnText: "Al entrar, tu cuenta pide el código de tu aplicación de autenticación.",
  },
  company: {
    fullName: "Tu nombre",
    fullNameHint: "La persona a quien nos dirigimos. Opcional.",
    save: "Guardar cambios",
    saving: "Guardando…",
    saved: "Cambios guardados.",
    failed: "No se han podido guardar tus datos. Inténtalo de nuevo.",
    vatDeclared: "Lo declaras tú. Por ahora no lo comprobamos en VIES.",
  },
  onboarding: {
    title: "Háblanos de tu empresa",
    lead: "Necesitamos estos datos para preparar tu espacio. Podrás cambiarlos después en Ajustes.",
    submit: "Guardar y continuar",
    googleNote: "Has entrado con Google, que no nos comparte datos de empresa.",
    signOut: "Cerrar sesión",
  },
  settings: {
    title: "Ajustes",
    lead: "Los datos de tu empresa y tu cuenta.",
    companyTitle: "Empresa",
    companyLead: "Estos datos identifican a tu empresa en tu espacio y en cualquier encargo con nosotros.",
    accountTitle: "Cuenta",
    accountEmail: "Correo electrónico",
    accountSecurityLink: "Contraseña, verificación en dos pasos y actividad de acceso",
    languageTitle: "Idioma",
    languageLead: "El idioma de la plataforma y de los correos que te enviamos.",
  },
  security: {
    title: "Seguridad",
    lead: "Tu contraseña, la verificación en dos pasos y la actividad de acceso.",
    passwordTitle: "Contraseña",
    passwordLead: "Te enviamos por correo un enlace para poner una contraseña nueva. Si entras con Google, así también añades una contraseña. Al usar el enlace cerramos tu sesión en tus otros dispositivos.",
    passwordSubmit: "Enviarme un enlace para poner una contraseña nueva",
    passwordLinkSending: "Enviando…",
    passwordLinkAgain: "Enviar el enlace otra vez",
    passwordLinkSent: (email) => `Hemos enviado un enlace a ${email}. Funciona durante poco tiempo. Si no llega, mira en la carpeta de spam.`,
    mfaTitle: "Verificación en dos pasos",
    mfaOffLead: "Añade una segunda comprobación al entrar: además de tu contraseña, un código de 6 dígitos de una aplicación del móvil. Protege tu cuenta aunque alguien conozca tu contraseña.",
    mfaOnLead: "Al entrar te pedimos el código de tu aplicación de autenticación.",
    mfaStatus: "Estado:",
    mfaOff: "desactivada",
    mfaOn: "activada",
    mfaEnable: "Activar la verificación en dos pasos",
    mfaStep1: "1. Escanea el código QR",
    mfaStep1Text: "Con una aplicación de autenticación (Google Authenticator, Microsoft Authenticator, 1Password, Aegis…).",
    mfaStep2: "2. Escribe el código que muestra la aplicación",
    mfaManual: "¿No puedes escanearlo? Escribe la clave a mano",
    mfaManualHint: "Tipo de clave: basada en tiempo. Trátala como una contraseña y no la compartas.",
    mfaConfirm: "Activar",
    mfaFactorsTitle: "Aplicaciones de autenticación",
    mfaFactorName: "Aplicación de autenticación",
    mfaFactorAdded: (date) => `añadida el ${date}`,
    mfaDisableLabel: "Código de 6 dígitos para desactivarla",
    mfaDisableHint: "Por seguridad, para desactivarla hace falta un código vigente. Vale el código de cualquiera de las aplicaciones de la lista; al desactivarla se quitan todas.",
    mfaDisable: "Desactivar la verificación en dos pasos",
    mfaEnabledNotice: "Verificación en dos pasos activada.",
    mfaDisabledNotice: "Verificación en dos pasos desactivada.",
    mfaUnavailable: "No hemos podido cargar los ajustes de la verificación en dos pasos. Recarga la página o inténtalo más tarde.",
    mfaLoading: "Cargando…",
    accessTitle: "Actividad de acceso",
    accessLead: "Lo que sabemos de cómo entras en tu cuenta.",
    lastSignIn: "Último acceso",
    lastSignInUnknown: "No disponible",
    methods: "Formas de acceso",
    methodNames: { email: "Correo y contraseña", google: "Google", other: "Otra" },
    signOutAllTitle: "Cerrar sesión en todas partes",
    signOutAllText: "Cierra tu sesión en todos los dispositivos, también en este. Úsalo si has perdido un dispositivo o crees que otra persona ha tenido acceso.",
    signOutAll: "Cerrar sesión en todos los dispositivos",
    signOutAllFailed: "No hemos podido cerrar la sesión en todos los dispositivos, así que tus sesiones siguen abiertas. Inténtalo de nuevo.",
  },
  notFound: { title: "Página no encontrada", text: "Esa página no existe en tu área privada.", link: "Ir a Inicio" },
  error: { title: "Algo ha fallado", text: "No hemos podido cargar esta página. Inténtalo de nuevo en un momento.", retry: "Reintentar" },
};

const CATALOGUE: Record<PlatformLang, AppCopy> = { en, es };

export const appCopy = (lang: PlatformLang): AppCopy => CATALOGUE[lang];
