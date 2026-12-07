/**
 * Almacén de solicitudes web (D-087): Supabase principal, disco de respaldo.
 *  - Supabase bien: la solicitud está en la tabla Y en disco.
 *  - Supabase sin configurar, con error o con URL mal escrita: se guarda en disco y la API sigue respondiendo bien.
 *  - Falla todo: saveLead lanza (la ruta responde 500).
 *  - Lecturas: tabla + disco sin duplicados por referencia (gana la tabla); lo que solo está en disco se copia a la tabla.
 *  - Estado y aviso se actualizan en los dos sitios; la referencia se valida antes de tocar nada; nada de datos personales en los registros.
 *  - Conservación de 12 meses (misma regla que web_leads_purge) y el trabajo del cron.
 * El cliente de servicio es el doble en memoria de las pruebas de facturación (sin red).
 */
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "./helpers/fake-supabase";

vi.mock("server-only", () => ({}));
const h: { db: FakeDb | null; throws: boolean } = { db: null, throws: false };
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () => {
    if (h.throws) throw new Error("Invalid URL");
    return h.db;
  },
}));

const root = mkdtempSync(path.join(tmpdir(), "ecc-leads-store-"));
let dir = root;
afterAll(() => rmSync(root, { recursive: true, force: true }));

const store = await import("@/lib/leads/store");
type StoredLead = import("@/lib/leads/store").StoredLead;
const { webLeadsPurge } = await import("@/server/cron/jobs/leads-purge");

const PII = { name: "Marta Pérez Ruiz", email: "marta.perez@example.test", phone: "+34600111222", message: "Vendo en Amazon desde Polonia" };
const NOW = Date.parse("2026-12-07T12:00:00.000Z");

let seq = 0;
const lead = (over: Partial<StoredLead> = {}): StoredLead => {
  seq += 1;
  return {
    funnel: "quick",
    locale: "es",
    name: PII.name,
    email: PII.email,
    phone: PII.phone,
    message: PII.message,
    markets: [],
    channels: [],
    services: [],
    urgent: false,
    sourcePage: "/",
    privacy: true,
    marketing: false,
    reference: `ECC-20261207-${seq.toString(16).toUpperCase().padStart(6, "0")}`,
    receivedAt: new Date(NOW - seq * 1000).toISOString(),
    status: "nuevo",
    notification: { team: "pendiente", client: "pendiente" },
    ...over,
  } as StoredLead;
};
const onDisk = (ref: string) => existsSync(path.join(dir, `${ref}.json`));
const readDisk = (ref: string) => JSON.parse(readFileSync(path.join(dir, `${ref}.json`), "utf8")) as StoredLead;
const putDisk = (l: StoredLead) => writeFileSync(path.join(dir, `${l.reference}.json`), JSON.stringify(l));
const rows = () => h.db!.table("web_leads");

let errors: unknown[][];
beforeEach(() => {
  dir = mkdtempSync(path.join(root, "d-"));
  process.env.LEADS_DIR = dir;
  h.db = new FakeDb();
  h.throws = false;
  errors = [];
  vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void errors.push(a));
});
afterEach(() => vi.restoreAllMocks());

describe("saveLead", () => {
  it("con Supabase guarda en la tabla (columnas y payload) y también en disco como respaldo", async () => {
    const l = lead();
    await store.saveLead(l);
    expect(rows()).toHaveLength(1);
    const row = rows()[0]!;
    expect(row).toMatchObject({ reference: l.reference, received_at: l.receivedAt, status: "nuevo", notification: { team: "pendiente", client: "pendiente" } });
    // referencia, fecha, estado y aviso tienen columna propia: no se repiten en el payload
    expect(Object.keys(row.payload as object)).not.toEqual(expect.arrayContaining(["reference"]));
    expect(row.payload).toMatchObject({ name: PII.name, email: PII.email, funnel: "quick" });
    expect(onDisk(l.reference)).toBe(true);
    expect(readDisk(l.reference).reference).toBe(l.reference);
  });

  it("sin Supabase configurado guarda en disco y no registra ningún error", async () => {
    h.db = null;
    const l = lead();
    await expect(store.saveLead(l)).resolves.toBeUndefined();
    expect(onDisk(l.reference)).toBe(true);
    expect(errors).toEqual([]);
  });

  it("una URL de Supabase mal escrita (createClient lanza) cuenta como no configurado", async () => {
    h.throws = true;
    const l = lead();
    await expect(store.saveLead(l)).resolves.toBeUndefined();
    expect(onDisk(l.reference)).toBe(true);
  });

  it("si Supabase falla guarda en disco, responde bien y registra solo una etiqueta y el código, sin datos personales", async () => {
    h.db!.failing.add("web_leads");
    const l = lead();
    await expect(store.saveLead(l)).resolves.toBeUndefined();
    expect(onDisk(l.reference)).toBe(true);
    expect(errors.length).toBeGreaterThan(0);
    const logged = JSON.stringify(errors);
    expect(logged).toContain("lead_db_failed");
    for (const secret of [PII.name, PII.email, PII.phone, PII.message, l.reference]) expect(logged).not.toContain(secret);
  });

  it("si falla el disco pero Supabase la guardó, responde bien", async () => {
    const file = path.join(dir, "no-es-una-carpeta");
    writeFileSync(file, "x");
    process.env.LEADS_DIR = file; // mkdir sobre un fichero falla
    const l = lead();
    await expect(store.saveLead(l)).resolves.toBeUndefined();
    expect(rows()).toHaveLength(1);
  });

  it("si fallan Supabase y disco, lanza sin datos personales en el mensaje ni en los registros", async () => {
    h.db!.failing.add("web_leads");
    const file = path.join(dir, "no-es-una-carpeta");
    writeFileSync(file, "x");
    process.env.LEADS_DIR = file;
    const l = lead();
    const err = await store.saveLead(l).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toBe("lead_store_failed");
    const logged = JSON.stringify(errors);
    for (const secret of [PII.name, PII.email, PII.phone, PII.message]) expect(logged).not.toContain(secret);
  });

  it("sin Supabase y con el disco roto, lanza", async () => {
    h.db = null;
    const file = path.join(dir, "no-es-una-carpeta");
    writeFileSync(file, "x");
    process.env.LEADS_DIR = file;
    await expect(store.saveLead(lead())).rejects.toThrow("lead_store_failed");
  });
});

describe("getLead", () => {
  it("lee de la tabla y reconstruye la solicitud completa", async () => {
    const l = lead({ status: "contactado", notification: { team: "enviado", client: "omitido" } });
    await store.saveLead(l);
    rmSync(path.join(dir, `${l.reference}.json`)); // solo queda la tabla
    expect(await store.getLead(l.reference)).toEqual(l);
  });

  it("si la tabla falla o no la tiene, cae al disco", async () => {
    const l = lead();
    putDisk(l);
    expect(await store.getLead(l.reference)).toEqual(l);
    h.db!.failing.add("web_leads");
    expect(await store.getLead(l.reference)).toEqual(l);
    expect(await store.getLead("ECC-20261207-ABCDEF")).toBeNull();
  });

  it("valida la referencia antes de tocar la base de datos o el disco", async () => {
    const spy = vi.spyOn(h.db!, "from");
    for (const bad of ["", "../../etc/passwd", "ECC-20261207-abcdef", "ECC-20261207-ABCDEF.json", "ECC-20261207-ABCDEF' or 1=1"]) expect(await store.getLead(bad)).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it("una fila mal formada en la tabla no se devuelve (y se cae al disco)", async () => {
    const l = lead();
    h.db!.seed("web_leads", [{ reference: l.reference, received_at: "no-es-fecha", status: "nuevo", payload: {}, notification: {} }]);
    putDisk(l);
    expect(await store.getLead(l.reference)).toEqual(l);
  });
});

describe("listLeads: tabla + disco", () => {
  it("combina ambos, sin duplicados por referencia (gana la tabla) y ordena por fecha descendente", async () => {
    const dbOnly = lead({ receivedAt: "2026-12-05T10:00:00.000Z" });
    const both = lead({ receivedAt: "2026-12-03T10:00:00.000Z" });
    const diskOnly = lead({ receivedAt: "2026-12-06T10:00:00.000Z" });
    await store.saveLead(dbOnly);
    rmSync(path.join(dir, `${dbOnly.reference}.json`));
    await store.saveLead(both);
    // la copia de disco quedó desfasada: la tabla manda
    putDisk({ ...both, status: "nuevo" });
    h.db!.table("web_leads").find((r) => r.reference === both.reference)!.status = "ganado";
    putDisk(diskOnly);

    const list = await store.listLeads(NOW);
    expect(list.map((x) => x.reference)).toEqual([diskOnly.reference, dbOnly.reference, both.reference]);
    expect(list.find((x) => x.reference === both.reference)!.status).toBe("ganado");
  });

  it("copia a la tabla lo que solo estaba en disco (idempotente) y deja la copia de disco", async () => {
    const a = lead();
    const b = lead();
    putDisk(a);
    putDisk(b);
    expect(await store.listLeads(NOW)).toHaveLength(2);
    expect(rows().map((r) => r.reference).sort()).toEqual([a.reference, b.reference].sort());
    expect(await store.listLeads(NOW)).toHaveLength(2);
    expect(rows()).toHaveLength(2);
    expect(onDisk(a.reference)).toBe(true);
  });

  it("no resucita en la tabla lo que ya caducó", async () => {
    const old = lead({ receivedAt: "2025-10-01T10:00:00.000Z" });
    putDisk(old);
    await store.listLeads(NOW);
    expect(rows()).toHaveLength(0);
  });

  it("si Supabase falla o no está configurado, devuelve el disco sin lanzar ni copiar nada", async () => {
    const a = lead();
    putDisk(a);
    h.db!.failing.add("web_leads");
    expect((await store.listLeads(NOW)).map((x) => x.reference)).toEqual([a.reference]);
    h.db = null;
    expect((await store.listLeads(NOW)).map((x) => x.reference)).toEqual([a.reference]);
  });

  it("ignora ficheros que no son solicitudes y filas ilegibles", async () => {
    const a = lead();
    putDisk(a);
    writeFileSync(path.join(dir, "notas.json"), "{}");
    writeFileSync(path.join(dir, "ECC-20261207-ZZZZZZ.json"), "{}");
    writeFileSync(path.join(dir, "ECC-20261207-AAAAAA.json"), "no es json");
    h.db!.seed("web_leads", [{ reference: "ECC-20261207-BBBBBB", received_at: "2026-12-07T00:00:00Z", status: "nuevo", payload: "texto", notification: {} }]);
    expect((await store.listLeads(NOW)).map((x) => x.reference)).toEqual([a.reference]);
  });

  it("sin carpeta ni Supabase devuelve una lista vacía", async () => {
    h.db = null;
    process.env.LEADS_DIR = path.join(dir, "no-existe");
    expect(await store.listLeads(NOW)).toEqual([]);
  });
});

describe("updateStatus", () => {
  it("cambia el estado en la tabla y en la copia de disco", async () => {
    const l = lead();
    await store.saveLead(l);
    expect(await store.updateStatus(l.reference, "presupuestado")).toBe(true);
    expect(rows()[0]!.status).toBe("presupuestado");
    expect(readDisk(l.reference).status).toBe("presupuestado");
    expect((await store.getLead(l.reference))!.status).toBe("presupuestado");
  });

  it("una solicitud que solo está en disco (anterior a la migración) también se actualiza", async () => {
    const l = lead();
    putDisk(l);
    expect(await store.updateStatus(l.reference, "ganado")).toBe(true);
    expect(readDisk(l.reference).status).toBe("ganado");
  });

  it("una solicitud que solo está en la tabla también se actualiza", async () => {
    const l = lead();
    await store.saveLead(l);
    rmSync(path.join(dir, `${l.reference}.json`));
    expect(await store.updateStatus(l.reference, "perdido")).toBe(true);
    expect(rows()[0]!.status).toBe("perdido");
  });

  it("false si no existe, si el estado no es válido o si la referencia no es válida (sin tocar la base)", async () => {
    const l = lead();
    await store.saveLead(l);
    expect(await store.updateStatus("ECC-20261207-FFFFFF", "ganado")).toBe(false);
    expect(await store.updateStatus(l.reference, "inventado" as never)).toBe(false);
    const spy = vi.spyOn(h.db!, "from");
    expect(await store.updateStatus("../x", "ganado")).toBe(false);
    expect(spy).not.toHaveBeenCalled();
    expect(rows()[0]!.status).toBe("nuevo");
  });

  it("si la tabla falla pero la copia de disco existe, actualiza el disco y lo registra sin datos personales", async () => {
    const l = lead();
    putDisk(l);
    h.db!.failing.add("web_leads");
    expect(await store.updateStatus(l.reference, "contactado")).toBe(true);
    expect(readDisk(l.reference).status).toBe("contactado");
    expect(JSON.stringify(errors)).not.toContain(PII.email);
  });
});

describe("updateNotification", () => {
  it("anota el aviso en la tabla y en disco", async () => {
    const l = lead();
    await store.saveLead(l);
    await store.updateNotification(l.reference, { team: "enviado", client: "no_configurado" });
    expect(rows()[0]!.notification).toEqual({ team: "enviado", client: "no_configurado" });
    expect(readDisk(l.reference).notification).toEqual({ team: "enviado", client: "no_configurado" });
  });

  it("funciona con solo la tabla o solo el disco", async () => {
    const a = lead();
    await store.saveLead(a);
    rmSync(path.join(dir, `${a.reference}.json`));
    await store.updateNotification(a.reference, { team: "enviado", client: "enviado" });
    expect(rows()[0]!.notification).toEqual({ team: "enviado", client: "enviado" });
    h.db = null;
    const b = lead();
    putDisk(b);
    await store.updateNotification(b.reference, { team: "fallido", client: "pendiente" });
    expect(readDisk(b.reference).notification).toEqual({ team: "fallido", client: "pendiente" });
  });

  it("lanza si la solicitud no existe o la referencia no es válida", async () => {
    await expect(store.updateNotification("ECC-20261207-FFFFFF", { team: "x", client: "y" })).rejects.toThrow("lead_not_found");
    await expect(store.updateNotification("../../x", { team: "x", client: "y" })).rejects.toThrow("lead_not_found");
  });

  it("lanza si la base falla y no hay copia que actualizar", async () => {
    h.db!.failing.add("web_leads");
    await expect(store.updateNotification("ECC-20261207-FFFFFF", { team: "x", client: "y" })).rejects.toThrow("lead_store_failed");
  });
});

describe("conservación de 12 meses", () => {
  const at = (iso: string, over: Partial<StoredLead> = {}) => lead({ receivedAt: iso, ...over });

  it("isExpired: más de 12 meses caduca; lo ganado se conserva salvo el aviso de apertura", () => {
    expect(store.isExpired(at("2025-12-08T00:00:00.000Z"), NOW)).toBe(false);
    expect(store.isExpired(at("2025-12-06T00:00:00.000Z"), NOW)).toBe(true);
    expect(store.isExpired(at("2024-01-01T00:00:00.000Z", { status: "ganado" }), NOW)).toBe(false);
    expect(store.isExpired(at("2024-01-01T00:00:00.000Z", { status: "ganado", funnel: "notify" }), NOW)).toBe(true);
    expect(store.isExpired(at("2024-01-01T00:00:00.000Z", { status: "perdido" }), NOW)).toBe(true);
    expect(store.isExpired(at("fecha rota"), NOW)).toBe(false);
  });

  it("purgeDiskLeads borra solo las caducadas del disco", async () => {
    const old = at("2025-01-01T00:00:00.000Z");
    const oldWon = at("2025-01-01T00:00:00.000Z", { status: "ganado" });
    const fresh = at("2026-12-01T00:00:00.000Z");
    for (const l of [old, oldWon, fresh]) putDisk(l);
    expect(await store.purgeDiskLeads(NOW)).toBe(1);
    expect(readdirSync(dir).sort()).toEqual([`${oldWon.reference}.json`, `${fresh.reference}.json`].sort());
    expect(await store.purgeDiskLeads(NOW)).toBe(0);
  });

  it("el trabajo del cron purga el disco y la tabla (función SQL) y suma", async () => {
    putDisk(at("2025-01-01T00:00:00.000Z"));
    const calls: string[] = [];
    const db = { rpc: async (fn: string) => (calls.push(fn), { data: 3, error: null }) };
    const out = await webLeadsPurge.run({ db, now: () => NOW, signal: new AbortController().signal } as never);
    expect(out).toEqual({ count: 4 });
    expect(calls).toEqual(["web_leads_purge"]);
    expect(readdirSync(dir)).toEqual([]);
  });

  it("sin base de datos purga el disco y avisa not_configured; si la base falla, el disco ya está purgado", async () => {
    putDisk(at("2025-01-01T00:00:00.000Z"));
    await expect(webLeadsPurge.run({ db: null, now: () => NOW, signal: new AbortController().signal } as never)).rejects.toMatchObject({ code: "not_configured" });
    expect(readdirSync(dir)).toEqual([]);
    putDisk(at("2025-01-01T00:00:00.000Z"));
    const db = { rpc: async () => ({ data: null, error: { code: "42501" } }) };
    await expect(webLeadsPurge.run({ db, now: () => NOW, signal: new AbortController().signal } as never)).rejects.toMatchObject({ code: "db_error" });
    expect(readdirSync(dir)).toEqual([]);
  });
});
