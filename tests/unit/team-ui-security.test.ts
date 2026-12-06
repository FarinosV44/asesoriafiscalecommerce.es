/**
 * Propiedades de seguridad de las pantallas de TEAM que se pueden fijar leyendo el código (las de comportamiento están en
 * team-actions-core, team-invitation-route y el E2E): origen comprobado en cada acción, ningún service_role en las acciones, el token solo
 * de la cookie, el limitador antes de la lectura pública y ninguna escritura en una carga de página (M2).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { allowInvitationAccept, allowInvitationLookup, allowTeamAction } from "@/server/auth/limiters";

const read = (f: string) => readFileSync(f, "utf8");
const USERS = "src/app/(plataforma)/app/(shell)/ajustes/usuarios/actions.ts";
const INVITE = "src/app/(plataforma)/(acceso)/invitacion/actions.ts";
const CONTINUE = "src/app/(plataforma)/(acceso)/invitacion/continuar/page.tsx";
const TOKEN_ROUTE = "src/app/(plataforma)/(acceso)/invitacion/[token]/route.ts";

/** Cuerpo de cada función exportada de un módulo «use server». */
function exportedBodies(src: string): Array<{ name: string; body: string }> {
  const parts = src.split(/\nexport async function /).slice(1);
  return parts.map((p) => ({ name: /^(\w+)/.exec(p)![1]!, body: p }));
}

describe("acciones de usuarios de la empresa", () => {
  const src = read(USERS);
  it("cada acción exportada empieza comprobando el origen, antes de cualquier otra cosa", () => {
    const fns = exportedBodies(src);
    expect(fns.map((f) => f.name).sort()).toEqual(["changeUserRole", "inviteUser", "leaveCompany", "removeUser", "revokeUserInvitation"]);
    for (const f of fns) expect(f.body.indexOf("await assertSameOrigin()"), f.name).toBeGreaterThan(-1);
    for (const f of fns) expect(f.body.indexOf("await assertSameOrigin()"), f.name).toBeLessThan(f.body.search(/await env\(\)|revalidatePath/));
  });
  it("ni service_role ni la cookie de empresa activa: entityId explícito, requireEntityAccess y el cliente de la sesión", () => {
    expect(src).not.toMatch(/createServiceClient|teamServiceDeps|SERVICE_ROLE|ENTITY_COOKIE|loadEntityState|cookies\(/);
    expect(src).toMatch(/requireEntityAccessFor\(s, entityId, min\)/);
    expect(src).toMatch(/teamSessionDeps\(access\.supabase\)/);
  });
  it("el limitador va ANTES de leer las pertenencias, y quien invita sale de la sesión", () => {
    const gate = src.slice(src.indexOf("async function gate"), src.indexOf("async function env"));
    expect(gate.indexOf("allowTeamAction")).toBeGreaterThan(-1);
    expect(gate.indexOf("allowTeamAction")).toBeLessThan(gate.indexOf("requireEntityAccessFor"));
    expect(gate).toMatch(/userId: access\.user\.id/);
    expect(src).toMatch(/inviterId: ctx\.inviterId/);
    expect(src).not.toMatch(/formData|FormData/);
  });
});

describe("aceptar una invitación", () => {
  const src = read(INVITE);
  it("las dos acciones comprueban el origen primero; el formulario no aporta nada (el token solo sale de la cookie)", () => {
    for (const f of exportedBodies(src)) expect(f.body.trimStart().split("\n").slice(0, 3).join("\n"), f.name).toMatch(/assertSameOrigin/);
    const accept = exportedBodies(src).find((f) => f.name === "acceptInvitationAction")!;
    expect(accept.body).toMatch(/_form: FormData/);
    expect(accept.body).not.toMatch(/\b_form\b\.|\bformData\b/);
    expect(accept.body).toMatch(/store\.get\(invitationCookieName\(\)\)/);
  });
  it("sin service_role: acepta con el cliente de la sesión y con limitador", () => {
    expect(src).not.toMatch(/createServiceClient|teamServiceDeps|SERVICE_ROLE/);
    expect(src).toMatch(/teamSessionDeps\(s\.supabase\)/);
    expect(src).toMatch(/allowInvitationAccept\(s\.user\.id\)/);
  });
  it("ningún registro de la petición, del token ni del resultado", () => {
    for (const f of [INVITE, USERS, CONTINUE, TOKEN_ROUTE]) expect(read(f), f).not.toMatch(/console\.(log|info|warn|error|debug)/);
  });
});

describe("página /invitacion/continuar/ (GET)", () => {
  const src = read(CONTINUE);
  it("no escribe: ni cookies, ni acciones de aceptar, ni redirección que lleve el token", () => {
    expect(src).not.toMatch(/\.set\(|\.delete\(|acceptInvitation\(|acceptCore|team_accept/);
    expect(src).not.toMatch(/searchParams|\?next=\$\{token/);
  });
  it("el limitador va antes de la lectura con service_role; el servicio solo se usa para lookupInvitation", () => {
    expect(src.indexOf("allowInvitationLookup")).toBeGreaterThan(-1);
    expect(src.indexOf("allowInvitationLookup")).toBeLessThan(src.indexOf("lookupInvitation(service"));
    expect(src).toMatch(/isWellFormedLinkToken\(token\)/);
    expect(src).not.toMatch(/createServiceClient/);
  });
  it("el destino de entrar y de registrarse es la ruta sin secreto", () => {
    expect(src).toMatch(/withNext\("\/acceso\/", INVITATION_CONTINUE_PATH\)/);
    expect(src).toMatch(/withNext\("\/registro\/", INVITATION_CONTINUE_PATH\)/);
  });
});

describe("limitadores", () => {
  it("acciones de equipo: 30 por minuto y titular; aceptar: 10; consulta pública: 30 por IP y minuto", () => {
    const t = Date.now();
    const u = `u-${Math.random()}`;
    for (let i = 0; i < 30; i++) expect(allowTeamAction(u, t)).toBe(true);
    expect(allowTeamAction(u, t)).toBe(false);
    expect(allowTeamAction(u, t + 61_000)).toBe(true);
    const v = `v-${Math.random()}`;
    for (let i = 0; i < 10; i++) expect(allowInvitationAccept(v, t)).toBe(true);
    expect(allowInvitationAccept(v, t)).toBe(false);
    const ip = `203.0.113.${Math.floor(Math.random() * 200)}`;
    for (let i = 0; i < 30; i++) expect(allowInvitationLookup(ip, t)).toBe(true);
    expect(allowInvitationLookup(ip, t)).toBe(false);
    // Sin IP fiable solo manda el tope global: no se bloquea por una IP desconocida.
    expect(allowInvitationLookup(null, t)).toBe(true);
  });
});
