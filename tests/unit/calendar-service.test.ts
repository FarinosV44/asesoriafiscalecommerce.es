import { describe, expect, it, vi } from "vitest";
import { DbError } from "@/server/db-errors";
import { CALENDAR_VERSION } from "@/rules/calendar";
import { addCustomDeadline, deleteCustomDeadline, normalizeTitle, revokeFeed, rotateFeed, saveReminderPrefs, setCustomDone, setDeadlineMark, type CalendarDeps, type CalendarRepo } from "@/server/calendar/service";
import { hashFeedToken } from "@/server/calendar/feed-token";

const E = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const U = "uuuuuuuu-0000-4000-8000-000000000001".replace(/u/g, "a");
const CID = "cccccccc-cccc-4ccc-8ccc-000000000001";

const bundle = (over: Record<string, unknown> = {}) => ({
  entity: { id: E, legal_name: "Acme GmbH", country_of_establishment: "DE", intra_eu_operations: true, intrastat_obliged: false, created_at: "2026-12-01T10:00:00Z" },
  registrations: [
    { id: "bbbbbbbb-bbbb-4bbb-8bbb-000000000001", country: "ES", kind: "oss_union", stream: null, status: "granted", granted_on: "2026-01-01", valid_until: null, representative: "none" },
    { id: "bbbbbbbb-bbbb-4bbb-8bbb-000000000002", country: "ES", kind: "vat", stream: null, status: "granted", granted_on: "2026-01-01", valid_until: null, representative: "none" },
  ],
  marks: [],
  custom: [],
  ...over,
});

function fake(over: Partial<CalendarRepo> = {}) {
  const calls: Array<[string, ...unknown[]]> = [];
  const rec = <T,>(name: string, ret: T) => async (...a: unknown[]) => {
    calls.push([name, ...a]);
    return ret;
  };
  const repo: CalendarRepo = {
    loadBundle: rec("loadBundle", bundle()),
    deleteMark: rec("deleteMark", true),
    insertMark: rec("insertMark", undefined),
    insertCustom: rec("insertCustom", { id: CID }),
    setCustomDone: rec("setCustomDone", true),
    deleteCustom: rec("deleteCustom", true),
    savePrefs: rec("savePrefs", undefined),
    setFeedHash: rec("setFeedHash", undefined),
    deleteFeed: rec("deleteFeed", true),
    ...over,
  } as CalendarRepo;
  const deps: CalendarDeps = { repo, today: () => "2027-01-10", now: () => new Date("2027-01-10T09:00:00Z"), canRemind: vi.fn(async () => true), newToken: () => "T".repeat(43), log: vi.fn() };
  return { deps, calls, repo };
}
const names = (calls: Array<[string, ...unknown[]]>) => calls.map((c) => c[0]);

describe("setDeadlineMark", () => {
  it("marca un plazo del calendario: borra la marca previa y escribe la nueva con la versión del calendario", async () => {
    const f = fake();
    const r = await setDeadlineMark(f.deps, { entityId: E, key: "oss-2026-4", state: "filed" });
    expect(r).toEqual({ ok: true, data: { state: "filed" } });
    expect(f.calls.filter((c) => c[0] !== "loadBundle")).toEqual([["deleteMark", E, "oss-2026-4"], ["insertMark", E, "oss-2026-4", "filed", CALENDAR_VERSION]]);
  });
  it("«open» solo borra la marca (deshacer)", async () => {
    const f = fake();
    expect(await setDeadlineMark(f.deps, { entityId: E, key: "oss-2026-4", state: "open" })).toEqual({ ok: true, data: { state: "open" } });
    expect(names(f.calls)).toEqual(["loadBundle", "deleteMark"]);
  });
  it("cambiar de «presentado» a «no aplica» es borrar y volver a escribir (no hay UPDATE para el cliente)", async () => {
    const f = fake();
    await setDeadlineMark(f.deps, { entityId: E, key: "oss-2026-4", state: "not_applicable" });
    expect(f.calls.at(-1)).toEqual(["insertMark", E, "oss-2026-4", "not_applicable", CALENDAR_VERSION]);
  });
  it("rechaza una clave que no es de este calendario (formato, o un plazo que no existe para la empresa) sin escribir", async () => {
    for (const key of ["oss-2026-9", "xx-2026-1", "oss-2026-4; drop table", "../etc", "", "intrastat-2026-12", "ioss-2026-1"]) {
      const f = fake();
      const r = await setDeadlineMark(f.deps, { entityId: E, key, state: "filed" });
      expect(r, key).toMatchObject({ ok: false, error: "invalid", fields: ["key"] });
      expect(names(f.calls).filter((n) => n !== "loadBundle"), key).toEqual([]);
    }
  });
  it("rechaza un estado desconocido y un entityId o clave que no son texto", async () => {
    const f = fake();
    expect(await setDeadlineMark(f.deps, { entityId: E, key: "oss-2026-4", state: "paid" as never })).toMatchObject({ ok: false, error: "invalid", fields: ["state"] });
    expect(await setDeadlineMark(f.deps, { entityId: E, key: 5 as never, state: "filed" })).toMatchObject({ ok: false, error: "invalid" });
    expect(names(f.calls)).toEqual([]);
  });
  it("un paquete corrupto en la base de datos no se pinta ni se usa: no_encontrado, sin escribir", async () => {
    const f = fake({ loadBundle: async () => ({ entity: null }) });
    expect(await setDeadlineMark(f.deps, { entityId: E, key: "oss-2026-4", state: "filed" })).toMatchObject({ ok: false, error: "not_found" });
  });
  it("un error de la RLS (42501) es «forbidden» y no se registra su mensaje", async () => {
    const f = fake({ deleteMark: async () => { throw new DbError("42501", "new row violates row-level security policy for table \"deadline_marks\" (secreto)"); } });
    const r = await setDeadlineMark(f.deps, { entityId: E, key: "oss-2026-4", state: "filed" });
    expect(r).toEqual({ ok: false, error: "forbidden" });
    expect(JSON.stringify((f.deps.log as ReturnType<typeof vi.fn>).mock.calls)).not.toContain("secreto");
  });
  it("el tope duro de marcas (P0001 hard_limit) es «limit»", async () => {
    const f = fake({ insertMark: async () => { throw new DbError("P0001", "hard_limit:deadline_marks"); } });
    expect(await setDeadlineMark(f.deps, { entityId: E, key: "oss-2026-4", state: "filed" })).toMatchObject({ ok: false, error: "limit" });
  });
});

describe("marcas puestas por el personal de ECC", () => {
  const staffBundle = () => bundle({ marks: [{ deadline_key: "oss-2026-4", state: "filed" }] });
  it("deshacer una marca que la sesión no puede borrar dice la verdad (forbidden/staff_mark) y no finge que está abierta ni escribe encima", async () => {
    const f = fake({ loadBundle: async () => staffBundle(), deleteMark: async () => false });
    const r = await setDeadlineMark(f.deps, { entityId: E, key: "oss-2026-4", state: "open" });
    expect(r).toMatchObject({ ok: false, error: "forbidden", detail: "staff_mark" });
  });
  it("cambiar esa marca tampoco escribe una nueva encima", async () => {
    const calls: string[] = [];
    const f = fake({ loadBundle: async () => staffBundle(), deleteMark: async () => false, insertMark: async () => void calls.push("insert") });
    expect(await setDeadlineMark(f.deps, { entityId: E, key: "oss-2026-4", state: "not_applicable" })).toMatchObject({ ok: false, error: "forbidden", detail: "staff_mark" });
    expect(calls).toEqual([]);
  });
  it("una marca propia sí se deshace; sin marca previa, deshacer no es un error", async () => {
    expect(await setDeadlineMark(fake({ loadBundle: async () => staffBundle() }).deps, { entityId: E, key: "oss-2026-4", state: "open" })).toEqual({ ok: true, data: { state: "open" } });
    expect(await setDeadlineMark(fake({ deleteMark: async () => false }).deps, { entityId: E, key: "oss-2026-4", state: "open" })).toEqual({ ok: true, data: { state: "open" } });
  });
});

describe("normalizeTitle", () => {
  it("quita controles, invisibles y marcas de dirección y junta espacios (igual que lo que la base admite)", () => {
    expect(normalizeTitle("  Pagar\u202E  la\u200B tasa\t\n ")).toBe("Pagar la tasa");
    expect(normalizeTitle("a\u2028b\u2067c\uFEFFd")).toBe("a bc d");
    expect(normalizeTitle("\u00a0\u3000x\u3000")).toBe("x");
    expect(normalizeTitle("می\u200cخواهم")).toBe("می\u200cخواهم"); // ZWNJ se conserva
  });
});

describe("addCustomDeadline", () => {
  it("recorta el título, junta los espacios y los saltos de línea, y guarda país en mayúsculas o null", async () => {
    const f = fake();
    const r = await addCustomDeadline(f.deps, { entityId: E, title: "  Renovar \n  poder\t de   representación ", dueOn: "2027-03-01", country: "DE" });
    expect(r).toEqual({ ok: true, data: { id: CID } });
    expect(f.calls[0]).toEqual(["insertCustom", E, { title: "Renovar poder de representación", due_on: "2027-03-01", country: "DE" }]);
    const g = fake();
    await addCustomDeadline(g.deps, { entityId: E, title: "x", dueOn: "2027-03-01", country: "" });
    expect(g.calls[0][2]).toMatchObject({ country: null });
  });
  it("el título recortado debe tener de 1 a 120 caracteres", async () => {
    for (const title of ["", "   ", "\n\t", "x".repeat(121), `  ${"x".repeat(121)}  `]) {
      const f = fake();
      expect(await addCustomDeadline(f.deps, { entityId: E, title, dueOn: "2027-03-01", country: null }), JSON.stringify(title).slice(0, 20)).toMatchObject({ ok: false, error: "invalid", fields: ["title"] });
      expect(f.calls).toEqual([]);
    }
    const ok = fake();
    expect(await addCustomDeadline(ok.deps, { entityId: E, title: `  ${"x".repeat(120)}  `, dueOn: "2027-03-01", country: null })).toMatchObject({ ok: true });
    expect((ok.calls[0][2] as { title: string }).title).toHaveLength(120);
  });
  it("quita los caracteres de control del título", async () => {
    const f = fake();
    await addCustomDeadline(f.deps, { entityId: E, title: "a\u0000b\u0007c", dueOn: "2027-03-01", country: null });
    expect((f.calls[0][2] as { title: string }).title).toBe("abc");
  });
  it("fecha: formato AAAA-MM-DD real y entre 2020 y 2100; país: de la lista", async () => {
    for (const dueOn of ["2027-02-30", "01/03/2027", "2027-3-1", "", "2019-12-31", "2101-01-01", "mañana"]) {
      const f = fake();
      expect(await addCustomDeadline(f.deps, { entityId: E, title: "x", dueOn, country: null }), dueOn).toMatchObject({ ok: false, error: "invalid", fields: ["dueOn"] });
      expect(f.calls).toEqual([]);
    }
    for (const country of ["XX1", "es", "Spain", "ZZ"]) {
      const f = fake();
      expect(await addCustomDeadline(f.deps, { entityId: E, title: "x", dueOn: "2027-03-01", country }), country).toMatchObject({ ok: false, error: "invalid", fields: ["country"] });
    }
  });
  it("no acepta campos de más ni tipos que no son texto", async () => {
    const f = fake();
    expect(await addCustomDeadline(f.deps, { entityId: E, title: 3 as never, dueOn: "2027-03-01", country: null })).toMatchObject({ ok: false, error: "invalid" });
    expect(await addCustomDeadline(f.deps, { entityId: E, title: "x", dueOn: null as never, country: null })).toMatchObject({ ok: false, error: "invalid" });
  });
  it("el tope de 200 plazos propios por empresa es «limit»", async () => {
    const f = fake({ insertCustom: async () => { throw new DbError("P0001", "hard_limit:custom_deadlines"); } });
    expect(await addCustomDeadline(f.deps, { entityId: E, title: "x", dueOn: "2027-03-01", country: null })).toMatchObject({ ok: false, error: "limit" });
  });
  it("un viewer (RLS 42501) recibe «forbidden»", async () => {
    const f = fake({ insertCustom: async () => { throw new DbError("42501", "x"); } });
    expect(await addCustomDeadline(f.deps, { entityId: E, title: "x", dueOn: "2027-03-01", country: null })).toEqual({ ok: false, error: "forbidden" });
  });
});

describe("setCustomDone y deleteCustomDeadline", () => {
  it("hecho escribe la hora actual; reabrir escribe null", async () => {
    const f = fake();
    expect(await setCustomDone(f.deps, { entityId: E, id: CID, done: true })).toEqual({ ok: true, data: { done: true } });
    expect(f.calls[0]).toEqual(["setCustomDone", E, CID, "2027-01-10T09:00:00.000Z"]);
    const g = fake();
    await setCustomDone(g.deps, { entityId: E, id: CID, done: false });
    expect(g.calls[0]).toEqual(["setCustomDone", E, CID, null]);
  });
  it("un id que no es uuid o una fila que no se ve es inválido o no_encontrado (sin distinguir «ajena» de «inexistente»)", async () => {
    const f = fake();
    expect(await setCustomDone(f.deps, { entityId: E, id: "no-uuid", done: true })).toMatchObject({ ok: false, error: "invalid" });
    expect(f.calls).toEqual([]);
    const g = fake({ setCustomDone: async () => false, deleteCustom: async () => false });
    expect(await setCustomDone(g.deps, { entityId: E, id: CID, done: true })).toMatchObject({ ok: false, error: "not_found" });
    expect(await deleteCustomDeadline(g.deps, { entityId: E, id: CID })).toMatchObject({ ok: false, error: "not_found" });
  });
  it("borrar llama al repositorio con empresa e id", async () => {
    const f = fake();
    expect(await deleteCustomDeadline(f.deps, { entityId: E, id: CID })).toEqual({ ok: true, data: { deleted: true } });
    expect(f.calls[0]).toEqual(["deleteCustom", E, CID]);
  });
});

describe("saveReminderPrefs", () => {
  const ok = { entityId: E, userId: U, topics: ["oss", "349"], days: 7, lang: "es" as const };
  it("guarda los temas elegidos con días e idioma, tras comprobar el plan", async () => {
    const f = fake();
    expect(await saveReminderPrefs(f.deps, ok)).toEqual({ ok: true, data: { topics: ["349", "oss"] } });
    expect(f.deps.canRemind).toHaveBeenCalledWith(E);
    expect(f.calls[0]).toEqual(["savePrefs", E, U, { topics: ["349", "oss"], days: 7, lang: "es" }]);
  });
  it("sin el derecho del plan (avisos_correo) no escribe nada: «forbidden» con detalle «plan»", async () => {
    const f = fake();
    (f.deps.canRemind as ReturnType<typeof vi.fn>).mockResolvedValue(false);
    expect(await saveReminderPrefs(f.deps, ok)).toEqual({ ok: false, error: "forbidden", detail: "plan" });
    expect(f.calls).toEqual([]);
  });
  it("desactivar (sin temas) está permitido aunque el plan ya no lo incluya, y no consulta el plan", async () => {
    const f = fake();
    (f.deps.canRemind as ReturnType<typeof vi.fn>).mockResolvedValue(false);
    expect(await saveReminderPrefs(f.deps, { ...ok, topics: [] })).toEqual({ ok: true, data: { topics: [] } });
    expect(f.deps.canRemind).not.toHaveBeenCalled();
    expect(f.calls[0]).toEqual(["savePrefs", E, U, { topics: [], days: 7, lang: "es" }]);
  });
  it("valida temas, días e idioma", async () => {
    for (const [over, field] of [[{ topics: ["oss", "document_expiry"] }, "topics"], [{ topics: "oss" }, "topics"], [{ days: 5 }, "days"], [{ days: "7" }, "days"], [{ lang: "fr" }, "lang"]] as const) {
      const f = fake();
      expect(await saveReminderPrefs(f.deps, { ...ok, ...over } as never), JSON.stringify(over)).toMatchObject({ ok: false, error: "invalid", fields: [field] });
      expect(f.calls).toEqual([]);
    }
  });
  it("quita los temas repetidos", async () => {
    const f = fake();
    expect(await saveReminderPrefs(f.deps, { ...ok, topics: ["oss", "oss", "custom"] })).toEqual({ ok: true, data: { topics: ["custom", "oss"] } });
  });
});

describe("enlace .ics", () => {
  it("crear o sustituir guarda solo el resumen del secreto y devuelve el secreto una vez", async () => {
    const f = fake();
    const r = await rotateFeed(f.deps, { entityId: E, userId: U });
    expect(r).toEqual({ ok: true, data: { token: "T".repeat(43) } });
    expect(f.calls[0]).toEqual(["setFeedHash", E, U, hashFeedToken("T".repeat(43))]);
    expect(JSON.stringify(f.calls)).not.toContain("T".repeat(43));
  });
  it("un error de base de datos no devuelve el secreto", async () => {
    const f = fake({ setFeedHash: async () => { throw new DbError("42501", "x"); } });
    expect(await rotateFeed(f.deps, { entityId: E, userId: U })).toEqual({ ok: false, error: "forbidden" });
  });
  it("desactivar borra la fila (idempotente: repetir no es un error)", async () => {
    const f = fake({ deleteFeed: async () => false });
    expect(await revokeFeed(f.deps, { entityId: E, userId: U })).toEqual({ ok: true, data: { revoked: false } });
    const g = fake();
    expect(await revokeFeed(g.deps, { entityId: E, userId: U })).toEqual({ ok: true, data: { revoked: true } });
    expect(g.calls[0]).toEqual(["deleteFeed", E, U]);
  });
});
