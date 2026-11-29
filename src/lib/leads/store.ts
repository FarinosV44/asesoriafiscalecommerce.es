import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Lead } from "./schema";

export type StoredLead = Lead & {
  reference: string;
  receivedAt: string;
  status: "nuevo" | "contactado" | "presupuestado" | "ganado" | "perdido";
  notification: { team: string; client: string };
};

const dir = () => path.resolve(/*turbopackIgnore: true*/ process.env.LEADS_DIR ?? "./data/leads");

export function newReference(now = new Date()): string {
  const d = now.toISOString().slice(0, 10).replaceAll("-", "");
  const r = randomBytes(3).toString("hex").toUpperCase();
  return `ECC-${d}-${r}`;
}

/** Se guarda antes de enviar el correo: si el correo falla, la solicitud no se pierde. */
export async function saveLead(lead: StoredLead): Promise<void> {
  await mkdir(/*turbopackIgnore: true*/ dir(), { recursive: true, mode: 0o700 });
  await writeFile(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ dir(), `${lead.reference}.json`), JSON.stringify(lead, null, 2), { mode: 0o600 });
}

export async function updateNotification(reference: string, notification: StoredLead["notification"]) {
  const file = path.join(/*turbopackIgnore: true*/ dir(), `${reference}.json`);
  const lead = JSON.parse(await readFile(/*turbopackIgnore: true*/ file, "utf8")) as StoredLead;
  lead.notification = notification;
  await writeFile(/*turbopackIgnore: true*/ file, JSON.stringify(lead, null, 2), { mode: 0o600 });
}

export const leadStatuses = ["nuevo", "contactado", "presupuestado", "ganado", "perdido"] as const satisfies readonly StoredLead["status"][];

const isReference = (r: string) => /^ECC-\d{8}-[0-9A-F]{6}$/.test(r);

/** Una solicitud por referencia, o null. La referencia se valida antes de tocar el disco. */
export async function getLead(reference: string): Promise<StoredLead | null> {
  if (!isReference(reference)) return null;
  try {
    return JSON.parse(await readFile(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ dir(), `${reference}.json`), "utf8")) as StoredLead;
  } catch {
    return null;
  }
}

/** Cambia el estado comercial de una solicitud (panel de superadmin). */
export async function updateStatus(reference: string, status: StoredLead["status"]): Promise<boolean> {
  const lead = await getLead(reference);
  if (!lead || !leadStatuses.includes(status)) return false;
  lead.status = status;
  await writeFile(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ dir(), `${reference}.json`), JSON.stringify(lead, null, 2), { mode: 0o600 });
  return true;
}

export async function listLeads(): Promise<StoredLead[]> {
  try {
    const files = (await readdir(/*turbopackIgnore: true*/ dir())).filter((f) => /^ECC-\d{8}-[0-9A-F]{6}\.json$/.test(f));
    const leads = await Promise.all(files.map(async (f) => JSON.parse(await readFile(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ dir(), f), "utf8")) as StoredLead));
    return leads.sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  } catch {
    return [];
  }
}
