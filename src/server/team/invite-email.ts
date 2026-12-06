import { site } from "@/content/site";
import { oneLine } from "@/server/email/escape";
import { renderEmailHtml, renderEmailText, type EmailContent, type EmailLang, type RenderOptions } from "@/server/email/layout";
import { formatMadridDateTime, type RenderedEmail } from "@/server/email/templates";
import type { TeamRole } from "./schema";

/**
 * Correo `entity_invite`: invitación a unirse a una empresa (docs/TEAM.md). Español de España e inglés natural (D-066): el idioma lo
 * elige quien invita (el de su sesión), porque de la persona invitada no sabemos nada (puede no tener cuenta).
 *
 * Seguridad del contenido: el nombre de la empresa y el de quien invita los escribe un usuario, así que se sanean (cleanUserText:
 * sin caracteres de dirección del texto, de control ni invisibles, sin «://» ni «www.» que un cliente de correo convertiría en
 * enlace ni dirección, recortados por caracteres Unicode) y la plantilla los escapa; van dentro de frases fijas. Los nombres salen de la base
 * (team_invite los devuelve), no del cliente. El único enlace es el de la invitación y su dominio es siempre `site.url`: esta
 * plantilla no acepta un origen (el logotipo y el enlace de inicio del diseño tampoco). El correo no lleva datos del invitado (no
 * los conocemos más que como destinatario) y el token solo está en el enlace.
 */
export interface EntityInviteInput {
  /** Nombre legal de la empresa (de entities.legal_name; texto de usuario). */
  companyName: string;
  role: TeamRole;
  /** Nombre de quien invita (profiles.full_name), si lo hay. Texto de usuario. */
  inviterName?: string | null;
  /** Cuándo caduca el enlace. */
  expiresAt: Date;
  /** Enlace completo `/invitacion/<token>/` (invitationUrl). */
  url: string;
}

/**
 * Saneado de texto escrito por un usuario que va dentro de un correo con nuestra marca (L4). En este orden: NFKC (las letras de
 * ancho completo pasan a ASCII y no esquivan lo siguiente); saltos de línea y tabuladores a espacio (separan palabras); fuera TODO
 * carácter Default_Ignorable (rellenos, selectores de variación, etiquetas), de formato (Cf: dirección del texto, ancho cero…), de
 * control (Cc, también C1), de uso privado (Co) y sin asignar (Cn), por clase Unicode y no con una lista a mano; el «@» se escribe
 * «(at)» y un punto entre letras que forma un dominio («acme.com») lleva un espacio detrás («acme. com»), de modo que ningún cliente de
 * correo lo convierte en enlace o dirección (los nombres normales —«S.L.», «e.V.», «Dr. Ana»— no cambian); «://» y «www.» también se
 * neutralizan; una línea; y se recorta por caracteres Unicode (nunca parte un par sustituto).
 */
const STRIP = /[\p{Default_Ignorable_Code_Point}\p{Cf}\p{Cc}\p{Co}\p{Cn}]/gu;
export function cleanUserText(s: string | null | undefined, max: number): string {
  const t = (s ?? "")
    .normalize("NFKC")
    // El punto ideográfico (U+3002; NFKC le lleva también el de medio ancho y el de forma vertical) hace de punto de dominio igual que «.».
    .replace(/\u3002/g, ".")
    .replace(/[\t\n\v\f\r\u2028\u2029]/g, " ")
    .replace(STRIP, "")
    .replace(/@/g, " (at) ")
    .replace(/:\/\//g, ": //")
    .replace(/www\./gi, "www ")
    .replace(/(?<=[\p{L}\p{N}])\.(?=\p{L}{2,})/gu, ". ");
  return Array.from(t.replace(/\s{2,}/g, " ")).slice(0, max).join("").trim();
}
const clean = cleanUserText;

const ROLE_LABEL: Record<EmailLang, Record<TeamRole, { name: string; can: string }>> = {
  es: {
    admin: { name: "administrador", can: "Podrás ver y editar los datos de la empresa y gestionar a los demás usuarios." },
    member: { name: "miembro", can: "Podrás ver y editar los datos de la empresa." },
    viewer: { name: "solo lectura", can: "Podrás consultar los datos de la empresa, sin modificarlos." },
  },
  en: {
    admin: { name: "admin", can: "You will be able to view and edit the company's data and manage the other users." },
    member: { name: "member", can: "You will be able to view and edit the company's data." },
    viewer: { name: "viewer (read-only)", can: "You will be able to view the company's data, but not change it." },
  },
};

export function renderEntityInviteEmail(input: EntityInviteInput, opts: RenderOptions = {}): RenderedEmail {
  const lang: EmailLang = opts.lang === "en" ? "en" : "es";
  const company = clean(input.companyName, 80) || (lang === "en" ? "a company" : "una empresa");
  const inviter = clean(input.inviterName, 60);
  const role = ROLE_LABEL[lang][input.role] ?? ROLE_LABEL[lang].viewer;
  const expires = formatMadridDateTime(input.expiresAt, lang);
  const o: RenderOptions = { ...opts, lang };

  const content: EmailContent =
    lang === "en"
      ? {
          preheader: "Accept the invitation before it expires.",
          heading: "You have been invited to join a team",
          paragraphs: [
            "Hello,",
            inviter
              ? `${inviter} has invited you to join ${company} on ${site.name}, as ${role.name}.`
              : `You have been invited to join ${company} on ${site.name}, as ${role.name}.`,
            role.can,
          ],
          card: { rows: [{ label: "Company", value: company }, { label: "Role", value: role.name }, { label: "Valid until", value: expires }] },
          primary: { label: "Accept the invitation", href: input.url },
          showFallbackUrl: true,
          note: "To accept, sign in with the account that uses this same email address (or create one if you don't have it yet). If you weren't expecting this invitation, ignore it: nothing happens and it expires on its own. The company and inviter names were written by the person inviting you; the only link in this email is the button.",
          reason: `You are receiving this email because someone invited this address to a team on ${site.name}. It is not marketing, and we won't write to you again unless you are invited again.`,
        }
      : {
          preheader: "Acepta la invitación antes de que caduque.",
          heading: "Te han invitado a un equipo",
          paragraphs: [
            "Hola:",
            inviter
              ? `${inviter} te ha invitado a unirte a ${company} en ${site.name}, con el rol de ${role.name}.`
              : `Te han invitado a unirte a ${company} en ${site.name}, con el rol de ${role.name}.`,
            role.can,
          ],
          card: { rows: [{ label: "Empresa", value: company }, { label: "Rol", value: role.name }, { label: "Válida hasta", value: expires }] },
          primary: { label: "Aceptar la invitación", href: input.url },
          showFallbackUrl: true,
          note: "Para aceptarla, entra con la cuenta que usa este mismo correo (créala si todavía no la tienes). Si no esperabas esta invitación, ignórala: no pasa nada y caduca sola. El nombre de la empresa y el de quien te invita los ha escrito esa persona; el único enlace de este correo es el botón.",
          reason: `Recibes este correo porque alguien ha invitado esta dirección a un equipo en ${site.name}. No es publicidad y no volveremos a escribirte salvo que te inviten de nuevo.`,
        };

  // Asunto fijo: el nombre de la empresa lo escribe quien invita y no debe salir en la vista previa del buzón.
  const subject =
    lang === "en"
      ? `You've been invited to join a team on ${site.name}`
      : `Te han invitado a un equipo en ${site.name}`;
  return { subject: oneLine(subject), html: renderEmailHtml(content, o), text: renderEmailText(content, o) };
}
