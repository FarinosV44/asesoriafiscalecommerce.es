/**
 * Capa de servicio de usuarios de la empresa (src/server/team/service.ts) contra la base REAL de PGlite (todas las migraciones): validación
 * en la frontera sin tocar la base, token en claro solo en la respuesta de invitar (la base guarda su sha256), la identidad sale del JWT
 * (el cliente de la sesión), reloj inyectable donde la base lo admite, traducción de errores y registros sin valores.
 */
import { randomUUID } from "node:crypto";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { generateLinkToken, hashLinkToken } from "@/lib/security/link-token";
import { teamTokenHash } from "@/server/team/token-hash";
import { TeamError, teamErrorFrom } from "@/server/team/errors";
import { invitationPath, invitationUrl, tokenFromInvitationPath, INVITATION_CONTINUE_PATH } from "@/server/team/links";
import { normaliseInviteEmail } from "@/server/team/schema";
import {
  acceptInvitation,
  changeMemberRole,
  expireDueInvitations,
  inviteMember,
  leaveEntity,
  listTeam,
  lookupInvitation,
  removeMember,
  revokeInvitation,
  type TeamDb,
  type TeamDeps,
} from "@/server/team/service";
import { createTestDb, type TestDb } from "./helpers/pglite";

let t: TestDb;
// L2 (ronda final): el secreto de desarrollo de las huellas exige además un Supabase local; esta prueba simula el entorno de desarrollo.
vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");

const newId = () => randomUUID();
const emailOf = (id: string) => `${id}@example.test`;

const named = (args: Record<string, unknown>) => {
  const keys = Object.keys(args);
  return { sql: keys.map((k, i) => `${k} => $${i + 1}`).join(", "), values: keys.map((k) => args[k]) };
};

/** Cliente con la sesión de un usuario (authenticated, aal1/aal2): como PostgREST con su JWT. */
const asUser = (user: string | null, aal: "aal1" | "aal2" = "aal1"): TeamDb => ({
  async rpc(fn, args = {}) {
    const { sql, values } = named(args);
    try {
      const rows = await t.as<{ r: unknown }>(user, aal, `select public.${fn}(${sql}) as r`, values);
      return { data: rows[0]?.r, error: null };
    } catch (e) {
      const err = e as { message?: string; code?: string; hint?: string };
      return { data: null, error: { message: err.message, code: err.code, hint: err.hint } };
    }
  },
});
/** Cliente de service_role: el de la página previa al inicio de sesión y el del cron. */
const service: TeamDb = {
  async rpc(fn, args = {}) {
    const { sql, values } = named(args);
    try {
      const rows = await t.asService<{ r: unknown }>(`select public.${fn}(${sql}) as r`, values);
      return { data: rows[0]?.r, error: null };
    } catch (e) {
      const err = e as { message?: string; code?: string; hint?: string };
      return { data: null, error: { message: err.message, code: err.code, hint: err.hint } };
    }
  },
};
const deps = (user: string | null, extra: Partial<TeamDeps> = {}): TeamDeps => ({ db: asUser(user), ...extra });

interface Company {
  entity: string;
  owner: string;
  admin: string;
  member: string;
  viewer: string;
}
const mkUsers = async (...ids: string[]) => {
  await t.users(...ids);
  await t.db.query(`update auth.users set email_confirmed_at = now() where id = any($1::uuid[])`, [ids]);
  await t.db.query(`update public.profiles set privacy_accepted_at = now() where id = any($1::uuid[])`, [ids]);
  // Confirmar el correo anula la aceptación anterior (LEGAL-2, «voided»): se vuelve a aceptar la versión vigente.
  await t.acceptCurrent(...ids);
};
const company = async (): Promise<Company> => {
  const c = { entity: "", owner: newId(), admin: newId(), member: newId(), viewer: newId() };
  await mkUsers(c.owner, c.admin, c.member, c.viewer);
  c.entity = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Acme GmbH', 'DE') returning id`, [c.owner])).id;
  await t.db.query(
    `insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'admin'), ($1, $4, 'member'), ($1, $5, 'viewer')`,
    [c.entity, c.owner, c.admin, c.member, c.viewer],
  );
  return c;
};
/** Deja pasar el enfriamiento de reenvío (60 s) de las pendientes de la empresa sin tocar el reloj de la base (el disparador impide editar fechas: se apaga un instante). */
const cool = async (entity: string) => {
  await t.db.query(`update app_private.team_invite_sends set sent_at = sent_at - interval '1 hour' where entity_id = $1`, [entity]);
};
/** Caduca de verdad las pendientes de la empresa (como si hubieran pasado 8 días). */
const backdate = async (entity: string) => {
  await t.db.exec(`alter table public.entity_invitations disable trigger entity_invitations_guard`);
  await t.db.query(`update public.entity_invitations set created_at = now() - interval '15 days', expires_at = now() - interval '8 days', last_sent_at = now() - interval '15 days' where entity_id = $1 and status = 'pending'`, [entity]);
  await t.db.exec(`alter table public.entity_invitations enable trigger entity_invitations_guard`);
};
const code = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(TeamError);
    return (e as TeamError).code;
  }
  throw new Error("no ha fallado");
};

beforeAll(async () => {
  t = await createTestDb();
}, 60_000);

afterEach(() => vi.restoreAllMocks());

describe("enlaces y correo (funciones puras)", () => {
  it("la ruta lleva el token en el camino, con barra final, y se puede volver a leer; nada más", () => {
    const { token } = generateLinkToken();
    expect(invitationPath(token)).toBe(`/invitacion/${token}/`);
    expect(invitationUrl(token)).toBe(`https://asesoriafiscalecommerce.es/invitacion/${token}/`);
    expect(tokenFromInvitationPath(`/invitacion/${token}/`)).toBe(token);
    expect(tokenFromInvitationPath(`/invitacion/${token}`)).toBe(token);
    for (const bad of [`/invitacion/${token}/extra/`, `/invitacion/${token.slice(1)}/`, `/oferta/${token}/`, "/invitacion//", `/invitacion/${token}?x=1`, null, 5]) {
      expect(tokenFromInvitationPath(bad), String(bad)).toBeNull();
    }
    expect(INVITATION_CONTINUE_PATH).toBe("/invitacion/continuar/");
    expect(INVITATION_CONTINUE_PATH).not.toContain(token);
  });

  it("normaliza el correo como la base y rechaza lo que no es una dirección", () => {
    expect(normaliseInviteEmail("  Ana.Weber@Acme.DE ")).toBe("ana.weber@acme.de");
    expect(normaliseInviteEmail("ana+pedidos@acme.de")).toBe("ana+pedidos@acme.de"); // el +alias se conserva
    for (const bad of ["", "ana", "ana@acme", "a@@b.de", "a b@c.de", "a@b..de", "a,b@c.de", "<a>@b.de", "a@b.de\nbcc:x@y.de", "a:b@c.de", "a(b)@c.de", "a'b@c.de", "a@-b.de", "a@b-.de", "a@b_c.de", "{{a}}@b.de", "a[b]@c.de", `${"a".repeat(65)}@b.de`, `a@${"b".repeat(250)}.de`, null, 7, {}]) {
      expect(normaliseInviteEmail(bad), String(bad)).toBeNull();
    }
  });

  it("traduce los mensajes de la base a códigos y no registra valores", () => {
    const e = (message: string, extra: object = {}) => teamErrorFrom("team_x", { message, ...extra });
    expect(e("permission denied").code).toBe("forbidden");
    expect(e("team_invalid_data").code).toBe("invalid");
    expect(e("team_invitation_not_found").code).toBe("invitation_not_found");
    expect(e("team_invitation_unavailable", { hint: "expired" })).toMatchObject({ code: "invitation_unavailable", hint: "expired" });
    expect(e("team_email_mismatch", { hint: "unverified" })).toMatchObject({ code: "email_mismatch", hint: "unverified" });
    expect(e("team_already_member").code).toBe("already_member");
    expect(e("plan_limit:seats").code).toBe("seat_limit");
    expect(e("hard_limit:team_invitations").code).toBe("limit_reached");
    expect(e("hard_limit:team_invitations_daily").code).toBe("limit_reached");
    expect(e("team_resend_limit").code).toBe("limit_reached");
    expect(e("team_owner_protected").code).toBe("owner_protected");
    expect(e("team_self_change").code).toBe("self_change");
    expect(e("team_member_not_found").code).toBe("member_not_found");
    expect(e("team_last_admin").code).toBe("last_admin");
    expect(e("privacy_not_accepted").code).toBe("privacy_not_accepted");
    expect(e("x", { code: "23505" }).code).toBe("invalid");
    expect(e("x", { code: "22023" }).code).toBe("invalid");
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(e('duplicate key value violates unique constraint "x" Key (email)=(ana@acme.de)', { code: "XX000" }).code).toBe("unavailable");
    expect(e("connection reset", { code: "08006" }).code).toBe("unavailable");
    const logged = spy.mock.calls.map((c) => c.join(" ")).join("\n");
    expect(logged).not.toContain("ana@acme.de");
    expect(logged).toContain("[redacted]");
    expect(logged).toContain("connection reset");
  });
});

describe("invitar", () => {
  it("devuelve el enlace en claro una vez, guarda solo el sha256 y normaliza el correo", async () => {
    const c = await company();
    const tok = generateLinkToken();
    const r = await inviteMember(deps(c.owner, { newToken: () => tok }), { entityId: c.entity, email: "  Nueva.Persona@Example.TEST ", role: "viewer" });
    expect(r).toMatchObject({ entityId: c.entity, role: "viewer", sendCount: 1, resend: false, email: "nueva.persona@example.test", token: tok.token });
    expect(r.url).toBe(`https://asesoriafiscalecommerce.es/invitacion/${tok.token}/`);
    expect(new Date(r.expiresAt).getTime() - Date.now()).toBeGreaterThan(6.9 * 86_400_000);
    const row = await t.one<Record<string, unknown>>(`select * from public.entity_invitations where id = $1`, [r.invitationId]);
    expect(row.token_hash).toBe(hashLinkToken(tok.token));
    expect(JSON.stringify(row)).not.toContain(tok.token);
    expect(JSON.stringify(row)).not.toContain("nueva.persona");
  });

  it("reinvitar rota el enlace: el del primer envío deja de valer y sendCount sube", async () => {
    const c = await company();
    const email = emailOf(newId());
    const first = await inviteMember(deps(c.owner), { entityId: c.entity, email, role: "member" });
    await cool(c.entity);
    const second = await inviteMember(deps(c.admin), { entityId: c.entity, email: email.toUpperCase(), role: "member" });
    expect(second).toMatchObject({ invitationId: first.invitationId, resend: true, sendCount: 2 });
    expect(second.token).not.toBe(first.token);
    expect(await lookupInvitation(deps(null, { db: service }), first.token)).toBeNull();
    expect(await lookupInvitation(deps(null, { db: service }), second.token)).toMatchObject({ legalName: "Acme GmbH", role: "member", status: "pending" });
  });

  it("valida en la frontera sin llamar a la base: correo, rol, empresa", async () => {
    const rpc = vi.fn();
    const d: TeamDeps = { db: { rpc } };
    const ok = { entityId: newId(), email: "a@b.test", role: "viewer" as const };
    for (const bad of [{ ...ok, email: "no" }, { ...ok, email: "a@b.test\nbcc:x@y.test" }, { ...ok, role: "owner" }, { ...ok, role: "root" }, { ...ok, entityId: "nope" }, { ...ok, email: 5 }, {}]) {
      expect(await code(inviteMember(d, bad as never)), JSON.stringify(bad)).toBe("invalid");
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("traduce los fallos de la base: sin permiso, ya miembro, límite de reenvíos", async () => {
    const c = await company();
    const other = await company();
    const ok = (over: object = {}) => ({ entityId: c.entity, email: emailOf(newId()), role: "viewer" as const, ...over });
    expect(await code(inviteMember(deps(c.member), ok()))).toBe("forbidden");
    expect(await code(inviteMember(deps(other.owner), ok()))).toBe("forbidden");
    expect(await code(inviteMember(deps(null), ok()))).toBe("forbidden");
    expect(await code(inviteMember(deps(c.admin), ok({ role: "admin" })))).toBe("forbidden");
    expect(await code(inviteMember(deps(c.owner), ok({ email: emailOf(c.member) })))).toBe("already_member");
    const email = emailOf(newId());
    for (let n = 0; n < 10; n++) {
      await cool(c.entity);
      await t.db.query(`delete from app_private.team_invite_sends`);
      await inviteMember(deps(c.owner), ok({ email }));
    }
    await cool(c.entity);
    await t.db.query(`delete from app_private.team_invite_sends`);
    expect(await code(inviteMember(deps(c.owner), ok({ email })))).toBe("limit_reached");
  });

  it("L3/N2: reenviar sin esperar da «resend_cooldown»; el tope de 3 correos por dirección y empresa al día da «limit_reached»; otra empresa no nota nada", async () => {
    const c = await company();
    const other = await company();
    const email = emailOf(newId());
    await inviteMember(deps(c.owner), { entityId: c.entity, email, role: "viewer" });
    expect(await code(inviteMember(deps(c.owner), { entityId: c.entity, email, role: "viewer" }))).toBe("resend_cooldown");
    await cool(c.entity);
    await inviteMember(deps(c.owner), { entityId: c.entity, email, role: "viewer" });
    await cool(c.entity);
    await inviteMember(deps(c.owner), { entityId: c.entity, email, role: "viewer" }); // tercer correo desde esta empresa
    await cool(c.entity);
    expect(await code(inviteMember(deps(c.owner), { entityId: c.entity, email, role: "viewer" }))).toBe("limit_reached");
    // La otra empresa invita a esa dirección con total normalidad: no hay estado compartido (ni oráculo ni denegación cruzada).
    expect(await inviteMember(deps(other.owner), { entityId: other.entity, email, role: "viewer" })).toMatchObject({ resend: false, sendCount: 1 });
  });

  it("L5: solo direcciones ASCII; las demás se rechazan en la frontera sin llamar a la base", async () => {
    const rpc = vi.fn();
    const ok = { entityId: newId(), role: "viewer" as const };
    for (const email of ["añadir@acme.test", "ana@ácme.test", "ａｎａ@acme.test", "ana@acme.t\u0435st", "ana@acme.test\u200b", "ana\u202e@acme.test"]) {
      expect(await code(inviteMember({ db: { rpc } }, { ...ok, email })), email).toBe("invalid");
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it("L4: devuelve el nombre de la empresa y el de quien invita tal como están en la base", async () => {
    const c = await company();
    await t.db.query(`update public.profiles set full_name = 'Ana Weber' where id = $1`, [c.admin]);
    const r = await inviteMember(deps(c.admin), { entityId: c.entity, email: emailOf(newId()), role: "viewer" });
    expect(r).toMatchObject({ companyName: "Acme GmbH", inviterName: "Ana Weber" });
    expect(await inviteMember({ db: { rpc: async () => ({ data: { id: newId(), role: "viewer", expires_at: "x", send_count: 1, resend: false }, error: null }) } }, { entityId: c.entity, email: "a@b.test", role: "viewer" }).catch((e: TeamError) => e.code)).toBe("unavailable");
  });

  it("si el cliente de la base falla de red o lanza, el error es «unavailable» y no filtra el original", async () => {
    const boom: TeamDb = { rpc: () => Promise.reject(new Error("fetch failed https://x.supabase.co/rest/v1/rpc/team_invite?apikey=SECRET")) };
    const c = await company();
    try {
      await inviteMember({ db: boom }, { entityId: c.entity, email: "a@b.test", role: "viewer" });
      throw new Error("no ha fallado");
    } catch (e) {
      expect(e).toBeInstanceOf(TeamError);
      expect((e as TeamError).code).toBe("unavailable");
      expect(String((e as TeamError).message) + String((e as TeamError).stack)).not.toContain("SECRET");
    }
  });

  it("una respuesta con otra forma de la esperada es un fallo, no un dato", async () => {
    const bad: TeamDb = { rpc: async () => ({ data: { id: "no-uuid" }, error: null }) };
    expect(await code(inviteMember({ db: bad }, { entityId: newId(), email: "a@b.test", role: "viewer" }))).toBe("unavailable");
    expect(await code(listTeam({ db: { rpc: async () => ({ data: { members: 5 }, error: null }) } }, newId()))).toBe("unavailable");
  });
});

describe("listar, revocar, cambiar rol, quitar y salir", () => {
  it("listTeam devuelve camelCase validado; el que no gestiona no ve correos ni invitaciones", async () => {
    const c = await company();
    const inv = await inviteMember(deps(c.admin), { entityId: c.entity, email: emailOf(newId()), role: "viewer" });
    const mgr = await listTeam(deps(c.owner), c.entity);
    expect(mgr.myRole).toBe("owner");
    expect(mgr.members.map((m) => m.role)).toEqual(["owner", "admin", "member", "viewer"]);
    expect(mgr.members.every((m) => m.email)).toBe(true);
    expect(mgr.members.find((m) => m.isMe)!.userId).toBe(c.owner);
    expect(mgr.invitations).toHaveLength(1);
    expect(mgr.invitations[0]).toMatchObject({ id: inv.invitationId, role: "viewer", status: "pending", sendCount: 1, invitedBy: c.admin });
    expect(mgr.invitations[0]).toMatchObject({ resentBy: null });
    expect(mgr.invitations[0]!.emailHint).toMatch(/^[0-9a-f]•{3}@example\.test$/);
    expect(mgr.seats).toEqual({ used: 5, limit: null });
    expect(mgr.events[0]).toMatchObject({ action: "invite", actorId: c.admin, invitationId: inv.invitationId });
    const low = await listTeam(deps(c.viewer), c.entity);
    expect(low.myRole).toBe("viewer");
    expect(low.members.every((m) => m.email === null)).toBe(true);
    expect(low.invitations).toEqual([]);
    expect(low.seats).toBeNull();
    expect(await code(listTeam(deps((await company()).owner), c.entity))).toBe("forbidden");
    expect(await code(listTeam(deps(c.owner), "no-uuid"))).toBe("invalid");
  });

  it("revocar es idempotente; el id de otra empresa no existe; los ids se validan antes de la base", async () => {
    const c = await company();
    const inv = await inviteMember(deps(c.owner), { entityId: c.entity, email: emailOf(newId()), role: "viewer" });
    expect(await revokeInvitation(deps(c.admin), c.entity, inv.invitationId)).toBe(true);
    expect(await revokeInvitation(deps(c.admin), c.entity, inv.invitationId)).toBe(false);
    const other = await company();
    expect(await code(revokeInvitation(deps(other.owner), other.entity, inv.invitationId))).toBe("invitation_not_found");
    expect(await code(revokeInvitation(deps(c.member), c.entity, inv.invitationId))).toBe("forbidden");
    const rpc = vi.fn();
    expect(await code(revokeInvitation({ db: { rpc } }, "x", inv.invitationId))).toBe("invalid");
    expect(await code(revokeInvitation({ db: { rpc } }, c.entity, "x"))).toBe("invalid");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("cambiar rol, quitar y salir respetan al owner y a quien actúa", async () => {
    const c = await company();
    expect(await changeMemberRole(deps(c.owner), c.entity, c.member, "admin")).toBe(true);
    expect(await changeMemberRole(deps(c.owner), c.entity, c.member, "admin")).toBe(false);
    expect(await code(changeMemberRole(deps(c.admin), c.entity, c.owner, "viewer"))).toBe("owner_protected");
    expect(await code(changeMemberRole(deps(c.admin), c.entity, c.admin, "viewer"))).toBe("self_change");
    expect(await code(changeMemberRole(deps(c.owner), c.entity, newId(), "viewer"))).toBe("member_not_found");
    expect(await code(changeMemberRole(deps(c.viewer), c.entity, c.member, "viewer"))).toBe("forbidden");
    expect(await code(changeMemberRole(deps(c.owner), c.entity, c.member, "owner" as never))).toBe("invalid");
    expect(await code(removeMember(deps(c.admin), c.entity, c.owner))).toBe("owner_protected");
    expect(await code(removeMember(deps(c.owner), c.entity, c.owner))).toBe("owner_protected");
    expect(await removeMember(deps(c.owner), c.entity, c.viewer)).toBe(true);
    expect(await removeMember(deps(c.owner), c.entity, c.viewer)).toBe(false);
    expect(await code(leaveEntity(deps(c.owner), c.entity))).toBe("owner_protected");
    expect(await leaveEntity(deps(c.admin), c.entity)).toBe(true);
    expect(await code(leaveEntity(deps(c.admin), c.entity))).toBe("forbidden");
  });
});

describe("aceptar", () => {
  it("acepta con el token en claro (viaja solo su sha256) y entra con el rol; repetir es idempotente", async () => {
    const c = await company();
    const guest = newId();
    await mkUsers(guest);
    const inv = await inviteMember(deps(c.owner), { entityId: c.entity, email: emailOf(guest), role: "member" });
    const rpc = vi.fn(asUser(guest).rpc);
    const r = await acceptInvitation({ db: { rpc } }, inv.token);
    expect(r).toEqual({ entityId: c.entity, legalName: "Acme GmbH", role: "member", alreadyMember: false });
    expect(rpc).toHaveBeenCalledWith("team_accept", { p_token_hash: teamTokenHash(inv.token) });
    expect(JSON.stringify(rpc.mock.calls)).not.toContain(inv.token);
    expect(await acceptInvitation(deps(guest), inv.token)).toMatchObject({ role: "member", alreadyMember: true });
  });

  it("con otro correo, caducada o desconocida: errores claros; un token mal formado ni toca la base", async () => {
    const c = await company();
    const guest = newId();
    const stranger = newId();
    await mkUsers(guest, stranger);
    const inv = await inviteMember(deps(c.owner), { entityId: c.entity, email: emailOf(guest), role: "viewer" });
    expect(await code(acceptInvitation(deps(stranger), inv.token))).toBe("email_mismatch");
    expect(await code(acceptInvitation(deps(guest), generateLinkToken().token))).toBe("invitation_not_found");
    await revokeInvitation(deps(c.owner), c.entity, inv.invitationId);
    expect(await code(acceptInvitation(deps(guest), inv.token))).toBe("invitation_unavailable");
    const rpc = vi.fn();
    for (const bad of ["", "abc", null, undefined, 5, `${inv.token}x`]) expect(await code(acceptInvitation({ db: { rpc } }, bad))).toBe("invitation_not_found");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("sin sesión: forbidden", async () => {
    const c = await company();
    const inv = await inviteMember(deps(c.owner), { entityId: c.entity, email: emailOf(newId()), role: "viewer" });
    expect(await code(acceptInvitation(deps(null), inv.token))).toBe("forbidden");
  });
});

describe("búsqueda previa al inicio de sesión y barrido (service_role, reloj inyectado)", () => {
  it("lookupInvitation devuelve lo mínimo; el reloj inyectado da el estado efectivo; token malformado o desconocido: null", async () => {
    const c = await company();
    const inv = await inviteMember(deps(c.owner), { entityId: c.entity, email: emailOf(newId()), role: "viewer" });
    const svc = (now?: () => Date): TeamDeps => ({ db: service, now });
    const l = await lookupInvitation(svc(), inv.token);
    expect(l).toEqual({ legalName: "Acme GmbH", inviterName: null, role: "viewer", expiresAt: expect.any(String), status: "pending" });
    expect(Object.keys(l!).sort()).toEqual(["expiresAt", "inviterName", "legalName", "role", "status"]);
    // Con nombre de perfil, el aviso muestra quién invita (nunca su identificador ni su correo).
    await t.db.query(`update public.profiles set full_name = 'Ana Weber' where id = $1`, [c.admin]);
    const named = await inviteMember(deps(c.admin), { entityId: c.entity, email: emailOf(newId()), role: "viewer" });
    expect(await lookupInvitation(svc(), named.token)).toMatchObject({ inviterName: "Ana Weber" });
    expect(await lookupInvitation(svc(() => new Date(Date.now() + 8 * 86_400_000)), inv.token)).toMatchObject({ status: "expired" });
    expect(await lookupInvitation(svc(), generateLinkToken().token)).toBeNull();
    expect(await lookupInvitation(svc(), "no-token")).toBeNull();
    // El cliente de la sesión no puede llamar a la búsqueda: es del servidor.
    expect(await code(lookupInvitation(deps(c.owner), inv.token))).toBe("forbidden");
  });

  it("expireDueInvitations caduca con el reloj inyectado y devuelve cuántas; el cliente de la sesión no puede", async () => {
    const c = await company();
    await inviteMember(deps(c.owner), { entityId: c.entity, email: emailOf(newId()), role: "viewer" });
    await inviteMember(deps(c.owner), { entityId: c.entity, email: emailOf(newId()), role: "viewer" });
    // L2: un reloj inyectado en el futuro no adelanta nada (el de la base manda si va por detrás).
    expect(await expireDueInvitations({ db: service, now: () => new Date(Date.now() + 8 * 86_400_000) })).toBe(0);
    await backdate(c.entity);
    expect(await expireDueInvitations({ db: service, now: () => new Date() })).toBe(2);
    expect(await expireDueInvitations({ db: service })).toBe(0);
    expect(await code(expireDueInvitations(deps(c.owner)))).toBe("forbidden");
    expect(await code(expireDueInvitations({ db: { rpc: async () => ({ data: "x", error: null }) } }))).toBe("unavailable");
  });
});

describe("enlace plantado (auditoría): una huella elegida por quien llama no corresponde a ningún enlace utilizable", () => {
  it("el titular llama a team_invite con sha256(token que conoce): ni la consulta pública ni aceptar encuentran la invitación; la vía normal sí", async () => {
    const c = await company();
    const guest = newId();
    await mkUsers(guest);
    const known = generateLinkToken(); // quien llama conoce known.token y su sha256 (known.hash)
    const planted = await asUser(c.owner).rpc("team_invite", { p_entity: c.entity, p_email: emailOf(guest), p_role: "member", p_token_hash: known.hash });
    expect(planted.error).toBeNull(); // la base sigue aceptando la huella (es la puerta de topes, plazas y roles), pero:
    expect(await lookupInvitation({ db: service }, known.token)).toBeNull();
    expect(await code(acceptInvitation(deps(guest), known.token))).toBe("invitation_not_found");
    // La invitación real (el servidor calcula el HMAC) se encuentra y se acepta con su token.
    const other = newId();
    await mkUsers(other);
    const real = await inviteMember(deps(c.owner), { entityId: c.entity, email: emailOf(other), role: "member" });
    expect(await lookupInvitation({ db: service }, real.token)).toMatchObject({ legalName: "Acme GmbH", status: "pending" });
    expect(await acceptInvitation(deps(other), real.token)).toMatchObject({ entityId: c.entity, alreadyMember: false });
  });
});
