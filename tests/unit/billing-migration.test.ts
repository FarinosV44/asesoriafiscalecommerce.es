/**
 * Migración de cobro (20261204100000_billing.sql, U7) sobre PGlite junto con los cimientos y el dominio del área privada:
 * plan_limit ya no es el stub, el plan efectivo y los límites coinciden con resolveEntitlements de TypeScript, los derechos que
 * ve el cliente, el acceso a las tablas nuevas, el backoffice auditado y la reversión.
 *
 * Esta prueba necesita 20261203230000_app_domain.sql (dominio, unidad D1): la migración de cobro la exige. Sin ese fichero en
 * supabase/migrations no se puede ni aplicar, así que la prueba entera se salta (y avisa) hasta que D1 esté integrada.
 */
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { LIMIT_KEYS, NUMERIC_LIMIT_KEYS, PLAN_LIMITS, PLAN_ORDER, resolveEntitlements, type PlanLimits } from "@/content/plan-limits";
import { createTestDb, migrationFiles, readSql, rollbackDir, type TestDb } from "./helpers/pglite";

const hasDomain = migrationFiles().some((f) => path.basename(f).includes("app_domain"));
const MIGRATION = "20261204100000_billing";

const ADMIN = "b0000000-0000-4000-8000-000000000001";
const SUPPORT = "b0000000-0000-4000-8000-000000000002";
const OWNER = "b0000000-0000-4000-8000-000000000003";
const MEMBER = "b0000000-0000-4000-8000-000000000004";
const OUTSIDER = "b0000000-0000-4000-8000-000000000005";
const MFA_USER = "b0000000-0000-4000-8000-000000000006";

let t: TestDb;
let seq = 100;
const uid = () => `b1000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`;
let entityOfOwner: string;

async function entityFor(owner: string): Promise<string> {
  const id = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Empresa', 'DE') returning id`, [owner])).id;
  await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [id, owner]);
  return id;
}

let refSeq = 2000;
async function activeEngagement(entity: string, extra = "") {
  await t.db.query(
    `insert into public.engagements (entity_id, reference, status, scopes, mode, conflict_checked_at, kyc_completed_at, engagement_letter_signed_at, accepted_at, accepted_by, includes_app)
     values ($1, $2, 'active', '{oss-returns}', 'direct', now(), now(), now(), now(), $3, true)`,
    [entity, `ECC-E-2026-${++refSeq}`, ADMIN],
  );
  if (extra) await t.db.query(extra, [entity]);
}

interface Case {
  name: string;
  subscription?: { plan: string; status: string };
  override?: { plan_override: string | null; limits?: object; expires: "future" | "past" | null };
  engagement?: boolean;
  planConfig?: Partial<Record<string, object>>;
}

describe.skipIf(!hasDomain)("migración de cobro (U7)", () => {
  beforeAll(async () => {
    t = await createTestDb();
    await t.users(ADMIN, SUPPORT, OWNER, MEMBER, OUTSIDER, MFA_USER);
    await t.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'Admin'), ($2, 'support', 'Soporte')`, [ADMIN, SUPPORT]);
    await t.db.query(`update public.profiles set privacy_accepted_at = now()`);
    entityOfOwner = await entityFor(OWNER);
    await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'member')`, [entityOfOwner, MEMBER]);
    await t.db.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [MFA_USER]);
  }, 60_000);

  it("va después del dominio, tiene reversión y termina con la comprobación de plan_limit", () => {
    const names = migrationFiles().map((f) => path.basename(f, ".sql"));
    expect(names.indexOf(MIGRATION)).toBeGreaterThan(names.findIndex((n) => n.includes("app_domain")));
    expect(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`))).toMatch(/drop table/);
    const sql = readSql(migrationFiles().find((f) => f.includes(MIGRATION))!);
    expect(sql.trimEnd()).toMatch(/plan_limit no devuelve los límites del plan Gratis[\s\S]*end \$\$;$/);
  });

  describe("app_private.plan_limit", () => {
    const limit = async (owner: string, key: string) => {
      const v = (await t.one<{ v: number | string | null }>(`select app_private.plan_limit($1, $2) as v`, [owner, key])).v;
      return v === null ? null : Number(v);
    };
    const setEnforce = (on: boolean) => t.db.query(`update public.billing_config set enforce_limits = $1`, [on]);

    it("con enforce_limits apagado (por defecto) no hay límite: null, aunque el plan sea Gratis", async () => {
      expect((await t.one<{ e: boolean }>(`select enforce_limits as e from public.billing_config`)).e).toBe(false);
      for (const k of NUMERIC_LIMIT_KEYS) expect(await limit(OWNER, k)).toBeNull();
    });

    it("con enforce_limits encendido devuelve el límite del plan (ya no es el stub) y null donde el plan no tiene tope", async () => {
      await setEnforce(true);
      try {
        const free = uid();
        await t.users(free);
        expect(await limit(free, "entities")).toBe(1);
        expect(await limit(free, "seats")).toBe(1);
        expect(await limit(free, "storageMb")).toBe(100);
        expect(await limit(free, "importsPerMonth")).toBe(0);
        const control = uid();
        await t.users(control);
        await t.db.query(`insert into public.subscriptions (user_id, plan, status) values ($1, 'control', 'active')`, [control]);
        expect(await limit(control, "entities")).toBe(2);
        expect(await limit(control, "importsPerMonth")).toBe(20);
        const empresa = uid();
        await t.users(empresa);
        await t.db.query(`insert into public.subscriptions (user_id, plan, status) values ($1, 'empresa', 'active')`, [empresa]);
        expect(await limit(empresa, "entities")).toBeNull();
        expect(await limit(empresa, "seats")).toBeNull();
        expect(await limit(empresa, "storageMb")).toBe(10240);
        expect(await limit(null as unknown as string, "entities")).toBeNull();
      } finally {
        await setEnforce(false);
      }
    });

    it("una clave desconocida es un error, también con el límite apagado (una errata en un disparador no deja pasar todo)", async () => {
      await expect(t.db.query(`select app_private.plan_limit($1, 'entitiez')`, [OWNER])).rejects.toThrow(/plan_limit_key_invalid/);
      await expect(t.db.query(`select app_private.plan_limit($1, null)`, [OWNER])).rejects.toThrow(/plan_limit_key_invalid/);
    });

    it("los disparadores del dominio lo aplican: la segunda empresa de un plan Gratis falla con plan_limit:entities", async () => {
      const u = uid();
      await t.users(u);
      await t.db.query(`update public.profiles set privacy_accepted_at = now() where id = $1`, [u]);
      await setEnforce(true);
      try {
        await t.as(u, "aal1", `select public.create_entity('Primera', 'DE', null)`);
        await expect(t.as(u, "aal1", `select public.create_entity('Segunda', 'DE', null)`)).rejects.toThrow(/plan_limit:entities/);
        // Pasa a Control: la segunda cabe y la tercera no.
        await t.db.query(`insert into public.subscriptions (user_id, plan, status) values ($1, 'control', 'active')`, [u]);
        await t.as(u, "aal1", `select public.create_entity('Segunda', 'DE', null)`);
        await expect(t.as(u, "aal1", `select public.create_entity('Tercera', 'DE', null)`)).rejects.toThrow(/plan_limit:entities/);
      } finally {
        await setEnforce(false);
      }
    });
  });

  describe("plan efectivo y límites: SQL y resolveEntitlements dan lo mismo", () => {
    const cases: Case[] = [
      { name: "sin nada: Gratis" },
      { name: "Control al corriente", subscription: { plan: "control", status: "active" } },
      { name: "Control en prueba", subscription: { plan: "control", status: "trialing" } },
      { name: "Control con pago pendiente no da acceso", subscription: { plan: "control", status: "past_due" } },
      { name: "Control cancelado", subscription: { plan: "control", status: "canceled" } },
      { name: "Control impagado", subscription: { plan: "control", status: "unpaid" } },
      { name: "Empresa al corriente", subscription: { plan: "empresa", status: "active" } },
      { name: "excepción a Empresa vigente", override: { plan_override: "empresa", expires: "future" } },
      { name: "excepción a Empresa sin caducidad", override: { plan_override: "empresa", expires: null } },
      { name: "excepción a Empresa caducada", override: { plan_override: "empresa", expires: "past" } },
      { name: "excepción a Control con suscripción Empresa: gana la suscripción", subscription: { plan: "empresa", status: "active" }, override: { plan_override: "control", expires: null } },
      { name: "excepción a Control y suscripción Control: empate, suscripción", subscription: { plan: "control", status: "active" }, override: { plan_override: "control", expires: null } },
      { name: "encargo activo con la app: Control", engagement: true },
      { name: "encargo y Control pagado: empate, suscripción", engagement: true, subscription: { plan: "control", status: "active" } },
      { name: "encargo y suscripción Empresa", engagement: true, subscription: { plan: "empresa", status: "active" } },
      { name: "encargo con excepción a Empresa", engagement: true, override: { plan_override: "empresa", expires: null } },
      { name: "encargo con excepción a Control: empate, excepción", engagement: true, override: { plan_override: "control", expires: null } },
      { name: "límites propios de la excepción (sin plan concedido)", override: { plan_override: null, limits: { storageMb: 500, entities: 3 }, expires: null } },
      { name: "límites propios con un plan de pago", subscription: { plan: "control", status: "active" }, override: { plan_override: null, limits: { seats: 10, entities: null }, expires: null } },
      { name: "límites propios caducados no cuentan", subscription: { plan: "control", status: "active" }, override: { plan_override: null, limits: { seats: 10 }, expires: "past" } },
      { name: "plan_config del plan efectivo", subscription: { plan: "control", status: "active" }, planConfig: { control: { importsPerMonth: 50 } } },
      { name: "plan_config de otro plan no cuenta", subscription: { plan: "control", status: "active" }, planConfig: { empresa: { importsPerMonth: 999 } } },
      { name: "excepción pisa a plan_config", subscription: { plan: "control", status: "active" }, override: { plan_override: null, limits: { importsPerMonth: 5 }, expires: null }, planConfig: { control: { importsPerMonth: 50 } } },
    ];

    for (const c of cases) {
      it(c.name, async () => {
        const u = uid();
        await t.users(u);
        if (c.subscription) await t.db.query(`insert into public.subscriptions (user_id, plan, status) values ($1, $2, $3)`, [u, c.subscription.plan, c.subscription.status]);
        if (c.override) {
          const expires = c.override.expires === "future" ? "now() + interval '10 days'" : c.override.expires === "past" ? "now() - interval '1 day'" : "null";
          await t.db.query(`insert into public.user_plan_overrides (user_id, plan_override, limits, expires_at) values ($1, $2, $3, ${expires})`, [u, c.override.plan_override, JSON.stringify(c.override.limits ?? {})]);
        }
        if (c.engagement) await activeEngagement(await entityFor(u));
        for (const [plan, limits] of Object.entries(c.planConfig ?? {})) await t.db.query(`insert into public.plan_config (plan_id, limits) values ($1, $2) on conflict (plan_id) do update set limits = excluded.limits`, [plan, JSON.stringify(limits)]);
        try {
          const sql = await t.one<{ plan: string; source: string; limits: PlanLimits }>(
            `select e.plan, e.source, app_private.account_limits($1) as limits from app_private.account_entitlement($1) e`,
            [u],
          );
          const ts = resolveEntitlements({
            subscription: c.subscription ?? null,
            override: c.override
              ? { plan_override: c.override.plan_override, limits: c.override.limits, expires_at: c.override.expires === "future" ? new Date(Date.now() + 10 * 864e5).toISOString() : c.override.expires === "past" ? new Date(Date.now() - 864e5).toISOString() : null }
              : null,
            engagementActive: Boolean(c.engagement),
            planConfig: c.planConfig,
          });
          expect(sql.plan).toBe(ts.plan);
          expect(sql.source).toBe(ts.source);
          expect(sql.limits).toEqual(ts.limits);
        } finally {
          await t.db.query(`delete from public.plan_config`);
        }
      });
    }

    it("un encargo sin la app incluida, vencido, terminado o que empieza mañana no sube el plan", async () => {
      const u = uid();
      await t.users(u);
      const e = await entityFor(u);
      await activeEngagement(e, `update public.engagements set includes_app = false where entity_id = $1`);
      expect((await t.one<{ plan: string }>(`select app_private.account_plan($1) as plan`, [u])).plan).toBe("free");
      // Las fechas, en el día de Madrid como account_plan: con current_date (UTC) el caso «empieza mañana» fallaba entre la medianoche de Madrid y la UTC.
      await t.db.query(`update public.engagements set includes_app = true, ends_on = (now() at time zone 'Europe/Madrid')::date - 2, starts_on = (now() at time zone 'Europe/Madrid')::date - 30 where entity_id = $1`, [e]);
      expect((await t.one<{ plan: string }>(`select app_private.account_plan($1) as plan`, [u])).plan).toBe("free");
      await t.db.query(`update public.engagements set ends_on = null, starts_on = (now() at time zone 'Europe/Madrid')::date + 1 where entity_id = $1`, [e]);
      expect((await t.one<{ plan: string }>(`select app_private.account_plan($1) as plan`, [u])).plan).toBe("free");
      await t.db.query(`update public.engagements set starts_on = (now() at time zone 'Europe/Madrid')::date - 1 where entity_id = $1`, [e]);
      expect((await t.one<{ plan: string }>(`select app_private.account_plan($1) as plan`, [u])).plan).toBe("control");
      // Un encargo terminado ya no sube el plan.
      await t.db.query(`update public.engagements set status = 'ended', ended_at = now(), end_reason = 'completed' where entity_id = $1`, [e]);
      expect((await t.one<{ plan: string }>(`select app_private.account_plan($1) as plan`, [u])).plan).toBe("free");
    });
  });

  // CONTROL-INCLUDED (D-081): lo que hace el personal desde /admin/gestion/ con las funciones admin_engagement_*. El plan Control llega
  // solo con el encargo ACTIVO que incluye la app y se va al suspenderlo o terminarlo; los datos de la cuenta no se tocan.
  it("ciclo del encargo con la app: Control solo mientras está activo; sin ella o suspendido o terminado, el plan propio", async () => {
    const u = uid();
    await t.users(u);
    const e = await entityFor(u);
    const plan = async () => (await t.one<{ plan: string; source: string }>(`select plan, source from app_private.account_entitlement($1)`, [u]));
    const svc = <R = Record<string, unknown>>(sql: string, params: unknown[]) => t.asService<R>(sql, params);
    const [eng] = await svc<{ id: string }>(`select * from public.admin_engagement_create($1, 'a@x.test', $2, '{oss-returns}', '{DE}', 'direct', '{}', false, null)`, [ADMIN, e]);
    // La referencia correlativa de la función puede chocar con las que inventan los demás casos de este fichero.
    await t.db.query(`update public.engagements set reference = 'ECC-E-2026-8001' where id = $1`, [eng.id]);
    const go = (to: string, reason: string | null = null) => svc(`select public.admin_engagement_transition($1, 'a@x.test', $2, $3, $4)`, [ADMIN, eng.id, to, reason]);
    const patch = (p: object) => svc(`select public.admin_engagement_update($1, 'a@x.test', $2, $3)`, [ADMIN, eng.id, JSON.stringify(p)]);
    expect((await plan()).plan).toBe("free"); // borrador
    await patch({ conflict_checked_at: "2026-12-01T10:00:00Z", kyc_completed_at: "2026-12-01T10:00:00Z", engagement_letter_signed_at: "2026-12-02T10:00:00Z" });
    await go("sent");
    await go("accepted");
    await go("active");
    expect(await plan()).toMatchObject({ plan: "free" }); // activo, pero sin la app incluida: nada cambia
    await patch({ includes_app: true });
    expect(await plan()).toEqual({ plan: "control", source: "engagement" });
    await go("suspended");
    expect((await plan()).plan).toBe("free");
    await go("active");
    expect((await plan()).plan).toBe("control");
    await patch({ includes_app: false }); // el personal la quita con el encargo activo
    expect((await plan()).plan).toBe("free");
    await patch({ includes_app: true });
    await go("ended", "completed");
    expect(await plan()).toEqual({ plan: "free", source: "free" });
    // Los datos de la empresa siguen ahí.
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.entities where id = $1`, [e])).n).toBe(1);
  });

  describe("contratos que se duplican en TypeScript", () => {
    it("plan_default_limits coincide con PLAN_LIMITS en todos los planes", async () => {
      for (const p of PLAN_ORDER) {
        expect((await t.one<{ l: PlanLimits }>(`select app_private.plan_default_limits($1) as l`, [p])).l).toEqual(PLAN_LIMITS[p]);
      }
      expect((await t.one<{ l: unknown }>(`select app_private.plan_default_limits('gestion') as l`)).l).toBeNull();
    });

    it("valid_plan_limits acepta exactamente las claves de LIMIT_KEYS, con su tipo", async () => {
      const valid = async (j: object) => (await t.one<{ v: boolean }>(`select app_private.valid_plan_limits($1::jsonb) as v`, [JSON.stringify(j)])).v;
      for (const k of LIMIT_KEYS) expect(await valid({ [k]: k === "apiPrivate" ? true : 5 }), k).toBe(true);
      expect(await valid({ entities: null, seats: null })).toBe(true);
      expect(await valid({ storageMb: null })).toBe(false);
      expect(await valid({ importsPerMonth: -1 })).toBe(false);
      expect(await valid({ importsPerMonth: 1.5 })).toBe(false);
      expect(await valid({ storageMb: 10_000_001 })).toBe(false);
      expect(await valid({ apiPrivate: "yes" })).toBe(false);
      expect(await valid({ savedSimulations: 5 })).toBe(false);
      expect(await valid({})).toBe(true);
    });

    it("la lista de métricas de uso es cerrada", async () => {
      await t.db.query(`insert into public.usage_counters (user_id, period, metric, value) values ($1, '2026-12', 'sales_imports', 1)`, [OUTSIDER]);
      await expect(t.db.query(`insert into public.usage_counters (user_id, period, metric, value) values ($1, '2026-12', 'cualquier_cosa', 1)`, [OUTSIDER])).rejects.toThrow(/usage_counters_metric_check/);
    });
  });

  describe("derechos que ve el cliente", () => {
    const ent = async (who: string | null, aal: "aal1" | "aal2", sql: string, params: unknown[] = [], claims?: object) => (await t.as<{ r: Record<string, unknown> }>(who, aal, sql, params, claims))[0].r;

    it("un miembro ve el plan del propietario de la entidad, no el suyo; con sus alcances de encargo", async () => {
      await t.db.query(`insert into public.subscriptions (user_id, plan, status) values ($1, 'control', 'active')`, [OWNER]);
      const r = await ent(MEMBER, "aal1", `select public.entity_entitlements($1) as r`, [entityOfOwner]);
      expect(r).toMatchObject({ plan: "control", source: "subscription", enforced: false, scopes: [] });
      expect(r.limits).toEqual(PLAN_LIMITS.control);
      await activeEngagement(entityOfOwner);
      expect((await ent(MEMBER, "aal1", `select public.entity_entitlements($1) as r`, [entityOfOwner])).scopes).toEqual(["oss-returns"]);
      expect(await ent(MEMBER, "aal1", `select public.my_entitlements() as r`)).toMatchObject({ plan: "free", source: "free" });
      expect(await ent(OWNER, "aal1", `select public.my_entitlements() as r`)).toMatchObject({ plan: "control", source: "subscription" });
    });

    it("quien no es miembro, el anónimo y la sesión anónima de Supabase no ven nada", async () => {
      await expect(t.as(OUTSIDER, "aal1", `select public.entity_entitlements($1)`, [entityOfOwner])).rejects.toThrow(/permission denied/);
      await expect(t.as(null, "aal1", `select public.entity_entitlements($1)`, [entityOfOwner])).rejects.toThrow(/permission denied/);
      await expect(t.as(null, "aal1", `select public.my_entitlements()`)).rejects.toThrow(/permission denied/);
      await expect(t.as(MEMBER, "aal1", `select public.entity_entitlements($1)`, [entityOfOwner], { is_anonymous: true })).rejects.toThrow(/permission denied/);
      await expect(t.as(MEMBER, "aal1", `select public.entity_entitlements(null)`)).rejects.toThrow(/permission denied/);
    });

    it("con un segundo factor verificado, solo con aal2", async () => {
      await expect(t.as(MFA_USER, "aal1", `select public.my_entitlements()`)).rejects.toThrow(/permission denied/);
      expect(await ent(MFA_USER, "aal2", `select public.my_entitlements() as r`)).toMatchObject({ plan: "free" });
    });
  });

  describe("acceso a las tablas nuevas", () => {
    it("plan_config, billing_config y la conciliación: ni lectura ni escritura para el cliente", async () => {
      for (const table of ["plan_config", "billing_config", "billing_reconciliation_runs", "billing_discrepancies"]) {
        await expect(t.as(OWNER, "aal2", `select * from public.${table}`), table).rejects.toThrow(/permission denied/);
        await expect(t.as(null, "aal2", `select * from public.${table}`), table).rejects.toThrow(/permission denied/);
      }
      await expect(t.as(OWNER, "aal1", `update public.billing_config set enforce_limits = true`)).rejects.toThrow(/permission denied/);
      await expect(t.as(OWNER, "aal1", `insert into public.plan_config (plan_id) values ('control')`)).rejects.toThrow(/permission denied/);
    });

    it("el titular lee su excepción sin la nota ni quién la editó, y no la escribe", async () => {
      await t.db.query(`insert into public.user_plan_overrides (user_id, plan_override, note) values ($1, 'control', 'acuerdo con el cliente')`, [OUTSIDER]);
      const rows = await t.as<{ plan_override: string }>(OUTSIDER, "aal1", `select user_id, plan_override, limits, expires_at from public.user_plan_overrides`);
      expect(rows).toEqual([{ user_id: OUTSIDER, plan_override: "control", limits: {}, expires_at: null }]);
      await expect(t.as(OUTSIDER, "aal1", `select note from public.user_plan_overrides`)).rejects.toThrow(/permission denied/);
      await expect(t.as(OUTSIDER, "aal1", `select updated_by from public.user_plan_overrides`)).rejects.toThrow(/permission denied/);
      expect(await t.as(OWNER, "aal1", `select * from public.user_plan_overrides`.replace("*", "user_id"))).toEqual([]);
      await expect(t.as(OUTSIDER, "aal1", `update public.user_plan_overrides set plan_override = 'empresa'`)).rejects.toThrow(/permission denied/);
      await expect(t.as(OUTSIDER, "aal1", `delete from public.user_plan_overrides`)).rejects.toThrow(/permission denied/);
      await t.db.query(`delete from public.user_plan_overrides where user_id = $1`, [OUTSIDER]);
    });

    it("duplicate_live sin ejecución de conciliación (lo anota el webhook) y un solo desajuste abierto por cliente y tipo", async () => {
      const ins = (customer: string, kind = "duplicate_live") =>
        t.asService(`insert into public.billing_discrepancies (run_id, stripe_customer_id, kind) values (null, $1, $2)`, [customer, kind]);
      await ins("cus_dup_1");
      await expect(ins("cus_dup_1")).rejects.toThrow(/billing_discrepancies_open_unique/);
      await ins("cus_dup_1", "state_mismatch");
      await ins("cus_dup_2");
      // unlinked_customer (A9): suscripción de plan de un cliente de Stripe sin usuario vinculado (user_id nulo), una sola abierta.
      await ins("cus_dup_4", "unlinked_customer");
      await expect(ins("cus_dup_4", "unlinked_customer")).rejects.toThrow(/billing_discrepancies_open_unique/);
      await expect(ins("cus_dup_3", "otra_cosa")).rejects.toThrow(/billing_discrepancies_kind_check/);
      // Resuelto, vuelve a poder abrirse otro.
      await t.asService(`update public.billing_discrepancies set status = 'repaired' where stripe_customer_id = 'cus_dup_1' and kind = 'duplicate_live'`);
      await ins("cus_dup_1");
      await t.db.query(`delete from public.billing_discrepancies where stripe_customer_id like 'cus_dup_%'`);
    });

    it("service_role lee planes y excepciones y escribe la conciliación; nada más", async () => {
      await t.asService(`select * from public.plan_config`);
      await t.asService(`select * from public.user_plan_overrides`);
      await t.asService(`select * from public.billing_config`);
      await t.asService(`insert into public.billing_reconciliation_runs (trigger) values ('cron')`);
      await expect(t.asService(`insert into public.billing_reconciliation_runs (trigger) values ('admin')`)).rejects.toThrow(/billing_reconciliation_one_running/);
      await t.asService(`update public.billing_reconciliation_runs set status = 'ok', finished_at = now()`);
      await expect(t.asService(`update public.billing_config set enforce_limits = true`)).rejects.toThrow(/permission denied/);
      await expect(t.asService(`insert into public.plan_config (plan_id) values ('control')`)).rejects.toThrow(/permission denied/);
    });
  });

  describe("backoffice", () => {
    const admin = (sql: string, params: unknown[] = []) => t.asService(sql, params);
    const audit = async (action: string) => t.one<{ n: number; meta: Record<string, unknown> }>(`select count(*)::int as n, coalesce(max(meta::text), '{}')::jsonb as meta from public.admin_audit_log where action = $1`, [action]);

    it("solo un administrador activo escribe, y solo desde service_role; cada cambio deja su fila de auditoría", async () => {
      await expect(admin(`select public.admin_set_plan_config($1, 'x@x.test', 'control', '{"storageMb": 4096}')`, [SUPPORT])).rejects.toThrow(/permission denied/);
      await expect(admin(`select public.admin_set_plan_config($1, 'x@x.test', 'control', '{"storageMb": 4096}')`, [OWNER])).rejects.toThrow(/permission denied/);
      await expect(t.as(ADMIN, "aal2", `select public.admin_set_plan_config($1, 'x@x.test', 'control', '{}')`, [ADMIN])).rejects.toThrow(/permission denied/);
      await expect(t.db.query(`select public.admin_set_plan_config($1, 'x@x.test', 'control', '{}')`, [ADMIN])).rejects.toThrow(/permission denied/);
      await admin(`select public.admin_set_plan_config($1, 'a@x.test', 'control', '{"storageMb": 4096}')`, [ADMIN]);
      expect((await t.one<{ l: object }>(`select limits as l from public.plan_config where plan_id = 'control'`)).l).toEqual({ storageMb: 4096 });
      expect((await audit("plan.config_set")).n).toBe(1);
      expect(await admin(`select public.admin_list_plan_config() as r`)).toEqual([{ r: [expect.objectContaining({ plan_id: "control", limits: { storageMb: 4096 } })] }]);
      expect((await admin(`select public.admin_reset_plan_config($1, 'a@x.test', 'control') as r`, [ADMIN]))[0]).toEqual({ r: true });
      expect((await audit("plan.config_reset")).n).toBe(1);
    });

    it("rechaza planes y límites no válidos sin dejar nada a medias", async () => {
      await expect(admin(`select public.admin_set_plan_config($1, 'a@x.test', 'gestion', '{}')`, [ADMIN])).rejects.toThrow(/plan no válido/);
      await expect(admin(`select public.admin_set_plan_config($1, 'a@x.test', 'control', '{"mcpCallsPerDay": 5}')`, [ADMIN])).rejects.toThrow(/límites no válidos/);
      await expect(admin(`select public.admin_set_plan_config($1, 'a@x.test', 'control', '[]')`, [ADMIN])).rejects.toThrow(/límites no válidos/);
      expect((await t.one<{ n: number }>(`select count(*)::int as n from public.plan_config`)).n).toBe(0);
      await expect(t.db.query(`insert into public.plan_config (plan_id, limits) values ('control', '{"x": 1}')`)).rejects.toThrow(/plan_config_limits_check/);
    });

    it("excepciones por usuario: alta, lectura sin nota en la auditoría y baja", async () => {
      // La migración 20261206160000 (U8b) exige el correo confirmado: la cuenta de prueba se confirma antes.
      await t.db.query(`update auth.users set email_confirmed_at = now() where id = $1`, [OUTSIDER]);
      const id = await admin(`select public.admin_set_user_override($1, 'a@x.test', $2, 'empresa', '{"seats": 7}', 'cortesía de prueba', now() + interval '30 days') as r`, [ADMIN, `${OUTSIDER}@example.test`]);
      expect(id).toEqual([{ r: OUTSIDER }]);
      expect((await t.one<{ plan: string }>(`select app_private.account_plan($1) as plan`, [OUTSIDER])).plan).toBe("empresa");
      const a = await audit("plan.override_set");
      expect(a.n).toBe(1);
      expect(a.meta).toMatchObject({ plan_override: "empresa", note_chars: 18 });
      expect(JSON.stringify(a.meta)).not.toContain("cortesía");
      expect((await admin(`select count(*)::int as n from public.admin_list_user_overrides(500) where user_id = $1`, [OUTSIDER]))[0]).toEqual({ n: 1 });
      await expect(admin(`select public.admin_set_user_override($1, 'a@x.test', 'nadie@example.test', 'control', '{}', null, null)`, [ADMIN])).rejects.toThrow(/usuario no encontrado/);
      await expect(admin(`select public.admin_set_user_override($1, 'a@x.test', $2, 'gestion', '{}', null, null)`, [ADMIN, `${OUTSIDER}@example.test`])).rejects.toThrow(/plan no válido/);
      expect((await admin(`select public.admin_delete_user_override($1, 'a@x.test', $2) as r`, [ADMIN, OUTSIDER]))[0]).toEqual({ r: true });
      expect((await t.one<{ plan: string }>(`select app_private.account_plan($1) as plan`, [OUTSIDER])).plan).toBe("free");
    });

    it("el interruptor de aplicación de límites se audita y cambia plan_limit", async () => {
      expect(await admin(`select public.admin_get_billing_enforcement() as r`)).toEqual([{ r: false }]);
      await expect(admin(`select public.admin_set_billing_enforcement($1, 'a@x.test', null)`, [ADMIN])).rejects.toThrow(/valor no válido/);
      await expect(admin(`select public.admin_set_billing_enforcement($1, 'a@x.test', true)`, [SUPPORT])).rejects.toThrow(/permission denied/);
      await admin(`select public.admin_set_billing_enforcement($1, 'a@x.test', true)`, [ADMIN]);
      expect((await t.one<{ v: string }>(`select app_private.plan_limit($1, 'entities') as v`, [OUTSIDER])).v).toBe(1);
      await admin(`select public.admin_set_billing_enforcement($1, 'a@x.test', false)`, [ADMIN]);
      expect((await t.one<{ v: string | null }>(`select app_private.plan_limit($1, 'entities') as v`, [OUTSIDER])).v).toBeNull();
      expect((await audit("plan.enforcement_set")).n).toBe(2);
    });
  });

  describe("privilegios de las funciones nuevas", () => {
    const NEW = [
      "app_private.valid_plan_limits", "app_private.plan_rank", "app_private.plan_default_limits", "app_private.limit_of",
      "app_private.account_entitlement", "app_private.account_plan", "app_private.account_limits", "app_private.plan_limit",
      "app_private.require_admin_user", "public.my_entitlements", "public.entity_entitlements", "public.admin_list_plan_config",
      "public.admin_set_plan_config", "public.admin_reset_plan_config", "public.admin_list_user_overrides", "public.admin_set_user_override",
      "public.admin_delete_user_override", "public.admin_get_billing_enforcement", "public.admin_set_billing_enforcement",
    ];
    it("solo my_entitlements y entity_entitlements los ejecuta el cliente; las admin_*, solo service_role; ninguna PUBLIC ni anon", async () => {
      const rows = (await t.db.query<{ fn: string; anon: boolean; auth: boolean; svc: boolean; pub: boolean; def: boolean; cfg: string[] | null }>(
        `select n.nspname || '.' || p.proname as fn,
                has_function_privilege('anon', p.oid, 'execute') as anon,
                has_function_privilege('authenticated', p.oid, 'execute') as auth,
                has_function_privilege('service_role', p.oid, 'execute') as svc,
                exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0 and a.privilege_type = 'EXECUTE') as pub,
                p.prosecdef as def, p.proconfig as cfg
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname || '.' || p.proname = any($1)`,
        [NEW],
      )).rows;
      expect(rows.map((r) => r.fn).sort()).toEqual([...NEW].sort());
      for (const r of rows) {
        expect(r.anon, `${r.fn} anon`).toBe(false);
        expect(r.pub, `${r.fn} PUBLIC`).toBe(false);
        expect(r.auth, `${r.fn} authenticated`).toBe(r.fn === "public.my_entitlements" || r.fn === "public.entity_entitlements");
        // service_role recibe EXECUTE por los privilegios por defecto de Supabase en public: las admin_* lo necesitan; las dos de cliente fallan sin auth.uid().
        if (r.fn.startsWith("public.admin_")) expect(r.svc, `${r.fn} service_role`).toBe(true);
        if (r.fn.startsWith("app_private.")) expect(r.svc, `${r.fn} service_role`).toBe(false);
        if (r.def) expect(r.cfg?.some((c) => c.startsWith("search_path=")), `${r.fn} search_path`).toBe(true);
      }
    });
  });

  describe("reversión", () => {
    it("deja plan_limit como el stub del dominio, quita todo lo de cobro y se puede volver a aplicar", async () => {
      const own = await createTestDb();
      await own.users(OWNER);
      // Los derechos de D3 (*_app_entitlements.sql: billing_config, account_plan) y las ofertas (*_offers.sql: valid_plan_limits,
      // user_plan_overrides) dependen del cobro: se revierten antes.
      await own.db.exec(readSql(path.join(rollbackDir, "20261207120000_app_entitlements.down.sql")));
      // Las ampliaciones de ofertas del 08/12 (*_offers_o3.sql crea tablas que apuntan a offers) se revierten antes que las ofertas.
      await own.db.exec(readSql(path.join(rollbackDir, "20261208153000_offers_o3.down.sql")));
      await own.db.exec(readSql(path.join(rollbackDir, "20261208120000_offers_suplidos_discounts.down.sql")));
      await own.db.exec(readSql(path.join(rollbackDir, "20261206110000_offers.down.sql")));
      await own.db.exec(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`)));
      const left = await own.one<{ tables: number; fns: number }>(
        `select (select count(*)::int from pg_tables where schemaname = 'public' and tablename in ('plan_config', 'user_plan_overrides', 'billing_config', 'billing_reconciliation_runs', 'billing_discrepancies')) as tables,
                (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname in ('public', 'app_private') and p.proname in ('account_plan', 'account_limits', 'account_entitlement', 'my_entitlements', 'entity_entitlements', 'plan_default_limits', 'valid_plan_limits', 'admin_set_plan_config')) as fns`,
      );
      expect(left).toEqual({ tables: 0, fns: 0 });
      await own.db.query(`insert into public.subscriptions (user_id, plan, status) values ($1, 'free', 'active')`, [OWNER]);
      expect((await own.one<{ v: string | null }>(`select app_private.plan_limit($1, 'entities') as v`, [OWNER])).v).toBeNull();
      await own.db.exec(readSql(migrationFiles().find((f) => f.includes(MIGRATION))!));
      expect((await own.one<{ n: number }>(`select count(*)::int as n from public.billing_config`)).n).toBe(1);
    }, 60_000);
  });
});
