import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { createServiceClient } from "@/lib/supabase/server";
import type { Lead } from "./schema";

/**
 * Almacén de solicitudes web (D-087, sustituye el almacenamiento solo en disco de D-008).
 *  - Principal: la tabla `public.web_leads` de Supabase, por el cliente de servicio (RLS sin políticas: solo service_role).
 *  - Respaldo: un JSON por solicitud en LEADS_DIR (permisos 600), como hasta ahora. Se escribe SIEMPRE que se puede, aunque Supabase
 *    haya guardado la solicitud, y es de donde se lee si Supabase no está configurado o falla.
 *  - El alta solo falla si fallan los dos. Las lecturas combinan ambos y quitan duplicados por referencia (gana Supabase).
 * Nunca se registra el contenido de una solicitud: solo etiquetas fijas y, de la base de datos, el código del error.
 */

export type StoredLead = Lead & {
  reference: string;
  receivedAt: string;
  status: "nuevo" | "contactado" | "presupuestado" | "ganado" | "perdido";
  notification: { team: string; client: string };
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

const dir = () => path.resolve(/*turbopackIgnore: true*/ process.env.LEADS_DIR ?? "./data/leads");
const fileOf = (reference: string) => path.join(/*turbopackIgnore: true*/ dir(), `${reference}.json`);
const isReference = (r: string) => /^ECC-\d{8}-[0-9A-F]{6}$/.test(r);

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
  const { reference, receivedAt, status, notification, ...payload } = lead;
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

/** La solicitud del disco, o null si no existe o no se puede leer. La referencia ya está validada por quien llama. */
async function diskRead(reference: string): Promise<StoredLead | null> {
  try {
    return JSON.parse(await readFile(/*turbopackIgnore: true*/ fileOf(reference), "utf8")) as StoredLead;
  } catch {
    return null;
  }
}

async function diskList(): Promise<StoredLead[]> {
  try {
    const files = (await readdir(/*turbopackIgnore: true*/ dir())).filter((f) => /^ECC-\d{8}-[0-9A-F]{6}\.json$/.test(f));
    const leads = await Promise.all(files.map((f) => diskRead(f.slice(0, -".json".length))));
    return leads.filter((l): l is StoredLead => l !== null && typeof l.reference === "string" && typeof l.receivedAt === "string");
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// API del almacén
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Se guarda antes de enviar el correo: si el correo falla, la solicitud no se pierde. Primero Supabase, después el disco (respaldo,
 * también si Supabase ya la guardó). Lanza solo si NINGUNO de los dos la guardó.
 */
export async function saveLead(lead: StoredLead): Promise<void> {
  const inDb = await dbInsert(lead);
  const onDisk = await diskWrite(lead);
  if (!inDb && !onDisk) throw new Error("lead_store_failed");
}

/** Anota el resultado de los avisos. Lanza si la solicitud no existe en ningún almacén o si no se pudo escribir en el que sí la tiene. */
export async function updateNotification(reference: string, notification: StoredLead["notification"]): Promise<void> {
  if (!isReference(reference)) throw new Error("lead_not_found");
  let found = false;
  let failed = false;

  const c = db();
  if (c) {
    try {
      const { data, error } = await c.from(TABLE).update({ notification }).eq("reference", reference).select("reference");
      if (error) {
        logDb("update_notification", error);
        failed = true;
      } else if (Array.isArray(data) && data.length > 0) found = true;
    } catch (e) {
      logDb("update_notification", e);
      failed = true;
    }
  }

  const lead = await diskRead(reference);
  if (lead) {
    lead.notification = notification;
    if (await diskWrite(lead)) found = true;
    else failed = true;
  }

  if (!found) throw new Error(failed ? "lead_store_failed" : "lead_not_found");
}

/** Una solicitud por referencia, o null. La referencia se valida antes de tocar la base de datos o el disco. */
export async function getLead(reference: string): Promise<StoredLead | null> {
  if (!isReference(reference)) return null;
  const c = db();
  if (c) {
    try {
      const { data, error } = await c.from(TABLE).select(COLUMNS).eq("reference", reference).maybeSingle();
      if (error) logDb("get", error);
      else {
        const lead = fromRow(data);
        if (lead) return lead;
      }
    } catch (e) {
      logDb("get", e);
    }
  }
  return diskRead(reference);
}

/** Cambia el estado comercial de una solicitud (panel de superadmin), en la base de datos y en la copia de disco si existe. */
export async function updateStatus(reference: string, status: StoredLead["status"]): Promise<boolean> {
  if (!isReference(reference) || !leadStatuses.includes(status)) return false;
  let found = false;

  const c = db();
  if (c) {
    try {
      const { data, error } = await c.from(TABLE).update({ status }).eq("reference", reference).select("reference");
      if (error) logDb("update_status", error);
      else if (Array.isArray(data) && data.length > 0) found = true;
    } catch (e) {
      logDb("update_status", e);
    }
  }

  const lead = await diskRead(reference);
  if (lead) {
    lead.status = status;
    if (await diskWrite(lead)) found = true;
  }
  return found;
}

/**
 * Todas las solicitudes, la más reciente primero: las de Supabase más las que solo existen en disco (por ejemplo, las de antes de esta
 * migración), sin duplicados por referencia (gana Supabase). Las que solo están en disco se copian a Supabase si la base responde, para
 * que sobrevivan al próximo despliegue; es idempotente y no sobrescribe nada.
 */
export async function listLeads(nowMs: number = Date.now()): Promise<StoredLead[]> {
  const [fromDb, fromDisk] = await Promise.all([dbList(), diskList()]);
  const byRef = new Map<string, StoredLead>();
  for (const l of fromDisk) byRef.set(l.reference, l);
  for (const l of fromDb ?? []) byRef.set(l.reference, l);
  if (fromDb) {
    const known = new Set(fromDb.map((l) => l.reference));
    await dbBackfill(fromDisk.filter((l) => !known.has(l.reference) && !isExpired(l, nowMs)));
  }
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

async function dbBackfill(leads: StoredLead[]): Promise<void> {
  const c = db();
  if (!c || leads.length === 0) return;
  try {
    const { error } = await c.from(TABLE).upsert(leads.map(toRow), { onConflict: "reference", ignoreDuplicates: true });
    if (error) logDb("backfill", error);
  } catch (e) {
    logDb("backfill", e);
  }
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
  for (const lead of await diskList()) {
    if (!isExpired(lead, nowMs)) continue;
    try {
      await unlink(/*turbopackIgnore: true*/ fileOf(lead.reference));
      n++;
    } catch {
      console.error("lead_disk_failed", "purge");
    }
  }
  return n;
}
