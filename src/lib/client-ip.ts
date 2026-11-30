/**
 * IP del cliente para los límites de uso (`/api/leads`, `/api/mcp`). Solo servidor (usa `node:net`).
 *
 * `X-Forwarded-For` lo puede escribir cualquiera: lo que envía el cliente va a la izquierda y cada proxy añade a la
 * derecha la dirección que ve. Por eso no se toma la primera entrada, sino la que añadió el último proxy de confianza:
 * la que está `TRUSTED_PROXY_HOPS` posiciones desde la derecha (1 por defecto: un solo proxy delante, el de la plataforma).
 * Con 0 no se confía en `X-Forwarded-For` y se usa solo `X-Real-IP`. Cómo encadena Hostinger sus proxies no está
 * verificado: si hay dos saltos de confianza (CDN y proxy), hay que fijar TRUSTED_PROXY_HOPS=2 en el entorno.
 *
 * El resultado es siempre una dirección válida (`net.isIP`), nunca texto del cliente: una cabecera inválida cae en
 * «unknown» y no crea claves nuevas. IPv6 se agrupa por /64 (un cliente suele tener un /64 entero) y la IPv4 mapeada
 * (`::ffff:a.b.c.d`) se reduce a IPv4. Sin ninguna cabecera (desarrollo local) devuelve «local».
 *
 * A prueba de fallos: si la cadena de proxies no es la supuesta (CDN y proxy con dos saltos, solo `X-Real-IP`, direcciones
 * internas), la clave sería la de un proxy y compartiría cubo todo el mundo: cinco peticiones basura bloquearían el
 * formulario a todos. Por eso `limitIp` devuelve `null` cuando la clave es loopback, privada (RFC 1918, CGNAT, ULA,
 * link-local), «unknown» o «local»: no se aplica el límite por IP a esa petición (el formulario conserva honeypot y tiempo
 * mínimo) y se avisa en el registro, sin la IP, como mucho una vez por minuto.
 */
import { isIP } from "node:net";

const MAX_HEADER = 400;
const MAX_ENTRIES = 20;

type Env = Record<string, string | undefined>;

const HOPS = /^[0-5]$/;

/** Saltos de confianza: un dígito de 0 a 5; cualquier otro valor (no vacío) se ignora con un aviso al arrancar y vale 1. */
function hops(env: Env): number {
  const v = env.TRUSTED_PROXY_HOPS;
  return v !== undefined && HOPS.test(v) ? Number(v) : 1;
}

if (process.env.TRUSTED_PROXY_HOPS && !HOPS.test(process.env.TRUSTED_PROXY_HOPS))
  console.warn("TRUSTED_PROXY_HOPS no es un dígito de 0 a 5: se usa 1. Revisa la variable de entorno.");

/** Quita corchetes y puerto de `a.b.c.d:80`, `[::1]:80` y `[::1]`. */
function bare(raw: string): string {
  const s = raw.trim();
  const v6 = /^\[([^\]]+)\](?::\d+)?$/.exec(s);
  if (v6) return v6[1];
  const v4 = /^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(s);
  return v4 ? v4[1] : s;
}

/** Expande IPv6 a ocho grupos de 16 bits (admite `::` y cola IPv4). Null si no es válida. */
function groups(addr: string): number[] | null {
  const zone = addr.indexOf("%");
  let a = zone >= 0 ? addr.slice(0, zone) : addr;
  const tail4 = /(\d{1,3}(?:\.\d{1,3}){3})$/.exec(a);
  if (tail4) {
    const o = tail4[1].split(".").map(Number);
    if (o.some((x) => x > 255)) return null;
    a = a.slice(0, tail4.index) + ((o[0] << 8) | o[1]).toString(16) + ":" + ((o[2] << 8) | o[3]).toString(16);
  }
  const [head, rest, extra] = a.split("::");
  if (extra !== undefined) return null;
  const h = head ? head.split(":") : [];
  const r = rest === undefined ? [] : rest ? rest.split(":") : [];
  const missing = 8 - h.length - r.length;
  if (rest === undefined ? h.length !== 8 : missing < 1) return null;
  const all = [...h, ...Array(rest === undefined ? 0 : missing).fill("0"), ...r].map((g) => Number.parseInt(g, 16));
  return all.length === 8 && all.every((g) => Number.isInteger(g) && g >= 0 && g <= 0xffff) ? all : null;
}

function normalise(raw: string | undefined): string {
  if (!raw || raw.length > 64) return "unknown";
  const s = bare(raw);
  const kind = isIP(s);
  if (kind === 4) return s.split(".").map(Number).join(".");
  if (kind !== 6) return "unknown";
  const g = groups(s);
  if (!g) return "unknown";
  // ::ffff:a.b.c.d (IPv4 mapeada)
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return `${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`;
  return `${g.slice(0, 4).map((x) => x.toString(16)).join(":")}::/64`;
}

/** ¿Es una clave de cliente que identifica a una persona y no a un proxy o a una red interna? */
export function isPublicClientKey(key: string): boolean {
  if (key === "unknown" || key === "local") return false;
  const v4 = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(key);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 100 && b >= 64 && b <= 127) return false; // CGNAT 100.64.0.0/10
    if (a === 169 && b === 254) return false; // link-local
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    return true;
  }
  const g = key.replace(/::\/64$/, "").split(":").map((x) => Number.parseInt(x, 16));
  if (g.length !== 4 || g.some((x) => !Number.isInteger(x))) return false;
  if (g.every((x) => x === 0)) return false; // :: y ::1
  if ((g[0] & 0xfe00) === 0xfc00) return false; // ULA fc00::/7
  if ((g[0] & 0xffc0) === 0xfe80) return false; // link-local fe80::/10
  return true;
}

export function clientIp(headers: Headers, env: Env = process.env): string {
  const n = hops(env);
  const real = headers.get("x-real-ip");
  const xff = headers.get("x-forwarded-for");
  if (n > 0 && xff) {
    // Solo importa el final de la cabecera, que es lo que añadió el proxy; el resto lo escribe el cliente.
    const parts = xff.slice(-MAX_HEADER).split(",").slice(-MAX_ENTRIES);
    const key = normalise(parts[Math.max(0, parts.length - n)]);
    // Next rellena X-Forwarded-For con la dirección del socket, que puede ser la de un proxy interno: con una sola entrada
    // no pública y un X-Real-IP público (lo pone la plataforma, no hay otra cadena), vale X-Real-IP.
    if (parts.length === 1 && !isPublicClientKey(key) && real) {
      const alt = normalise(real);
      if (isPublicClientKey(alt)) return alt;
    }
    return key;
  }
  return real ? normalise(real) : "local";
}

let lastWarn = 0;

/** Clave de límite por IP, o `null` si no hay una IP identificable (fail-open con aviso, como mucho una vez por minuto y sin la IP). */
export function limitIp(headers: Headers, env: Env = process.env, now = Date.now()): string | null {
  const key = clientIp(headers, env);
  if (isPublicClientKey(key)) return key;
  if (now - lastWarn >= 60_000) {
    lastWarn = now;
    console.warn("rate_limit_skipped: IP del cliente no identificable (¿cadena de proxies distinta de la supuesta?). Revisa TRUSTED_PROXY_HOPS.");
  }
  return null;
}
