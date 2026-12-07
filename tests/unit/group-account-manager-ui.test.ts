import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { FEATURE_BUILT } from "@/content/feature-build";
import { groupCopy } from "@/content/platform/group-copy";
import { servicesCopy } from "@/content/platform/services-copy";
import { FEATURE_MIN_PLAN, FREE_ENTITLEMENTS, OPEN_ENTITLEMENTS, onEmpresaPlan, parseEntitlements, planAllows, resolveEntitlements } from "@/content/plan-limits";
import { REGISTRATION_STATUSES } from "@/rules/registrations";

vi.mock("next/navigation", () => ({ usePathname: () => "/app/grupo/", useRouter: () => ({ replace: () => {}, refresh: () => {}, push: () => {} }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/app/(plataforma)/app/entity-actions", () => ({ selectEntity: async () => {} }));

const { buildStatusView } = await import("@/server/app/status-core");
const { buildGroupRow, GROUP_DEADLINES_SHOWN } = await import("@/lib/app/group-view");
const { GroupCard } = await import("@/components/app/group/GroupCard");
const { AccountManagerCard } = await import("@/components/app/services/AccountManagerCard");
const { profileOf } = await import("./status-fixtures");

const ROOT = path.resolve(import.meta.dirname, "../..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const render = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);

const ENTITY = { id: "11111111-1111-4111-8111-111111111111", legalName: "Acme GmbH", country: "DE" };

function rowFor(lang: "en" | "es" = "en", profile: unknown = profileOf({ markets: ["DE", "FR"], stockMarkets: ["DE"], crossBorderB2C: "gt10k" })) {
  const view = buildStatusView({
    entity: { country: "DE", vatNumber: null, createdAt: "2026-01-01T00:00:00Z" },
    detail: { complianceProfile: profile, intraEuOperations: null, intrastatObliged: null },
    registrations: [],
    sales: [{ year: 2026, month: 4, destination_country: "FR", net_amount_cents: 912_345, source: "manual" }],
    today: "2026-12-05",
    lang,
  });
  const registrations = [
    { id: "r1", country: "FR", kind: "oss", stream: null, status: "granted" },
    { id: "r2", country: "DE", kind: "vat", stream: null, status: "granted" },
    { id: "r3", country: "IT", kind: "vat", stream: null, status: "requested" },
  ] as never;
  return buildGroupRow({ entity: ENTITY, view, registrations, lang });
}

describe("plan Empresa (D-081): claves y banderas", () => {
  it("`grupo` pide el plan Empresa, en servidor y en TypeScript", () => {
    expect(FEATURE_MIN_PLAN.grupo).toBe("empresa");
    expect(planAllows("control", "grupo", true)).toBe(false);
    expect(planAllows("empresa", "grupo", true)).toBe(true);
    expect(planAllows("free", "grupo", false)).toBe(true);
  });

  it("las dos funciones de Empresa por decisión del propietario están construidas", () => {
    expect(FEATURE_BUILT["empresa.multinational"]).toBe(true);
    expect(FEATURE_BUILT["empresa.contact"]).toBe(true);
  });

  it("`onEmpresaPlan`: verdadero con un plan Empresa contratado (suscripción, prueba o excepción del personal) aunque enforce_limits esté apagado; falso con los derechos abiertos del cobro apagado, con Control por encargo y con otros planes", () => {
    const real = (source: "subscription" | "override") => resolveEntitlements({ subscription: source === "subscription" ? { plan: "empresa", status: "active" } : null, override: source === "override" ? { plan_override: "empresa", expires_at: null } : null, engagementActive: false });
    expect(onEmpresaPlan(real("subscription"))).toBe(true);
    expect(onEmpresaPlan(resolveEntitlements({ subscription: { plan: "empresa", status: "trialing" }, override: null, engagementActive: false }))).toBe(true);
    expect(onEmpresaPlan(real("override"))).toBe(true);
    // enforce_limits apagado en la base con un plan contratado: parseEntitlements conserva la fuente, así que sigue contando.
    expect(onEmpresaPlan(parseEntitlements({ plan: "empresa", source: "subscription", enforced: false, limits: {}, scopes: [] }))).toBe(true);
    expect(onEmpresaPlan(OPEN_ENTITLEMENTS)).toBe(false);
    expect(OPEN_ENTITLEMENTS.source).toBe("open");
    expect(onEmpresaPlan(resolveEntitlements({ subscription: null, override: null, engagementActive: true }))).toBe(false);
    expect(onEmpresaPlan(resolveEntitlements({ subscription: { plan: "control", status: "active" }, override: null, engagementActive: false }))).toBe(false);
    expect(onEmpresaPlan(resolveEntitlements({ subscription: { plan: "empresa", status: "canceled" }, override: null, engagementActive: false }))).toBe(false);
    expect(onEmpresaPlan(FREE_ENTITLEMENTS)).toBe(false);
    expect(onEmpresaPlan(parseEntitlements({ plan: "empresa", source: "inventada" }))).toBe(false);
    expect(onEmpresaPlan(parseEntitlements("basura"))).toBe(false);
  });
});

describe("textos del gestor de cuenta y de la vista de grupo", () => {
  const keys = (v: unknown): unknown => (typeof v === "function" ? "fn" : typeof v === "string" ? "str" : Object.fromEntries(Object.entries(v as object).map(([k, x]) => [k, keys(x)])));
  const texts = (v: unknown): string[] => (typeof v === "string" ? [v] : typeof v === "function" ? [String((v as (...a: number[]) => unknown)(2, 3, 40)), String((v as (...a: number[]) => unknown)(1, 0, 0))] : Object.values(v as object).flatMap(texts));

  it("inglés y español tienen las mismas claves, ningún texto vacío ni de relleno", () => {
    expect(keys(groupCopy("es"))).toEqual(keys(groupCopy("en")));
    expect(keys(servicesCopy("es").overview.accountManager)).toEqual(keys(servicesCopy("en").overview.accountManager));
    for (const lang of ["en", "es"] as const) {
      for (const t of [...texts(groupCopy(lang)), ...texts(servicesCopy(lang).overview.accountManager)]) {
        expect(t.trim().length).toBeGreaterThan(0);
        expect(t).not.toMatch(/pr[oó]ximamente|coming soon|—|\b(delve|seamless|leverage|robust)\b/i);
      }
    }
    expect(servicesCopy("en").overview.accountManager.title).toBe("Your account manager");
    expect(servicesCopy("en").overview.accountManager.pendingTitle).toBe("Your account manager will be assigned within one business day");
    expect(servicesCopy("es").overview.accountManager.pendingTitle).toBe("Te asignaremos tu gestor de cuenta en un día laborable");
  });
});

describe("fila de la vista de grupo (sin reglas nuevas: resume lo de D5, D6 y D7)", () => {
  it("cuenta países (por nombre, sin repetir), registros por estado en el orden del catálogo y el umbral tal cual lo calcula D7", () => {
    const row = rowFor("en");
    expect(row.id).toBe(ENTITY.id);
    expect(row.profileComplete).toBe(true);
    expect(row.countries).toEqual([...new Set(row.countries)]);
    expect(row.registrationCounts.map((r) => r.status)).toEqual(REGISTRATION_STATUSES.filter((s) => row.registrationCounts.some((r) => r.status === s)));
    expect(row.registrationCounts.find((r) => r.status === "granted")?.count).toBe(2);
    expect(row.registrationTotal).toBe(3);
    expect(row.threshold.thresholdCents).toBe(1_000_000);
    expect(row.deadlines.length).toBeLessThanOrEqual(GROUP_DEADLINES_SHOWN);
  });

  it("sin perfil completo no se inventan plazos", () => {
    const row = rowFor("en", null);
    expect(row.profileComplete).toBe(false);
    expect(row.deadlines).toEqual([]);
  });

  it("la tarjeta lleva un solo botón (Abrir empresa) que envía la empresa por id", () => {
    const html = render(createElement(GroupCard, { row: rowFor("en"), lang: "en" }));
    expect(html).toContain("Acme GmbH");
    expect(html).toContain('data-testid="group-threshold"');
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(html).toContain(`value="${ENTITY.id}"`);
    expect(html).toContain("Open company");
  });

  it("en español: textos propios", () => {
    const html = render(createElement(GroupCard, { row: rowFor("es"), lang: "es" }));
    expect(html).toContain("Abrir empresa");
    expect(html).toContain("Umbral de ventas a distancia");
  });

  it("sin perfil la tarjeta pide completarlo en vez de un estado vacío o en verde", () => {
    const html = render(createElement(GroupCard, { row: rowFor("en", null), lang: "en" }));
    expect(html).toContain("Complete this company");
    expect(html).toContain("compliance profile");
    expect(html).not.toContain('data-testid="group-countries"');
  });
});

describe("tarjeta del gestor de cuenta", () => {
  it("con gestor: nombre y credencial verificada; sin teléfono ni correo", () => {
    const html = render(createElement(AccountManagerCard, { lang: "en", manager: { name: "Ana Ruiz", credential: "ICAC 1234" }, canRequest: true }));
    expect(html).toContain("Your account manager");
    expect(html).toContain("Ana Ruiz");
    expect(html).toContain("Verified credential: ICAC 1234");
    expect(html).not.toMatch(/mailto:|tel:/);
    expect(html).not.toContain("account-manager-pending");
  });

  it("sin gestor: el aviso neutro con el plazo de un día laborable (EN y ES)", () => {
    expect(render(createElement(AccountManagerCard, { lang: "en", manager: null, canRequest: true }))).toContain("Your account manager will be assigned within one business day");
    const es = render(createElement(AccountManagerCard, { lang: "es", manager: null, canRequest: true }));
    expect(es).toContain("Te asignaremos tu gestor de cuenta en un día laborable");
    expect(es).toContain('data-testid="account-manager-pending"');
  });

  it("un visor no ve el enlace para pedir un servicio", () => {
    expect(render(createElement(AccountManagerCard, { lang: "en", manager: null, canRequest: false }))).not.toContain("/app/servicios/solicitar");
    expect(render(createElement(AccountManagerCard, { lang: "en", manager: null, canRequest: true }))).toContain("/app/servicios/solicitar");
  });
});

describe("redes estructurales: el plan y la pertenencia se comprueban en el servidor", () => {
  const page = read("src/app/(plataforma)/app/(shell)/grupo/page.tsx");
  const data = read("src/server/group/data.ts");

  it("/app/grupo/ entra por requireEntity y comprueba `grupo` ANTES de leer ningún dato de empresa", () => {
    expect(page).toMatch(/requireEntity\("\/app\/grupo\/"\)/);
    expect(page).toMatch(/featureAccess\(await loadMyEntitlements\(supabase\), "grupo"\)/);
    const denied = page.indexOf("if (!access.allowed)");
    expect(denied).toBeGreaterThan(-1);
    expect(page.indexOf("requireEntity(")).toBeLessThan(page.indexOf("featureAccess("));
    expect(denied).toBeLessThan(page.indexOf("loadGroup("));
    expect(page.slice(denied, page.indexOf("loadGroup("))).toContain("group-upsell");
  });

  it("el loader solo lee con la sesión de la persona (RLS), nunca con la clave de servicio, y solo de empresas donde es propietaria", () => {
    expect(data.startsWith('import "server-only";')).toBe(true);
    for (const s of [page, data, read("src/lib/app/group-view.ts"), read("src/components/app/group/GroupCard.tsx")]) {
      expect(s).not.toMatch(/service[-_ ]?role|createServiceClient|createAdminClient/i);
      expect(s).not.toMatch(/\.(insert|update|upsert|delete)\(|\.rpc\(/);
    }
    expect(data).toContain('e.role === "owner"');
    expect(data).toContain("loadStatusView(");
  });

  it("el gestor de cuenta del cliente sale de la función RLS-safe y no se pide a la tabla; solo se pinta con el plan Empresa", () => {
    const d = read("src/server/services/data.ts");
    expect(d).toContain('supabase.rpc("entity_account_manager"');
    expect(d).not.toMatch(/from\("entity_account_managers"\)/);
    for (const f of ["src/components/app/services/HomeAccountManager.tsx", "src/app/(plataforma)/app/(shell)/servicios/page.tsx"]) expect(read(f), f).toMatch(/onEmpresaPlan/);
    expect(read("src/components/app/services/HomeAccountManager.tsx")).toMatch(/if \(!onEmpresaPlan\(/);
  });

  it("la tabla de gestores solo se toca desde el servidor de administración y la escritura es una única función", () => {
    const admin = read("src/server/admin/account-managers.ts");
    expect(admin.startsWith('import "server-only";')).toBe(true);
    expect(admin.match(/\.(insert|update|upsert|delete)\(/g)).toBeNull();
    expect(admin.match(/\.rpc\("/g)).toHaveLength(2);
    expect(admin).toContain('"admin_set_account_manager"');
  });

  it("la acción de servidor entra por assertSameOrigin y requireAdmin, en ese orden", () => {
    const a = read("src/app/admin/(panel)/gestion/actions.ts");
    const body = a.slice(a.indexOf("export async function setAccountManagerAction"));
    expect(body.indexOf("assertSameOrigin()")).toBeGreaterThan(-1);
    expect(body.indexOf("assertSameOrigin()")).toBeLessThan(body.indexOf("requireAdmin()"));
    expect(body.indexOf("requireAdmin()")).toBeLessThan(body.indexOf("setAccountManager("));
  });
});
