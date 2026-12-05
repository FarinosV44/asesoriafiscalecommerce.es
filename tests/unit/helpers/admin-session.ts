import { FakeDb } from "./fake-supabase";

/**
 * Sesiones simuladas para probar la guarda de /admin (U8): un cliente de sesión de Supabase falso (getUser, getClaims y la
 * lectura de su fila de staff por RLS) y un cliente de servicio falso (FakeDb) que registra toda llamada. Las pruebas
 * simulan `@/lib/supabase/server` con ellos y comprueban que, sin admin con segundo factor reciente, el servicio no se toca.
 */
const HOUR = 3600;
export const NOW_S = Math.floor(Date.now() / 1000);
export const iso = (sec: number) => new Date(sec * 1000).toISOString();

export interface Scenario {
  name: string;
  /** Sin cliente de sesión (Supabase sin configurar). */
  noSession?: true;
  /** Sin usuario (anónimo). */
  anonymous?: true;
  emailConfirmed?: boolean;
  staff?: { role: string; active: boolean; totp_factor_id: string | null } | null;
  aal?: "aal1" | "aal2";
  /** Segundos desde el último TOTP superado; null = el JWT no lo indica. */
  totpAgeS?: number | null;
  /** Identificadores de los factores TOTP verificados del usuario; null = sin factor. Por defecto, solo el vinculado. */
  factorIds?: string[] | null;
}

/** Factor TOTP vinculado a la fila de staff al conceder el rol (staff.totp_factor_id). */
export const BOUND_FACTOR = "f0000000-0000-4000-8000-00000000000b";
const base = { emailConfirmed: true, aal: "aal2", totpAgeS: 60 } as const;
const staffRow = (role: string, active = true, totp_factor_id: string | null = BOUND_FACTOR) => ({ role, active, totp_factor_id });

/** Quien SÍ entra: administrador activo, factor anterior al rol, aal2 con un TOTP de hace un minuto. */
export const ADMIN_OK: Scenario = { name: "admin con aal2", staff: staffRow("admin") };

/** Todo lo que NO debe entrar. */
export const DENIED: Scenario[] = [
  { name: "sin Supabase", noSession: true },
  { name: "anónimo", anonymous: true },
  { name: "cliente sin fila de staff", staff: null },
  { name: "personal de soporte con aal2", staff: staffRow("support") },
  { name: "profesional con aal2", staff: staffRow("professional") },
  { name: "administrador desactivado", staff: staffRow("admin", false) },
  { name: "administrador con correo sin confirmar", staff: staffRow("admin"), emailConfirmed: false },
  { name: "administrador con un segundo factor TOTP inscrito después del rol", staff: staffRow("admin"), factorIds: [BOUND_FACTOR, "f0000000-0000-4000-8000-0000000000e1"] },
  { name: "administrador cuyo único factor no es el vinculado", staff: staffRow("admin"), factorIds: ["f0000000-0000-4000-8000-0000000000e1"] },
  { name: "administrador con la fila de staff sin factor vinculado", staff: staffRow("admin", true, null) },
  { name: "administrador sin ningún factor", staff: staffRow("admin"), factorIds: null },
  { name: "administrador con sesión aal1 (sin segundo factor)", staff: staffRow("admin"), aal: "aal1", totpAgeS: null },
  { name: "administrador aal2 con el TOTP de hace 13 horas", staff: staffRow("admin"), totpAgeS: 13 * HOUR },
  { name: "administrador aal2 sin marca de tiempo del TOTP", staff: staffRow("admin"), totpAgeS: null },
];

export interface Harness {
  db: FakeDb;
  /** Llamadas al cliente de servicio (rpc o from) desde que se creó el arnés. */
  serviceTouched: () => boolean;
  createSessionClient: () => Promise<unknown>;
  createServiceClient: () => unknown;
}

export function harness(s: Scenario): Harness {
  const db = new FakeDb();
  let touched = false;
  const service = {
    rpc: (name: string, args?: Record<string, unknown>) => {
      touched = true;
      return db.rpc(name, args);
    },
    from: (name: string) => {
      touched = true;
      return db.from(name);
    },
  };
  const factors = (s.factorIds === undefined ? [BOUND_FACTOR] : (s.factorIds ?? [])).map((id) => ({ id, factor_type: "totp", status: "verified", created_at: iso(NOW_S - 30 * 24 * HOUR) }));
  const user = { id: "00000000-0000-4000-8000-0000000000aa", email: "admin@example.test", email_confirmed_at: s.emailConfirmed === false ? null : iso(NOW_S - 30 * 24 * HOUR), factors };
  const totpAge = s.totpAgeS === undefined ? base.totpAgeS : s.totpAgeS;
  const amr = totpAge === null ? [{ method: "password" }] : [{ method: "password", timestamp: NOW_S - totpAge - 5 }, { method: "totp", timestamp: NOW_S - totpAge }];
  const session = {
    auth: {
      getUser: async () => ({ data: { user: s.anonymous ? null : user }, error: null }),
      getClaims: async () => ({ data: { claims: { aal: s.aal ?? base.aal, amr, session_id: "s1" } }, error: null }),
    },
    from: (table: string) => {
      if (table !== "staff") throw new Error(`la guarda solo debe leer staff, no ${table}`);
      return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: s.staff ?? null, error: null }) }) }) };
    },
  };
  return {
    db,
    serviceTouched: () => touched,
    createSessionClient: async () => (s.noSession ? null : session),
    createServiceClient: () => service,
  };
}
