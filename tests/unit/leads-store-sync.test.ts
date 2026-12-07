/**
 * Almacén de solicitudes web (D-087), endurecimiento tras la revisión de seguridad:
 *  M1  una solicitud borrada de la tabla no resucita: la copia de disco que Supabase confirmó (`dbSyncedAt`) no se vuelve a subir, no se
 *      muestra ni se actualiza; `eraseLead` borra las dos copias.
 *  L1  una copia de disco solo se sirve, actualiza o borra bajo su propio nombre (la referencia del contenido debe coincidir).
 *  L2  la copia a la tabla valida cada fichero y sube fila a fila: uno malo no bloquea al resto.
 *  L6  `ignoreDuplicates` nunca sobrescribe la fila que ya está en la tabla.
 */
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "./helpers/fake-supabase";

vi.mock("server-only", () => ({}));
const h: { db: FakeDb | null } = { db: null };
vi.mock("@/lib/supabase/server", () => ({ createServiceClient: () => h.db }));

const root = mkdtempSync(path.join(tmpdir(), "ecc-leads-sync-"));
let dir = root;
afterAll(() => rmSync(root, { recursive: true, force: true }));

const store = await import("@/lib/leads/store");
type StoredLead = import("@/lib/leads/store").StoredLead;

const NOW = Date.parse("2026-12-07T12:00:00.000Z");
let seq = 0;
const lead = (over: Partial<StoredLead> = {}): StoredLead => {
  seq += 1;
  return {
    funnel: "quick",
    locale: "es",
    name: "Marta Pérez Ruiz",
    email: "marta.perez@example.test",
    markets: [],
    channels: [],
    services: [],
    urgent: false,
    sourcePage: "/",
    privacy: true,
    marketing: false,
    reference: `ECC-20261207-${(0xa00 + seq).toString(16).toUpperCase().padStart(6, "0")}`,
    receivedAt: new Date(NOW - seq * 1000).toISOString(),
    status: "nuevo",
    notification: { team: "pendiente", client: "pendiente" },
    ...over,
  } as StoredLead;
};
const file = (ref: string) => path.join(dir, `${ref}.json`);
const onDisk = (ref: string) => existsSync(file(ref));
const readDisk = (ref: string) => JSON.parse(readFileSync(file(ref), "utf8")) as StoredLead;
const putDisk = (l: StoredLead, name = l.reference) => writeFileSync(file(name), JSON.stringify(l));
const rows = () => h.db!.table("web_leads");
const dropRows = () => h.db!.tables.set("web_leads", []);

beforeEach(() => {
  dir = mkdtempSync(path.join(root, "d-"));
  process.env.LEADS_DIR = dir;
  h.db = new FakeDb();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("M1: la copia de disco confirmada se marca", () => {
  it("al guardar con la fila confirmada, la copia lleva dbSyncedAt y la tabla no", async () => {
    const l = lead();
    await store.saveLead(l, NOW);
    expect(readDisk(l.reference).dbSyncedAt).toBe(new Date(NOW).toISOString());
    expect(JSON.stringify(rows()[0])).not.toContain("dbSyncedAt");
  });

  it("si la tabla no la guardó, la copia queda sin marcar (se subirá más tarde)", async () => {
    h.db!.failing.add("web_leads");
    const l = lead();
    await store.saveLead(l, NOW);
    expect(readDisk(l.reference).dbSyncedAt).toBeUndefined();
  });

  it("al subir una copia antigua a la tabla, se marca; si se borra la fila después, no vuelve", async () => {
    const l = lead();
    putDisk(l);
    expect((await store.listLeads(NOW)).map((x) => x.reference)).toEqual([l.reference]);
    expect(rows()).toHaveLength(1);
    expect(readDisk(l.reference).dbSyncedAt).toBe(new Date(NOW).toISOString());
    dropRows(); // alguien borra la fila
    expect(await store.listLeads(NOW)).toEqual([]);
    expect(rows()).toHaveLength(0); // y no se vuelve a subir
    expect(await store.listLeads(NOW)).toEqual([]);
  });

  it("una copia sin marcar cuya fila la tabla ya tiene solo se marca (no se sube de nuevo)", async () => {
    const l = lead();
    await store.saveLead(l, NOW);
    putDisk(l); // copia sin marcar (p. ej. escrita antes de esta versión)
    rows()[0]!.status = "ganado";
    const list = await store.listLeads(NOW);
    expect(list).toHaveLength(1);
    expect(list[0]!.status).toBe("ganado"); // gana la tabla
    expect(rows()[0]!.status).toBe("ganado"); // y no se sobrescribe
    expect(readDisk(l.reference).dbSyncedAt).toBeDefined();
  });

  it("una solicitud borrada de la tabla no se lee, ni se actualiza, ni se avisa desde la copia de disco", async () => {
    const l = lead();
    await store.saveLead(l, NOW);
    dropRows();
    expect(await store.getLead(l.reference)).toBeNull();
    expect(await store.updateStatus(l.reference, "ganado")).toBe(false);
    await expect(store.updateNotification(l.reference, { team: "enviado", client: "enviado" })).rejects.toThrow("lead_not_found");
    expect(readDisk(l.reference).status).toBe("nuevo"); // la copia no se tocó
  });

  it("si la tabla no responde (error), la copia marcada sigue sirviendo: no es un borrado", async () => {
    const l = lead();
    await store.saveLead(l, NOW);
    h.db!.failing.add("web_leads");
    expect((await store.getLead(l.reference))?.reference).toBe(l.reference);
    expect((await store.listLeads(NOW)).map((x) => x.reference)).toEqual([l.reference]);
    expect(await store.updateStatus(l.reference, "contactado")).toBe(true);
    h.db = null;
    expect((await store.listLeads(NOW)).map((x) => x.reference)).toEqual([l.reference]);
  });

  it("con la lista de la tabla al tope (1000 filas) no se oculta lo más antiguo, que puede haber quedado fuera", async () => {
    const old = lead({ receivedAt: "2026-01-02T00:00:00.000Z" });
    putDisk({ ...old, dbSyncedAt: "2026-01-02T00:00:01.000Z" });
    const many = Array.from({ length: 1000 }, (_, i) => ({ reference: `ECC-20261201-${(0x100000 + i).toString(16).toUpperCase()}`, received_at: new Date(NOW - i * 1000).toISOString(), status: "nuevo", payload: { funnel: "quick", name: "Prueba" }, notification: {} }));
    h.db!.seed("web_leads", many);
    expect((await store.listLeads(NOW)).map((x) => x.reference)).toContain(old.reference);
  });
});

describe("eraseLead: borra las dos copias", () => {
  it("tabla y disco; la solicitud no vuelve a aparecer ni se resube", async () => {
    const a = lead();
    const b = lead();
    await store.saveLead(a, NOW);
    await store.saveLead(b, NOW);
    expect(await store.eraseLead(a.reference)).toBe(true);
    expect(onDisk(a.reference)).toBe(false);
    expect(rows().map((r) => r.reference)).toEqual([b.reference]);
    expect((await store.listLeads(NOW)).map((x) => x.reference)).toEqual([b.reference]);
    expect(await store.getLead(a.reference)).toBeNull();
    expect(await store.eraseLead(a.reference)).toBe(false); // ya no existe
  });

  it("existe solo en disco o solo en la tabla", async () => {
    const a = lead();
    putDisk(a);
    expect(await store.eraseLead(a.reference)).toBe(true);
    const b = lead();
    await store.saveLead(b, NOW);
    rmSync(file(b.reference));
    expect(await store.eraseLead(b.reference)).toBe(true);
    expect(rows()).toHaveLength(0);
  });

  it("si la tabla falla lanza, pero el disco ya está borrado (se puede repetir)", async () => {
    const a = lead();
    await store.saveLead(a, NOW);
    h.db!.failingWrites.add("web_leads");
    await expect(store.eraseLead(a.reference)).rejects.toThrow("lead_store_failed");
    expect(onDisk(a.reference)).toBe(false);
    h.db!.failingWrites.delete("web_leads");
    expect(await store.eraseLead(a.reference)).toBe(true);
    expect(rows()).toHaveLength(0);
  });

  it("referencia no válida: false y no toca nada", async () => {
    const a = lead();
    await store.saveLead(a, NOW);
    for (const bad of ["", "../x", "ECC-20261207-abcdef", `${a.reference}.json`, `../${path.basename(dir)}/${a.reference}`]) expect(await store.eraseLead(bad), bad).toBe(false);
    expect(onDisk(a.reference)).toBe(true);
    expect(rows()).toHaveLength(1);
  });
});

describe("L1: una copia de disco solo vale bajo su propio nombre", () => {
  it("un fichero con la referencia de OTRA dentro no se sirve, ni se lista, ni se actualiza", async () => {
    const victim = lead();
    const decoy = lead();
    putDisk(victim); // ECC-A.json con A
    putDisk(victim, decoy.reference); // ECC-B.json con contenido de A
    expect(await store.getLead(decoy.reference)).toBeNull();
    h.db = null;
    expect((await store.listLeads(NOW)).map((x) => x.reference)).toEqual([victim.reference]);
    expect(await store.updateStatus(decoy.reference, "ganado")).toBe(false);
    await expect(store.updateNotification(decoy.reference, { team: "x", client: "y" })).rejects.toThrow("lead_not_found");
    expect(readDisk(victim.reference).status).toBe("nuevo");
  });

  it("la purga borra por el nombre del fichero: un fichero caducado con otra referencia dentro no arrastra al ajeno", async () => {
    const victim = lead({ receivedAt: "2025-01-01T00:00:00.000Z" }); // caducado
    const innocent = lead({ receivedAt: "2026-12-01T00:00:00.000Z" });
    putDisk(innocent);
    putDisk({ ...victim, reference: innocent.reference }, victim.reference); // ECC-V.json que dice ser ECC-I
    expect(await store.purgeDiskLeads(NOW)).toBe(0); // no es una copia legible bajo ese nombre: no se toca nada
    expect(onDisk(innocent.reference)).toBe(true);
    putDisk(victim);
    expect(await store.purgeDiskLeads(NOW)).toBe(1);
    expect(onDisk(innocent.reference)).toBe(true);
  });
});

describe("L2: la copia a la tabla valida y sube fila a fila", () => {
  it("un fichero inválido, uno con fecha rota y uno que la tabla rechaza no bloquean a los buenos", async () => {
    const ok1 = lead();
    const ok2 = lead();
    const invalid = lead({ privacy: false as never }); // no pasa leadSchema
    const rejected = lead();
    for (const l of [ok1, ok2, invalid, rejected]) putDisk(l);
    putDisk(lead({ reference: "ECC-20261207-0000FF", receivedAt: "no es fecha" }));
    const real = h.db!.from.bind(h.db!);
    vi.spyOn(h.db!, "from").mockImplementation((name: string) => {
      const q = real(name);
      const upsert = q.upsert.bind(q);
      q.upsert = ((p: Record<string, unknown>, o?: never) => (p.reference === rejected.reference ? ({ then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: null, error: { code: "23514" } }).then(ok) } as never) : upsert(p, o))) as typeof q.upsert;
      return q;
    });
    await store.listLeads(NOW);
    expect(rows().map((r) => r.reference).sort()).toEqual([ok1.reference, ok2.reference].sort());
    expect(readDisk(ok1.reference).dbSyncedAt).toBeDefined();
    expect(readDisk(invalid.reference).dbSyncedAt).toBeUndefined();
    expect(readDisk(rejected.reference).dbSyncedAt).toBeUndefined(); // se reintentará en la próxima apertura
  });

  it("sube como máximo un lote por apertura del listado", async () => {
    for (let i = 0; i < 30; i++) putDisk(lead());
    await store.listLeads(NOW);
    expect(rows()).toHaveLength(25);
    await store.listLeads(NOW);
    expect(rows()).toHaveLength(30);
  });
});

describe("L6: nunca se sobrescribe lo que ya está en la tabla", () => {
  it("el doble de pruebas respeta ignoreDuplicates (como PostgREST)", async () => {
    const db = new FakeDb().seed("t", [{ reference: "A", status: "ganado" }]);
    await db.from("t").upsert({ reference: "A", status: "nuevo" }, { onConflict: "reference", ignoreDuplicates: true });
    expect(db.table("t")).toEqual([{ reference: "A", status: "ganado" }]);
    await db.from("t").upsert({ reference: "A", status: "nuevo" }, { onConflict: "reference" });
    expect(db.table("t")[0]!.status).toBe("nuevo"); // sin ignoreDuplicates sí actualiza
  });

  it("una fila que la lista no vio (tope de 1000) no se pisa con la copia antigua de disco", async () => {
    const old = lead({ receivedAt: "2026-01-02T00:00:00.000Z", status: "nuevo" });
    putDisk(old); // sin marcar
    const many = Array.from({ length: 1000 }, (_, i) => ({ reference: `ECC-20261201-${(0x100000 + i).toString(16).toUpperCase()}`, received_at: new Date(NOW - i * 1000).toISOString(), status: "nuevo", payload: { funnel: "quick", name: "Prueba" }, notification: {} }));
    h.db!.seed("web_leads", [...many, { reference: old.reference, received_at: old.receivedAt, status: "ganado", payload: { funnel: "quick", name: "Prueba" }, notification: {} }]);
    await store.listLeads(NOW);
    expect(rows().find((r) => r.reference === old.reference)!.status).toBe("ganado");
    expect(rows()).toHaveLength(1001);
  });
});

describe("estado de la carpeta tras todo esto", () => {
  it("no se dejan ficheros extraños", async () => {
    const a = lead();
    await store.saveLead(a, NOW);
    expect(readdirSync(dir)).toEqual([`${a.reference}.json`]);
  });
});
