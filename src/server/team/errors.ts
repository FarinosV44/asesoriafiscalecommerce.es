/**
 * Errores explícitos de los usuarios de la empresa (TEAM). La base responde con mensajes estables (`team_*`, `plan_limit:seats`,
 * `hard_limit:*`, `permission denied`); aquí se traducen a códigos que las pantallas pueden tratar sin leer texto de Postgres. Lo que
 * se registra nunca lleva valores (correos, tokens, nombres): solo el código y, si es corto y sencillo, el principio del mensaje.
 */
export type TeamErrorCode =
  | "invalid" // datos no válidos (correo, rol, identificador, token mal formado de una invitación)
  | "forbidden" // sin permiso: no es de la empresa, no gestiona o falta el segundo factor (la base no distingue)
  | "invitation_not_found" // el enlace no corresponde a ninguna invitación (o el id no es de esa empresa)
  | "invitation_unavailable" // caducada, revocada o ya aceptada por otra cuenta (hint: expired, revoked, accepted)
  | "email_mismatch" // la cuenta no tiene el correo invitado, o no está verificado (hint: unverified)
  | "already_member" // ya es miembro de esa empresa
  | "seat_limit" // el plan no tiene más plazas (miembros + pendientes)
  | "limit_reached" // tope de abuso: 20 pendientes, 30 al día, 10 envíos por invitación, 3 correos por dirección y día en todo ECC
  | "resend_cooldown" // se reenvió hace menos de 60 s: esperar
  | "owner_protected" // el propietario no se degrada, no se quita y no sale
  | "self_change" // nadie cambia su propio rol ni se quita a sí mismo (para eso, salir)
  | "member_not_found"
  | "last_admin"
  | "privacy_not_accepted"
  | "unavailable"; // fallo de infraestructura: reintentar

export class TeamError extends Error {
  constructor(
    readonly code: TeamErrorCode,
    /** Pista no sensible de la base (estado de origen, campo), si la hay. */
    readonly hint?: string,
  ) {
    super(`team_${code}`);
    this.name = "TeamError";
  }
}

interface DbError {
  message?: string;
  code?: string;
  hint?: string;
}

const BY_MESSAGE: [RegExp, TeamErrorCode][] = [
  [/team_invalid_data/, "invalid"],
  [/team_invitation_not_found/, "invitation_not_found"],
  [/team_invitation_unavailable/, "invitation_unavailable"],
  [/team_email_mismatch/, "email_mismatch"],
  [/team_already_member/, "already_member"],
  [/plan_limit:seats/, "seat_limit"],
  // El tope por dirección es el mismo código genérico que los demás: no cuenta a quien invita si OTRA empresa invitó a esa dirección.
  [/hard_limit:team_invitations|team_resend_limit|team_address_limit/, "limit_reached"],
  [/team_resend_cooldown/, "resend_cooldown"],
  [/team_owner_protected/, "owner_protected"],
  [/team_self_change/, "self_change"],
  [/team_member_not_found/, "member_not_found"],
  [/team_last_admin/, "last_admin"],
  // LEGAL-2: la base exige las condiciones vigentes (terms_not_accepted) además de la política (privacy_not_accepted): para la persona es lo
  // mismo, y la pantalla enseña el enlace a /aceptar-condiciones/ con vuelta a la invitación.
  [/terms_not_accepted|privacy_not_accepted/, "privacy_not_accepted"],
  [/permission denied/, "forbidden"],
];

/** Solo mensajes cortos y sencillos van al registro; lo demás (comillas, @, paréntesis: podrían ser valores) sale como [redacted]. */
const scrub = (m: string) => (/^[A-Za-z0-9_ .:-]{1,80}$/.test(m) ? m : "[redacted]");

/** Traduce el error de una RPC. Las restricciones de fila (22023, 23xxx, 22P02) son datos no válidos; lo demás, indisponibilidad. */
export function teamErrorFrom(fn: string, error: DbError): TeamError {
  const message = error.message ?? "";
  for (const [re, code] of BY_MESSAGE) if (re.test(message)) return new TeamError(code, error.hint);
  if (error.code === "22023" || error.code === "23514" || error.code === "23505" || error.code === "22P02") return new TeamError("invalid");
  console.error("[team]", fn, error.code ?? "", scrub(message));
  return new TeamError("unavailable");
}
