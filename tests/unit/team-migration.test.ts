/**
 * Migración de usuarios de la empresa (20261206120000_team.sql, TEAM) sobre PGlite con todas las anteriores: invitaciones con el
 * correo y el token solo como sha256, una pendiente por empresa y correo, rotación al reinvitar, topes (20 pendientes, 30 al día,
 * 10 reenvíos), plazas del plan (miembros + pendientes), aceptación ligada al correo verificado, reglas de rol y del propietario,
 * salir, caducidad, RLS y privilegios (nadie escribe en entity_members ni lee las tablas) y reversión.
 */
import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { generateLinkToken } from "@/lib/security/link-token";
import { createTestDb, migrationFiles, readSql, rollbackDir, type TestDb } from "./helpers/pglite";

const MIGRATION = "20261206120000_team";
/** Los tres puntos medios de la pista del correo («l•••@acme.test»). */
const DOTS = String.fromCharCode(0x2022).repeat(3);
let t: TestDb;

const emailOf = (id: string) => `${id}@example.test`;
const keyOf = (email: string) => createHash("sha256").update(email.trim().toLowerCase(), "utf8").digest("hex");
const newId = () => randomUUID();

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

/** Empresa con owner, admin, member y viewer (insertados como propietario de la base: nadie más puede escribir en entity_members). */
const company = async (opts: { members?: boolean } = {}): Promise<Company> => {
  const c = { entity: "", owner: newId(), admin: newId(), member: newId(), viewer: newId() };
  await mkUsers(c.owner, c.admin, c.member, c.viewer);
  c.entity = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Acme GmbH', 'DE') returning id`, [c.owner])).id;
  await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [c.entity, c.owner]);
  if (opts.members !== false) {
    await t.db.query(
      `insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'admin'), ($1, $3, 'member'), ($1, $4, 'viewer')`,
      [c.entity, c.admin, c.member, c.viewer],
    );
  }
  return c;
};

const as = <T = Record<string, unknown>>(user: string | null, sql: string, params: unknown[] = [], aal: "aal1" | "aal2" = "aal1") => t.as<T>(user, aal, sql, params);
const callOne = async <T = Record<string, unknown>>(user: string | null, sql: string, params: unknown[] = [], aal: "aal1" | "aal2" = "aal1"): Promise<T> =>
  (await as<{ r: T }>(user, sql, params, aal))[0]!.r;

interface Invited {
  id: string;
  token: string;
  hash: string;
  r: { id: string; role: string; expires_at: string; send_count: number; resend: boolean; company_name: string; inviter_name: string | null };
}
/** Quita el enfriamiento de reenvío y el tope por dirección de esa dirección (las pruebas que NO los miden no deben tropezar con ellos). */
const cool = async (entity: string, email: string) => {
  await t.db.query(`update app_private.team_invite_sends set sent_at = sent_at - interval '1 hour' where entity_id = $1 and email_key = $2`, [entity, keyOf(email)]);
  await t.db.exec(`alter table public.entity_invitations disable trigger entity_invitations_guard`);
  await t.db.query(`update public.entity_invitations set last_sent_at = now() - interval '1 hour' where entity_id = $1 and email_key = $2 and status = 'pending'`, [entity, keyOf(email)]);
  await t.db.exec(`alter table public.entity_invitations enable trigger entity_invitations_guard`);
};
const relax = async (entity: string, email: string) => {
  await cool(entity, email);
  await t.db.query(`delete from app_private.team_invite_sends where email_key = $1`, [keyOf(email)]);
};
const invite = async (user: string, entity: string, email: string, role = "member", tok = generateLinkToken(), strict = false): Promise<Invited> => {
  if (!strict) await relax(entity, email);
  const r = await callOne<Invited["r"]>(user, `select public.team_invite($1, $2, $3, $4) as r`, [entity, email, role, tok.hash]);
  return { id: r.id, token: tok.token, hash: tok.hash, r };
};
const accept = (user: string | null, hash: string, aal: "aal1" | "aal2" = "aal1") =>
  callOne<{ entity_id: string; legal_name: string; role: string; already_member: boolean }>(user, `select public.team_accept($1) as r`, [hash], aal);
const lookup = async (hash: string, now: string | null = null) =>
  (await t.asService<{ r: Record<string, unknown> | null }>(`select public.team_invitation_lookup($1, $2) as r`, [hash, now]))[0]!.r;
const inv = (id: string) => t.one<Record<string, unknown>>(`select * from public.entity_invitations where id = $1`, [id]);
const roleOf = async (entity: string, user: string) =>
  (await t.db.query<{ role: string }>(`select role from public.entity_members where entity_id = $1 and user_id = $2`, [entity, user])).rows[0]?.role ?? null;
const membersOf = async (entity: string) => (await t.one<{ n: number }>(`select count(*)::int as n from public.entity_members where entity_id = $1`, [entity])).n;
/** Caduca una invitación sin tocar el reloj de la base: el disparador impide cambiar created_at, así que se apaga un instante. */
const backdate = async (id: string, days = 8) => {
  await t.db.exec(`alter table public.entity_invitations disable trigger entity_invitations_guard`);
  await t.db.query(`update public.entity_invitations set created_at = now() - make_interval(days => $2 + 7), expires_at = now() - make_interval(days => $2), last_sent_at = now() - make_interval(days => $2 + 7) where id = $1`, [id, days]);
  await t.db.exec(`alter table public.entity_invitations enable trigger entity_invitations_guard`);
};
/** Envejece una invitación ya decidida (aceptada, revocada o caducada) hasta hace `days` días. */
const age = async (id: string, days: number) => {
  await t.db.exec(`alter table public.entity_invitations disable trigger entity_invitations_guard`);
  await t.db.query(
    `update public.entity_invitations set created_at = now() - make_interval(days => $2 + 7), expires_at = now() - make_interval(days => $2), last_sent_at = now() - make_interval(days => $2 + 7),
            revoked_at = case when status = 'revoked' then now() - make_interval(days => $2) end, accepted_at = case when status = 'accepted' then now() - make_interval(days => $2) end where id = $1`,
    [id, days],
  );
  await t.db.exec(`alter table public.entity_invitations enable trigger entity_invitations_guard`);
};
const events = async (entity: string) =>
  (await t.db.query<{ action: string; actor_id: string | null; target_user_id: string | null; role: string | null }>(
    `select action, actor_id, target_user_id, role from public.entity_team_events where entity_id = $1 order by id`, [entity])).rows;
const enforceSeats = async (on: boolean) => t.db.query(`update public.billing_config set enforce_limits = $1`, [on]);
const control = (owner: string) => t.db.query(`insert into public.subscriptions (user_id, plan, status) values ($1, 'control', 'active') on conflict (user_id) do update set plan = 'control', status = 'active'`, [owner]);

beforeAll(async () => {
  t = await createTestDb();
}, 60_000);

describe("fichero y reversión", () => {
  it("va después del dominio y del cobro, tiene reversión y la reversión no deja rastro y se puede volver a aplicar", async () => {
    const names = migrationFiles().map((f) => path.basename(f, ".sql"));
    expect(names.indexOf(MIGRATION)).toBeGreaterThan(names.indexOf("20261204100000_billing"));
    expect(names.indexOf(MIGRATION)).toBeGreaterThan(names.indexOf("20261203230000_app_domain"));
    const down = readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`));
    expect(down).toMatch(/drop table if exists public\.entity_invitations/);

    const t2 = await createTestDb();
    await t2.db.exec(down);
    const left = await t2.db.query<{ n: number }>(
      `select (select count(*) from pg_tables where tablename in ('entity_invitations', 'entity_team_events'))
            + (select count(*) from pg_proc where proname like 'team\\_%' or proname = 'entity_invitations_guard') as n`,
    );
    expect(Number(left.rows[0]!.n)).toBe(0);
    // service_role recupera la escritura que le da el dominio y email_log.kind vuelve a la lista del dominio.
    const c = newId();
    await t2.users(c);
    const e = (await t2.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'X', 'DE') returning id`, [c])).id;
    await t2.asService(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [e, c]);
    await expect(t2.db.query(`insert into public.email_log (user_id, kind, dedupe_key) values ($1, 'entity_invite', 'x')`, [c])).rejects.toThrow();
    await t2.db.exec(readSql(migrationFiles().find((f) => f.includes(MIGRATION))!));
    await t2.db.query(`insert into public.email_log (user_id, kind, dedupe_key) values ($1, 'entity_invite', 'x')`, [c]);
  }, 60_000);

  it("la reversión borra los registros entity_invite antes de estrechar la lista de tipos", async () => {
    const t2 = await createTestDb();
    const c = newId();
    await t2.users(c);
    await t2.db.query(`insert into public.email_log (user_id, kind, dedupe_key) values ($1, 'entity_invite', 'x'), ($1, 'welcome', 'w')`, [c]);
    await t2.db.exec(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`)));
    expect((await t2.db.query(`select kind from public.email_log`)).rows).toEqual([{ kind: "welcome" }]);
  }, 60_000);
});

describe("privilegios y RLS: las tablas no se leen ni se escriben desde fuera", () => {
  it("anon, authenticated y service_role no tocan entity_invitations ni entity_team_events", async () => {
    const c = await company();
    const i = await invite(c.owner, c.entity, emailOf(newId()));
    for (const table of ["entity_invitations", "entity_team_events"]) {
      for (const who of [null, c.owner, c.admin, c.member]) {
        await expect(as(who, `select * from public.${table}`), `${table} ${who}`).rejects.toThrow(/permission denied/);
      }
      await expect(t.asService(`select * from public.${table}`), `${table} service`).rejects.toThrow(/permission denied/);
    }
    await expect(as(c.owner, `insert into public.entity_invitations (entity_id, email_key, role, token_hash, expires_at) values ($1, $2, 'member', $3, now() + interval '1 day')`, [c.entity, "a".repeat(64), "b".repeat(64)], "aal2")).rejects.toThrow(/permission denied/);
    await expect(as(c.owner, `update public.entity_invitations set role = 'admin' where id = $1`, [i.id], "aal2")).rejects.toThrow(/permission denied/);
    await expect(as(c.owner, `delete from public.entity_invitations where id = $1`, [i.id], "aal2")).rejects.toThrow(/permission denied/);
  });

  it("nadie escribe en entity_members directamente (ni siquiera el servidor): solo las funciones", async () => {
    const c = await company();
    const x = newId();
    await mkUsers(x);
    await expect(t.asService(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'member')`, [c.entity, x])).rejects.toThrow(/permission denied/);
    await expect(t.asService(`update public.entity_members set role = 'admin' where entity_id = $1 and user_id = $2`, [c.entity, c.member])).rejects.toThrow(/permission denied/);
    await expect(t.asService(`delete from public.entity_members where entity_id = $1 and user_id = $2`, [c.entity, c.member])).rejects.toThrow(/permission denied/);
    for (const who of [c.owner, c.admin]) {
      await expect(as(who, `insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'member')`, [c.entity, x], "aal2")).rejects.toThrow(/permission denied/);
      await expect(as(who, `update public.entity_members set role = 'admin' where entity_id = $1 and user_id = $2`, [c.entity, c.member], "aal2")).rejects.toThrow(/permission denied/);
      await expect(as(who, `delete from public.entity_members where entity_id = $1 and user_id = $2`, [c.entity, c.member], "aal2")).rejects.toThrow(/permission denied/);
    }
    // El servidor sigue leyendo.
    expect((await t.asService(`select user_id from public.entity_members where entity_id = $1`, [c.entity])).length).toBe(4);
  });

  it("las funciones del cliente solo las ejecuta authenticated; las del servidor, solo service_role; anon, ninguna", async () => {
    const c = await company();
    const h = generateLinkToken().hash;
    const client: [string, unknown[]][] = [
      [`select public.team_invite($1, 'a@b.test', 'member', $2)`, [c.entity, h]],
      [`select public.team_list($1)`, [c.entity]],
      [`select public.team_revoke_invitation($1, $1)`, [c.entity]],
      [`select public.team_accept($1)`, [h]],
      [`select public.team_change_role($1, $1, 'member')`, [c.entity]],
      [`select public.team_remove_member($1, $1)`, [c.entity]],
      [`select public.team_leave($1)`, [c.entity]],
    ];
    for (const [sql, params] of client) {
      await expect(as(null, sql, params), sql).rejects.toThrow(/permission denied/);
      await expect(t.asService(sql, params), `${sql} service`).rejects.toThrow(/permission denied/);
    }
    const server: [string, unknown[]][] = [
      [`select public.team_invitation_lookup($1, null)`, [h]],
      [`select public.team_invitations_expire_due(null)`, []],
    ];
    for (const [sql, params] of server) {
      await expect(as(null, sql, params), sql).rejects.toThrow(/permission denied/);
      await expect(as(c.owner, sql, params, "aal2"), `${sql} owner`).rejects.toThrow(/permission denied/);
      await t.asService(sql, params);
    }
  });

  it("las funciones internas no se conceden a nadie y todas las SECURITY DEFINER fijan search_path", async () => {
    const rows = (await t.db.query<{ fn: string; def: boolean; cfg: string[] | null; anon: boolean; auth: boolean; svc: boolean }>(
      `select p.oid::regprocedure::text as fn, p.prosecdef as def, p.proconfig as cfg,
              has_function_privilege('anon', p.oid, 'execute') as anon,
              has_function_privilege('authenticated', p.oid, 'execute') as auth,
              has_function_privilege('service_role', p.oid, 'execute') as svc
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where (n.nspname = 'public' and p.proname like 'team\\_%')
           or (n.nspname = 'app_private' and (p.proname like 'team\\_%' or p.proname = 'entity_invitations_guard'))`,
    )).rows;
    expect(rows.length).toBeGreaterThanOrEqual(16);
    for (const r of rows) {
      expect(r.anon, `${r.fn} anon`).toBe(false);
      if (r.fn.startsWith("app_private.")) {
        expect(r.auth, `${r.fn} authenticated`).toBe(false);
        expect(r.svc, `${r.fn} service_role`).toBe(false);
      } else if (/^(public\.)?team_(invitation_lookup|invitations_expire_due)\(/.test(r.fn)) {
        expect(r.auth, `${r.fn} authenticated`).toBe(false);
        expect(r.svc, `${r.fn} service_role`).toBe(true);
      } else {
        // I2: las del cliente las ejecuta solo authenticated; ni service_role (que además no tiene identidad de usuario).
        expect(r.auth, `${r.fn} authenticated`).toBe(true);
        expect(r.svc, `${r.fn} service_role`).toBe(false);
      }
      if (r.def) expect(r.cfg?.some((c) => c.startsWith("search_path=")), `${r.fn} search_path`).toBe(true);
    }
  });
});

describe("invitar", () => {
  it("el owner invita: guarda solo la huella del correo y del token, caduca a 7 días y deja traza sin correos", async () => {
    const c = await company();
    const email = `  Nuevo.Usuario+x@Example.TEST `;
    const tok = generateLinkToken();
    const i = await invite(c.owner, c.entity, email, "member", tok);
    expect(i.r).toMatchObject({ role: "member", send_count: 1, resend: false });
    const row = await inv(i.id);
    expect(row).toMatchObject({ entity_id: c.entity, role: "member", status: "pending", invited_by: c.owner, send_count: 1, token_hash: tok.hash, email_key: keyOf(email) });
    // La base no contiene el correo ni el token en ninguna columna ni en la traza.
    const dump = JSON.stringify(row) + JSON.stringify(await events(c.entity)) + JSON.stringify((await t.db.query(`select * from public.entity_team_events`)).rows);
    expect(dump).not.toContain("nuevo.usuario");
    // Lo único que queda del correo es la pista (primera letra y dominio), que se guarda con la fila.
    expect(row.email_hint).toBe(`n${DOTS}@example.test`);
    expect(dump.split(row.email_hint as string).join("")).not.toContain("example.test");
    expect(dump).not.toContain(tok.token);
    const days = (new Date(row.expires_at as string).getTime() - new Date(row.created_at as string).getTime()) / 86_400_000;
    expect(days).toBeCloseTo(7, 3);
    expect((await events(c.entity)).at(-1)).toEqual({ action: "invite", actor_id: c.owner, target_user_id: null, role: "member" });
  });

  it("un admin invita a member y viewer, pero no concede el rol admin; member y viewer no invitan", async () => {
    const c = await company();
    await invite(c.admin, c.entity, emailOf(newId()), "member");
    await invite(c.admin, c.entity, emailOf(newId()), "viewer");
    await expect(invite(c.admin, c.entity, emailOf(newId()), "admin")).rejects.toThrow(/permission denied/);
    await invite(c.owner, c.entity, emailOf(newId()), "admin");
    for (const who of [c.member, c.viewer]) await expect(invite(who, c.entity, emailOf(newId()), "viewer")).rejects.toThrow(/permission denied/);
  });

  it("quien no es de la empresa, el anónimo y el administrador del despacho no invitan (y no se distingue «no existe»)", async () => {
    const c = await company();
    const other = await company();
    const staff = newId();
    await mkUsers(staff);
    await t.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'Admin')`, [staff]);
    for (const who of [other.owner, other.admin, staff]) await expect(invite(who, c.entity, emailOf(newId()))).rejects.toThrow(/permission denied/);
    await expect(invite(c.owner, newId(), emailOf(newId()))).rejects.toThrow(/permission denied/);
    await expect(as(null, `select public.team_invite($1, 'a@b.test', 'member', $2)`, [c.entity, generateLinkToken().hash])).rejects.toThrow(/permission denied/);
    await expect(as(c.owner, `select public.team_invite($1, 'a@b.test', 'member', $2)`, [c.entity, generateLinkToken().hash], "aal1")).resolves.toBeDefined();
    // Sesión anónima de Supabase (is_anonymous) con el id de un owner: tampoco.
    await expect(t.as(c.owner, "aal2", `select public.team_invite($1, 'z@b.test', 'member', $2)`, [c.entity, generateLinkToken().hash], { is_anonymous: true })).rejects.toThrow(/permission denied/);
  });

  it("con segundo factor verificado, aal1 no vale para ninguna función; aal2 sí", async () => {
    const c = await company();
    await t.db.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified'), ($2, 'verified')`, [c.owner, c.member]);
    const i = await invite(c.admin, c.entity, emailOf(newId()), "viewer");
    await expect(invite(c.owner, c.entity, emailOf(newId()))).rejects.toThrow(/permission denied/);
    await expect(as(c.owner, `select public.team_list($1)`, [c.entity], "aal1")).rejects.toThrow(/permission denied/);
    await expect(as(c.owner, `select public.team_revoke_invitation($1, $2)`, [c.entity, i.id], "aal1")).rejects.toThrow(/permission denied/);
    await expect(as(c.owner, `select public.team_change_role($1, $2, 'viewer')`, [c.entity, c.member], "aal1")).rejects.toThrow(/permission denied/);
    await expect(as(c.owner, `select public.team_remove_member($1, $2)`, [c.entity, c.member], "aal1")).rejects.toThrow(/permission denied/);
    await expect(as(c.member, `select public.team_leave($1)`, [c.entity], "aal1")).rejects.toThrow(/permission denied/);
    const ok = await callOne<{ id: string }>(c.owner, `select public.team_invite($1, $2, 'member', $3) as r`, [c.entity, emailOf(newId()), generateLinkToken().hash], "aal2");
    expect(ok.id).toBeTruthy();
    expect(await callOne<unknown[]>(c.owner, `select public.team_list($1) -> 'members' as r`, [c.entity], "aal2")).toHaveLength(4);
  });

  it("valida la entrada: rol, correo, huella del token", async () => {
    const c = await company();
    const ok = generateLinkToken().hash;
    for (const role of ["owner", "root", "", null]) await expect(callOne(c.owner, `select public.team_invite($1, $2, $3, $4) as r`, [c.entity, emailOf(newId()), role, ok])).rejects.toThrow(/team_invalid_data/);
    const badEmails = ["", "sin-arroba", "a@b", "a@@b.test", "a b@c.test", "a@b .test", "<x>@b.test", "a,b@c.test", "a@.test", "a@b..test", `${"x".repeat(65)}@b.test`, `a@${"b".repeat(250)}.test`, "a@b.test\nbcc:x@y.test", null];
    for (const e of badEmails) await expect(callOne(c.owner, `select public.team_invite($1, $2, 'member', $3) as r`, [c.entity, e, ok]), String(e)).rejects.toThrow(/team_invalid_data/);
    for (const h of ["", "abc", "A".repeat(64), "g".repeat(64), null, ok.toUpperCase()]) await expect(callOne(c.owner, `select public.team_invite($1, $2, 'member', $3) as r`, [c.entity, emailOf(newId()), h]), String(h)).rejects.toThrow(/team_invalid_data/);
    await expect(callOne(c.owner, `select public.team_invite(null, $1, 'member', $2) as r`, [emailOf(newId()), ok])).rejects.toThrow(/team_invalid_data/);
  });

  it("no se invita a quien ya es miembro de esa empresa (ni con otra mayúscula)", async () => {
    const c = await company();
    await expect(invite(c.owner, c.entity, emailOf(c.member).toUpperCase())).rejects.toThrow(/team_already_member/);
    await expect(invite(c.owner, c.entity, `  ${emailOf(c.owner)}  `)).rejects.toThrow(/team_already_member/);
  });

  it("una pendiente por empresa y correo: reinvitar rota el enlace, renueva la caducidad y puede cambiar el rol", async () => {
    const c = await company();
    const email = emailOf(newId());
    const first = await invite(c.owner, c.entity, email, "viewer");
    await backdate(first.id, -3); // aún vigente, pero la caducidad se acerca (vence en 3 días)
    const second = await invite(c.admin, c.entity, `  ${email.toUpperCase()} `, "member");
    expect(second.id).toBe(first.id);
    expect(second.r).toMatchObject({ resend: true, send_count: 2, role: "member" });
    const row = await inv(first.id);
    expect(row).toMatchObject({ token_hash: second.hash, role: "member", invited_by: c.owner, resent_by: c.admin, status: "pending" });
    expect((new Date(row.expires_at as string).getTime() - Date.now()) / 86_400_000).toBeGreaterThan(6.9);
    // El enlace anterior ya no existe; el nuevo sí.
    expect(await lookup(first.hash)).toBeNull();
    expect(await lookup(second.hash)).toMatchObject({ role: "member", status: "pending" });
    await expect(accept(c.viewer, first.hash)).rejects.toThrow(/team_invitation_not_found/);
    expect((await t.db.query(`select 1 from public.entity_invitations where entity_id = $1 and status = 'pending'`, [c.entity])).rows).toHaveLength(1);
    expect((await events(c.entity)).map((e) => e.action).slice(-2)).toEqual(["invite", "reinvite"]);
  });

  it("un admin no reinvita a un correo con una invitación de rol admin; hay un tope de 10 envíos por invitación", async () => {
    const c = await company();
    const email = emailOf(newId());
    await invite(c.owner, c.entity, email, "admin");
    await expect(invite(c.admin, c.entity, email, "viewer")).rejects.toThrow(/permission denied/);
    for (let n = 2; n <= 10; n++) await invite(c.owner, c.entity, email, "admin");
    await expect(invite(c.owner, c.entity, email, "admin")).rejects.toThrow(/team_resend_limit/);
  });

  it("una invitación vencida pero sin barrer se sustituye por otra nueva (fila distinta) y no bloquea al correo", async () => {
    const c = await company();
    const email = emailOf(newId());
    const old = await invite(c.owner, c.entity, email);
    await backdate(old.id);
    const fresh = await invite(c.owner, c.entity, email);
    expect(fresh.id).not.toBe(old.id);
    expect(fresh.r).toMatchObject({ resend: false, send_count: 1 });
    expect((await inv(old.id)).status).toBe("expired");
    expect((await inv(fresh.id)).status).toBe("pending");
  });

  it("como mucho 20 pendientes vigentes por empresa; las vencidas, revocadas y aceptadas no cuentan", async () => {
    const c = await company();
    const made: Invited[] = [];
    for (let n = 0; n < 20; n++) made.push(await invite(c.owner, c.entity, emailOf(newId()), "viewer"));
    await expect(invite(c.owner, c.entity, emailOf(newId()), "viewer")).rejects.toThrow(/hard_limit:team_invitations/);
    await backdate(made[0]!.id);
    await callOne(c.owner, `select public.team_revoke_invitation($1, $2) as r`, [c.entity, made[1]!.id]);
    await invite(c.owner, c.entity, emailOf(newId()), "viewer");
    await invite(c.owner, c.entity, emailOf(newId()), "viewer");
    await expect(invite(c.owner, c.entity, emailOf(newId()), "viewer")).rejects.toThrow(/hard_limit:team_invitations/);
  });

  it("como mucho 30 invitaciones nuevas al día por empresa, aunque se vayan revocando", async () => {
    const c = await company();
    for (let n = 0; n < 30; n++) {
      const i = await invite(c.owner, c.entity, emailOf(newId()), "viewer");
      await callOne(c.owner, `select public.team_revoke_invitation($1, $2) as r`, [c.entity, i.id]);
    }
    await expect(invite(c.owner, c.entity, emailOf(newId()), "viewer")).rejects.toThrow(/hard_limit:team_invitations_daily/);
  });
});

describe("plazas del plan: miembros + pendientes ≤ seats", () => {
  // Plan Control = 3 plazas (PLAN_LIMITS.control.seats, paridad con SQL en billing-migration.test.ts).
  it("con Control (3): el owner y un miembro ocupan 2; una pendiente, la tercera; la siguiente se rechaza", async () => {
    const c = await company({ members: false });
    await control(c.owner);
    await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'member')`, [c.entity, c.member]);
    await enforceSeats(true);
    try {
      const emailA = emailOf(newId());
      const a = await invite(c.owner, c.entity, emailA, "viewer");
      await expect(invite(c.owner, c.entity, emailOf(newId()), "viewer")).rejects.toThrow(/plan_limit:seats/);
      // Reinvitar la misma no pide otra plaza.
      expect((await invite(c.owner, c.entity, emailA, "viewer")).id).toBe(a.id);
      const same = await t.one<{ n: number }>(`select count(*)::int as n from public.entity_invitations where entity_id = $1 and status = 'pending'`, [c.entity]);
      expect(same.n).toBe(1);
      // Revocar libera la plaza; caducar también.
      await callOne(c.owner, `select public.team_revoke_invitation($1, $2) as r`, [c.entity, a.id]);
      const b = await invite(c.owner, c.entity, emailOf(newId()), "viewer");
      await expect(invite(c.owner, c.entity, emailOf(newId()), "viewer")).rejects.toThrow(/plan_limit:seats/);
      await backdate(b.id);
      await invite(c.owner, c.entity, emailOf(newId()), "viewer");
      // team_list informa de las plazas a quien gestiona.
      const list = await callOne<{ seats: { used: number; limit: number } }>(c.owner, `select public.team_list($1) as r`, [c.entity]);
      expect(list.seats).toEqual({ used: 3, limit: 3 });
    } finally {
      await enforceSeats(false);
    }
  });

  it("simulación de concurrencia: dos invitaciones seguidas con una sola plaza libre, solo entra la primera; aceptar no cambia el total", async () => {
    const c = await company({ members: false });
    await control(c.owner);
    await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'member')`, [c.entity, c.member]);
    const guest = newId();
    await mkUsers(guest);
    await enforceSeats(true);
    try {
      // La cola de PGlite serializa las transacciones: es el orden que impone el bloqueo de la fila de la empresa en Postgres.
      const results = await Promise.allSettled([invite(c.owner, c.entity, emailOf(guest), "viewer"), invite(c.owner, c.entity, emailOf(newId()), "viewer")]);
      expect(results.map((r) => r.status)).toEqual(["fulfilled", "rejected"]);
      expect(String((results[1] as PromiseRejectedResult).reason)).toMatch(/plan_limit:seats/);
      // El invitado acepta: miembros 3, pendientes 0; sigue sin caber otra.
      const first = (results[0] as PromiseFulfilledResult<Invited>).value;
      expect((await accept(guest, first.hash)).role).toBe("viewer");
      expect(await membersOf(c.entity)).toBe(3);
      await expect(invite(c.owner, c.entity, emailOf(newId()), "viewer")).rejects.toThrow(/plan_limit:seats/);
      const list = await callOne<{ seats: { used: number; limit: number } }>(c.owner, `select public.team_list($1) as r`, [c.entity]);
      expect(list.seats).toEqual({ used: 3, limit: 3 });
    } finally {
      await enforceSeats(false);
    }
  });

  it("quien ya ocupa una plaza de la cuenta (miembro de otra empresa suya o invitado a otra) no pide otra", async () => {
    const c = await company({ members: false });
    await control(c.owner);
    const second = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Segunda SL', 'ES') returning id`, [c.owner])).id;
    await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [second, c.owner]);
    await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'member')`, [c.entity, c.member]);
    await enforceSeats(true);
    try {
      // Plazas: owner + member = 2. El miembro de la primera, invitado a la segunda, sigue siendo 2 (+ la pendiente de otro = 3).
      await invite(c.owner, second, emailOf(c.member), "viewer");
      await invite(c.owner, c.entity, emailOf(newId()), "viewer");
      await expect(invite(c.owner, c.entity, emailOf(newId()), "viewer")).rejects.toThrow(/plan_limit:seats/);
      // El mismo correo invitado a las dos empresas ocupa una sola plaza.
      const dup = emailOf(newId());
      await expect(invite(c.owner, second, dup, "viewer")).rejects.toThrow(/plan_limit:seats/);
    } finally {
      await enforceSeats(false);
    }
  });

  it("con el plan sin límite de plazas (Empresa) solo mandan los topes duros", async () => {
    const c = await company();
    await t.db.query(`insert into public.subscriptions (user_id, plan, status) values ($1, 'empresa', 'active') on conflict (user_id) do update set plan = 'empresa', status = 'active'`, [c.owner]);
    await enforceSeats(true);
    try {
      for (let n = 0; n < 5; n++) await invite(c.owner, c.entity, emailOf(newId()), "viewer");
    } finally {
      await enforceSeats(false);
    }
  });

  it("con Gratis (1 plaza) no se invita a nadie", async () => {
    const c = await company({ members: false });
    await t.db.query(`insert into public.subscriptions (user_id, plan, status) values ($1, 'free', 'active') on conflict (user_id) do update set plan = 'free', status = 'active'`, [c.owner]);
    await enforceSeats(true);
    try {
      await expect(invite(c.owner, c.entity, emailOf(newId()), "viewer")).rejects.toThrow(/plan_limit:seats/);
    } finally {
      await enforceSeats(false);
    }
  });

  it("aceptar con el plan ya bajado falla sin consumir la invitación (el disparador de entity_members vuelve a comprobar)", async () => {
    const c = await company({ members: false });
    await control(c.owner);
    const guest = newId();
    await mkUsers(guest);
    const i = await invite(c.owner, c.entity, emailOf(guest), "viewer");
    await t.db.query(`update public.subscriptions set plan = 'free' where user_id = $1`, [c.owner]);
    await enforceSeats(true);
    try {
      await expect(accept(guest, i.hash)).rejects.toThrow(/plan_limit:seats/);
      expect((await inv(i.id)).status).toBe("pending");
      expect(await roleOf(c.entity, guest)).toBeNull();
    } finally {
      await enforceSeats(false);
    }
  });
});

describe("listar", () => {
  it("cualquier miembro ve nombres y roles; solo owner y admin ven correos, invitaciones, plazas y traza", async () => {
    const c = await company();
    await t.db.query(`update public.profiles set full_name = 'Ana Weber' where id = $1`, [c.owner]);
    const email = emailOf(newId());
    const i = await invite(c.admin, c.entity, email, "viewer");
    type Listing = { my_role: string; members: { user_id: string; role: string; email: string | null; full_name: string | null; is_me: boolean }[]; invitations: Record<string, unknown>[]; seats: unknown; events: unknown[] };
    for (const who of [c.owner, c.admin]) {
      const l = await callOne<Listing>(who, `select public.team_list($1) as r`, [c.entity]);
      expect(l.members.map((m) => m.role)).toEqual(["owner", "admin", "member", "viewer"]);
      expect(l.members.every((m) => typeof m.email === "string")).toBe(true);
      expect(l.members.find((m) => m.is_me)!.user_id).toBe(who);
      expect(l.invitations).toHaveLength(1);
      expect(l.invitations[0]).toMatchObject({ id: i.id, role: "viewer", status: "pending", send_count: 1 });
      expect(Object.keys(l.invitations[0]!).sort()).toEqual(["created_at", "email_hint", "expires_at", "id", "invited_by", "last_sent_at", "resent_by", "role", "send_count", "status"]);
      expect(l.seats).toMatchObject({ used: 5 });
      expect(l.events.length).toBeGreaterThan(0);
      expect(JSON.stringify(l)).not.toContain(i.hash);
      expect(JSON.stringify(l)).not.toContain(keyOf(email));
    }
    for (const who of [c.member, c.viewer]) {
      const l = await callOne<Listing>(who, `select public.team_list($1) as r`, [c.entity]);
      expect(l.my_role).toBe(who === c.member ? "member" : "viewer");
      expect(l.members).toHaveLength(4);
      expect(l.members.every((m) => m.email === null)).toBe(true);
      expect(l.members.find((m) => m.role === "owner")!.full_name).toBe("Ana Weber");
      expect(l.invitations).toEqual([]);
      expect(l.seats).toBeNull();
      expect(l.events).toEqual([]);
    }
  });

  it("quien no es miembro, el anónimo y otra empresa no listan nada", async () => {
    const c = await company();
    const other = await company();
    await expect(as(other.owner, `select public.team_list($1)`, [c.entity])).rejects.toThrow(/permission denied/);
    await expect(as(null, `select public.team_list($1)`, [c.entity])).rejects.toThrow(/permission denied/);
    await expect(as(c.owner, `select public.team_list($1)`, [newId()])).rejects.toThrow(/permission denied/);
    await expect(as(c.owner, `select public.team_list(null)`)).rejects.toThrow(/permission denied/);
  });

  it("una pendiente vencida sale como «expired» en el listado aunque el barrido no haya corrido", async () => {
    const c = await company();
    const i = await invite(c.owner, c.entity, emailOf(newId()));
    await backdate(i.id);
    const l = await callOne<{ invitations: { id: string; status: string }[] }>(c.owner, `select public.team_list($1) as r`, [c.entity]);
    expect(l.invitations.find((x) => x.id === i.id)!.status).toBe("expired");
  });
});

describe("revocar", () => {
  it("revoca una pendiente, es idempotente y el enlace deja de valer", async () => {
    const c = await company();
    const i = await invite(c.owner, c.entity, emailOf(newId()));
    expect(await callOne(c.admin, `select public.team_revoke_invitation($1, $2) as r`, [c.entity, i.id])).toBe(true);
    expect(await inv(i.id)).toMatchObject({ status: "revoked", revoked_by: c.admin });
    expect(await callOne(c.admin, `select public.team_revoke_invitation($1, $2) as r`, [c.entity, i.id])).toBe(false);
    expect(await lookup(i.hash)).toMatchObject({ status: "revoked" });
    const guest = newId();
    await mkUsers(guest);
    await expect(accept(guest, i.hash)).rejects.toThrow(/team_invitation_unavailable/);
    expect((await events(c.entity)).at(-1)).toEqual({ action: "revoke", actor_id: c.admin, target_user_id: null, role: "member" });
  });

  it("member, viewer, otra empresa y otra empresa con el id de esta no revocan; un admin no revoca una de rol admin", async () => {
    const c = await company();
    const other = await company();
    const i = await invite(c.owner, c.entity, emailOf(newId()), "admin");
    for (const who of [c.member, c.viewer, other.owner]) await expect(as(who, `select public.team_revoke_invitation($1, $2)`, [c.entity, i.id])).rejects.toThrow(/permission denied/);
    await expect(as(c.admin, `select public.team_revoke_invitation($1, $2)`, [c.entity, i.id])).rejects.toThrow(/permission denied/);
    // El id de otra empresa con la propia: no existe.
    await expect(as(other.owner, `select public.team_revoke_invitation($1, $2)`, [other.entity, i.id])).rejects.toThrow(/team_invitation_not_found/);
    expect(await callOne(c.owner, `select public.team_revoke_invitation($1, $2) as r`, [c.entity, i.id])).toBe(true);
  });

  it("una aceptada no se revoca (se quita al miembro)", async () => {
    const c = await company();
    const guest = newId();
    await mkUsers(guest);
    const i = await invite(c.owner, c.entity, emailOf(guest));
    await accept(guest, i.hash);
    await expect(as(c.owner, `select public.team_revoke_invitation($1, $2)`, [c.entity, i.id])).rejects.toThrow(/team_invitation_unavailable/);
  });
});

describe("aceptar", () => {
  it("la cuenta con el correo verificado igual al invitado entra con el rol de la invitación, una sola vez", async () => {
    const c = await company({ members: false });
    const guest = newId();
    await mkUsers(guest);
    const i = await invite(c.owner, c.entity, `  ${emailOf(guest).toUpperCase()} `, "viewer");
    const r = await accept(guest, i.hash);
    expect(r).toEqual({ entity_id: c.entity, legal_name: "Acme GmbH", role: "viewer", already_member: false });
    expect(await roleOf(c.entity, guest)).toBe("viewer");
    expect((await t.one<{ invited_by: string }>(`select invited_by from public.entity_members where entity_id = $1 and user_id = $2`, [c.entity, guest])).invited_by).toBe(c.owner);
    expect(await inv(i.id)).toMatchObject({ status: "accepted", accepted_by: guest });
    // El nuevo miembro ya ve la empresa por RLS y su rol.
    expect((await as(guest, `select id from public.entities where id = $1`, [c.entity])).length).toBe(1);
    // Repetir con la misma cuenta es idempotente; con otra, no hay segunda entrada.
    expect(await accept(guest, i.hash)).toMatchObject({ role: "viewer", already_member: true });
    const other = newId();
    await mkUsers(other);
    await expect(accept(other, i.hash)).rejects.toThrow(/team_invitation_unavailable/);
    expect(await membersOf(c.entity)).toBe(2);
    expect((await events(c.entity)).at(-1)).toEqual({ action: "accept", actor_id: guest, target_user_id: guest, role: "viewer" });
  });

  it("con otro correo (aunque verificado) no entra, y la invitación sigue pendiente; ni con +alias ni con otro dominio", async () => {
    const c = await company({ members: false });
    const guest = newId();
    const wrong = newId();
    await mkUsers(guest, wrong);
    const i = await invite(c.owner, c.entity, emailOf(guest));
    await expect(accept(wrong, i.hash)).rejects.toThrow(/team_email_mismatch/);
    await t.db.query(`update auth.users set email = $2 where id = $1`, [wrong, `${guest}+extra@example.test`]);
    await expect(accept(wrong, i.hash)).rejects.toThrow(/team_email_mismatch/);
    await t.db.query(`update auth.users set email = $2 where id = $1`, [wrong, `${guest}@example.test.evil`]);
    await expect(accept(wrong, i.hash)).rejects.toThrow(/team_email_mismatch/);
    expect(await roleOf(c.entity, wrong)).toBeNull();
    expect((await inv(i.id)).status).toBe("pending");
    await accept(guest, i.hash);
  });

  it("con el correo sin verificar tampoco entra", async () => {
    const c = await company({ members: false });
    const guest = newId();
    await mkUsers(guest);
    await t.db.query(`update auth.users set email_confirmed_at = null where id = $1`, [guest]);
    const i = await invite(c.owner, c.entity, emailOf(guest));
    await expect(accept(guest, i.hash)).rejects.toThrow(/team_email_mismatch/);
    expect(await roleOf(c.entity, guest)).toBeNull();
  });

  it("caducada: no entra; el token mal formado o desconocido responde como si no existiera", async () => {
    const c = await company({ members: false });
    const guest = newId();
    await mkUsers(guest);
    const i = await invite(c.owner, c.entity, emailOf(guest));
    await backdate(i.id);
    await expect(accept(guest, i.hash)).rejects.toThrow(/team_invitation_unavailable/);
    for (const h of [generateLinkToken().hash, "x", "", "A".repeat(64), null as unknown as string]) await expect(accept(guest, h)).rejects.toThrow(/team_invitation_not_found/);
    expect(await roleOf(c.entity, guest)).toBeNull();
  });

  it("sin sesión, con sesión anónima, sin aceptar la privacidad o con aal1 y factor verificado: no", async () => {
    const c = await company({ members: false });
    const guest = newId();
    await mkUsers(guest);
    const i = await invite(c.owner, c.entity, emailOf(guest));
    await expect(accept(null, i.hash)).rejects.toThrow(/permission denied/);
    await expect(t.as(guest, "aal2", `select public.team_accept($1)`, [i.hash], { is_anonymous: true })).rejects.toThrow(/permission denied/);
    // Sin privacidad aceptada: con LEGAL-2, team_require_user exige terms_ok() (que incluye la privacidad) antes que el propio aviso.
    const saved = await t.one<{ v: string }>(`select privacy_policy_version as v from public.profiles where id = $1`, [guest]);
    await t.db.query(`update public.profiles set privacy_accepted_at = null, privacy_policy_version = null where id = $1`, [guest]);
    await expect(accept(guest, i.hash)).rejects.toThrow(/terms_not_accepted|privacy_not_accepted/);
    await t.db.query(`update public.profiles set privacy_accepted_at = now(), privacy_policy_version = $2 where id = $1`, [guest, saved.v]);
    await t.db.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [guest]);
    await expect(accept(guest, i.hash, "aal1")).rejects.toThrow(/permission denied/);
    expect((await accept(guest, i.hash, "aal2")).role).toBe("member");
  });

  it("quien ya era miembro consume la invitación sin cambiar su rol", async () => {
    const c = await company();
    // Invitado antes de ser miembro y miembro por otra vía antes de aceptar:
    const guest = newId();
    await mkUsers(guest);
    const j = await invite(c.owner, c.entity, emailOf(guest), "viewer");
    await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'admin')`, [c.entity, guest]);
    expect(await accept(guest, j.hash)).toMatchObject({ role: "admin", already_member: true });
    expect(await roleOf(c.entity, guest)).toBe("admin");
    expect((await inv(j.id)).status).toBe("accepted");
  });
});

describe("cambiar rol", () => {
  it("el owner asciende y degrada; un admin solo mueve entre member y viewer", async () => {
    const c = await company();
    const ch = (who: string, user: string, role: string) => callOne<boolean>(who, `select public.team_change_role($1, $2, $3) as r`, [c.entity, user, role]);
    expect(await ch(c.owner, c.member, "admin")).toBe(true);
    expect(await roleOf(c.entity, c.member)).toBe("admin");
    expect(await ch(c.owner, c.member, "viewer")).toBe(true);
    expect(await ch(c.owner, c.member, "viewer")).toBe(false);
    expect(await ch(c.admin, c.viewer, "member")).toBe(true);
    expect(await ch(c.admin, c.member, "member")).toBe(true);
    // Un admin no concede admin ni toca a otro admin (ni al owner).
    await expect(ch(c.admin, c.member, "admin")).rejects.toThrow(/permission denied/);
    await ch(c.owner, c.viewer, "admin");
    await expect(ch(c.admin, c.viewer, "member")).rejects.toThrow(/permission denied/);
    await expect(ch(c.admin, c.owner, "member")).rejects.toThrow(/team_owner_protected/);
    expect((await events(c.entity)).filter((e) => e.action === "role_change").length).toBe(5);
  });

  it("el owner no se degrada ni cambia su propio rol, nadie se cambia a sí mismo y no se crea otro owner", async () => {
    const c = await company();
    const ch = (who: string, user: string, role: string) => as(who, `select public.team_change_role($1, $2, $3)`, [c.entity, user, role]);
    await expect(ch(c.owner, c.owner, "admin")).rejects.toThrow(/team_owner_protected/);
    await expect(ch(c.admin, c.owner, "viewer")).rejects.toThrow(/team_owner_protected/);
    await expect(ch(c.admin, c.admin, "viewer")).rejects.toThrow(/team_self_change/);
    await expect(ch(c.owner, c.member, "owner")).rejects.toThrow(/team_invalid_data/);
    await expect(ch(c.owner, c.member, "superadmin")).rejects.toThrow(/team_invalid_data/);
    await expect(ch(c.owner, newId(), "viewer")).rejects.toThrow(/team_member_not_found/);
    expect(await roleOf(c.entity, c.owner)).toBe("owner");
  });

  it("member, viewer, otras empresas y el anónimo no cambian roles", async () => {
    const c = await company();
    const other = await company();
    for (const who of [c.member, c.viewer, other.owner, other.admin]) {
      await expect(as(who, `select public.team_change_role($1, $2, 'viewer')`, [c.entity, c.member])).rejects.toThrow(/permission denied/);
    }
    await expect(as(null, `select public.team_change_role($1, $2, 'viewer')`, [c.entity, c.member])).rejects.toThrow(/permission denied/);
    expect(await roleOf(c.entity, c.member)).toBe("member");
  });
});

describe("quitar y salir", () => {
  it("el owner quita a cualquiera salvo a sí mismo; un admin, solo a member y viewer; la plaza se libera", async () => {
    const c = await company();
    const rm = (who: string, user: string) => callOne<boolean>(who, `select public.team_remove_member($1, $2) as r`, [c.entity, user]);
    expect(await rm(c.admin, c.viewer)).toBe(true);
    expect(await roleOf(c.entity, c.viewer)).toBeNull();
    expect(await rm(c.admin, c.viewer)).toBe(false);
    await expect(rm(c.admin, c.owner)).rejects.toThrow(/team_owner_protected/);
    await expect(rm(c.owner, c.owner)).rejects.toThrow(/team_owner_protected/);
    await expect(rm(c.admin, c.admin)).rejects.toThrow(/team_self_change/);
    await expect(as(c.member, `select public.team_remove_member($1, $2)`, [c.entity, c.admin])).rejects.toThrow(/permission denied/);
    expect(await rm(c.owner, c.admin)).toBe(true);
    expect(await rm(c.owner, c.member)).toBe(true);
    expect(await membersOf(c.entity)).toBe(1);
    expect((await events(c.entity)).filter((e) => e.action === "remove").map((e) => e.role)).toEqual(["viewer", "admin", "member"]);
  });

  it("un admin no quita a otro admin; otra empresa y el anónimo no quitan a nadie; quitado el miembro, pierde el acceso", async () => {
    const c = await company();
    const other = await company();
    await t.db.query(`update public.entity_members set role = 'admin' where entity_id = $1 and user_id = $2`, [c.entity, c.viewer]);
    await expect(as(c.admin, `select public.team_remove_member($1, $2)`, [c.entity, c.viewer])).rejects.toThrow(/permission denied/);
    for (const who of [other.owner, null]) await expect(as(who, `select public.team_remove_member($1, $2)`, [c.entity, c.member])).rejects.toThrow(/permission denied/);
    expect((await as(c.member, `select id from public.entities where id = $1`, [c.entity])).length).toBe(1);
    await callOne(c.owner, `select public.team_remove_member($1, $2) as r`, [c.entity, c.member]);
    expect(await as(c.member, `select id from public.entities where id = $1`, [c.entity])).toEqual([]);
    await expect(as(c.member, `select public.team_list($1)`, [c.entity])).rejects.toThrow(/permission denied/);
  });

  it("salir: member, viewer y admin pueden; el owner no; quien no es miembro no", async () => {
    const c = await company();
    const other = await company();
    expect(await callOne(c.viewer, `select public.team_leave($1) as r`, [c.entity])).toBe(true);
    expect(await callOne(c.admin, `select public.team_leave($1) as r`, [c.entity])).toBe(true);
    await expect(as(c.owner, `select public.team_leave($1)`, [c.entity])).rejects.toThrow(/team_owner_protected/);
    await expect(as(other.owner, `select public.team_leave($1)`, [c.entity])).rejects.toThrow(/permission denied/);
    await expect(as(c.viewer, `select public.team_leave($1)`, [c.entity])).rejects.toThrow(/permission denied/);
    await expect(as(null, `select public.team_leave($1)`, [c.entity])).rejects.toThrow(/permission denied/);
    expect(await roleOf(c.entity, c.owner)).toBe("owner");
    expect(await roleOf(c.entity, c.member)).toBe("member");
    expect((await events(c.entity)).filter((e) => e.action === "leave").map((e) => e.actor_id)).toEqual([c.viewer, c.admin]);
  });

  it("quien se va o es quitado puede volver con una invitación nueva", async () => {
    const c = await company();
    await callOne(c.member, `select public.team_leave($1) as r`, [c.entity]);
    const i = await invite(c.owner, c.entity, emailOf(c.member), "viewer");
    expect((await accept(c.member, i.hash)).role).toBe("viewer");
  });

  it("la empresa nunca se queda sin owner ni admin (el owner único no puede salir ni ser degradado)", async () => {
    const c = await company({ members: false });
    await expect(as(c.owner, `select public.team_leave($1)`, [c.entity])).rejects.toThrow(/team_owner_protected/);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.entity_members where entity_id = $1 and role in ('owner', 'admin')`, [c.entity])).n).toBe(1);
  });
});

describe("búsqueda previa al inicio de sesión (solo servidor)", () => {
  it("devuelve lo mínimo (empresa, rol, caducidad, estado efectivo); sin correo ni identificador de quien invita; null si no existe", async () => {
    const c = await company();
    const i = await invite(c.owner, c.entity, emailOf(newId()), "viewer");
    const l = await lookup(i.hash);
    expect(Object.keys(l!).sort()).toEqual(["expires_at", "inviter_name", "legal_name", "role", "status"]);
    expect(l).toMatchObject({ legal_name: "Acme GmbH", role: "viewer", status: "pending" });
    expect(await lookup(generateLinkToken().hash)).toBeNull();
    expect(await lookup("no-es-un-hash")).toBeNull();
    // Estado efectivo con un reloj inyectado: pasados 8 días figura expirada sin escribir nada.
    const later = new Date(Date.now() + 8 * 86_400_000).toISOString();
    expect(await lookup(i.hash, later)).toMatchObject({ status: "expired" });
    expect((await inv(i.id)).status).toBe("pending");
  });
});

describe("barrido de caducidad (cron)", () => {
  // Base limpia: el barrido actúa sobre toda la tabla y las demás pruebas dejan invitaciones pendientes.
  beforeAll(async () => {
    t = await createTestDb();
  }, 60_000);

  it("caduca las vencidas con un reloj inyectado, es idempotente y borra lo decidido hace más de 90 días", async () => {
    const c = await company();
    const a = await invite(c.owner, c.entity, emailOf(newId()));
    const b = await invite(c.owner, c.entity, emailOf(newId()));
    const revoked = await invite(c.owner, c.entity, emailOf(newId()));
    await callOne(c.owner, `select public.team_revoke_invitation($1, $2) as r`, [c.entity, revoked.id]);
    const sweep = async (now: string | null) => (await t.asService<{ r: number }>(`select public.team_invitations_expire_due($1) as r`, [now]))[0]!.r;
    expect(await sweep(null)).toBe(0);
    await backdate(a.id);
    expect(await sweep(null)).toBe(1);
    expect((await inv(a.id)).status).toBe("expired");
    expect((await inv(b.id)).status).toBe("pending");
    expect(await sweep(null)).toBe(0);
    // L2: un reloj inyectado en el futuro NO adelanta nada (el reloj efectivo es el menor de los dos): no caduca la pendiente vigente.
    expect(await sweep(new Date(Date.now() + 8 * 86_400_000).toISOString())).toBe(0);
    expect((await inv(b.id)).status).toBe("pending");
    expect(await sweep(new Date(Date.now() + 400 * 86_400_000).toISOString())).toBe(0);
    expect((await t.db.query(`select 1 from public.entity_invitations where id = any($1::uuid[])`, [[a.id, b.id, revoked.id]])).rows).toHaveLength(3);
    // Un reloj inyectado en el pasado tampoco hace daño: simplemente caduca menos.
    expect(await sweep(new Date(Date.now() - 86_400_000).toISOString())).toBe(0);
    // Caducada de verdad, sí; y las decididas hace más de 90 días se borran (revocada y caducadas), no las demás.
    await backdate(b.id);
    expect(await sweep(null)).toBe(1);
    const keep = await invite(c.owner, c.entity, emailOf(newId()));
    await age(a.id, 100);
    await age(b.id, 100);
    await age(revoked.id, 100);
    expect(await sweep(null)).toBe(0);
    expect((await t.db.query(`select 1 from public.entity_invitations where id = any($1::uuid[])`, [[a.id, b.id, revoked.id]])).rows).toHaveLength(0);
    expect((await inv(keep.id)).status).toBe("pending");
  });

  it("I5: la traza se borra con el mismo plazo que las invitaciones decididas (90 días) y la huella de envíos, a los 2 días", async () => {
    const c = await company();
    await invite(c.owner, c.entity, emailOf(newId()));
    const old = (await t.one<{ id: number }>(`insert into public.entity_team_events (entity_id, action, created_at) values ($1, 'leave', now() - interval '91 days') returning id`, [c.entity])).id;
    const fresh = (await t.one<{ id: number }>(`insert into public.entity_team_events (entity_id, action, created_at) values ($1, 'leave', now() - interval '89 days') returning id`, [c.entity])).id;
    await t.db.query(`insert into app_private.team_invite_sends (entity_id, email_key, sent_at) values ($2, $1, now() - interval '3 days'), ($2, $1, now() - interval '1 hour')`, ["a".repeat(64), c.entity]);
    await t.asService(`select public.team_invitations_expire_due(null)`);
    const left = (await t.db.query<{ id: number }>(`select id from public.entity_team_events where id = any($1::bigint[])`, [[old, fresh]])).rows.map((r) => r.id);
    expect(left).toEqual([fresh]);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from app_private.team_invite_sends where email_key = $1`, ["a".repeat(64)])).n).toBe(1);
  });

  it("no toca las aceptadas recientes ni las pendientes vigentes", async () => {
    const c = await company({ members: false });
    const guest = newId();
    await mkUsers(guest);
    const ok = await invite(c.owner, c.entity, emailOf(guest));
    await accept(guest, ok.hash);
    const pending = await invite(c.owner, c.entity, emailOf(newId()));
    await t.asService(`select public.team_invitations_expire_due(null)`);
    expect((await inv(ok.id)).status).toBe("accepted");
    expect((await inv(pending.id)).status).toBe("pending");
  });
});

describe("el disparador protege la tabla para cualquier camino de escritura", () => {
  it("lo decidido es final; reinvitar exige un hash nuevo; empresa y huella del correo no cambian; no se inserta nada ya decidido", async () => {
    const c = await company();
    const i = await invite(c.owner, c.entity, emailOf(newId()));
    const h = generateLinkToken().hash;
    // Mismo hash o send_count que no sube: no es una reinvitación.
    await expect(t.db.query(`update public.entity_invitations set role = 'viewer' where id = $1`, [i.id])).rejects.toThrow(/team_invitation_immutable/);
    await expect(t.db.query(`update public.entity_invitations set token_hash = $2 where id = $1`, [i.id, h])).rejects.toThrow(/team_invitation_immutable/);
    await expect(t.db.query(`update public.entity_invitations set entity_id = $2 where id = $1`, [i.id, (await company()).entity])).rejects.toThrow(/team_invitation_immutable/);
    await expect(t.db.query(`update public.entity_invitations set email_key = $2 where id = $1`, [i.id, "a".repeat(64)])).rejects.toThrow(/team_invitation_immutable/);
    // Decidir sin tocar el enlace ni el rol.
    await expect(t.db.query(`update public.entity_invitations set status = 'revoked', revoked_at = now(), token_hash = $2 where id = $1`, [i.id, h])).rejects.toThrow(/team_invitation_immutable/);
    await t.db.query(`update public.entity_invitations set status = 'revoked', revoked_at = now() where id = $1`, [i.id]);
    for (const sql of [`update public.entity_invitations set status = 'pending', revoked_at = null where id = $1`, `update public.entity_invitations set role = 'viewer' where id = $1`]) {
      await expect(t.db.query(sql, [i.id])).rejects.toThrow(/team_invitation_immutable/);
    }
    await expect(
      t.db.query(`insert into public.entity_invitations (entity_id, email_key, email_hint, role, token_hash, status, revoked_at, expires_at) values ($1, $2, app_private.team_email_hint('c@x.test'), 'member', $3, 'revoked', now(), now() + interval '1 day')`, [c.entity, "c".repeat(64), generateLinkToken().hash]),
    ).rejects.toThrow(/team_invitation_immutable/);
  });

  it("restricciones de forma: huellas, rol, estados coherentes, un solo pendiente por correo y token único", async () => {
    const c = await company();
    const ins = (over: Record<string, unknown> = {}) => {
      const v = { email_key: "d".repeat(64), role: "member", token_hash: generateLinkToken().hash, ...over };
      return t.db.query(`insert into public.entity_invitations (entity_id, email_key, email_hint, role, token_hash, expires_at) values ($1, $2, app_private.team_email_hint('d@x.test'), $3, $4, now() + interval '1 day')`, [c.entity, v.email_key, v.role, v.token_hash]);
    };
    await expect(ins({ email_key: "no-hash" })).rejects.toThrow();
    await expect(ins({ role: "owner" })).rejects.toThrow();
    await expect(ins({ token_hash: "xyz" })).rejects.toThrow();
    await ins();
    await expect(ins()).rejects.toThrow(/duplicate key|one_pending/);
    const tok = generateLinkToken().hash;
    await ins({ email_key: "e".repeat(64), token_hash: tok });
    await expect(ins({ email_key: "f".repeat(64), token_hash: tok })).rejects.toThrow(/duplicate key/);
    await expect(t.db.query(`update public.entity_invitations set status = 'accepted' where token_hash = $1`, [tok])).rejects.toThrow(/team_inv_state/);
  });

  it("N1: borrar la cuenta de quien invitó anula invited_by y REVOCA la pendiente (revocada por el sistema, con traza sin autor); lo ya decidido solo pierde el autor", async () => {
    const c = await company();
    const guest = newId();
    await mkUsers(guest);
    const pending = await invite(c.admin, c.entity, emailOf(newId()), "viewer");
    const accepted = await invite(c.admin, c.entity, emailOf(guest), "member");
    await accept(guest, accepted.hash);
    const revoked = await invite(c.admin, c.entity, emailOf(newId()), "viewer");
    await callOne(c.owner, `select public.team_revoke_invitation($1, $2) as r`, [c.entity, revoked.id]);
    const other = await invite(c.owner, c.entity, emailOf(newId()), "viewer");
    const beforeRevoked = await inv(revoked.id);
    const beforeAccepted = await inv(accepted.id);
    await t.db.query(`delete from auth.users where id = $1`, [c.admin]);
    const after = await inv(pending.id);
    expect(after).toMatchObject({ status: "revoked", invited_by: null, revoked_by: null });
    expect(after.revoked_at).not.toBeNull();
    expect((await events(c.entity)).filter((e) => e.action === "revoke" && e.actor_id === null).length).toBeGreaterThanOrEqual(1);
    expect((await t.db.query(`select invitation_id from public.entity_team_events where entity_id = $1 and action = 'revoke' and actor_id is null`, [c.entity])).rows.map((r) => (r as { invitation_id: string }).invitation_id)).toContain(pending.id);
    // Lo ya decidido solo pierde el autor; la pendiente de otro remitente sigue pendiente.
    expect(await inv(revoked.id)).toEqual({ ...beforeRevoked, invited_by: null });
    expect(await inv(accepted.id)).toEqual({ ...beforeAccepted, invited_by: null });
    expect((await inv(other.id)).status).toBe("pending");
    // El enlace revocado ya no se acepta.
    const late = newId();
    await mkUsers(late);
    await expect(accept(late, pending.hash)).rejects.toThrow(/team_invitation_unavailable/);
  });

  it("N1: lo mismo si es quien envió el último enlace (resent_by) el que borra su cuenta", async () => {
    const c = await company();
    const e = emailOf(newId());
    const i = await invite(c.owner, c.entity, e, "viewer");
    await cool(c.entity, e);
    await invite(c.admin, c.entity, e, "viewer"); // reenvía el admin: el owner sigue siendo quien invitó
    expect(await inv(i.id)).toMatchObject({ invited_by: c.owner, resent_by: c.admin, status: "pending" });
    await t.db.query(`delete from auth.users where id = $1`, [c.admin]);
    expect(await inv(i.id)).toMatchObject({ status: "revoked", resent_by: null, invited_by: c.owner, revoked_by: null });
  });

  it("supresión: borrar la cuenta que aceptó elimina la invitación entera (huella y pista incluidas)", async () => {
    const c = await company({ members: false });
    const guest = newId();
    await mkUsers(guest);
    const i = await invite(c.owner, c.entity, emailOf(guest), "member");
    const other = await invite(c.owner, c.entity, emailOf(newId()), "viewer");
    await accept(guest, i.hash);
    expect((await t.db.query(`select 1 from public.entity_invitations where id = $1`, [i.id])).rows).toHaveLength(1);
    await t.db.query(`delete from auth.users where id = $1`, [guest]);
    expect((await t.db.query(`select 1 from public.entity_invitations where id = $1`, [i.id])).rows).toHaveLength(0);
    expect((await t.db.query(`select 1 from public.entity_invitations where email_key = $1`, [keyOf(emailOf(guest))])).rows).toHaveLength(0);
    expect((await inv(other.id)).status).toBe("pending");
  });

  it("borrar la empresa borra sus invitaciones y su traza; borrar la cuenta anula los seudónimos de la traza", async () => {
    const c = await company({ members: false });
    const guest = newId();
    await mkUsers(guest);
    const i = await invite(c.owner, c.entity, emailOf(guest));
    await accept(guest, i.hash);
    await t.db.query(`delete from auth.users where id = $1`, [guest]);
    expect((await events(c.entity)).find((e) => e.action === "accept")).toMatchObject({ actor_id: null, target_user_id: null });
    expect(await membersOf(c.entity)).toBe(1);
    await callOne(c.owner, `select public.delete_entity($1) as r`, [c.entity]);
    expect((await t.db.query(`select 1 from public.entity_invitations where entity_id = $1`, [c.entity])).rows).toHaveLength(0);
    expect((await events(c.entity))).toHaveLength(0);
  });
});

describe("correo entity_invite en email_log", () => {
  it("email_log_claim reserva el tipo entity_invite (una sola vez por clave) y el titular lo ve en su registro", async () => {
    const c = await company();
    const key = "entity_invite:abc:1";
    const claim = () => t.asService<{ outcome: string }>(`select * from public.email_log_claim($1, 'entity_invite', $2, null, null, 3, 20)`, [c.owner, key]);
    expect((await claim())[0]!.outcome).toBe("claimed");
    expect((await claim())[0]!.outcome).toBe("duplicate");
    expect((await as(c.owner, `select kind from public.email_log where user_id = $1`, [c.owner])).map((r) => (r as { kind: string }).kind)).toEqual(["entity_invite"]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
// Ronda de auditoría (seguridad y privacidad)
// ---------------------------------------------------------------------------------------------------------------------------
describe("pista del correo (email_hint)", () => {
  it("primera letra + puntos + dominio, en minúsculas; se guarda con la fila y la lista la devuelve con quién invitó", async () => {
    const c = await company();
    const i = await invite(c.admin, c.entity, "  Laura@Acme.TEST ", "viewer");
    expect((await inv(i.id)).email_hint).toBe(`l${DOTS}@acme.test`);
    const l = await callOne<{ invitations: { id: string; email_hint: string; invited_by: string }[] }>(c.owner, `select public.team_list($1) as r`, [c.entity]);
    expect(l.invitations.find((x) => x.id === i.id)).toMatchObject({ email_hint: `l${DOTS}@acme.test`, invited_by: c.admin });
    const one = await invite(c.owner, c.entity, "a@b.test", "viewer");
    expect((await inv(one.id)).email_hint).toBe(`a${DOTS}@b.test`);
    // Los miembros que no gestionan no ven las invitaciones, y por tanto tampoco la pista.
    expect((await callOne<{ invitations: unknown[] }>(c.viewer, `select public.team_list($1) as r`, [c.entity])).invitations).toEqual([]);
  });

  it("reinvitar conserva la pista (misma persona) y la restricción de forma impide guardar otra cosa", async () => {
    const c = await company();
    const email = emailOf(newId());
    const i = await invite(c.owner, c.entity, email, "viewer");
    const hint = (await inv(i.id)).email_hint;
    await invite(c.owner, c.entity, email.toUpperCase(), "member");
    expect((await inv(i.id)).email_hint).toBe(hint);
    await expect(t.db.query(`update public.entity_invitations set email_hint = 'x' where id = $1`, [i.id])).rejects.toThrow();
    await expect(t.db.query(`update public.entity_invitations set email_hint = $2 where id = $1`, [i.id, "n".repeat(400)])).rejects.toThrow();
  });
});

describe("M3: lo que invitó un admin se revoca cuando deja de serlo", () => {
  const pendingOf = async (entity: string, by: string) =>
    (await t.db.query<{ status: string }>(`select status from public.entity_invitations where entity_id = $1 and invited_by = $2 order by created_at, id`, [entity, by])).rows.map((r) => r.status);

  it("al degradarlo el owner, se revocan sus pendientes (no las de otros ni las ya decididas) y queda la traza", async () => {
    const c = await company();
    const a = await invite(c.admin, c.entity, emailOf(newId()), "viewer");
    const b = await invite(c.admin, c.entity, emailOf(newId()), "member");
    const done = await invite(c.admin, c.entity, emailOf(newId()), "viewer");
    await callOne(c.owner, `select public.team_revoke_invitation($1, $2) as r`, [c.entity, done.id]);
    const byOwner = await invite(c.owner, c.entity, emailOf(newId()), "viewer");
    await callOne(c.owner, `select public.team_change_role($1, $2, 'member') as r`, [c.entity, c.admin]);
    expect(await pendingOf(c.entity, c.admin)).toEqual(["revoked", "revoked", "revoked"]);
    expect((await inv(a.id)).revoked_by).toBe(c.owner);
    expect((await inv(byOwner.id)).status).toBe("pending");
    expect((await events(c.entity)).filter((e) => e.action === "revoke" && e.actor_id === c.owner).length).toBe(3); // 1 manual + 2 automáticas
    // El enlace de una revocada ya no se acepta.
    const guest = newId();
    await mkUsers(guest);
    await expect(accept(guest, b.hash)).rejects.toThrow(/team_invitation_unavailable/);
  });

  it("al quitarlo el owner y cuando se va él mismo, también; lo de OTRA empresa no se toca; degradar a un member no revoca nada", async () => {
    const c = await company();
    const other = await company();
    await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'admin')`, [other.entity, c.admin]);
    const here = await invite(c.admin, c.entity, emailOf(newId()), "viewer");
    const there = await invite(c.admin, other.entity, emailOf(newId()), "viewer");
    await callOne(c.owner, `select public.team_remove_member($1, $2) as r`, [c.entity, c.admin]);
    expect((await inv(here.id)).status).toBe("revoked");
    expect((await inv(there.id)).status).toBe("pending");
    // Se va él mismo.
    const c2 = await company();
    const mine = await invite(c2.admin, c2.entity, emailOf(newId()), "viewer");
    await callOne(c2.admin, `select public.team_leave($1) as r`, [c2.entity]);
    expect((await inv(mine.id)).status).toBe("revoked");
    expect((await inv(mine.id)).revoked_by).toBe(c2.admin);
    // Un member (que no podía invitar) pasa a viewer: nada que revocar; y el owner sigue con las suyas.
    const c3 = await company();
    const keep = await invite(c3.owner, c3.entity, emailOf(newId()), "viewer");
    await callOne(c3.owner, `select public.team_change_role($1, $2, 'viewer') as r`, [c3.entity, c3.member]);
    expect((await inv(keep.id)).status).toBe("pending");
  });
});

describe("L1: el alta de una invitación toma el bloqueo de plazas de D1", () => {
  it("el código de team_invite toma pg_advisory_xact_lock(hashtextextended('seats:' || propietario, 7102)) antes de contar", async () => {
    const def = (await t.one<{ d: string }>(`select pg_get_functiondef('public.team_invite(uuid,text,text,text)'::regprocedure) as d`)).d;
    const lock = def.indexOf("pg_advisory_xact_lock(hashtextextended('seats:' || v_owner::text, 7102))");
    expect(lock).toBeGreaterThan(0);
    expect(lock).toBeLessThan(def.indexOf("insert into public.entity_invitations"));
  });
});

describe("L3: tope por dirección y enfriamiento del reenvío", () => {
  it("N2: una dirección recibe como mucho 3 correos de invitación en 24 h POR EMPRESA (altas y reenvíos); la ventana se libera y otra empresa no se ve afectada", async () => {
    const e = emailOf(newId());
    const [c1, c2] = [await company(), await company()];
    await invite(c1.owner, c1.entity, e, "viewer", generateLinkToken(), true);
    await cool(c1.entity, e);
    await invite(c1.owner, c1.entity, e, "viewer", generateLinkToken(), true);
    await cool(c1.entity, e);
    await invite(c1.owner, c1.entity, e, "viewer", generateLinkToken(), true); // tercer correo desde c1
    await cool(c1.entity, e);
    await expect(invite(c1.owner, c1.entity, e, "viewer", generateLinkToken(), true)).rejects.toThrow(/team_address_limit/);
    // Otra empresa invita a esa misma dirección sin enterarse de nada (ni de los topes ni del enfriamiento de c1).
    await invite(c2.owner, c2.entity, e, "viewer", generateLinkToken(), true);
    // Pasadas 24 h de los envíos de c1, otra vez.
    await t.db.query(`update app_private.team_invite_sends set sent_at = now() - interval '25 hours' where entity_id = $1 and email_key = $2`, [c1.entity, keyOf(e)]);
    await invite(c1.owner, c1.entity, e, "viewer", generateLinkToken(), true);
    // Las mayúsculas y los espacios cuentan como la misma dirección.
    const f = emailOf(newId());
    await invite(c1.owner, c1.entity, f, "viewer", generateLinkToken(), true);
    await cool(c1.entity, f);
    await invite(c1.owner, c1.entity, f.toUpperCase(), "viewer", generateLinkToken(), true);
    await cool(c1.entity, f);
    await invite(c1.owner, c1.entity, ` ${f} `, "viewer", generateLinkToken(), true);
    await cool(c1.entity, f);
    await expect(invite(c1.owner, c1.entity, f.toUpperCase(), "viewer", generateLinkToken(), true)).rejects.toThrow(/team_address_limit/);
  });

  it("N2: revocar y volver a invitar NO reinicia el tope ni el enfriamiento (la cuenta es por empresa y dirección, no por invitación)", async () => {
    const c = await company();
    const e = emailOf(newId());
    const a = await invite(c.owner, c.entity, e, "viewer", generateLinkToken(), true);
    await callOne(c.owner, `select public.team_revoke_invitation($1, $2) as r`, [c.entity, a.id]);
    // Sin esperar: sigue el enfriamiento aunque la invitación esté revocada.
    await expect(invite(c.owner, c.entity, e, "viewer", generateLinkToken(), true)).rejects.toThrow(/team_resend_cooldown/);
    for (let n = 0; n < 2; n++) {
      await cool(c.entity, e);
      const x = await invite(c.owner, c.entity, e, "viewer", generateLinkToken(), true);
      await callOne(c.owner, `select public.team_revoke_invitation($1, $2) as r`, [c.entity, x.id]);
    }
    await cool(c.entity, e);
    await expect(invite(c.owner, c.entity, e, "viewer", generateLinkToken(), true)).rejects.toThrow(/team_address_limit/);
  });

  it("N2: no hay oráculo entre empresas: lo que hizo otra empresa con una dirección no cambia ninguna respuesta (ni siquiera con un token_hash repetido)", async () => {
    const target = emailOf(newId());
    const control = emailOf(newId());
    const other = await company();
    await invite(other.owner, other.entity, target, "viewer", generateLinkToken(), true);
    const p = await company();
    const mine = generateLinkToken();
    await invite(p.owner, p.entity, emailOf(newId()), "viewer", mine, true); // el sondeo conoce un hash ya usado
    const verdict = async (addr: string) => {
      for (let k = 0; k < 2; k++) {
        const i = await invite(p.owner, p.entity, addr, "viewer", generateLinkToken(), true);
        await callOne(p.owner, `select public.team_revoke_invitation($1, $2) as r`, [p.entity, i.id]);
        await cool(p.entity, addr);
      }
      return invite(p.owner, p.entity, addr, "viewer", mine, true).then(() => "ok", (e: Error) => e.message.replace(/\s+/g, " ").slice(0, 60));
    };
    // La dirección que invitó otra empresa y la que no invitó nadie dan EXACTAMENTE la misma respuesta.
    const vt = await verdict(target);
    const vc = await verdict(control);
    expect(vt).toBe(vc);
    expect(vt).toMatch(/duplicate key|unique/);
  });

  it("reenviar sin esperar el enfriamiento se rechaza; pasado el enfriamiento, vale", async () => {
    const c = await company();
    const e = emailOf(newId());
    const first = await invite(c.owner, c.entity, e, "viewer", generateLinkToken(), true);
    await expect(invite(c.admin, c.entity, e, "viewer", generateLinkToken(), true)).rejects.toThrow(/team_resend_cooldown/);
    expect((await inv(first.id)).send_count).toBe(1);
    await cool(c.entity, e);
    const second = await invite(c.admin, c.entity, e, "viewer", generateLinkToken(), true);
    expect(second.r).toMatchObject({ resend: true, send_count: 2 });
    // Quien invitó la primera vez sigue constando; quien envía el nuevo enlace queda en resent_by.
    expect(await inv(first.id)).toMatchObject({ invited_by: c.owner, resent_by: c.admin });
  });

  it("la tabla de envíos no es accesible para ningún rol y tiene RLS", async () => {
    await expect(as(null, `select * from app_private.team_invite_sends`)).rejects.toThrow(/permission denied/);
    await expect(as(newId(), `select * from app_private.team_invite_sends`)).rejects.toThrow(/permission denied/);
    await expect(t.asService(`select * from app_private.team_invite_sends`)).rejects.toThrow(/permission denied/);
    expect((await t.db.query(`select relrowsecurity from pg_class where oid = 'app_private.team_invite_sends'::regclass`)).rows[0]).toEqual({ relrowsecurity: true });
  });
});

describe("L5: solo direcciones ASCII y comparación estable", () => {
  it("rechaza direcciones con caracteres no ASCII (y los de aspecto parecido); las ASCII con mayúsculas valen", async () => {
    const c = await company();
    const bad = ["añadir@acme.test", "ana@ácme.test", "ａｎａ@acme.test", "ana@acme.tеst", "İana@acme.test", "ana@acme.test​", "ana‮@acme.test"];
    for (const e of bad) {
      await expect(callOne(c.owner, `select public.team_invite($1, $2, 'viewer', $3) as r`, [c.entity, e, generateLinkToken().hash]), e).rejects.toThrow(/team_invalid_data/);
    }
    await invite(c.owner, c.entity, "ANA.Weber+x@Acme-GmbH.TEST", "viewer");
  });

  it("la huella usa minúsculas de la colación C en las dos direcciones (invitar y comparar al aceptar)", async () => {
    expect((await t.one<{ k: string }>(`select app_private.team_email_key('  Ana@ACME.test ') as k`)).k).toBe(keyOf("ana@acme.test"));
    const def = (await t.one<{ d: string }>(`select pg_get_functiondef('app_private.team_email_key(text)'::regprocedure) as d`)).d;
    expect(def).toMatch(/collate "C"/i);
    // Una cuenta cuyo correo tiene caracteres no ASCII nunca coincide con una invitación ASCII.
    const c = await company({ members: false });
    const guest = newId();
    await mkUsers(guest);
    await t.db.query(`update auth.users set email = $2 where id = $1`, [guest, `İ${guest}@example.test`]);
    const i = await invite(c.owner, c.entity, emailOf(guest), "viewer");
    await expect(accept(guest, i.hash)).rejects.toThrow(/team_email_mismatch/);
  });
});

describe("I1 y datos que devuelve team_invite", () => {
  it("aceptar de nuevo tras haber sido quitado da «no disponible», no un éxito con rol nulo", async () => {
    const c = await company({ members: false });
    const guest = newId();
    await mkUsers(guest);
    const i = await invite(c.owner, c.entity, emailOf(guest), "viewer");
    await accept(guest, i.hash);
    await callOne(c.owner, `select public.team_remove_member($1, $2) as r`, [c.entity, guest]);
    await expect(accept(guest, i.hash)).rejects.toThrow(/team_invitation_unavailable/);
    expect(await roleOf(c.entity, guest)).toBeNull();
  });

  it("team_invite devuelve el nombre de la empresa y el de quien invita (de la base, no del cliente)", async () => {
    const c = await company();
    await t.db.query(`update public.profiles set full_name = 'Ana Weber' where id = $1`, [c.admin]);
    const i = await invite(c.admin, c.entity, emailOf(newId()), "viewer");
    expect(i.r.company_name).toBeTruthy();
    expect(i.r.inviter_name).toBe("Ana Weber");
    const j = await invite(c.owner, c.entity, emailOf(newId()), "viewer");
    expect(j.r.company_name).toBe(i.r.company_name);
  });
});

describe("L2: el barrido nunca usa un reloj del futuro", () => {
  it("con p_now adelantado no caduca ni borra nada de más", async () => {
    const c = await company();
    const i = await invite(c.owner, c.entity, emailOf(newId()), "viewer");
    const r = await t.asService<{ r: number }>(`select public.team_invitations_expire_due($1) as r`, [new Date(Date.now() + 30 * 86_400_000).toISOString()]);
    expect(r[0]!.r).toBe(0);
    expect((await inv(i.id)).status).toBe("pending");
  });
});

describe("team_list no esconde pendientes", () => {
  it("devuelve TODAS las pendientes y solo las 30 últimas decididas, aunque haya muchas decididas más nuevas", async () => {
    const c = await company();
    const rogue = await invite(c.admin, c.entity, emailOf(newId()), "member");
    await t.db.exec(`alter table public.entity_invitations disable trigger entity_invitations_guard`);
    await t.db.query(
      `insert into public.entity_invitations (entity_id, email_key, email_hint, role, token_hash, invited_by, expires_at, status, revoked_at, revoked_by, created_at)
       select $1, encode(sha256(convert_to('x' || g || '@noise.example', 'UTF8')), 'hex'), 'x' || repeat(chr(8226), 3) || '@noise.example', 'viewer',
              encode(sha256(convert_to(gen_random_uuid()::text, 'UTF8')), 'hex'), $2, now() + interval '7 days', 'revoked', now(), $2, now() + (g || ' seconds')::interval
         from generate_series(1, 50) g`,
      [c.entity, c.admin],
    );
    await t.db.exec(`alter table public.entity_invitations enable trigger entity_invitations_guard`);
    const l = await callOne<{ invitations: { id: string; status: string }[] }>(c.owner, `select public.team_list($1) as r`, [c.entity]);
    expect(l.invitations.some((i) => i.id === rogue.id && i.status === "pending")).toBe(true);
    expect(l.invitations.filter((i) => i.status === "revoked")).toHaveLength(30);
    // Y el propietario puede revocarla.
    expect(await callOne(c.owner, `select public.team_revoke_invitation($1, $2) as r`, [c.entity, rogue.id])).toBe(true);
  });

  it("con varias pendientes y pocas decididas las devuelve todas, de la más nueva a la más vieja", async () => {
    const c = await company();
    const ids: string[] = [];
    for (let n = 0; n < 5; n++) ids.push((await invite(c.owner, c.entity, emailOf(newId()), "viewer")).id);
    const l = await callOne<{ invitations: { id: string; created_at: string }[] }>(c.owner, `select public.team_list($1) as r`, [c.entity]);
    expect(l.invitations.map((i) => i.id).sort()).toEqual([...ids].sort());
    const times = l.invitations.map((i) => new Date(i.created_at).getTime());
    expect(times).toEqual([...times].sort((a, b) => b - a));
  });
});

describe("la dirección que acepta la base es la que puede enviar el correo (isValidAddress)", () => {
  it("rechaza los dos lados las mismas formas: signos, paréntesis, comillas, guiones de borde de etiqueta, puntos dobles, plantillas sin sustituir y guion bajo en el dominio", async () => {
    const c = await company();
    const bad = ["a:b@x.test", "a(b)@x.test", "a'b@x.test", "a@-x.test", "a@x-.test", "a@x..test", "{{a}}@x.test", "a@x_y.test", "a[b]@x.test", "a\\b@x.test", "a@x.test.", "a@.x.test", "a@x.t est"];
    for (const e of bad) await expect(callOne(c.owner, `select public.team_invite($1, $2, 'viewer', $3) as r`, [c.entity, e, generateLinkToken().hash]), e).rejects.toThrow(/team_invalid_data/);
    for (const ok of ["a.b+c@x-y.test", "a_b@sub.x.test", "A@B.TEST"]) await invite(c.owner, c.entity, ok, "viewer");
  });
});

describe("el aviso previo al inicio de sesión muestra quién invita", () => {
  it("team_invitation_lookup devuelve el nombre de perfil de quien envió el último enlace (null si no tiene), nunca su identificador ni su correo", async () => {
    const c = await company();
    await t.db.query(`update public.profiles set full_name = 'Ana Weber' where id = $1`, [c.admin]);
    const e = emailOf(newId());
    const first = await invite(c.admin, c.entity, e, "viewer");
    expect((await lookup(first.hash))!).toMatchObject({ legal_name: "Acme GmbH", inviter_name: "Ana Weber" });
    expect(JSON.stringify(await lookup(first.hash))).not.toContain(c.admin);
    await cool(c.entity, e);
    const second = await invite(c.owner, c.entity, e, "viewer");
    expect((await lookup(second.hash))!.inviter_name).toBeNull(); // el owner no tiene nombre en el perfil de la prueba
  });
});

describe("M3 con reenvíos", () => {
  it("al degradar a quien envió el último enlace (resent_by) también se revoca esa pendiente", async () => {
    const c = await company();
    const e = emailOf(newId());
    const i = await invite(c.owner, c.entity, e, "viewer");
    await cool(c.entity, e);
    await invite(c.admin, c.entity, e, "viewer");
    await callOne(c.owner, `select public.team_change_role($1, $2, 'member') as r`, [c.entity, c.admin]);
    expect(await inv(i.id)).toMatchObject({ status: "revoked", revoked_by: c.owner });
  });
});
