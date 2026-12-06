/**
 * Núcleo de las acciones de usuarios de la empresa y de aceptar una invitación (src/server/team/actions-core.ts), con dobles. Contrato de
 * las auditorías de TEAM: el autor sale de la sesión y nunca del formulario; la guarda (limitador antes de leer pertenencias, entityId
 * explícito, rol mínimo) va ANTES de la base de datos; errores cerrados (códigos, nunca texto de Postgres); el token solo sale de la
 * cookie, nunca de la entrada, y la cookie solo se borra cuando ya no sirve.
 */
import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { generateLinkToken } from "@/lib/security/link-token";
import type { EntityRole } from "@/server/app/entity-core";
import { acceptCore, changeRoleCore, inviteCore, leaveCore, removeMemberCore, revokeCore, type AcceptEnv, type Gate, type TeamActionEnv } from "@/server/team/actions-core";
import type { InviteResult } from "@/server/team/invite-send";
import type { InviteInput } from "@/server/team/schema";
import { inviteMember, type TeamDeps, type TeamRpcResult } from "@/server/team/service";

// L2 (ronda final): el secreto de desarrollo de las huellas exige además un Supabase local; esta prueba simula el entorno de desarrollo.
vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");

const ENTITY = randomUUID();
const USER = randomUUID();
const OTHER = randomUUID();
const INV = randomUUID();

interface Rig {
  env: TeamActionEnv;
  rpc: ReturnType<typeof vi.fn>;
  gate: ReturnType<typeof vi.fn>;
  invite: ReturnType<typeof vi.fn>;
}
/** `realInvite`: `invite` usa el servicio real (`inviteMember`) sobre el rpc doble, para probar la traducción de errores de la base. */
async function realInvite(team: TeamDeps, input: InviteInput): Promise<InviteResult> {
  const i = await inviteMember(team, input);
  return { invitationId: i.invitationId, role: i.role, expiresAt: i.expiresAt, resend: i.resend, delivery: "sent" };
}
function rig(opts: { gate?: Gate | "limited" | null; rpc?: (fn: string, args: Record<string, unknown>) => TeamRpcResult; invite?: () => Promise<InviteResult>; realInvite?: boolean } = {}): Rig {
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => (opts.rpc ? opts.rpc(fn, args) : { data: true, error: null }));
  const team: TeamDeps = { db: { rpc } };
  const gate = vi.fn(async () => (opts.gate === undefined ? { userId: USER, team } : opts.gate));
  const invite = vi.fn(opts.realInvite ? realInvite : (opts.invite ?? (async () => ({ invitationId: INV, role: "member" as const, expiresAt: "2026-12-13T10:00:00Z", resend: false, delivery: "sent" as const }))));
  return { env: { gate: gate as unknown as TeamActionEnv["gate"], invite: invite as unknown as TeamActionEnv["invite"] }, rpc, gate, invite };
}
const dbError = (message: string, hint?: string): TeamRpcResult => ({ data: null, error: { message, code: "P0001", hint } });

describe("guarda: sesión, limitador, entityId explícito y rol mínimo, antes de la base de datos", () => {
  it.each([
    ["invitar", (r: Rig) => inviteCore(r.env, { entityId: ENTITY, email: "a@acme.test", role: "member" }), "admin"],
    ["revocar", (r: Rig) => revokeCore(r.env, { entityId: ENTITY, invitationId: INV }), "admin"],
    ["cambiar el rol", (r: Rig) => changeRoleCore(r.env, { entityId: ENTITY, userId: OTHER, role: "viewer" }), "admin"],
    ["quitar a un miembro", (r: Rig) => removeMemberCore(r.env, { entityId: ENTITY, userId: OTHER }), "admin"],
    ["salir", (r: Rig) => leaveCore(r.env, { entityId: ENTITY }), "viewer"],
  ] as Array<[string, (r: Rig) => Promise<{ ok: boolean; code?: string }>, EntityRole]>)("%s pide el rol mínimo de la tabla y el entityId de la entrada", async (_n, run, min) => {
    const r = rig();
    expect((await run(r)).ok).toBe(true);
    expect(r.gate).toHaveBeenCalledWith(ENTITY, min);
  });

  it.each([
    ["sin sesión o sin pertenencia o con rol insuficiente (la guarda no distingue)", null, "forbidden"],
    ["limitador agotado", "limited", "rate_limited"],
  ] as const)("%s: cierra con un código y no toca la base", async (_n, gate, code) => {
    const r = rig({ gate });
    for (const res of [
      await inviteCore(r.env, { entityId: ENTITY, email: "a@acme.test", role: "member" }),
      await revokeCore(r.env, { entityId: ENTITY, invitationId: INV }),
      await changeRoleCore(r.env, { entityId: ENTITY, userId: OTHER, role: "viewer" }),
      await removeMemberCore(r.env, { entityId: ENTITY, userId: OTHER }),
      await leaveCore(r.env, { entityId: ENTITY }),
    ]) expect(res).toEqual({ ok: false, code });
    expect(r.rpc).not.toHaveBeenCalled();
    expect(r.invite).not.toHaveBeenCalled();
  });

  it("la entrada no puede traer el autor: invita con el identificador de la sesión aunque el formulario lo añada", async () => {
    const r = rig();
    const forged = { entityId: ENTITY, email: "a@acme.test", role: "member", inviterId: OTHER, userId: OTHER, actor: OTHER } as never;
    await inviteCore(r.env, forged);
    expect(r.invite).toHaveBeenCalledTimes(1);
    const [, input, ctx] = r.invite.mock.calls[0]!;
    expect(ctx).toEqual({ inviterId: USER });
    expect(input).toEqual({ entityId: ENTITY, email: "a@acme.test", role: "member" });
  });
});

describe("invitar", () => {
  it("devuelve el resultado del envío y si se reinvitó, sin enlace ni token", async () => {
    for (const delivery of ["sent", "disabled", "skipped", "duplicate", "suppressed", "failed"] as const) {
      const r = rig({ invite: async () => ({ invitationId: INV, role: "viewer", expiresAt: "2026-12-13T10:00:00Z", resend: true, delivery }) });
      const res = await inviteCore(r.env, { entityId: ENTITY, email: "a@acme.test", role: "viewer" });
      expect(res).toEqual({ ok: true, delivery, resend: true, role: "viewer" });
    }
  });

  it("los errores de la base salen como códigos cerrados; nunca texto de Postgres", async () => {
    const cases: Array<[string, string]> = [
      ["team_resend_cooldown", "resend_cooldown"],
      ["hard_limit:team_invitations", "limit_reached"],
      ["hard_limit:team_invitations_daily", "limit_reached"],
      ["team_address_limit", "limit_reached"],
      ["team_resend_limit", "limit_reached"],
      ["plan_limit:seats", "seat_limit"],
      ["team_already_member", "already_member"],
      ["team_invalid_data", "invalid"],
      ["permission denied", "forbidden"],
    ];
    for (const [message, code] of cases) {
      const r = rig({ rpc: () => dbError(message), realInvite: true });
      const res = await inviteCore(r.env, { entityId: ENTITY, email: "a@acme.test", role: "member" });
      expect(res, message).toEqual({ ok: false, code });
      expect(JSON.stringify(res)).not.toMatch(/Postgres|P0001|plan_limit|team_|hard_limit/);
    }
  });

  it("un correo o un rol no válidos responden «invalid» sin pedir la guarda ni llamar al envío", async () => {
    const r = rig();
    for (const bad of [{ entityId: ENTITY, email: "no", role: "member" }, { entityId: ENTITY, email: "a@acme.test", role: "owner" }, { entityId: "x", email: "a@acme.test", role: "member" }, {}, null, "x"]) {
      expect(await inviteCore(r.env, bad as never)).toEqual({ ok: false, code: "invalid" });
    }
    expect(r.gate).not.toHaveBeenCalled();
    expect(r.invite).not.toHaveBeenCalled();
  });

  it("un fallo inesperado no filtra su mensaje: «unavailable»", async () => {
    const r = rig({ invite: async () => Promise.reject(new Error("connect ECONNREFUSED 10.0.0.1:5432 password=secret")) });
    expect(await inviteCore(r.env, { entityId: ENTITY, email: "a@acme.test", role: "member" })).toEqual({ ok: false, code: "unavailable" });
  });

  it("«permission denied» con la pista de solo owner se distingue para dar un mensaje útil", async () => {
    const r = rig({ rpc: () => dbError("permission denied", "admin_role_owner_only"), realInvite: true });
    expect(await inviteCore(r.env, { entityId: ENTITY, email: "a@acme.test", role: "admin" })).toEqual({ ok: false, code: "owner_only" });
  });
});

describe("revocar, cambiar el rol, quitar y salir", () => {
  it("revocar devuelve si cambió algo (idempotente)", async () => {
    expect(await revokeCore(rig({ rpc: () => ({ data: true, error: null }) }).env, { entityId: ENTITY, invitationId: INV })).toEqual({ ok: true, changed: true });
    expect(await revokeCore(rig({ rpc: () => ({ data: false, error: null }) }).env, { entityId: ENTITY, invitationId: INV })).toEqual({ ok: true, changed: false });
  });

  it("revocar una aceptada, cambiar al owner o a uno mismo, quitar a quien no está: códigos cerrados", async () => {
    expect(await revokeCore(rig({ rpc: () => dbError("team_invitation_unavailable", "accepted") }).env, { entityId: ENTITY, invitationId: INV })).toEqual({ ok: false, code: "invitation_unavailable" });
    expect(await changeRoleCore(rig({ rpc: () => dbError("team_owner_protected") }).env, { entityId: ENTITY, userId: OTHER, role: "admin" })).toEqual({ ok: false, code: "owner_protected" });
    expect(await changeRoleCore(rig({ rpc: () => dbError("team_self_change") }).env, { entityId: ENTITY, userId: USER, role: "viewer" })).toEqual({ ok: false, code: "self_change" });
    expect(await removeMemberCore(rig({ rpc: () => dbError("team_member_not_found") }).env, { entityId: ENTITY, userId: OTHER })).toEqual({ ok: false, code: "member_not_found" });
    expect(await leaveCore(rig({ rpc: () => dbError("team_owner_protected") }).env, { entityId: ENTITY })).toEqual({ ok: false, code: "owner_protected" });
  });

  it("identificadores mal formados: «invalid» sin llamar a la base", async () => {
    const r = rig();
    expect(await revokeCore(r.env, { entityId: ENTITY, invitationId: "x" })).toEqual({ ok: false, code: "invalid" });
    expect(await changeRoleCore(r.env, { entityId: ENTITY, userId: "x", role: "viewer" })).toEqual({ ok: false, code: "invalid" });
    expect(await changeRoleCore(r.env, { entityId: ENTITY, userId: OTHER, role: "owner" as never })).toEqual({ ok: false, code: "invalid" });
    expect(await removeMemberCore(r.env, { entityId: ENTITY, userId: 5 as never })).toEqual({ ok: false, code: "invalid" });
    expect(r.rpc).not.toHaveBeenCalled();
  });

  it("cambiar el rol y quitar devuelven si cambió algo", async () => {
    expect(await changeRoleCore(rig({ rpc: () => ({ data: false, error: null }) }).env, { entityId: ENTITY, userId: OTHER, role: "viewer" })).toEqual({ ok: true, changed: false });
    expect(await removeMemberCore(rig().env, { entityId: ENTITY, userId: OTHER })).toEqual({ ok: true, changed: true });
    expect(await leaveCore(rig().env, { entityId: ENTITY })).toEqual({ ok: true, changed: true });
  });
});

describe("aceptar: POST explícito, token solo de la cookie", () => {
  const TOKEN = generateLinkToken().token;
  function accept(over: Partial<AcceptEnv> & { rpc?: (fn: string, args: Record<string, unknown>) => TeamRpcResult } = {}) {
    const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) =>
      over.rpc ? over.rpc(fn, args) : { data: { entity_id: ENTITY, legal_name: "Acme GmbH", role: "member", already_member: false }, error: null },
    );
    const env: AcceptEnv = {
      token: over.token ?? (async () => TOKEN),
      session: over.session ?? (async () => ({ userId: USER, team: { db: { rpc } } })),
    };
    return { env, rpc };
  }

  it("acepta con el token de la cookie, devuelve la empresa y manda borrar la cookie", async () => {
    const a = accept();
    expect(await acceptCore(a.env)).toEqual({ ok: true, entityId: ENTITY, alreadyMember: false, clearToken: true });
    expect(a.rpc).toHaveBeenCalledTimes(1);
    expect(a.rpc.mock.calls[0]![0]).toBe("team_accept");
    expect(JSON.stringify(a.rpc.mock.calls[0]![1])).not.toContain(TOKEN);
  });

  it("sin cookie o con un token mal formado: «invitation_not_found» sin tocar la base", async () => {
    for (const token of [null, "no-token", ""]) {
      const a = accept({ token: async () => token });
      expect(await acceptCore(a.env)).toMatchObject({ ok: false, code: "invitation_not_found", clearToken: true });
      expect(a.rpc).not.toHaveBeenCalled();
    }
  });

  it("sin sesión: «forbidden», conserva la cookie y no toca la base; limitador agotado: «rate_limited», también conserva", async () => {
    const out = accept({ session: async () => null });
    expect(await acceptCore(out.env)).toEqual({ ok: false, code: "forbidden", clearToken: false });
    expect(out.rpc).not.toHaveBeenCalled();
    const lim = accept({ session: async () => "limited" });
    expect(await acceptCore(lim.env)).toEqual({ ok: false, code: "rate_limited", clearToken: false });
  });

  it("el limitador va antes de leer la cookie? no: se pide la sesión primero, y la cookie solo se lee con sesión y cupo", async () => {
    const token = vi.fn(async () => TOKEN);
    await acceptCore(accept({ token, session: async () => "limited" }).env);
    expect(token).not.toHaveBeenCalled();
  });

  it("correo distinto o sin verificar: mensaje cerrado con pista y la cookie se conserva (puede entrar con otra cuenta)", async () => {
    const mismatch = accept({ rpc: () => dbError("team_email_mismatch") });
    expect(await acceptCore(mismatch.env)).toEqual({ ok: false, code: "email_mismatch", clearToken: false });
    const unverified = accept({ rpc: () => dbError("team_email_mismatch", "unverified") });
    expect(await acceptCore(unverified.env)).toEqual({ ok: false, code: "email_mismatch", hint: "unverified", clearToken: false });
    const privacy = accept({ rpc: () => dbError("privacy_not_accepted") });
    expect(await acceptCore(privacy.env)).toEqual({ ok: false, code: "privacy_not_accepted", clearToken: false });
    const seats = accept({ rpc: () => dbError("plan_limit:seats") });
    expect(await acceptCore(seats.env)).toEqual({ ok: false, code: "seat_limit", clearToken: false });
  });

  it("caducada, revocada o usada: pista cerrada y la cookie se conserva (la pantalla las explica al recargar); no encontrada la borra", async () => {
    for (const hint of ["expired", "revoked", "accepted"]) {
      const a = accept({ rpc: () => dbError("team_invitation_unavailable", hint) });
      expect(await acceptCore(a.env)).toEqual({ ok: false, code: "invitation_unavailable", hint, clearToken: false });
    }
    const odd = accept({ rpc: () => dbError("team_invitation_unavailable", "otra cosa con <b>html</b>") });
    expect(await acceptCore(odd.env)).toEqual({ ok: false, code: "invitation_unavailable", clearToken: false });
    expect(await acceptCore(accept({ rpc: () => dbError("team_invitation_not_found") }).env)).toMatchObject({ code: "invitation_not_found", clearToken: true });
  });

  it("ya era miembro: acepta sin cambiar nada y también borra la cookie", async () => {
    const a = accept({ rpc: () => ({ data: { entity_id: ENTITY, legal_name: "Acme", role: "viewer", already_member: true }, error: null }) });
    expect(await acceptCore(a.env)).toEqual({ ok: true, entityId: ENTITY, alreadyMember: true, clearToken: true });
  });

  it("fallo de infraestructura: «unavailable» y la cookie se conserva para reintentar", async () => {
    const a = accept({ rpc: () => dbError("connection reset") });
    expect(await acceptCore(a.env)).toEqual({ ok: false, code: "unavailable", clearToken: false });
  });
});
