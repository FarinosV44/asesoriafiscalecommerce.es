type Entry = { times: number[]; windowMs: number };
const hits = new Map<string, Entry>();

/** Con más claves que esto se barren las que ya no cuentan, para que el mapa no crezca sin límite con muchas IP distintas. */
const SWEEP_ABOVE = 10_000;

/** Límite simple en memoria por instancia: suficiente para frenar envíos masivos desde una IP. */
export function allow(key: string, max = 5, windowMs = 10 * 60_000, now = Date.now()): boolean {
  if (hits.size > SWEEP_ABOVE) sweep(now);
  const recent = (hits.get(key)?.times ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    hits.set(key, { times: recent, windowMs });
    return false;
  }
  recent.push(now);
  hits.set(key, { times: recent, windowMs });
  return true;
}

function sweep(now: number) {
  for (const [key, e] of hits) if (!e.times.some((t) => now - t < e.windowMs)) hits.delete(key);
}

/** Solo para pruebas: número de claves guardadas. */
export const rateLimitSize = () => hits.size;
