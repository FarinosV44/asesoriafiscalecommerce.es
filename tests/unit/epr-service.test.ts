import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { DbError } from "@/server/db-errors";
import { deleteEprQuantity, eprExpectations, getEprSummary, listEprQuantities, saveEprQuantity, type EprDeps, type EprQuantityRow, type EprRepo, type QuantityKey } from "@/server/epr/service";
import { supabaseEprRepo, type SupabaseLike } from "@/server/epr/supabase-repo";
import { isAmbiguousQuantity, parseQuantity, parseSaveQuantity } from "@/server/epr/validate";
import type { EprRegistrationInput } from "@/rules/epr-summary";
import { profileOf } from "./status-fixtures";

// Control de tipos: la fábrica acepta el cliente real de Supabase (y no solo el doble de las pruebas).
export const _acceptsSessionClient = (c: SupabaseClient) => supabaseEprRepo(c);


const E1 = "11111111-1111-4111-8111-111111111111";
const E2 = "22222222-2222-4222-8222-222222222222";
const valid = { entityId: E1, country: "es", stream: "packaging", category: " paper ", year: 2026, period: "Q1", unit: "kg", quantity: "12,5" };

/** Repositorio en memoria con las mismas garantías que la base: clave única, solo lo visible y errores con código. */
class MemRepo implements EprRepo {
  rows: EprQuantityRow[] = [];
  registrations: EprRegistrationInput[] = [];
  entities = new Map<string, { country_of_establishment: string; compliance_profile: unknown }>();
  failWith: DbError | null = null;
  /** Simula la carrera: la primera búsqueda no ve la fila que otra petición da de alta justo antes del insert. */
  raceOnce: QuantityKey | null = null;
  calls: string[] = [];
  private seq = 0;

  private maybeFail() {
    if (this.failWith) throw this.failWith;
  }
  private same = (a: QuantityKey, r: EprQuantityRow) => a.entity_id === r.entity_id && a.country === r.country && a.stream === r.stream && a.category === r.category && a.year === r.year && a.period === r.period;

  async findQuantity(k: QuantityKey) {
    this.calls.push("find");
    this.maybeFail();
    if (this.raceOnce) {
      this.raceOnce = null;
      return null;
    }
    const r = this.rows.find((x) => this.same(k, x));
    return r ? { id: r.id } : null;
  }
  async insertQuantity(row: QuantityKey & { unit: string; quantity: number }) {
    this.calls.push("insert");
    this.maybeFail();
    if (this.rows.some((x) => this.same(row, x))) throw new DbError("23505", "duplicate key value violates unique constraint");
    const r = { id: `00000000-0000-4000-8000-${String(++this.seq).padStart(12, "0")}`, ...row } as unknown as EprQuantityRow;
    this.rows.push(r);
    return { id: r.id };
  }
  async updateQuantity(entityId: string, id: string, patch: { unit: string; quantity: number }) {
    this.calls.push("update");
    this.maybeFail();
    const r = this.rows.find((x) => x.id === id && x.entity_id === entityId);
    if (!r) return null;
    Object.assign(r, patch);
    return { id };
  }
  async deleteQuantity(entityId: string, id: string) {
    this.maybeFail();
    const n = this.rows.length;
    this.rows = this.rows.filter((x) => !(x.id === id && x.entity_id === entityId));
    return this.rows.length < n;
  }
  async listQuantities(entityId: string, filter?: { year?: number }) {
    this.maybeFail();
    return this.rows.filter((r) => r.entity_id === entityId && (!filter?.year || r.year === filter.year));
  }
  async listEprRegistrations() {
    this.maybeFail();
    return this.registrations;
  }
  async getEntityProfile(id: string) {
    this.maybeFail();
    return this.entities.get(id) ?? null;
  }
}

const mk = (today = "2026-12-05") => {
  const repo = new MemRepo();
  const logs: unknown[] = [];
  const deps: EprDeps = { repo, today: () => today, log: (e) => logs.push(e) };
  return { repo, deps, logs };
};

describe("epr/validate: cantidad", () => {
  it("acepta números y textos con coma o punto, hasta tres decimales", () => {
    expect(parseQuantity(12)).toBe(12);
    expect(parseQuantity("12,5")).toBe(12.5);
    expect(parseQuantity(" 0.125 ")).toBe(0.125);
    expect(parseQuantity("0")).toBe(0);
    expect(parseQuantity("1000000000")).toBe(1_000_000_000);
  });
  it("rechaza lo demás", () => {
    for (const bad of ["", "abc", "1e3", "1.2345", "-1", "1,000,5", "1 000", "1000000001", Number.NaN, Infinity, -0.5, 1.2345, null, undefined, {}, [], true, "0x10", "12 kg"]) expect(parseQuantity(bad), String(bad)).toBeNull();
  });
});

describe("epr/validate: F2, separadores ambiguos y precisión de números grandes", () => {
  it("un texto con un separador y exactamente tres cifras detrás (1,234 o 1.234) es ambiguo: no se adivina", () => {
    for (const s of ["1,234", "1.234", "12.500", "999,999", "1,000", "2.500"]) {
      expect(isAmbiguousQuantity(s), s).toBe(true);
      expect(parseQuantity(s), s).toBeNull();
      expect(parseSaveQuantity({ ...valid, quantity: s })).toEqual({ ok: false, fields: ["quantity"], detail: "ambiguous_separator" });
    }
  });
  it("lo que no es ambiguo sigue valiendo: uno o dos decimales, más de tres cifras antes, cero delante, números JSON", () => {
    for (const [s, n] of [["1,23", 1.23], ["1.2", 1.2], ["1234.567", 1234.567], ["0.500", 0.5], ["0,125", 0.125], ["33681466.549", 33681466.549], ["12", 12], ["1000", 1000]] as const) {
      expect(isAmbiguousQuantity(s), s).toBe(false);
      expect(parseQuantity(s), s).toBe(n);
    }
    expect(parseQuantity(1.234)).toBe(1.234);
    expect(parseQuantity(33681466.549)).toBe(33681466.549);
    expect(isAmbiguousQuantity(1.234)).toBe(false);
  });
  it("cualquier texto o número con hasta tres decimales entre 10 millones y mil millones es válido (sin falsos rechazos de coma flotante)", () => {
    for (const s of ["33681466.549", "68094059.107", "67774224.240", "999999999.999", "10000000.001", "123456789.123"]) expect(parseQuantity(s), s).toBe(Number(s));
    for (let i = 0; i < 2000; i++) {
      const n = Math.floor(Math.random() * 989_000_000) + 10_000_000;
      const s = `${n}.${String(Math.floor(Math.random() * 1000)).padStart(3, "0")}`;
      expect(parseQuantity(s), s).toBe(Number(s));
      expect(parseQuantity(Number(s)), s).toBe(Number(s));
    }
    expect(parseQuantity(0.1 + 0.2)).toBeNull(); // un número con ruido de coma flotante sí se rechaza
  });
  it("el servicio devuelve invalid con el detalle para que la pantalla pregunte, sin tocar el repositorio", async () => {
    const { repo, deps } = mk();
    const r = await saveEprQuantity(deps, { ...valid, quantity: "1.234" });
    expect(r).toEqual({ ok: false, error: "invalid", fields: ["quantity"], detail: "ambiguous_separator" });
    expect(repo.rows).toEqual([]);
    expect(await saveEprQuantity(deps, { ...valid, quantity: "abc" })).toEqual({ ok: false, error: "invalid", fields: ["quantity"] });
  });
});

describe("epr/validate: entrada de alta", () => {
  it("normaliza país, categoría y cantidad", () => {
    const r = parseSaveQuantity(valid);
    expect(r).toEqual({ ok: true, value: { entityId: E1, country: "ES", stream: "packaging", category: "paper", year: 2026, period: "Q1", unit: "kg", quantity: 12.5 } });
    expect(parseSaveQuantity({ ...valid, country: "el" })).toMatchObject({ ok: true, value: { country: "GR" } });
  });

  it("rechaza cada campo mal formado y nombra solo el campo, no el valor", () => {
    const cases: [Record<string, unknown>, string][] = [
      [{ entityId: "no-uuid" }, "entityId"],
      [{ country: "ESP" }, "country"],
      [{ country: "EU" }, "country"],
      [{ country: "1S" }, "country"],
      [{ stream: "plastics" }, "stream"],
      [{ category: "Papel" }, "category"],
      [{ category: "" }, "category"],
      [{ category: "x".repeat(41) }, "category"],
      [{ category: "<script>" }, "category"],
      [{ year: 2020 }, "year"],
      [{ year: 2026.5 }, "year"],
      [{ year: "2026" }, "year"],
      [{ period: "Q5" }, "period"],
      [{ unit: "tonnes" }, "unit"],
      [{ quantity: "-1" }, "quantity"],
      [{ quantity: "abc" }, "quantity"],
      [{ unit: "units", stream: "weee", quantity: "1,5" }, "quantity"],
      [{ unit: "units" }, "unit"], // el envase va siempre en kilos
    ];
    for (const [patch, field] of cases) {
      const r = parseSaveQuantity({ ...valid, ...patch });
      expect(r.ok, JSON.stringify(patch)).toBe(false);
      if (!r.ok) {
        expect(r.fields, JSON.stringify(patch)).toContain(field);
        expect(JSON.stringify(r)).not.toMatch(/Papel|<script>|plastics|no-uuid/);
      }
    }
  });

  it("rechaza campos desconocidos, entradas que no son objetos y un entityId inventado en otro campo", () => {
    expect(parseSaveQuantity({ ...valid, created_by: E2 }).ok).toBe(false);
    expect(parseSaveQuantity({ ...valid, id: E2 }).ok).toBe(false);
    for (const raw of [null, undefined, "x", 5, []]) expect(parseSaveQuantity(raw).ok).toBe(false);
  });
});

describe("epr/service: saveEprQuantity", () => {
  it("da de alta y devuelve el id; repetir con los mismos datos es idempotente", async () => {
    const { repo, deps } = mk();
    const a = await saveEprQuantity(deps, valid);
    expect(a).toMatchObject({ ok: true, data: { created: true } });
    const b = await saveEprQuantity(deps, valid);
    expect(b).toMatchObject({ ok: true, data: { created: false } });
    expect(a.ok && b.ok && a.data.id === b.data.id).toBe(true);
    expect(repo.rows).toHaveLength(1);
    expect(repo.rows[0]).toMatchObject({ country: "ES", category: "paper", quantity: 12.5, unit: "kg" });
  });

  it("repetir con otra cantidad actualiza la misma fila", async () => {
    const { repo, deps } = mk();
    await saveEprQuantity(deps, valid);
    await saveEprQuantity(deps, { ...valid, quantity: 20 });
    expect(repo.rows).toHaveLength(1);
    expect(repo.rows[0].quantity).toBe(20);
  });

  it("una carrera entre dos reintentos (la clave aparece entre la búsqueda y el alta) acaba en una sola fila actualizada", async () => {
    const { repo, deps } = mk();
    await saveEprQuantity(deps, valid); // la fila «ganadora» ya existe
    repo.raceOnce = { entity_id: E1 } as QuantityKey;
    const r = await saveEprQuantity(deps, { ...valid, quantity: 99 });
    expect(r).toMatchObject({ ok: true, data: { created: false } });
    expect(repo.rows).toHaveLength(1);
    expect(repo.rows[0].quantity).toBe(99);
    expect(repo.calls.filter((c) => c === "insert")).toHaveLength(2); // el segundo alta chocó con la clave única
  });

  it("entrada no válida: invalid con los campos y sin tocar el repositorio", async () => {
    const { repo, deps } = mk();
    const r = await saveEprQuantity(deps, { ...valid, quantity: "x", period: "Q9" });
    expect(r).toEqual({ ok: false, error: "invalid", fields: expect.arrayContaining(["quantity", "period"]) });
    expect(repo.calls).toEqual([]);
  });

  it("errores de la base: denegado, tope, solape, no válido y caída, sin filtrar el mensaje original", async () => {
    const cases: [DbError, string, string | undefined][] = [
      [new DbError("42501", 'new row violates row-level security policy for table "epr_quantities"'), "forbidden", undefined],
      [new DbError("P0001", "hard_limit:epr_quantities"), "limit", "epr_quantities"],
      [new DbError("P0001", "epr_period_overlap"), "conflict", "period_overlap"],
      [new DbError("23514", 'violates check constraint "epr_q_units_integer"'), "invalid", undefined],
      [new DbError("08006", "connection to 10.0.0.5 failed for user secret"), "unavailable", undefined],
      [new DbError(undefined, "fetch failed"), "unavailable", undefined],
    ];
    for (const [err, error, detail] of cases) {
      const { repo, deps, logs } = mk();
      repo.failWith = err;
      const r = await saveEprQuantity(deps, valid);
      expect(r, err.message).toMatchObject({ ok: false, error });
      if (detail) expect((r as { detail?: string }).detail).toBe(detail);
      expect(JSON.stringify(r)).not.toMatch(/row-level|constraint|10\.0\.0\.5|secret|fetch failed/);
      expect(JSON.stringify(logs)).not.toMatch(/row-level|constraint|10\.0\.0\.5|secret|fetch failed|paper|ES|12/);
      expect(logs).toEqual([{ op: "epr.save", error, ...(err.code ? { code: err.code } : {}) }]);
    }
  });

  it("un cambio sin fila visible (otra empresa, sin permiso) es not_found", async () => {
    const { repo, deps } = mk();
    await saveEprQuantity(deps, valid);
    repo.updateQuantity = async () => null; // la RLS no deja ver ni cambiar la fila
    expect(await saveEprQuantity(deps, valid)).toEqual({ ok: false, error: "not_found" });
  });
});

describe("epr/service: deleteEprQuantity y listEprQuantities", () => {
  it("borra una vez; repetirlo devuelve deleted: false sin error", async () => {
    const { repo, deps } = mk();
    const saved = await saveEprQuantity(deps, valid);
    const id = saved.ok ? saved.data.id : "";
    expect(await deleteEprQuantity(deps, { entityId: E1, id })).toEqual({ ok: true, data: { deleted: true } });
    expect(await deleteEprQuantity(deps, { entityId: E1, id })).toEqual({ ok: true, data: { deleted: false } });
    expect(repo.rows).toEqual([]);
  });

  it("no borra la fila de otra empresa aunque se conozca su id (IDOR)", async () => {
    const { repo, deps } = mk();
    const saved = await saveEprQuantity(deps, valid);
    const id = saved.ok ? saved.data.id : "";
    expect(await deleteEprQuantity(deps, { entityId: E2, id })).toEqual({ ok: true, data: { deleted: false } });
    expect(repo.rows).toHaveLength(1);
  });

  it("valida ids y campos extra", async () => {
    const { deps } = mk();
    expect(await deleteEprQuantity(deps, { entityId: "x", id: "y" })).toMatchObject({ ok: false, error: "invalid", fields: expect.arrayContaining(["entityId", "id"]) });
    expect(await deleteEprQuantity(deps, { entityId: E1, id: E2, extra: 1 })).toMatchObject({ ok: false, error: "invalid" });
  });

  it("lista por empresa y año", async () => {
    const { deps } = mk();
    await saveEprQuantity(deps, valid);
    await saveEprQuantity(deps, { ...valid, year: 2025 });
    await saveEprQuantity(deps, { ...valid, entityId: E2 });
    const all = await listEprQuantities(deps, { entityId: E1 });
    expect(all.ok && all.data.map((r) => r.year).sort()).toEqual([2025, 2026]);
    const y = await listEprQuantities(deps, { entityId: E1, year: 2025 });
    expect(y.ok && y.data).toHaveLength(1);
    expect(await listEprQuantities(deps, { entityId: "x" })).toMatchObject({ ok: false, error: "invalid" });
  });
});

describe("epr/service: getEprSummary", () => {
  const profileDe = { country_of_establishment: "DE", compliance_profile: profileOf({ markets: ["ES", "FR"], products: ["general", "electronics"] }) };

  it("sin empresa visible: not_found", async () => {
    const { deps } = mk();
    expect(await getEprSummary(deps, { entityId: E1 })).toEqual({ ok: false, error: "not_found" });
  });

  it("usa el reloj inyectado y los requisitos EPR que calcula status.ts, con el registro y las cantidades de la empresa", async () => {
    const { repo, deps } = mk("2027-03-01");
    repo.entities.set(E1, profileDe);
    repo.registrations = [{ id: "r1", country: "ES", kind: "epr", stream: "packaging", status: "granted", valid_until: null }];
    await saveEprQuantity(deps, { ...valid, period: "Y", year: 2026 });
    const r = await getEprSummary(deps, { entityId: E1, lang: "es" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.profileComplete).toBe(true);
    expect(r.data.summary.today).toBe("2027-03-01");
    expect(r.data.summary.years).toEqual([2026, 2027]);
    expect(r.data.summary.reviewStatus).toBe("pending");
    const es = r.data.summary.rows.find((x) => x.country === "ES" && x.stream === "packaging")!;
    expect(es.registration.state).toBe("granted");
    expect(es.periods.find((p) => p.year === 2026)!.state).toBe("recorded");
    // Un vendedor alemán con electrónica en ES/FR: RAEE identificado por status.ts, sin registro.
    expect(r.data.summary.rows.some((x) => x.stream === "weee" && x.expected && x.registration.state === "missing")).toBe(true);
  });

  it("perfil incompleto: resumen sin requisitos y profileComplete false", async () => {
    const { repo, deps } = mk();
    repo.entities.set(E1, { country_of_establishment: "DE", compliance_profile: {} });
    const r = await getEprSummary(deps, { entityId: E1 });
    expect(r).toMatchObject({ ok: true, data: { profileComplete: false } });
    expect(eprExpectations({ country_of_establishment: "DE", compliance_profile: {} })).toBeNull();
  });

  it("valida la entrada: años fuera de rango, periodicidad y campos extra", async () => {
    const { repo, deps } = mk();
    repo.entities.set(E1, profileDe);
    expect(await getEprSummary(deps, { entityId: E1, years: [1999] })).toMatchObject({ ok: false, error: "invalid" });
    expect(await getEprSummary(deps, { entityId: E1, periodicity: { "ES|packaging": "weekly" } })).toMatchObject({ ok: false, error: "invalid" });
    expect(await getEprSummary(deps, { entityId: E1, periodicity: { "es|packaging": "monthly" } })).toMatchObject({ ok: false, error: "invalid" });
    expect(await getEprSummary(deps, { entityId: E1, lang: "fr" })).toMatchObject({ ok: false, error: "invalid" });
    expect(await getEprSummary(deps, { entityId: E1, today: "2020-01-01" })).toMatchObject({ ok: false, error: "invalid" });
  });

  it("una fecha de hoy inválida del reloj inyectado no tumba el servidor con un error sin clasificar", async () => {
    const { repo, deps } = mk("no-es-fecha");
    repo.entities.set(E1, profileDe);
    const r = await getEprSummary(deps, { entityId: E1 });
    expect(r).toMatchObject({ ok: false });
  });

  it("los requisitos de «revisión» no se convierten en registro que falta", () => {
    const e = eprExpectations(profileDe)!;
    expect(e.every((x) => x.level === "identified" || x.level === "possible")).toBe(true);
  });
});

/** Doble del constructor de consultas de Supabase: registra las llamadas y devuelve lo que se le diga. */
function stubClient(responses: Record<string, unknown[]>) {
  const calls: string[] = [];
  const builder = (table: string, op: string, filters: [string, unknown][] = []): Record<string, unknown> => {
    const b: Record<string, unknown> = {
      eq: (c: string, v: unknown) => builder(table, op, [...filters, [c, v]]),
      order: () => b,
      range: (a: number, z: number) => {
        calls.push(`${table}.${op}.range(${a},${z})`);
        return b;
      },
      select: () => b,
      maybeSingle: () => Promise.resolve({ data: (responses[`${table}.${op}`] ?? [])[0] ?? null, error: null }),
      single: () => Promise.resolve({ data: (responses[`${table}.${op}`] ?? [])[0] ?? null, error: null }),
      then: (ok: (v: unknown) => unknown) => {
        calls.push(`${table}.${op}${filters.map(([c, v]) => `[${c}=${String(v)}]`).join("")}`);
        return Promise.resolve({ data: responses[`${table}.${op}`] ?? [], error: null }).then(ok);
      },
    };
    return b;
  };
  const client = { from: (table: string) => ({ select: () => builder(table, "select"), insert: () => builder(table, "insert"), update: () => builder(table, "update"), delete: () => builder(table, "delete") }) };
  return { client: client as unknown as SupabaseLike, calls };
}

describe("epr/supabase-repo", () => {
  it("lista las cantidades por páginas de 1.000 y convierte numeric a número", async () => {
    const page = Array.from({ length: 1000 }, (_, i) => ({ id: String(i), entity_id: E1, country: "ES", stream: "packaging", category: "paper", year: 2026, period: "Y", unit: "kg", quantity: "1.500" }));
    const { client, calls } = stubClient({ "epr_quantities.select": page });
    const rows = await supabaseEprRepo(client).listQuantities(E1);
    expect(rows).toHaveLength(5000); // el doble devuelve siempre la misma página llena: se detiene en el tope duro
    expect(rows[0].quantity).toBe(1.5);
    expect(calls.filter((c) => c.includes("range"))).toEqual(["epr_quantities.select.range(0,999)", "epr_quantities.select.range(1000,1999)", "epr_quantities.select.range(2000,2999)", "epr_quantities.select.range(3000,3999)", "epr_quantities.select.range(4000,4999)"]);
  });

  it("filtra siempre por empresa y por id en cambios y borrados (no confía solo en la RLS)", async () => {
    const { client, calls } = stubClient({ "epr_quantities.update": [{ id: "a" }], "epr_quantities.delete": [] });
    const repo = supabaseEprRepo(client);
    expect(await repo.updateQuantity(E1, "a", { unit: "kg", quantity: 1 })).toEqual({ id: "a" });
    expect(await repo.deleteQuantity(E1, "a")).toBe(false);
    expect(calls).toContain(`epr_quantities.update[entity_id=${E1}][id=a]`);
    expect(calls).toContain(`epr_quantities.delete[entity_id=${E1}][id=a]`);
  });

  it("un error de PostgREST se lanza como DbError con su código", async () => {
    const client = {
      from: () => ({ insert: () => ({ select: () => ({ single: () => Promise.resolve({ data: null, error: { code: "42501", message: "rls" } }) }) }) }),
    } as unknown as SupabaseLike;
    await expect(supabaseEprRepo(client).insertQuantity({ entity_id: E1, country: "ES", stream: "packaging", category: "paper", year: 2026, period: "Y", unit: "kg", quantity: 1 })).rejects.toMatchObject({ code: "42501" });
  });
});
