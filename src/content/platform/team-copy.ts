import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Textos de los usuarios de la empresa (unidad TEAM, docs/TEAM.md): la pantalla `/app/ajustes/usuarios/` y la página de la invitación
 * `/invitacion/continuar/`. Inglés (primer idioma, D-066) y español de España. Solo datos, sin imports de servidor: los componentes de
 * cliente lo importan directamente. Ningún mensaje repite texto de la base de datos: cada código cerrado de `actions-core.ts` tiene
 * el suyo. Nada de marcadores de futuro (D-069): si el plan no tiene plazas, se ofrece ver los planes.
 */
type Role = "owner" | "admin" | "member" | "viewer";
type Status = "pending" | "accepted" | "revoked" | "expired";
type EventAction = "invite" | "reinvite" | "revoke" | "accept" | "role_change" | "remove" | "leave";

export interface TeamCopy {
  pageTitle: string;
  lead: string;
  back: string;
  role: Record<Role, string>;
  roleHelp: Record<Exclude<Role, "owner">, string>;
  you: string;
  seats: {
    title: string;
    used: (used: number, limit: number) => string;
    unlimited: (used: number) => string;
    freeLeft: (n: number) => string;
    fullTitle: string;
    fullText: string;
    seePlans: string;
  };
  invite: {
    title: string;
    lead: string;
    email: string;
    emailHint: string;
    role: string;
    submit: string;
    sending: string;
    emailInvalid: string;
    fullDisabled: string;
  };
  members: { title: string; empty: string; joined: (date: string) => string; email: string; noName: string; saveRole: string; saving: string; roleFor: (name: string) => string; remove: string; removeConfirm: (name: string) => string; removeCasesNotice: string; removeYes: string; cancel: string };
  invitations: {
    title: string;
    lead: string;
    empty: string;
    status: Record<Status, string>;
    sentOn: (date: string, count: number) => string;
    expiresOn: (date: string) => string;
    invitedBy: (name: string) => string;
    resend: string;
    resendFor: (hint: string) => string;
    resendLead: (hint: string) => string;
    resendEmail: string;
    resendHintMismatch: string;
    resendSubmit: string;
    revoke: string;
    revokeConfirm: string;
    revokeYes: string;
    cancel: string;
    former: string;
  };
  activity: {
    title: string;
    lead: string;
    empty: string;
    showAll: (n: number) => string;
    system: string;
    former: string;
    action: Record<EventAction, (actor: string, target: string, role: string) => string>;
    unknownTarget: string;
    unknownInvitation: string;
  };
  leave: { title: string; lead: string; button: string; confirm: string; casesNotice: string; confirmYes: string; cancel: string; ownerNote: string };
  notices: {
    sent: (email: string) => string;
    resent: (email: string) => string;
    notSent: (email: string) => string;
    duplicate: (email: string) => string;
    suppressed: string;
    revoked: string;
    revokedAlready: string;
    roleChanged: string;
    roleUnchanged: string;
    removed: string;
    removedAlready: string;
    left: string;
  };
  errors: Record<"invalid" | "forbidden" | "invitation_not_found" | "invitation_unavailable" | "email_mismatch" | "already_member" | "seat_limit" | "limit_reached" | "resend_cooldown" | "owner_protected" | "self_change" | "member_not_found" | "last_admin" | "privacy_not_accepted" | "unavailable" | "rate_limited" | "owner_only", string>;
  invitationPage: {
    title: string;
    titleGeneric: string;
    lead: (company: string, inviter: string | null) => string;
    company: string;
    /** Si el nombre de la empresa queda vacío al sanearlo (solo eran caracteres invisibles o de dirección). */
    companyFallback: string;
    role: string;
    invitedBy: string;
    validUntil: string;
    signedInAs: (email: string) => string;
    accept: string;
    accepting: string;
    signInFirst: string;
    signIn: string;
    createAccount: string;
    sameAddress: string;
    otherAccount: string;
    signOut: string;
    notFoundTitle: string;
    notFoundText: string;
    unavailableTitle: string;
    unavailable: Record<"expired" | "revoked" | "accepted" | "other", string>;
    unverifiedTitle: string;
    unverifiedText: string;
    mismatchTitle: string;
    mismatchText: string;
    privacyTitle: string;
    privacyText: string;
    privacyCta: string;
    seatTitle: string;
    seatText: string;
    busyTitle: string;
    busyText: string;
    goToApp: string;
    contact: string;
  };
}

const en: TeamCopy = {
  pageTitle: "Users",
  lead: "Who can work with this company, and what they can do. Invitations are sent by email and expire after 7 days.",
  back: "Settings",
  role: { owner: "Owner", admin: "Administrator", member: "Member", viewer: "Viewer" },
  roleHelp: {
    admin: "Administrator: views and edits the company's data and manages the other users.",
    member: "Member: views and edits the company's data.",
    viewer: "Viewer: reads the company's data, without changing it.",
  },
  you: "You",
  seats: {
    title: "Users in your plan",
    used: (used, limit) => `${used} of ${limit} used`,
    unlimited: (used) => `${used} in use, with no limit`,
    freeLeft: (n) => (n === 1 ? "1 seat left" : `${n} seats left`),
    fullTitle: "Your plan has no free seats",
    fullText: "Members and pending invitations both take a seat. Free a seat by revoking an invitation or removing a member, or move to a plan with more users.",
    seePlans: "See plans",
  },
  invite: {
    title: "Invite someone",
    lead: "They receive a single-use link. To accept it they sign in (or sign up) with an account that uses this same email address.",
    email: "Email address",
    emailHint: "Plain letters and numbers only, no accents. We do not keep the full address, only a hint to recognise it.",
    role: "Role",
    submit: "Send invitation",
    sending: "Sending…",
    emailInvalid: "Enter a valid email address.",
    fullDisabled: "No free seats: invitations are paused until a seat is free.",
  },
  members: {
    title: "Members",
    empty: "There are no members to show.",
    joined: (date) => `Joined ${date}`,
    email: "Email",
    noName: "No name set",
    saveRole: "Save role",
    saving: "Saving…",
    roleFor: (name) => `Role for ${name}`,
    remove: "Remove from company",
    removeConfirm: (name) => `Remove ${name} from this company? They lose access straight away and their seat is freed.`,
    removeCasesNotice: "Their open service requests will pass to the company owner, who will be able to read them and reply.",
    removeYes: "Yes, remove",
    cancel: "Cancel",
  },
  invitations: {
    title: "Invitations",
    lead: "Pending invitations take a seat until they are accepted, revoked or expire.",
    empty: "No invitations yet. Invite someone above and it will show up here.",
    status: { pending: "Pending", accepted: "Accepted", revoked: "Revoked", expired: "Expired" },
    sentOn: (date, count) => (count > 1 ? `Last sent ${date} (${count} emails)` : `Sent ${date}`),
    expiresOn: (date) => `Valid until ${date}`,
    invitedBy: (name) => `Invited by ${name}`,
    resend: "Resend",
    resendFor: (hint) => `Resend the invitation to ${hint}`,
    resendLead: (hint) => `We only keep a hint of the address (${hint}). Type the full address again to send a new link; the old one stops working.`,
    resendEmail: "Full email address",
    resendHintMismatch: "That does not match the invited address. To invite someone else, use the form above.",
    resendSubmit: "Send a new link",
    revoke: "Revoke",
    revokeConfirm: "Revoke this invitation? The link stops working and the seat is freed.",
    revokeYes: "Yes, revoke",
    cancel: "Cancel",
    former: "a former member",
  },
  activity: {
    title: "Activity",
    lead: "Who did what in the last few weeks. Entries are removed after 90 days.",
    empty: "Nothing has happened yet.",
    showAll: (n) => `Show all ${n} entries`,
    system: "System (account deleted)",
    former: "A former member",
    action: {
      invite: (actor, target) => `${actor} invited ${target}`,
      reinvite: (actor, target) => `${actor} sent a new link to ${target}`,
      revoke: (actor, target) => `${actor} revoked the invitation to ${target}`,
      accept: (actor) => `${actor} accepted the invitation`,
      role_change: (actor, target, role) => `${actor} changed the role of ${target} to ${role}`,
      remove: (actor, target) => `${actor} removed ${target}`,
      leave: (actor) => `${actor} left the company`,
    },
    unknownTarget: "a former member",
    unknownInvitation: "an earlier invitation",
  },
  leave: {
    title: "Leave this company",
    lead: "You lose access to its data. To come back you need a new invitation.",
    button: "Leave company",
    confirm: "Leave this company? You lose access straight away.",
    casesNotice: "Your open service requests will pass to the company owner, who will be able to read them and reply.",
    confirmYes: "Yes, leave",
    cancel: "Cancel",
    ownerNote: "You are the owner, so you cannot leave. To hand the company over to someone else, contact us.",
  },
  notices: {
    sent: (email) => `Invitation sent to ${email}.`,
    resent: (email) => `New link sent to ${email}. The previous link no longer works.`,
    notSent: (email) => `The invitation for ${email} was created, but the email may not have gone out. Use Resend in the list to try again.`,
    duplicate: (email) => `An email for ${email} was already sent a moment ago.`,
    suppressed: "The invitation was created, but you have reached today's limit of invitation emails. Use Resend tomorrow.",
    revoked: "Invitation revoked.",
    revokedAlready: "That invitation was no longer pending.",
    roleChanged: "Role updated.",
    roleUnchanged: "That person already had this role.",
    removed: "Member removed.",
    removedAlready: "That person was no longer a member.",
    left: "You left the company.",
  },
  errors: {
    invalid: "Some of the data is not valid. Check the email address and the role.",
    forbidden: "You cannot do this, or your session has expired. Reload the page and try again.",
    invitation_not_found: "That invitation no longer exists.",
    invitation_unavailable: "That invitation is no longer pending.",
    email_mismatch: "This account does not use the invited email address.",
    already_member: "That person is already a member of this company.",
    seat_limit: "Your plan has no more seats. Revoke an invitation, remove a member, or see the plans.",
    limit_reached: "Too many invitations to this company or this address for now. Try again tomorrow.",
    resend_cooldown: "Wait a minute before sending to this address again.",
    owner_protected: "The owner cannot be changed, removed or leave the company.",
    self_change: "You cannot change your own role or remove yourself. To go, use Leave company.",
    member_not_found: "That person is no longer a member.",
    last_admin: "The company needs an owner at all times.",
    privacy_not_accepted: "Accept the terms and privacy policy first.",
    unavailable: "Something went wrong on our side. Try again in a moment.",
    rate_limited: "Too many actions in a short time. Wait a moment and try again.",
    owner_only: "Only the owner can give the administrator role or change another administrator.",
  },
  invitationPage: {
    title: "You have been invited to join a company",
    titleGeneric: "Company invitation",
    lead: (company, inviter) => (inviter ? `${inviter} has invited you to work with ${company} on European Commerce Compliance.` : `You have been invited to work with ${company} on European Commerce Compliance.`),
    company: "Company",
    companyFallback: "a company",
    role: "Role",
    invitedBy: "Invited by",
    validUntil: "Valid until",
    signedInAs: (email) => `You are signed in as ${email}.`,
    accept: "Accept the invitation",
    accepting: "Accepting…",
    signInFirst: "To accept, sign in with the account that uses the email address this invitation was sent to, or create it if you do not have one yet. Opening this page does not accept anything.",
    signIn: "Sign in",
    createAccount: "Create an account",
    sameAddress: "The invitation only works for the address that received it.",
    otherAccount: "Not the right account?",
    signOut: "Sign out and use another account",
    notFoundTitle: "We cannot find this invitation",
    notFoundText: "The link may be incomplete, may have been opened in another browser, or may no longer exist. Open the link from the email again.",
    unavailableTitle: "This invitation can no longer be used",
    unavailable: {
      expired: "It expired. Ask the person who invited you to send a new one.",
      revoked: "It was cancelled. Ask the person who invited you if you still need access.",
      accepted: "It has already been used. If that was you, sign in to reach the company.",
      other: "Ask the person who invited you to send a new one.",
    },
    unverifiedTitle: "Confirm your email address first",
    unverifiedText: "This account has not confirmed its email address yet. Open the confirmation email we sent you, then come back to this invitation.",
    mismatchTitle: "This account is not the one invited",
    mismatchText: "The invitation is for another email address. Sign out and sign in with the account that uses the address the invitation was sent to.",
    privacyTitle: "Accept the terms first",
    privacyText: "To join a company you need to accept the legal notice and privacy policy. Do that, then open the link from the invitation email again.",
    privacyCta: "Review and accept",
    seatTitle: "This company has no free seat",
    seatText: "The company's plan has no room for another user right now. Ask the owner to free a seat or change plan, then try again.",
    busyTitle: "Please wait a moment",
    busyText: "Too many attempts from your connection. Try again in a few minutes.",
    goToApp: "Go to the private area",
    contact: "If you were not expecting this invitation, ignore it. Nothing happens and it expires on its own.",
  },
};

const es: TeamCopy = {
  pageTitle: "Usuarios",
  lead: "Quién puede trabajar con esta empresa y qué puede hacer. Las invitaciones se envían por correo y caducan a los 7 días.",
  back: "Ajustes",
  role: { owner: "Titular", admin: "Administración", member: "Miembro", viewer: "Solo lectura" },
  roleHelp: {
    admin: "Administración: ve y edita los datos de la empresa y gestiona a los demás usuarios.",
    member: "Miembro: ve y edita los datos de la empresa.",
    viewer: "Solo lectura: consulta los datos de la empresa sin modificarlos.",
  },
  you: "Tú",
  seats: {
    title: "Usuarios de tu plan",
    used: (used, limit) => `${used} de ${limit} en uso`,
    unlimited: (used) => `${used} en uso, sin límite`,
    freeLeft: (n) => (n === 1 ? "Queda 1 plaza" : `Quedan ${n} plazas`),
    fullTitle: "Tu plan no tiene plazas libres",
    fullText: "Los miembros y las invitaciones pendientes ocupan una plaza cada uno. Libera una revocando una invitación o quitando a un miembro, o pasa a un plan con más usuarios.",
    seePlans: "Ver planes",
  },
  invite: {
    title: "Invitar a una persona",
    lead: "Recibe un enlace de un solo uso. Para aceptarlo entra (o se registra) con una cuenta que use este mismo correo.",
    email: "Correo electrónico",
    emailHint: "Solo letras y números sin tildes. No guardamos la dirección completa, solo una pista para reconocerla.",
    role: "Rol",
    submit: "Enviar invitación",
    sending: "Enviando…",
    emailInvalid: "Escribe un correo electrónico válido.",
    fullDisabled: "No quedan plazas: las invitaciones se pausan hasta que haya una libre.",
  },
  members: {
    title: "Miembros",
    empty: "No hay miembros que mostrar.",
    joined: (date) => `Desde el ${date}`,
    email: "Correo",
    noName: "Sin nombre",
    saveRole: "Guardar rol",
    saving: "Guardando…",
    roleFor: (name) => `Rol de ${name}`,
    remove: "Quitar de la empresa",
    removeConfirm: (name) => `¿Quitar a ${name} de esta empresa? Pierde el acceso al instante y se libera su plaza.`,
    removeCasesNotice: "Sus solicitudes de servicio abiertas pasarán al propietario de la empresa, que podrá leerlas y responder.",
    removeYes: "Sí, quitar",
    cancel: "Cancelar",
  },
  invitations: {
    title: "Invitaciones",
    lead: "Una invitación pendiente ocupa una plaza hasta que se acepta, se revoca o caduca.",
    empty: "Todavía no hay invitaciones. Invita a alguien arriba y aparecerá aquí.",
    status: { pending: "Pendiente", accepted: "Aceptada", revoked: "Revocada", expired: "Caducada" },
    sentOn: (date, count) => (count > 1 ? `Último envío el ${date} (${count} correos)` : `Enviada el ${date}`),
    expiresOn: (date) => `Válida hasta el ${date}`,
    invitedBy: (name) => `Invita ${name}`,
    resend: "Reenviar",
    resendFor: (hint) => `Reenviar la invitación a ${hint}`,
    resendLead: (hint) => `Solo guardamos una pista de la dirección (${hint}). Escríbela completa de nuevo para enviar un enlace nuevo; el anterior deja de valer.`,
    resendEmail: "Correo completo",
    resendHintMismatch: "No coincide con la dirección invitada. Para invitar a otra persona, usa el formulario de arriba.",
    resendSubmit: "Enviar un enlace nuevo",
    revoke: "Revocar",
    revokeConfirm: "¿Revocar esta invitación? El enlace deja de funcionar y se libera la plaza.",
    revokeYes: "Sí, revocar",
    cancel: "Cancelar",
    former: "un antiguo miembro",
  },
  activity: {
    title: "Actividad",
    lead: "Quién hizo qué en las últimas semanas. Las entradas se borran a los 90 días.",
    empty: "Todavía no ha pasado nada.",
    showAll: (n) => `Ver las ${n} entradas`,
    system: "Sistema (cuenta eliminada)",
    former: "Un antiguo miembro",
    action: {
      invite: (actor, target) => `${actor} invitó a ${target}`,
      reinvite: (actor, target) => `${actor} envió un enlace nuevo a ${target}`,
      revoke: (actor, target) => `${actor} revocó la invitación a ${target}`,
      accept: (actor) => `${actor} aceptó la invitación`,
      role_change: (actor, target, role) => `${actor} cambió el rol de ${target} a ${role}`,
      remove: (actor, target) => `${actor} quitó a ${target}`,
      leave: (actor) => `${actor} salió de la empresa`,
    },
    unknownTarget: "un antiguo miembro",
    unknownInvitation: "una invitación anterior",
  },
  leave: {
    title: "Salir de esta empresa",
    lead: "Pierdes el acceso a sus datos. Para volver necesitas una invitación nueva.",
    button: "Salir de la empresa",
    confirm: "¿Salir de esta empresa? Pierdes el acceso al instante.",
    casesNotice: "Tus solicitudes de servicio abiertas pasarán al propietario de la empresa, que podrá leerlas y responder.",
    confirmYes: "Sí, salir",
    cancel: "Cancelar",
    ownerNote: "Eres el titular, así que no puedes salir. Para traspasar la empresa a otra persona, escríbenos.",
  },
  notices: {
    sent: (email) => `Invitación enviada a ${email}.`,
    resent: (email) => `Enlace nuevo enviado a ${email}. El anterior ya no vale.`,
    notSent: (email) => `La invitación de ${email} está creada, pero puede que el correo no haya salido. Usa Reenviar en la lista para intentarlo otra vez.`,
    duplicate: (email) => `Hace un momento ya se envió un correo a ${email}.`,
    suppressed: "La invitación está creada, pero has llegado al límite de correos de invitación de hoy. Usa Reenviar mañana.",
    revoked: "Invitación revocada.",
    revokedAlready: "Esa invitación ya no estaba pendiente.",
    roleChanged: "Rol actualizado.",
    roleUnchanged: "Esa persona ya tenía ese rol.",
    removed: "Miembro quitado.",
    removedAlready: "Esa persona ya no era miembro.",
    left: "Has salido de la empresa.",
  },
  errors: {
    invalid: "Algún dato no es válido. Revisa el correo y el rol.",
    forbidden: "No puedes hacerlo, o tu sesión ha caducado. Recarga la página e inténtalo de nuevo.",
    invitation_not_found: "Esa invitación ya no existe.",
    invitation_unavailable: "Esa invitación ya no está pendiente.",
    email_mismatch: "Esta cuenta no usa el correo invitado.",
    already_member: "Esa persona ya es miembro de esta empresa.",
    seat_limit: "Tu plan no tiene más plazas. Revoca una invitación, quita a un miembro o mira los planes.",
    limit_reached: "Demasiadas invitaciones a esta empresa o a esta dirección por ahora. Inténtalo mañana.",
    resend_cooldown: "Espera un minuto antes de volver a escribir a esta dirección.",
    owner_protected: "El titular no se puede cambiar, quitar ni puede salir de la empresa.",
    self_change: "No puedes cambiar tu propio rol ni quitarte. Para irte, usa Salir de la empresa.",
    member_not_found: "Esa persona ya no es miembro.",
    last_admin: "La empresa necesita siempre un titular.",
    privacy_not_accepted: "Acepta antes las condiciones y la política de privacidad.",
    unavailable: "Algo ha fallado por nuestra parte. Inténtalo de nuevo en un momento.",
    rate_limited: "Demasiadas acciones en poco tiempo. Espera un momento y vuelve a intentarlo.",
    owner_only: "Solo el titular puede dar el rol de administración o cambiar a otro administrador.",
  },
  invitationPage: {
    title: "Te han invitado a una empresa",
    titleGeneric: "Invitación a una empresa",
    lead: (company, inviter) => (inviter ? `${inviter} te ha invitado a trabajar con ${company} en European Commerce Compliance.` : `Te han invitado a trabajar con ${company} en European Commerce Compliance.`),
    company: "Empresa",
    companyFallback: "una empresa",
    role: "Rol",
    invitedBy: "Te invita",
    validUntil: "Válida hasta",
    signedInAs: (email) => `Has entrado como ${email}.`,
    accept: "Aceptar la invitación",
    accepting: "Aceptando…",
    signInFirst: "Para aceptarla, entra con la cuenta que usa el correo al que se envió esta invitación, o créala si todavía no la tienes. Abrir esta página no acepta nada.",
    signIn: "Entrar",
    createAccount: "Crear una cuenta",
    sameAddress: "La invitación solo sirve para la dirección que la recibió.",
    otherAccount: "¿No es la cuenta correcta?",
    signOut: "Salir y usar otra cuenta",
    notFoundTitle: "No encontramos esta invitación",
    notFoundText: "Puede que el enlace esté incompleto, que se haya abierto en otro navegador o que ya no exista. Vuelve a abrir el enlace del correo.",
    unavailableTitle: "Esta invitación ya no se puede usar",
    unavailable: {
      expired: "Ha caducado. Pide a quien te invitó que te envíe una nueva.",
      revoked: "Se canceló. Pregunta a quien te invitó si todavía necesitas el acceso.",
      accepted: "Ya se usó. Si fuiste tú, entra para llegar a la empresa.",
      other: "Pide a quien te invitó que te envíe una nueva.",
    },
    unverifiedTitle: "Confirma antes tu correo",
    unverifiedText: "Esta cuenta todavía no ha confirmado su correo. Abre el correo de confirmación que te enviamos y vuelve a esta invitación.",
    mismatchTitle: "Esta no es la cuenta invitada",
    mismatchText: "La invitación es para otro correo. Sal y entra con la cuenta que usa la dirección a la que se envió.",
    privacyTitle: "Acepta antes las condiciones",
    privacyText: "Para unirte a una empresa tienes que aceptar el aviso legal y la política de privacidad. Hazlo y vuelve a abrir el enlace del correo de la invitación.",
    privacyCta: "Revisar y aceptar",
    seatTitle: "Esta empresa no tiene plaza libre",
    seatText: "El plan de la empresa no tiene sitio para otro usuario ahora mismo. Pide al titular que libere una plaza o cambie de plan, y vuelve a intentarlo.",
    busyTitle: "Espera un momento",
    busyText: "Demasiados intentos desde tu conexión. Vuelve a probar en unos minutos.",
    goToApp: "Ir al área privada",
    contact: "Si no esperabas esta invitación, ignórala. No pasa nada y caduca sola.",
  },
};

export const teamCopy = (lang: PlatformLang): TeamCopy => (lang === "es" ? es : en);
