import type { PlanId } from "./plans";

/**
 * Límites y funciones por plan (D-063, docs/APP-DESIGN.md §3.1–3.4). Módulo PURO (sin E/S ni Next): lo usan el servidor
 * (src/server/billing), `/planes/`, las pruebas y la prueba de paridad con SQL (tests/unit/billing-migration.test.ts).
 *
 * Contratos que viven también en la base de datos y deben coincidir:
 *  - `PLAN_LIMITS` ↔ `app_private.plan_default_limits` (migración 20261204100000_billing.sql).
 *  - `LIMIT_KEYS` ↔ `app_private.valid_plan_limits` y las claves que consulta `app_private.plan_limit`.
 *  - `resolveEntitlements` ↔ `app_private.account_entitlement` y `account_limits`.
 *  - `FEATURE_MIN_PLAN` ↔ `app_private.feature_min_plan` y `planAllows` ↔ `app_private.plan_allows` (migración
 *    20261207120000_app_entitlements.sql, D3); `DB_FEATURE_GATES` = funciones que la base hace cumplir con disparadores.
 * El PRECIO no está aquí: es `src/content/plans.ts`, y Stripe cobra lo que dice su Price.
 */
export const PLAN_ORDER: readonly PlanId[] = ["free", "control", "empresa"];

export interface PlanLimits {
  /** null = sin límite (los topes duros de abuso de la base de datos siguen vigentes). */
  entities: number | null;
  seats: number | null;
  storageMb: number;
  importsPerMonth: number;
  apiPrivate: boolean;
}

export const LIMIT_KEYS = ["entities", "seats", "storageMb", "importsPerMonth", "apiPrivate"] as const;
export type LimitKey = (typeof LIMIT_KEYS)[number];
/** Claves numéricas que consultan los disparadores (`app_private.plan_limit`). */
export const NUMERIC_LIMIT_KEYS = ["entities", "seats", "storageMb", "importsPerMonth"] as const;

export const PLAN_LIMITS: Readonly<Record<PlanId, Readonly<PlanLimits>>> = {
  free: { entities: 1, seats: 1, storageMb: 100, importsPerMonth: 0, apiPrivate: false },
  control: { entities: 2, seats: 3, storageMb: 2048, importsPerMonth: 20, apiPrivate: false },
  empresa: { entities: null, seats: null, storageMb: 10240, importsPerMonth: 200, apiPrivate: true },
};

/** Con el cobro apagado todo está abierto: los límites del plan más alto. */
export const OPEN_LIMITS: Readonly<PlanLimits> = PLAN_LIMITS.empresa;

/** Funciones del área privada y plan mínimo que las incluye (§3.2). Las empresas y los usuarios son límites, no funciones. */
export type FeatureId =
  | "diagnostico" | "registros" | "calendario" | "oss_manual" | "documentos"
  | "ficha_exportable" | "csv_generico" | "avisos_correo"
  | "csv_marketplaces" | "estimacion_iva" | "epr" | "productos"
  | "api_privada" | "grupo" | "vigilancia_vies";

export const FEATURE_MIN_PLAN: Readonly<Record<FeatureId, PlanId>> = {
  diagnostico: "free",
  registros: "free",
  calendario: "free",
  oss_manual: "free",
  documentos: "free",
  ficha_exportable: "control",
  csv_generico: "control",
  avisos_correo: "control",
  csv_marketplaces: "control",
  estimacion_iva: "control",
  epr: "control",
  productos: "control",
  // Vigilancia VIES (D-093): decisión del propietario si pasa a otro plan; hay que cambiarlo aquí Y en `app_private.feature_min_plan` (la prueba de paridad lo ata).
  vigilancia_vies: "control",
  api_privada: "empresa",
  grupo: "empresa",
};

/**
 * Funciones de pago que la BASE DE DATOS hace cumplir al dar de alta filas (D3: `app_private.plan_feature_guard` y
 * `sales_imports_plan_guard`, solo con `enforce_limits`): `epr_quantities` → epr, `products` → productos,
 * `deadline_alert_prefs` → avisos_correo, `sales_imports` → csv_generico o csv_marketplaces según el origen. Las demás
 * funciones no dan de alta filas propias (pantallas, informes, cálculos) y se controlan en el servidor con `featureAccess`.
 * Fallan con `plan_limit:<función>`.
 */
export const DB_FEATURE_GATES = ["epr", "productos", "avisos_correo", "csv_generico", "csv_marketplaces"] as const satisfies readonly FeatureId[];

/** Claves que pueden llegar en un error `plan_limit:<clave>` de la base: los cuatro límites numéricos y las funciones vigiladas. */
export const PLAN_LIMIT_ERROR_KEYS = [...NUMERIC_LIMIT_KEYS, ...DB_FEATURE_GATES] as const;
export type PlanLimitErrorKey = (typeof PLAN_LIMIT_ERROR_KEYS)[number];

/** Clave de un error `plan_limit:<clave>` (solo las conocidas; cualquier otra cosa, null). */
export function planLimitKey(error: { message?: string } | null | undefined): PlanLimitErrorKey | null {
  const m = /plan_limit:([A-Za-z_]+)/.exec(error?.message ?? "");
  return m && (PLAN_LIMIT_ERROR_KEYS as readonly string[]).includes(m[1]) ? (m[1] as PlanLimitErrorKey) : null;
}

const rank = (p: PlanId) => PLAN_ORDER.indexOf(p);
export const isPlanId = (v: unknown): v is PlanId => typeof v === "string" && (PLAN_ORDER as readonly string[]).includes(v);

/** ¿Este plan incluye la función? Con `enforced` falso (cobro apagado) siempre sí. */
export function planAllows(plan: PlanId, feature: FeatureId, enforced = true): boolean {
  return !enforced || rank(plan) >= rank(FEATURE_MIN_PLAN[feature]);
}

/**
 * ¿La cuenta está de verdad en el plan Empresa? Cuenta el que sale de una suscripción al corriente (incluida la de prueba) o de una
 * excepción vigente del personal (`source` `subscription` o `override`), con independencia de `enforce_limits`: apagar los límites en la base
 * no quita un plan contratado. NO cuentan los derechos abiertos con el cobro apagado (`source: "open"`, plan Empresa para todos) ni Control
 * por encargo. El gestor de cuenta y la vista de grupo son de quien tiene Empresa, no de quien lo ve abierto.
 */
export function onEmpresaPlan(ent: { plan: PlanId; source: EntitlementSource }): boolean {
  return ent.plan === "empresa" && (ent.source === "subscription" || ent.source === "override");
}

/** ¿Este límite numérico se ha alcanzado? `null` = sin límite. */
export function limitReached(limit: number | null, used: number): boolean {
  return limit !== null && used >= limit;
}

export type PartialLimits = Partial<PlanLimits>;

/** Lee un JSON de límites parciales de la base de datos; claves o tipos desconocidos se descartan (se cae a los valores por defecto). */
export function parseLimits(raw: unknown): PartialLimits {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const o = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  const num = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 10_000_000;
  for (const k of ["entities", "seats"] as const) if (k in o && (o[k] === null || num(o[k]))) out[k] = o[k];
  for (const k of ["storageMb", "importsPerMonth"] as const) if (k in o && num(o[k])) out[k] = o[k];
  if (typeof o.apiPrivate === "boolean") out.apiPrivate = o.apiPrivate;
  return out as PartialLimits;
}

export const mergeLimits = (base: PlanLimits, over: PartialLimits | null | undefined): PlanLimits => ({ ...base, ...(over ?? {}) });

/** `open` marca los derechos con el cobro apagado (`OPEN_ENTITLEMENTS`): nunca salen de la base de datos ni significan un plan contratado. */
export type EntitlementSource = "subscription" | "override" | "engagement" | "free" | "open";

export interface Entitlements {
  plan: PlanId;
  source: EntitlementSource;
  limits: PlanLimits;
  /** ¿La base de datos aplica los límites (billing_config.enforce_limits)? */
  enforced: boolean;
  /** Alcances de encargos activos y vigentes (solo en derechos de una entidad). Habilitan las funciones de servicio. */
  scopes: readonly string[];
}

export interface EntitlementInput {
  subscription: { plan: string; status: string } | null;
  override: { plan_override: string | null; limits?: unknown; expires_at: string | null } | null;
  /** Encargo activo con la app incluida y vigente hoy (Madrid): `app_private.account_has_app_engagement`. */
  engagementActive: boolean;
  /** Límites parciales de `plan_config` por plan. */
  planConfig?: Partial<Record<PlanId, unknown>>;
  now?: Date;
}

/**
 * Plan efectivo y límites: el mayor entre la suscripción al corriente (active o trialing), la excepción vigente y Control por
 * encargo activo con la app incluida (D-065). Empate: suscripción, excepción, encargo. Función pura; espejo de
 * `app_private.account_entitlement` + `account_limits`.
 */
export function resolveEntitlements(input: EntitlementInput): Omit<Entitlements, "enforced" | "scopes"> {
  const now = input.now ?? new Date();
  const sub = input.subscription;
  const subPlan: PlanId = sub && (sub.status === "active" || sub.status === "trialing") && isPlanId(sub.plan) ? sub.plan : "free";
  const o = input.override;
  const live = o && !(o.expires_at && new Date(o.expires_at).getTime() <= now.getTime()) ? o : null;
  const granted = live && isPlanId(live.plan_override) ? live.plan_override : null;

  let plan: PlanId = subPlan;
  let source: EntitlementSource = subPlan !== "free" ? "subscription" : "free";
  if (granted && rank(granted) > rank(plan)) {
    plan = granted;
    source = "override";
  }
  if (input.engagementActive && rank("control") > rank(plan)) {
    plan = "control";
    source = "engagement";
  }
  const limits = mergeLimits(mergeLimits(PLAN_LIMITS[plan], parseLimits(input.planConfig?.[plan])), live ? parseLimits(live.limits) : null);
  return { plan, source, limits };
}

/** Derechos con el cobro apagado: todo abierto. */
export const OPEN_ENTITLEMENTS: Readonly<Entitlements> = { plan: "empresa", source: "open", limits: OPEN_LIMITS, enforced: false, scopes: [] };

/** Derechos si no se pueden leer: Gratis (falla cerrado respecto a lo de pago). */
export const FREE_ENTITLEMENTS: Readonly<Entitlements> = { plan: "free", source: "free", limits: PLAN_LIMITS.free, enforced: true, scopes: [] };

/** Interpreta la respuesta de `my_entitlements` / `entity_entitlements`; cualquier forma inesperada = Gratis. */
export function parseEntitlements(raw: unknown): Entitlements {
  if (!raw || typeof raw !== "object") return { ...FREE_ENTITLEMENTS };
  const r = raw as Record<string, unknown>;
  if (!isPlanId(r.plan)) return { ...FREE_ENTITLEMENTS };
  const source: EntitlementSource = r.source === "subscription" || r.source === "override" || r.source === "engagement" ? r.source : "free";
  const scopes = Array.isArray(r.scopes) ? r.scopes.filter((s): s is string => typeof s === "string" && /^[a-z0-9-]{1,40}$/.test(s)) : [];
  return { plan: r.plan, source, limits: mergeLimits(PLAN_LIMITS[r.plan], parseLimits(r.limits)), enforced: r.enforced === true, scopes };
}

/** Mensajes de los errores `plan_limit:<clave>` que lanzan los disparadores (docs/APP-DESIGN.md §2.7 y D3). */
const PLAN_LIMIT_MESSAGES: Readonly<Record<PlanLimitErrorKey, { es: string; en: string }>> = {
  entities: { es: "Has llegado al número de empresas que incluye tu plan. Para añadir más, consulta los planes.", en: "You have reached the number of companies your plan includes. To add more, see the plans." },
  seats: { es: "Has llegado al número de usuarios que incluye tu plan. Para invitar a más personas, consulta los planes.", en: "You have reached the number of users your plan includes. To invite more people, see the plans." },
  storageMb: { es: "Has llegado al almacenamiento de tu plan. Borra documentos o cambia de plan.", en: "You have reached your plan's storage. Delete documents or change plan." },
  importsPerMonth: {
    es: "Has llegado al límite de importaciones de este mes en tu plan. Se renueva el mes que viene o al cambiar de plan.",
    en: "You have reached this month's import limit for your plan. It renews next month or when you change plan.",
  },
  epr: { es: "El control EPR está incluido en el plan Control. Cambia de plan para añadir cantidades.", en: "EPR tracking is part of the Control plan. Upgrade to add quantities." },
  productos: { es: "Las fichas de producto GPSR están incluidas en el plan Control. Cambia de plan para añadir productos.", en: "GPSR product records are part of the Control plan. Upgrade to add products." },
  avisos_correo: { es: "Los avisos por correo están incluidos en el plan Control. Cambia de plan para activarlos.", en: "Email reminders are part of the Control plan. Upgrade to turn them on." },
  csv_generico: { es: "La importación de ventas está incluida en el plan Control. Cambia de plan para importar archivos.", en: "Sales import is part of the Control plan. Upgrade to import files." },
  csv_marketplaces: {
    es: "La importación de Amazon y Shopify está incluida en el plan Control. Cambia de plan para importar archivos.",
    en: "Amazon and Shopify import is part of the Control plan. Upgrade to import files.",
  },
};

/** Texto de una clave ya clasificada (p. ej. el `detail` de `classifyDbError`): la pantalla no fabrica `plan_limit:${detail}`. */
export function planLimitText(key: PlanLimitErrorKey, locale: "es" | "en" = "en"): string {
  return PLAN_LIMIT_MESSAGES[key][locale === "es" ? "es" : "en"];
}

export function planLimitMessage(error: { message?: string } | null | undefined, locale: "es" | "en" = "en"): string | null {
  const k = planLimitKey(error);
  return k ? planLimitText(k, locale) : null;
}
