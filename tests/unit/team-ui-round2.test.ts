/**
 * TEAM-UI, ronda de correcciones tras la auditoría de seguridad y la visual: integración con LEGAL-2, token con HMAC, limitador de la
 * consulta por persona, cookie duplicada, texto de usuario saneado y reglas de qué botones se ven.
 */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { canRevoke, displayName, memberLabel } from "@/lib/app/team-ui";
import { generateLinkToken, hashLinkToken } from "@/lib/security/link-token";
import { allowInvitationLookup, allowInvitationLookupUser } from "@/server/auth/limiters";
import { teamErrorFrom } from "@/server/team/errors";
import { cleanUserText } from "@/server/team/invite-email";
import { INVITATION_COOKIE, invitationCookieOptions, singleInvitationCookie } from "@/server/team/links";
import { newTeamToken, teamTokenHash } from "@/server/team/token-hash";

const read = (f: string) => readFileSync(f, "utf8");

describe("I-1: terms_not_accepted de la base de datos (LEGAL-2)", () => {
  it("se traduce al código que enseña el enlace de aceptar condiciones, no a «unavailable»", () => {
    expect(teamErrorFrom("team_accept", { message: "terms_not_accepted", code: "42501" }).code).toBe("privacy_not_accepted");
    expect(teamErrorFrom("team_accept", { message: "privacy_not_accepted", code: "42501" }).code).toBe("privacy_not_accepted");
    expect(teamErrorFrom("team_invite", { message: "permission denied", code: "42501" }).code).toBe("forbidden");
  });
  it("la pantalla de aceptar vuelve a la invitación (ruta exacta) y no ofrece reintentar mientras falten las condiciones", () => {
    const src = read("src/components/team/InvitationAccept.tsx");
    expect(src).toMatch(/acceptTermsUrl\(INVITATION_RETURN_PATH\)/);
    expect(src).not.toMatch(/href="\/aceptar-condiciones\/"/);
  });
});

describe("I-2: las acciones de TEAM pasan por la guarda de aceptación de condiciones", () => {
  it("usuarios/actions.ts: verifiedAcceptedSession para la clave del limitador y la pertenencia con esa misma sesión", () => {
    const src = read("src/app/(plataforma)/app/(shell)/ajustes/usuarios/actions.ts");
    expect(src).toMatch(/verifiedAcceptedSession\(\)/);
    expect(src).not.toMatch(/\bverifiedSession\(/);
    expect(src).toMatch(/requireEntityAccessFor\(s, entityId, min\)/);
    const gate = src.slice(src.indexOf("async function gate"), src.indexOf("async function env"));
    expect(gate.indexOf("allowTeamAction")).toBeGreaterThan(gate.indexOf("verifiedAcceptedSession"));
    expect(gate.indexOf("allowTeamAction")).toBeLessThan(gate.indexOf("requireEntityAccessFor"));
  });
  it("aceptar la invitación usa requireSessionUser(INVITATION_CONTINUE_PATH), no la sesión sin condiciones", () => {
    const src = read("src/app/(plataforma)/(acceso)/invitacion/actions.ts");
    expect(src).toMatch(/requireSessionUser\(INVITATION_CONTINUE_PATH\)/);
    expect(src).not.toMatch(/\bverifiedSession\(|allowPendingTerms/);
  });
});

describe("1: enlace plantado (HMAC con secreto del servidor)", () => {
  // L2 (ronda final): el secreto de desarrollo de las huellas exige además un Supabase local; newTeamToken() lee process.env.
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
  const secret = "s".repeat(40);
  const env = (extra: Record<string, string | undefined> = {}) => ({ TEAM_INVITE_TOKEN_SECRET: secret, NODE_ENV: "production", ...extra }) as unknown as NodeJS.ProcessEnv;
  const { token } = generateLinkToken();

  it("la huella guardada NO es el sha256 del token: quien llama a la API con sha256(token) no deja un enlace utilizable", () => {
    const planted = createHash("sha256").update(token).digest("hex");
    expect(planted).toBe(hashLinkToken(token));
    expect(teamTokenHash(token, env())).not.toBe(planted);
    expect(teamTokenHash(token, env())).toMatch(/^[0-9a-f]{64}$/);
  });
  it("depende del secreto y es estable", () => {
    expect(teamTokenHash(token, env())).toBe(teamTokenHash(token, env()));
    expect(teamTokenHash(token, env({ TEAM_INVITE_TOKEN_SECRET: "t".repeat(40) }))).not.toBe(teamTokenHash(token, env()));
  });
  it("en producción exige el secreto (32 caracteres o más); fuera de producción hay uno de desarrollo", () => {
    for (const bad of [undefined, "", "corto"]) expect(() => teamTokenHash(token, env({ TEAM_INVITE_TOKEN_SECRET: bad }))).toThrow(/team_invite_secret/);
    expect(teamTokenHash(token, { NODE_ENV: "test", NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321" } as unknown as NodeJS.ProcessEnv)).toMatch(/^[0-9a-f]{64}$/);
  });
  it("solo acepta tokens con la forma de los nuestros", () => {
    expect(() => teamTokenHash("x", env())).toThrow(/link_token_malformed/);
  });
  it("newTeamToken: el token es aleatorio y su huella es la del HMAC", () => {
    const a = newTeamToken();
    expect(a.hash).toBe(teamTokenHash(a.token));
    expect(newTeamToken().token).not.toBe(a.token);
  });
  it("el servicio hashea con teamTokenHash en las tres rutas (invitar, aceptar, consultar)", () => {
    const src = read("src/server/team/service.ts");
    expect(src).not.toMatch(/hashLinkToken\(/);
    expect(src).toMatch(/newTeamToken/);
    expect((src.match(/teamTokenHash\(token\)/g) ?? []).length).toBe(2);
  });
  it(".env.example documenta la variable sin valor", () => {
    expect(read(".env.example")).toMatch(/^TEAM_INVITE_TOKEN_SECRET=$/m);
  });
});

describe("2: la consulta pública no agota el tope global con personas con sesión", () => {
  it("allowInvitationLookupUser: 30 por minuto y persona, sin tope global", () => {
    const t = Date.now();
    const u = `u-${Math.random()}`;
    for (let i = 0; i < 30; i++) expect(allowInvitationLookupUser(u, t)).toBe(true);
    expect(allowInvitationLookupUser(u, t)).toBe(false);
    expect(allowInvitationLookupUser(`otra-${Math.random()}`, t)).toBe(true);
    expect(allowInvitationLookupUser(u, t + 61_000)).toBe(true);
  });
  it("las consultas con sesión no gastan el contador global del anónimo", () => {
    const t = Date.now();
    for (let i = 0; i < 100; i++) allowInvitationLookupUser(`p-${i}`, t);
    expect(allowInvitationLookup(null, t)).toBe(true);
  });
  it("la página usa el limitador por persona con sesión, y con la consulta saturada sigue mostrando el botón de aceptar", () => {
    const src = read("src/app/(plataforma)/(acceso)/invitacion/continuar/page.tsx");
    expect(src).toMatch(/allowInvitationLookupUser\(/);
    const busy = src.slice(src.indexOf('kind === "busy"'));
    expect(busy).toMatch(/<InvitationAccept/);
  });
});

describe("3: refresco de sesión en /invitacion/continuar/", () => {
  it("el proxy lo declara (ramal sin redirección) y la función no redirige", () => {
    expect(read("src/proxy.ts")).toMatch(/refreshOnly: decision\.area === "invitation"/);
    expect(read("src/lib/supabase/proxy.ts")).toMatch(/refreshOnly/);
  });
});

describe("4: cookie duplicada (cookie tossing)", () => {
  const T = "k".repeat(43);
  it("con una sola cookie ecc_invite vale; con ninguna o con varias, no", () => {
    expect(singleInvitationCookie(`${INVITATION_COOKIE}=${T}`, T, INVITATION_COOKIE)).toBe(T);
    expect(singleInvitationCookie(`a=1; ${INVITATION_COOKIE}=${T}; b=2`, T, INVITATION_COOKIE)).toBe(T);
    expect(singleInvitationCookie(`${INVITATION_COOKIE}=${T}; ${INVITATION_COOKIE}=${"u".repeat(43)}`, T, INVITATION_COOKIE)).toBeNull();
    expect(singleInvitationCookie(`a=1;  ${INVITATION_COOKIE}=x;${INVITATION_COOKIE}=y`, "x", INVITATION_COOKIE)).toBeNull();
    expect(singleInvitationCookie("a=1", undefined, INVITATION_COOKIE)).toBeNull();
    expect(singleInvitationCookie(null, undefined)).toBeNull();
    // Otra cookie cuyo nombre solo termina igual no cuenta.
    expect(singleInvitationCookie(`x_${INVITATION_COOKIE}=1; ${INVITATION_COOKIE}=${T}`, T, INVITATION_COOKIE)).toBe(T);
  });
  it("la página y la acción leen la cookie con singleInvitationCookie", () => {
    expect(read("src/app/(plataforma)/(acceso)/invitacion/continuar/page.tsx")).toMatch(/singleInvitationCookie\(/);
    expect(read("src/app/(plataforma)/(acceso)/invitacion/actions.ts")).toMatch(/singleInvitationCookie\(/);
  });
});

describe("6: Secure en producción o con https", () => {
  it("secure si el sitio es https o si es producción", () => {
    expect(invitationCookieOptions("https://ecc.test", false).secure).toBe(true);
    expect(invitationCookieOptions("http://localhost:3000", true).secure).toBe(true);
    expect(invitationCookieOptions("http://localhost:3000", false).secure).toBe(false);
  });
});

describe("8: texto de usuario", () => {
  it("cleanUserText neutraliza el punto ideográfico y los puntos de ancho completo y medio", () => {
    for (const dot of ["。", "．", "｡", "․", "﹒"]) {
      const out = cleanUserText(`acme${dot}com`, 80);
      expect(out, JSON.stringify(dot)).not.toMatch(/\.\S/);
      expect(out, JSON.stringify(dot)).not.toMatch(/。/);
      expect(out).toBe("acme. com");
    }
    expect(cleanUserText("Acme S.L.", 80)).toBe("Acme S.L.");
  });
  it("displayName quita direccionales, controles e invisibles y junta espacios; memberLabel cae al correo y al texto de reserva", () => {
    expect(displayName("Ana‮ Pérez​\n")).toBe("Ana Pérez");
    expect(displayName("  ‮ ​ ")).toBe("");
    expect(displayName(null)).toBe("");
    expect(memberLabel({ fullName: "‮", email: "a@acme.test" }, "Member")).toBe("a@acme.test");
    expect(memberLabel({ fullName: null, email: null }, "Member")).toBe("Member");
    expect(memberLabel({ fullName: "Lucía ⁦X", email: "l@acme.test" }, "Member")).toBe("Lucía X");
  });
  it("las pantallas rotulan a los miembros con memberLabel", () => {
    for (const f of ["src/components/app/team/TeamMembers.tsx", "src/components/app/team/TeamActivity.tsx", "src/app/(plataforma)/app/(shell)/ajustes/usuarios/page.tsx"]) expect(read(f), f).toMatch(/memberLabel\(/);
  });
  it("la página pública rotula una empresa que queda vacía con el texto de reserva", () => {
    expect(read("src/app/(plataforma)/(acceso)/invitacion/continuar/page.tsx")).toMatch(/companyFallback/);
  });
});

describe("5: Revocar solo con el rol que puede revocar", () => {
  it("el admin no revoca una invitación de administración; el owner revoca todas", () => {
    expect(canRevoke("owner", "admin")).toBe(true);
    expect(canRevoke("admin", "admin")).toBe(false);
    expect(canRevoke("admin", "member")).toBe(true);
    expect(canRevoke("admin", "viewer")).toBe(true);
    expect(canRevoke("member", "viewer")).toBe(false);
    expect(canRevoke("viewer", "viewer")).toBe(false);
  });
  it("TeamInvitations usa canRevoke para el botón", () => {
    expect(read("src/components/app/team/TeamInvitations.tsx")).toMatch(/canRevoke\(/);
  });
});

describe("10: quién importa qué", () => {
  it("solo continuar/page.tsx importa teamServiceDeps (el único uso de service_role de TEAM en rutas)", () => {
    const files = [
      "src/app/(plataforma)/(acceso)/invitacion/continuar/page.tsx",
      "src/app/(plataforma)/(acceso)/invitacion/actions.ts",
      "src/app/(plataforma)/(acceso)/invitacion/[token]/route.ts",
      "src/app/(plataforma)/app/(shell)/ajustes/usuarios/actions.ts",
      "src/app/(plataforma)/app/(shell)/ajustes/usuarios/page.tsx",
    ];
    const users = files.filter((f) => /\bteamServiceDeps\b/.test(read(f)));
    expect(users).toEqual(["src/app/(plataforma)/(acceso)/invitacion/continuar/page.tsx"]);
  });
  it("entity-actions comparte el ayudante de la cookie de empresa activa en vez de duplicarlo", () => {
    const src = read("src/app/(plataforma)/app/entity-actions.ts");
    expect(src).toMatch(/from "@\/server\/app\/entity-cookie"/);
    expect(src).not.toMatch(/function rememberActiveEntity/);
  });
});
