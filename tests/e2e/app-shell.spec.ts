import { minimalPdf } from "../unit/helpers/pdf-xref";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { expectMenuFits, expectSelected, openSelect, pickOption } from "./helpers/premium-select";

/**
 * Área privada /app/ (ECC-U6, D-062, D-066): marco, Inicio, Ajustes, Seguridad, incorporación y 404. Con sesión: no hay Supabase
 * real, así que el spec levanta un Supabase simulado en el puerto 54399 (el mismo que el de auth-platform.spec.ts) con lo mínimo
 * de GoTrue (`/auth/v1/user`, `/logout`, `/factors…`) y de PostgREST (`/rest/v1/profiles`). Lo usan el servidor de Next (que valida
 * la sesión en el proxy, el layout y las acciones) y el navegador (cliente de MFA). La sesión es una cookie `sb-127-auth-token` con
 * un JWT sin firma válida: el cliente de Supabase solo verifica la firma con claves asimétricas; este JWT es HS256, así que
 * `getClaims` cae a `getUser` y confía en el simulado.
 * Servidor: compilado con NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54399, NEXT_PUBLIC_SUPABASE_ANON_KEY=cualquier-valor y
 * NEXT_PUBLIC_AUTH_GOOGLE_ENABLED=true; puerto 3241 (E2E_BASE_URL=http://localhost:3241).
 */
// Puertos por defecto; con E2E_BASE_URL y E2E_MOCK_PORT se usan otros libres (el servidor se compila con el mismo puerto del simulado).
const ORIGIN = (process.env.E2E_BASE_URL ?? "http://localhost:3241").replace(/[/]$/, "");
const PORT = Number(process.env.E2E_MOCK_PORT ?? 54399);
const FACTOR_ID = "11111111-2222-4333-8444-555555555555";
const USER_ID = "00000000-0000-4000-8000-0000000000a1";
/** Clave de servicio del servidor de Next en estas pruebas (SUPABASE_SERVICE_ROLE_KEY): solo con ella se escribe en el bucket (D8, F3). */
const SERVICE_KEY = process.env.E2E_SERVICE_KEY ?? "e2e-service-role-key";
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };

test.use({ locale: "en-US" });
test.describe.configure({ mode: "serial" });

// ── Supabase simulado ─────────────────────────────────────────────────────────────────────────────────────────────────────────
interface Mock {
  user: Record<string, unknown>;
  profile: Record<string, unknown> | null;
  aal: "aal1" | "aal2";
  patches: Array<Record<string, unknown>>;
  passwordPuts: Array<Record<string, unknown>>;
  recovers: Array<Record<string, unknown>>;
  failLogout: boolean;
  logouts: string[];
  factorCalls: string[];
  userRequests: number;
  /** Factores cuyo `verify` falla aunque el código sea el bueno (el código es de otro factor). */
  badFactors: string[];
  /** Empresas (D4): pertenencias del titular con la fila de `entities` incrustada. */
  members: Array<{ role: string; entity: MockEntity }>;
  entityPatches: Array<{ id: string; patch: Record<string, unknown> }>;
  creates: Array<Record<string, unknown>>;
  /** Con un valor, `create_entity` falla con `plan_limit:entities` al llegar a ese número de empresas propias. */
  entityLimit: number | null;
  /** Registros por país de la empresa activa (D5): filas completas de `country_registrations`. */
  registrations: Array<Record<string, unknown>>;
  /** Ventas OSS y recordatorios propios que lee Inicio (D5). */
  sales: Array<Record<string, unknown>>;
  customDeadlines: Array<Record<string, unknown>>;
  /** Escrituras recibidas sobre `country_registrations` (D5), para comprobar lo que el servidor envía. */
  regWrites: Array<{ op: "insert" | "update" | "delete"; body?: Record<string, unknown>; id?: string }>;
  /** Factor al que está atada la sesión tras un `verify` (regla de GoTrue: retirarlo baja la sesión a aal1). */
  boundFactor: string | null;
  /** Documentos (D8): filas de `documents`, objetos del bucket `entity-documents` y registro de llamadas. */
  docs: MockDoc[];
  objects: Map<string, { bytes: Buffer; contentType: string }>;
  docLog: string[];
  /** `document_register` falla con este mensaje (p. ej. `plan_limit:storageMb`). */
  registerError: string | null;
  failObjectUpload: boolean;
  failSign: boolean;
  /** Usuarios de la empresa (TEAM): lo que devuelven las funciones `team_*` y las llamadas recibidas. */
  team: TeamMock;
}

interface MockDoc {
  id: string;
  entity_id: string;
  storage_path: string;
  title: string;
  category: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  created_at: string;
  expires_on: string | null;
  uploaded_by: string | null;
  uploaded_by_staff: boolean;
  evidence: boolean;
  engagement_id: string | null;
}

/** Servicios (D9): solicitudes, mensajes, encargos y contacto que sirve el simulado, y lo que la app escribe. */
interface SvcCase {
  id: string;
  entity_id: string;
  client_id: string;
  service_id: string;
  title: string;
  status: string;
  created_at: string;
  updated_at: string;
}
interface SvcMessage {
  id: string;
  case_id: string;
  author_id: string | null;
  /** Lo fija la base al insertar (D9): client, staff o system. */
  author_kind: "client" | "staff" | "system";
  body: string;
  created_at: string;
}
interface SvcState {
  cases: SvcCase[];
  messages: SvcMessage[];
  engagements: Array<Record<string, unknown>>;
  contacts: Array<Record<string, unknown>>;
  /** Parámetros de cada `open_client_case` recibido. */
  opened: Array<Record<string, unknown>>;
  /** Cuerpos de cada mensaje insertado en `case_messages`. */
  inserted: Array<Record<string, unknown>>;
  openError: { code: string; message: string } | null;
  failReads: boolean;
}
const emptySvc = (): SvcState => ({ cases: [], messages: [], engagements: [], contacts: [], opened: [], inserted: [], openError: null, failReads: false });
const svc: SvcState = emptySvc();

interface MockEntity {
  id: string;
  legal_name: string;
  country_of_establishment: string;
  vat_number: string | null;
  created_at: string;
  compliance_profile: Record<string, unknown>;
  intra_eu_operations: boolean | null;
  intrastat_obliged: boolean | null;
  profile_updated_at: string | null;
}

// ── Usuarios de la empresa (TEAM): estado y funciones `team_*` simuladas ──────────────────────────────────────────────────────────
const MEMBER_ANA = USER_ID;
const MEMBER_LUCIA = "00000000-0000-4000-8000-0000000000b2";
const MEMBER_PABLO = "00000000-0000-4000-8000-0000000000b3";
const MEMBER_CARLA = "00000000-0000-4000-8000-0000000000b4";
const INVITATION_PENDING = "10000000-0000-4000-8000-000000000001";
const INVITATION_EXPIRED = "10000000-0000-4000-8000-000000000002";
const INVITATION_REVOKED = "10000000-0000-4000-8000-000000000003";

interface TeamMember {
  user_id: string;
  role: string;
  joined_at: string;
  full_name: string | null;
  email: string | null;
  is_me: boolean;
}
interface TeamInvitation {
  id: string;
  role: string;
  email_hint: string;
  invited_by: string | null;
  resent_by: string | null;
  status: string;
  created_at: string;
  last_sent_at: string;
  expires_at: string;
  send_count: number;
}
interface TeamEvent {
  id: number;
  action: string;
  actor_id: string | null;
  target_user_id: string | null;
  invitation_id: string | null;
  role: string | null;
  created_at: string;
}
interface TeamMock {
  members: TeamMember[];
  invitations: TeamInvitation[];
  events: TeamEvent[];
  seats: { used: number; limit: number | null } | null;
  calls: Array<{ fn: string; args: Record<string, unknown> }>;
  /** Qué responde `team_accept`. */
  acceptMode: "ok" | "mismatch" | "unverified" | "expired" | "revoked" | "accepted" | "privacy" | "terms" | "seats" | "not_found" | "boom";
  lookups: number;
}

/** Tokens de prueba (43 caracteres base64url, la forma real): cada uno corresponde a una invitación simulada. */
const TOKENS = { ok: "k".repeat(43), evil: "e".repeat(43), expired: "x".repeat(43), revoked: "r".repeat(43), accepted: "a".repeat(43), unknown: "u".repeat(43), broken: "b".repeat(43) } as const;
/** Mismo secreto que el servidor de la prueba (TEAM_INVITE_TOKEN_SECRET): la base solo guarda el HMAC del token (src/server/team/token-hash.ts). */
const TEAM_SECRET = process.env.TEAM_INVITE_TOKEN_SECRET ?? "e2e-team-invite-secret-0123456789abcdef0123456789";
const teamHash = (v: string) => createHmac("sha256", TEAM_SECRET).update(`team-invite:v1:${v}`, "utf8").digest("hex");
const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");
const HASH_TO_KEY = new Map(Object.entries(TOKENS).map(([k, t]) => [teamHash(t), k as keyof typeof TOKENS]));

const hintOf = (email: string) => `${email[0]}•••@${email.slice(email.indexOf("@") + 1)}`;
const daysFromNow = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

function freshTeam(over: Partial<TeamMock> = {}): TeamMock {
  return {
    members: [
      { user_id: MEMBER_ANA, role: "owner", joined_at: "2026-12-01T10:00:00Z", full_name: "Ana Pérez", email: "ana@acme.example", is_me: true },
      { user_id: MEMBER_LUCIA, role: "admin", joined_at: "2026-12-02T09:00:00Z", full_name: "Lucía Weber", email: "lucia@acme.example", is_me: false },
      { user_id: MEMBER_PABLO, role: "member", joined_at: "2026-12-03T09:30:00Z", full_name: null, email: "pablo@acme.example", is_me: false },
    ],
    invitations: [
      { id: INVITATION_PENDING, role: "viewer", email_hint: "c•••@acme.example", invited_by: MEMBER_LUCIA, resent_by: null, status: "pending", created_at: "2026-12-05T10:00:00Z", last_sent_at: "2026-12-05T10:00:00Z", expires_at: daysFromNow(5), send_count: 1 },
      { id: INVITATION_EXPIRED, role: "member", email_hint: "o•••@old.example", invited_by: MEMBER_ANA, resent_by: null, status: "expired", created_at: "2026-11-20T10:00:00Z", last_sent_at: "2026-11-20T10:00:00Z", expires_at: "2026-11-27T10:00:00Z", send_count: 2 },
      { id: INVITATION_REVOKED, role: "viewer", email_hint: "r•••@gone.example", invited_by: null, resent_by: null, status: "revoked", created_at: "2026-12-04T10:00:00Z", last_sent_at: "2026-12-04T10:00:00Z", expires_at: daysFromNow(3), send_count: 1 },
    ],
    events: [
      { id: 4, action: "revoke", actor_id: null, target_user_id: null, invitation_id: INVITATION_REVOKED, role: null, created_at: "2026-12-05T11:00:00Z" },
      { id: 3, action: "invite", actor_id: MEMBER_LUCIA, target_user_id: null, invitation_id: INVITATION_PENDING, role: "viewer", created_at: "2026-12-05T10:00:00Z" },
      { id: 2, action: "accept", actor_id: MEMBER_PABLO, target_user_id: MEMBER_PABLO, invitation_id: null, role: "member", created_at: "2026-12-03T09:30:00Z" },
      { id: 1, action: "role_change", actor_id: MEMBER_ANA, target_user_id: MEMBER_LUCIA, invitation_id: null, role: "admin", created_at: "2026-12-02T09:10:00Z" },
    ],
    seats: { used: 4, limit: 5 },
    calls: [],
    acceptMode: "ok",
    lookups: 0,
    ...over,
  };
}

const ENTITY_A = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const ENTITY_B = "bbbbbbbb-bbbb-4bbb-8bbb-000000000002";
const ENTITY_FOREIGN = "cccccccc-cccc-4ccc-8ccc-000000000003";
const NEW_ENTITY = "dddddddd-dddd-4ddd-8ddd-000000000004";
const entityOf = (over: Partial<MockEntity> = {}): MockEntity => ({
  id: ENTITY_A,
  legal_name: "Acme Co.",
  country_of_establishment: "KR",
  vat_number: "KR1234567890",
  created_at: "2026-12-01T10:00:00Z",
  compliance_profile: {},
  intra_eu_operations: null,
  intrastat_obliged: null,
  profile_updated_at: null,
  ...over,
});

const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
function jwt(aal: "aal1" | "aal2"): string {
  const now = Math.floor(Date.now() / 1000);
  const amr = aal === "aal2" ? [{ method: "totp", timestamp: now - 5 }, { method: "password", timestamp: now - 10 }] : [{ method: "password", timestamp: now - 10 }];
  return `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: USER_ID, aud: "authenticated", role: "authenticated", aal, amr, session_id: "11111111-1111-4111-8111-111111111111", exp: now + 3600, iat: now })}.firma-de-prueba`;
}

const baseUser = (over: Record<string, unknown> = {}) => ({
  id: USER_ID,
  aud: "authenticated",
  role: "authenticated",
  email: "ana@acme.example",
  email_confirmed_at: "2025-01-01T00:00:00Z",
  phone: "",
  created_at: "2025-01-01T00:00:00Z",
  updated_at: "2025-01-01T00:00:00Z",
  last_sign_in_at: "2026-12-04T09:15:00Z",
  app_metadata: { provider: "email", providers: ["email", "google"] },
  user_metadata: {},
  identities: [],
  is_anonymous: false,
  factors: [] as unknown[],
  ...over,
});
const completeProfile = (over: Record<string, unknown> = {}) => ({
  id: USER_ID,
  full_name: "Ana Pérez",
  company_name: "Acme Co.",
  country_of_establishment: "KR",
  vat_number: "KR1234567890",
  onboarding_step: "done",
  privacy_accepted_at: "2026-12-01T10:00:00Z",
  privacy_policy_version: "2026-12-03",
  // LEGAL-2: aceptación vigente (TERMS_VERSION de src/content/site.ts) y declaración empresarial.
  terms_version: "2026-12-05",
  terms_accepted_at: "2026-12-05T10:00:00Z",
  business_declared_at: "2026-12-05T10:00:00Z",
  ...over,
});

const mock: Mock = { user: baseUser(), profile: completeProfile(), aal: "aal1", patches: [], passwordPuts: [], recovers: [], failLogout: false, logouts: [], factorCalls: [], userRequests: 0, badFactors: [], boundFactor: null, members: [], entityPatches: [], creates: [], entityLimit: null, registrations: [], sales: [], customDeadlines: [], regWrites: [], team: freshTeam(), docs: [], objects: new Map(), docLog: [], registerError: null, failObjectUpload: false, failSign: false };

// Calendario (D6): estado del simulado para registros, marcas, plazos propios, recordatorios y el enlace .ics.
interface Cal {
  registrations: Array<Record<string, unknown>>;
  /** `staff`: marca puesta por el personal de ECC (la sesión la ve pero no puede borrarla). */
  marks: Array<{ deadline_key: unknown; state: unknown; staff?: boolean }>;
  custom: Array<{ id: string; title: unknown; due_on: unknown; country: unknown; done_at: string | null; created_by?: string | null }>;
  prefs: Array<Record<string, unknown>>;
  feed: { hash: string; created_at: string; rotated_at: string | null; last_used_at: string | null } | null;
  writes: string[];
  /** Con un número, la alta de plazos propios falla con `hard_limit:custom_deadlines` al llegar a él. */
  customLimit: number;
  readOnly: boolean;
  feedFetches: number;
}
const todayMadrid = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/**
 * Las pantallas de D5 (Inicio, Países) y el calendario (D6) leen las mismas tablas. Fuera del bloque del calendario manda el estado
 * de D5 (`mock.registrations`, `mock.customDeadlines`, sin marcas); dentro (`calendarMode`, puesto por su beforeEach) manda `cal`.
 */
let calendarMode = false;
const cal: Cal = { registrations: [], marks: [], custom: [], prefs: [], feed: null, writes: [], customLimit: 200, readOnly: false, feedFetches: 0 };
function resetCal() {
  const t = todayMadrid();
  cal.registrations = [
    { id: "bbbbbbbb-bbbb-4bbb-8bbb-000000000001", country: "ES", kind: "oss_union", stream: null, status: "granted", granted_on: "2026-01-01", valid_until: null, representative: "none" },
    { id: "bbbbbbbb-bbbb-4bbb-8bbb-000000000002", country: "ES", kind: "vat", stream: null, status: "granted", granted_on: "2026-01-01", valid_until: null, representative: "none" },
  ];
  cal.marks = [];
  cal.custom = [
    { id: "cccccccc-cccc-4ccc-8ccc-000000000101", title: "Renew power of attorney", due_on: addDays(t, 3), country: "DE", done_at: null, created_by: USER_ID },
    { id: "cccccccc-cccc-4ccc-8ccc-000000000102", title: "Quarterly review with the adviser", due_on: addDays(t, 45), country: null, done_at: null, created_by: "dddddddd-dddd-4ddd-8ddd-000000000002" },
    { id: "cccccccc-cccc-4ccc-8ccc-000000000103", title: "Pay local fee", due_on: addDays(t, -3), country: "FR", done_at: null },
  ];
  cal.prefs = [];
  cal.feed = null;
  cal.writes = [];
  cal.customLimit = 200;
  cal.readOnly = false;
  cal.feedFetches = 0;
}

function reset(over: { user?: Record<string, unknown>; profile?: Record<string, unknown> | null; aal?: "aal1" | "aal2"; members?: Array<{ role: string; entity: MockEntity }>; entityLimit?: number | null; registrations?: Array<Record<string, unknown>>; sales?: Array<Record<string, unknown>>; customDeadlines?: Array<Record<string, unknown>>; team?: Partial<TeamMock>; docs?: MockDoc[]; svc?: Partial<SvcState> } = {}) {
  mock.docs = over.docs ?? [];
  mock.objects = new Map(mock.docs.map((d) => [d.storage_path, { bytes: Buffer.from("%PDF-1.7\n% prueba\n"), contentType: d.mime_type }]));
  mock.docLog = [];
  mock.registerError = null;
  mock.failObjectUpload = false;
  mock.failSign = false;
  mock.user = over.user ?? baseUser();
  mock.profile = over.profile === undefined ? completeProfile() : over.profile;
  // Por defecto, quien tiene empresa en su perfil ya tiene su primera empresa (D4); sin empresa en el perfil, ninguna.
  const p = mock.profile;
  mock.members = over.members ?? (p && p.company_name ? [{ role: "owner", entity: entityOf({ legal_name: String(p.company_name), country_of_establishment: String(p.country_of_establishment ?? "KR"), vat_number: (p.vat_number as string | null) ?? null }) }] : []);
  resetCal();
  mock.entityPatches = [];
  mock.creates = [];
  mock.entityLimit = over.entityLimit ?? null;
  mock.registrations = over.registrations ?? [];
  mock.sales = over.sales ?? [];
  mock.customDeadlines = over.customDeadlines ?? [];
  mock.regWrites = [];
  mock.team = freshTeam(over.team);
  mock.aal = over.aal ?? "aal1";
  mock.patches = [];
  mock.passwordPuts = [];
  mock.recovers = [];
  mock.failLogout = false;
  mock.logouts = [];
  mock.factorCalls = [];
  mock.userRequests = 0;
  mock.badFactors = [];
  Object.assign(svc, emptySvc(), over.svc ?? {});
  mock.boundFactor = null;
}

async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    return {};
  }
}
const send = (res: ServerResponse, status: number, data?: unknown) => {
  res.writeHead(status, { ...CORS, "content-type": "application/json" });
  res.end(data === undefined ? undefined : JSON.stringify(data));
};
async function rawBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return Buffer.concat(chunks);
}
/** Rol de la persona en una empresa (RLS: sin pertenencia no ve ni toca nada). */
const roleIn = (entityId: string) => mock.members.find((m) => m.entity.id === entityId)?.role ?? null;
const RANK: Record<string, number> = { viewer: 1, member: 2, admin: 3, owner: 4 };
const atLeast = (entityId: string, min: string) => (RANK[roleIn(entityId) ?? ""] ?? 0) >= RANK[min]!;
/** Lo que el cliente gestiona de un documento (misma regla que la política `documents_update` y `document_delete`). */
const manageable = (d: MockDoc) => atLeast(d.entity_id, "member") && !d.evidence && !d.uploaded_by_staff && (d.engagement_id === null || atLeast(d.entity_id, "admin"));

const dbErr = (res: ServerResponse, message: string, hint: string | null = null, code = "P0001") => send(res, 400, { code, message, details: null, hint });

/**
 * Funciones `team_*` de PostgREST (`POST /rest/v1/rpc/<fn>`). El correo que empieza por «cooldown», «limit», «seats», «member» o
 * «adminonly» provoca el error de la base de datos correspondiente en `team_invite`. Devuelve true si la ruta era de TEAM.
 */
async function teamRpc(p: string, req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const m = /^\/rest\/v1\/rpc\/(team_[a-z_]+)$/.exec(p);
  if (!m || req.method !== "POST") return false;
  const fn = m[1]!;
  const args = await body(req);
  const t = mock.team;
  t.calls.push({ fn, args });
  const entityId = String(args.p_entity ?? "");
  const mine = mock.members.find((x) => x.entity.id === entityId);
  const myRole = mine?.role ?? null;
  const manage = myRole === "owner" || myRole === "admin";
  if (fn === "team_invitation_lookup") {
    t.lookups++;
    const key = HASH_TO_KEY.get(String(args.p_token_hash));
    if (!key || key === "unknown") return send(res, 200, null), true;
    if (key === "broken") return send(res, 500, { message: "boom" }), true;
    const base = { legal_name: "Acme GmbH", inviter_name: "Ana Weber", role: "member", expires_at: daysFromNow(6), status: "pending" };
    const by = { ok: {}, evil: { legal_name: "Evil\nCorp www.corp.test", inviter_name: "Ana‮@evil.com https://evil.test​" }, expired: { status: "expired" }, revoked: { status: "revoked" }, accepted: { status: "accepted" } } as const;
    return send(res, 200, { ...base, ...by[key] }), true;
  }
  if (fn === "team_accept") {
    switch (t.acceptMode) {
      case "mismatch":
        return dbErr(res, "team_email_mismatch"), true;
      case "unverified":
        return dbErr(res, "team_email_mismatch", "unverified"), true;
      case "expired":
      case "revoked":
      case "accepted":
        return dbErr(res, "team_invitation_unavailable", t.acceptMode), true;
      case "privacy":
        return dbErr(res, "privacy_not_accepted"), true;
      case "terms":
        return dbErr(res, "terms_not_accepted"), true;
      case "seats":
        return dbErr(res, "plan_limit:seats"), true;
      case "not_found":
        return dbErr(res, "team_invitation_not_found"), true;
      case "boom":
        return dbErr(res, "connection reset by peer 10.0.0.7:5432 password=hunter2", null, "XX000"), true;
    }
    if (!mock.members.some((x) => x.entity.id === ENTITY_B)) mock.members.push({ role: "member", entity: entityOf({ id: ENTITY_B, legal_name: "Acme GmbH", country_of_establishment: "DE", vat_number: null, created_at: "2026-12-02T10:00:00Z" }) });
    return send(res, 200, { entity_id: ENTITY_B, legal_name: "Acme GmbH", role: "member", already_member: false }), true;
  }
  if (!mine) return dbErr(res, "permission denied", null, "42501"), true;
  switch (fn) {
    case "team_list":
      return send(res, 200, {
        my_role: myRole,
        members: t.members.map((x) => ({ ...x, email: manage ? x.email : null })),
        invitations: manage ? t.invitations : [],
        seats: manage ? t.seats : null,
        events: manage ? t.events : [],
      }), true;
    case "team_invite": {
      if (!manage) return dbErr(res, "permission denied", null, "42501"), true;
      const email = String(args.p_email);
      const local = email.split("@")[0]!;
      if (local.startsWith("cooldown")) return dbErr(res, "team_resend_cooldown"), true;
      if (local.startsWith("limit")) return dbErr(res, "hard_limit:team_invitations_daily"), true;
      if (local.startsWith("seats")) return dbErr(res, "plan_limit:seats"), true;
      if (local.startsWith("member")) return dbErr(res, "team_already_member"), true;
      if (local.startsWith("adminonly") || (myRole === "admin" && args.p_role === "admin")) return dbErr(res, "permission denied", "admin_role_owner_only", "42501"), true;
      const existing = t.invitations.find((i) => i.email_hint === hintOf(email) && i.status === "pending");
      const now = new Date().toISOString();
      if (existing) {
        existing.send_count++;
        existing.last_sent_at = now;
        existing.expires_at = daysFromNow(7);
        existing.role = String(args.p_role);
      } else {
        t.invitations.unshift({ id: `10000000-0000-4000-8000-${String(100 + t.invitations.length).padStart(12, "0")}`, role: String(args.p_role), email_hint: hintOf(email), invited_by: USER_ID, resent_by: null, status: "pending", created_at: now, last_sent_at: now, expires_at: daysFromNow(7), send_count: 1 });
      }
      const inv = existing ?? t.invitations[0]!;
      return send(res, 200, { id: inv.id, entity_id: entityId, role: inv.role, expires_at: inv.expires_at, send_count: inv.send_count, resend: Boolean(existing), company_name: mine.entity.legal_name, inviter_name: "Ana Pérez" }), true;
    }
    case "team_revoke_invitation": {
      if (!manage) return dbErr(res, "permission denied", null, "42501"), true;
      const inv = t.invitations.find((i) => i.id === args.p_invitation);
      if (!inv) return dbErr(res, "team_invitation_not_found"), true;
      if (inv.status !== "pending") return send(res, 200, false), true;
      inv.status = "revoked";
      return send(res, 200, true), true;
    }
    case "team_change_role": {
      if (!manage) return dbErr(res, "permission denied", null, "42501"), true;
      const target = t.members.find((x) => x.user_id === args.p_user);
      if (!target) return dbErr(res, "team_member_not_found"), true;
      if (target.role === "owner") return dbErr(res, "team_owner_protected"), true;
      if (target.is_me) return dbErr(res, "team_self_change"), true;
      if (target.role === args.p_role) return send(res, 200, false), true;
      target.role = String(args.p_role);
      return send(res, 200, true), true;
    }
    case "team_remove_member": {
      if (!manage) return dbErr(res, "permission denied", null, "42501"), true;
      const i = t.members.findIndex((x) => x.user_id === args.p_user);
      if (i < 0) return send(res, 200, false), true;
      t.members.splice(i, 1);
      return send(res, 200, true), true;
    }
    case "team_leave": {
      if (myRole === "owner") return dbErr(res, "team_owner_protected"), true;
      mock.members = mock.members.filter((x) => x.entity.id !== entityId);
      return send(res, 200, true), true;
    }
  }
  return send(res, 404, { msg: `sin simular: ${fn}` }), true;
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`);
  const p = url.pathname;
  if (req.method === "OPTIONS") return send(res, 204);
  if (p === "/auth/v1/user" && req.method === "GET") {
    mock.userRequests++;
    return req.headers.authorization?.startsWith("Bearer ") ? send(res, 200, mock.user) : send(res, 401, { code: 401, msg: "no autenticado" });
  }
  if (p === "/auth/v1/user" && req.method === "PUT") {
    mock.passwordPuts.push(await body(req));
    return send(res, 200, mock.user);
  }
  if (p === "/auth/v1/recover" && req.method === "POST") {
    mock.recovers.push(await body(req));
    return send(res, 200, {});
  }
  if (p === "/auth/v1/logout") {
    mock.logouts.push(url.searchParams.get("scope") ?? "");
    return mock.failLogout ? send(res, 500, { code: 500, msg: "upstream" }) : send(res, 204);
  }
  if (p === "/auth/v1/factors" && req.method === "POST") {
    mock.factorCalls.push("enroll");
    return send(res, 200, { id: FACTOR_ID, type: "totp", friendly_name: "x", totp: { qr_code: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>', secret: "JBSWY3DPEHPK3PXP", uri: "otpauth://totp/x" } });
  }
  const f = /^\/auth\/v1\/factors\/([^/]+)(?:\/(challenge|verify))?$/.exec(p);
  if (f && req.method === "POST" && f[2] === "challenge") {
    mock.factorCalls.push("challenge");
    return send(res, 200, { id: "22222222-2222-4222-8222-222222222222", type: "totp", expires_at: Math.floor(Date.now() / 1000) + 300 });
  }
  if (f && req.method === "POST" && f[2] === "verify") {
    const b = await body(req);
    if (b.code !== "123456" || mock.badFactors.includes(f[1]!)) return send(res, 400, { code: 400, error_code: "mfa_verification_failed", msg: "Invalid TOTP code entered" });
    mock.factorCalls.push("verify");
    const already = (mock.user.factors as Array<{ status: string }>).some((x) => x.status === "verified");
    if (!already) mock.user = { ...mock.user, factors: [{ id: FACTOR_ID, factor_type: "totp", status: "verified", friendly_name: "x", created_at: "2026-12-05T10:00:00Z", updated_at: "2026-12-05T10:00:00Z" }] };
    mock.aal = "aal2";
    mock.boundFactor = f[1]!;
    return send(res, 200, { access_token: jwt("aal2"), token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "refresco", user: mock.user });
  }
  if (f && req.method === "DELETE") {
    mock.factorCalls.push("unenroll");
    // Reglas de GoTrue: retirar un factor verificado exige una sesión aal2, y retirar el factor al que está atada la sesión la baja a aal1.
    const target = (mock.user.factors as Array<{ id: string; status: string }>).find((x) => x.id === f[1]);
    if (target?.status === "verified" && mock.aal !== "aal2") return send(res, 400, { code: 400, error_code: "insufficient_aal", msg: "AAL2 required to unenroll verified factor" });
    if (mock.boundFactor === f[1]) {
      mock.aal = "aal1";
      mock.boundFactor = null;
    }
    mock.user = { ...mock.user, factors: (mock.user.factors as Array<{ id: string }>).filter((x) => x.id !== f[1]) };
    return send(res, 200, { id: f[1] });
  }
  if (p === "/rest/v1/entity_members" && req.method === "GET") {
    return send(res, 200, mock.members.map((m) => ({ role: m.role, entities: { id: m.entity.id, legal_name: m.entity.legal_name, country_of_establishment: m.entity.country_of_establishment, vat_number: m.entity.vat_number, created_at: m.entity.created_at } })));
  }
  if (p === "/rest/v1/entities" && req.method === "GET") {
    const id = (url.searchParams.get("id") ?? "").replace(/^eq\./, "");
    const m = mock.members.find((x) => x.entity.id === id);
    return send(res, 200, m ? [m.entity] : []);
  }
  if (p === "/rest/v1/entities" && req.method === "PATCH") {
    const id = (url.searchParams.get("id") ?? "").replace(/^eq\./, "");
    const patch = await body(req);
    // RLS: solo owner y admin actualizan; para el resto la fila no existe.
    const m = mock.members.find((x) => x.entity.id === id && (x.role === "owner" || x.role === "admin"));
    if (!m) return send(res, 200, []);
    mock.entityPatches.push({ id, patch });
    m.entity = { ...m.entity, ...patch } as MockEntity;
    return send(res, 200, [{ id }]);
  }
  if (p === "/rest/v1/rpc/create_entity" && req.method === "POST") {
    const b = await body(req);
    mock.creates.push(b);
    if (mock.entityLimit !== null && mock.members.filter((x) => x.role === "owner").length >= mock.entityLimit) return send(res, 400, { code: "P0001", message: "plan_limit:entities", details: null, hint: null });
    const id = mock.members.length === 0 ? ENTITY_A : NEW_ENTITY;
    mock.members.push({ role: "owner", entity: entityOf({ id, legal_name: String(b.p_legal_name), country_of_establishment: String(b.p_country), vat_number: b.p_vat_number ? String(b.p_vat_number) : null, created_at: new Date().toISOString() }) });
    return send(res, 200, id);
  }
  // ── Documentos (D8): PostgREST, funciones y storage ──
  // Como D1: el navegador y la sesión de la persona NO escriben en el bucket ni dan de alta filas; solo el servidor con la clave de servicio.
  const isService = req.headers.authorization === `Bearer ${SERVICE_KEY}`;
  if (p === "/rest/v1/documents" && req.method === "GET") {
    const eq = (k: string) => (url.searchParams.get(k) ?? "").replace(/^eq\./, "");
    const entity = url.searchParams.get("entity_id") ? eq("entity_id") : null;
    const id = url.searchParams.get("id") ? eq("id") : null;
    const sha = url.searchParams.get("sha256") ? eq("sha256") : null;
    const spath = url.searchParams.get("storage_path") ? eq("storage_path") : null;
    const all = mock.docs
      .filter((d) => atLeast(d.entity_id, "viewer") && (!entity || d.entity_id === entity) && (!id || d.id === id) && (!sha || d.sha256 === sha) && (!spath || d.storage_path === spath))
      .sort((x, y) => y.created_at.localeCompare(x.created_at) || y.id.localeCompare(x.id));
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const limit = url.searchParams.get("limit") ? Number(url.searchParams.get("limit")) : all.length;
    const rows = all.slice(offset, offset + limit);
    const range = rows.length === 0 ? `*/${all.length}` : `${offset}-${offset + rows.length - 1}/${all.length}`;
    res.writeHead(200, { ...CORS, "content-type": "application/json", ...(/count=exact/.test(String(req.headers.prefer ?? "")) ? { "content-range": range } : {}) });
    return res.end(JSON.stringify(rows));
  }
  if (p === "/rest/v1/documents" && req.method === "PATCH") {
    const id = (url.searchParams.get("id") ?? "").replace(/^eq\./, "");
    const patch = await body(req);
    const d = mock.docs.find((x) => x.id === id && manageable(x));
    if (!d) return send(res, 200, []);
    mock.docLog.push(`patch:${id}`);
    Object.assign(d, patch);
    return send(res, 200, [{ id }]);
  }
  if (p === "/rest/v1/rpc/document_register" && req.method === "POST") {
    const b = await body(req);
    mock.docLog.push("register");
    // Solo service_role: con la sesión de la persona la función no existe para ella.
    if (!isService) return send(res, 403, { code: "42501", message: "permission denied for function document_register", details: null, hint: null });
    if (mock.registerError) return send(res, 400, { code: "P0001", message: mock.registerError, details: null, hint: null });
    if (b.p_user !== USER_ID || !atLeast(String(b.p_entity), "member")) return send(res, 403, { code: "42501", message: "document_forbidden", details: null, hint: null });
    // La base de datos exige el objeto ya escrito, con el tamaño declarado.
    const written = mock.objects.get(String(b.p_path));
    if (!written || written.bytes.length !== Number(b.p_size)) return send(res, 400, { code: "P0001", message: "document_object_missing", details: null, hint: null });
    if (mock.docs.some((d) => d.entity_id === b.p_entity && d.sha256 === b.p_sha256)) return send(res, 409, { code: "P0001", message: "document_duplicate", details: null, hint: null });
    const id = randomUUID();
    mock.docs.push({ id, entity_id: String(b.p_entity), storage_path: String(b.p_path), title: String(b.p_title), category: String(b.p_category), mime_type: String(b.p_mime), size_bytes: Number(b.p_size), sha256: String(b.p_sha256), created_at: new Date().toISOString(), expires_on: b.p_expires_on ? String(b.p_expires_on) : null, uploaded_by: String(b.p_user), uploaded_by_staff: false, evidence: false, engagement_id: null });
    return send(res, 200, id);
  }
  if (p === "/rest/v1/rpc/document_delete_begin" && req.method === "POST") {
    // H4: reserva del borrado con la sesión de la persona; devuelve la ruta del objeto que el servidor quitará.
    const b = await body(req);
    const d = mock.docs.find((x) => x.id === b.p_document && manageable(x));
    if (!d) return send(res, 400, { code: "P0001", message: "document_not_found", details: null, hint: null });
    mock.docLog.push(`reserve:${d.id}`);
    return send(res, 200, d.storage_path);
  }
  if (p === "/rest/v1/rpc/document_delete" && req.method === "POST") {
    const b = await body(req);
    mock.docLog.push("delete-row");
    const i = mock.docs.findIndex((d) => d.id === b.p_document && manageable(d));
    if (i < 0) return send(res, 400, { code: "P0001", message: "document_not_found", details: null, hint: null });
    // F2: la fila no se borra mientras su objeto siga en el bucket.
    if (mock.objects.has(mock.docs[i]!.storage_path)) return send(res, 400, { code: "P0001", message: "document_object_exists", details: null, hint: null });
    mock.docs.splice(i, 1);
    return send(res, 204);
  }
  const obj = /^\/storage\/v1\/object\/(?:(sign|info)\/)?entity-documents\/(.+)$/.exec(p);
  if (obj && req.method === "POST" && !obj[1]) {
    const path = decodeURIComponent(obj[2]!);
    const bytes = await rawBody(req);
    mock.docLog.push(`upload:${path}`);
    // Sin INSERT de cliente (D1): solo la clave de servicio escribe objetos; el resto, la RLS lo deniega.
    if (mock.failObjectUpload || !isService) return send(res, 400, { statusCode: "403", error: "Unauthorized", message: "new row violates row-level security policy: secreto-interno" });
    mock.objects.set(path, { bytes, contentType: String(req.headers["content-type"] ?? "application/octet-stream") });
    return send(res, 200, { Key: `entity-documents/${path}`, Id: randomUUID() });
  }
  if (obj && req.method === "POST" && obj[1] === "sign") {
    const path = decodeURIComponent(obj[2]!);
    mock.docLog.push(`sign:${path}`);
    // H3: el cliente no lee el bucket (sin SELECT): solo la clave de servicio firma. El servidor ya ha leído la fila con la sesión.
    if (!isService) mock.docLog.push(`client-sign:${path}`);
    if (!isService || mock.failSign || !mock.docs.some((d) => d.storage_path === path)) return send(res, 400, { statusCode: "404", error: "not_found", message: "Object not found" });
    return send(res, 200, { signedURL: `/object/sign/entity-documents/${path}?token=prueba` });
  }
  if (obj && req.method === "GET" && obj[1] === "sign") {
    const o = mock.objects.get(decodeURIComponent(obj[2]!));
    if (!o) return send(res, 404, { message: "Object not found" });
    const name = url.searchParams.get("download") ?? "file";
    mock.docLog.push(`download:${name}`);
    res.writeHead(200, { ...CORS, "content-type": o.contentType, "content-disposition": `attachment; filename="${name}"`, "x-content-type-options": "nosniff" });
    return res.end(o.bytes);
  }
  if (obj && req.method === "GET" && obj[1] === "info") {
    const path = decodeURIComponent(obj[2]!);
    return mock.objects.has(path) ? send(res, 200, { name: path }) : send(res, 404, { statusCode: "404", error: "not_found", message: "Object not found" });
  }
  if (p === "/storage/v1/object/entity-documents" && req.method === "DELETE") {
    const prefixes = ((await body(req)).prefixes ?? []) as string[];
    mock.docLog.push("delete-object");
    // Sin DELETE de cliente (D1): con la sesión la lista vuelve vacía sin error; con la clave de servicio se borra.
    const removed = isService ? prefixes.filter((path) => mock.objects.delete(path)) : [];
    return send(res, 200, removed.map((name) => ({ name, bucket_id: "entity-documents" })));
  }
  if (await teamRpc(p, req, res)) return;
  if ((p === "/rest/v1/rpc/accept_terms" || p === "/rest/v1/rpc/accept_privacy_policy") && req.method === "POST") {
    const a = await body(req);
    const now = new Date().toISOString();
    mock.profile = { ...(mock.profile ?? {}), ...(p.endsWith("accept_terms") ? { terms_version: a.p_version, terms_accepted_at: now, business_declared_at: now } : { privacy_accepted_at: now }) };
    return send(res, 200, true);
  }
  // ── Servicios (D9) ──
  const eq = (k: string) => {
    const v = url.searchParams.get(k);
    return v?.startsWith("eq.") ? v.slice(3) : null;
  };
  const withRange = (res2: ServerResponse, rows: unknown[], total: number, off: number, head: boolean) => {
    const range = rows.length ? `${off}-${off + rows.length - 1}/${total}` : `*/${total}`;
    res2.writeHead(200, { ...CORS, "content-type": "application/json", "content-range": range });
    res2.end(head ? undefined : JSON.stringify(rows));
  };
  const page = <T,>(rows: T[]) => {
    const off = Number(url.searchParams.get("offset") ?? 0);
    const lim = url.searchParams.get("limit");
    return { off, rows: rows.slice(off, lim ? off + Number(lim) : undefined) };
  };
  if (p === "/rest/v1/cases" && (req.method === "GET" || req.method === "HEAD")) {
    if (svc.failReads) return send(res, 500, { code: "XX000", message: "caída simulada" });
    const rows = svc.cases
      .filter((c) => (!eq("entity_id") || c.entity_id === eq("entity_id")) && (!eq("id") || c.id === eq("id")) && (!eq("client_id") || c.client_id === eq("client_id")) && (!eq("status") || c.status === eq("status")))
      .sort((a, b) => (a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : a.id < b.id ? 1 : -1));
    const { off, rows: shown } = page(rows);
    return withRange(res, shown, rows.length, off, req.method === "HEAD");
  }
  if (p === "/rest/v1/case_messages" && req.method === "GET") {
    const rows = svc.messages.filter((m) => !eq("case_id") || m.case_id === eq("case_id")).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    const { off, rows: shown } = page(rows);
    return withRange(res, shown, rows.length, off, false);
  }
  if (p === "/rest/v1/case_messages" && req.method === "POST") {
    const b = await body(req);
    svc.inserted.push(b);
    svc.messages.push({ id: `99999999-9999-4999-8999-${String(svc.messages.length + 1).padStart(12, "0")}`, case_id: String(b.case_id), author_id: String(b.author_id), author_kind: "client", body: String(b.body), created_at: new Date().toISOString() });
    return send(res, 201);
  }
  if (p === "/rest/v1/engagements" && req.method === "GET") {
    const role = mock.members.find((m) => m.entity.id === eq("entity_id"))?.role;
    // RLS: solo owner y admin ven los encargos.
    return send(res, 200, role === "owner" || role === "admin" ? svc.engagements : []);
  }
  if (p === "/rest/v1/rpc/open_client_case" && req.method === "POST") {
    const b = await body(req);
    svc.opened.push(b);
    if (svc.openError) return send(res, 400, { ...svc.openError, details: null, hint: null });
    const id = `77777777-7777-4777-8777-${String(svc.cases.length + 1).padStart(12, "0")}`;
    const now = new Date().toISOString();
    svc.cases.push({ id, entity_id: String(b.p_entity), client_id: USER_ID, service_id: String(b.p_service_id), title: String(b.p_title), status: "requested", created_at: now, updated_at: now });
    svc.messages.push({ id: `88888888-8888-4888-8888-${String(svc.messages.length + 1).padStart(12, "0")}`, case_id: id, author_id: USER_ID, author_kind: "client", body: String(b.p_body), created_at: now });
    return send(res, 200, id);
  }
  if (p === "/rest/v1/rpc/entity_contacts" && req.method === "POST") return svc.failReads ? send(res, 500, { code: "XX000", message: "caída simulada" }) : send(res, 200, svc.contacts);
  // ── D5: estado, plazos y registros por país ───────────────────────────────────────────────────────────────────────────────────
  // PostgREST pagina con `offset` y `limit` (supabase-js `.range()`): la lectura de la aplicación sigue hasta una página vacía.
  const pageOf = <T,>(rows: T[]): T[] => {
    const off = Number(url.searchParams.get("offset") ?? 0);
    const lim = Number(url.searchParams.get("limit") ?? rows.length);
    return rows.slice(off, off + lim);
  };
  if (p === "/rest/v1/documents" || (p === "/rest/v1/deadline_marks" && !calendarMode)) return send(res, 200, []);
  if (p === "/rest/v1/oss_sales" && req.method === "GET") return send(res, 200, pageOf(mock.sales));
  // Inicio lee las importaciones vigentes para avisar de las filas sin contar (D7, M2): sin importaciones.
  if (p === "/rest/v1/sales_imports" && req.method === "GET") return send(res, 200, pageOf([]));
  if (p === "/rest/v1/custom_deadlines" && req.method === "GET" && !calendarMode) return send(res, 200, pageOf(mock.customDeadlines));
  if (p === "/rest/v1/country_registrations" && !calendarMode) {
    const eq = (k: string) => (url.searchParams.get(k) ?? "").replace(/^eq\./, "");
    const roleIn = (entityId: string) => mock.members.find((x) => x.entity.id === entityId)?.role ?? null;
    // Las filas que lleva o representa ECC no se pueden modificar con la sesión del cliente (RLS): UPDATE/DELETE no tocan ninguna fila.
    const mine = (r: Record<string, unknown>) => String(r.managed_by).startsWith("ecc") === false && String(r.representative).startsWith("ecc") === false;
    const canWrite = (entityId: string) => ["member", "admin", "owner"].includes(roleIn(entityId) ?? "");
    if (req.method === "GET") return send(res, 200, pageOf(mock.registrations));
    if (req.method === "POST") {
      const b = await body(req);
      if (!canWrite(String(b.entity_id))) return send(res, 403, { code: "42501", message: 'new row violates row-level security policy for table "country_registrations"', details: null, hint: null });
      if (mock.registrations.some((r) => r.country === b.country && r.kind === b.kind && (r.stream ?? null) === (b.stream ?? null))) return send(res, 409, { code: "23505", message: 'duplicate key value violates unique constraint "reg_unique"', details: null, hint: null });
      mock.regWrites.push({ op: "insert", body: b });
      mock.registrations.push({ id: `0000000${mock.registrations.length + 1}-0000-4000-8000-00000000000${mock.registrations.length + 1}`, created_at: new Date().toISOString(), identifier: null, not_required_reason: null, requested_on: null, granted_on: null, valid_until: null, deregistered_on: null, managed_by_name: null, representative_name: null, notes: null, stream: null, engagement_id: null, ...b });
      return send(res, 201);
    }
    const id = eq("id");
    const row = mock.registrations.find((r) => r.id === id);
    const allowed = Boolean(row && canWrite(eq("entity_id")) && mine(row));
    if (req.method === "PATCH") {
      const patch = await body(req);
      if (!allowed || !row) return send(res, 200, []);
      mock.regWrites.push({ op: "update", body: patch, id });
      Object.assign(row, patch);
      return send(res, 200, [{ id }]);
    }
    if (req.method === "DELETE") {
      if (!allowed || !row) return send(res, 200, []);
      mock.regWrites.push({ op: "delete", id });
      mock.registrations.splice(mock.registrations.indexOf(row), 1);
      return send(res, 200, [{ id }]);
    }
  }
  if (p === "/rest/v1/profiles" && req.method === "GET") return send(res, 200, mock.profile ? [mock.profile] : []);
  if (p === "/rest/v1/profiles" && req.method === "PATCH") {
    const patch = await body(req);
    mock.patches.push(patch);
    if (mock.profile) mock.profile = { ...mock.profile, ...patch };
    // Con .select() (guardado de Ajustes) PostgREST devuelve la fila actualizada; sin ella, 204.
    if (/return=representation/.test(String(req.headers.prefer ?? ""))) return send(res, 200, mock.profile ? [mock.profile] : []);
    return send(res, 204);
  }
  // ── Calendario (D6): registros, marcas, plazos propios, recordatorios y enlace .ics ──
  const eqOf = (c: string) => (url.searchParams.get(c) ?? "").replace(/^eq\./, "");
  const inOf = (c: string) => (url.searchParams.get(c) ?? "").replace(/^in\.\(/, "").replace(/\)$/, "").split(",").filter(Boolean);
  const rows = /return=representation/.test(String(req.headers.prefer ?? ""));
  const single = /vnd\.pgrst\.object/.test(String(req.headers.accept ?? ""));
  if (p === "/rest/v1/country_registrations" && req.method === "GET") return send(res, 200, cal.registrations);
  if (p === "/rest/v1/deadline_marks") {
    if (req.method === "GET") return send(res, 200, cal.marks.map(({ deadline_key, state }) => ({ deadline_key, state })));
    if (req.method === "DELETE") {
      const key = eqOf("deadline_key");
      cal.writes.push(`mark-delete ${key}`);
      // La RLS no deja borrar las marcas del personal: no coinciden filas (como en la base real).
      const gone = cal.marks.filter((m) => m.deadline_key === key && !m.staff);
      cal.marks = cal.marks.filter((m) => !gone.includes(m));
      return rows ? send(res, 200, gone.map((m) => ({ deadline_key: m.deadline_key }))) : send(res, 204);
    }
    if (req.method === "POST") {
      const b = await body(req);
      cal.writes.push(`mark-insert ${String(b.deadline_key)} ${String(b.state)}`);
      cal.marks.push({ deadline_key: b.deadline_key, state: b.state });
      return send(res, 201);
    }
  }
  if (p === "/rest/v1/custom_deadlines") {
    if (req.method === "GET") return send(res, 200, cal.custom);
    if (req.method === "POST") {
      const b = await body(req);
      if (cal.custom.length >= cal.customLimit) return send(res, 400, { code: "P0001", message: "hard_limit:custom_deadlines", details: null, hint: null });
      const id = `cccccccc-cccc-4ccc-8ccc-${String(900000000000 + cal.custom.length + 1)}`;
      cal.writes.push(`custom-add ${String(b.title)} ${String(b.due_on)} ${String(b.country)}`);
      cal.custom.push({ id, title: b.title, due_on: b.due_on, country: b.country ?? null, done_at: null, created_by: USER_ID });
      return send(res, 201, single ? { id } : [{ id }]);
    }
    const id = eqOf("id");
    const row = cal.custom.find((c) => c.id === id);
    if (req.method === "PATCH") {
      const b = await body(req);
      if (!row || cal.readOnly) return send(res, 200, []);
      cal.writes.push(`custom-done ${b.done_at === null ? "null" : "set"}`);
      row.done_at = b.done_at as string | null;
      return rows ? send(res, 200, [{ id }]) : send(res, 204);
    }
    if (req.method === "DELETE") {
      if (!row || cal.readOnly) return send(res, 200, []);
      cal.writes.push("custom-delete");
      cal.custom = cal.custom.filter((c) => c.id !== id);
      return rows ? send(res, 200, [{ id }]) : send(res, 204);
    }
  }
  if (p === "/rest/v1/deadline_alert_prefs") {
    if (req.method === "GET") return send(res, 200, cal.prefs);
    if (req.method === "PATCH") {
      const b = await body(req);
      const topics = inOf("topic");
      const hit = cal.prefs.filter((x) => topics.includes(String(x.topic)));
      for (const x of hit) Object.assign(x, b);
      cal.writes.push(`prefs-update ${hit.length}`);
      return send(res, 200, hit.map((x) => ({ topic: x.topic })));
    }
    if (req.method === "POST") {
      const b = await body(req);
      const list = (Array.isArray(b) ? b : [b]) as Array<Record<string, unknown>>;
      cal.writes.push(`prefs-insert ${list.map((x) => String(x.topic)).join(",")} ${String(list[0]?.days_before)} ${String(list[0]?.lang)}`);
      cal.prefs.push(...list);
      return send(res, 201);
    }
    if (req.method === "DELETE") {
      const topics = inOf("topic");
      cal.writes.push(`prefs-delete ${topics.join(",")}`);
      cal.prefs = cal.prefs.filter((x) => !topics.includes(String(x.topic)));
      return send(res, 204);
    }
  }
  if (p === "/rest/v1/calendar_feed_tokens") {
    if (req.method === "GET") return send(res, 200, cal.feed ? [{ created_at: cal.feed.created_at, rotated_at: cal.feed.rotated_at, last_used_at: cal.feed.last_used_at }] : []);
    if (req.method === "PATCH") {
      const b = await body(req);
      if (!cal.feed) return send(res, 200, []);
      cal.writes.push("feed-rotate");
      cal.feed = { ...cal.feed, hash: String(b.token_hash), rotated_at: new Date().toISOString(), last_used_at: null };
      return send(res, 200, [{ entity_id: ENTITY_A }]);
    }
    if (req.method === "POST") {
      const b = await body(req);
      cal.writes.push("feed-create");
      cal.feed = { hash: String(b.token_hash), created_at: new Date().toISOString(), rotated_at: null, last_used_at: null };
      return send(res, 201);
    }
    if (req.method === "DELETE") {
      const had = cal.feed !== null;
      cal.writes.push("feed-revoke");
      cal.feed = null;
      return send(res, 200, had ? [{ entity_id: ENTITY_A }] : []);
    }
  }
  if (p === "/rest/v1/rpc/calendar_feed_resolve" && req.method === "POST") {
    const b = await body(req);
    cal.feedFetches++;
    const m = mock.members[0];
    if (!cal.feed || cal.feed.hash !== b.p_hash || !m) return send(res, 200, null);
    return send(res, 200, { entity: { id: m.entity.id, legal_name: m.entity.legal_name, country_of_establishment: m.entity.country_of_establishment, intra_eu_operations: m.entity.intra_eu_operations, intrastat_obliged: m.entity.intrastat_obliged, created_at: m.entity.created_at }, registrations: cal.registrations, marks: cal.marks, custom: cal.custom });
  }
  return send(res, 404, { msg: `sin simular: ${req.method} ${p}` });
}

let server: Server;
test.beforeAll(async () => {
  server = createServer((req, res) => void handle(req, res).catch(() => send(res, 500, { msg: "error del simulado" })));
  await new Promise<void>((ok, fail) => server.once("error", fail).listen(PORT, "127.0.0.1", ok));
});
test.afterAll(async () => {
  await new Promise<void>((ok) => server.close(() => ok()));
});

/** Cookie de sesión de Supabase (@supabase/ssr: `sb-<primer-label-del-host>-auth-token`, valor `base64-` + JSON en base64url). */
async function signIn(context: BrowserContext, aal: "aal1" | "aal2" = mock.aal) {
  const session = { access_token: jwt(aal), token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "refresco", user: mock.user };
  await context.addCookies([{ name: "sb-127-auth-token", value: `base64-${b64(session)}`, url: ORIGIN, httpOnly: false, sameSite: "Lax" }]);
}

async function setup(context: BrowserContext, over: Parameters<typeof reset>[0] = {}, lang: "en" | "es" = "en") {
  reset(over);
  await context.clearCookies();
  await signIn(context);
  await context.addCookies([{ name: "ecc_lang", value: lang, url: ORIGIN }]);
}

function watchCsp(page: Page) {
  const found: string[] = [];
  page.on("console", (m) => {
    if (/content security policy|violates the following/i.test(m.text())) found.push(m.text().slice(0, 200));
  });
  page.on("pageerror", (e) => {
    if (/content security policy/i.test(e.message)) found.push(e.message.slice(0, 200));
  });
  return found;
}

/** Navega y espera a la hidratación: los campos son controlados y lo escrito antes se perdería. */
async function gotoReady(page: Page, url: string) {
  const res = await page.goto(url);
  await page.waitForLoadState("networkidle");
  return res;
}

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa", "best-practice"];
const errorsOf = (page: Page) => page.locator(".form-error");
const alertOf = (page: Page) => page.locator('[role="alert"]:not(#__next-route-announcer__)');

// ── Sin sesión ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe("sin sesión", () => {
  test("cada pestaña y la incorporación redirigen a /acceso/ con el destino; nada de /app/ se sirve a un anónimo", async ({ request }) => {
    for (const path of ["/app/", "/app/ajustes/", "/app/seguridad/", "/app/bienvenida/", "/app/no-existe/"]) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), path).toBe(307);
      const loc = new URL(res.headers().location!, ORIGIN);
      expect(loc.pathname).toBe("/acceso/");
      expect(loc.searchParams.get("next")).toBe(path);
      expect(res.headers()["x-robots-tag"]).toMatch(/noindex/);
    }
  });
});

// ── LEGAL-2: sin aceptación vigente, ninguna página de /app/ se sirve ─────────────────────────────────────────────────────────────
test.describe("sin aceptación vigente de las condiciones (LEGAL-2)", () => {
  const PENDING: Array<[string, Record<string, unknown>]> = [
    ["nunca aceptó", { terms_version: null, terms_accepted_at: null, business_declared_at: null }],
    ["versión antigua", { terms_version: "2026-01-01" }],
    ["sin declaración empresarial", { business_declared_at: null }],
  ];
  for (const [label, over] of PENDING) {
    test(`${label}: cada pestaña y la incorporación van a /aceptar-condiciones/ (las pestañas vuelven a /app/; la incorporación, a sí misma)`, async ({ page, context }) => {
      await setup(context, { profile: completeProfile(over) });
      // El marco (layout) no conoce la ruta pedida: la guarda del marco manda a /aceptar-condiciones/ sin destino y, al aceptar, se
      // entra por Inicio. La incorporación es una página propia y conserva su destino.
      for (const path of ["/app/ajustes/", "/app/seguridad/"]) {
        await gotoReady(page, path);
        const u = new URL(page.url());
        expect(u.pathname, path).toBe("/aceptar-condiciones/");
        expect(u.searchParams.get("next"), path).toBeNull();
      }
      await gotoReady(page, "/app/bienvenida/");
      const b = new URL(page.url());
      expect(b.pathname).toBe("/aceptar-condiciones/");
      expect(b.searchParams.get("next")).toBe("/app/bienvenida/");
      await gotoReady(page, "/app/");
      expect(new URL(page.url()).pathname).toBe("/aceptar-condiciones/");
      expect(new URL(page.url()).search).toBe("");
    });
  }

  for (const lang of ["en", "es"] as const) {
    for (const width of [320, 390, 1280]) {
      test(`la pantalla de aceptación no desborda (${lang}, ${width} px) y ofrece Aceptar y Cerrar sesión`, async ({ page, context }) => {
        await page.setViewportSize({ width, height: 800 });
        await setup(context, { profile: completeProfile({ terms_version: null, terms_accepted_at: null, business_declared_at: null }) }, lang);
        await gotoReady(page, "/app/ajustes/");
        expect(new URL(page.url()).pathname).toBe("/aceptar-condiciones/");
        await expect(page.getByRole("button", { name: lang === "en" ? "Accept and continue" : "Aceptar y continuar" })).toBeVisible();
        await expect(page.getByRole("button", { name: lang === "en" ? "Sign out" : "Cerrar sesión" })).toBeVisible();
        const o = await page.evaluate(() => ({ vw: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
        expect(o.scrollWidth, `${lang} @${width}`).toBeLessThanOrEqual(o.vw);
      });
    }
  }
});

// ── Con sesión: marco, Inicio y navegación ───────────────────────────────────────────────────────────────────────────────────
test.describe("marco del área privada", () => {
  test("Inicio en inglés: marco con menú, empresa, enlace para saltar, CSP con nonce, noindex y sin analítica ni violaciones", async ({ page, context }) => {
    await setup(context);
    const csp = watchCsp(page);
    const res = await gotoReady(page, "/app/");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("h1")).toHaveText("Welcome, Acme Co.");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    const nav = page.getByRole("navigation", { name: "Private area" });
    await expect(nav.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
    await expect(nav.getByRole("link", { name: "Settings" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Security" })).toBeVisible();
    // La pestaña Plan y facturas (PLANUI) está en el menú y lleva a /app/plan/.
    await expect(nav.getByRole("link", { name: "Plan and invoices" })).toHaveAttribute("href", "/app/plan/");
    await expect(page.getByTestId("company-summary")).toContainText("Acme Co.");
    await expect(page.getByTestId("company-summary")).toContainText("South Korea");
    await expect(page.getByTestId("company-summary")).toContainText("KR1234567890");
    await expect(page.getByTestId("account-email")).toHaveText("ana@acme.example");
    await expect(page.locator("main#contenido")).toHaveCount(1);
    await expect(page.locator('script[src*="googletagmanager"], script[src*="google-analytics"]')).toHaveCount(0);
    expect(res?.headers()["x-robots-tag"]).toMatch(/noindex/);
    expect(res?.headers()["cache-control"]).toMatch(/no-store/);
    expect(csp).toEqual([]);
    // Todos los scripts ejecutables del HTML en bruto llevan el nonce de la CSP estricta.
    const raw = await context.request.get("/app/");
    const policy = raw.headers()["content-security-policy"] ?? "";
    expect(policy).toMatch(/script-src[^;]*'nonce-/);
    expect(policy).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    for (const t of ((await raw.text()).match(/<script\b[^>]*>/gi) ?? []).filter((x) => !/ld\+json/.test(x))) expect(t).toContain("nonce=");
  });

  test("el enlace «Skip to content» lleva el foco al contenido y las pestañas navegan con la entrada activa marcada", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to content" });
    await expect(skip).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("main#contenido")).toBeFocused();
    const nav = page.getByRole("navigation", { name: "Private area" });
    await nav.getByRole("link", { name: "Settings" }).click();
    await expect(page.locator("h1")).toHaveText("Settings");
    await expect(nav.getByRole("link", { name: "Settings" })).toHaveAttribute("aria-current", "page");
    await expect(nav.getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current", "page");
    await nav.getByRole("link", { name: "Security" }).click();
    await expect(page.locator("h1")).toHaveText("Security");
    await expect(nav.getByRole("link", { name: "Security" })).toHaveAttribute("aria-current", "page");
  });

  test("el selector de idioma del marco cambia a español, fija ecc_lang y se queda en la misma pestaña", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/ajustes/");
    await page.getByTestId("account-card").getByRole("button", { name: "Español" }).click();
    await expect(page.locator("h1")).toHaveText("Ajustes");
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
    expect(new URL(page.url()).pathname).toBe("/app/ajustes/");
    await expect(page.getByRole("navigation", { name: "Área privada" }).getByRole("link", { name: "Ajustes" })).toHaveAttribute("aria-current", "page");
    expect((await context.cookies()).find((c) => c.name === "ecc_lang")?.value).toBe("es");
  });

  test("cerrar sesión: pide el cierre a Supabase y vuelve a /acceso/", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/");
    await page.getByTestId("sign-out").click();
    await page.waitForURL("**/acceso/");
    expect(mock.logouts).toHaveLength(1);
  });

  test("ruta inexistente bajo /app/: 404 dentro del marco, con menú", async ({ page, context }) => {
    await setup(context);
    const res = await gotoReady(page, "/app/no-existe/");
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Private area" })).toBeVisible();
    expect(res?.headers()["content-security-policy"]).toMatch(/nonce-/);
  });

  test("menú móvil: abre un diálogo, Esc lo cierra y devuelve el foco al botón; navegar lo cierra", async ({ page, context }) => {
    await setup(context);
    await page.setViewportSize({ width: 390, height: 800 });
    await gotoReady(page, "/app/");
    const button = page.getByTestId("mobile-menu-button");
    await expect(button).toHaveAttribute("aria-expanded", "false");
    // WCAG 2.5.3: el nombre accesible contiene el texto visible del botón (la sección actual).
    await expect(button).toHaveAccessibleName("Open menu: Home");
    await expect(button).toContainText("Home");
    await button.click();
    const dialog = page.getByRole("dialog", { name: "Menu" });
    await expect(button).toHaveAccessibleName("Close");
    // Ningún id repetido con el menú abierto (el menú se pinta en la barra lateral y en el panel).
    expect(await page.evaluate(() => { const ids = [...document.querySelectorAll("[id]")].map((e) => e.id); return ids.filter((x, i) => ids.indexOf(x) !== i); })).toEqual([]);
    await expect(dialog).toBeVisible();
    // Con altura real (no «sin altura bajo backdrop-blur», D-060).
    expect((await dialog.boundingBox())!.height).toBeGreaterThan(300);
    await expect(dialog.getByRole("link", { name: "Settings" })).toBeVisible();
    await expect(dialog.getByTestId("account-card")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(button).toBeFocused();
    await button.click();
    await dialog.getByRole("link", { name: "Security" }).click();
    await expect(page.locator("h1")).toHaveText("Security");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // El foco no se pierde en el <body> al desaparecer el enlace pulsado: pasa al contenido.
    await expect(page.locator("#contenido")).toBeFocused();
  });

  for (const width of [390, 1280]) {
    test(`axe: cero violaciones a ${width} px en Inicio, Ajustes, Seguridad y la 404 (inglés y español)`, async ({ page, context }) => {
      const { default: AxeBuilder } = await import("@axe-core/playwright");
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      for (const lang of ["en", "es"] as const) {
        await setup(context, {}, lang);
        for (const path of ["/app/", "/app/ajustes/", "/app/seguridad/", "/app/no-existe/"]) {
          await gotoReady(page, path);
          const r = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
          expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), `${lang} ${path} @${width}`).toEqual([]);
        }
      }
    });
  }
});

// ── Incorporación (alta de la primera empresa, D4) ────────────────────────────────────────────────────────────────────────────
test.describe("incorporación", () => {
  const noCompany = () => completeProfile({ company_name: null, country_of_establishment: null, vat_number: null, full_name: null, onboarding_step: "start" });

  test("sin empresa, cualquier pestaña con empresa lleva a /app/bienvenida/ (con el destino salvo Inicio)", async ({ page, context }) => {
    await setup(context, { profile: noCompany() });
    await gotoReady(page, "/app/");
    expect(new URL(page.url()).pathname).toBe("/app/bienvenida/");
    expect(new URL(page.url()).search).toBe("");
    await gotoReady(page, "/app/equipo/");
    expect(new URL(page.url()).pathname).toBe("/app/bienvenida/");
    expect(new URL(page.url()).searchParams.get("next")).toBe("/app/equipo/");
  });

  test("también sin empresa en la lista aunque la cuenta tenga los datos del alta con correo: la bienvenida sale rellenada", async ({ page, context }) => {
    await setup(context, { profile: completeProfile({ onboarding_step: "start" }), members: [] });
    await gotoReady(page, "/app/");
    expect(new URL(page.url()).pathname).toBe("/app/bienvenida/");
    await expect(page.getByLabel("Legal name")).toHaveValue("Acme Co.");
    await expectSelected(page.getByLabel("Country of establishment"), "KR");
    await expect(page.getByLabel("VAT number")).toHaveValue("KR1234567890");
  });

  test("el formulario valida en el cliente, crea la empresa con create_entity, completa los datos de la cuenta y sigue al destino", async ({ page, context }) => {
    await setup(context, { profile: noCompany(), user: baseUser({ app_metadata: { provider: "google", providers: ["google"] } }) });
    const csp = watchCsp(page);
    await gotoReady(page, "/app/bienvenida/?next=/app/seguridad/");
    await expect(page.locator("h1")).toHaveText("Tell us about your company");
    await expect(page.getByText("You signed in with Google")).toBeVisible();
    await expect(page.getByTestId("lang-switch")).toBeVisible();
    await page.getByRole("button", { name: "Create company and continue" }).click();
    await expect(page.getByText("Enter your company name.")).toBeVisible();
    await expect(page.getByText("Choose the country where your company is established.")).toBeVisible();
    await expect(page.getByText("Choose at least one country.")).toBeVisible();
    await expect(page.getByText("Choose at least one product type.")).toBeVisible();
    await expect(page.getByLabel("Legal name")).toBeFocused();
    expect(mock.creates).toEqual([]);
    await page.getByLabel("Legal name").fill("Acme Co.");
    await pickOption(page.getByLabel("Country of establishment"), "KR");
    await page.getByLabel("VAT number").fill("###");
    await page.getByLabel("VAT number").blur();
    await expect(page.getByText(/Check the VAT number/)).toBeVisible();
    await page.getByLabel("VAT number").fill("kr 123-45-67890");
    await page.getByLabel("Skip for now").check();
    await expect(page.getByTestId("profile-fields")).toHaveCount(0);
    await page.getByRole("button", { name: "Create company and continue" }).click();
    await page.waitForURL((u) => u.pathname === "/app/seguridad/");
    expect(mock.creates).toEqual([{ p_legal_name: "Acme Co.", p_country: "KR", p_vat_number: "KR1234567890" }]);
    // Sin perfil: la empresa queda con {} y no se escribe compliance_profile.
    expect(mock.entityPatches).toEqual([]);
    // La primera empresa completa los datos de la cuenta (la guarda de /app/ los exige).
    expect(mock.patches).toHaveLength(1);
    expect(mock.patches[0]).toMatchObject({ company_name: "Acme Co.", country_of_establishment: "KR", vat_number: "KR1234567890", onboarding_step: "done" });
    await expect(page.locator("h1")).toHaveText("Security");
    // La empresa creada es la activa: cookie propia, httpOnly y solo bajo /app.
    const cookie = (await context.cookies()).find((c) => c.name === "ecc_entity");
    expect(cookie).toMatchObject({ value: ENTITY_A, httpOnly: true, path: "/app", sameSite: "Lax" });
    expect(csp).toEqual([]);
  });

  test("onboarding → Inicio: con las preguntas del perfil contestadas guarda las ocho claves y Inicio muestra la empresa", async ({ page, context }) => {
    await setup(context, { profile: noCompany() });
    await gotoReady(page, "/app/bienvenida/");
    await page.getByLabel("Legal name").fill("Nordic Gadgets AB");
    await pickOption(page.getByLabel("Country of establishment"), "SE");
    const fields = page.getByTestId("profile-fields");
    await fields.getByRole("group", { name: /Countries you sell to/ }).getByLabel("Germany").check();
    await fields.getByRole("group", { name: /Countries you sell to/ }).getByLabel("France").check();
    await fields.getByRole("group", { name: /Countries with stock/ }).getByLabel("Sweden").check();
    await fields.getByRole("group", { name: /Channels/ }).getByLabel("Shopify").check();
    await fields.getByRole("group", { name: /Distance sales/ }).getByLabel("Up to €10,000").check();
    await fields.getByRole("group", { name: /Product types/ }).getByLabel("Toys or children's products").check();
    await fields.getByRole("group", { name: /own brand/ }).getByLabel("Yes", { exact: true }).check();
    await page.getByRole("button", { name: "Create company and continue" }).click();
    await page.waitForURL((u) => u.pathname === "/app/");
    await expect(page.locator("h1")).toHaveText("Welcome, Nordic Gadgets AB");
    await expect(page.getByTestId("company-summary")).toContainText("Sweden");
    expect(mock.entityPatches).toHaveLength(1);
    const profile = mock.entityPatches[0]!.patch.compliance_profile as Record<string, unknown>;
    expect(Object.keys(profile).sort()).toEqual(["channels", "crossBorderB2C", "importsLowValue", "manufacturerOutsideEU", "markets", "ownBrand", "products", "stockMarkets"]);
    expect(profile).toMatchObject({ markets: ["DE", "FR"], stockMarkets: ["SE"], channels: ["shopify"], crossBorderB2C: "lt10k", products: ["toys"], ownBrand: true, importsLowValue: false, manufacturerOutsideEU: false });
    expect(profile).not.toHaveProperty("establishment");
    expect(typeof mock.entityPatches[0]!.patch.profile_updated_at).toBe("string");
  });

  test("con empresa ya creada (y datos de la cuenta) la bienvenida no pide nada: cierra la incorporación y sigue a /app/", async ({ page, context }) => {
    await setup(context, { profile: completeProfile({ onboarding_step: "start" }) });
    await gotoReady(page, "/app/bienvenida/");
    await page.waitForURL((u) => u.pathname === "/app/");
    expect(mock.patches).toEqual([{ onboarding_step: "done" }]);
    expect(mock.creates).toEqual([]);
  });

  test("con empresa pero sin datos de la cuenta, la bienvenida los completa desde la empresa y sigue (sin bucle)", async ({ page, context }) => {
    await setup(context, { profile: noCompany(), members: [{ role: "owner", entity: entityOf({ legal_name: "Existing Ltd", country_of_establishment: "IE", vat_number: "IE1234567T" }) }] });
    await gotoReady(page, "/app/bienvenida/");
    await page.waitForURL((u) => u.pathname === "/app/");
    expect(mock.patches).toHaveLength(1);
    expect(mock.patches[0]).toMatchObject({ company_name: "Existing Ltd", country_of_establishment: "IE", vat_number: "IE1234567T", onboarding_step: "done" });
    expect(mock.creates).toEqual([]);
  });

  test("el destino externo (redirección abierta) no se sigue", async ({ request, context }) => {
    await setup(context, { profile: completeProfile() });
    const cookies = await context.cookies();
    const header = cookies.map((c) => `${c.name}=${c.value}`).join("; ");
    const res = await request.get("/app/bienvenida/?next=https://evil.example/", { maxRedirects: 0, headers: { cookie: header } });
    expect(res.status()).toBe(307);
    expect(new URL(res.headers().location!, ORIGIN).origin).toBe(ORIGIN);
    expect(new URL(res.headers().location!, ORIGIN).pathname).toBe("/app/");
  });

  test("en español y con axe (390 y 1280 px, con errores visibles)", async ({ page, context }) => {
    const { default: AxeBuilder } = await import("@axe-core/playwright");
    await setup(context, { profile: noCompany() }, "es");
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await gotoReady(page, "/app/bienvenida/");
      await expect(page.locator("h1")).toHaveText("Háblanos de tu empresa");
      await page.getByRole("button", { name: "Crear la empresa y continuar" }).click();
      await expect(errorsOf(page).first()).toBeVisible();
      const r = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
      expect(r.violations.map((v) => v.id), `@${width}`).toEqual([]);
    }
  });
});

// ── Ajustes ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe("Ajustes", () => {
  test("muestra los datos guardados, valida y guarda los cambios (NIF-IVA vacío = null) con aviso de estado", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/ajustes/");
    const form = page.getByTestId("company-form-settings");
    await expect(form.getByLabel("Company name")).toHaveValue("Acme Co.");
    await expectSelected(form.getByLabel("Country of establishment"), "KR");
    await expect(form.getByLabel("VAT number")).toHaveValue("KR1234567890");
    await expect(form.getByLabel("Your name")).toHaveValue("Ana Pérez");
    await expect(page.getByTestId("settings-email")).toHaveText("ana@acme.example");
    await form.getByLabel("Company name").fill("");
    await form.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Enter your company name.")).toBeVisible();
    await expect(form.getByLabel("Company name")).toBeFocused();
    expect(mock.patches).toEqual([]);
    await form.getByLabel("Company name").fill("Acme Korea Ltd");
    await pickOption(form.getByLabel("Country of establishment"), "DE");
    await form.getByLabel("VAT number").fill("");
    await form.getByLabel("Your name").fill("");
    await form.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByTestId("company-saved")).toHaveText("Changes saved.");
    expect(mock.patches).toHaveLength(1);
    expect(mock.patches[0]).toMatchObject({ company_name: "Acme Korea Ltd", country_of_establishment: "DE", vat_number: null, full_name: null });
    // El marco refleja el cambio sin recargar a mano.
    await expect(page.getByTestId("account-card").first()).toBeAttached();
  });

  test("un error del servidor al guardar se muestra y no se pierde lo escrito", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/ajustes/");
    const form = page.getByTestId("company-form-settings");
    // Sin sesión válida en el servidor (la cookie caduca a mitad de la edición): el guardado devuelve un aviso, no un error de página.
    await context.clearCookies({ name: "sb-127-auth-token" });
    await form.getByLabel("Company name").fill("Otra Co.");
    await form.getByRole("button", { name: "Save changes" }).click();
    await expect(alertOf(page).first()).toBeVisible();
    await expect(form.getByLabel("Company name")).toHaveValue("Otra Co.");
    expect(mock.patches).toEqual([]);
  });
});

// ── Seguridad ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
test.describe("Seguridad", () => {
  test("actividad de acceso: último acceso en UTC y formas de entrar", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/seguridad/");
    await expect(page.getByTestId("last-sign-in")).toContainText("2026");
    await expect(page.getByTestId("last-sign-in")).toContainText("UTC");
    await expect(page.getByTestId("sign-in-methods")).toHaveText("Email and password, Google");
  });

  test("contraseña: no hay campo ni cambio desde la sesión abierta; «enviarme un enlace» manda la recuperación solo al correo de la cuenta", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/seguridad/");
    const form = page.getByTestId("password-link");
    await expect(form.locator("input")).toHaveCount(0);
    await form.getByRole("button", { name: "Email me a link to set a new password" }).click();
    await expect(page.getByTestId("password-link-sent")).toContainText("ana@acme.example");
    expect(mock.recovers).toHaveLength(1);
    expect(mock.recovers[0]).toMatchObject({ email: "ana@acme.example" });
    // Nunca se cambia la contraseña con la sesión abierta (sin la actual): ningún PUT a /auth/v1/user con contraseña.
    expect(mock.passwordPuts).toEqual([]);
    await expect(form.getByRole("button", { name: "Send the link again" })).toBeVisible();
  });

  test("contraseña en español: textos naturales y el aviso lleva el correo de la cuenta", async ({ page, context }) => {
    await setup(context, {}, "es");
    await gotoReady(page, "/app/seguridad/");
    const form = page.getByTestId("password-link");
    await form.getByRole("button", { name: "Enviarme un enlace para poner una contraseña nueva" }).click();
    await expect(page.getByTestId("password-link-sent")).toContainText("Hemos enviado un enlace a ana@acme.example");
    expect(mock.recovers).toHaveLength(1);
  });

  test("activar la verificación en dos pasos: QR y clave, código incorrecto con aviso, código correcto activa y lo refleja", async ({ page, context }) => {
    await setup(context);
    const csp = watchCsp(page);
    await gotoReady(page, "/app/seguridad/");
    await expect(page.getByTestId("mfa-state")).toHaveText("off");
    await page.getByTestId("mfa-enable").click();
    const enrol = page.getByTestId("mfa-enrol");
    await expect(enrol.getByRole("img", { name: /QR/ })).toBeVisible();
    await expect(enrol).toContainText("JBSW Y3DP EHPK 3PXP");
    await enrol.getByLabel("Code from the app").fill("000000");
    await enrol.getByRole("button", { name: "Turn on" }).click();
    await expect(alertOf(page)).toContainText("The code is not correct or has expired");
    await enrol.getByLabel("Code from the app").fill("123456");
    await enrol.getByRole("button", { name: "Turn on" }).click();
    await expect(page.getByTestId("mfa-notice")).toHaveText("Two-step verification is on.");
    await expect(page.getByTestId("mfa-state")).toHaveText("on");
    expect(mock.factorCalls).toContain("verify");
    expect(csp).toEqual([]);
    // El aviso de Inicio pasa a «activada».
    await gotoReady(page, "/app/");
    await expect(page.getByText("Two-step verification is on", { exact: true })).toBeVisible();
  });

  test("desactivar la verificación en dos pasos exige un código vigente y retira el factor", async ({ page, context }) => {
    const factor = { id: FACTOR_ID, factor_type: "totp", status: "verified", friendly_name: "x", created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z" };
    await setup(context, { user: baseUser({ factors: [factor] }), aal: "aal2" });
    await gotoReady(page, "/app/seguridad/");
    await expect(page.getByTestId("mfa-state")).toHaveText("on");
    const field = page.getByLabel("6-digit code to turn it off");
    await field.fill("abc");
    await page.getByRole("button", { name: "Turn off two-step verification" }).click();
    await expect(page.getByText("The code has 6 digits, no letters.")).toBeVisible();
    expect(mock.factorCalls).toEqual([]);
    await field.fill("000000");
    await page.getByRole("button", { name: "Turn off two-step verification" }).click();
    await expect(alertOf(page)).toContainText("The code is not correct or has expired");
    expect(mock.factorCalls).not.toContain("unenroll");
    await field.fill("123456");
    await page.getByRole("button", { name: "Turn off two-step verification" }).click();
    await expect(page.getByTestId("mfa-notice")).toHaveText("Two-step verification is off.");
    expect(mock.factorCalls).toContain("unenroll");
    await expect(page.getByTestId("mfa-state")).toHaveText("off");
  });

  test("cerrar sesión en todos los dispositivos: revoca con scope global y vuelve a /acceso/", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/seguridad/");
    await page.getByTestId("sign-out-everywhere").click();
    await page.waitForURL("**/acceso/");
    expect(mock.logouts).toEqual(["global"]);
  });

  test("cerrar sesión en todos los dispositivos: si Auth falla, no finge que se cerró (vuelve a Seguridad con un aviso y la sesión sigue)", async ({ page, context }) => {
    await setup(context);
    mock.failLogout = true;
    await gotoReady(page, "/app/seguridad/");
    await page.getByTestId("sign-out-everywhere").click();
    await expect(page.getByTestId("sign-out-failed")).toContainText("could not sign you out of all devices");
    expect(new URL(page.url()).pathname).toBe("/app/seguridad/");
    // El ancla lleva la vista a la tarjeta del aviso (no queda fuera de pantalla bajo el contenido largo).
    expect(new URL(page.url()).hash).toBe("#actividad");
    await expect(page.getByTestId("sign-out-failed")).toBeInViewport();
    expect(mock.logouts).toEqual(["global"]);
    // La sesión sigue abierta: la página se sirve sin pasar por /acceso/.
    await gotoReady(page, "/app/seguridad/?signout=failed");
    await expect(page.getByTestId("sign-out-failed")).toBeVisible();
  });

  test("varios factores verificados: se listan todos y «desactivar» los retira todos con un solo código", async ({ page, context }) => {
    const SECOND_ID = "33333333-2222-4333-8444-555555555555";
    const f = (id: string, created: string) => ({ id, factor_type: "totp", status: "verified", friendly_name: "x", created_at: created, updated_at: created });
    await setup(context, { user: baseUser({ factors: [f(FACTOR_ID, "2026-12-01T00:00:00Z"), f(SECOND_ID, "2026-12-03T00:00:00Z")] }), aal: "aal2" });
    await gotoReady(page, "/app/seguridad/");
    await expect(page.getByTestId("mfa-factors").getByRole("listitem")).toHaveCount(2);
    await page.getByLabel("6-digit code to turn it off").fill("123456");
    await page.getByRole("button", { name: "Turn off two-step verification" }).click();
    await expect(page.getByTestId("mfa-notice")).toHaveText("Two-step verification is off.");
    expect(mock.factorCalls.filter((c) => c === "unenroll")).toHaveLength(2);
    expect(mock.user.factors).toEqual([]);
    await expect(page.getByTestId("mfa-state")).toHaveText("off");
  });

  test("R1: el código es del segundo factor: se prueba contra cada uno y se retiran todos", async ({ page, context }) => {
    const SECOND_ID = "33333333-2222-4333-8444-555555555555";
    const f = (id: string, created: string) => ({ id, factor_type: "totp", status: "verified", friendly_name: "x", created_at: created, updated_at: created });
    await setup(context, { user: baseUser({ factors: [f(FACTOR_ID, "2026-12-01T00:00:00Z"), f(SECOND_ID, "2026-12-03T00:00:00Z")] }), aal: "aal2" });
    mock.badFactors = [FACTOR_ID];
    await gotoReady(page, "/app/seguridad/");
    await page.getByLabel("6-digit code to turn it off").fill("123456");
    await page.getByRole("button", { name: "Turn off two-step verification" }).click();
    await expect(page.getByTestId("mfa-notice")).toHaveText("Two-step verification is off.");
    expect(mock.factorCalls.filter((c) => c === "unenroll")).toHaveLength(2);
    expect(mock.user.factors).toEqual([]);
  });

  test("con el segundo factor pendiente (aal1 y factor verificado), el proxy lleva al desafío en cada pestaña", async ({ request, context }) => {
    const factor = { id: FACTOR_ID, factor_type: "totp", status: "verified", friendly_name: "x", created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z" };
    await setup(context, { user: baseUser({ factors: [factor] }), aal: "aal1" });
    const header = (await context.cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
    for (const path of ["/app/", "/app/ajustes/", "/app/seguridad/"]) {
      const res = await request.get(path, { maxRedirects: 0, headers: { cookie: header } });
      expect(res.status(), path).toBe(307);
      expect(new URL(res.headers().location!, ORIGIN).pathname).toBe("/acceso/mfa/");
    }
  });
});

// ── Sin desbordes (requisito del propietario, 05/12/2026) ──────────────────────────────────────────────────────────────────────
const WIDTHS = [320, 375, 768, 1024, 1280];
const overflowOf = (page: Page) =>
  page.evaluate(() => {
    const vw = window.innerWidth;
    const offenders = [...document.querySelectorAll<HTMLElement>("body *")]
      .filter((el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        if (r.width === 0 || r.height === 0 || cs.visibility === "hidden" || cs.display === "none") return false;
        if (el.closest(".sr-only, [aria-hidden='true'] svg, svg")) return false;
        return r.right > vw + 1 || r.left < -1;
      })
      .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)} [${Math.round(el.getBoundingClientRect().left)}..${Math.round(el.getBoundingClientRect().right)}]`);
    return { scrollWidth: document.documentElement.scrollWidth, vw, offenders: offenders.slice(0, 8) };
  });

test.describe("sin desbordes horizontales", () => {
  for (const lang of ["en", "es"] as const) {
    for (const width of WIDTHS) {
      test(`${lang} a ${width} px: Inicio, Ajustes, Seguridad, incorporación y menú móvil caben en el ancho (scrollWidth ≤ ancho)`, async ({ page, context }) => {
        await page.setViewportSize({ width, height: 800 });
        for (const path of ["/app/", "/app/ajustes/", "/app/seguridad/", "/app/no-existe/"]) {
          await setup(context, {}, lang);
          await gotoReady(page, path);
          const o = await overflowOf(page);
          expect(o.offenders, `${path} @${width}`).toEqual([]);
          expect(o.scrollWidth, `${path} @${width}`).toBeLessThanOrEqual(o.vw);
        }
        await setup(context, { profile: completeProfile({ company_name: null, country_of_establishment: null, onboarding_step: "start" }) }, lang);
        await gotoReady(page, "/app/bienvenida/");
        const o = await overflowOf(page);
        expect(o.offenders, `bienvenida @${width}`).toEqual([]);
        expect(o.scrollWidth, `bienvenida @${width}`).toBeLessThanOrEqual(o.vw);
        if (width < 1024) {
          await setup(context, {}, lang);
          await gotoReady(page, "/app/seguridad/");
          await page.getByTestId("mobile-menu-button").click();
          await expect(page.getByTestId("mobile-menu")).toBeVisible();
          const m = await overflowOf(page);
          expect(m.offenders, `menú @${width}`).toEqual([]);
          expect(m.scrollWidth, `menú @${width}`).toBeLessThanOrEqual(m.vw);
        }
      });
    }
  }

  test("empresa y correo largos no se salen de su caja en la tarjeta de cuenta ni en Ajustes (320 px)", async ({ page, context }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await setup(context, { user: baseUser({ email: "una.direccion.muy.larga.de.correo.de.prueba@subdominio.de-una-empresa-con-nombre-largo.example" }), profile: completeProfile({ company_name: "Empresa Internacional de Comercio Electrónico y Servicios Transfronterizos Sociedad Limitada Unipersonal" }) });
    for (const path of ["/app/", "/app/ajustes/", "/app/seguridad/"]) {
      await gotoReady(page, path);
      const o = await overflowOf(page);
      expect(o.offenders, path).toEqual([]);
      expect(o.scrollWidth, path).toBeLessThanOrEqual(o.vw);
    }
  });

  test("las tarjetas de una misma fila de Ajustes tienen la misma altura (1280 px)", async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await setup(context);
    await gotoReady(page, "/app/ajustes/");
    const heights = await Promise.all(["#cuenta", "#idioma"].map(async (sel) => (await page.locator(sel).boundingBox())!.height));
    expect(Math.abs(heights[0]! - heights[1]!)).toBeLessThanOrEqual(1);
  });
});

/** Medidas del propietario (05/12/2026): nada se sale, lo centrado está centrado, las tarjetas de una fila miden lo mismo y sus acciones quedan alineadas abajo. */
test.describe("maquetación medida", () => {
  const rectOf = (page: Page, sel: string) => page.locator(sel).first().evaluate((e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; });

  test("D3: Ajustes (1280 px): #cuenta e #idioma miden lo mismo y sus acciones (enlace y selector) acaban en la misma línea", async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await setup(context);
    await gotoReady(page, "/app/ajustes/");
    const [a, b] = await Promise.all([rectOf(page, "#cuenta"), rectOf(page, "#idioma")]);
    expect(Math.abs(a.height - b.height)).toBeLessThanOrEqual(1);
    const link = await rectOf(page, "#cuenta a[href='/app/seguridad/']");
    const sw = await rectOf(page, "#idioma [data-testid='lang-switch']");
    expect(Math.abs(link.bottom - sw.bottom), "acciones al pie").toBeLessThanOrEqual(14);
    // Pegadas al pie de la tarjeta: lo que queda debajo es el relleno de la tarjeta (24 px) y no más.
    expect(a.bottom - link.bottom).toBeLessThanOrEqual(30);
    expect(b.bottom - sw.bottom).toBeLessThanOrEqual(30);
  });

  test("D3: Inicio (1280 px): las tarjetas de empresa y seguridad miden lo mismo y «Editar» queda al pie de la tarjeta de empresa", async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await setup(context);
    await gotoReady(page, "/app/");
    const [a, b] = await Promise.all([rectOf(page, "#empresa"), rectOf(page, "#seguridad")]);
    expect(Math.abs(a.height - b.height)).toBeLessThanOrEqual(1);
    const edit = await rectOf(page, "#empresa a[href='/app/ajustes/empresa/']");
    expect(a.bottom - edit.bottom).toBeLessThanOrEqual(30);
  });

  for (const width of [320, 375, 1280]) {
    test(`D2: ningún botón de Inicio, Ajustes, Seguridad y acceso envuelve su texto (${width} px)`, async ({ page, context }) => {
      await page.setViewportSize({ width, height: 800 });
      const wrapped = () =>
        page.evaluate(() =>
          [...document.querySelectorAll("a[data-variant], button[data-variant]")]
            .filter((e) => e.getBoundingClientRect().width > 0)
            .map((e) => {
              const r = e.getBoundingClientRect();
              const lh = parseFloat(getComputedStyle(e).lineHeight) || 24;
              return { t: (e.textContent ?? "").trim().slice(0, 40), lines: Math.round((r.height - 2 * 10) / lh), h: Math.round(r.height) };
            })
            .filter((x) => x.lines > 1),
        );
      for (const path of ["/app/", "/app/ajustes/", "/app/seguridad/"]) {
        await setup(context);
        await gotoReady(page, path);
        expect(await wrapped(), `${path} @${width}`).toEqual([]);
      }
      await context.clearCookies();
      await gotoReady(page, "/acceso/");
      expect(await wrapped(), `/acceso/ @${width}`).toEqual([]);
    });
  }

  test("Los botones de píldora no pasan de 2 líneas a 320 px, en español (Seguridad, Ajustes, Inicio, incorporación)", async ({ page, context }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 320, height: 800 });
    const lines = () =>
      page.evaluate(() =>
        [...document.querySelectorAll("a[data-variant], button[data-variant]")]
          .filter((e) => e.getBoundingClientRect().width > 0)
          .map((e) => {
            const cs = getComputedStyle(e);
            const inner = e.getBoundingClientRect().height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
            return { t: (e.textContent ?? "").trim().slice(0, 50), lines: Math.round(inner / (parseFloat(cs.lineHeight) || 24)) };
          })
          .filter((x) => x.lines > 2),
      );
    for (const lang of ["es", "en"] as const) {
      for (const path of ["/app/", "/app/ajustes/", "/app/seguridad/"]) {
        await setup(context, { user: baseUser({ factors: [{ id: FACTOR_ID, factor_type: "totp", status: "verified", friendly_name: "x", created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z" }] }), aal: "aal2" }, lang);
        await gotoReady(page, path);
        expect(await lines(), `${lang} ${path}`).toEqual([]);
      }
    }
  });

  for (const lang of ["es", "en"] as const) {
  test(`Los botones de píldora no pasan de 2 líneas a 320 px en la inscripción del segundo factor (${lang})`, async ({ page, context }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 320, height: 800 });
    const lines = () =>
      page.evaluate(() =>
        [...document.querySelectorAll("a[data-variant], button[data-variant]")]
          .filter((e) => e.getBoundingClientRect().width > 0)
          .map((e) => {
            const cs = getComputedStyle(e);
            const inner = e.getBoundingClientRect().height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
            return { t: (e.textContent ?? "").trim().slice(0, 50), lines: Math.round(inner / (parseFloat(cs.lineHeight) || 24)) };
          })
          .filter((x) => x.lines > 2),
      );
    {
      await setup(context, {}, lang);
      await gotoReady(page, "/app/seguridad/");
      await expect(page.getByTestId("mfa-state")).toBeVisible();
      await page.getByTestId("mfa-enable").click();
      await page.getByTestId("mfa-enrol").waitFor();
      expect(await lines(), `${lang} inscripción`).toEqual([]);
    }
  });
  }

  test("D2: el texto de los botones va centrado (text-center) y la CTA de Inicio ocupa todo el ancho en móvil", async ({ page, context }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await setup(context);
    await gotoReady(page, "/app/");
    const cta = page.locator("#seguridad a[href='/app/seguridad/']");
    expect(await cta.evaluate((e) => getComputedStyle(e).textAlign)).toBe("center");
    const box = await cta.boundingBox();
    const card = await rectOf(page, "#seguridad");
    expect(box!.width).toBeGreaterThan(card.width - 2 * 24);
  });

  test("D1: el selector de idioma no recorta el anillo de foco (sin overflow oculto, extremos redondeados) y se ve en ambos fondos", async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await setup(context);
    await gotoReady(page, "/app/ajustes/");
    const group = page.locator("#idioma [role='group']");
    expect(await group.evaluate((e) => getComputedStyle(e).overflow)).toBe("visible");
    const radii = await group.locator("button").evaluateAll((bs) => bs.map((b) => { const s = getComputedStyle(b); return [s.borderTopLeftRadius, s.borderTopRightRadius]; }));
    expect(parseFloat(radii[0]![0]!)).toBeGreaterThan(10);
    expect(parseFloat(radii[1]![1]!)).toBeGreaterThan(10);
    for (const i of [0, 1]) {
      await group.locator("button").nth(i).focus();
      const o = await group.locator("button").nth(i).evaluate((e) => { const s = getComputedStyle(e); return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) }; });
      expect(o.style).toBe("solid");
      expect(o.width).toBeGreaterThanOrEqual(2);
    }
  });

  test("D5: en el marco de acceso a 320 px el selector de idioma cabe entero junto al logotipo", async ({ page, context }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await context.clearCookies();
    await gotoReady(page, "/acceso/");
    const sw = await rectOf(page, "[data-testid='lang-switch']");
    expect(sw.right).toBeLessThanOrEqual(320 - 15);
    const logo = await rectOf(page, "header a[aria-label]");
    expect(logo.right).toBeLessThanOrEqual(sw.left);
  });

  test("D6: el correo del aviso de datos y «Has entrado como» no se parten a mitad de palabra si caben", async ({ page, context }) => {
    await page.setViewportSize({ width: 768, height: 900 });
    await setup(context, { profile: completeProfile({ onboarding_step: "start", company_name: null, country_of_establishment: null }) });
    await gotoReady(page, "/app/bienvenida/");
    const strong = page.getByTestId("signed-in-as").locator("strong");
    const lines = await strong.evaluate((e) => e.getClientRects().length);
    expect(lines).toBe(1);
    expect(await strong.evaluate((e) => getComputedStyle(e).wordBreak)).not.toBe("break-all");
    // Aviso de protección de datos de /acceso/ a 320 px: el correo de contacto (D-067) se pinta entero en una línea, sin partirse.
    await page.setViewportSize({ width: 320, height: 900 });
    await context.clearCookies();
    await gotoReady(page, "/acceso/");
    const mail = page.getByTestId("data-protection-notice").locator("a[href^='mailto:']");
    await expect(mail).toHaveText("comercial@asesoriafiscalecommerce.es");
    expect(await mail.evaluate((e) => e.getClientRects().length)).toBe(1);
    expect(await mail.evaluate((e) => getComputedStyle(e).wordBreak)).not.toBe("break-all");
  });

  test("D8: el 404 del marco queda centrado en horizontal y en vertical en el área visible de la página", async ({ page, context }) => {
    for (const [w, h] of [[375, 800], [1280, 800]]) {
      await page.setViewportSize({ width: w!, height: h! });
      await setup(context);
      await gotoReady(page, "/app/no-existe/");
      const block = await page.locator("main h1").evaluate((e) => { const p = e.parentElement!; const r = p.getBoundingClientRect(); const m = document.querySelector("main")!.getBoundingClientRect(); const kids = [...p.children].map((c) => c.getBoundingClientRect()); const top = Math.min(...kids.map((k) => k.top)); const bottom = Math.max(...kids.map((k) => k.bottom)); return { cx: r.left + r.width / 2, mcx: m.left + m.width / 2, top, bottom, mainTop: m.top, mainBottom: m.bottom, ta: getComputedStyle(p).textAlign, vh: innerHeight }; });
      expect(Math.abs(block.cx - block.mcx), `@${w}`).toBeLessThanOrEqual(1);
      expect(block.ta).toBe("center");
      // Vertical: el centro del contenido es el centro del área visible de <main> (bajo la cabecera móvil).
      const mid = (block.top + block.bottom) / 2;
      const visibleMid = block.mainTop + (block.vh - block.mainTop) / 2;
      expect(Math.abs(mid - visibleMid), `@${w}`).toBeLessThanOrEqual(40);
    }
  });

  test("Objetivos táctiles: los enlaces de texto sueltos pasan de 24 px de alto en acceso, registro y recuperación (WCAG 2.5.8)", async ({ page, context }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await context.clearCookies();
    for (const path of ["/acceso/", "/registro/", "/recuperar/"]) {
      await gotoReady(page, path);
      const small = await page.evaluate(() => [...document.querySelectorAll("main a[href^='/']")].filter((a) => a.getBoundingClientRect().height < 24 && getComputedStyle(a).display !== "inline").map((a) => (a.textContent ?? "").trim()));
      expect(small, path).toEqual([]);
      // Los enlaces de pie y de texto de acceso (AUTH_LINK) son inline-block con relleno: al menos 24 px de alto (el aviso legal en letra pequeña va dentro de una frase y queda exento).
      const own = await page.evaluate(() => [...document.querySelectorAll("main a[href^='/']")].filter((a) => getComputedStyle(a).display === "inline-block").map((a) => a.getBoundingClientRect().height));
      expect(own.length, path).toBeGreaterThan(0);
      for (const h of own) expect(h, path).toBeGreaterThanOrEqual(24);
    }
  });

  test("D4: en Seguridad el hueco antes del primer elemento de la tarjeta de dos pasos es el normal (el h3 oculto no mete margen)", async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await setup(context);
    await gotoReady(page, "/app/seguridad/");
    await expect(page.getByTestId("mfa-state")).toBeVisible();
    const gap = await page.evaluate(() => {
      const head = document.querySelector("#dos-pasos-h")!.getBoundingClientRect();
      const first = document.querySelector("#dos-pasos [data-testid='mfa-settings'] p")!.getBoundingClientRect();
      return first.top - head.bottom;
    });
    expect(gap).toBeLessThanOrEqual(24);
    // Mismo ancho máximo de texto de presentación en las tarjetas de Seguridad (max-w-2xl = 672 px).
    const maxW = await page.evaluate(() => ["#contrasena > div p", "#dos-pasos [data-testid=mfa-settings]", "#actividad h3 + p", "#actividad > div p"].map((s) => getComputedStyle(document.querySelector(s)!).maxWidth));
    expect(new Set(maxW).size, JSON.stringify(maxW)).toBe(1);
    expect(maxW[0]).toBe("672px");
  });
});

test.describe("capturas de revisión visual", () => {
  for (const [name, width, height] of [
    ["mobile", 390, 844],
    ["desktop", 1280, 800],
  ] as const) {
    test(`capturas ${name}`, async ({ page, context }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: "reduce" });
      for (const lang of ["en", "es"] as const) {
        await setup(context, {}, lang);
        for (const [slug, path] of [
          ["inicio", "/app/"],
          ["ajustes", "/app/ajustes/"],
          ["seguridad", "/app/seguridad/"],
        ] as const) {
          await gotoReady(page, path);
          await page.screenshot({ path: `test-results/u6-screens/${slug}-${lang}-${name}.png`, fullPage: true });
        }
        await setup(context, { profile: completeProfile({ company_name: null, country_of_establishment: null, onboarding_step: "start" }) }, lang);
        await gotoReady(page, "/app/bienvenida/");
        await page.screenshot({ path: `test-results/u6-screens/bienvenida-${lang}-${name}.png`, fullPage: true });
      }
    });
  }
});


// ── Empresas (D4): selector, lista, alta adicional, ajustes de la empresa, límite del plan ─────────────────────────────────────
test.describe("empresas (D4)", () => {
  const two = (roleB = "admin") => [
    { role: "owner", entity: entityOf({ id: ENTITY_A, legal_name: "Acme Co." }) },
    { role: roleB, entity: entityOf({ id: ENTITY_B, legal_name: "Beta Trading GmbH", country_of_establishment: "DE", vat_number: "DE123456789", created_at: "2026-12-02T10:00:00Z" }) },
  ];
  const trigger = (page: Page) => page.locator("[data-testid=entity-select]:visible");
  const rect = (page: Page, sel: string) => page.locator(sel).first().evaluate((e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, height: r.height, width: r.width, left: r.left, right: r.right }; });
  const setEntityCookie = (context: BrowserContext, value: string) => context.addCookies([{ name: "ecc_entity", value, url: `${ORIGIN}/app/` }]);

  test("con una sola empresa no hay selector; con dos aparece y cambia la empresa activa sin tocar la URL", async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await setup(context);
    await gotoReady(page, "/app/");
    await expect(page.getByTestId("entity-switcher")).toHaveCount(0);
    await setup(context, { members: two() });
    await gotoReady(page, "/app/");
    await expect(page.locator("h1")).toHaveText("Welcome, Acme Co.");
    await expect(trigger(page)).toBeVisible();
    await expect(trigger(page)).toContainText("Acme Co.");
    await trigger(page).click();
    await expect(page.getByRole("listbox")).toBeVisible();
    await page.getByRole("option", { name: "Beta Trading GmbH" }).click();
    await expect(page.locator("h1")).toHaveText("Welcome, Beta Trading GmbH");
    expect(new URL(page.url()).pathname).toBe("/app/");
    await expect(trigger(page)).toContainText("Beta Trading GmbH");
    await expect(page.getByTestId("company-summary")).toContainText("Germany");
    const cookie = (await context.cookies()).find((c) => c.name === "ecc_entity");
    expect(cookie).toMatchObject({ value: ENTITY_B, httpOnly: true, path: "/app" });
    // La tarjeta de cuenta del marco usa la empresa activa.
    await expect(page.getByTestId("account-card").locator(":visible").first()).toContainText("Beta Trading GmbH");
  });

  test("el selector se maneja con el teclado: Intro abre, flechas mueven, Intro elige y Esc cierra devolviendo el foco", async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await setup(context, { members: two() });
    await gotoReady(page, "/app/");
    await trigger(page).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("listbox")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("listbox")).toHaveCount(0);
    await expect(trigger(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(page.locator("h1")).toHaveText("Welcome, Beta Trading GmbH");
  });

  test("al abrir, el foco real pasa a la lista y aria-activedescendant vive en ella; Esc y Tab devuelven el foco al selector", async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await setup(context, { members: two() });
    await gotoReady(page, "/app/");
    await trigger(page).click();
    const list = page.getByRole("listbox");
    await expect(list).toBeFocused();
    await expect(trigger(page)).not.toHaveAttribute("aria-activedescendant", /.+/);
    const first = await list.getAttribute("aria-activedescendant");
    expect(first).toBeTruthy();
    await page.keyboard.press("ArrowDown");
    await expect.poll(() => list.getAttribute("aria-activedescendant")).not.toBe(first);
    // La opción activa lleva además un contorno (no solo color de fondo).
    const active = page.locator(`[id="${await list.getAttribute("aria-activedescendant")}"]`);
    await expect(active).toHaveAttribute("data-active", "true");
    expect(await active.evaluate((e) => getComputedStyle(e).outlineStyle)).toBe("solid");
    await page.keyboard.press("Home");
    await expect.poll(() => list.getAttribute("aria-activedescendant")).toBe(first);
    await page.keyboard.press("End");
    await expect.poll(() => list.getAttribute("aria-activedescendant")).not.toBe(first);
    await page.keyboard.press("Escape");
    await expect(list).toHaveCount(0);
    await expect(trigger(page)).toBeFocused();
    // Tab con el menú abierto lo cierra y sigue por el orden de tabulación: el siguiente elemento tras el selector.
    await page.keyboard.press("Enter");
    await expect(list).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(list).toHaveCount(0);
    await expect(page.getByRole("link", { name: "All companies" })).toBeFocused();
    await expect(page.locator("h1")).toHaveText("Welcome, Acme Co.");
  });

  test("escribir con el selector cerrado no cambia de empresa: abre el menú sobre esa opción; el aviso de recarga se ve y, al elegir, el foco vuelve al selector", async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await setup(context, { members: two() });
    await gotoReady(page, "/app/");
    await expect(page.getByTestId("entity-switcher").locator(":visible").getByText("Switching company reloads the page.").first()).toBeVisible();
    await trigger(page).focus();
    await page.keyboard.type("b");
    const list = page.getByRole("listbox");
    await expect(list).toBeVisible();
    await expect(page.locator("h1")).toHaveText("Welcome, Acme Co.");
    await expect(page.locator(`[id="${await list.getAttribute("aria-activedescendant")}"]`)).toHaveText("Beta Trading GmbH");
    await page.keyboard.press("Enter");
    await expect(page.locator("h1")).toHaveText("Welcome, Beta Trading GmbH");
    await expect(trigger(page)).toContainText("Beta Trading GmbH");
    await expect(trigger(page)).toBeFocused();
  });

  test("el selector también está en móvil (barra bajo la cabecera) y el menú sigue funcionando", async ({ page, context }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await setup(context, { members: two() });
    await gotoReady(page, "/app/");
    await expect(trigger(page)).toBeVisible();
    await trigger(page).click();
    await page.getByRole("option", { name: "Beta Trading GmbH" }).click();
    await expect(page.locator("h1")).toHaveText("Welcome, Beta Trading GmbH");
    const o = await overflowOf(page);
    expect(o.offenders).toEqual([]);
    expect(o.scrollWidth).toBeLessThanOrEqual(o.vw);
  });

  test("una cookie con el id de una empresa ajena o basura se ignora; una propia se respeta", async ({ page, context }) => {
    await setup(context, { members: two() });
    await setEntityCookie(context, ENTITY_FOREIGN);
    await gotoReady(page, "/app/");
    await expect(page.locator("h1")).toHaveText("Welcome, Acme Co.");
    await setEntityCookie(context, "not-a-uuid%3B--");
    await gotoReady(page, "/app/");
    await expect(page.locator("h1")).toHaveText("Welcome, Acme Co.");
    await setEntityCookie(context, ENTITY_B);
    await gotoReady(page, "/app/");
    await expect(page.locator("h1")).toHaveText("Welcome, Beta Trading GmbH");
  });

  test("lista de empresas: tarjetas con la activa marcada, cambio con un botón (sin JavaScript necesario) y alta enlazada", async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await setup(context, { members: two("viewer") });
    await gotoReady(page, "/app/equipo/");
    await expect(page.locator("h1")).toHaveText("Companies");
    await expect(page.getByTestId("entity-card")).toHaveCount(2);
    await expect(page.getByTestId("entity-card").first()).toHaveAttribute("data-active", "true");
    await expect(page.getByTestId("entity-card").first()).toContainText("Active");
    await expect(page.getByTestId("entity-card").first()).toContainText("South Korea");
    await expect(page.getByTestId("entity-card").nth(1)).toContainText("Viewer");
    await expect(page.getByTestId("entity-card").nth(1)).toContainText("DE123456789");
    // Como visor de la segunda no puede editarla: solo «Work on this company». En la propia (owner), «Company details».
    await expect(page.getByTestId("entity-card").first().getByRole("link", { name: /Company details/ })).toHaveAttribute("href", "/app/ajustes/empresa/");
    await expect(page.getByTestId("entity-card").nth(1).getByRole("button", { name: /Company details/ })).toHaveCount(0);
    await expect(page.getByTestId("entity-add")).toHaveAttribute("href", "/app/equipo/nueva/");
    await page.getByTestId("entity-card").nth(1).getByRole("button", { name: /Work on this company/ }).click();
    await expect(page.getByTestId("entity-card").nth(1)).toHaveAttribute("data-active", "true");
    expect((await context.cookies()).find((c) => c.name === "ecc_entity")?.value).toBe(ENTITY_B);
    expect(new URL(page.url()).pathname).toBe("/app/equipo/");
  });

  test("«Company details» de una empresa que no es la activa la activa y abre sus ajustes", async ({ page, context }) => {
    await setup(context, { members: two("admin") });
    await gotoReady(page, "/app/equipo/");
    await page.getByTestId("entity-card").nth(1).getByRole("button", { name: /Company details/ }).click();
    await page.waitForURL((u) => u.pathname === "/app/ajustes/empresa/");
    await expect(page.getByLabel("Legal name")).toHaveValue("Beta Trading GmbH");
  });

  test("Ajustes de la empresa (owner): muestra los datos, el país bloqueado, guarda sin tocar el país y sin enviar el perfil sin contestar", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/ajustes/empresa/");
    await expect(page.locator("h1")).toHaveText("Company settings");
    await expect(page.getByLabel("Legal name")).toHaveValue("Acme Co.");
    await expect(page.getByLabel("VAT number")).toHaveValue("KR1234567890");
    await expect(page.getByTestId("entity-country")).toHaveText("South Korea");
    await expect(page.getByLabel("Country of establishment")).toHaveCount(0);
    await page.getByLabel("Legal name").fill("");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Enter your company name.")).toBeVisible();
    await expect(page.getByLabel("Legal name")).toBeFocused();
    expect(mock.entityPatches).toEqual([]);
    await page.getByLabel("Legal name").fill("Acme Korea Ltd");
    await page.getByLabel("VAT number").fill("");
    await page.getByRole("group", { name: /move goods or sell between EU/ }).getByLabel("Yes").check();
    await page.getByRole("group", { name: /Intrastat/ }).getByLabel("No", { exact: true }).check();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByTestId("entity-saved")).toHaveText("Changes saved.");
    expect(mock.entityPatches).toHaveLength(1);
    expect(mock.entityPatches[0]!.id).toBe(ENTITY_A);
    expect(mock.entityPatches[0]!.patch).toEqual({ legal_name: "Acme Korea Ltd", vat_number: null, intra_eu_operations: true, intrastat_obliged: false });
  });

  test("Ajustes de la empresa: el perfil contestado se guarda completo y vuelve relleno", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/ajustes/empresa/");
    const fields = page.getByTestId("profile-fields");
    await fields.getByRole("group", { name: /Countries you sell to/ }).getByLabel("Spain").check();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Choose at least one product type.")).toBeVisible();
    expect(mock.entityPatches).toEqual([]);
    await fields.getByRole("group", { name: /Product types/ }).getByLabel("Physical products in general").check();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByTestId("entity-saved")).toBeVisible();
    const profile = mock.entityPatches[0]!.patch.compliance_profile as Record<string, unknown>;
    expect(profile).toMatchObject({ markets: ["ES"], products: ["general"], crossBorderB2C: "unknown", stockMarkets: [], channels: [] });
    await gotoReady(page, "/app/ajustes/empresa/");
    await expect(page.getByTestId("profile-fields").getByRole("group", { name: /Countries you sell to/ }).getByLabel("Spain")).toBeChecked();
  });

  test("Ajustes de la empresa: un visor la ve en solo lectura, sin formulario", async ({ page, context }) => {
    await setup(context, { members: [{ role: "viewer", entity: entityOf() }] });
    await gotoReady(page, "/app/ajustes/empresa/");
    await expect(page.getByTestId("entity-readonly")).toContainText("Only owners and administrators can edit");
    await expect(page.getByTestId("entity-settings-form")).toHaveCount(0);
    await expect(page.getByLabel("Legal name")).toHaveCount(0);
    await expect(page.getByText("Acme Co.").first()).toBeVisible();
  });

  test("un miembro (member) tampoco edita; el servidor no escribe aunque se fuerce", async ({ page, context }) => {
    await setup(context, { members: [{ role: "member", entity: entityOf() }] });
    await gotoReady(page, "/app/ajustes/empresa/");
    await expect(page.getByTestId("entity-readonly")).toBeVisible();
    expect(mock.entityPatches).toEqual([]);
  });

  test("añadir una empresa: se crea, pasa a ser la activa y Inicio la muestra", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/equipo/nueva/");
    await expect(page.locator("h1")).toHaveText("Add a company");
    await page.getByLabel("Legal name").fill("Second Shop SL");
    await pickOption(page.getByLabel("Country of establishment"), "ES");
    await page.getByLabel("VAT number").fill("es b12345678");
    await page.getByLabel("Skip for now").check();
    await page.getByRole("button", { name: "Create company", exact: true }).click();
    await page.waitForURL((u) => u.pathname === "/app/");
    await expect(page.locator("h1")).toHaveText("Welcome, Second Shop SL");
    expect(mock.creates).toEqual([{ p_legal_name: "Second Shop SL", p_country: "ES", p_vat_number: "ESB12345678" }]);
    expect(mock.members).toHaveLength(2);
    // Los datos de la cuenta no se tocan: ya estaban.
    expect(mock.patches).toEqual([]);
    expect((await context.cookies()).find((c) => c.name === "ecc_entity")?.value).toBe(NEW_ENTITY);
    await expect(trigger(page)).toContainText("Second Shop SL");
  });

  test("límite del plan: la base de datos lo rechaza y la pantalla ofrece ver los planes, sin error genérico ni empresa nueva", async ({ page, context }) => {
    await setup(context, { entityLimit: 1 });
    await gotoReady(page, "/app/equipo/nueva/");
    await page.getByLabel("Legal name").fill("Third Shop SL");
    await pickOption(page.getByLabel("Country of establishment"), "FR");
    await page.getByLabel("Skip for now").check();
    await page.getByRole("button", { name: "Create company", exact: true }).click();
    const limit = page.getByTestId("entity-plan-limit");
    await expect(limit).toContainText("You have reached the companies your plan includes");
    await expect(limit.getByRole("link", { name: "See plans" })).toHaveAttribute("href", "/en/plans/");
    expect(mock.creates).toHaveLength(1);
    expect(mock.members).toHaveLength(1);
    expect(new URL(page.url()).pathname).toBe("/app/equipo/nueva/");
    await expect(page.getByLabel("Legal name")).toHaveValue("Third Shop SL");
    await expect(alertOf(page).filter({ hasText: "Something went wrong" })).toHaveCount(0);
  });

  test("límite del plan en español", async ({ page, context }) => {
    await setup(context, { entityLimit: 1 }, "es");
    await gotoReady(page, "/app/equipo/nueva/");
    await page.getByLabel("Razón social").fill("Tercera Tienda SL");
    await pickOption(page.getByLabel("País de establecimiento"), "FR");
    await page.getByLabel("Saltar por ahora").check();
    await page.getByRole("button", { name: "Crear la empresa", exact: true }).click();
    await expect(page.getByTestId("entity-plan-limit")).toContainText("Has llegado al número de empresas que incluye tu plan");
    await expect(page.getByTestId("entity-plan-limit").getByRole("link", { name: "Ver planes" })).toHaveAttribute("href", "/planes/");
  });

  test("sin sesión, las pantallas de empresas redirigen a /acceso/ con el destino", async ({ request }) => {
    for (const path of ["/app/equipo/", "/app/equipo/nueva/", "/app/ajustes/empresa/"]) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), path).toBe(307);
      const loc = new URL(res.headers().location!, ORIGIN);
      expect(loc.pathname).toBe("/acceso/");
      expect(loc.searchParams.get("next")).toBe(path);
    }
  });

  test("con el segundo factor pendiente, el proxy lleva al desafío también en las pantallas de empresas", async ({ request, context }) => {
    const factor = { id: FACTOR_ID, factor_type: "totp", status: "verified", friendly_name: "x", created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z" };
    await setup(context, { user: baseUser({ factors: [factor] }), aal: "aal1" });
    const header = (await context.cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
    for (const path of ["/app/equipo/", "/app/equipo/nueva/", "/app/ajustes/empresa/", "/app/bienvenida/"]) {
      const res = await request.get(path, { maxRedirects: 0, headers: { cookie: header } });
      expect(res.status(), path).toBe(307);
      expect(new URL(res.headers().location!, ORIGIN).pathname).toBe("/acceso/mfa/");
    }
  });

  test("sin las condiciones aceptadas, las pantallas de empresas llevan a /aceptar-condiciones/", async ({ request, context }) => {
    await setup(context, { profile: completeProfile({ privacy_accepted_at: null }) });
    const header = (await context.cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
    for (const path of ["/app/equipo/", "/app/equipo/nueva/", "/app/ajustes/empresa/", "/app/bienvenida/"]) {
      const res = await request.get(path, { maxRedirects: 0, headers: { cookie: header } });
      expect(res.status(), path).toBe(307);
      expect(new URL(res.headers().location!, ORIGIN).pathname, path).toBe("/aceptar-condiciones/");
    }
  });

  for (const [lang, width] of [["en", 390], ["en", 1280], ["es", 390], ["es", 1280]] as const) {
    test(`axe (${lang}, ${width} px): lista, alta, ajustes de la empresa y bienvenida, con selector y errores visibles`, async ({ page, context }) => {
      const { default: AxeBuilder } = await import("@axe-core/playwright");
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      const check = async (path: string, label: string) => {
        await gotoReady(page, path);
        const r = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
        expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`), `${label} @${lang}/${width}`).toEqual([]);
      };
      await setup(context, { members: two() }, lang);
      await check("/app/equipo/", "lista");
      await check("/app/equipo/nueva/", "alta");
      await check("/app/ajustes/empresa/", "ajustes");
      await gotoReady(page, "/app/equipo/nueva/");
      await page.getByTestId("entity-form-add").locator("button[type=submit]").click();
      await expect(errorsOf(page).first()).toBeVisible();
      const r = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
      expect(r.violations.map((v) => v.id), `alta con errores @${lang}/${width}`).toEqual([]);
      await trigger(page).click();
      // La lista flotante de PremiumSelect va en un portal fuera de los puntos de referencia (patrón habitual de un combobox); el resto de reglas sí se exigen.
      const open = await new AxeBuilder({ page }).withTags(AXE_TAGS).disableRules(["region"]).analyze();
      expect(open.violations.map((v) => v.id), `selector abierto @${lang}/${width}`).toEqual([]);
      await page.keyboard.press("Escape");
      await setup(context, { profile: completeProfile({ company_name: null, country_of_establishment: null, onboarding_step: "start" }) }, lang);
      await check("/app/bienvenida/", "bienvenida");
    });
  }

  const LONG = "Empresa Internacional de Comercio Electrónico y Servicios Transfronterizos Sociedad Limitada Unipersonal";
  for (const lang of ["en", "es"] as const) {
    for (const width of [320, 375, 768, 1024, 1280, 1920]) {
      test(`${lang} a ${width} px: empresas no desbordan, las tarjetas de una fila miden lo mismo y sus acciones quedan alineadas abajo`, async ({ page, context }) => {
        await page.setViewportSize({ width, height: 900 });
        const members = [
          { role: "owner", entity: entityOf({ id: ENTITY_A, legal_name: LONG }) },
          { role: "admin", entity: entityOf({ id: ENTITY_B, legal_name: "Beta GmbH", country_of_establishment: "DE", vat_number: "DE123456789", created_at: "2026-12-02T10:00:00Z" }) },
          { role: "viewer", entity: entityOf({ id: "eeeeeeee-eeee-4eee-8eee-000000000005", legal_name: "C", country_of_establishment: "GB", vat_number: null, created_at: "2026-12-03T10:00:00Z" }) },
        ];
        await setup(context, { members }, lang);
        for (const path of ["/app/", "/app/equipo/", "/app/equipo/nueva/", "/app/ajustes/", "/app/ajustes/empresa/"]) {
          await gotoReady(page, path);
          const o = await overflowOf(page);
          expect(o.offenders, `${path} @${width}`).toEqual([]);
          expect(o.scrollWidth, `${path} @${width}`).toBeLessThanOrEqual(o.vw);
        }
        // Bienvenida (sin empresas).
        await setup(context, { profile: completeProfile({ company_name: null, country_of_establishment: null, onboarding_step: "start" }) }, lang);
        await gotoReady(page, "/app/bienvenida/");
        const ob = await overflowOf(page);
        expect(ob.offenders, `bienvenida @${width}`).toEqual([]);
        expect(ob.scrollWidth, `bienvenida @${width}`).toBeLessThanOrEqual(ob.vw);
        await setup(context, { members }, lang);
        await gotoReady(page, "/app/equipo/");
        const cards = await page.getByTestId("entity-card").evaluateAll((els) =>
          els.map((e) => {
            const r = e.getBoundingClientRect();
            const last = [...e.querySelectorAll("a[href], button")].filter((b) => b.getBoundingClientRect().width > 0).pop();
            return { top: Math.round(r.top), height: Math.round(r.height * 10) / 10, bottom: Math.round(r.bottom), actionBottom: last ? Math.round(last.getBoundingClientRect().bottom) : null };
          }),
        );
        const rows = new Map<number, typeof cards>();
        for (const c of cards) rows.set(c.top, [...(rows.get(c.top) ?? []), c]);
        for (const row of rows.values()) {
          if (row.length < 2) continue;
          expect(Math.max(...row.map((c) => c.height)) - Math.min(...row.map((c) => c.height)), `alturas @${width}`).toBeLessThanOrEqual(1);
          expect(Math.max(...row.map((c) => c.bottom - (c.actionBottom ?? c.bottom))) - Math.min(...row.map((c) => c.bottom - (c.actionBottom ?? c.bottom))), `acciones al pie @${width}`).toBeLessThanOrEqual(2);
        }
      });
    }
  }

  test("el selector con tres empresas de nombres largos no se sale de la barra en móvil y su lista cabe en pantalla (320 px)", async ({ page, context }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await setup(context, { members: [{ role: "owner", entity: entityOf({ id: ENTITY_A, legal_name: LONG }) }, { role: "owner", entity: entityOf({ id: ENTITY_B, legal_name: `${LONG} II`, created_at: "2026-12-02T10:00:00Z" }) }] });
    await gotoReady(page, "/app/");
    await trigger(page).click();
    const menu = await rect(page, "[data-testid=entity-select-menu]");
    expect(menu.left).toBeGreaterThanOrEqual(0);
    expect(menu.right).toBeLessThanOrEqual(320);
    const o = await overflowOf(page);
    expect(o.offenders).toEqual([]);
  });
});

// ── Documentos (D8): lista, subida, descarga, edición y borrado de los documentos de la empresa ───────────────────────────────
test.describe("documentos (D8)", () => {
  const DOC_A = "eeeeeeee-eeee-4eee-8eee-000000000001";
  const DOC_B = "eeeeeeee-eeee-4eee-8eee-000000000002";
  const DOC_C = "eeeeeeee-eeee-4eee-8eee-000000000003";
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const docOf = (over: Partial<MockDoc> = {}): MockDoc => ({
    id: DOC_A,
    entity_id: ENTITY_A,
    storage_path: `${ENTITY_A}/${randomUUID()}.pdf`,
    title: "VAT certificate",
    category: "vat_certificate",
    mime_type: "application/pdf",
    size_bytes: 123_456,
    sha256: "a".repeat(64),
    created_at: "2026-12-03T10:00:00Z",
    expires_on: null,
    uploaded_by: USER_ID,
    uploaded_by_staff: false,
    evidence: false,
    engagement_id: null,
    ...over,
  });
  const PDF = minimalPdf(); // con xref: la revisión del PDF se ancla en ella (D8, H1-bis)
  const roleMembers = (role: string) => [{ role, entity: entityOf({ id: ENTITY_A, legal_name: "Acme Co." }) }];
  const LONG = "Certificado de residencia fiscal expedido por la Agencia Tributaria de Corea del Sur para el ejercicio 2026 copia compulsada";
  const several = () => [
    docOf({ id: DOC_A, title: "VAT certificate", expires_on: day(10), created_at: "2026-12-03T10:00:00Z" }),
    docOf({ id: DOC_B, title: LONG, category: "tax_residence_certificate", mime_type: "image/png", storage_path: `${ENTITY_A}/${randomUUID()}.png`, sha256: "b".repeat(64), size_bytes: 2_345_678, expires_on: day(-3), uploaded_by: null, created_at: "2026-12-02T10:00:00Z" }),
    docOf({ id: DOC_C, title: "Signed engagement terms", category: "contract", uploaded_by_staff: true, uploaded_by: null, sha256: "c".repeat(64), size_bytes: 880, created_at: "2026-12-01T10:00:00Z" }),
  ];
  type Upload = { name: string; mimeType: string; buffer: Buffer };
  const pick = (page: Page, file: Upload) => page.getByTestId("document-file").setInputFiles(file);
  const fillAndSend = async (page: Page, file: Upload, category: string) => {
    await pick(page, file);
    await pickOption(page.getByLabel("Category"), { label: category });
    await page.getByTestId("document-submit").click();
  };
  const noViolations = async (page: Page, label: string) => {
    const { default: AxeBuilder } = await import("@axe-core/playwright");
    const r = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), label).toEqual([]);
  };

  test("sin sesión: la lista y la ficha redirigen a /acceso/ y la ruta de subida no acepta a un anónimo", async ({ request }) => {
    for (const path of ["/app/documentos/", `/app/documentos/${DOC_A}/`]) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), path).toBe(307);
      expect(new URL(res.headers().location!, ORIGIN).searchParams.get("next")).toBe(path);
    }
    const anon = await request.post(`/api/app/upload/documentos/?entity=${ENTITY_A}`, { multipart: { file: { name: "a.pdf", mimeType: "application/pdf", buffer: PDF }, category: "contract" }, headers: { origin: ORIGIN }, maxRedirects: 0 });
    expect([401, 403]).toContain(anon.status());
    expect(anon.headers()["cache-control"]).toMatch(/no-store/);
  });

  test("un origen ajeno o sin origen no sube nada aunque haya sesión (CSRF)", async ({ context }) => {
    await setup(context, { members: roleMembers("owner") });
    const multipart = { file: { name: "a.pdf", mimeType: "application/pdf", buffer: PDF }, category: "contract" };
    const evil = await context.request.post(`/api/app/upload/documentos/?entity=${ENTITY_A}`, { multipart, headers: { origin: "https://evil.example" } });
    expect(evil.status()).toBe(403);
    const none = await context.request.post(`/api/app/upload/documentos/?entity=${ENTITY_A}`, { multipart });
    expect(none.status()).toBe(403);
    expect(mock.docLog).toEqual([]);
  });

  test("estado vacío honesto, menú con la entrada activa, aviso de privacidad y subida visible (en inglés)", async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await setup(context, { members: roleMembers("owner") });
    const csp = watchCsp(page);
    await gotoReady(page, "/app/documentos/");
    await expect(page.locator("h1")).toHaveText("Documents");
    await expect(page.getByRole("navigation", { name: "Private area" }).getByRole("link", { name: "Documents" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByText("No documents yet")).toBeVisible();
    await expect(page.getByTestId("document-summary")).toContainText("0 documents");
    await expect(page.getByTestId("document-privacy")).toContainText("Files stay until you delete them");
    await expect(page.getByTestId("document-upload-form")).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/coming soon|próximamente/i);
    expect(csp).toEqual([]);
  });

  test("subir un PDF: valida, muestra el resultado y el documento aparece en la lista con quién lo añadió", async ({ page, context }) => {
    // 1920 px: la lista es una tabla (por debajo de 1536 px son tarjetas).
    await page.setViewportSize({ width: 1920, height: 900 });
    await setup(context, { members: roleMembers("owner") });
    await gotoReady(page, "/app/documentos/");
    // Sin archivo ni categoría: avisos en su sitio y nada viaja.
    await page.getByTestId("document-submit").click();
    await expect(page.getByTestId("document-file-error")).toHaveText("Choose a file first.");
    expect(mock.docLog).toEqual([]);
    await pick(page, { name: "Signed contract 2026.pdf", mimeType: "application/pdf", buffer: PDF });
    await expect(page.getByLabel("Name")).toHaveValue("Signed contract 2026");
    await page.getByTestId("document-submit").click();
    await expect(errorsOf(page)).toContainText("Choose a category from the list.");
    await pickOption(page.getByLabel("Category"), { label: "Contract" });
    await page.getByLabel("Expiry date").fill(day(200));
    await page.getByTestId("document-submit").click();
    await expect(page.getByTestId("document-uploaded")).toHaveText("Uploaded: Signed contract 2026.");
    // El servidor (clave de servicio) escribe primero el objeto y después da de alta la fila; el mock rechaza ambas cosas con la sesión.
    expect(mock.docLog.filter((l) => l === "register" || l.startsWith("upload:"))).toEqual([expect.stringMatching(new RegExp(`^upload:${ENTITY_A}/[0-9a-f-]{36}\\.pdf$`)), "register"]);
    expect(mock.docs).toHaveLength(1);
    expect(mock.docs[0]).toMatchObject({ title: "Signed contract 2026", category: "contract", mime_type: "application/pdf", entity_id: ENTITY_A, expires_on: day(200) });
    expect([...mock.objects.values()][0]).toMatchObject({ contentType: "application/pdf" });
    // La lista se refresca sola y el formulario queda limpio.
    const row = page.getByRole("row", { name: /Signed contract 2026/ });
    await expect(row).toContainText("PDF");
    await expect(row).toContainText("You");
    await expect(row).toContainText("Valid until");
    await expect(page.getByTestId("document-summary")).toContainText("1 document");
    await expect(page.getByLabel("Name")).toHaveValue("");
  });

  test("un HTML disfrazado de PDF se rechaza con un aviso claro y no se registra ni se sube nada", async ({ page, context }) => {
    await setup(context, { members: roleMembers("owner") });
    await gotoReady(page, "/app/documentos/");
    await fillAndSend(page, { name: "invoice.pdf", mimeType: "application/pdf", buffer: Buffer.from("<!doctype html><html><body><script>alert(1)</script></body></html>".padEnd(64, " ")) }, "Contract");
    await expect(page.getByTestId("document-file-error")).toContainText("This file type is not accepted");
    await expect(page.getByTestId("document-file")).toBeFocused();
    expect(mock.docLog).toEqual([]);
    expect(mock.docs).toHaveLength(0);
  });

  test("un PDF con JavaScript se rechaza y dice por qué", async ({ page, context }) => {
    await setup(context, { members: roleMembers("owner") });
    await gotoReady(page, "/app/documentos/");
    await fillAndSend(page, { name: "form.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\n1 0 obj\n<< /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >>\nendobj\n") }, "Contract");
    await expect(page.getByTestId("document-file-error")).toContainText("scripts, forms, attachments (including the XML inside an e-invoice) or automatic actions");
    expect(mock.docs).toHaveLength(0);
  });

  test("un archivo de más de 10 MB se avisa en el navegador sin enviarlo", async ({ page, context }) => {
    await setup(context, { members: roleMembers("owner") });
    await gotoReady(page, "/app/documentos/");
    await fillAndSend(page, { name: "big.pdf", mimeType: "application/pdf", buffer: Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024)]) }, "Contract");
    await expect(page.getByTestId("document-file-error")).toContainText("larger than 10 MB");
    expect(mock.docLog).toEqual([]);
  });

  test("duplicado y límite del plan: mensajes propios, sin el texto de la base de datos y sin dejar objetos", async ({ page, context }) => {
    await setup(context, { members: roleMembers("owner") });
    await gotoReady(page, "/app/documentos/");
    mock.registerError = "plan_limit:storageMb detalle interno";
    await fillAndSend(page, { name: "a.pdf", mimeType: "application/pdf", buffer: PDF }, "Contract");
    await expect(alertOf(page)).toContainText("reached the storage included in your plan");
    await expect(page.locator("body")).not.toContainText("detalle interno");
    mock.registerError = null;
    await fillAndSend(page, { name: "a.pdf", mimeType: "application/pdf", buffer: PDF }, "Contract");
    await expect(page.getByTestId("document-uploaded")).toBeVisible();
    await fillAndSend(page, { name: "same.pdf", mimeType: "application/pdf", buffer: PDF }, "Contract");
    await expect(alertOf(page)).toContainText("This exact file is already in your documents");
    expect(mock.docs).toHaveLength(1);
    expect(mock.objects.size).toBe(1);
  });

  test("si el alta falla después de escribir el objeto, el servidor retira el objeto y no queda nada", async ({ page, context }) => {
    await setup(context, { members: roleMembers("owner") });
    await gotoReady(page, "/app/documentos/");
    mock.registerError = "hard_limit:documents detalle interno";
    await fillAndSend(page, { name: "a.pdf", mimeType: "application/pdf", buffer: PDF }, "Contract");
    await expect(alertOf(page)).toBeVisible();
    await expect(page.locator("body")).not.toContainText("detalle interno");
    expect(mock.docs).toHaveLength(0);
    expect(mock.objects.size).toBe(0);
    expect(mock.docLog.filter((l) => l === "register" || l.startsWith("upload:") || l === "delete-object")).toEqual([expect.stringMatching(/^upload:/), "register", "delete-object"]);
  });

  test("si el almacenamiento falla al escribir el objeto, no se registra nada y no se promete nada", async ({ page, context }) => {
    await setup(context, { members: roleMembers("owner") });
    await gotoReady(page, "/app/documentos/");
    mock.failObjectUpload = true;
    await fillAndSend(page, { name: "a.pdf", mimeType: "application/pdf", buffer: PDF }, "Contract");
    await expect(alertOf(page)).toContainText("We could not save the file. Nothing was added.");
    await expect(page.locator("body")).not.toContainText("secreto-interno");
    expect(mock.docs).toHaveLength(0);
    expect(mock.docLog.filter((l) => l === "register" || l === "delete-row")).toEqual([]);
    // A failed put may leave a partial object, so the server removes the path (upload.ts, round 4); it must not register or delete a row.
    expect(mock.docLog).toEqual([expect.stringMatching(/^upload:/), "delete-object"]);
    expect(mock.objects.size).toBe(0);
  });

  const MANY = (n: number) =>
    Array.from({ length: n }, (_v, i) =>
      docOf({ id: `eeeeeeee-eeee-4eee-8eee-${String(1000 + i).padStart(12, "0")}`, title: `Doc ${String(i + 1).padStart(2, "0")}`, sha256: i.toString(16).padStart(64, "0"), storage_path: `${ENTITY_A}/${randomUUID()}.pdf`, created_at: new Date(Date.UTC(2026, 11, 3, 10, 0, 0) - i * 60_000).toISOString() }),
    );

  test("paginación en el servidor: 20 por página con el total exacto, sin recortar filas; una página que ya no existe lleva a la última", async ({ page, context }) => {
    await page.setViewportSize({ width: 1920, height: 900 });
    await setup(context, { members: roleMembers("owner"), docs: MANY(45) });
    await gotoReady(page, "/app/documentos/");
    await expect(page.getByTestId("document-summary")).toContainText("45 documents");
    await expect(page.locator("[data-testid=document-link]:visible")).toHaveCount(20);
    await expect(page.locator("[data-testid=document-link]:visible").first()).toHaveText("Doc 01");
    await expect(page.getByTestId("document-page-of")).toHaveText("Page 1 of 3");
    await expect(page.getByTestId("document-prev")).toHaveCount(0);
    // La tabla muestra todas las filas de su página: sin altura máxima ni barra de desplazamiento vertical.
    const clip = await page.getByRole("region", { name: /Documents of this company/ }).evaluate((el) => ({ scroll: el.scrollHeight, client: el.clientHeight }));
    expect(clip.scroll).toBeLessThanOrEqual(clip.client + 1);
    await page.getByTestId("document-next").click();
    await expect(page.getByTestId("document-page-of")).toHaveText("Page 2 of 3");
    await expect(page.locator("[data-testid=document-link]:visible").first()).toHaveText("Doc 21");
    await expect(page.locator("[data-testid=document-link]:visible")).toHaveCount(20);
    await page.getByTestId("document-next").click();
    await expect(page.getByTestId("document-page-of")).toHaveText("Page 3 of 3");
    await expect(page.locator("[data-testid=document-link]:visible")).toHaveCount(5);
    await expect(page.getByTestId("document-next")).toHaveCount(0);
    await page.getByTestId("document-prev").click();
    await expect(page.getByTestId("document-page-of")).toHaveText("Page 2 of 3");
    await gotoReady(page, "/app/documentos/?page=9");
    expect(new URL(page.url()).searchParams.get("page")).toBe("3");
    await expect(page.locator("[data-testid=document-link]:visible")).toHaveCount(5);
    for (const raw of ["abc", "0", "-2", "1.5", "99999"]) {
      await gotoReady(page, `/app/documentos/?page=${raw}`);
      await expect(page.getByTestId("document-page-of")).toHaveText("Page 1 of 3");
    }
  });

  test("en español la paginación habla español y con 20 documentos o menos no aparece", async ({ page, context }) => {
    await setup(context, { members: roleMembers("owner"), docs: MANY(21) }, "es");
    await gotoReady(page, "/app/documentos/");
    await expect(page.getByTestId("document-page-of")).toHaveText("Página 1 de 2");
    await expect(page.getByRole("navigation", { name: "Páginas de documentos" }).getByRole("link", { name: "Siguiente" })).toBeVisible();
    await setup(context, { members: roleMembers("owner"), docs: MANY(20) }, "es");
    await gotoReady(page, "/app/documentos/");
    await expect(page.getByTestId("document-paging")).toHaveCount(0);
  });

  test("descargar: enlace firmado como adjunto con un nombre seguro derivado del título y del tipo", async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await setup(context, { members: roleMembers("viewer"), docs: [docOf({ title: "Certificado de IVA ñ", id: DOC_A })] });
    await gotoReady(page, "/app/documentos/");
    const download = page.waitForEvent("download");
    await page.locator("[data-testid=document-download]:visible").first().click();
    const d = await download;
    expect(d.suggestedFilename()).toBe("Certificado-de-IVA-n.pdf");
    expect(mock.docLog).toEqual(expect.arrayContaining([expect.stringMatching(/^sign:/), "download:Certificado-de-IVA-n.pdf"]));
    // H3: el enlace lo firma el servidor con la clave de servicio; la sesión de la persona nunca pide firmar nada al almacenamiento.
    expect(mock.docLog.filter((l) => l.startsWith("client-sign:"))).toEqual([]);
  });

  test("un fallo al firmar el enlace se avisa junto al botón, sin texto interno", async ({ page, context }) => {
    await setup(context, { members: roleMembers("owner"), docs: [docOf()] });
    await gotoReady(page, "/app/documentos/");
    mock.failSign = true;
    await page.locator("[data-testid=document-download]:visible").first().click();
    await expect(alertOf(page)).toContainText("Something went wrong. Try again.");
  });

  test("un lector ve la lista y descarga, pero no sube ni edita ni borra", async ({ page, context }) => {
    await setup(context, { members: roleMembers("viewer"), docs: [docOf({ title: "Reader copy" })] });
    await gotoReady(page, "/app/documentos/");
    await expect(page.getByTestId("document-readonly")).toContainText("You can read documents but not add them");
    await expect(page.getByTestId("document-upload-form")).toHaveCount(0);
    await expect(page.getByTestId("document-add")).toHaveCount(0);
    await page.locator("[data-testid=document-link]:visible").first().click();
    await expect(page.locator("h1")).toHaveText("Reader copy");
    await expect(page.getByTestId("document-readonly")).toContainText("Read only");
    await expect(page.getByTestId("document-edit-form")).toHaveCount(0);
    await expect(page.getByTestId("document-delete")).toHaveCount(0);
    await expect(page.locator("[data-testid=document-download]:visible").first()).toBeVisible();
  });

  test("un documento aportado por ECC o de un encargo no se edita ni se borra desde el cliente", async ({ page, context }) => {
    await setup(context, { members: roleMembers("owner"), docs: [docOf({ id: DOC_C, title: "Signed engagement terms", uploaded_by_staff: true, uploaded_by: null })] });
    await gotoReady(page, `/app/documentos/${DOC_C}/`);
    await expect(page.getByTestId("document-locked")).toContainText("added by ECC or belongs to an engagement");
    await expect(page.getByTestId("document-edit-form")).toHaveCount(0);
    await expect(page.getByTestId("document-delete")).toHaveCount(0);
    await expect(page.getByTestId("document-facts")).toContainText("ECC");
  });

  test("editar nombre, categoría y caducidad de la ficha; la lista lo refleja; un nombre vacío se avisa", async ({ page, context }) => {
    await setup(context, { members: roleMembers("member"), docs: [docOf({ title: "Old name" })] });
    await gotoReady(page, `/app/documentos/${DOC_A}/`);
    await page.getByLabel("Name").fill("   ");
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(errorsOf(page)).toContainText("Write a name for the document.");
    expect(mock.docLog).toEqual([]);
    await page.getByLabel("Name").fill("New name");
    await pickOption(page.getByLabel("Category"), { label: "Contract" });
    await page.getByLabel("Expiry date").fill(day(400));
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByTestId("document-saved")).toHaveText("Saved.");
    expect(mock.docs[0]).toMatchObject({ title: "New name", category: "contract", expires_on: day(400) });
    await expect(page.locator("h1")).toHaveText("New name");
  });

  test("borrar: confirmación en la página, primero la reserva, luego el objeto y después la fila, vuelta a la lista con aviso; «Keep it» no borra", async ({ page, context }) => {
    await setup(context, { members: roleMembers("owner"), docs: [docOf({ title: "To remove" })] });
    await gotoReady(page, `/app/documentos/${DOC_A}/`);
    await page.getByTestId("document-delete").click();
    await expect(page.getByTestId("document-delete-confirm")).toContainText("Delete this document for good?");
    await expect(page.getByTestId("document-delete-yes")).toBeFocused();
    await page.getByRole("button", { name: "Keep it" }).click();
    await expect(page.getByTestId("document-delete")).toBeFocused();
    expect(mock.docs).toHaveLength(1);
    await page.getByTestId("document-delete").click();
    await page.getByTestId("document-delete-yes").click();
    await expect(page.getByTestId("document-deleted")).toHaveText("Document deleted.");
    expect(new URL(page.url()).pathname).toBe("/app/documentos/");
    expect(mock.docs).toHaveLength(0);
    expect(mock.objects.size).toBe(0);
    expect(mock.docLog.filter((l) => l.startsWith("delete") || l.startsWith("reserve:"))).toEqual([`reserve:${DOC_A}`, "delete-object", "delete-row"]);
    await expect(page.getByText("No documents yet")).toBeVisible();
  });

  test("un documento de otra empresa o un id que no es uuid dan 404 dentro del marco", async ({ page, context }) => {
    await setup(context, { members: roleMembers("owner"), docs: [docOf({ id: DOC_B, entity_id: ENTITY_FOREIGN, storage_path: `${ENTITY_FOREIGN}/${randomUUID()}.pdf` })] });
    for (const id of [DOC_B, "no-es-un-uuid", DOC_A]) {
      const res = await page.goto(`/app/documentos/${id}/`);
      expect(res?.status(), id).toBe(404);
      await expect(page.getByRole("navigation", { name: "Private area" })).toBeVisible();
    }
  });

  test("con dos empresas, la lista es la de la empresa activa y la subida lleva su id", async ({ page, context }) => {
    const members = [
      { role: "owner", entity: entityOf({ id: ENTITY_A, legal_name: "Acme Co." }) },
      { role: "owner", entity: entityOf({ id: ENTITY_B, legal_name: "Beta Trading GmbH", created_at: "2026-12-02T10:00:00Z" }) },
    ];
    await setup(context, { members, docs: [docOf({ title: "Acme only" }), docOf({ id: DOC_B, entity_id: ENTITY_B, title: "Beta only", storage_path: `${ENTITY_B}/${randomUUID()}.pdf`, sha256: "d".repeat(64) })] });
    await context.addCookies([{ name: "ecc_entity", value: ENTITY_B, url: `${ORIGIN}/app/` }]);
    await gotoReady(page, "/app/documentos/");
    await expect(page.getByRole("link", { name: "Beta only" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Acme only" })).toHaveCount(0);
    await fillAndSend(page, { name: "n.pdf", mimeType: "application/pdf", buffer: PDF }, "Contract");
    await expect(page.getByTestId("document-uploaded")).toBeVisible();
    expect(mock.docs.find((d) => d.title === "n")?.entity_id).toBe(ENTITY_B);
  });

  test("español: textos naturales en la lista, la subida, la ficha y los avisos", async ({ page, context }) => {
    await setup(context, { members: roleMembers("owner"), docs: several() }, "es");
    await gotoReady(page, "/app/documentos/");
    await expect(page.locator("h1")).toHaveText("Documentos");
    await expect(page.getByRole("navigation", { name: "Área privada" }).getByRole("link", { name: "Documentos" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("document-summary")).toContainText("3 documentos");
    await expect(page.getByRole("heading", { name: "Subir un documento" })).toBeVisible();
    await expect(page.getByTestId("document-privacy")).toContainText("Los archivos se conservan");
    await expect(page.locator("body")).toContainText("Caducado");
    await page.getByTestId("document-submit").click();
    await expect(page.getByTestId("document-file-error")).toHaveText("Elige primero un archivo.");
    await page.locator("[data-testid=document-link]:visible").first().click();
    await expect(page.getByRole("heading", { name: "Detalles" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Borrar documento" })).toBeVisible();
  });

  const WIDTHS_D8 = [320, 375, 768, 1024, 1280, 1920];
  for (const lang of ["en", "es"] as const) {
    for (const width of WIDTHS_D8) {
      test(`${lang} a ${width} px: la lista (nombres largos, caducados, ECC), la ficha y el vacío caben en el ancho y los botones de una fila quedan alineados`, async ({ page, context }) => {
        await page.setViewportSize({ width, height: 900 });
        await setup(context, { members: roleMembers("owner"), docs: several() }, lang);
        for (const path of ["/app/documentos/", `/app/documentos/${DOC_B}/`, `/app/documentos/${DOC_A}/`]) {
          await gotoReady(page, path);
          const o = await overflowOf(page);
          expect(o.offenders, `${path} @${width}`).toEqual([]);
          expect(o.scrollWidth, `${path} @${width}`).toBeLessThanOrEqual(o.vw);
        }
        await gotoReady(page, `/app/documentos/${DOC_A}/`);
        await page.getByTestId("document-delete").click();
        const confirm = await overflowOf(page);
        expect(confirm.offenders, `confirmar @${width}`).toEqual([]);
        // Lista: los botones «Descargar» no se estrujan (una sola línea de texto), miden lo mismo y quedan alineados a la izquierda entre filas o tarjetas.
        await gotoReady(page, "/app/documentos/");
        const buttons = await page.locator("[data-testid=document-download]:visible").evaluateAll((els) =>
          els.map((e) => {
            const r = e.getBoundingClientRect();
            return { h: Math.round(r.height), w: Math.round(r.width), left: Math.round(r.left) };
          }),
        );
        expect(buttons.length).toBe(3);
        expect(new Set(buttons.map((x) => x.h)).size, `alto de los botones @${width}`).toBe(1);
        expect(new Set(buttons.map((x) => x.left)).size, `alineación a la izquierda @${width}`).toBe(1);
        for (const x of buttons) expect(x.w, `botón estrujado @${width}`).toBeGreaterThanOrEqual(100);
        await setup(context, { members: roleMembers("owner") }, lang);
        await gotoReady(page, "/app/documentos/");
        const empty = await overflowOf(page);
        expect(empty.offenders, `vacío @${width}`).toEqual([]);
        expect(empty.scrollWidth, `vacío @${width}`).toBeLessThanOrEqual(empty.vw);
      });
    }
  }

  test("tarjetas del móvil: todas del mismo ancho y sin recortar texto (320 px)", async ({ page, context }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await setup(context, { members: roleMembers("owner"), docs: several() });
    await gotoReady(page, "/app/documentos/");
    const cards = await page.locator("ul[aria-label='Documents of this company'] > li:visible").evaluateAll((els) => els.map((e) => ({ w: Math.round(e.getBoundingClientRect().width), clipped: e.scrollWidth > e.clientWidth + 1 })));
    expect(cards.length).toBe(3);
    expect(new Set(cards.map((c) => c.w)).size).toBe(1);
    expect(cards.some((c) => c.clipped)).toBe(false);
  });

  for (const [width, height] of [
    [390, 844],
    [1280, 900],
  ] as const) {
    for (const lang of ["en", "es"] as const) {
      test(`axe a ${width} px en ${lang}: lista con errores, ficha con confirmación de borrado y vista de lector sin violaciones`, async ({ page, context }) => {
        await page.setViewportSize({ width, height });
        await setup(context, { members: roleMembers("owner"), docs: several() }, lang);
        await gotoReady(page, "/app/documentos/");
        await page.getByTestId("document-submit").click();
        await expect(page.getByTestId("document-file-error")).toBeVisible();
        await noViolations(page, `lista @${width} ${lang}`);
        await gotoReady(page, `/app/documentos/${DOC_A}/`);
        await page.getByTestId("document-delete").click();
        await noViolations(page, `ficha @${width} ${lang}`);
        await setup(context, { members: roleMembers("viewer"), docs: several() }, lang);
        await gotoReady(page, "/app/documentos/");
        await noViolations(page, `lector @${width} ${lang}`);
      });
    }
  }

  test("teclado: el archivo, los campos y el envío se alcanzan con Tab en orden", async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await setup(context, { members: roleMembers("owner"), docs: [docOf()] });
    await gotoReady(page, "/app/documentos/");
    await page.getByTestId("document-file").focus();
    await page.keyboard.press("Tab");
    await expect(page.getByLabel("Name")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("combobox", { name: "Category" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByLabel("Expiry date")).toBeFocused();
    // El campo de fecha del navegador tiene un tramo por día, mes y año: se sale de él con Tab hasta llegar al botón.
    for (let i = 0; i < 5 && !(await page.getByTestId("document-submit").evaluate((e) => e === document.activeElement)); i++) await page.keyboard.press("Tab");
    await expect(page.getByTestId("document-submit")).toBeFocused();
  });

  // Capturas para la auditoría visual (docs/screenshots/d8/): solo con E2E_SHOTS=1, para que una ejecución normal no reescriba los archivos.
  for (const width of WIDTHS_D8) {
    test(`capturas ${width}`, async ({ page, context }) => {
      test.skip(!process.env.E2E_SHOTS, "solo con E2E_SHOTS=1");
      await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      const out = (n: string, lang: string) => `docs/screenshots/d8/${n}-${lang}-${width}.png`;
      for (const lang of ["en", "es"] as const) {
        await setup(context, { members: roleMembers("owner") }, lang);
        await gotoReady(page, "/app/documentos/");
        await page.screenshot({ path: out("vacio", lang), fullPage: true });
        await setup(context, { members: roleMembers("owner"), docs: several() }, lang);
        await gotoReady(page, "/app/documentos/");
        await page.screenshot({ path: out("lista", lang), fullPage: true });
        await gotoReady(page, `/app/documentos/${DOC_A}/`);
        await page.screenshot({ path: out("ficha", lang), fullPage: true });
        await page.getByTestId("document-delete").click();
        await page.screenshot({ path: out("borrar", lang), fullPage: true });
        await setup(context, { members: roleMembers("viewer"), docs: several() }, lang);
        await gotoReady(page, "/app/documentos/");
        await page.screenshot({ path: out("lector", lang), fullPage: true });
        await setup(context, { members: roleMembers("owner"), docs: MANY(45) }, lang);
        await gotoReady(page, "/app/documentos/?page=2");
        await page.screenshot({ path: out("paginada", lang), fullPage: true });
      }
    });
  }
});

// ══ Usuarios de la empresa (TEAM): /app/ajustes/usuarios/ y /invitacion/ ═══════════════════════════════════════════════════════════
// Ruta elegida: /app/equipo/ ya es la lista de empresas (D4); los usuarios de la empresa activa viven en Ajustes (docs/TEAM.md).
/** Una persona distinta por prueba: aceptar tiene límite por persona (10 por minuto) y la suite acepta más veces de las que caben en uno. */
const ownUser = () => ({ user: { ...baseUser(), id: randomUUID() } });
const TEAM_URL = "/app/ajustes/usuarios/";
const SHOTS = "docs/screenshots/team-ui";
// Cookie de la invitación (L1): con el sitio por https (el servidor de la prueba se compila con el valor por defecto) es `__Host-ecc_invite` con Path=/;
// con NEXT_PUBLIC_SITE_URL en http es `ecc_invite` con Path=/invitacion/ (src/server/team/links.ts).
const SECURE_SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://asesoriafiscalecommerce.es").startsWith("https://");
const INVITE_COOKIE = SECURE_SITE ? "__Host-ecc_invite" : "ecc_invite";
const INVITE_PATH = SECURE_SITE ? "/" : "/invitacion/";
/**
 * Captura a página completa EN REPOSO (N7 y artefacto de captura de la cabecera móvil): vuelve arriba (la cabecera fija y el menú lateral se
 * pintan donde estaba el desplazamiento en una captura completa), quita el puntero de encima de cualquier botón (el estado `hover` y su transición
 * de 200 ms salían en las capturas como botones «a medio deshabilitar») y espera a que acaben las transiciones.
 */
async function snap(page: Page, path: string) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.mouse.move(0, 0);
  await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined));
  await page.waitForTimeout(350);
  await page.screenshot({ path, fullPage: true });
}
const TEAM_WIDTHS = [320, 375, 768, 1024, 1280, 1920];
const teamCalls = (fn: string) => mock.team.calls.filter((c) => c.fn === fn);
const memberRow = (page: Page, name: string | RegExp) => page.getByTestId("team-member").filter({ hasText: name });
const inviteRow = (page: Page, hint: string) => page.getByTestId("team-invitation").filter({ hasText: hint });
/** La persona de la sesión con otro rol (la lista de TEAM la marca `is_me`) y la empresa con otro propietario. */
const teamAs = (role: string): Partial<TeamMock> => ({
  members: [
    { user_id: MEMBER_CARLA, role: "owner", joined_at: "2026-12-01T10:00:00Z", full_name: "Carla Ruiz", email: "carla@acme.example", is_me: false },
    { user_id: MEMBER_LUCIA, role: "admin", joined_at: "2026-12-02T09:00:00Z", full_name: "Lucía Weber", email: "lucia@acme.example", is_me: false },
    { user_id: MEMBER_ANA, role, joined_at: "2026-12-03T09:00:00Z", full_name: "Ana Pérez", email: "ana@acme.example", is_me: true },
    { user_id: MEMBER_PABLO, role: "member", joined_at: "2026-12-04T09:30:00Z", full_name: "Pablo Díaz", email: "pablo@acme.example", is_me: false },
    { user_id: "00000000-0000-4000-8000-0000000000b5", role: "viewer", joined_at: "2026-12-05T09:30:00Z", full_name: "Vera Solé", email: "vera@acme.example", is_me: false },
  ],
});

test.describe("usuarios de la empresa: pantalla del propietario", () => {
  test("inglés: formulario de invitación, plazas, miembros, invitaciones y actividad; la entrada del menú queda activa", async ({ page, context }) => {
    await setup(context);
    const csp = watchCsp(page);
    const res = await gotoReady(page, TEAM_URL);
    expect(res?.status()).toBe(200);
    expect(res?.headers()["x-robots-tag"]).toMatch(/noindex/);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("h1")).toHaveText("Users");
    await expect(page.getByRole("navigation", { name: "Private area" }).getByRole("link", { name: "Users" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("team-invite")).toContainText("4 of 5 used. 1 seat left");
    await expect(page.getByTestId("team-member")).toHaveCount(3);
    // Yo: sin controles (nadie cambia su rol ni se quita a sí mismo) ni el titular.
    const me = memberRow(page, "Ana Pérez");
    await expect(me).toContainText("You");
    await expect(me).toContainText("Owner");
    await expect(me.getByTestId("team-role-select")).toHaveCount(0);
    await expect(me.getByTestId("team-remove")).toHaveCount(0);
    await expect(memberRow(page, "Lucía Weber").getByTestId("team-role-select")).toBeVisible();
    await expect(memberRow(page, "Lucía Weber")).toContainText("lucia@acme.example");
    // Sin nombre de perfil: se muestra el correo, una sola vez.
    await expect(memberRow(page, "pablo@acme.example")).toHaveCount(1);
    await expect(page.getByTestId("team-invitation")).toHaveCount(3);
    await expect(inviteRow(page, "c•••@acme.example")).toContainText("Pending");
    await expect(inviteRow(page, "c•••@acme.example")).toContainText("Invited by Lucía Weber");
    await expect(inviteRow(page, "o•••@old.example")).toContainText("Expired");
    await expect(inviteRow(page, "o•••@old.example").getByTestId("team-resend")).toBeVisible();
    await expect(inviteRow(page, "o•••@old.example").getByTestId("team-revoke")).toHaveCount(0);
    await expect(inviteRow(page, "r•••@gone.example")).toContainText("Revoked");
    await expect(inviteRow(page, "r•••@gone.example").getByTestId("team-resend")).toHaveCount(0);
    // Traza: un revoke sin autor es del sistema, y las invitaciones se nombran por su pista.
    const activity = page.getByTestId("team-activity");
    await expect(activity).toContainText("System (account deleted) revoked the invitation to r•••@gone.example");
    await expect(activity).toContainText("Lucía Weber invited c•••@acme.example");
    await expect(activity).toContainText("pablo@acme.example accepted the invitation");
    await expect(activity).toContainText("Ana Pérez changed the role of Lucía Weber to Administrator");
    // El propietario no puede salir: se le explica, sin botón.
    await expect(page.getByTestId("team-leave-owner")).toBeVisible();
    await expect(page.getByTestId("team-leave-button")).toHaveCount(0);
    // Nunca aparece un enlace de invitación ni un token, ni texto de la base de datos.
    const html = await page.content();
    expect(html).not.toMatch(/\/invitacion\/[A-Za-z0-9_-]{20,}/);
    expect(html).not.toMatch(/team_|plan_limit|hard_limit/);
    expect(html).not.toMatch(/próximamente|coming soon/i);
    expect(csp).toEqual([]);
    expect(teamCalls("team_list").length).toBeGreaterThanOrEqual(1);
    for (const c of teamCalls("team_list")) expect(c.args).toEqual({ p_entity: ENTITY_A });
  });

  test("español de España: títulos, plazas, estados y la traza del sistema", async ({ page, context }) => {
    await setup(context, {}, "es");
    await gotoReady(page, TEAM_URL);
    await expect(page.locator("h1")).toHaveText("Usuarios");
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
    await expect(page.getByTestId("team-invite")).toContainText("4 de 5 en uso. Queda 1 plaza");
    await expect(page.getByRole("button", { name: "Enviar invitación" })).toBeVisible();
    await expect(inviteRow(page, "c•••@acme.example")).toContainText("Pendiente");
    await expect(inviteRow(page, "o•••@old.example")).toContainText("Caducada");
    await expect(page.getByTestId("team-activity")).toContainText("Sistema (cuenta eliminada) revocó la invitación a r•••@gone.example");
    await expect(page.getByTestId("team-leave-owner")).toContainText("Eres el titular");
  });

  test("invitar: manda correo normalizado y rol, el autor sale de la sesión, la invitación aparece y no se muestra ningún enlace", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, TEAM_URL);
    await page.getByLabel("Email address").fill("  New.Person@Acme.example ");
    await page.getByRole("radio", { name: /^Viewer:/ }).check();
    await page.getByRole("button", { name: "Send invitation" }).click();
    // Sin Resend configurado el correo no sale («disabled»): la invitación existe y se ofrece reenviar.
    await expect(page.getByTestId("team-notice")).toContainText("The invitation for new.person@acme.example was created, but the email may not have gone out");
    const calls = teamCalls("team_invite");
    expect(calls).toHaveLength(1);
    expect(calls[0]!.args).toMatchObject({ p_entity: ENTITY_A, p_email: "new.person@acme.example", p_role: "viewer" });
    expect(String(calls[0]!.args.p_token_hash)).toMatch(/^[0-9a-f]{64}$/);
    expect(Object.keys(calls[0]!.args).sort()).toEqual(["p_email", "p_entity", "p_role", "p_token_hash"]);
    await expect(inviteRow(page, "n•••@acme.example")).toContainText("Pending");
    await expect(page.getByLabel("Email address")).toHaveValue("");
    expect(await page.content()).not.toMatch(/\/invitacion\/[A-Za-z0-9_-]{20,}/);
  });

  test("errores de la base de datos: mensajes cerrados, con enlace a los planes si no hay plazas, y un correo no válido no llega al servidor", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, TEAM_URL);
    const send = async (email: string) => {
      await page.getByLabel("Email address").fill(email);
      await page.getByRole("button", { name: "Send invitation" }).click();
    };
    await send("not-an-email");
    await expect(page.locator(".form-error")).toContainText("Enter a valid email address.");
    expect(teamCalls("team_invite")).toHaveLength(0);
    const cases: Array<[string, string]> = [
      ["cooldown@acme.example", "Wait a minute before sending to this address again."],
      ["limit@acme.example", "Too many invitations to this company or this address for now."],
      ["member@acme.example", "That person is already a member of this company."],
      ["adminonly@acme.example", "Only the owner can give the administrator role"],
      ["seats@acme.example", "Your plan has no more seats."],
    ];
    for (const [email, text] of cases) {
      await send(email);
      await expect(page.getByTestId("team-notice")).toContainText(text);
      const t = await page.getByTestId("team-notice").innerText();
      expect(t).not.toMatch(/team_|plan_limit|hard_limit|P0001|permission denied/);
    }
    // seat_limit ofrece ver los planes (página de planes en inglés).
    await expect(page.getByTestId("team-notice").getByRole("link", { name: "See plans" })).toHaveAttribute("href", "/en/plans/");
  });

  test("reenviar: pide la dirección completa de nuevo, comprueba que corresponde a la pista y rota el enlace (misma invitación, un envío más)", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, TEAM_URL);
    const row = inviteRow(page, "c•••@acme.example");
    await row.getByTestId("team-resend").click();
    const form = row.getByTestId("team-resend-form");
    await expect(form).toContainText("We only keep a hint of the address (c•••@acme.example)");
    await form.getByLabel("Full email address").fill("bob@acme.example");
    await form.getByRole("button", { name: "Send a new link" }).click();
    await expect(form.locator(".form-error")).toContainText("That does not match the invited address");
    expect(teamCalls("team_invite")).toHaveLength(0);
    await form.getByLabel("Full email address").fill("Carla@Acme.example");
    await form.getByRole("button", { name: "Send a new link" }).click();
    await expect(page.getByTestId("team-invitations-notice")).toContainText("carla@acme.example was created, but the email may not have gone out");
    expect(teamCalls("team_invite")[0]!.args).toMatchObject({ p_entity: ENTITY_A, p_email: "carla@acme.example", p_role: "viewer" });
    await expect(row).toContainText("Last sent");
    await expect(row).toContainText("2 emails");
    expect(mock.team.invitations.find((i) => i.id === INVITATION_PENDING)!.send_count).toBe(2);
  });

  test("revocar: pide confirmación; cancelar no llama; confirmar revoca esa invitación (id explícito)", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, TEAM_URL);
    const row = inviteRow(page, "c•••@acme.example");
    await row.getByTestId("team-revoke").click();
    await expect(row).toContainText("Revoke this invitation?");
    await row.getByRole("button", { name: "Cancel" }).click();
    expect(teamCalls("team_revoke_invitation")).toHaveLength(0);
    await row.getByTestId("team-revoke").click();
    await row.getByTestId("team-revoke-yes").click();
    await expect(page.getByTestId("team-invitations-notice")).toContainText("Invitation revoked.");
    expect(teamCalls("team_revoke_invitation")).toEqual([{ fn: "team_revoke_invitation", args: { p_entity: ENTITY_A, p_invitation: INVITATION_PENDING } }]);
    await expect(row).toContainText("Revoked");
    await expect(row.getByTestId("team-revoke")).toHaveCount(0);
  });

  test("cambiar el rol (explícito: selector y «Save role») y quitar a un miembro con confirmación", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, TEAM_URL);
    const lucia = memberRow(page, "Lucía Weber");
    await expect(lucia.getByTestId("team-role-save")).toBeDisabled();
    await pickOption(lucia.getByTestId("team-role-select"), "member");
    expect(teamCalls("team_change_role")).toHaveLength(0);
    await lucia.getByTestId("team-role-save").click();
    await expect(page.getByTestId("team-members-notice")).toContainText("Role updated.");
    expect(teamCalls("team_change_role")).toEqual([{ fn: "team_change_role", args: { p_entity: ENTITY_A, p_user: MEMBER_LUCIA, p_role: "member" } }]);
    await expect(lucia).toContainText("Member");
    const pablo = memberRow(page, "pablo@acme.example");
    await pablo.getByTestId("team-remove").click();
    await expect(pablo).toContainText("Remove pablo@acme.example from this company?");
    // D-075: al quitar a alguien, sus solicitudes de servicio abiertas pasan al propietario, y la confirmación lo dice.
    await expect(pablo.getByTestId("team-remove-cases-notice")).toHaveText("Their open service requests will pass to the company owner, who will be able to read them and reply.");
    await pablo.getByRole("button", { name: "Cancel" }).click();
    expect(teamCalls("team_remove_member")).toHaveLength(0);
    await pablo.getByTestId("team-remove").click();
    await pablo.getByTestId("team-remove-yes").click();
    await expect(page.getByTestId("team-members-notice")).toContainText("Member removed.");
    expect(teamCalls("team_remove_member")).toEqual([{ fn: "team_remove_member", args: { p_entity: ENTITY_A, p_user: MEMBER_PABLO } }]);
    await expect(page.getByTestId("team-member")).toHaveCount(2);
  });

  test("plazas completas: sin formulario, con el motivo y el enlace a los planes (español); sin límite: se dice", async ({ page, context }) => {
    await setup(context, { team: { seats: { used: 3, limit: 3 } } }, "es");
    await gotoReady(page, TEAM_URL);
    await expect(page.getByTestId("team-invite-form")).toHaveCount(0);
    await expect(page.getByTestId("team-seats-full")).toContainText("Tu plan no tiene plazas libres");
    await expect(page.getByTestId("team-seats-full").getByRole("link", { name: "Ver planes" })).toHaveAttribute("href", "/planes/");
    await setup(context, { team: { seats: { used: 4, limit: null } } });
    await gotoReady(page, TEAM_URL);
    await expect(page.getByTestId("team-invite")).toContainText("4 in use, with no limit");
    await expect(page.getByTestId("team-invite-form")).toBeVisible();
  });
});

test.describe("usuarios de la empresa: otros roles", () => {
  test("administración: solo concede member y viewer, no toca al titular ni a otra administración, y no reenvía invitaciones de administración", async ({ page, context }) => {
    await setup(context, {
      members: [{ role: "admin", entity: entityOf() }],
      team: { ...teamAs("admin"), invitations: [{ id: INVITATION_PENDING, role: "admin", email_hint: "z•••@acme.example", invited_by: MEMBER_CARLA, resent_by: null, status: "pending", created_at: "2026-12-05T10:00:00Z", last_sent_at: "2026-12-05T10:00:00Z", expires_at: daysFromNow(5), send_count: 1 }] },
    });
    await gotoReady(page, TEAM_URL);
    await expect(page.getByRole("radio", { name: /^Administrator:/ })).toHaveCount(0);
    await expect(page.getByRole("radio", { name: /^Member:/ })).toBeVisible();
    await expect(page.getByRole("radio", { name: /^Viewer:/ })).toBeVisible();
    for (const name of ["Carla Ruiz", "Lucía Weber", "Ana Pérez"]) await expect(memberRow(page, name).getByTestId("team-role-select"), name).toHaveCount(0);
    for (const name of ["Pablo Díaz", "Vera Solé"]) await expect(memberRow(page, name).getByTestId("team-role-select"), name).toBeVisible();
    const roleMenu = await openSelect(memberRow(page, "Pablo Díaz").getByTestId("team-role-select"));
    await expect(roleMenu.getByRole("option")).toHaveText(["Member", "Viewer"]);
    await page.keyboard.press("Escape");
    await expect(roleMenu).toHaveCount(0);
    // Reenviar es invitar otra vez y revocar es cosa del titular: la administración no concede ni revoca administración (la base lo exige igual).
    await expect(inviteRow(page, "z•••@acme.example").getByTestId("team-resend")).toHaveCount(0);
    await expect(inviteRow(page, "z•••@acme.example").getByTestId("team-revoke")).toHaveCount(0);
    await expect(inviteRow(page, "z•••@acme.example")).toBeVisible();
    await expect(page.getByTestId("team-leave-button")).toBeVisible();
    // La base de datos tiene la última palabra: aunque se pida, el error es un mensaje cerrado.
    await page.getByLabel("Email address").fill("adminonly@acme.example");
    await page.getByRole("button", { name: "Send invitation" }).click();
    await expect(page.getByTestId("team-notice")).toContainText("Only the owner can give the administrator role");
  });

  for (const role of ["member", "viewer"] as const) {
    test(`${role}: ve nombres y roles sin correos, sin invitar, sin invitaciones ni actividad, y puede salir`, async ({ page, context }) => {
      await setup(context, {
        members: [{ role, entity: entityOf() }, { role: "owner", entity: entityOf({ id: ENTITY_B, legal_name: "Beta GmbH", created_at: "2026-12-02T10:00:00Z" }) }],
        team: { ...teamAs(role), members: teamAs(role).members!.map((m) => ({ ...m, email: null })) },
      });
      await gotoReady(page, TEAM_URL);
      await expect(page.locator("h1")).toHaveText("Users");
      await expect(page.getByTestId("team-member")).toHaveCount(5);
      await expect(page.getByTestId("team-invite")).toHaveCount(0);
      await expect(page.getByTestId("team-invitations")).toHaveCount(0);
      await expect(page.getByTestId("team-activity")).toHaveCount(0);
      await expect(page.getByTestId("team-role-select")).toHaveCount(0);
      await expect(page.getByTestId("team-remove")).toHaveCount(0);
      expect(await page.locator("main").innerText()).not.toMatch(/@acme\.example/);
      await page.getByTestId("team-leave-button").click();
      await expect(page.getByTestId("team-leave")).toContainText("Leave this company? You lose access straight away.");
      // D-075: al salir, las solicitudes de servicio abiertas pasan al propietario, y la confirmación lo dice.
      await expect(page.getByTestId("team-leave-cases-notice")).toHaveText("Your open service requests will pass to the company owner, who will be able to read them and reply.");
      await page.getByTestId("team-leave-yes").click();
      await expect(page).toHaveURL(/\/app\/equipo\/$/);
      await expect(page.locator("h1")).toHaveText("Companies");
      await expect(page.getByTestId("entity-card")).toHaveCount(1);
      expect(teamCalls("team_leave")).toEqual([{ fn: "team_leave", args: { p_entity: ENTITY_A } }]);
    });
  }

  test("sin sesión, la pantalla redirige a /acceso/ con el destino y no se sirve nada", async ({ request }) => {
    const res = await request.get(TEAM_URL, { maxRedirects: 0 });
    expect(res.status()).toBe(307);
    const loc = new URL(res.headers().location!, ORIGIN);
    expect(loc.pathname).toBe("/acceso/");
    expect(loc.searchParams.get("next")).toBe(TEAM_URL);
  });
});

test.describe("invitación: /invitacion/<token>/ y /invitacion/continuar/", () => {
  test("el enlace del correo no escribe nada: 303 a una ruta sin token, cookie httpOnly corta y limitada, sin caché y sin Referer", async ({ request, context }) => {
    await setup(context);
    const before = { calls: mock.team.calls.length, lookups: mock.team.lookups };
    const res = await request.get(`/invitacion/${TOKENS.ok}/`, { maxRedirects: 0 });
    expect(res.status()).toBe(303);
    const location = res.headers().location!;
    expect(location).toBe("/invitacion/continuar/");
    expect(location).not.toContain(TOKENS.ok);
    expect(res.headers()["referrer-policy"]).toBe("no-referrer");
    expect(res.headers()["cache-control"]).toMatch(/no-store/);
    expect(res.headers()["x-robots-tag"]).toMatch(/noindex/);
    const cookie = res.headers()["set-cookie"]!;
    expect(cookie).toContain(`${INVITE_COOKIE}=${TOKENS.ok}`);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    expect(cookie).toMatch(new RegExp(`Path=${INVITE_PATH}(;|$)`));
    if (SECURE_SITE) expect(cookie).not.toMatch(/Domain=/i);
    expect(cookie).toMatch(/Max-Age=7200/);
    // Un GET no consulta ni escribe en la base de datos.
    expect(mock.team.calls.length).toBe(before.calls);
    expect(mock.team.lookups).toBe(before.lookups);
    // Otros métodos no existen.
    expect((await request.post(`/invitacion/${TOKENS.ok}/`, { maxRedirects: 0 })).status()).toBe(405);
  });

  test("sin sesión: muestra empresa, rol y quién invita; entrar y crear cuenta llevan a la ruta sin secreto; el token solo está en la cookie httpOnly; ni cargar ni recargar aceptan", async ({ page, context }) => {
    await setup(context);
    await context.clearCookies();
    await context.addCookies([{ name: "ecc_lang", value: "en", url: ORIGIN }]);
    const csp = watchCsp(page);
    await page.goto(`/invitacion/${TOKENS.ok}/`);
    await page.waitForLoadState("networkidle");
    await expect(page).toHaveURL(/\/invitacion\/continuar\/$/);
    expect(page.url()).not.toContain(TOKENS.ok);
    await expect(page.locator("h1")).toContainText("You have been invited to join a company");
    await expect(page.getByTestId("invitation-company")).toHaveText("Acme GmbH");
    await expect(page.getByTestId("invitation-inviter")).toHaveText("Ana Weber");
    await expect(page.getByTestId("invitation-details")).toContainText("Member");
    const signin = page.getByTestId("invitation-signin");
    const signup = page.getByTestId("invitation-signup");
    await expect(signin).toHaveAttribute("href", "/acceso/?next=%2Finvitacion%2Fcontinuar%2F");
    await expect(signup).toHaveAttribute("href", "/registro/?next=%2Finvitacion%2Fcontinuar%2F");
    const html = await page.content();
    expect(html).not.toContain(TOKENS.ok);
    expect(await page.evaluate(() => document.cookie)).not.toContain("ecc_invite");
    const jar = (await context.cookies()).find((c) => c.name === INVITE_COOKIE)!;
    expect(jar).toMatchObject({ httpOnly: true, sameSite: "Lax", path: INVITE_PATH });
    expect(jar.expires - Date.now() / 1000).toBeLessThanOrEqual(2 * 60 * 60 + 5);
    expect(csp).toEqual([]);
    await page.reload();
    await page.waitForLoadState("networkidle");
    expect(teamCalls("team_accept")).toHaveLength(0);
    // La página sale con cabeceras de página privada.
    const raw = await context.request.get("/invitacion/continuar/");
    expect(raw.headers()["referrer-policy"]).toBe("no-referrer");
    expect(raw.headers()["x-robots-tag"]).toMatch(/noindex/);
    expect(raw.headers()["cache-control"]).toMatch(/no-store/);
    expect(raw.headers()["content-security-policy"] ?? "").toMatch(/script-src[^;]*'nonce-/);
    for (const t of ((await raw.text()).match(/<script\b[^>]*>/gi) ?? []).filter((x) => !/ld\+json/.test(x))) expect(t).toContain("nonce=");
  });

  test("los nombres que escribió un usuario salen saneados: sin @, ://, www., saltos de línea ni caracteres de dirección", async ({ page, context }) => {
    await context.clearCookies();
    await context.addCookies([{ name: "ecc_lang", value: "en", url: ORIGIN }]);
    reset();
    await page.goto(`/invitacion/${TOKENS.evil}/`);
    await page.waitForLoadState("networkidle");
    const text = await page.getByTestId("invitation-page").innerText();
    expect(text).not.toMatch(/@|:\/\/|www\.|‮|​/i);
    await expect(page.getByTestId("invitation-company")).toHaveText("Evil Corp www corp. test");
    await expect(page.getByTestId("invitation-inviter")).toContainText("(at)");
  });

  test("no encontrada, caducada, revocada o usada: pantallas claras y sin nombrar la empresa; sin cookie o con un token mal formado ni se consulta la base de datos", async ({ page, context }) => {
    await context.clearCookies();
    await context.addCookies([{ name: "ecc_lang", value: "en", url: ORIGIN }]);
    reset();
    const open = async (token: string | null) => {
      await context.clearCookies({ name: INVITE_COOKIE });
      if (token) await page.goto(`/invitacion/${token}/`);
      else await page.goto("/invitacion/continuar/");
      await page.waitForLoadState("networkidle");
    };
    await open(null);
    await expect(page.locator("h1")).toHaveText("We cannot find this invitation");
    await open("not-a-token");
    await expect(page.locator("h1")).toHaveText("We cannot find this invitation");
    expect(mock.team.lookups).toBe(0);
    await open(TOKENS.unknown);
    await expect(page.locator("h1")).toHaveText("We cannot find this invitation");
    expect(mock.team.lookups).toBe(1);
    for (const [key, text] of [["expired", "It expired."], ["revoked", "It was cancelled."], ["accepted", "It has already been used."]] as const) {
      await open(TOKENS[key]);
      await expect(page.locator("h1")).toHaveText("This invitation can no longer be used");
      await expect(page.getByTestId("invitation-unavailable")).toContainText(text);
      await expect(page.getByTestId("invitation-unavailable")).not.toContainText("Acme GmbH");
    }
    expect((await page.goto("/invitacion/"))?.status()).toBe(404);
    expect((await page.request.get("/invitacion/continuar/otra/", { maxRedirects: 0 })).status()).toBe(404);
  });

  test("con sesión: cargar no acepta; el botón «Accept» sí (un solo POST sin el token), entra en la empresa nueva y borra la cookie", async ({ page, context }) => {
    await setup(context, ownUser());
    await page.goto(`/invitacion/${TOKENS.ok}/`);
    await page.waitForLoadState("networkidle");
    await expect(page.getByText("You are signed in as ana@acme.example.")).toBeVisible();
    await expect(page.getByTestId("invitation-signin")).toHaveCount(0);
    expect(teamCalls("team_accept")).toHaveLength(0);
    await page.reload();
    await page.waitForLoadState("networkidle");
    expect(teamCalls("team_accept")).toHaveLength(0);
    await page.getByRole("button", { name: "Accept the invitation" }).click();
    await expect(page).toHaveURL(/\/app\/$/);
    const accepts = teamCalls("team_accept");
    expect(accepts).toHaveLength(1);
    expect(accepts[0]!.args).toEqual({ p_token_hash: teamHash(TOKENS.ok) });
    // La huella es un HMAC con secreto del servidor: no es el sha256 del token (un hash enviado a la API no corresponde a ningún enlace).
    expect(accepts[0]!.args.p_token_hash).not.toBe(sha256(TOKENS.ok));
    expect(JSON.stringify(accepts)).not.toContain(TOKENS.ok);
    const cookies = await context.cookies();
    expect(cookies.find((c) => c.name === INVITE_COOKIE)).toBeUndefined();
    expect(cookies.find((c) => c.name === "ecc_entity")?.value).toBe(ENTITY_B);
    await expect(page.locator("h1")).toContainText("Acme GmbH");
  });

  const MODES: Array<[TeamMock["acceptMode"], string, boolean, boolean]> = [
    // modo, texto, ¿sigue el botón?, ¿se conserva la cookie?
    ["mismatch", "This account is not the one invited", false, true],
    ["unverified", "Confirm your email address first", true, true],
    ["privacy", "Accept the terms first", false, true],
    ["terms", "Accept the terms first", false, true],
    ["seats", "This company has no free seat", true, true],
    ["expired", "This invitation can no longer be used", false, true],
    ["revoked", "This invitation can no longer be used", false, true],
    ["accepted", "This invitation can no longer be used", false, true],
    ["not_found", "We cannot find this invitation", false, false],
    ["boom", "Something went wrong on our side", true, true],
  ];
  for (const [mode, text, keepsButton, keepsCookie] of MODES) {
    test(`con sesión y la base responde «${mode}»: mensaje cerrado, ${keepsButton ? "reintentable" : "sin botón"} y la cookie ${keepsCookie ? "se conserva" : "se borra"}`, async ({ page, context }) => {
      await setup(context, { ...ownUser(), team: { acceptMode: mode } });
      await page.goto(`/invitacion/${TOKENS.ok}/`);
      await page.waitForLoadState("networkidle");
      await page.getByRole("button", { name: "Accept the invitation" }).click();
      // «No encontrada» borra la cookie y la recarga que sigue a la acción muestra la pantalla genérica; los demás errores salen en el aviso.
      const result = page.getByTestId("invitation-result");
      if (mode === "not_found") await expect(page.locator("h1")).toHaveText(text);
      else await expect(result).toContainText(text);
      const shown = (mode === "not_found" ? "" : await result.innerText()) + (await page.locator("main").innerText());
      expect(shown).not.toMatch(/team_|plan_limit|hunter2|10\.0\.0\.7|XX000|connection reset/);
      await expect(page.getByTestId("invitation-accept-form")).toHaveCount(keepsButton ? 1 : 0);
      expect((await context.cookies()).some((c) => c.name === INVITE_COOKIE)).toBe(keepsCookie);
      expect(page.url()).toMatch(/\/invitacion\/continuar\/$/);
      // Con las condiciones sin aceptar: el enlace vuelve a EXACTAMENTE /invitacion/continuar/ y es la acción principal.
      if (mode === "privacy" || mode === "terms") await expect(page.getByTestId("invitation-terms-link")).toHaveAttribute("href", "/aceptar-condiciones/?next=%2Finvitacion%2Fcontinuar%2F");
      // Con otra cuenta: no hay botón coral de aceptar y cambiar de cuenta pasa a ser la acción principal.
      if (mode !== "not_found") await expect(page.getByTestId("invitation-signout")).toBeVisible();
      // Con la cuenta sin confirmar (N1): «Aceptar» pasa a secundario y la principal es cambiar de cuenta.
      if (mode === "unverified") {
        expect(await page.getByTestId("invitation-accept-form").getByRole("button").getAttribute("class")).not.toContain("bg-coral-500");
        expect(await page.getByTestId("invitation-signout").getAttribute("class")).toContain("bg-coral-500");
      } else if (mode === "mismatch") expect(await page.getByTestId("invitation-signout").getAttribute("class")).toContain("bg-coral-500");
      else if (keepsButton) expect(await page.getByTestId("invitation-signout").getAttribute("class")).not.toContain("bg-coral-500");
    });
  }

  test("LEGAL-2: sin las condiciones vigentes, Aceptar lleva a /aceptar-condiciones/ con vuelta a la invitación y, aceptadas, se acepta la invitación", async ({ page, context }) => {
    await setup(context, { ...ownUser(), profile: completeProfile({ terms_version: null, terms_accepted_at: null, business_declared_at: null }) });
    await page.goto(`/invitacion/${TOKENS.ok}/`);
    await page.waitForLoadState("networkidle");
    // La página de la invitación no está detrás de las condiciones: se ve y no acepta nada.
    await expect(page.getByTestId("invitation-company")).toHaveText("Acme GmbH");
    await page.getByRole("button", { name: "Accept the invitation" }).click();
    await expect(page).toHaveURL(/\/aceptar-condiciones\/\?next=%2Finvitacion%2Fcontinuar%2F$/);
    expect(teamCalls("team_accept")).toHaveLength(0);
    expect(page.url()).not.toContain(TOKENS.ok);
    await page.locator('input[name="terms"]').check();
    await page.locator('input[name="business"]').check();
    await page.getByRole("button", { name: "Accept and continue" }).click();
    await expect(page).toHaveURL(/\/invitacion\/continuar\/$/);
    expect((await context.cookies()).some((c) => c.name === INVITE_COOKIE)).toBe(true);
    await page.getByRole("button", { name: "Accept the invitation" }).click();
    await expect(page).toHaveURL(/\/app\/$/);
    expect(teamCalls("team_accept")).toHaveLength(1);
  });

  test("cookie duplicada (cookie tossing): dos cookies de invitación se tratan como «no encontrada» sin consultar la base", async ({ request, context }) => {
    await setup(context);
    const before = mock.team.lookups;
    const res = await request.get("/invitacion/continuar/", { headers: { cookie: `${INVITE_COOKIE}=${TOKENS.ok}; ${INVITE_COOKIE}=${TOKENS.evil}` } });
    expect(res.status()).toBe(200);
    const html = await res.text();
    expect(html).toContain("We cannot find this invitation");
    expect(html).not.toContain("Acme GmbH");
    expect(mock.team.lookups).toBe(before);
    // Con una sola, sí la encuentra.
    const one = await request.get("/invitacion/continuar/", { headers: { cookie: `${INVITE_COOKIE}=${TOKENS.ok}` } });
    expect(await one.text()).toContain("Acme GmbH");
    // Y con sesión (el proxy refresca la cookie de sesión y reescribiría la cabecera Cookie): igual, «no encontrada» (L1).
    const afterOne = mock.team.lookups;
    const withSession = await request.get("/invitacion/continuar/", { headers: { cookie: `${INVITE_COOKIE}=${TOKENS.ok}; sb-127-auth-token=viejo; ${INVITE_COOKIE}=${TOKENS.evil}` } });
    expect(await withSession.text()).toContain("We cannot find this invitation");
    expect(mock.team.lookups).toBe(afterOne);
    // Con https, una cookie con el nombre de respaldo plantada desde otro sitio no se lee: solo cuenta __Host-.
    if (SECURE_SITE) {
      const planted = await request.get("/invitacion/continuar/", { headers: { cookie: `ecc_invite=${TOKENS.evil}; ${INVITE_COOKIE}=${TOKENS.ok}` } });
      expect(await planted.text()).toContain("Acme GmbH");
    }
  });

  test("consulta saturada con sesión: se avisa y el botón de aceptar sigue ahí (aceptar tiene su propio límite)", async ({ page, context }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await setup(context, ownUser());
    await page.goto(`/invitacion/${TOKENS.ok}/`);
    await page.waitForLoadState("networkidle");
    for (let i = 0; i < 31; i++) await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("invitation-busy")).toBeVisible();
    await expect(page.getByRole("button", { name: "Accept the invitation" })).toBeVisible();
    await snap(page, `${SHOTS}/estado-invitacion-consulta-saturada-en-375.png`);
  });

  test("«¿no es la cuenta correcta?»: cierra la sesión y vuelve a entrar con destino la invitación, sin token en la URL", async ({ page, context }) => {
    await setup(context);
    await page.goto(`/invitacion/${TOKENS.ok}/`);
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Sign out and use another account" }).click();
    await expect(page).toHaveURL(/\/acceso\/\?next=%2Finvitacion%2Fcontinuar%2F$/);
    expect(mock.logouts.length).toBeGreaterThan(0);
    expect(page.url()).not.toContain(TOKENS.ok);
    expect((await context.cookies()).some((c) => c.name === INVITE_COOKIE)).toBe(true);
  });

  test("español: la página de la invitación y sus errores", async ({ page, context }) => {
    await setup(context, { ...ownUser(), team: { acceptMode: "mismatch" } }, "es");
    await page.goto(`/invitacion/${TOKENS.ok}/`);
    await page.waitForLoadState("networkidle");
    await expect(page.locator("h1")).toContainText("Te han invitado a una empresa");
    await expect(page.getByText("Has entrado como ana@acme.example.")).toBeVisible();
    await page.getByRole("button", { name: "Aceptar la invitación" }).click();
    await expect(page.getByTestId("invitation-result")).toContainText("Esta no es la cuenta invitada");
  });
});

// ── Maquetación medida y capturas (docs/screenshots/team-ui/) ───────────────────────────────────────────────────────────────────
const TEAM_LONG_NAME = "Maximiliano de la Santísima Trinidad Fernández-Villanueva y Ortega-Echeverría";
test.describe("usuarios de la empresa: maquetación medida", () => {
  for (const lang of ["en", "es"] as const) {
    for (const width of TEAM_WIDTHS) {
      test(`${lang} a ${width} px: nada desborda, el botón queda en la columna del campo y se guardan las capturas`, async ({ page, context }) => {
        await page.setViewportSize({ width, height: 900 });
        const longTeam = freshTeam();
        longTeam.members[1] = { ...longTeam.members[1]!, full_name: TEAM_LONG_NAME, email: "una.direccion.muy.larga.de.correo.de.prueba@subdominio.de-una-empresa-con-nombre-largo.example" };
        const measure = async (label: string) => {
          const o = await overflowOf(page);
          expect(o.offenders, `${label} @${width}`).toEqual([]);
          expect(o.scrollWidth, `${label} @${width}`).toBeLessThanOrEqual(o.vw);
        };
        await setup(context, { team: longTeam }, lang);
        await gotoReady(page, TEAM_URL);
        await measure("propietario");
        // Una sola acción primaria visible por pantalla: el botón de enviar (los demás son secundarios o de contorno).
        const field = await page.getByTestId("team-invite-form").getByRole("textbox").boundingBox();
        const submit = await page.getByRole("button", { name: lang === "en" ? "Send invitation" : "Enviar invitación" }).boundingBox();
        expect(Math.abs(field!.x - submit!.x), "botón alineado con el campo (izquierda)").toBeLessThanOrEqual(1);
        expect(Math.abs(field!.width - submit!.width), "botón del ancho del campo").toBeLessThanOrEqual(1);
        // Todos los controles de las filas son operables con el dedo (44 px de alto mínimo).
        for (const b of await page.locator("main button:visible, main select:visible").all()) expect((await b.boundingBox())!.height, await b.innerText().catch(() => "")).toBeGreaterThanOrEqual(43);
        await snap(page, `${SHOTS}/propietario-${lang}-${width}.png`);
        // Con formularios abiertos: reenviar, confirmar quitar.
        await inviteRow(page, "c•••@acme.example").getByTestId("team-resend").click();
        await memberRow(page, "pablo@acme.example").getByTestId("team-remove").click();
        await measure("propietario con confirmaciones");
        await snap(page, `${SHOTS}/propietario-abiertos-${lang}-${width}.png`);
        // Con avisos de error (plazas y límite).
        await page.getByTestId("team-invite-form").getByRole("textbox").fill("seats@acme.example");
        await page.getByRole("button", { name: lang === "en" ? "Send invitation" : "Enviar invitación" }).click();
        await expect(page.getByTestId("team-notice")).toBeVisible();
        await measure("aviso de plazas");
        // Rol miembro (solo lectura de la lista) y plazas completas.
        await setup(context, { members: [{ role: "member", entity: entityOf() }], team: { ...teamAs("member"), members: teamAs("member").members!.map((m) => ({ ...m, full_name: m.role === "admin" ? TEAM_LONG_NAME : m.full_name, email: null })) } }, lang);
        await gotoReady(page, TEAM_URL);
        await measure("miembro");
        await snap(page, `${SHOTS}/miembro-${lang}-${width}.png`);
        await setup(context, { team: { seats: { used: 3, limit: 3 } } }, lang);
        await gotoReady(page, TEAM_URL);
        await measure("plazas completas");
        // Invitación: anónimo, con sesión y con resultado.
        await setup(context, {}, lang);
        await context.clearCookies({ name: "sb-127-auth-token" });
        await page.goto(`/invitacion/${TOKENS.ok}/`);
        await page.waitForLoadState("networkidle");
        await measure("invitación anónima");
        await snap(page, `${SHOTS}/invitacion-anonimo-${lang}-${width}.png`);
        await setup(context, { ...ownUser(), team: { acceptMode: "mismatch" } }, lang);
        await page.goto(`/invitacion/${TOKENS.evil}/`);
        await page.waitForLoadState("networkidle");
        await measure("invitación con sesión");
        await page.getByRole("button", { name: lang === "en" ? "Accept the invitation" : "Aceptar la invitación" }).click();
        await expect(page.getByTestId("invitation-result")).toBeVisible();
        await expect(page.locator('[data-testid="invitation-accept-form"] button[aria-busy="true"]')).toHaveCount(0);
        await measure("invitación con resultado");
        await snap(page, `${SHOTS}/invitacion-sesion-error-${lang}-${width}.png`);
        await context.clearCookies({ name: INVITE_COOKIE });
        await page.goto(`/invitacion/${TOKENS.expired}/`);
        await page.waitForLoadState("networkidle");
        await measure("invitación caducada");
      });
    }
  }

  for (const [lang, width] of [["en", 390], ["en", 1280], ["es", 390], ["es", 1280]] as const) {
    test(`axe (${lang}, ${width} px): usuarios (con formularios y avisos abiertos) e invitación (anónimo, con sesión y con error), cero violaciones`, async ({ page, context }) => {
      const { default: AxeBuilder } = await import("@axe-core/playwright");
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      const check = async (label: string) => {
        const r = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
        expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`), `${label} @${lang}/${width}`).toEqual([]);
      };
      const busy = freshTeam();
      busy.events = Array.from({ length: 14 }, (_, i) => ({ ...busy.events[i % busy.events.length]!, id: 100 + i }));
      await setup(context, { team: busy }, lang);
      await gotoReady(page, TEAM_URL);
      await check("usuarios");
      await inviteRow(page, "c•••@acme.example").getByTestId("team-resend").click();
      await memberRow(page, "pablo@acme.example").getByTestId("team-remove").click();
      await inviteRow(page, "o•••@old.example").getByTestId("team-resend").click();
      await page.getByTestId("team-invite-form").getByRole("textbox").fill("seats@acme.example");
      await page.getByRole("button", { name: lang === "en" ? "Send invitation" : "Enviar invitación" }).click();
      await expect(page.getByTestId("team-notice")).toBeVisible();
      // Con más de diez sucesos el resto va plegado; se abre para medirlo también.
      const more = page.getByTestId("team-activity").locator("summary");
      if (await more.count()) await more.click();
      await check("usuarios con formularios y avisos");
      await setup(context, { members: [{ role: "member", entity: entityOf() }], team: { ...teamAs("member"), members: teamAs("member").members!.map((m) => ({ ...m, email: null })) } }, lang);
      await gotoReady(page, TEAM_URL);
      await check("usuarios como miembro");
      await setup(context, { team: { seats: { used: 3, limit: 3 } } }, lang);
      await gotoReady(page, TEAM_URL);
      await check("plazas completas");
      await setup(context, { ...ownUser(), team: { acceptMode: "mismatch" } }, lang);
      await context.clearCookies({ name: "sb-127-auth-token" });
      await page.goto(`/invitacion/${TOKENS.ok}/`);
      await page.waitForLoadState("networkidle");
      await check("invitación anónima");
      await setup(context, { ...ownUser(), team: { acceptMode: "mismatch" } }, lang);
      await page.goto(`/invitacion/${TOKENS.ok}/`);
      await page.waitForLoadState("networkidle");
      await check("invitación con sesión");
      await page.getByRole("button", { name: lang === "en" ? "Accept the invitation" : "Aceptar la invitación" }).click();
      await expect(page.getByTestId("invitation-result")).toBeVisible();
      await check("invitación con error");
      await context.clearCookies({ name: INVITE_COOKIE });
      await page.goto(`/invitacion/${TOKENS.unknown}/`);
      await page.waitForLoadState("networkidle");
      await check("invitación no encontrada");
    });
  }
});

// ── Estados que faltaban en las capturas (ronda de correcciones): confirmaciones, avisos, plazas llenas, aceptada, páginas de la invitación ──
test.describe("usuarios de la empresa: estados y avisos medidos", () => {
  const STATE_RUNS: Array<["en" | "es", number]> = [["en", 320], ["en", 375], ["en", 1280], ["en", 1920], ["es", 375], ["es", 1280]];
  for (const [lang, width] of STATE_RUNS) {
    test(`${lang} a ${width} px: confirmaciones, avisos, plazas llenas, salir, aceptada y páginas de la invitación sin desbordes (capturas)`, async ({ page, context }) => {
      test.setTimeout(120_000); // ~20 capturas en reposo por ejecución (snap espera 350 ms a cada una)
      await page.setViewportSize({ width, height: 900 });
      const t = lang === "en" ? { send: "Send invitation", accept: "Accept the invitation", cancel: "Cancel" } : { send: "Enviar invitación", accept: "Aceptar la invitación", cancel: "Cancelar" };
      const measure = async (label: string) => {
        const o = await overflowOf(page);
        expect(o.offenders, `${label} @${lang}/${width}`).toEqual([]);
        expect(o.scrollWidth, `${label} @${lang}/${width}`).toBeLessThanOrEqual(o.vw);
      };
      const shot = async (name: string) => snap(page, `${SHOTS}/estado-${name}-${lang}-${width}.png`);
      const longTeam = freshTeam();
      longTeam.members[1] = { ...longTeam.members[1]!, full_name: TEAM_LONG_NAME, email: "una.direccion.muy.larga.de.correo.de.prueba@subdominio.de-una-empresa-con-nombre-largo.example" };

      // Propietario: confirmar quitar a la persona del nombre largo, revocar, reenviar, avisos de éxito y de error.
      await setup(context, { ...ownUser(), team: longTeam }, lang);
      await gotoReady(page, TEAM_URL);
      await memberRow(page, "Maximiliano").getByTestId("team-remove").click();
      await measure("quitar (nombre largo)");
      await shot("quitar-confirmar-nombre-largo");
      await memberRow(page, "Maximiliano").getByRole("button", { name: t.cancel }).click();
      await inviteRow(page, "c•••@acme.example").getByTestId("team-revoke").click();
      await measure("revocar confirmar");
      await shot("revocar-confirmar");
      await inviteRow(page, "c•••@acme.example").getByRole("button", { name: t.cancel }).click();
      await inviteRow(page, "o•••@old.example").getByTestId("team-resend").click();
      await measure("reenviar abierto");
      await shot("reenviar-abierto");
      await pickOption(memberRow(page, "pablo@acme.example").getByTestId("team-role-select"), "viewer");
      await memberRow(page, "pablo@acme.example").getByTestId("team-role-save").click();
      await expect(page.getByTestId("team-members-notice")).toBeVisible();
      await measure("aviso de rol");
      await shot("avisos-exito");
      await page.getByTestId("team-invite-form").getByRole("textbox").fill("cooldown@acme.example");
      await page.getByRole("button", { name: t.send }).click();
      await expect(page.getByTestId("team-notice")).toBeVisible();
      await measure("aviso de error");
      await shot("avisos-error");

      // Plazas llenas (aviso con «Ver planes»).
      await setup(context, { team: { seats: { used: 5, limit: 5 } } }, lang);
      await gotoReady(page, TEAM_URL);
      await expect(page.getByTestId("team-seats-full")).toBeVisible();
      await measure("plazas llenas");
      await shot("plazas-llenas");

      // Miembro que sale de la empresa: confirmación.
      await setup(context, { ...ownUser(), members: [{ role: "member", entity: entityOf() }], team: { ...teamAs("member"), members: teamAs("member").members!.map((m) => ({ ...m, email: null })) } }, lang);
      await gotoReady(page, TEAM_URL);
      await page.getByTestId("team-leave-button").click();
      await expect(page.getByTestId("team-leave-yes")).toBeVisible();
      await expect(page.getByTestId("team-leave-cases-notice")).toHaveText(
        lang === "es" ? "Tus solicitudes de servicio abiertas pasarán al propietario de la empresa, que podrá leerlas y responder." : "Your open service requests will pass to the company owner, who will be able to read them and reply.",
      );
      await measure("salir confirmar");
      await shot("salir-confirmar");

      // Invitación: aceptada con éxito (entra en la empresa nueva), caducada, no encontrada, error de lectura, condiciones sin aceptar, otra cuenta.
      await setup(context, ownUser(), lang);
      await page.goto(`/invitacion/${TOKENS.ok}/`);
      await page.waitForLoadState("networkidle");
      await page.getByRole("button", { name: t.accept }).click();
      await expect(page).toHaveURL(/\/app\/$/);
      await measure("aceptada");
      await shot("invitacion-aceptada");
      await setup(context, ownUser(), lang);
      await page.goto(`/invitacion/${TOKENS.expired}/`);
      await page.waitForLoadState("networkidle");
      await expect(page.getByTestId("invitation-unavailable")).toBeVisible();
      await measure("caducada");
      await shot("invitacion-caducada");
      await context.clearCookies({ name: INVITE_COOKIE });
      await page.goto(`/invitacion/${TOKENS.unknown}/`);
      await page.waitForLoadState("networkidle");
      await expect(page.getByTestId("invitation-not-found")).toBeVisible();
      await measure("no encontrada");
      await shot("invitacion-no-encontrada");
      await context.clearCookies({ name: INVITE_COOKIE });
      await page.goto(`/invitacion/${TOKENS.broken}/`);
      await page.waitForLoadState("networkidle");
      await expect(page.getByTestId("invitation-error")).toBeVisible();
      await measure("error de lectura");
      await shot("invitacion-error");
      for (const mode of ["terms", "mismatch", "unverified", "seats"] as const) {
        await setup(context, { ...ownUser(), team: { acceptMode: mode } }, lang);
        await page.goto(`/invitacion/${TOKENS.ok}/`);
        await page.waitForLoadState("networkidle");
        await page.getByRole("button", { name: t.accept }).click();
        await expect(page.getByTestId("invitation-result")).toBeVisible();
        // La captura va con la acción terminada: sin botón en carga (aria-busy) ni deshabilitado.
        await expect(page.locator('[data-testid="invitation-accept-form"] button[aria-busy="true"]')).toHaveCount(0);
        await measure(`invitación ${mode}`);
        await shot(`invitacion-${mode}`);
      }
    });
  }
});

// ── Ronda visual de TEAM-UI (N1-N8) y cabecera móvil fija ───────────────────────────────────────────────────────────────────────
test.describe("usuarios de la empresa: ronda visual", () => {
  for (const width of [1024, 1280, 1920]) {
    test(`en a ${width} px: plazas en un sitio fijo, formulario a todo el ancho en dos columnas, roles del mismo alto, avisos del mismo ancho y confirmación a la izquierda`, async ({ page, context }) => {
      await page.setViewportSize({ width, height: 900 });
      await setup(context, { ...ownUser(), team: freshTeam() }, "en");
      await gotoReady(page, TEAM_URL);
      const card = (await page.getByTestId("team-invite").boundingBox())!;
      const form = (await page.getByTestId("team-invite-form").boundingBox())!;
      const pill = (await page.getByTestId("team-seat-line").boundingBox())!;
      const lead = (await page.getByTestId("team-invite").locator("p").first().boundingBox())!;
      // N2: la píldora va SIEMPRE bajo la explicación y alineada con el formulario, a cualquier ancho.
      expect(pill.y, "bajo la explicación").toBeGreaterThanOrEqual(lead.y + lead.height - 1);
      expect(Math.abs(pill.x - form.x), "alineada con el formulario").toBeLessThanOrEqual(1);
      expect(form.width / card.width, "el formulario usa el ancho útil de la tarjeta").toBeGreaterThan(0.85);
      const field = (await page.getByTestId("team-invite-form").getByRole("textbox").boundingBox())!;
      const radios = await page.getByTestId("team-invite-form").locator("fieldset label").all();
      expect(radios.length).toBeGreaterThanOrEqual(2);
      const boxes = await Promise.all(radios.map((r) => r.boundingBox()));
      // N3: tarjetas-opción del mismo alto dentro de la misma fila.
      const rows = new Map<number, number[]>();
      for (const b of boxes) rows.set(Math.round(b!.y / 4), [...(rows.get(Math.round(b!.y / 4)) ?? []), b!.height]);
      for (const heights of rows.values()) expect(Math.max(...heights) - Math.min(...heights), "mismo alto").toBeLessThanOrEqual(1);
      // N2: campo y rol en dos columnas desde lg.
      expect(boxes[0]!.x, "rol en la columna derecha").toBeGreaterThanOrEqual(field.x + field.width);
      // V3: el botón va pegado al campo (a lo sumo el hueco de la rejilla, 20 px, bajo la celda del campo y su pista), sin hueco hasta la última opción.
      const fieldCell = (await page.getByTestId("team-invite-form").locator("> div").first().boundingBox())!;
      const send = (await page.getByRole("button", { name: "Send invitation" }).boundingBox())!;
      expect(send.y - (fieldCell.y + fieldCell.height), "botón pegado al campo").toBeLessThanOrEqual(22);
      // V4: la etiqueta de cada tarjeta de rol centra sus elementos.
      expect(await radios[0]!.evaluate((el) => getComputedStyle(el).alignItems), "etiqueta centrada").toBe("center");
      // Avisos: el de error del formulario y el de éxito de la lista, del mismo ancho (N5).
      await page.getByTestId("team-invite-form").getByRole("textbox").fill("cooldown@acme.example");
      await page.getByRole("button", { name: "Send invitation" }).click();
      await expect(page.getByTestId("team-notice")).toBeVisible();
      await pickOption(memberRow(page, "pablo@acme.example").getByTestId("team-role-select"), "viewer");
      await memberRow(page, "pablo@acme.example").getByTestId("team-role-save").click();
      await expect(page.getByTestId("team-members-notice")).toBeVisible();
      const n1 = (await page.getByTestId("team-notice").boundingBox())!;
      const n2 = (await page.getByTestId("team-members-notice").boundingBox())!;
      expect(Math.abs(n1.width - n2.width), "avisos del mismo ancho").toBeLessThanOrEqual(1);
      // N4: el texto de confirmar quitar va alineado a la izquierda a cualquier ancho.
      await memberRow(page, "pablo@acme.example").getByTestId("team-remove").click();
      const confirm = memberRow(page, "pablo@acme.example").getByRole("group").locator("p").first();
      await expect(confirm).toBeVisible();
      expect(await confirm.evaluate((el) => getComputedStyle(el).textAlign)).toMatch(/^(left|start)$/);
    });
  }

  test("320 px: la cabecera móvil fija no tapa ningún control al enfocarlo con el teclado ni al desplazarse", async ({ page, context }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 320, height: 700 });
    // Sin movimiento reducido el desplazamiento al enfocar es suave (scroll-behavior: smooth) y se mediría a medio camino.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await setup(context, { ...ownUser(), team: freshTeam() }, "en");
    await gotoReady(page, TEAM_URL);
    const header = (await page.locator("header.sticky").first().boundingBox())!;
    expect(header.height).toBeGreaterThan(0);
    // Tabulación real (como una persona con teclado): cada control de <main> que recibe el foco queda entero a la vista, por debajo de la cabecera
    // fija y sin nada encima (WCAG 2.2, 2.4.11). El desplazamiento al enfocar lo hace el navegador con el scroll-padding-top global.
    let seen = 0;
    for (let i = 0; i < 70; i++) {
      await page.keyboard.press("Tab");
      await page.waitForTimeout(60);
      const hit = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || !el.closest("main")) return null;
        const r = el.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 10));
        return { y: r.top, bottom: r.bottom, vh: innerHeight, covered: !(top && (el === top || el.contains(top) || top.contains(el))), what: `${el.tagName}.${el.getAttribute("type") ?? ""} ${(el.textContent ?? "").trim().slice(0, 30)} rect=${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)}x${Math.round(r.height)} sobre=${top?.tagName}.${top?.className?.toString().slice(0, 30)}` };
      });
      if (!hit) continue;
      seen++;
      expect(hit.covered, `tapado: ${hit.what}`).toBe(false);
      expect(hit.y, `debajo de la cabecera: ${hit.what}`).toBeGreaterThanOrEqual(header.height - 1);
      expect(hit.bottom, `a la vista: ${hit.what}`).toBeLessThanOrEqual(hit.vh + 1);
    }
    expect(seen).toBeGreaterThan(10);
  });

  test("invitación: título equilibrado, 24 px hasta el párrafo y marca de agua sin pisar el texto del panel", async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await setup(context, {}, "en");
    await context.clearCookies({ name: "sb-127-auth-token" });
    await page.goto(`/invitacion/${TOKENS.ok}/`);
    await page.waitForLoadState("networkidle");
    const h1 = page.locator("h1");
    expect(await h1.evaluate((el) => getComputedStyle(el).textWrapStyle)).toBe("balance");
    const hb = (await h1.boundingBox())!;
    const lead = (await page.getByTestId("invitation-page").locator("h1 + p").boundingBox())!;
    expect(lead.y - (hb.y + hb.height), "espacio título-párrafo").toBeGreaterThanOrEqual(22);
    expect(lead.y - (hb.y + hb.height), "espacio título-párrafo").toBeLessThanOrEqual(34);
    // El hueco de la marca de agua queda por debajo de la última línea del panel.
    const lastPoint = (await page.locator("aside li").last().boundingBox())!;
    const mark = (await page.locator("aside [aria-hidden='true']").last().boundingBox())!;
    expect(mark.y).toBeGreaterThanOrEqual(lastPoint.y + lastPoint.height - 1);
  });

  test("N1: con la cuenta sin confirmar «Aceptar» es secundario y la acción principal es cambiar de cuenta", async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await setup(context, { ...ownUser(), team: { acceptMode: "unverified" } }, "en");
    await page.goto(`/invitacion/${TOKENS.ok}/`);
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: "Accept the invitation" }).click();
    await expect(page.getByTestId("invitation-result")).toBeVisible();
    await expect(page.locator('[data-testid="invitation-accept-form"] button[aria-busy="true"]')).toHaveCount(0);
    await page.mouse.move(0, 0); // sin el puntero encima (el hover cambia el fondo)
    await page.waitForTimeout(350);
    const bg = (b: string) => page.getByRole("button", { name: b }).evaluate((el) => getComputedStyle(el).backgroundColor);
    const accept = await bg("Accept the invitation");
    const signOut = await bg("Sign out and use another account");
    expect(accept, "Aceptar ya no es coral").not.toBe(signOut);
    expect(accept).not.toBe("rgb(242, 70, 46)");
    expect(signOut).toBe("rgb(242, 70, 46)");
  });
});

// ── Calendario (D6): plazos, marcas, plazos propios, recordatorios y enlace .ics ─────────────────────────────────────────────────
test.describe("calendario (D6)", () => {
  test.beforeEach(() => {
    calendarMode = true;
  });
  test.afterEach(() => {
    calendarMode = false;
  });
  const DE = () => ({ members: [{ role: "owner", entity: entityOf({ id: ENTITY_A, legal_name: "Acme Co.", country_of_establishment: "DE", vat_number: "DE123456789", intra_eu_operations: true }) }] });
  const board = (page: Page) => page.getByTestId("calendar-board");
  const items = (page: Page) => page.getByTestId("deadline-item");
  const status = (page: Page) => page.getByTestId("calendar-status");
  const open = async (page: Page, context: BrowserContext, lang: "en" | "es" = "en", over: Parameters<typeof reset>[0] = {}) => {
    await setup(context, { ...DE(), ...over }, lang);
    await gotoReady(page, "/app/calendario/");
  };
  const FEED_RE = /\/api\/calendar\/[A-Za-z0-9_-]{43}\.ics\?lang=(en|es)$/;

  test("la página en inglés: marco, pestaña activa, plazos de modelo y propios, estimación, CSP con nonce, noindex y sin errores", async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await setup(context);
    const csp = watchCsp(page);
    const consoleErrors: string[] = [];
    page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text().slice(0, 160)));
    const failed: string[] = [];
    page.on("requestfailed", (r) => failed.push(`${r.method()} ${r.url()}`));
    const res = await gotoReady(page, "/app/calendario/");
    expect(res?.status()).toBe(200);
    expect(res?.headers()["x-robots-tag"]).toMatch(/noindex/);
    expect(res?.headers()["cache-control"]).toMatch(/no-store/);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("h1")).toHaveText("Calendar");
    await expect(page.getByRole("navigation", { name: "Private area" }).getByRole("link", { name: "Calendar" })).toHaveAttribute("aria-current", "page");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("main")).toContainText("They are estimates based on the data you entered, not filings.");
    expect(await items(page).count()).toBeGreaterThan(3);
    await expect(page.locator("[data-testid=deadline-item][data-kind=model]").first()).toBeVisible();
    await expect(page.locator("[data-testid=deadline-item][data-kind=custom]").filter({ hasText: "Renew power of attorney" })).toHaveCount(1);
    // Hecho / presentado no salen por defecto.
    await expect(page.locator("[data-testid=deadline-item][data-state=filed], [data-testid=deadline-item][data-state=done]")).toHaveCount(0);
    await expect(page.getByTestId("result-count")).toContainText("deadlines");
    const raw = await context.request.get("/app/calendario/");
    const policy = raw.headers()["content-security-policy"] ?? "";
    expect(policy).toMatch(/script-src[^;]*'nonce-/);
    for (const t of ((await raw.text()).match(/<script\b[^>]*>/gi) ?? []).filter((x) => !/ld\+json/.test(x))) expect(t).toContain("nonce=");
    expect(csp).toEqual([]);
    expect(consoleErrors.filter((e) => !/favicon|Failed to load resource/i.test(e))).toEqual([]);
    expect(failed).toEqual([]);
  });

  test("la página en español usa el copy en español de España", async ({ page, context }) => {
    await open(page, context, "es");
    await expect(page.locator("h1")).toHaveText("Calendario");
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
    await expect(page.getByTestId("view-month")).toHaveText("Mes");
    await expect(page.getByTestId("country-filter")).toContainText("Todos los países");
    await expect(page.getByTestId("add-deadline-card")).toContainText("Añade un plazo propio");
    await expect(page.getByTestId("reminders-card")).toContainText("Recordatorios por correo");
    await expect(page.getByTestId("feed-card")).toContainText("Enlace del calendario (.ics)");
    await expect(page.locator("main")).not.toContainText(/pr[oó]ximamente|coming soon/i);
  });

  test("marcar un plazo de modelo como presentado: escribe borrar y alta con la versión, desaparece de la lista y se puede deshacer", async ({ page, context }) => {
    await open(page, context);
    const before = await items(page).count();
    const first = page.locator("[data-testid=deadline-item][data-kind=model]").first();
    await first.getByTestId("act-filed").click();
    await expect(status(page)).toContainText("Marked as filed.");
    await expect.poll(() => items(page).count()).toBe(before - 1);
    const [del, ins] = cal.writes.slice(-2);
    expect(del).toMatch(/^mark-delete (303|349|oss|ioss|intrastat|390)-\d{4}/);
    expect(ins).toMatch(/^mark-insert \S+ filed$/);
    expect(ins!.split(" ")[1]).toBe(del!.split(" ")[1]);
    await page.getByTestId("show-closed").check();
    await expect.poll(() => items(page).count()).toBe(before);
    const closed = page.locator("[data-testid=deadline-item][data-state=filed]");
    await expect(closed).toHaveCount(1);
    await expect(closed.getByTestId("act-filed")).toHaveCount(0);
    await closed.getByTestId("act-undo").click();
    await expect(status(page)).toContainText("Deadline reopened.");
    expect(cal.writes.at(-1)).toMatch(/^mark-delete /);
    await expect(page.locator("[data-testid=deadline-item][data-state=filed]")).toHaveCount(0);
  });

  test("«No aplica» escribe la marca not_applicable", async ({ page, context }) => {
    await open(page, context);
    await page.locator("[data-testid=deadline-item][data-kind=model]").first().getByTestId("act-na").click();
    await expect(status(page)).toContainText("Marked as not applicable.");
    expect(cal.writes.at(-1)).toMatch(/^mark-insert \S+ not_applicable$/);
  });

  test("plazo propio: errores en línea (título vacío, fecha mal), alta correcta con título recortado y aparece en la lista", async ({ page, context }) => {
    await open(page, context);
    const form = page.getByTestId("add-deadline-form");
    await form.getByRole("button", { name: "Add deadline" }).click();
    await expect(errorsOf(page).first()).toBeVisible();
    await expect(form).toContainText("Write a short title (1 to 120 characters).");
    await expect(form).toContainText("Choose a valid date.");
    expect(cal.writes.filter((w) => w.startsWith("custom-add"))).toEqual([]);
    await form.getByLabel("What is it?").fill(`  Review   VAT   registration  `);
    await form.getByLabel("Date").fill(addDays(todayMadrid(), 20));
    await pickOption(form.getByLabel(/Country/), "FR");
    await form.getByRole("button", { name: "Add deadline" }).click();
    await expect(page.getByTestId("add-deadline-ok")).toHaveText("Deadline added.");
    expect(cal.writes.at(-1)).toBe(`custom-add Review VAT registration ${addDays(todayMadrid(), 20)} FR`);
    await expect(items(page).filter({ hasText: "Review VAT registration" })).toHaveCount(1);
    await expect(form.getByLabel("What is it?")).toHaveValue("");
  });

  test("el tope de plazos propios y los títulos de 121 caracteres dan un mensaje claro sin escribir", async ({ page, context }) => {
    await open(page, context);
    const form = page.getByTestId("add-deadline-form");
    await form.getByLabel("What is it?").fill("x".repeat(130));
    await form.getByLabel("Date").fill(addDays(todayMadrid(), 5));
    await form.getByRole("button", { name: "Add deadline" }).click();
    await expect(form).toContainText("Use 120 characters or fewer.");
    expect(cal.writes.filter((w) => w.startsWith("custom-add"))).toEqual([]);
    cal.customLimit = cal.custom.length;
    await form.getByLabel("What is it?").fill("One more");
    await form.getByRole("button", { name: "Add deadline" }).click();
    await expect(page.locator('[role="alert"]:not(#__next-route-announcer__)')).toContainText("maximum number of your own deadlines");
  });

  test("plazo propio: hecho, reabrir y borrar con confirmación", async ({ page, context }) => {
    await open(page, context);
    const own = () => items(page).filter({ hasText: "Renew power of attorney" });
    await own().getByTestId("act-done").click();
    await expect(status(page)).toContainText("Marked as done.");
    await expect(own()).toHaveCount(0); // hecho: oculto por defecto
    await page.getByTestId("show-closed").check();
    await expect(own().first()).toHaveAttribute("data-state", "done");
    await own().getByTestId("act-reopen").click();
    await expect(status(page)).toContainText("Deadline reopened.");
    expect(cal.writes).toContain("custom-done null");
    await own().getByTestId("act-delete").click();
    await expect(own().getByTestId("act-delete-yes")).toBeVisible();
    await own().getByTestId("act-delete-no").click();
    await expect(own()).toHaveCount(1);
    expect(cal.writes).not.toContain("custom-delete");
    await own().getByTestId("act-delete").click();
    await own().getByTestId("act-delete-yes").click();
    await expect(status(page)).toContainText("Deadline deleted.");
    await expect(own()).toHaveCount(0);
    expect(cal.writes.at(-1)).toBe("custom-delete");
  });

  test("selectores abiertos a 390 y 1280 px: el menú cabe en la ventana, se abre hacia arriba si abajo no hay sitio y el buscador filtra", async ({ page, context }) => {
    for (const [name, width, height] of [["390", 390, 844], ["1280", 1280, 900]] as const) {
      await page.setViewportSize({ width, height });
      await open(page, context);
      const filter = page.getByTestId("country-filter");
      await openSelect(filter);
      await expectMenuFits(filter);
      await page.waitForTimeout(300); // que termine la animación de apertura antes de la captura
      await page.screenshot({ path: `docs/screenshots/selects/calendario-${name}.png` });
      await page.keyboard.press("Escape");
      // «Añadir plazo»: lista larga de países, con buscador, al pie de la página (el menú sube si abajo no cabe).
      const form = page.getByTestId("add-deadline-form");
      const country = form.getByLabel(/Country/);
      await country.scrollIntoViewIfNeeded();
      await openSelect(country);
      await expectMenuFits(country);
      const search = page.getByRole("combobox", { name: /Search/ });
      await expect(search).toBeFocused();
      await expect(search).toHaveAttribute("aria-expanded", "true");
      await expect(search).toHaveAttribute("aria-autocomplete", "list");
      await expect(search).toHaveAttribute("aria-controls", /.+/);
      await search.fill("germ");
      await expect(page.getByRole("option")).toHaveCount(1);
      // Se anuncia el número de resultados en una región aria-live persistente.
      await expect(page.locator("[aria-live=polite]").filter({ hasText: "Results available: 1" })).toHaveCount(1);
      // Con buscador, Inicio y Fin son del cursor, no de la lista.
      await page.keyboard.press("Home");
      expect(await search.evaluate((e: HTMLInputElement) => e.selectionStart)).toBe(0);
      await page.keyboard.press("End");
      expect(await search.evaluate((e: HTMLInputElement) => e.selectionStart)).toBe(4);
      await search.fill("zzzz");
      await expect(page.locator("[aria-live=polite]").filter({ hasText: "No results" })).toHaveCount(1);
      await search.fill("germ");
      await expect(page.getByRole("option")).toHaveCount(1);
      await expect(page.getByRole("option")).toHaveText(/Germany/);
      await page.waitForTimeout(300); // que termine la animación de apertura antes de la captura
      await page.screenshot({ path: `docs/screenshots/selects/calendario-anadir-${name}.png` });
      await page.keyboard.press("Enter");
      await expectSelected(country, "DE");
      await expect(country).toBeFocused();
      // Recordatorios: lista corta, sin buscador.
      const days = page.getByTestId("reminder-days");
      await days.scrollIntoViewIfNeeded();
      await openSelect(days);
      await expectMenuFits(days);
      await expect(page.getByRole("combobox", { name: /Search/ })).toHaveCount(0);
      await page.keyboard.press("Escape");
    }
  });

  test("filtro de país: solo los plazos de ese país; «todos» los devuelve", async ({ page, context }) => {
    await open(page, context);
    const total = await items(page).count();
    await pickOption(page.getByTestId("country-filter"), "FR");
    await expect(items(page)).toHaveCount(1);
    await expect(items(page).first()).toContainText("Pay local fee");
    await pickOption(page.getByTestId("country-filter"), "");
    await expect(items(page)).toHaveCount(total);
    await pickOption(page.getByTestId("country-filter"), "DE");
    expect(await items(page).count()).toBeGreaterThanOrEqual(1);
  });

  test("vista de mes: navega entre meses, un día con plazos filtra la lista y «mostrar todo el mes» la restablece", async ({ page, context }) => {
    await open(page, context);
    await page.getByTestId("view-month").click();
    await expect(page.getByTestId("view-month")).toHaveAttribute("aria-pressed", "true");
    const title = await page.getByTestId("month-title").textContent();
    await page.getByTestId("month-next").click();
    expect(await page.getByTestId("month-title").textContent()).not.toBe(title);
    await page.getByTestId("month-prev").click();
    await expect(page.getByTestId("month-title")).toHaveText(title!);
    // El plazo propio de hoy + 3 puede caer en el mes siguiente: se busca el primer día marcado de este mes o del siguiente.
    let days = page.getByTestId("month-day");
    if ((await days.count()) === 0) {
      await page.getByTestId("month-next").click();
      days = page.getByTestId("month-day");
    }
    expect(await days.count()).toBeGreaterThan(0);
    const monthCount = await items(page).count();
    await days.first().click();
    await expect(days.first()).toHaveAttribute("aria-pressed", "true");
    const dayCount = await items(page).count();
    expect(dayCount).toBeGreaterThanOrEqual(1);
    expect(dayCount).toBeLessThanOrEqual(monthCount);
    await page.getByRole("button", { name: "Show the whole month" }).click();
    expect(await items(page).count()).toBe(monthCount);
    // Teclado: el botón del día se opera con Intro.
    await days.first().focus();
    await page.keyboard.press("Enter");
    await expect(days.first()).toHaveAttribute("aria-pressed", "true");
  });

  test("recordatorios: elegir temas y antelación guarda con el idioma; cambiar actualiza y quitar temas borra solo los de plazos", async ({ page, context }) => {
    await open(page, context, "es");
    const card = page.getByTestId("reminders-card");
    await expect(card).toContainText("ana@acme.example");
    await card.getByLabel("Mis plazos propios").check();
    await card.getByLabel("Declaración OSS (modelo 369)").check();
    await pickOption(page.getByTestId("reminder-days"), "3");
    await card.getByRole("button", { name: "Guardar recordatorios" }).click();
    await expect(page.getByTestId("reminders-saved")).toBeVisible();
    expect(cal.writes.slice(-3)).toEqual(["prefs-update 0", "prefs-insert custom,oss 3 es", "prefs-delete 303,349,ioss,intrastat,390"]);
    await gotoReady(page, "/app/calendario/");
    await expect(page.getByTestId("reminders-card").getByLabel("Mis plazos propios")).toBeChecked();
    await expectSelected(page.getByTestId("reminder-days"), "3");
    await page.getByTestId("reminders-card").getByLabel("Mis plazos propios").uncheck();
    await pickOption(page.getByTestId("reminder-days"), "14");
    await page.getByTestId("reminders-card").getByRole("button", { name: "Guardar recordatorios" }).click();
    await expect(page.getByTestId("reminders-saved")).toBeVisible();
    expect(cal.writes.filter((w) => w.startsWith("prefs-update")).at(-1)).toBe("prefs-update 1");
    expect(cal.writes.at(-1)).toBe("prefs-delete 303,349,ioss,intrastat,390,custom");
    expect(cal.prefs.map((x) => `${String(x.topic)}:${String(x.days_before)}`)).toEqual(["oss:14"]);
  });

  test("enlace .ics: crear (se enseña una vez), descargar el archivo real, sustituir invalida el anterior y desactivar lo cierra", async ({ page, context }) => {
    await open(page, context);
    await page.getByTestId("feed-create").click();
    const input = page.getByTestId("feed-url");
    await expect(input).toBeVisible();
    const url = await input.inputValue();
    expect(url).toMatch(FEED_RE);
    const token = /calendar\/([^.]+)\.ics/.exec(url)![1]!;
    // En la base solo está el resumen del secreto.
    expect(cal.feed?.hash).toBe(createHash("sha256").update(token).digest("hex"));
    expect(JSON.stringify(cal.writes)).not.toContain(token);
    const path = new URL(url).pathname + new URL(url).search;
    const file = await context.request.get(path, { maxRedirects: 0 });
    expect(file.status()).toBe(200);
    expect(file.headers()["content-type"]).toBe("text/calendar; charset=utf-8");
    expect(file.headers()["x-robots-tag"]).toMatch(/noindex/);
    expect(file.headers()["cache-control"]).toMatch(/no-store/);
    const ics = (await file.text()).split("\r\n ").join("");
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain("Renew power of attorney");
    expect(ics).toContain("X-WR-CALNAME:ECC · Acme Co.");
    expect((ics.match(/BEGIN:VEVENT/g) ?? []).length).toBeGreaterThan(3);
    expect(ics).toMatch(/not legal or tax advice/i);
    expect(ics).not.toContain("ana@acme.example");
    // Otro secreto o uno mal formado: el mismo 404.
    for (const bad of ["x".repeat(43), "corto", `${"A".repeat(42)}-`]) {
      const r = await context.request.get(`/api/calendar/${bad}.ics`, { maxRedirects: 0 });
      expect(r.status(), bad).toBe(404);
      expect(await r.text()).toBe("Not found\n");
    }
    // Sustituir pide confirmación y el enlace viejo deja de valer.
    await gotoReady(page, "/app/calendario/");
    await expect(page.getByTestId("feed-active")).toContainText("You have an active link.");
    await expect(page.getByTestId("feed-url")).toHaveCount(0);
    await page.getByTestId("feed-rotate").click();
    await expect(page.getByTestId("feed-confirm")).toContainText("stops working at once");
    await page.getByTestId("feed-confirm-yes").click();
    const url2 = await page.getByTestId("feed-url").inputValue();
    expect(url2).toMatch(FEED_RE);
    expect(url2).not.toBe(url);
    expect((await context.request.get(path, { maxRedirects: 0 })).status()).toBe(404);
    expect((await context.request.get(new URL(url2).pathname + new URL(url2).search, { maxRedirects: 0 })).status()).toBe(200);
    // Desactivar.
    await gotoReady(page, "/app/calendario/");
    await page.getByTestId("feed-revoke").click();
    await page.getByTestId("feed-confirm-yes").click();
    await expect(page.getByTestId("feed-note")).toHaveText("Link turned off.");
    expect(cal.feed).toBeNull();
    expect((await context.request.get(new URL(url2).pathname + new URL(url2).search, { maxRedirects: 0 })).status()).toBe(404);
    await expect(page.getByTestId("feed-create")).toBeVisible();
  });

  test("quien solo ve (viewer): lista y recordatorios sí; sin botones de marcar, sin alta de plazos y el servidor lo rechaza", async ({ page, context }) => {
    await open(page, context, "en", { members: [{ role: "viewer", entity: entityOf({ id: ENTITY_A, legal_name: "Acme Co.", country_of_establishment: "DE" }) }] });
    expect(await items(page).count()).toBeGreaterThan(3);
    await expect(page.getByTestId("act-filed")).toHaveCount(0);
    await expect(page.getByTestId("act-done")).toHaveCount(0);
    await expect(page.getByTestId("add-viewer-only")).toBeVisible();
    await expect(page.getByTestId("add-deadline-form")).toHaveCount(0);
    await expect(page.getByTestId("reminders-form")).toBeVisible();
    await expect(page.getByTestId("feed-create")).toBeVisible();
  });

  test("las acciones usan el entityId de la página, no la cookie: cambiar la empresa activa en otra pestaña no desvía lo que se escribe", async ({ page, context }) => {
    await open(page, context, "en", { members: [{ role: "owner", entity: entityOf({ id: ENTITY_A, legal_name: "Acme Co.", country_of_establishment: "DE" }) }, { role: "owner", entity: entityOf({ id: ENTITY_B, legal_name: "Beta GmbH", country_of_establishment: "DE", created_at: "2026-12-02T10:00:00Z" }) }] });
    // La página se pintó con Acme; otra pestaña deja Beta como empresa activa.
    await context.addCookies([{ name: "ecc_entity", value: ENTITY_B, url: `${ORIGIN}/app/` }]);
    await page.locator("[data-testid=deadline-item][data-kind=model]").first().getByTestId("act-na").click();
    await expect(status(page)).toContainText("Marked as not applicable.");
    expect(cal.writes.at(-1)).toMatch(/^mark-insert \S+ not_applicable$/);
  });

  test("sin sesión, la ruta del .ics sigue respondiendo solo con un secreto válido y /app/calendario/ redirige a /acceso/", async ({ request }) => {
    const res = await request.get("/app/calendario/", { maxRedirects: 0 });
    expect(res.status()).toBe(307);
    expect(new URL(res.headers().location!, ORIGIN).pathname).toBe("/acceso/");
    const feed = await request.get(`/api/calendar/${"Z".repeat(43)}.ics`, { maxRedirects: 0 });
    expect(feed.status()).toBe(404);
    const post = await request.post(`/api/calendar/${"Z".repeat(43)}.ics`, { maxRedirects: 0 });
    expect(post.status()).toBe(405);
  });

  // ── Auditoría D6: filas ilegibles, quién añadió cada plazo, notas de D2, marcas del personal ──
  test("una fila ilegible no tumba el calendario: se avisa, se puede borrar (solo quien edita) y el resto se ve", async ({ page, context }) => {
    await setup(context, DE(), "es");
    cal.custom.push({ id: "cccccccc-cccc-4ccc-8ccc-000000000666", title: "Mal\u202Etítulo", due_on: addDays(todayMadrid(), 5), country: null, done_at: null, created_by: USER_ID });
    await gotoReady(page, "/app/calendario/");
    const box = page.getByTestId("invalid-rows");
    await expect(box).toBeVisible();
    await expect(box).toContainText("no se muestran");
    await expect(page.getByTestId("deadline-item").filter({ hasText: "Renew power of attorney" })).toHaveCount(1); // lo demás sigue ahí
    await page.getByTestId("invalid-delete").click();
    await expect(page.getByTestId("invalid-rows")).toHaveCount(0);
    expect(cal.writes).toContain("custom-delete");
  });

  test("las notas de estimación de D2 se ven en la página y un plazo ajeno no se llama «tuyo»", async ({ page, context }) => {
    await setup(context, DE(), "es");
    await gotoReady(page, "/app/calendario/");
    const notes = page.getByTestId("calendar-notes");
    await expect(notes).toContainText("Último día orientativo");
    await expect(notes).toContainText("festivos autonómicos");
    await expect(notes).toContainText("Solo calculamos los plazos de los modelos españoles");
    await expect(notes).toContainText("ni presenta una declaración");
    const rows = page.getByTestId("deadline-item");
    await expect(rows.filter({ hasText: "Añadido por ti" })).toHaveCount(1);
    await expect(rows.filter({ hasText: "Añadido por un miembro" })).toHaveCount(1);
    await expect(rows.filter({ hasText: /tuyo/i })).toHaveCount(0);
  });

  test("deshacer una marca del personal de ECC lo dice y la marca sigue ahí", async ({ page, context }) => {
    await setup(context, DE(), "en");
    await gotoReady(page, "/app/calendario/");
    await items(page).first().getByTestId("act-filed").click();
    await expect(status(page)).toContainText("Marked as filed.");
    cal.marks.forEach((m) => (m.staff = true)); // el personal de ECC pasa a ser quien marcó
    await page.getByTestId("show-closed").check();
    await page.locator("[data-testid=deadline-item][data-state=filed]").getByTestId("act-undo").click();
    await expect(status(page)).toContainText("ECC staff marked this deadline");
    expect(cal.marks.length).toBe(1);
  });

  // ── Maquetación: nada desborda, tarjetas de una fila de la misma altura, acciones alineadas al pie ──
  for (const lang of ["en", "es"] as const) {
    for (const width of [320, 375, 768, 1024, 1280, 1920]) {
      test(`${lang} a ${width} px: lista, mes y enlace no desbordan; las tres herramientas en una columna a todos los anchos, del mismo ancho, sin vacío dentro y con el contenido en dos columnas desde 768 px`, async ({ page, context }) => {
        await page.setViewportSize({ width, height: 900 });
        await setup(context, DE(), lang);
        const LONG_TITLE = "Renovación del poder de representación fiscal ante la administración tributaria de otro país";
        cal.custom.push({ id: "cccccccc-cccc-4ccc-8ccc-000000000777", title: LONG_TITLE, due_on: addDays(todayMadrid(), 9), country: "DE", done_at: null }, { id: "cccccccc-cccc-4ccc-8ccc-000000000778", title: "W".repeat(110), due_on: addDays(todayMadrid(), 10), country: null, done_at: null });
        await gotoReady(page, "/app/calendario/");
        let o = await overflowOf(page);
        expect(o.offenders, `lista @${width}`).toEqual([]);
        expect(o.scrollWidth, `lista @${width}`).toBeLessThanOrEqual(o.vw);
        await page.getByTestId("view-month").click();
        o = await overflowOf(page);
        expect(o.offenders, `mes @${width}`).toEqual([]);
        expect(o.scrollWidth, `mes @${width}`).toBeLessThanOrEqual(o.vw);
        await page.getByTestId("feed-create").click();
        await expect(page.getByTestId("feed-url")).toBeVisible();
        o = await overflowOf(page);
        expect(o.offenders, `enlace @${width}`).toEqual([]);
        expect(o.scrollWidth, `enlace @${width}`).toBeLessThanOrEqual(o.vw);
        const tool = (id: string) => page.getByTestId(id).evaluate((e) => {
          const r = e.getBoundingClientRect();
          const last = [...e.querySelectorAll("button, a[href]")].filter((b) => b.getBoundingClientRect().width > 0).pop();
          return { top: Math.round(r.top), left: Math.round(r.left), bottom: Math.round(r.bottom), right: Math.round(r.right), height: Math.round(r.height * 10) / 10, actionGap: last ? Math.round(r.bottom - last.getBoundingClientRect().bottom) : null };
        });
        const [add, rem, feed] = [await tool("add-deadline-card"), await tool("reminders-card"), await tool("feed-card")];
        // Los botones de acción quedan al pie de cada tarjeta, a la misma distancia del borde.
        expect(Math.max(add.actionGap!, rem.actionGap!, feed.actionGap!) - Math.min(add.actionGap!, rem.actionGap!, feed.actionGap!), `botones al pie @${width}`).toBeLessThanOrEqual(2);
        // Una columna a TODOS los anchos: una debajo de otra, del mismo ancho (sin tarjetas de alturas distintas en una fila ni huecos).
        expect(new Set([add.left, rem.left, feed.left]).size, `una columna @${width}`).toBe(1);
        expect(new Set([add.right, rem.right, feed.right]).size, `mismo ancho @${width}`).toBe(1);
        expect(rem.top, `recordatorios bajo el alta @${width}`).toBeGreaterThan(add.bottom - 1);
        expect(feed.top, `enlace bajo los recordatorios @${width}`).toBeGreaterThan(rem.bottom - 1);
        // Sin vacío dentro de ninguna: el mayor hueco entre dos bloques de su formulario no pasa de 64 px.
        for (const id of ["add-deadline-card", "reminders-card"]) {
          const gap = await page.getByTestId(id).evaluate((e) => {
            const form = e.querySelector("form")!;
            const kids = [...form.children].filter((k) => k.getBoundingClientRect().height > 0);
            let widest = 0;
            for (let i = 1; i < kids.length; i++) widest = Math.max(widest, kids[i]!.getBoundingClientRect().top - kids[i - 1]!.getBoundingClientRect().bottom);
            return Math.round(widest);
          });
          expect(gap, `vacío dentro de ${id} @${width}`).toBeLessThanOrEqual(64);
        }
        // Mismo criterio de ancho del botón en las tres tarjetas: a todo el ancho de su contenido por debajo de 768 px; a su medida desde 768 px.
        const btnW = await Promise.all(
          ["add-deadline-card", "reminders-card", "feed-card"].map((id) =>
            page.getByTestId(id).evaluate((e) => {
              const card = e.getBoundingClientRect();
              const btn = [...e.querySelectorAll("button")].filter((x) => x.getBoundingClientRect().width > 0 && !x.closest("[data-testid=feed-url-box]")).pop()!;
              return Math.round((btn.getBoundingClientRect().width / card.width) * 100);
            }),
          ),
        );
        if (width >= 768) for (const w of btnW) expect(w, `botón a su medida @${width}`).toBeLessThan(60);
        else for (const w of btnW) expect(w, `botón a todo el ancho @${width}`).toBeGreaterThan(80);
        if (width >= 768) {
          // Dentro de las tarjetas, el contenido en dos columnas: fecha y país en una fila bajo el título; temas en dos columnas; días y guardar en una fila; botones del enlace en una fila.
          const rows = await page.getByTestId("calendar-tools").evaluate((e) => {
            const top = (el: Element | null) => (el ? Math.round(el.getBoundingClientRect().top) : null);
            const left = (el: Element | null) => (el ? Math.round(el.getBoundingClientRect().left) : null);
            const bottom = (el: Element | null) => (el ? Math.round(el.getBoundingClientRect().bottom) : null);
            const date = e.querySelector("#deadline-date");
            const country = e.querySelector("[data-testid=add-deadline-form] [role=combobox]");
            const title = e.querySelector("[data-testid=add-deadline-form] input[type=text], [data-testid=add-deadline-form] input:not([type])");
            const checks = [...e.querySelectorAll("[data-testid=reminders-form] input[type=checkbox]")];
            const days = e.querySelector("[data-testid=reminder-days]");
            const save = e.querySelector("[data-testid=reminders-form] button[type=submit]");
            const feedBtns = [...e.querySelectorAll("[data-testid=feed-card] button")].filter((x) => x.getBoundingClientRect().width > 0 && !x.closest("[data-testid=feed-url-box]"));
            return { dateTop: top(date), countryTop: top(country), dateLeft: left(date), countryLeft: left(country), titleW: title ? Math.round(title.getBoundingClientRect().width) : null, dateW: date ? Math.round(date.getBoundingClientRect().width) : null, check0: left(checks[0] ?? null), check1: left(checks[1] ?? null), check1Top: top(checks[1] ?? null), check0Top: top(checks[0] ?? null), daysBottom: bottom(days), saveBottom: bottom(save), feedTops: feedBtns.map((x) => Math.round(x.getBoundingClientRect().top)) };
          });
          expect(Math.abs(rows.dateTop! - rows.countryTop!), `fecha y país en una fila @${width}`).toBeLessThanOrEqual(1);
          expect(rows.countryLeft!, `país a la derecha de la fecha @${width}`).toBeGreaterThan(rows.dateLeft! + rows.dateW! - 1);
          expect(rows.titleW!, `título a todo el ancho @${width}`).toBeGreaterThan(rows.dateW! * 1.8);
          expect(Math.abs(rows.check0Top! - rows.check1Top!), `temas en dos columnas @${width}`).toBeLessThanOrEqual(1);
          expect(rows.check1!, `segunda columna de temas @${width}`).toBeGreaterThan(rows.check0!);
          expect(Math.abs(rows.daysBottom! - rows.saveBottom!), `días y guardar en una fila @${width}`).toBeLessThanOrEqual(1);
          expect(new Set(rows.feedTops).size, `botones del enlace en una fila @${width}`).toBe(1);
        }
        // El enlace entero cabe en su campo (sin cortarse dentro de una línea) y solo hay un botón coral en las tres herramientas.
        const urlBox = await page.getByTestId("feed-url").evaluate((e: HTMLTextAreaElement) => ({ tag: e.tagName, cut: e.scrollHeight - e.clientHeight, sideways: e.scrollWidth - e.clientWidth }));
        expect(urlBox.tag).toBe("TEXTAREA");
        expect(urlBox.cut, `url cortada @${width}`).toBeLessThanOrEqual(1);
        expect(urlBox.sideways, `url con desplazamiento lateral @${width}`).toBeLessThanOrEqual(1);
        const coral = await page.getByTestId("calendar-tools").evaluate((e) => [...e.querySelectorAll("button, a[href]")].filter((b) => b.className.includes("bg-coral-500")).map((b) => (b.textContent ?? "").trim()));
        expect(coral, `un solo botón coral @${width}`).toEqual([lang === "en" ? "Add deadline" : "Añadir plazo"]);
        // Ninguna acción de un plazo se parte en dos líneas: todos los botones miden lo mismo que el más bajo.
        await page.getByTestId("view-list").click();
        const heights = await page.getByTestId("deadline-item").evaluateAll((els) => els.flatMap((e) => [...e.querySelectorAll("button")].map((b) => Math.round(b.getBoundingClientRect().height))));
        expect(heights.length).toBeGreaterThan(0);
        expect(Math.max(...heights) - Math.min(...heights), `botones de plazo con salto de línea @${width}`).toBeLessThanOrEqual(2);
      });
    }
  }

  test("las acciones de cada plazo van en línea tras el contenido: misma altura, borde izquierdo común y al pie de la tarjeta; la lista usa dos columnas a 1280 px", async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await open(page, context);
    const rects = await page.getByTestId("deadline-item").evaluateAll((els) =>
      els.map((e) => {
        const b = [...e.querySelectorAll("button")].map((x) => x.getBoundingClientRect());
        const item = e.getBoundingClientRect();
        return { left: Math.round(item.left), top: Math.round(item.top), width: Math.round(item.width), height: Math.round(item.height), btnLeft: b.length ? Math.round(Math.min(...b.map((x) => x.left)) - item.left) : null, below: b.length ? Math.round(item.bottom - Math.max(...b.map((x) => x.bottom))) : null, heights: b.map((x) => Math.round(x.height)) };
      }),
    );
    for (const r of rects) {
      if (r.btnLeft === null) continue;
      expect(Math.min(...r.heights)).toBeGreaterThanOrEqual(44);
      expect(Math.max(...r.heights) - Math.min(...r.heights)).toBeLessThanOrEqual(1);
    }
    // Todos los botones empiezan en el mismo sitio dentro de su tarjeta y quedan al pie (relleno de la tarjeta).
    // La última tarjeta de un grupo impar ocupa la fila entera pero sus acciones van debajo y a la izquierda, como las demás (auditoría visual, m1).
    const wide = Math.max(...rects.map((r) => r.width));
    const half = rects.filter((r) => r.width < wide * 0.75);
    expect(half.length).toBeGreaterThan(2);
    expect(rects.some((r) => r.width === wide)).toBe(true);
    expect(new Set(rects.filter((r) => r.btnLeft !== null).map((r) => r.btnLeft)).size).toBe(1);
    expect(new Set(rects.filter((r) => r.below !== null).map((r) => r.below)).size).toBe(1);
    // Dos columnas desde xl: dos tarjetas de la misma fila comparten arriba y altura; ninguna ocupa casi todo el ancho de la lista.
    const lefts = new Set(rects.map((r) => r.left));
    expect(lefts.size).toBe(2);
    const byTop = new Map<number, typeof rects>();
    for (const r of rects) byTop.set(r.top, [...(byTop.get(r.top) ?? []), r]);
    for (const row of byTop.values()) if (row.length === 2) expect(row[0]!.height).toBe(row[1]!.height);
  });

  test("el número del modelo no se separa de «Form»/«Modelo» y el título del mes cabe en una línea a 320 px", async ({ page, context }) => {
    const nbsp = String.fromCharCode(0xa0);
    for (const [lang, word] of [["en", "Form"], ["es", "Modelo"]] as const) {
      await page.setViewportSize({ width: 320, height: 700 });
      await open(page, context, lang);
      const metas = await page.locator("[data-testid=deadline-item][data-kind=model] p.text-ink-700.wrap-anywhere").allTextContents();
      expect(metas.length).toBeGreaterThan(0);
      for (const m of metas) {
        expect(m).toContain(`${word}${nbsp}`);
        expect(m).not.toContain(`${word} `); // sin espacio normal tras la palabra
      }
      await page.getByTestId("view-month").click();
      for (let i = 0; i < 12; i++) {
        const h = await page.getByTestId("month-title").evaluate((e) => ({ lines: Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight)), over: e.scrollWidth - e.clientWidth }));
        expect(h.lines, `mes en una línea @320 ${lang} ${i}`).toBe(1);
        expect(h.over).toBeLessThanOrEqual(1);
        await page.getByTestId("month-next").click();
      }
    }
  });

  for (const [lang, width] of [["en", 390], ["en", 1280], ["es", 390], ["es", 1280]] as const) {
    test(`axe (${lang}, ${width} px): lista, mes con día elegido, errores del alta y enlace visible`, async ({ page, context }) => {
      const { default: AxeBuilder } = await import("@axe-core/playwright");
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await setup(context, DE(), lang);
      const check = async (label: string) => {
        const r = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
        expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`), `${label} @${lang}/${width}`).toEqual([]);
      };
      await gotoReady(page, "/app/calendario/");
      await check("lista");
      await page.getByTestId("show-closed").check();
      await check("lista con cerrados");
      await page.getByTestId("view-month").click();
      let days = page.getByTestId("month-day");
      if ((await days.count()) === 0) {
        await page.getByTestId("month-next").click();
        days = page.getByTestId("month-day");
      }
      await days.first().click();
      await check("mes");
      await page.getByTestId("add-deadline-form").locator("button[type=submit]").click();
      await expect(errorsOf(page).first()).toBeVisible();
      await check("alta con errores");
      await page.getByTestId("feed-create").click();
      await expect(page.getByTestId("feed-url")).toBeVisible();
      await page.getByTestId("feed-rotate").click().catch(() => {});
      await check("enlace");
    });
  }

  test("capturas de revisión visual del calendario (docs/screenshots/d6)", async ({ page, context }) => {
    test.setTimeout(240_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    const dir = "docs/screenshots/d6";
    const full = (name: string) => page.screenshot({ path: `${dir}/${name}.jpg`, type: "jpeg", quality: 72, fullPage: true });
    const shot = (loc: Locator, name: string) => loc.screenshot({ path: `${dir}/${name}.png` });
    for (const [name, width, height] of [["320", 320, 700], ["390", 390, 844], ["768", 768, 1024], ["1024", 1024, 768], ["1280", 1280, 900], ["1920", 1920, 1080]] as const) {
      await page.setViewportSize({ width, height });
      for (const lang of ["en", "es"] as const) {
        await setup(context, DE(), lang);
        await gotoReady(page, "/app/calendario/");
        await full(`lista-${lang}-${name}`);
        // Capturas del viewport tras desplazar: la cabecera fija no tapa lo que se ve (herramientas, notas, primer plazo al saltar a un ancla).
        for (const [id, slug] of [["calendar-notes", "notas"], ["reminders-card", "recordatorios"], ["feed-card", "enlace-tarjeta"]] as const) {
          await page.getByTestId(id).scrollIntoViewIfNeeded();
          await page.evaluate(() => window.scrollBy(0, -16));
          await page.screenshot({ path: `${dir}/viewport-${slug}-${lang}-${name}.png` });
        }
        // El salto «Ir a las herramientas»: el ancla queda por debajo de la cabecera fija (scroll-padding de la página).
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.locator('a[href="#herramientas"]').focus();
        await page.keyboard.press("Enter");
        await page.waitForTimeout(150);
        await page.screenshot({ path: `${dir}/viewport-salto-herramientas-${lang}-${name}.png` });
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.getByTestId("show-closed").check();
        await page.getByTestId("view-month").click();
        let days = page.getByTestId("month-day");
        if ((await days.count()) === 0) {
          await page.getByTestId("month-next").click();
          days = page.getByTestId("month-day");
        }
        await days.first().click();
        await full(`mes-dia-elegido-${lang}-${name}`);
        await page.getByTestId("feed-create").click();
        await expect(page.getByTestId("feed-url")).toBeVisible();
        await full(`enlace-${lang}-${name}`);
        // Estados concretos (recortes de la tarjeta o la fila).
        if (width === 320 || width === 1280) {
          await shot(page.getByTestId("feed-card"), `estado-enlace-creado-${lang}-${name}`);
          await page.getByTestId("feed-rotate").click();
          await shot(page.getByTestId("feed-card"), `estado-enlace-confirmar-sustituir-${lang}-${name}`);
          await page.getByTestId("feed-confirm").getByRole("button").last().click();
          await page.getByTestId("feed-revoke").click();
          await shot(page.getByTestId("feed-card"), `estado-enlace-confirmar-desactivar-${lang}-${name}`);
          await page.getByTestId("feed-confirm").getByRole("button").last().click();
          await page.getByTestId("view-list").click();
          const card = page.getByTestId("reminders-card");
          await card.locator("input[type=checkbox]").nth(0).check();
          await card.locator("input[type=checkbox]").nth(2).check();
          await card.locator("button[type=submit]").click();
          await expect(page.getByTestId("reminders-saved")).toBeVisible();
          await shot(card, `estado-recordatorios-guardado-${lang}-${name}`);
          await page.getByTestId("deadline-item").filter({ has: page.getByTestId("act-delete") }).first().getByTestId("act-delete").click();
          await shot(page.getByTestId("deadline-item").filter({ has: page.getByTestId("act-delete-yes") }).first(), `estado-borrar-confirmar-${lang}-${name}`);
          await page.getByTestId("act-delete-no").click();
          await page.getByTestId("act-filed").first().click();
          await expect(status(page)).toContainText(lang === "en" ? "filed" : "presentado");
          await shot(page.getByTestId("deadline-item").filter({ has: page.getByTestId("act-undo") }).first(), `estado-marcado-deshacer-${lang}-${name}`);
          await shot(page.getByTestId("calendar-board"), `estado-tablero-lista-${lang}-${name}`);
        }
      }
    }
  });
});

// ── Servicios y encargos (D9): /app/servicios/, solicitar, conversación y bloques de Inicio ─────────────────────────────────────
test.describe("servicios (D9)", () => {
  const OTHER = "00000000-0000-4000-8000-0000000000b2";
  const kid = (n: number) => `11111111-1111-4111-8111-${String(n).padStart(12, "0")}`;
  const kase = (n: number, over: Partial<SvcCase> = {}): SvcCase => ({
    id: kid(n),
    entity_id: ENTITY_A,
    client_id: USER_ID,
    service_id: "oss-registration",
    title: "Alta en la ventanilla única OSS",
    status: "requested",
    created_at: `2026-12-01T10:${String(n % 60).padStart(2, "0")}:00Z`,
    updated_at: `2026-12-02T10:${String(n % 60).padStart(2, "0")}:00Z`,
    ...over,
  });
  const msg = (caseN: number, n: number, author: string | null, text: string, kind?: SvcMessage["author_kind"]): SvcMessage => ({
    id: `22222222-2222-4222-8222-${String(caseN * 100 + n).padStart(12, "0")}`,
    case_id: kid(caseN),
    author_id: author,
    author_kind: kind ?? (author === null ? "system" : author === USER_ID ? "client" : "staff"),
    body: text,
    created_at: `2026-12-02T1${n}:00:00Z`,
  });
  const engagement = (n: number, over: Record<string, unknown> = {}) => ({
    id: `33333333-3333-4333-8333-${String(n).padStart(12, "0")}`,
    entity_id: ENTITY_A,
    reference: `ECC-E-2026-000${n}`,
    status: "active",
    scopes: ["oss-registration", "oss-returns"],
    countries: ["DE", "FR"],
    mode: "direct",
    collaborator_names: [],
    includes_app: true,
    engagement_letter_signed_at: "2026-11-20T10:00:00Z",
    starts_on: "2026-12-01",
    ends_on: null,
    recurring_fee_cents: 12000,
    recurring_unit: "quarter",
    payment_link: null,
    created_at: `2026-11-2${n}T10:00:00Z`,
    ...over,
  });
  const data = (): Partial<SvcState> => ({
    cases: [kase(1), kase(2, { service_id: "general", title: "Consulta general", status: "waiting_client", updated_at: "2026-12-04T09:00:00Z" }), kase(3, { status: "closed" }), kase(4, { client_id: OTHER, status: "in_progress", service_id: "weee-registration", title: "Registro de aparatos eléctricos" })],
    messages: [msg(1, 1, USER_ID, "Vendemos desde Corea a Alemania y Francia."), msg(1, 2, OTHER, "Hola, lo revisamos hoy.\nTe escribimos con una propuesta."), msg(2, 1, OTHER, "Nos falta tu número de IVA.")],
    engagements: [engagement(1), engagement(2, { status: "sent", engagement_letter_signed_at: null, reference: "ECC-E-2026-0002", mode: "mixed", collaborator_names: ["Fiscalis Partners SL"], recurring_fee_cents: null, recurring_unit: null, payment_link: "https://buy.stripe.com/test_abc123", includes_app: false })],
    contacts: [{ display_name: "Persona de prueba", verified_credentials: "Credencial de prueba" }],
  });
  const many = (n: number) => Array.from({ length: n }, (_, i) => kase(i + 1, { updated_at: `2026-12-02T${String(Math.floor(i / 60) + 8).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}:00Z` }));
  const t = (page: Page, id: string) => page.getByTestId(id);

  test("sin sesión: ninguna pantalla de servicios se sirve a un anónimo", async ({ request }) => {
    for (const path of ["/app/servicios/", "/app/servicios/solicitar/", `/app/servicios/expedientes/${kid(1)}/`]) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), path).toBe(307);
      expect(new URL(res.headers().location!, ORIGIN).pathname, path).toBe("/acceso/");
    }
  });

  test("sin datos: estados vacíos honestos, un solo botón principal y la pestaña marcada", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/servicios/");
    await expect(page.getByRole("heading", { level: 1, name: "Services and engagements" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Services", exact: true })).toHaveAttribute("aria-current", "page");
    await expect(t(page, "request-cta")).toHaveAttribute("href", "/app/servicios/solicitar/");
    await expect(t(page, "request-cta")).toHaveCount(1);
    await expect(page.getByText("You have no engagements with ECC yet.")).toBeVisible();
    await expect(page.getByText("You have not requested anything yet.")).toBeVisible();
    await expect(t(page, "contact-empty")).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/coming soon|próximamente/i);
  });

  test("con datos: encargos en solo lectura, solicitudes con su estado y solo se abre la conversación de las propias", async ({ page, context }) => {
    await setup(context, { svc: data() });
    await gotoReady(page, "/app/servicios/");
    const items = t(page, "engagement-item");
    await expect(items).toHaveCount(2);
    await expect(items.nth(0)).toContainText("ECC-E-2026-0001");
    await expect(items.nth(0)).toContainText("Directly by ECC");
    await expect(items.nth(0)).toContainText("Germany, France");
    await expect(items.nth(0)).toContainText("per quarter, excluding VAT");
    await expect(items.nth(0)).toContainText("Includes the Control plan");
    // Un encargo propuesto no se presenta como vigente y su enlace de pago nunca es un botón principal.
    await expect(items.nth(1)).toContainText("It is not in force yet.");
    await expect(items.nth(1)).toContainText("By ECC and with Fiscalis Partners SL");
    await expect(items.nth(1).locator("a")).toHaveCount(0);
    const rows = t(page, "case-item");
    await expect(rows).toHaveCount(4);
    await expect(page.locator("a[href^='/app/servicios/expedientes/']")).toHaveCount(3);
    await expect(rows.filter({ hasText: "Opened by a colleague" }).locator("a")).toHaveCount(0);
    await expect(rows.filter({ hasText: "Waiting for you" })).toHaveCount(1);
    await expect(t(page, "contact-list")).toContainText("Persona de prueba");
    await expect(t(page, "contact-list")).toContainText("Credencial de prueba");
  });

  test("un encargo aceptado con enlace de pago de Stripe lo ofrece como enlace secundario; uno sin aceptar no", async ({ page, context }) => {
    await setup(context, { svc: { ...data(), engagements: [engagement(1, { status: "accepted", payment_link: "https://buy.stripe.com/test_abc123" }), engagement(2, { status: "sent", payment_link: "https://buy.stripe.com/test_def456" }), engagement(3, { status: "active", payment_link: "https://evil.example/pay" })] } });
    await gotoReady(page, "/app/servicios/");
    const links = page.getByRole("link", { name: /Open payment link/ });
    await expect(links).toHaveCount(1);
    await expect(links).toHaveAttribute("href", "https://buy.stripe.com/test_abc123");
    await expect(links).toHaveAttribute("rel", /noopener/);
  });

  test("vuelta del cobro (?pago=, ?error=): solo un aviso, sin marcar nada como pagado", async ({ page, context }) => {
    await setup(context, { svc: data() });
    await gotoReady(page, "/app/servicios/?pago=ok");
    await expect(t(page, "pay-notice-ok")).toContainText("subject to us accepting the engagement");
    await expect(t(page, "engagement-item").nth(1)).toContainText("Proposed");
    await gotoReady(page, "/app/servicios/?pago=cancelado");
    await expect(t(page, "pay-notice-cancelled")).toContainText("nothing was charged");
    await gotoReady(page, "/app/servicios/?error=checkout");
    await expect(t(page, "pay-notice-error")).toContainText("We could not start that payment");
    await gotoReady(page, "/app/servicios/?pago=ok&error=%3Cb%3Ex%3C/b%3E");
    await expect(page.locator("main b")).toHaveCount(0);
  });

  test("?servicio= lleva al formulario con el servicio elegido; un servicio desconocido se ignora", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/servicios/?servicio=oss-registration");
    await expect(page).toHaveURL(/\/app\/servicios\/solicitar\/\?servicio=oss-registration$/);
    await expect(page.locator("input[name=service][value=oss-registration]")).toBeChecked();
    await gotoReady(page, "/app/servicios/?servicio=%3Cscript%3E");
    await expect(page).toHaveURL(/\/app\/servicios\/\?servicio=%3Cscript%3E$/);
    await expect(t(page, "request-cta")).toBeVisible();
  });

  test("paginación en el servidor: 25 solicitudes son dos páginas, una página fuera de rango se acota", async ({ page, context }) => {
    await setup(context, { svc: { cases: many(25) } });
    await gotoReady(page, "/app/servicios/");
    await expect(t(page, "case-item")).toHaveCount(20);
    await expect(t(page, "case-pagination")).toContainText("Page 1 of 2");
    await t(page, "case-pagination").getByRole("link", { name: "Older" }).click();
    await expect(page).toHaveURL(/\?pagina=2$/);
    await expect(t(page, "case-item")).toHaveCount(5);
    await expect(t(page, "case-pagination")).toContainText("Page 2 of 2");
    await gotoReady(page, "/app/servicios/?pagina=99");
    await expect(t(page, "case-pagination")).toContainText("Page 2 of 2");
    await gotoReady(page, "/app/servicios/?pagina=-3");
    await expect(t(page, "case-pagination")).toContainText("Page 1 of 2");
  });

  test("pedir un servicio: valida antes de enviar, abre la solicitud y lleva a su conversación sin cobrar nada", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/servicios/solicitar/");
    await expect(t(page, "request-after-submit")).toContainText("does not start any service");
    await page.getByRole("button", { name: "Send request" }).click();
    await expect(page.getByText("Choose a service to continue.")).toBeVisible();
    expect(svc.opened).toHaveLength(0);
    // La consulta general exige contar el caso.
    await page.locator("input[name=service][value=general]").check();
    await page.getByRole("button", { name: "Send request" }).click();
    await expect(page.getByText("Tell us what you need.")).toBeVisible();
    expect(svc.opened).toHaveLength(0);
    await page.getByLabel(/Tell us about your case/).fill("  Necesito vender en Alemania.  ");
    await page.getByRole("button", { name: "Send request" }).click();
    await expect(page).toHaveURL(/\/app\/servicios\/expedientes\/[0-9a-f-]{36}\/\?nuevo=1$/);
    await expect(t(page, "request-created")).toContainText("Nothing starts until we confirm it.");
    await expect(t(page, "message")).toHaveCount(1);
    await expect(t(page, "message")).toContainText("Necesito vender en Alemania.");
    expect(svc.opened).toHaveLength(1);
    expect(svc.opened[0]).toMatchObject({ p_entity: ENTITY_A, p_service_id: "general", p_title: "Consulta general", p_body: "Necesito vender en Alemania." });
  });

  test("un servicio del catálogo sin nota deja constancia de lo pedido; la lista no ofrece lo que no se puede pedir", async ({ page, context }) => {
    await setup(context);
    await gotoReady(page, "/app/servicios/solicitar/");
    // KR: el alta IOSS solo se ofrece a empresas establecidas en la UE y se enseña por qué.
    const ioss = page.locator("[data-testid=service-option][data-service=ioss-registration]");
    await expect(ioss.locator("input")).toBeDisabled();
    await expect(ioss).toContainText("Not available for this company");
    await expect(page.locator("main")).toContainText("Prices exclude VAT");
    await page.locator("input[name=service][value=oss-registration]").check();
    await page.getByRole("button", { name: "Send request" }).click();
    await expect(page).toHaveURL(/\?nuevo=1$/);
    expect(svc.opened[0]).toMatchObject({ p_service_id: "oss-registration", p_title: "Alta en la ventanilla única OSS" });
    expect(String(svc.opened[0]!.p_body)).toMatch(/^Solicitud desde el área privada: /);
  });

  test("errores del servidor se traducen y no se pierde lo escrito", async ({ page, context }) => {
    await setup(context, { svc: { openError: { code: "P0001", message: "case_daily_limit" } } });
    await gotoReady(page, "/app/servicios/solicitar/");
    await page.locator("input[name=service][value=general]").check();
    await page.getByLabel(/Tell us about your case/).fill("Texto que no debe perderse");
    await page.getByRole("button", { name: "Send request" }).click();
    await expect(alertOf(page).filter({ hasText: "today's limit" })).toBeVisible();
    await expect(page).toHaveURL(/\/solicitar\/$/);
    await expect(page.getByLabel(/Tell us about your case/)).toHaveValue("Texto que no debe perderse");
    await expect(page.locator("body")).not.toContainText("case_daily_limit");
  });

  test("conversación: mensajes propios y del equipo como texto plano, saltos de línea conservados", async ({ page, context }) => {
    const hostile = '<img src=x onerror="window.__xss=1"><b>negrita</b> **no** [enlace](javascript:alert(1))';
    await setup(context, { svc: { ...data(), messages: [msg(1, 1, USER_ID, "Primera línea\nSegunda línea"), msg(1, 2, OTHER, hostile)] } });
    await gotoReady(page, `/app/servicios/expedientes/${kid(1)}/`);
    await expect(page.getByRole("heading", { level: 1, name: "One-Stop Shop (OSS) registration" })).toBeVisible();
    const m = t(page, "message");
    await expect(m).toHaveCount(2);
    await expect(m.nth(0)).toHaveAttribute("data-from", "you");
    await expect(m.nth(1)).toHaveAttribute("data-from", "team");
    await expect(m.nth(1)).toContainText("ECC team");
    await expect(m.nth(1)).toContainText(hostile);
    await expect(m.locator("img, b, a")).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
    expect(await m.nth(0).locator("p.whitespace-pre-wrap").evaluate((e) => getComputedStyle(e).whiteSpace)).toBe("pre-wrap");
    await expect(page.getByRole("link", { name: "Services and engagements" })).toHaveAttribute("href", "/app/servicios/");
  });

  test("expediente traspasado al owner: los mensajes de quien lo abrió y el aviso se distinguen del equipo", async ({ page, context }) => {
    const LEFT = "00000000-0000-4000-8000-0000000000b3";
    await setup(context, {
      svc: {
        ...data(),
        messages: [
          msg(1, 1, LEFT, "Necesitamos el alta en OSS.", "client"),
          msg(1, 2, OTHER, "Lo revisamos hoy."),
          msg(1, 3, null, "Este expediente ha pasado al propietario de la empresa porque quien lo abrió ya no forma parte de ella."),
          msg(1, 4, USER_ID, "Sigo yo con esto."),
        ],
      },
    });
    await gotoReady(page, `/app/servicios/expedientes/${kid(1)}/`);
    const m = t(page, "message");
    await expect(m).toHaveCount(4);
    await expect(m.nth(0)).toHaveAttribute("data-from", "requester");
    await expect(m.nth(0)).toContainText("Original requester");
    await expect(m.nth(1)).toHaveAttribute("data-from", "team");
    await expect(m.nth(2)).toHaveAttribute("data-from", "notice");
    await expect(m.nth(2)).toContainText("Notice");
    await expect(m.nth(2)).toContainText("This request was moved to the company owner because the person who opened it is no longer part of the company.");
    await expect(m.nth(3)).toHaveAttribute("data-from", "you");
  });

  // Verificación visual de D9 (m-C): el aviso de traspaso en la conversación, en los dos idiomas, a 390 y 1280 (con captura).
  for (const lang of ["en", "es"] as const) {
    for (const width of [390, 1280]) {
      test(`${lang} a ${width} px: conversación traspasada, el aviso discontinuo y sin desbordar (captura)`, async ({ page, context }) => {
        const LEFT = "00000000-0000-4000-8000-0000000000b3";
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ reducedMotion: "reduce" });
        await setup(
          context,
          {
            svc: {
              ...data(),
              messages: [
                msg(1, 1, LEFT, lang === "en" ? "We need the OSS registration for Germany and France." : "Necesitamos el alta en OSS para Alemania y Francia.", "client"),
                msg(1, 2, OTHER, lang === "en" ? "We are reviewing it today." : "Lo revisamos hoy."),
                msg(1, 3, null, "Este expediente ha pasado al propietario de la empresa porque quien lo abrió ya no forma parte de ella."),
                msg(1, 4, USER_ID, lang === "en" ? "I will take it from here." : "Sigo yo con esto."),
              ],
            },
          },
          lang,
        );
        await gotoReady(page, `/app/servicios/expedientes/${kid(1)}/`);
        const notice = t(page, "message").nth(2);
        await expect(notice).toHaveAttribute("data-from", "notice");
        await expect(notice).toContainText(lang === "en" ? "Notice" : "Aviso");
        await expect(notice).toContainText(
          lang === "en"
            ? "This request was moved to the company owner because the person who opened it is no longer part of the company."
            : "Este expediente ha pasado al propietario de la empresa porque quien lo abrió ya no forma parte de ella.",
        );
        await expect(t(page, "message").nth(0)).toContainText(lang === "en" ? "Original requester" : "Quien abrió la solicitud");
        const style = await notice.evaluate((e) => { const s = getComputedStyle(e); return { border: s.borderTopStyle, bg: s.backgroundColor }; });
        expect(style.border).toBe("dashed");
        expect(style.bg).toBe("rgba(0, 0, 0, 0)");
        const o = await overflowOf(page);
        expect(o.offenders, `traspaso @${width}`).toEqual([]);
        expect(o.scrollWidth, `traspaso @${width}`).toBeLessThanOrEqual(o.vw);
        await page.screenshot({ path: `docs/screenshots/d9/conversacion-traspaso-${lang}-${width}.png`, fullPage: true });
      });
    }
  }

  test("responder: envía el texto recortado, avisa y enseña el mensaje; vacío o con caracteres de control no sale", async ({ page, context }) => {
    await setup(context, { svc: data() });
    await gotoReady(page, `/app/servicios/expedientes/${kid(1)}/`);
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(errorsOf(page).first()).toBeVisible();
    expect(svc.inserted).toHaveLength(0);
    await page.getByLabel("Your message").fill("  Adjunto mi número de IVA: KR123.  ");
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(t(page, "reply-sent")).toBeVisible();
    expect(svc.inserted).toHaveLength(1);
    expect(svc.inserted[0]).toMatchObject({ case_id: kid(1), author_id: USER_ID, body: "Adjunto mi número de IVA: KR123." });
    await expect(t(page, "message").last()).toContainText("Adjunto mi número de IVA: KR123.");
    await expect(page.getByLabel("Your message")).toHaveValue("");
  });

  test("una solicitud que espera al cliente lo avisa; una cerrada no admite respuesta; las ajenas o inexistentes son 404", async ({ page, context }) => {
    await setup(context, { svc: data() });
    await gotoReady(page, `/app/servicios/expedientes/${kid(2)}/`);
    await expect(t(page, "thread-waiting")).toBeVisible();
    await expect(t(page, "reply-form")).toBeVisible();
    await gotoReady(page, `/app/servicios/expedientes/${kid(3)}/`);
    await expect(t(page, "thread-closed")).toBeVisible();
    await expect(t(page, "reply-form")).toHaveCount(0);
    for (const id of [kid(4), kid(99), "no-es-un-uuid"]) {
      const res = await gotoReady(page, `/app/servicios/expedientes/${id}/`);
      expect(res?.status(), id).toBe(404);
    }
  });

  test("un visor lee pero no pide ni responde, y no ve los encargos", async ({ page, context }) => {
    await setup(context, { members: [{ role: "viewer", entity: entityOf() }], svc: data() });
    await gotoReady(page, "/app/servicios/");
    await expect(t(page, "request-cta")).toHaveCount(0);
    await expect(t(page, "engagements-restricted")).toBeVisible();
    await expect(t(page, "engagement-item")).toHaveCount(0);
    await gotoReady(page, "/app/servicios/solicitar/");
    await expect(t(page, "request-viewer")).toBeVisible();
    await expect(page.locator("input[name=service]:not(:disabled)")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Send request" })).toHaveCount(0);
    await gotoReady(page, `/app/servicios/expedientes/${kid(1)}/`);
    await expect(t(page, "message").first()).toBeVisible();
    await expect(t(page, "reply-form")).toHaveCount(0);
  });

  test("Inicio: tareas y encargos en un solo bloque; una lectura caída se avisa y el resto de Inicio sigue", async ({ page, context }) => {
    await setup(context, { svc: data() });
    await gotoReady(page, "/app/");
    const blocks = t(page, "home-service-blocks");
    await expect(blocks).toBeVisible();
    await expect(blocks.getByRole("heading", { name: "Tasks" })).toBeVisible();
    await expect(blocks.getByRole("heading", { name: "Your engagements" })).toBeVisible();
    await expect(t(page, "task").filter({ hasText: "Reply to ECC in your request “Something else or not sure”" })).toHaveCount(1);
    // Sin perfil de cumplimiento lo pide la tarjeta de D5 (`profile-prompt`); la lista de tareas no lo repite.
    await expect(t(page, "profile-prompt")).toBeVisible();
    await expect(t(page, "task").filter({ hasText: "Tell us where and how you sell" })).toHaveCount(0);
    await expect(t(page, "task").filter({ hasText: "Review the proposed engagement ECC-E-2026-0002" })).toHaveCount(1);
    await expect(blocks.getByTestId("engagement-item")).toHaveCount(2);
    await expect(blocks.getByRole("link", { name: "See all services" })).toHaveAttribute("href", "/app/servicios/");
    // Los enlaces de las tareas llevan a la conversación o a la pantalla correspondiente.
    await expect(t(page, "task").filter({ hasText: "Reply to ECC" }).getByRole("link")).toHaveAttribute("href", `/app/servicios/expedientes/${kid(2)}/`);
    await setup(context, { svc: { ...data(), failReads: true } });
    await gotoReady(page, "/app/");
    await expect(t(page, "home-services-unavailable")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("Inicio con un visor: sin encargos, con la nota de que son de owner y admin", async ({ page, context }) => {
    await setup(context, { members: [{ role: "viewer", entity: entityOf() }], svc: data() });
    await gotoReady(page, "/app/");
    await expect(t(page, "home-service-blocks")).toContainText("owners and admins");
    await expect(t(page, "home-service-blocks").getByTestId("engagement-item")).toHaveCount(0);
  });

  test("en español: textos, estados y flujo de pedir un servicio", async ({ page, context }) => {
    await setup(context, { svc: data() }, "es");
    await gotoReady(page, "/app/servicios/");
    await expect(page.getByRole("heading", { level: 1, name: "Servicios y encargos" })).toBeVisible();
    await expect(t(page, "request-cta")).toHaveText(/Pedir un servicio/);
    await expect(t(page, "engagement-item").first()).toContainText("Directamente por ECC");
    await expect(t(page, "case-item").filter({ hasText: "Esperando tu respuesta" })).toHaveCount(1);
    await expect(page.locator("body")).not.toContainText(/coming soon|próximamente/i);
    await gotoReady(page, "/app/servicios/solicitar/");
    await page.getByRole("button", { name: "Enviar solicitud" }).click();
    await expect(page.getByText("Elige un servicio para continuar.")).toBeVisible();
    await page.locator("input[name=service][value=general]").check();
    await page.getByLabel(/Cuéntanos tu caso/).fill("Quiero vender en Francia.");
    await page.getByRole("button", { name: "Enviar solicitud" }).click();
    await expect(page).toHaveURL(/\?nuevo=1$/);
    await expect(t(page, "request-created")).toContainText("Nada empieza hasta que lo confirmemos.");
    await gotoReady(page, "/app/");
    await expect(t(page, "home-service-blocks").getByRole("heading", { name: "Tareas" })).toBeVisible();
  });

  // Matriz de maquetación: sin desbordes, cajas iguales y botones de una línea, en los seis anchos y en los dos idiomas.
  const SHOTS = [390, 1280, 1920];
  for (const lang of ["en", "es"] as const) {
    for (const width of [320, 375, 390, 768, 1024, 1280, 1920]) {
      test(`${lang} a ${width} px: servicios no desborda, las cajas de una fila miden lo mismo y los botones no se parten`, async ({ page, context }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.emulateMedia({ reducedMotion: "reduce" });
        const fixture = { ...data(), cases: [...data().cases!, kase(5, { service_id: "general", title: "Una consulta con un título bastante largo para comprobar cómo se parte en pantallas pequeñas sin desbordar", status: "quoted" })] };
        await setup(context, { svc: fixture }, lang);
        for (const [slug, path] of [
          ["inicio", "/app/"],
          ["servicios", "/app/servicios/"],
          ["solicitar", "/app/servicios/solicitar/"],
          ["conversacion", `/app/servicios/expedientes/${kid(1)}/`],
        ] as const) {
          await gotoReady(page, path);
          const o = await overflowOf(page);
          expect(o.offenders, `${path} @${width}`).toEqual([]);
          expect(o.scrollWidth, `${path} @${width}`).toBeLessThanOrEqual(o.vw);
          // Ningún botón ni enlace con aspecto de botón de estas pantallas se parte en dos líneas.
          const tall = await page.evaluate(() =>
            [...document.querySelectorAll<HTMLElement>("main button, main a[class*='min-h'], main a[class*='rounded-full']")]
              .filter((e) => e.getBoundingClientRect().width > 0 && !e.closest("svg"))
              .filter((e) => e.getBoundingClientRect().height > 64)
              .map((e) => (e.textContent ?? "").trim().slice(0, 40)),
          );
          expect(tall, `botones partidos en ${path} @${width}`).toEqual([]);
          if (SHOTS.includes(width)) await page.screenshot({ path: `docs/screenshots/d9/${slug}-${lang}-${width}.png`, fullPage: true });
        }
        // Inicio: con dos columnas (≥ 1024) las dos cajas miden lo mismo y el enlace del pie queda abajo.
        await gotoReady(page, "/app/");
        const [a, b] = await Promise.all(["#tareas", "#encargos-inicio"].map((sel) => page.locator(sel).evaluate((e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, height: r.height }; })));
        if (width >= 1024) {
          expect(Math.abs(a!.height - b!.height), `Inicio @${width}`).toBeLessThanOrEqual(1);
          const link = await page.locator("#encargos-inicio a[href='/app/servicios/']").evaluate((e) => e.getBoundingClientRect().bottom);
          expect(b!.bottom - link, `enlace al pie @${width}`).toBeLessThanOrEqual(40);
        } else {
          // Una sola columna: cada caja ocupa todo el ancho, no queda ninguna a medias.
          expect(Math.abs(a!.top - b!.top), `apiladas @${width}`).toBeGreaterThan(20);
        }
        // Solicitar: todas las filas del catálogo miden el mismo ancho y el botón de enviar está en la columna del formulario.
        await gotoReady(page, "/app/servicios/solicitar/");
        const widths = await page.getByTestId("service-option").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
        expect(Math.max(...widths) - Math.min(...widths), `filas del catálogo @${width}`).toBeLessThanOrEqual(1);
        const form = await page.getByTestId("request-service-form").evaluate((e) => e.getBoundingClientRect().left);
        const submit = await page.locator("[data-testid=request-service-form] button[type=submit]").evaluate((e) => e.getBoundingClientRect().left);
        expect(Math.abs(form - submit), `botón alineado con la columna @${width}`).toBeLessThanOrEqual(1);
        // Servicios: las solicitudes de una misma fila (en escritorio, una por fila) miden lo mismo que su caja y los botones quedan a la derecha.
        await gotoReady(page, "/app/servicios/");
        const cardRight = await page.locator("#solicitudes").evaluate((e) => e.getBoundingClientRect().right);
        const btnRights = await page.locator("#solicitudes a[href^='/app/servicios/expedientes/']").evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().right)));
        expect(new Set(btnRights).size, `botones de solicitudes alineados @${width}`).toBe(1);
        expect(cardRight - btnRights[0]!, `botones dentro de la caja @${width}`).toBeLessThanOrEqual(48);
      });
    }
  }

  // Accesibilidad: axe sin violaciones en las cuatro pantallas, a 390 y 1280, en los dos idiomas.
  for (const lang of ["en", "es"] as const) {
    for (const width of [390, 1280]) {
      test(`${lang} a ${width} px: axe sin violaciones en Inicio, servicios, solicitar y conversación`, async ({ page, context }) => {
        await page.setViewportSize({ width, height: 900 });
        // Sin transiciones: el botón pulsado conserva el estado hover a medio mezclar (texto gris sobre coral) en el instante del análisis.
        await page.emulateMedia({ reducedMotion: "reduce" });
        const { default: AxeBuilder } = await import("@axe-core/playwright");
        await setup(context, { svc: data() }, lang);
        for (const path of ["/app/", "/app/servicios/", "/app/servicios/solicitar/", `/app/servicios/expedientes/${kid(1)}/`, `/app/servicios/expedientes/${kid(1)}/?nuevo=1`]) {
          await gotoReady(page, path);
          const r = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
          expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), `${path} @${lang}/${width}`).toEqual([]);
        }
        // Con errores de validación a la vista.
        await gotoReady(page, "/app/servicios/solicitar/");
        await page.getByRole("button", { name: lang === "en" ? "Send request" : "Enviar solicitud" }).click();
        const r = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
        expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(" ")} ${n.any[0]?.message ?? ""}`).join(" | ")}`), `solicitar con error @${lang}/${width}`).toEqual([]);
      });
    }
  }
});

// ── D5: Inicio con estado por país, plazos y umbral; Países y registros ──────────────────────────────────────────────────────
test.describe("Inicio y Países y registros (D5)", () => {
  const profile = { markets: ["DE", "FR"], stockMarkets: ["DE"], channels: ["shopify"], crossBorderB2C: "gt10k", products: ["toys"], ownBrand: true, importsLowValue: false, manufacturerOutsideEU: false };
  const withProfile = (role = "owner", extra: Parameters<typeof reset>[0] = {}): Parameters<typeof reset>[0] => ({
    members: [{ role, entity: entityOf({ id: ENTITY_A, country_of_establishment: "SE", vat_number: null, compliance_profile: profile }) }],
    ...extra,
  });
  const reg = (over: Record<string, unknown> = {}) => ({
    id: "11111111-1111-4111-8111-111111111111",
    entity_id: ENTITY_A,
    country: "DE",
    kind: "vat",
    stream: null,
    identifier: "DE123456789",
    status: "granted",
    not_required_reason: null,
    requested_on: "2026-01-10",
    granted_on: "2026-02-01",
    valid_until: null,
    deregistered_on: null,
    managed_by: "client",
    managed_by_name: null,
    representative: "none",
    representative_name: null,
    notes: null,
    engagement_id: null,
    created_at: "2026-12-01T10:00:00Z",
    ...over,
  });
  const ECC_ROW = "22222222-2222-4222-8222-222222222222";
  const YEAR = new Date().getFullYear();
  const sales = [{ year: YEAR, month: 3, destination_country: "FR", net_amount_cents: 912_345, source: "manual" }];
  const table = (page: Page) => page.locator("#registros table:visible");

  test("Inicio con el perfil contestado: estado por país, plazos, umbral OSS, notas de estimación con versiones y enlace a Ventas (D7)", async ({ page, context }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    await setup(context, withProfile("owner", { sales }));
    const csp = watchCsp(page);
    const failed: string[] = [];
    page.on("response", (r) => {
      if (r.status() >= 400 && r.url().startsWith(ORIGIN)) failed.push(`${r.status()} ${r.url()}`);
    });
    const res = await gotoReady(page, "/app/");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toHaveText("Welcome, Acme Co.");
    const cards = page.getByTestId("country-card");
    await expect(cards.filter({ hasText: "Germany" })).toHaveCount(1);
    await expect(cards.filter({ hasText: "France" })).toHaveCount(1);
    await expect(cards.first()).toContainText(/Action needed|Review|Nothing pending|Nothing to track/);
    await expect(cards.filter({ hasText: "Germany" }).getByRole("link", { name: "View Germany" })).toHaveAttribute("href", /\/app\/paises\/DE\/?$/);
    await expect(page.getByTestId("upcoming-card")).toBeVisible();
    await expect(page.getByTestId("threshold-amount")).toContainText("€9,123.45");
    await expect(page.getByTestId("threshold-card").getByRole("meter")).toHaveAttribute("aria-valuenow", "91");
    // Cada bloque con estimación lleva su nota, con las versiones del criterio.
    expect(await page.getByTestId("estimate-note").count()).toBeGreaterThanOrEqual(3);
    await expect(page.getByTestId("estimate-versions").first()).toContainText(/Rules .* · Status .*/);
    await expect(page.getByTestId("estimate-note").first()).toContainText("not tax or legal advice");
    // D7 creó /app/ventas/: el contador de Inicio enlaza a ella (antes de D7 no había enlace) y el menú tiene su pestaña.
    await expect(page.getByTestId("threshold-card").locator('a[href*="/app/ventas"]')).toHaveCount(1);
    const nav = page.getByRole("navigation", { name: "Private area" });
    await expect(nav.getByRole("link", { name: "Countries", exact: true })).toBeVisible();
    expect(csp).toEqual([]);
    expect(failed).toEqual([]);
  });

  test("Inicio con el perfil pero sin ventas: el umbral es un estado neutro («sin datos»), sin «por debajo del umbral», sin porcentaje y con la nota de estimación", async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await setup(context, withProfile("owner"));
    await gotoReady(page, "/app/");
    const card = page.getByTestId("threshold-card");
    await expect(card.getByTestId("threshold-no-data")).toContainText("No sales data yet");
    await expect(card).not.toContainText(/Below the|0% of the threshold|€0\.00 of/);
    await expect(card.getByRole("meter")).toHaveCount(0);
    await expect(card.getByTestId("threshold-message")).toHaveCount(0);
    await expect(card.getByTestId("estimate-note")).toContainText("not tax or legal advice");
    await setup(context, withProfile("owner"), "es");
    await gotoReady(page, "/app/");
    await expect(page.getByTestId("threshold-no-data")).toContainText("Aún no hay datos de ventas");
  });

  // M2 (ronda corta de TEAM-UI): sin ventas, la tarjeta del umbral comparte fila con «Próximos plazos» y es más alta que su contenido. El aviso «sin datos»
  // va centrado en vertical en el espacio libre y la nota de estimación queda al pie, alineada con la de la tarjeta vecina: ningún hueco vertical grande
  // dentro de la tarjeta (entre el encabezado y el aviso, ni entre el aviso y la nota) ni un bloque vacío al pie.
  for (const width of [1024, 1280, 1920]) {
    test(`Inicio sin ventas a ${width}: la tarjeta del umbral no deja huecos verticales grandes (aviso centrado, nota al pie alineada con la vecina)`, async ({ page, context }) => {
      await page.setViewportSize({ width, height: 900 });
      await setup(context, withProfile("owner"));
      await gotoReady(page, "/app/");
      const card = page.getByTestId("threshold-card");
      await expect(card.getByTestId("threshold-no-data")).toBeVisible();
      const m = await page.evaluate(() => {
        const r = (el: Element | null) => (el ? el.getBoundingClientRect() : null);
        const card = document.querySelector('[data-testid="threshold-card"]')!;
        const head = card.firstElementChild!; // encabezado de la tarjeta
        const alert = card.querySelector('[data-testid="threshold-no-data"]');
        // El grupo centrado es todo el contenido del hueco: el aviso y, debajo, el enlace a Ventas (D7) si lo hay; la nota queda fuera, al pie.
        const lastInSlot = card.querySelector('[data-testid="threshold-no-data-slot"]')!.lastElementChild!;
        const note = card.querySelector('[data-testid="estimate-note"]');
        const other = document.querySelector('[data-testid="upcoming-card"] [data-testid="estimate-note"]');
        const c = r(card)!, h = r(head)!, a = r(alert)!, n = r(note)!, o = r(other), l = r(lastInSlot)!;
        const style = getComputedStyle(card);
        return { cardH: c.height, aboveAlert: a.top - h.bottom, belowAlert: n.top - l.bottom, salesLinkBelowAlert: l.top >= a.bottom, hasSalesLink: !!card.querySelector('a[href^="/app/ventas"]'), belowNote: c.bottom - n.bottom - parseFloat(style.borderBottomWidth), noteBottom: n.bottom, otherNoteBottom: o ? o.bottom : null, padding: 24 };
      });
      // Ningún hueco vertical grande: lo que sobra se reparte a partes iguales sobre y bajo el aviso, y cada parte queda por debajo del 26 % de la altura de la tarjeta (el hueco único anterior era del 46 %).
      expect(m.hasSalesLink, "el enlace a Ventas (D7) está en la tarjeta").toBe(true);
      expect(m.salesLinkBelowAlert).toBe(true);
      expect(m.aboveAlert).toBeGreaterThanOrEqual(0);
      expect(m.aboveAlert).toBeLessThan(m.cardH * 0.26); // antes: un solo hueco de ~375 px (46 % de la tarjeta) al pie
      expect(m.belowAlert).toBeLessThan(m.cardH * 0.26);
      expect(Math.abs(m.aboveAlert - 16 - (m.belowAlert - 16))).toBeLessThanOrEqual(2); // 16 px = el `gap-4` entre bloques
      // La nota queda al pie de la tarjeta (solo su relleno inferior) y alineada con la de «Próximos plazos».
      expect(m.belowNote).toBeLessThanOrEqual(m.padding + 2);
      expect(m.otherNoteBottom).not.toBeNull();
      expect(Math.abs(m.noteBottom - m.otherNoteBottom!)).toBeLessThanOrEqual(2);
    });
  }

  test("Inicio sin el perfil contestado: pide completarlo (solo a quien puede) y no inventa estados", async ({ page, context }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    await setup(context);
    await gotoReady(page, "/app/");
    await expect(page.getByText("Tell us where and how you sell")).toBeVisible();
    await expect(page.getByTestId("country-card")).toHaveCount(0);
    await setup(context, { members: [{ role: "viewer", entity: entityOf({ id: ENTITY_A }) }] });
    await gotoReady(page, "/app/");
    await expect(page.getByText("Tell us where and how you sell")).toBeVisible();
    await expect(page.getByRole("link", { name: /^Complete the profile$/ })).toHaveCount(0);
  });

  test("Países y registros vacío: estado vacío honesto con su botón, requisitos con «Add» prerrellenado y sin «próximamente»", async ({ page, context }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    await setup(context, withProfile());
    await gotoReady(page, "/app/paises/");
    await expect(page.locator("h1")).toHaveText("Countries and registrations");
    await expect(page.getByRole("heading", { name: "No registrations yet" })).toBeVisible();
    await expect(page.getByTestId("obligations-card")).toContainText("What your answers point to");
    await expect(page.getByTestId("obligations-card").getByTestId("estimate-note")).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/pr[oó]ximamente|coming soon/i);
    // «Add» en la fila de IVA de Alemania abre el formulario con país y tipo ya elegidos.
    await page.getByTestId("obligations-card").locator("table:visible tr", { hasText: "VAT number" }).filter({ hasText: "Germany" }).getByRole("link", { name: "Add" }).click();
    const form = page.getByTestId("registration-form");
    await expect(form).toBeVisible();
    await expectSelected(form.getByLabel("Country"), "DE");
    await expectSelected(form.getByLabel("Type of registration"), "vat");
  });

  test("alta: valida en el cliente, guarda con el entityId de la empresa activa, vuelve al listado con aviso y la fila sale", async ({ page, context }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    await setup(context, withProfile());
    await gotoReady(page, "/app/paises/");
    await page.getByRole("link", { name: "Add a registration" }).first().click();
    const form = page.getByTestId("registration-form");
    await form.getByRole("button", { name: "Save registration" }).click();
    await expect(errorsOf(page).first()).toBeVisible();
    expect(mock.regWrites).toEqual([]);
    await pickOption(form.getByLabel("Type of registration"), { label: "VAT number" });
    await pickOption(form.getByLabel("Country"), { label: "Germany" });
    await form.getByLabel("Number or identifier").fill("DE987654321");
    await pickOption(form.getByLabel("Status"), { label: "Granted" });
    await form.getByRole("button", { name: "Save registration" }).click();
    await page.waitForURL(/\/app\/paises\/?\?notice=saved/);
    await expect(page.getByTestId("registration-notice")).toContainText("Registration saved.");
    expect(mock.regWrites).toHaveLength(1);
    expect(mock.regWrites[0]!.body).toMatchObject({ entity_id: ENTITY_A, country: "DE", kind: "vat", identifier: "DE987654321", status: "granted", managed_by: "client", representative: "none" });
    expect(Object.keys(mock.regWrites[0]!.body!)).not.toContain("engagement_id");
    await expect(table(page).locator("tbody tr")).toHaveCount(1);
    await expect(table(page)).toContainText("DE987654321");
    await expect(table(page)).toContainText("Germany");
  });

  test("alta duplicada: la base lo rechaza y la pantalla lo explica junto al campo, sin error genérico", async ({ page, context }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    await setup(context, withProfile("owner", { registrations: [reg()] }));
    await gotoReady(page, "/app/paises/?add=1");
    const form = page.getByTestId("registration-form");
    await pickOption(form.getByLabel("Type of registration"), { label: "VAT number" });
    await pickOption(form.getByLabel("Country"), { label: "Germany" });
    await pickOption(form.getByLabel("Status"), { label: "Planned" });
    await form.getByRole("button", { name: "Save registration" }).click();
    await expect(page.getByText("You already have this registration for that country")).toBeVisible();
    await expect(alertOf(page).filter({ hasText: "Something went wrong" })).toHaveCount(0);
    expect(mock.regWrites).toEqual([]);
  });

  test("editar: el formulario viene relleno y guarda solo la fila de esa empresa", async ({ page, context }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    await setup(context, withProfile("member", { registrations: [reg()] }));
    await gotoReady(page, "/app/paises/");
    await table(page).getByRole("link", { name: /Edit Germany: VAT number/ }).click();
    const form = page.getByTestId("registration-form");
    await expect(form.getByLabel("Number or identifier")).toHaveValue("DE123456789");
    await expectSelected(form.getByLabel("Country"), "DE");
    await form.getByLabel("Number or identifier").fill("DE111222333");
    await form.getByRole("button", { name: "Save registration" }).click();
    await page.waitForURL(/notice=saved/);
    expect(mock.regWrites).toHaveLength(1);
    expect(mock.regWrites[0]).toMatchObject({ op: "update", id: "11111111-1111-4111-8111-111111111111", body: { identifier: "DE111222333" } });
    await expect(table(page)).toContainText("DE111222333");
  });

  test("borrar: confirmación en dos pasos; «Keep it» no borra y «Yes, delete» sí", async ({ page, context }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    await setup(context, withProfile("admin", { registrations: [reg()] }));
    await gotoReady(page, "/app/paises/");
    await table(page).getByRole("button", { name: /Delete Germany: VAT number/ }).click();
    await expect(page.getByText("Delete this registration?")).toBeVisible();
    await page.getByRole("button", { name: "Keep it" }).click();
    expect(mock.regWrites).toEqual([]);
    await expect(table(page).locator("tbody tr")).toHaveCount(1);
    await table(page).getByRole("button", { name: /Delete Germany: VAT number/ }).click();
    await page.getByRole("button", { name: "Yes, delete" }).click();
    await page.waitForURL(/notice=removed/);
    expect(mock.regWrites).toEqual([{ op: "delete", id: "11111111-1111-4111-8111-111111111111" }]);
    await expect(page.getByTestId("registration-notice")).toContainText("Registration deleted.");
    await expect(page.getByRole("heading", { name: "No registrations yet" })).toBeVisible();
  });

  test("un registro que lleva ECC sale con candado y sin editar ni borrar; forzar la edición por la dirección no abre el formulario", async ({ page, context }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    await setup(context, withProfile("owner", { registrations: [reg(), reg({ id: ECC_ROW, country: "FR", kind: "vat", managed_by: "ecc", representative: "ecc", identifier: "FR99" })] }));
    await gotoReady(page, "/app/paises/");
    await expect(table(page).locator("tbody tr")).toHaveCount(2);
    await expect(table(page).getByTestId("locked-row")).toHaveCount(1);
    await expect(table(page).getByTestId("locked-row")).toContainText("Handled by ECC");
    await expect(table(page).getByRole("link", { name: /Edit France/ })).toHaveCount(0);
    await expect(table(page).getByRole("button", { name: /Delete France/ })).toHaveCount(0);
    await expect(table(page).getByRole("link", { name: /Edit Germany/ })).toHaveCount(1);
    await gotoReady(page, `/app/paises/?edit=${ECC_ROW}`);
    await expect(page.getByTestId("registration-form")).toHaveCount(0);
  });

  test("un visor ve los registros en solo lectura: ni botón de alta, ni acciones, ni formulario aunque se fuerce la dirección", async ({ page, context }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    await setup(context, withProfile("viewer", { registrations: [reg()] }));
    await gotoReady(page, "/app/paises/?add=1");
    await expect(page.getByText("You can view this company's registrations but not change them")).toBeVisible();
    await expect(page.getByRole("link", { name: "Add a registration" })).toHaveCount(0);
    await expect(page.getByTestId("registration-form")).toHaveCount(0);
    await expect(table(page).first()).toContainText("DE123456789");
    await expect(page.getByRole("columnheader", { name: "Actions" })).toHaveCount(0);
    await expect(page.getByTestId("obligations-card").getByRole("link", { name: "Add" })).toHaveCount(0);
  });

  test("filtro por país: deja solo las filas de ese país y se puede quitar", async ({ page, context }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    await setup(context, withProfile("owner", { registrations: [reg(), reg({ id: "33333333-3333-4333-8333-333333333333", country: "FR", identifier: "FR12345" })] }));
    await gotoReady(page, "/app/paises/");
    await expect(page.locator("#registros table:visible tbody tr")).toHaveCount(2);
    await pickOption(page.getByTestId("country-filter").getByLabel("Country"), "FR");
    await page.getByTestId("country-filter").getByRole("button", { name: "Filter" }).click();
    await page.waitForURL(/filter=FR/);
    await expect(page.locator("#registros table:visible tbody tr")).toHaveCount(1);
    await expect(page.locator("#registros table:visible")).toContainText("FR12345");
    await page.getByRole("link", { name: "Clear filter" }).click();
    await expect(page.locator("#registros table:visible tbody tr")).toHaveCount(2);
  });

  test("selector de país abierto a 390 y 1280 px: el menú cabe en la ventana, no desborda y el filtro sigue siendo un GET", async ({ page, context }) => {
    await setup(context, withProfile("owner", { registrations: [reg(), reg({ id: "33333333-3333-4333-8333-333333333333", country: "FR", identifier: "FR12345" })] }));
    for (const [name, width, height] of [["390", 390, 844], ["1280", 1280, 900]] as const) {
      await page.setViewportSize({ width, height });
      await gotoReady(page, "/app/paises/");
      const trigger = page.getByTestId("country-filter").getByLabel("Country");
      await openSelect(trigger);
      await expectMenuFits(trigger);
      await expect(page.getByRole("option")).toHaveCount(3);
      await page.waitForTimeout(300); // que termine la animación de apertura antes de la captura
      await page.screenshot({ path: `docs/screenshots/selects/paises-${name}.png` });
      await page.keyboard.press("Escape");
      await expect(trigger).toBeFocused();
    }
    // El valor viaja en el campo oculto con el nombre de siempre.
    await expect(page.getByTestId("country-filter").locator('input[type=hidden][name=filter]')).toHaveValue("");
    await pickOption(page.getByTestId("country-filter").getByLabel("Country"), "FR");
    await expect(page.getByTestId("country-filter").locator('input[type=hidden][name=filter]')).toHaveValue("FR");
  });

  test("detalle de país: estado con motivos, registros del país y plazos; un país que no existe da 404 dentro del marco", async ({ page, context }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    await setup(context, withProfile("owner", { registrations: [reg()] }));
    const res = await gotoReady(page, "/app/paises/DE/");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toHaveText("Germany");
    await expect(page.getByTestId("country-status")).toContainText(/Action needed|Review|Nothing pending/);
    await expect(page.getByTestId("country-status").getByTestId("estimate-note")).toBeVisible();
    await expect(page.locator("#registros table:visible")).toContainText("DE123456789");
    await page.getByRole("link", { name: "All countries" }).first().click();
    await expect(page.locator("h1")).toHaveText("Countries and registrations");
    const nope = await page.goto("/app/paises/ZZ/");
    expect(nope?.status()).toBe(404);
    await expect(page.getByRole("navigation", { name: "Private area" })).toBeVisible();
  });

  test("sin sesión, las pantallas de países redirigen a /acceso/ con el destino", async ({ request }) => {
    for (const path of ["/app/paises/", "/app/paises/DE/"]) {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status(), path).toBe(307);
      expect(new URL(res.headers().location!, ORIGIN).searchParams.get("next")).toBe(path);
    }
  });

  test("español: Inicio y Países y registros con sus textos y sin mezclar idiomas", async ({ page, context }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    await setup(context, withProfile("owner", { registrations: [reg()], sales }), "es");
    await gotoReady(page, "/app/");
    await expect(page.getByTestId("threshold-amount")).toContainText("9.123,45");
    await expect(page.getByTestId("estimate-note").first()).toContainText("No es asesoramiento fiscal ni jurídico");
    await gotoReady(page, "/app/paises/");
    await expect(page.locator("h1")).toHaveText("Países y registros");
    await expect(page.getByRole("link", { name: "Añadir un registro" }).first()).toBeVisible();
    await expect(page.locator("main")).not.toContainText("Add a registration");
  });

  const manyRegs = (n: number) =>
    ["DE", "FR", "IT", "NL", "BE", "AT", "PL", "PT", "IE", "SE", "DK", "FI", "CZ", "HU"].slice(0, n).map((country, i) =>
      reg({ id: `${String(i + 1).padStart(8, "0")}-5555-4555-8555-555555555555`, country, identifier: `${country}${100000 + i}` }),
    );

  test("la tabla de registros no tiene desplazamiento interno vertical (la página es la que se desplaza) ni oculta filas, en tabla y en tarjetas", async ({ page, context }) => {
    await setup(context, withProfile("owner", { registrations: manyRegs(10) }));
    for (const width of [1280, 1536, 1600, 1920]) {
      await page.setViewportSize({ width, height: 700 });
      await gotoReady(page, "/app/paises/");
      const region = page.locator("#registros [role=region]:visible");
      if (width >= 1536) {
        await expect(region).toHaveCount(1);
        const m = await region.evaluate((e) => ({ scroll: e.scrollHeight, client: e.clientHeight, overflowY: getComputedStyle(e).overflowY, maxHeight: getComputedStyle(e).maxHeight }));
        expect(m.maxHeight, `max-height @${width}`).toBe("none");
        expect(m.scroll, `scrollHeight @${width}`).toBeLessThanOrEqual(m.client + 1);
        await expect(page.locator("#registros table:visible tbody tr")).toHaveCount(10);
      } else {
        await expect(region).toHaveCount(0);
        await expect(page.locator("#registros ul[aria-label]:visible > li")).toHaveCount(10);
      }
    }
  });

  test("más de diez registros se paginan en el servidor: 10 por página, «Next» y «Previous» conservan el filtro y una página fuera de rango se corrige", async ({ page, context }) => {
    await page.setViewportSize({ width: 1600, height: 900 });
    await setup(context, withProfile("owner", { registrations: manyRegs(12) }));
    await gotoReady(page, "/app/paises/");
    await expect(page.locator("#registros table:visible tbody tr")).toHaveCount(10);
    const pager = page.getByTestId("registrations-pagination");
    await expect(pager).toContainText("1 to 10 of 12");
    await page.screenshot({ path: "docs/screenshots/d5/paginacion-en-1600.png", fullPage: true });
    await expect(pager.getByRole("link", { name: "Previous" })).toHaveCount(0);
    await pager.getByRole("link", { name: "Next" }).click();
    await page.waitForURL(/p=2/);
    await expect(page.locator("#registros table:visible tbody tr")).toHaveCount(2);
    await expect(page.getByTestId("registrations-pagination")).toContainText("11 to 12 of 12");
    await expect(page.getByTestId("registrations-pagination").getByRole("link", { name: "Next" })).toHaveCount(0);
    await page.getByTestId("registrations-pagination").getByRole("link", { name: "Previous" }).click();
    await expect(page.locator("#registros table:visible tbody tr")).toHaveCount(10);
    await gotoReady(page, "/app/paises/?p=99");
    await expect(page.getByTestId("registrations-pagination")).toContainText("11 to 12 of 12");
    await gotoReady(page, "/app/paises/?p=abc");
    await expect(page.getByTestId("registrations-pagination")).toContainText("1 to 10 of 12");
  });

  test("paginación con 12 registros a 320 px: las tarjetas y los enlaces Previous y Next caben, sin desbordar (captura)", async ({ page, context }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await setup(context, withProfile("owner", { registrations: manyRegs(12) }));
    await gotoReady(page, "/app/paises/?p=2");
    const pager = page.getByTestId("registrations-pagination");
    await expect(pager).toContainText("11 to 12 of 12");
    await expect(pager.getByRole("link", { name: "Previous" })).toBeVisible();
    const o = await overflowOf(page);
    expect(o.offenders).toEqual([]);
    expect(o.scrollWidth).toBeLessThanOrEqual(o.vw);
    await pager.scrollIntoViewIfNeeded();
    await page.screenshot({ path: "docs/screenshots/d5/paginacion-en-320.png", fullPage: true });
  });

  test("con el formulario abierto la acción principal es «Guardar»: «Add a registration» de la cabecera pasa a secundaria", async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await setup(context, withProfile("owner", { registrations: [reg()] }));
    await gotoReady(page, "/app/paises/");
    const primary = (p: Page) => p.locator("main a.bg-coral-500, main button.bg-coral-500");
    await expect(primary(page)).toHaveCount(1);
    await expect(primary(page)).toHaveText("Add a registration");
    await gotoReady(page, "/app/paises/?add=1#registro");
    await expect(page.getByRole("link", { name: "Add a registration" }).first()).not.toHaveClass(/bg-coral-500/);
    await expect(primary(page)).toHaveCount(1);
    await expect(primary(page)).toHaveText("Save registration");
  });

  test("etiquetas del menú sin recortar: «Countries» y «Países y registros» se leen enteras en la barra lateral y en el botón del menú móvil", async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await setup(context, withProfile());
    await gotoReady(page, "/app/paises/");
    const clipped = () => page.locator("nav[aria-label] a span.min-w-0").evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
    expect(await clipped()).toEqual([]);
    await setup(context, withProfile(), "es");
    await gotoReady(page, "/app/paises/");
    expect(await clipped()).toEqual([]);
    await expect(page.getByRole("navigation", { name: "Área privada" }).getByRole("link", { name: "Países y registros" })).toBeVisible();
    await page.setViewportSize({ width: 768, height: 900 });
    const pill = page.getByTestId("mobile-menu-button").locator("span").last();
    await expect(pill).toHaveText("Países y registros");
    expect(await pill.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
  });

  test("borrar en dos pasos: el estado de confirmación cabe en 320 y en 1600 px (capturas)", async ({ page, context }) => {
    await setup(context, withProfile("owner", { registrations: [reg()] }));
    for (const width of [320, 1600]) {
      await page.setViewportSize({ width, height: 900 });
      await gotoReady(page, "/app/paises/");
      await page.locator("#registros button:visible", { hasText: "Delete" }).first().click();
      await expect(page.getByText("Delete this registration?")).toBeVisible();
      const o = await overflowOf(page);
      expect(o.offenders, `@${width}`).toEqual([]);
      expect(o.scrollWidth).toBeLessThanOrEqual(o.vw);
      await page.screenshot({ path: `test-results/d5-shots/borrar-confirmacion-en-${width}.png`, fullPage: true });
      await page.screenshot({ path: `docs/screenshots/d5/borrar-confirmacion-en-${width}.png`, fullPage: true });
    }
  });

  for (const width of [390, 1280, 1600]) {
    test(`axe (${width} px): Inicio, Países y registros (con formulario y con error), detalle, en inglés y español`, async ({ page, context }) => {
      test.setTimeout(120_000);
      const { default: AxeBuilder } = await import("@axe-core/playwright");
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      for (const lang of ["en", "es"] as const) {
        await setup(context, withProfile("owner", { registrations: [reg(), reg({ id: ECC_ROW, country: "FR", managed_by: "ecc", representative: "ecc" })], sales }), lang);
        for (const path of ["/app/", "/app/paises/", "/app/paises/?add=1#registro", "/app/paises/DE/"]) {
          await gotoReady(page, path);
          if (path.includes("add=1")) {
            await page.getByTestId("registration-form").locator('button[type="submit"]').click();
            await expect(errorsOf(page).first()).toBeVisible();
          }
          const r = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
          expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), `${lang} ${path} @${width}`).toEqual([]);
        }
      }
    });
  }

  for (const lang of ["en", "es"] as const) {
    for (const width of [320, 375, 768, 1024, 1280, 1600, 1920]) {
      test(`${lang} a ${width} px: Inicio y Países y registros no desbordan, las tarjetas de una fila miden lo mismo y los botones no parten el texto (capturas en docs/screenshots/d5)`, async ({ page, context }) => {
        await page.setViewportSize({ width, height: 900 });
        const LONG_NAME = "Distribuidora Internacional de Productos Electrónicos y Accesorios del Hogar Sociedad Limitada";
        await setup(
          context,
          withProfile("owner", {
            registrations: [
              reg({ managed_by: "third_party", managed_by_name: LONG_NAME, representative: "third_party", representative_name: LONG_NAME }),
              reg({ id: ECC_ROW, country: "FR", managed_by: "ecc", representative: "ecc", identifier: "FR12345678901" }),
              reg({ id: "44444444-4444-4444-8444-444444444444", country: "DE", kind: "epr", stream: "packaging", status: "not_required", identifier: null, not_required_reason: "Only sell digital goods through a reseller that is the producer of record for packaging" }),
            ],
            sales,
          }),
          lang,
        );
        for (const [slug, path] of [["inicio", "/app/"], ["paises", "/app/paises/"], ["alta", "/app/paises/?add=1#registro"], ["detalle", "/app/paises/DE/"]] as const) {
          await gotoReady(page, path);
          // Todas las capturas para la revisión visual (carpeta ignorada por git) y un subconjunto versionado.
          await page.screenshot({ path: `test-results/d5-shots/${slug}-${lang}-${width}.png`, fullPage: true });
          if ([320, 768, 1280, 1600, 1920].includes(width) && (lang === "en" || width === 1280)) await page.screenshot({ path: `docs/screenshots/d5/${slug}-${lang}-${width}.png`, fullPage: true });
          const o = await overflowOf(page);
          expect(o.offenders, `${path} @${width}`).toEqual([]);
          expect(o.scrollWidth, `${path} @${width}`).toBeLessThanOrEqual(o.vw);
          // Una tabla visible no se desplaza ni de lado ni en vertical dentro de su región: cabe entera (si no, serían tarjetas).
          const inner = await page.locator("[role=region]:visible").evaluateAll((els) => els.filter((e) => e.querySelector("table") && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1)).map((e) => `${e.scrollWidth}x${e.scrollHeight} > ${e.clientWidth}x${e.clientHeight}`));
          expect(inner, `desplazamiento interno de tabla ${path} @${width}`).toEqual([]);
          // Ningún botón ni enlace con aspecto de botón parte su texto en dos líneas.
          const wrapped = await page.evaluate(() =>
            [...document.querySelectorAll<HTMLElement>("main a.rounded-pill, main button.rounded-pill")]
              .filter((b) => b.getBoundingClientRect().height > 0)
              .filter((b) => {
                // El texto parte línea si sus fragmentos están a alturas distintas (los iconos no cuentan).
                const walker = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
                const tops = new Set<number>();
                for (let n = walker.nextNode(); n; n = walker.nextNode()) {
                  const range = document.createRange();
                  range.selectNodeContents(n);
                  for (const r of range.getClientRects()) if (r.width > 0) tops.add(Math.round(r.top / 6));
                }
                return tops.size > 1;
              })
              .map((b) => b.textContent?.trim().slice(0, 40)),
          );
          expect(wrapped, `botones con texto partido en ${path} @${width}`).toEqual([]);
          if (slug === "inicio") {
            const cards = await page.getByTestId("country-card").evaluateAll((els) => els.map((e) => ({ top: Math.round(e.getBoundingClientRect().top), height: e.getBoundingClientRect().height, bottom: e.getBoundingClientRect().bottom, button: (e.querySelector("a:last-of-type") as HTMLElement | null)?.getBoundingClientRect().bottom ?? 0 })));
            const rows = new Map<number, typeof cards>();
            for (const c of cards) rows.set(c.top, [...(rows.get(c.top) ?? []), c]);
            for (const row of rows.values()) {
              if (row.length < 2) continue;
              expect(Math.max(...row.map((c) => c.height)) - Math.min(...row.map((c) => c.height)), `alturas @${width}`).toBeLessThanOrEqual(1);
              expect(Math.max(...row.map((c) => c.bottom - c.button)) - Math.min(...row.map((c) => c.bottom - c.button)), `botones alineados @${width}`).toBeLessThanOrEqual(2);
            }
          }
        }
      });
    }
  }
});

test.describe("plan Empresa: vista de grupo y gestor de cuenta (D-081)", () => {
  // El servidor de E2E se compila sin cobro (BILLING_ENABLED apagado): los derechos están abiertos y nadie cuenta como Empresa con
  // cobro activo. Por eso aquí se prueba lo que no depende del plan: el menú por número de empresas propias, la pantalla de grupo y
  // que el gestor de cuenta NO aparece fuera del plan Empresa. La oferta de plan y el gestor asignado se prueban en la unidad y en PGlite.
  test("sin sesión: /app/grupo/ no se sirve a un anónimo", async ({ request }) => {
    const res = await request.get("/app/grupo/", { maxRedirects: 0 });
    expect(res.status()).toBe(307);
    expect(new URL(res.headers().location!, ORIGIN).pathname).toBe("/acceso/");
  });

  test("con una sola empresa propia no hay entrada «Group overview» en el menú; el gestor de cuenta no aparece fuera del plan Empresa", async ({ page, context }) => {
    await setup(context, { members: [{ role: "owner", entity: entityOf({ id: ENTITY_A }) }] });
    await gotoReady(page, "/app/servicios/");
    await expect(page.getByRole("link", { name: "Group overview", exact: true })).toHaveCount(0);
    await expect(page.getByTestId("account-manager")).toHaveCount(0);
    await expect(page.getByTestId("account-manager-pending")).toHaveCount(0);
    await gotoReady(page, "/app/");
    await expect(page.getByTestId("account-manager")).toHaveCount(0);
  });

  test("con dos empresas propias: la entrada del menú, una tarjeta por empresa con un solo botón y sin desbordes de 320 a 1920 px", async ({ page, context }) => {
    const profile = { markets: ["DE", "FR"], stockMarkets: ["DE"], channels: ["shopify"], crossBorderB2C: "gt10k", products: ["toys"], ownBrand: true, importsLowValue: false, manufacturerOutsideEU: false };
    await setup(context, { members: [{ role: "owner", entity: entityOf({ id: ENTITY_A, legal_name: "Alpha Commerce Ltd", compliance_profile: profile }) }, { role: "owner", entity: entityOf({ id: ENTITY_B, legal_name: "Beta Trading GmbH", created_at: "2026-12-02T10:00:00Z" }) }] });
    await gotoReady(page, "/app/grupo/");
    await expect(page.getByRole("heading", { level: 1, name: "Group overview" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Group overview", exact: true })).toHaveAttribute("aria-current", "page");
    const cards = page.getByTestId("group-company");
    await expect(cards).toHaveCount(2);
    await expect(cards.nth(0)).toContainText("Alpha Commerce Ltd");
    await expect(cards.nth(1)).toContainText("Beta Trading GmbH");
    // La empresa con perfil enseña países, umbral y el aviso de estimación; la que no lo tiene pide completarlo en vez de inventar un estado.
    await expect(cards.nth(0).getByTestId("group-countries")).toContainText("Germany");
    await expect(cards.nth(0).getByTestId("group-countries")).toContainText("France");
    await expect(cards.nth(0).getByTestId("group-threshold")).toBeVisible();
    await expect(cards.nth(1)).toContainText("Complete this company");
    for (const c of [cards.nth(0), cards.nth(1)]) await expect(c.getByRole("button", { name: /Open company/ })).toHaveCount(1);
    await expect(page.locator("body")).not.toContainText(/coming soon|próximamente/i);
    for (const width of [320, 768, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const o = await page.evaluate(() => ({ vw: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }));
      expect(o.scrollWidth, `@${width}`).toBeLessThanOrEqual(o.vw);
      if (width === 320 || width === 1280) await page.screenshot({ path: `test-results/empresa-screens/grupo-${width}.png`, fullPage: true });
    }
  });

  test("«Abrir empresa» cambia la empresa activa a la elegida", async ({ page, context }) => {
    await setup(context, { members: [{ role: "owner", entity: entityOf({ id: ENTITY_A, legal_name: "Alpha Commerce Ltd" }) }, { role: "owner", entity: entityOf({ id: ENTITY_B, legal_name: "Beta Trading GmbH", created_at: "2026-12-02T10:00:00Z" }) }] });
    await gotoReady(page, "/app/grupo/");
    await page.getByTestId("group-company").nth(1).getByRole("button", { name: /Open company/ }).click();
    await expect(page).toHaveURL(/\/app\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Beta Trading GmbH");
  });
});
