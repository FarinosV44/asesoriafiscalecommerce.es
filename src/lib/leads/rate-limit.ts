/**
 * Límite de uso en memoria, por instancia: suficiente para frenar envíos masivos desde una IP. Ventana fija por clave
 * (contador y fin de ventana): cada llamada cuesta O(1). Las caducadas se barren como mucho una vez por minuto.
 *
 * AMBITOS SEPARADOS (R1, D-077). Antes había UN mapa compartido de 50.000 claves que expulsaba la más antigua: una avalancha de
 * claves nuevas de un ámbito (p. ej. `lead:<IPv6 /64>` variando la IP) devolvía el cupo a TODOS los demás limitadores (registro,
 * recuperación, correo, escrituras de la app). Ahora el ámbito de una clave es lo que va antes de los primeros «:» (`lead`,
 * `registration-write`, `auth-email_day`…; una clave sin «:» es su propio ámbito) y cada ámbito tiene su mapa con su tope de claves:
 * lo que ocurra en uno no toca a los otros.
 *
 * Qué pasa cuando un mapa se llena (política del ámbito, `SCOPES` abajo):
 *  - `deny` (alto valor: acceso, escrituras por usuario de la app, cobro, ofertas, Basic Auth, calendario): primero se descartan las
 *    CADUCADAS; si siguen todas vivas, las claves NUEVAS se deniegan (falla cerrado). Nunca se expulsa una clave viva, así que una
 *    avalancha no devuelve el cupo a quien estaba limitado. Las claves que ya existían siguen contando con normalidad.
 *  - `evict` (formularios y herramientas públicas anónimas: `lead`, `mcp*`): se expulsa la más antigua, como siempre. Un ámbito
 *    desconocido (que ninguna unidad ha clasificado) también, pero aislado de los demás; tests/unit/rate-limit-isolation.test.ts
 *    obliga a clasificar todo `allow("ámbito:…")` del código.
 *
 * Un reinicio del proceso vacía todo esto: lo que no puede perderse (el tope diario por dirección de los correos de acceso) se
 * comprueba además contra la base de datos (`auth_access_sends_today`, src/server/auth/email-access.ts).
 */
type Entry = { count: number; resetAt: number };

export const MAX_KEYS = 50_000;
const SWEEP_EVERY_MS = 60_000;
/** Con el mapa lleno de un ámbito `deny`, como mucho un barrido completo por segundo (una avalancha no puede costar O(n) por llamada). */
const FORCED_SWEEP_EVERY_MS = 1_000;
const WARN_EVERY_MS = 60_000;
/** Ámbitos distintos que puede crear el proceso: los nombres salen del código, no de la entrada; el tope es solo un cinturón. */
const MAX_SCOPES = 64;

export type WhenFull = "evict" | "deny";
export interface ScopePolicy {
  whenFull: WhenFull;
  maxKeys: number;
  /** `true` = el ámbito está clasificado en `SCOPES` (o por regla); `false` = ámbito desconocido con la política por defecto. */
  explicit: boolean;
}

/** Públicos y anónimos: expulsan la más antigua (un formulario no puede dejar de atender a IP nuevas). */
const EVICT_SCOPES = new Set([
  "lead",
  "mcp",
  "mcp-day",
  "mcp-link",
  "mcp-anon",
  "mcp-anon-link",
  // Acceso: claves que elige el anónimo (la dirección). Con «deny», 50.000 direcciones inventadas dejaban sin alta ni recuperación
  // a todo el mundo durante 24 h (auditoría R1, F1). El tope por dirección lo garantiza la base (`auth_access_sends_today`), que
  // no se vacía; una sola IP no puede vaciar su propio `ip_email` (20 claves por hora).
  "auth-ip_email",
  "auth-email",
  "auth-email_strict",
  "auth-email_day",
  // Contadores de fallos que se anotan con `allow` y se consultan con `exhausted`: con «deny» y el mapa lleno, el fallo de una IP
  // nueva no se anotaba y nunca llegaba a bloquearse (F2).
  "basic-auth",
  "calendar-feed-miss",
  "calendar-feed-malformed",
  // Consulta pública de una invitación (TEAM): la clave `ip:<IP>` la elige el anónimo (IPv6 variable). Con «deny», una avalancha de
  // IP nuevas llenaba el mapa y dejaba sin consulta a las IP legítimas y a `user:<titular>`, que comparte ámbito precisamente para
  // que una avalancha anónima no impida ver la invitación. El tope global (600/min) sigue en la misma clave `global`.
  "invitation-lookup",
  // Comprobador público de NIF-IVA en el VIES (D-097): la clave `ip:<IP>` la elige el anónimo. El tope global (`vies-global`) protege el
  // servicio de la Comisión y al equipo; con «deny» una avalancha de IP nuevas lo dejaría sin cupo para las legítimas.
  // Enlace público de la oferta (O3, D-093): consulta y marca de «vista» con clave `ip:<IP>` elegida por el anónimo; mismo criterio
  // que `invitation-lookup` (con «deny» una avalancha de IP nuevas dejaría sin consulta al destinatario). El tope global sigue en `global`.
  "offer-lookup",
  "offer-view",
  "vies-check",
  "vies-global",
  "vies-global-day",
]);
/** Alto valor: fallan cerrado cuando se llenan. Además, todo `auth-*` y todo `*-write` (escrituras de la app por usuario). */
const DENY_SCOPES = new Set([
  "account-security",
  "profile-update",
  "entity-switch",
  "service-request",
  "case-message",
  "calendar-action",
  "calendar-feed-change",
  "calendar-feed",
  "calendar-feed-malformed-global",
  "calendar-feed-unknown-lookup",
  "billing",
  "offers",
  // Usuarios de la empresa (TEAM): escrituras por titular con sesión.
  "team-action",
  "invitation-accept",
  // Aceptar o pagar una oferta (O3): por persona con sesión; la clave no la elige un anónimo.
  "offer-action",
  // Ventas (D7): subida de CSV por titular con sesión verificada (`sales-write` ya entra por `-write`). No cuenta fallos ni la
  // clave la elige un anónimo: falla cerrado.
  "sales-upload",
  // Documentos (D8): subida, descarga, edición y borrado por titular con sesión verificada y 2FA; la clave no la elige un anónimo.
  "doc-upload",
  "doc-action",
  // Descargas de informes en CSV (REPORTS): por titular con sesión verificada; falla cerrado.
  "report-export",
]);
const DENY_PATTERNS = [/^auth-/, /-write$/];

/** Política de un ámbito (el prefijo de la clave). */
export function scopePolicy(scope: string): ScopePolicy {
  if (EVICT_SCOPES.has(scope)) return { whenFull: "evict", maxKeys: MAX_KEYS, explicit: true };
  if (DENY_SCOPES.has(scope) || DENY_PATTERNS.some((p) => p.test(scope))) return { whenFull: "deny", maxKeys: MAX_KEYS, explicit: true };
  return { whenFull: "evict", maxKeys: MAX_KEYS, explicit: false };
}

interface Store {
  name: string;
  policy: ScopePolicy;
  hits: Map<string, Entry>;
  lastForcedSweep: number;
  lastWarn: number;
}

const stores = new Map<string, Store>();
let overflow: Store | null = null;
let lastSweep = 0;

const scopeOf = (key: string) => {
  const i = key.indexOf(":");
  return i < 0 ? key : key.slice(0, i);
};

const newStore = (name: string, policy: ScopePolicy): Store => ({ name, policy, hits: new Map(), lastForcedSweep: 0, lastWarn: 0 });

function storeFor(key: string): Store {
  const scope = scopeOf(key);
  const found = stores.get(scope);
  if (found) return found;
  if (stores.size >= MAX_SCOPES) return (overflow ??= newStore("(overflow)", { whenFull: "deny", maxKeys: MAX_KEYS, explicit: false }));
  const s = newStore(scope, scopePolicy(scope));
  stores.set(scope, s);
  return s;
}

/** `false` = límite excedido en la ventana actual (o, en un ámbito de alto valor lleno de claves vivas, clave nueva denegada). */
export function allow(key: string, max = 5, windowMs = 10 * 60_000, now = Date.now()): boolean {
  if (now - lastSweep >= SWEEP_EVERY_MS) sweepAll(now);
  const s = storeFor(key);
  const e = s.hits.get(key);
  if (!e || now >= e.resetAt) {
    if (!e && s.hits.size >= s.policy.maxKeys) {
      if (s.policy.whenFull === "evict") {
        evictOldest(s);
      } else {
        if (now - s.lastForcedSweep >= FORCED_SWEEP_EVERY_MS) {
          s.lastForcedSweep = now;
          sweepStore(s, now);
        }
        if (s.hits.size >= s.policy.maxKeys) {
          warnFull(s, now);
          return false;
        }
      }
    }
    // Se reinserta para que el orden del mapa sea el de la última ventana abierta (la más antigua, primero).
    s.hits.delete(key);
    s.hits.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (e.count >= max) return false;
  e.count++;
  return true;
}

/**
 * ¿Ya se ha agotado el cupo de esta clave en la ventana actual? No cuenta como uso ni crea claves: sirve para bloquear antes de
 * comprobar algo (p. ej. una contraseña) y anotar con `allow` solo los fallos.
 */
export function exhausted(key: string, max: number, now = Date.now()): boolean {
  const e = stores.get(scopeOf(key))?.hits.get(key) ?? overflow?.hits.get(key);
  return !!e && now < e.resetAt && e.count >= max;
}

function sweepStore(s: Store, now: number) {
  for (const [key, e] of s.hits) if (now >= e.resetAt) s.hits.delete(key);
}

function sweepAll(now: number) {
  lastSweep = now;
  for (const s of stores.values()) sweepStore(s, now);
  if (overflow) sweepStore(overflow, now);
}

function evictOldest(s: Store) {
  const oldest = s.hits.keys().next();
  if (!oldest.done) s.hits.delete(oldest.value);
}

/** Aviso (sin claves: pueden llevar IP o correos) de que un ámbito de alto valor está lleno y deniega las claves nuevas. */
function warnFull(s: Store, now: number) {
  if (now - s.lastWarn < WARN_EVERY_MS) return;
  s.lastWarn = now;
  console.warn(JSON.stringify({ event: "rate_limit_scope_full", scope: s.name, maxKeys: s.policy.maxKeys }));
}

/** Solo para pruebas: número de claves guardadas (suma de todos los ámbitos). */
export const rateLimitSize = () => {
  let n = overflow?.hits.size ?? 0;
  for (const s of stores.values()) n += s.hits.size;
  return n;
};

/** Solo para pruebas: claves guardadas de un ámbito. */
export const rateLimitScopeSize = (scope: string) => stores.get(scope)?.hits.size ?? 0;

/** Solo para pruebas: vacía todos los ámbitos (lo que haría un reinicio del proceso). */
export function resetRateLimits() {
  stores.clear();
  overflow = null;
  lastSweep = 0;
}
