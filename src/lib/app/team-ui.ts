import type { MemberRole, TeamRole } from "@/server/team/schema";

/**
 * Reglas puras de la pantalla de usuarios de la empresa (docs/TEAM.md). SOLO deciden qué controles se muestran: la autorización real
 * es de la base de datos (funciones `team_*` con el JWT de la persona), que vuelve a comprobar cada acción. Sin imports de servidor:
 * las usan los componentes de cliente y las pruebas.
 */

/** Roles que se pueden conceder, de mayor a menor. El owner es único y no se concede. */
const GRANTABLE: readonly TeamRole[] = ["admin", "member", "viewer"];

/** Owner y admin ven correos, invitaciones, plazas y traza, e invitan. */
export const canManageTeam = (role: MemberRole): boolean => role === "owner" || role === "admin";

/** Roles que `role` puede conceder: el owner, los tres; el admin, solo member y viewer (decisión 2 de docs/TEAM.md); el resto, ninguno. */
export function grantableRoles(role: MemberRole): TeamRole[] {
  if (role === "owner") return [...GRANTABLE];
  if (role === "admin") return GRANTABLE.filter((r) => r !== "admin");
  return [];
}

/** ¿Puede `role` cambiar el rol de ese miembro o quitarlo? Nunca al owner ni a sí mismo; el admin solo a member y viewer. */
export function canChangeMember(role: MemberRole, target: { role: MemberRole; isMe: boolean }): boolean {
  if (target.isMe || target.role === "owner") return false;
  if (role === "owner") return true;
  if (role === "admin") return target.role === "member" || target.role === "viewer";
  return false;
}

/**
 * ¿Puede `role` revocar una invitación con ese rol? Lo mismo que la base: el admin no revoca (ni reenvía) invitaciones de administración,
 * que solo gestiona el owner. Esa invitación se ve, pero sin botón.
 */
export const canRevoke = (role: MemberRole, inviteRole: TeamRole): boolean => grantableRoles(role).includes(inviteRole);

/** Todos salen de la empresa menos el owner (transferir la propiedad queda fuera). */
export const canLeave = (role: MemberRole): boolean => role !== "owner";

/** ¿Puede `role` reenviar una invitación con ese rol? Reenviar es invitar otra vez: el admin no concede admin. */
export const canResend = (role: MemberRole, inviteRole: TeamRole): boolean => grantableRoles(role).includes(inviteRole);

/**
 * Al reenviar hay que volver a escribir la dirección (la base solo guarda su huella y una pista: `l•••@acme.test`). Antes de enviar se
 * comprueba que lo escrito corresponde a la pista (primera letra y dominio), para no invitar sin querer a otra persona. Es una ayuda,
 * no una frontera: quien puede invitar puede invitar a cualquier dirección.
 */
export function emailMatchesHint(email: string, hint: string): boolean {
  const h = /^(.)•••@([^@]+)$/u.exec(hint.trim().toLowerCase());
  const e = email.trim().toLowerCase();
  const at = e.indexOf("@");
  if (!h || at < 1 || e.indexOf("@", at + 1) !== -1) return false;
  return Array.from(e.slice(0, at))[0] === h[1] && e.slice(at + 1) === h[2];
}

export type SeatState = "unlimited" | "available" | "full" | "unknown";

/** Plazas del plan: sin límite, con plazas libres, completas, o desconocidas (quien no gestiona no las ve). */
export function seatState(seats: { used: number; limit: number | null } | null): SeatState {
  if (!seats) return "unknown";
  if (seats.limit === null) return "unlimited";
  return seats.used >= seats.limit ? "full" : "available";
}

/**
 * Quién actuó en un evento de la traza: «system» si no hay autor (la baja de su cuenta revocó la invitación: no lo hizo una persona),
 * su nombre si sigue siendo miembro, o «former» (antiguo miembro) si ya no figura en la lista.
 */
export function actorKey(actorId: string | null, names: ReadonlyMap<string, string>): "system" | "former" | { name: string } {
  if (actorId === null) return "system";
  const name = names.get(actorId);
  return name ? { name } : "former";
}

const INVISIBLE = /[\p{Default_Ignorable_Code_Point}\p{Cf}\p{Cc}\p{Co}\p{Cn}]/gu;

/**
 * Nombre de una persona (texto que escribió ella) listo para mostrar: sin caracteres de dirección del texto, de control ni invisibles
 * (un U+202E invertiría lo que sigue en la pantalla) y con los espacios juntos. React ya lo escapa; esto evita que lo reordene.
 */
export function displayName(raw: string | null | undefined): string {
  return (raw ?? "").replace(/[\t\n\v\f\r\u2028\u2029]/g, " ").replace(INVISIBLE, "").replace(/\s{2,}/g, " ").trim();
}

/** Cómo se rotula a un miembro: su nombre, si no su correo, si no el texto de reserva; siempre saneado. */
export function memberLabel(m: { fullName: string | null; email: string | null }, fallback: string): string {
  return displayName(m.fullName) || displayName(m.email) || fallback;
}

const intl = (locale: string, withTime: boolean) =>
  new Intl.DateTimeFormat(locale, { timeZone: "Europe/Madrid", day: "numeric", month: "short", year: "numeric", ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}) });
const FORMATS = { en: { day: intl("en-GB", false), time: intl("en-GB", true) }, es: { day: intl("es-ES", false), time: intl("es-ES", true) } } as const;

/** Fecha en hora de Madrid, con idioma y zona fijos: el servidor y el navegador dan el mismo texto (sin desajuste de hidratación). */
export function formatTeamDate(iso: string, lang: "en" | "es", withTime = false): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return FORMATS[lang][withTime ? "time" : "day"].format(d);
}
