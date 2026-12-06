/**
 * Reglas puras de la pantalla de usuarios de la empresa (src/lib/app/team-ui.ts): qué controles ve cada rol (la base vuelve a decidir),
 * coincidencia de la pista del correo al reenviar, plazas, etiqueta de quien actuó en la traza y cookie de la invitación.
 */
import { describe, expect, it } from "vitest";
import { isInvitationPath, isNoindexPath, isStrictCspPath } from "@/lib/security/private-paths";
import { actorKey, canChangeMember, canLeave, canManageTeam, canResend, emailMatchesHint, grantableRoles, seatState } from "@/lib/app/team-ui";
import { INVITATION_COOKIE, INVITATION_COOKIE_MAX_AGE_S, invitationCookieOptions } from "@/server/team/links";

describe("roles: qué ve y qué puede intentar cada uno", () => {
  it("solo owner y admin gestionan; el owner concede admin, member y viewer; el admin solo member y viewer", () => {
    expect(canManageTeam("owner")).toBe(true);
    expect(canManageTeam("admin")).toBe(true);
    expect(canManageTeam("member")).toBe(false);
    expect(canManageTeam("viewer")).toBe(false);
    expect(grantableRoles("owner")).toEqual(["admin", "member", "viewer"]);
    expect(grantableRoles("admin")).toEqual(["member", "viewer"]);
    expect(grantableRoles("member")).toEqual([]);
    expect(grantableRoles("viewer")).toEqual([]);
  });

  it("nadie toca al owner ni a sí mismo; el admin no toca a otro admin", () => {
    expect(canChangeMember("owner", { role: "admin", isMe: false })).toBe(true);
    expect(canChangeMember("owner", { role: "viewer", isMe: false })).toBe(true);
    expect(canChangeMember("owner", { role: "owner", isMe: true })).toBe(false);
    expect(canChangeMember("admin", { role: "owner", isMe: false })).toBe(false);
    expect(canChangeMember("admin", { role: "admin", isMe: false })).toBe(false);
    expect(canChangeMember("admin", { role: "admin", isMe: true })).toBe(false);
    expect(canChangeMember("admin", { role: "member", isMe: false })).toBe(true);
    expect(canChangeMember("admin", { role: "viewer", isMe: false })).toBe(true);
    expect(canChangeMember("member", { role: "viewer", isMe: false })).toBe(false);
    expect(canChangeMember("viewer", { role: "viewer", isMe: false })).toBe(false);
  });

  it("todos salen salvo el owner", () => {
    expect(canLeave("owner")).toBe(false);
    for (const r of ["admin", "member", "viewer"] as const) expect(canLeave(r)).toBe(true);
  });

  it("un admin solo reenvía invitaciones de member y viewer; el owner, todas", () => {
    expect(canResend("owner", "admin")).toBe(true);
    expect(canResend("admin", "admin")).toBe(false);
    expect(canResend("admin", "member")).toBe(true);
    expect(canResend("member", "viewer")).toBe(false);
  });
});

describe("emailMatchesHint: reenviar con la dirección escrita de nuevo", () => {
  it("coincide la primera letra y el dominio, sin importar mayúsculas ni espacios", () => {
    expect(emailMatchesHint("lucia@acme.test", "l•••@acme.test")).toBe(true);
    expect(emailMatchesHint("  Lucia@ACME.test ", "l•••@acme.test")).toBe(true);
    expect(emailMatchesHint("l@acme.test", "l•••@acme.test")).toBe(true);
  });
  it("otra letra, otro dominio, sin arroba o con más arrobas no coincide", () => {
    expect(emailMatchesHint("maria@acme.test", "l•••@acme.test")).toBe(false);
    expect(emailMatchesHint("lucia@other.test", "l•••@acme.test")).toBe(false);
    expect(emailMatchesHint("lucia.acme.test", "l•••@acme.test")).toBe(false);
    expect(emailMatchesHint("lucia@acme.test@evil.test", "l•••@acme.test")).toBe(false);
    expect(emailMatchesHint("", "l•••@acme.test")).toBe(false);
  });
  it("una pista con otra forma no deja pasar nada", () => {
    expect(emailMatchesHint("lucia@acme.test", "lucia@acme.test")).toBe(false);
    expect(emailMatchesHint("lucia@acme.test", "")).toBe(false);
  });
});

describe("plazas del plan", () => {
  it("sin límite, con plazas libres, completas y sin datos", () => {
    expect(seatState({ used: 4, limit: null })).toBe("unlimited");
    expect(seatState({ used: 1, limit: 3 })).toBe("available");
    expect(seatState({ used: 3, limit: 3 })).toBe("full");
    expect(seatState({ used: 4, limit: 3 })).toBe("full");
    expect(seatState({ used: 1, limit: 1 })).toBe("full");
    expect(seatState(null)).toBe("unknown");
  });
});

describe("traza: quién actuó", () => {
  it("un autor nulo es el sistema (borrado de cuenta), no «alguien»; un autor desconocido es un antiguo miembro", () => {
    const names = new Map([["u1", "Ana"]]);
    expect(actorKey(null, names)).toBe("system");
    expect(actorKey("u1", names)).toEqual({ name: "Ana" });
    expect(actorKey("u2", names)).toBe("former");
  });
});

describe("cookie de la invitación", () => {
  it("httpOnly, SameSite=Lax, de vida corta y segura con https (__Host-, Path=/; ver team-invite-cookie-name.test.ts)", () => {
    const o = invitationCookieOptions("https://asesoriafiscalecommerce.es");
    expect(o).toEqual({ httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: INVITATION_COOKIE_MAX_AGE_S }); // L1: __Host- exige Path=/
    expect(o.maxAge).toBeLessThanOrEqual(2 * 60 * 60);
    expect(invitationCookieOptions("http://localhost:3491").secure).toBe(false);
    expect(INVITATION_COOKIE).toBe("ecc_invite");
  });
});

describe("rutas de invitación en el proxy", () => {
  it("estrictas, sin indexar y con Referrer-Policy propio; las variantes codificadas también", () => {
    for (const p of ["/invitacion/", "/invitacion/continuar/", "/invitacion/abc/", "/%69nvitacion/abc/", "/Invitacion/abc/"]) {
      expect(isStrictCspPath(p), p).toBe(true);
      expect(isNoindexPath(p), p).toBe(true);
      expect(isInvitationPath(p), p).toBe(true);
    }
    for (const p of ["/invitaciones/", "/app/", "/"]) expect(isInvitationPath(p), p).toBe(false);
  });
});
