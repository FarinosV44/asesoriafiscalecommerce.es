import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { createServiceClient } from "@/lib/supabase/server";
import { leadSchema, type Lead } from "./schema";

/**
 * Almacén de solicitudes web (D-087, sustituye el almacenamiento solo en disco de D-008).
 *  - Principal: la tabla `public.web_leads` de Supabase, por el cliente de servicio (RLS sin políticas: solo service_role).
 *  - Respaldo: un JSON por solicitud en LEADS_DIR (permisos 600), como hasta ahora. Se escribe SIEMPRE que se puede, aunque Supabase
 *    haya guardado la solicitud, y es de donde se lee si Supabase no está configurado o falla.
 *  - El alta solo falla si fallan los dos. Las lecturas combinan ambos y quitan duplicados por referencia (gana Supabase).
 *  - Una copia de disco que Supabase ya confirmó lleva `dbSyncedAt`: no se vuelve a copiar a la tabla y, si la fila desaparece de la
 *    tabla (borrado), la copia deja de verse y de actualizarse: una solicitud borrada no resucita. `eraseLead` borra las dos copias.
 * Nunca se registra el contenido de una solicitud: solo etiquetas fijas y, de la base de datos, el código del error.
 */

export type StoredLead = Lead & {
  reference: string;
  receivedAt: string;
  status: "nuevo" | "contactado" | "presupuestado" | "ganado" | "perdido";
  notification: { team: string; client: string };
  /** Solo en la copia de disco: instante en que Supabase confirmó la fila. Nunca se guarda en la tabla. */
  dbSyncedAt?: string;
};

export const leadStatuses = ["nuevo", "contactado", "presupuestado", "ganado", "perdido"] as const satisfies readonly StoredLead["status"][];

const TABLE = "web_leads";
const COLUMNS = "reference, received_at, status, payload, notification";
/** Plazo de cada petición a Supabase: el formulario público no debe quedarse colgado si la base no responde. */
const DB_TIMEOUT_MS = 8000;
/** PostgREST devuelve como máximo 1000 filas por consulta; con 12 meses de conservación sobra. */
const LIST_LIMIT = 1000;
/** Conservación de la política de privacidad: 12 meses (lo ganado y pasado a encargo se rige por los plazos legales). */
const RETENTION_MONTHS = 12;
/** Copias de disco que se confirman o suben a la tabla en cada apertura del listado (acota el tiempo si hay muchas). */
const SYNC_BATCH = 25;
/** Tope de la columna `payload` de la tabla (pg_column_size <= 65536), con margen. */
const MAX_PAYLOAD_CHARS = 60_000;

const dir = () => path.resolve(/*turbopackIgnore: true*/ process.env.LEADS_DIR ?? "./data/leads");
const isReference = (r: string) => /^ECC-\d{8}-[0-9A-F]{6}$/.test(r);
/** Ruta del fichero de una solicitud. Lanza si la referencia no es válida: nunca se arma una ruta con texto libre. */
const fileOf = (reference: string) => {
  if (!isReference(reference)) throw new Error("invalid_reference");
  return path.join(/*turbopackIgnore: true*/ dir(), `${reference}.json`);
};

export function newReference(now = new Date()): string {
  const d = now.toISOString().slice(0, 10).replaceAll("-", "");
  const r = randomBytes(3).toString("hex").toUpperCase();
  return `ECC-${d}-${r}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Supabase (principal)
// ---------------------------------------------------------------------------------------------------------------------

/** Cliente de servicio, o null si Supabase no está configurado (o la URL está mal escrita: createClient lanza). */
function db() {
  try {
    return createServiceClient({ fetchTimeoutMs: DB_TIMEOUT_MS });
  } catch {
    return null;
  }
}

/** Solo una etiqueta de la operación y el código del error (PGRST205, 42501...): el mensaje puede citar valores de la fila. */
function logDb(op: string, error: unknown) {
  const code = (error as { code?: unknown } | null)?.code;
  console.error("lead_db_failed", op, typeof code === "string" && /^[A-Za-z0-9_]{1,12}$/.test(code) ? code : "error");
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function notificationOf(v: unknown): StoredLead["notification"] {
  const n = isObject(v) ? v : {};
  return { team: typeof n.team === "string" ? n.team : "pendiente", client: typeof n.client === "string" ? n.client : "pendiente" };
}

/** Fila de la tabla → solicitud. null si la fila no tiene la forma esperada (no se rompe el listado por una fila mala). */
function fromRow(row: unknown): StoredLead | null {
  if (!isObject(row) || typeof row.reference !== "string" || !isReference(row.reference) || !isObject(row.payload)) return null;
  const at = typeof row.received_at === "string" ? Date.parse(row.received_at) : Number.NaN;
  if (Number.isNaN(at)) return null;
  const status = (leadStatuses as readonly unknown[]).includes(row.status) ? (row.status as StoredLead["status"]) : "nuevo";
  return { ...(row.payload as unknown as Lead), reference: row.reference, receivedAt: new Date(at).toISOString(), status, notification: notificationOf(row.notification) };
}

/** Solicitud → fila. El resto del Lead va a `payload`; referencia, fecha, estado y aviso tienen columna propia. */
function toRow(lead: StoredLead) {
  const { reference, receivedAt, status, notification, dbSyncedAt, ...payload } = lead;
  void dbSyncedAt; // solo existe en el disco
  return { reference, received_at: receivedAt, status, payload: JSON.parse(JSON.stringify(payload)) as unknown, notification };
}

async function dbInsert(lead: StoredLead): Promise<boolean> {
  const c = db();
  if (!c) return false;
  try {
    const { error } = await c.from(TABLE).insert(toRow(lead));
    if (error) {
      logDb("insert", error);
      return false;
    }
    return true;
  } catch (e) {
    logDb("insert", e);
    return false;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Disco (respaldo)
// ---------------------------------------------------------------------------------------------------------------------

async function diskWrite(lead: StoredLead): Promise<boolean> {
  try {
    await mkdir(/*turbopackIgnore: true*/ dir(), { recursive: true, mode: 0o700 });
    await writeFile(/*turbopackIgnore: true*/ fileOf(lead.reference), JSON.stringify(lead, null, 2), { mode: 0o600 });
    return true;
  } catch {
    console.error("lead_disk_failed", "write");
    return false;
  }
}

/**
 * La solicitud del disco, o null si no existe, no se puede leer o su contenido no es de esa referencia (un fichero copiado o editado a mano
 * con otra referencia dentro no se sirve ni se actualiza bajo el nombre equivocado).
 */
async function diskRead(reference: string): Promise<StoredLead | null> {
  try {
    const parsed: unknown = JSON.parse(await readFile(/*turbopackIgnore: true*/ fileOf(reference), "utf8"));
    if (!isObject(parsed) || parsed.reference !== reference || typeof parsed.receivedAt !== "string") return null;
    return parsed as unknown as StoredLead;
  } catch {
    return null;
  }
}

/** Referencia (el nombre del fichero, ya validado) y solicitud de cada copia de disco legible. */
async function diskEntries(): Promise<[string, StoredLead][]> {
  try {
    const files = (await readdir(/*turbopackIgnore: true*/ dir())).filter((f) => /^ECC-\d{8}-[0-9A-F]{6}\.json$/.test(f));
    const entries = await Promise.all(files.map(async (f): Promise<[string, StoredLead | null]> => [f.slice(0, -".json".length), await diskRead(f.slice(0, -".json".length))]));
    return entries.filter((e): e is [string, StoredLead] => e[1] !== null);
  } catch {
    return [];
  }
}

const diskList = async () => (await diskEntries()).map(([, lead]) => lead);

// ---------------------------------------------------------------------------------------------------------------------
// API del almacén
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Se guarda antes de enviar el correo: si el correo falla, la solicitud no se pierde. Primero Supabase, después el disco (respaldo,
 * también si Supabase ya la guardó). Lanza solo si NINGUNO de los dos la guardó.
 */
export async function saveLead(lead: StoredLead, nowMs: number = Date.now()): Promise<void> {
  const inDb = await dbInsert(lead);
  // Con la fila confirmada, la copia de disco se marca: nunca se volverá a copiar a la tabla (aunque alguien borre la fila).
  const onDisk = await diskWrite(inDb ? { ...lead, dbSyncedAt: new Date(nowMs).toISOString() } : lead);
  if (!inDb && !onDisk) throw new Error("lead_store_failed");
}

/** Anota el resultado de los avisos. Lanza si la solicitud no existe en ningún almacén o si no se pudo escribir en el que sí la tiene. */
export async function updateNotification(reference: string, notification: StoredLead["notification"]): Promise<void> {
  if (!isReference(reference)) throw new Error("lead_not_found");
  let found = false;
  let failed = false;
  let inDb = false;
  let answered = false;

  const c = db();
  if (c) {
    try {
      const { data, error } = await c.from(TABLE).update({ notification }).eq("reference", reference).select("reference");
      if (error) {
        logDb("update_notification", error);
        failed = true;
      } else {
        answered = true;
        if (Array.isArray(data) && data.length > 0) found = inDb = true;
      }
    } catch (e) {
      logDb("update_notification", e);
      failed = true;
    }
  }

  const lead = await diskRead(reference);
  // Una copia que la tabla ya confirmó y que la tabla ya no tiene está borrada: no se toca.
  if (lead && !(lead.dbSyncedAt && answered && !inDb)) {
    lead.notification = notification;
    if (await diskWrite(lead)) found = true;
    else failed = true;
  }

  if (!found) throw new Error(failed ? "lead_store_failed" : "lead_not_found");
}

/** Una solicitud por referencia, o null. La referencia se valida antes de tocar la base de datos o el disco. */
export async function getLead(reference: string): Promise<StoredLead | null> {
  if (!isReference(reference)) return null;
  let absent = false;
  const c = db();
  if (c) {
    try {
      const { data, error } = await c.from(TABLE).select(COLUMNS).eq("reference", reference).maybeSingle();
      if (error) logDb("get", error);
      else {
        const lead = fromRow(data);
        if (lead) return lead;
        absent = data === null; // la tabla respondió que no la tiene (una fila ilegible no cuenta)
      }
    } catch (e) {
      logDb("get", e);
    }
  }
  const disk = await diskRead(reference);
  // Una copia que la tabla ya confirmó una vez y ahora no tiene se borró: no resucita desde el disco.
  return disk && disk.dbSyncedAt && absent ? null : disk;
}

/** Cambia el estado comercial de una solicitud (panel de superadmin), en la base de datos y en la copia de disco si existe. */
export async function updateStatus(reference: string, status: StoredLead["status"]): Promise<boolean> {
  if (!isReference(reference) || !leadStatuses.includes(status)) return false;
  let found = false;
  let inDb = false;
  let answered = false;

  const c = db();
  if (c) {
    try {
      const { data, error } = await c.from(TABLE).update({ status }).eq("reference", reference).select("reference");
      if (error) logDb("update_status", error);
      else {
        answered = true;
        if (Array.isArray(data) && data.length > 0) found = inDb = true;
      }
    } catch (e) {
      logDb("update_status", e);
    }
  }

  const lead = await diskRead(reference);
  if (lead && !(lead.dbSyncedAt && answered && !inDb)) {
    lead.status = status;
    if (await diskWrite(lead)) found = true;
  }
  return found;
}

/**
 * Todas las solicitudes, la más reciente primero: las de Supabase más las que solo existen en disco (por ejemplo, las de antes de esta
 * migración), sin duplicados por referencia (gana Supabase). Las copias de disco que Supabase aún no tiene se suben (una a una, las que
 * pasan la validación) y las que ya tiene se marcan, para que nunca se vuelvan a subir. Una copia ya marcada cuya fila ya no está en la
 * tabla (borrada) no se muestra. Si Supabase no responde, se ve todo el disco y no se toca nada.
 */
export async function listLeads(nowMs: number = Date.now()): Promise<StoredLead[]> {
  const [fromDb, fromDisk] = await Promise.all([dbList(), diskList()]);
  const known = new Set((fromDb ?? []).map((l) => l.reference));
  // Con la lista de la tabla al tope, lo más antiguo puede haber quedado fuera: ahí no se puede afirmar que una fila falte.
  const oldest = fromDb && fromDb.length >= LIST_LIMIT ? fromDb.reduce((m, l) => (l.receivedAt < m ? l.receivedAt : m), fromDb[0]!.receivedAt) : null;
  const byRef = new Map<string, StoredLead>();
  for (const l of fromDisk) {
    const erased = fromDb !== null && !!l.dbSyncedAt && !known.has(l.reference) && (oldest === null || l.receivedAt >= oldest);
    if (!erased) byRef.set(l.reference, l);
  }
  for (const l of fromDb ?? []) byRef.set(l.reference, l);
  if (fromDb) await syncDisk(fromDisk.filter((l) => !l.dbSyncedAt), known, nowMs);
  return [...byRef.values()].sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
}

/** null = Supabase no configurado o falló (se distingue de «sin filas»: con null no se copia nada). */
async function dbList(): Promise<StoredLead[] | null> {
  const c = db();
  if (!c) return null;
  try {
    const { data, error } = await c.from(TABLE).select(COLUMNS).order("received_at", { ascending: false }).limit(LIST_LIMIT);
    if (error) {
      logDb("list", error);
      return null;
    }
    return (Array.isArray(data) ? data : []).map(fromRow).filter((l): l is StoredLead => l !== null);
  } catch (e) {
    logDb("list", e);
    return null;
  }
}

/** ¿La copia de disco se puede subir tal cual? Misma validación que el alta (leadSchema) y los topes de la tabla. */
function backfillable(l: StoredLead): boolean {
  if (!isReference(l.reference) || Number.isNaN(Date.parse(l.receivedAt))) return false;
  if (!(leadStatuses as readonly unknown[]).includes(l.status)) return false;
  if (!leadSchema.safeParse(l).success) return false;
  try {
    return JSON.stringify(toRow(l).payload).length <= MAX_PAYLOAD_CHARS;
  } catch {
    return false;
  }
}

/**
 * Copias de disco sin marcar: si la tabla ya tiene la fila (`known`) solo se marcan; si no, se sube UNA FILA POR PETICIÓN (una copia mala
 * no bloquea al resto), sin sobrescribir nada (ignoreDuplicates), y se marca cuando Supabase lo confirma. Lo caducado no se sube.
 */
async function syncDisk(candidates: StoredLead[], known: Set<string>, nowMs: number): Promise<void> {
  const c = db();
  if (!c) return;
  const at = new Date(nowMs).toISOString();
  for (const l of candidates.slice(0, SYNC_BATCH)) {
    if (!known.has(l.reference)) {
      if (isExpired(l, nowMs) || !backfillable(l)) continue;
      try {
        const { error } = await c.from(TABLE).upsert(toRow(l), { onConflict: "reference", ignoreDuplicates: true });
        if (error) {
          logDb("backfill", error);
          continue;
        }
      } catch (e) {
        logDb("backfill", e);
        continue;
      }
    }
    await diskWrite({ ...l, dbSyncedAt: at });
  }
}

/**
 * Borra una solicitud de los DOS almacenes (el derecho de supresión y los errores de alta). Devuelve si existía en alguno; lanza si algún
 * borrado falló (se intentan los dos antes de lanzar, para poder repetir). Quien llama audita y comprueba permisos.
 */
export async function eraseLead(reference: string): Promise<boolean> {
  if (!isReference(reference)) return false;
  let found = false;
  let failed = false;

  const c = db();
  if (c) {
    try {
      const { data, error } = await c.from(TABLE).delete().eq("reference", reference).select("reference");
      if (error) {
        logDb("erase", error);
        failed = true;
      } else if (Array.isArray(data) && data.length > 0) found = true;
    } catch (e) {
      logDb("erase", e);
      failed = true;
    }
  }

  try {
    await unlink(/*turbopackIgnore: true*/ fileOf(reference));
    found = true;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") {
      console.error("lead_disk_failed", "erase");
      failed = true;
    }
  }

  if (failed) throw new Error("lead_store_failed");
  return found;
}

// ---------------------------------------------------------------------------------------------------------------------
// Conservación (política de privacidad: 12 meses)
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Misma regla que `public.web_leads_purge()`: caducan las recibidas hace más de 12 meses, salvo las ganadas (pasan a encargo, con los
 * plazos legales de la relación profesional); el aviso de apertura de la plataforma (`notify`) caduca siempre.
 */
export function isExpired(lead: Pick<StoredLead, "receivedAt" | "status" | "funnel">, nowMs: number): boolean {
  if (lead.status === "ganado" && lead.funnel !== "notify") return false;
  const at = Date.parse(lead.receivedAt);
  if (Number.isNaN(at)) return false;
  const cutoff = new Date(nowMs);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - RETENTION_MONTHS);
  return at < cutoff.getTime();
}

/** Borra del disco las copias caducadas (la tabla la purga `web_leads_purge()` desde el cron). Devuelve cuántas borró. */
export async function purgeDiskLeads(nowMs: number): Promise<number> {
  let n = 0;
  for (const [reference, lead] of await diskEntries()) {
    if (!isExpired(lead, nowMs)) continue;
    try {
      await unlink(/*turbopackIgnore: true*/ fileOf(reference)); // el nombre del fichero ya está validado; nunca la referencia del contenido
      n++;
    } catch {
      console.error("lead_disk_failed", "purge");
    }
  }
  return n;
}
