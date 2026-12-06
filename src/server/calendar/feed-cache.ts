/**
 * Memoria de resúmenes de secretos que la base de datos reconoció hace poco (unidad D6, auditoría H1). Por proceso, LRU con
 * caducidad y tamaño acotado (los resúmenes de 64 caracteres hex ocupan unos cientos de bytes: 5000 son un par de MB).
 *
 * Solo sirve para DECIDIR si una petición puede llegar a la base de datos cuando la IP agotó sus fallos: NUNCA se sirve el archivo
 * desde aquí. La base se consulta en cada descarga (revocar, sustituir o dejar de ser miembro surte efecto en la petición
 * siguiente) y un resumen que la base ya no reconoce se quita de la memoria. Solo entran resúmenes que la base resolvió con éxito,
 * así que un atacante no puede llenarla con secretos inventados.
 */
export const FEED_KNOWN_MAX = 5000;
export const FEED_KNOWN_TTL_MS = 7 * 24 * 60 * 60_000;

export interface KnownHashes {
  /** ¿Lo reconoció la base hace menos del TTL? Consultar mantiene vivo el elemento frente al desalojo, pero no alarga su caducidad. */
  has(tokenHash: string): boolean;
  add(tokenHash: string): void;
  remove(tokenHash: string): void;
  size(): number;
}

export function createKnownHashes(opts: { max?: number; ttlMs?: number; now?: () => number } = {}): KnownHashes {
  const max = Math.max(1, opts.max ?? FEED_KNOWN_MAX);
  const ttl = opts.ttlMs ?? FEED_KNOWN_TTL_MS;
  const now = opts.now ?? Date.now;
  const seen = new Map<string, number>(); // resumen → instante en que la base lo reconoció; el orden del mapa es el de uso (el más reciente, al final)
  return {
    has(h) {
      const at = seen.get(h);
      if (at === undefined) return false;
      if (now() - at >= ttl) {
        seen.delete(h);
        return false;
      }
      seen.delete(h);
      seen.set(h, at);
      return true;
    },
    add(h) {
      seen.delete(h);
      seen.set(h, now());
      while (seen.size > max) {
        const oldest = seen.keys().next();
        if (oldest.done) break;
        seen.delete(oldest.value);
      }
    },
    remove(h) {
      seen.delete(h);
    },
    size: () => seen.size,
  };
}
