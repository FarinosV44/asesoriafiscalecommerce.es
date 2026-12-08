/** Textos de la cabecera pública con sesión (los de «Acceder» y «Crear cuenta» siguen en HeaderCopy). Sin "use client": los usa el servidor (en-nav.ts). */
export type AccountCopy = {
  lang: "es" | "en";
  dashboard: string;
  dashboardHref: string;
  /** Nombre accesible del botón del avatar (abre el menú de cuenta). */
  menuLabel: string;
  /** «Plan: Control»: lo que lee el lector de pantalla donde la vista dice solo «Control». */
  planPrefix: string;
  links: { label: string; href: string }[];
  signOut: string;
};

export const esAccountCopy: AccountCopy = {
  lang: "es",
  dashboard: "Ir a mi panel",
  dashboardHref: "/app/",
  menuLabel: "Menú de la cuenta",
  planPrefix: "Plan",
  links: [
    { label: "Plan y facturación", href: "/app/plan/" },
    { label: "Ajustes de la cuenta", href: "/app/ajustes/" },
  ],
  signOut: "Cerrar sesión",
};

export const enAccountCopy: AccountCopy = {
  lang: "en",
  dashboard: "Go to my dashboard",
  dashboardHref: "/app/",
  menuLabel: "Account menu",
  planPrefix: "Plan",
  links: [
    { label: "Plan and billing", href: "/app/plan/" },
    { label: "Account settings", href: "/app/ajustes/" },
  ],
  signOut: "Sign out",
};
