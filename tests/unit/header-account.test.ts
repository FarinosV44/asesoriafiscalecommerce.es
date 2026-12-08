/**
 * Cabecera pública con sesión: el endpoint /api/account/header/ (qué devuelve y qué no) y los componentes (sin sesión, la cabecera
 * es la de siempre; el servidor renderiza siempre la versión sin sesión y la sesión se detecta en el navegador).
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PLAN_IDS, plans } from "@/content/plans";

vi.mock("server-only", () => ({}));
vi.mock("react", async (orig) => ({ ...(await orig<typeof import("react")>()), cache: <T extends (...a: never[]) => unknown>(fn: T) => fn }));
vi.mock("@/app/(plataforma)/actions", () => ({ signOut: async () => {} }));

let session: { user: Record<string, unknown> | null } = { user: null };
let entitlements: { plan: string; source: string } = { plan: "free", source: "free" };
const supabase = { auth: { getUser: async () => ({ data: session }) } };
vi.mock("@/lib/supabase/server", () => ({ createSessionClient: async () => supabase }));
vi.mock("@/server/billing/entitlements", () => ({ loadMyEntitlements: async () => entitlements }));

const { GET } = await import("@/app/api/account/header/route");
const { buildHeaderAccount, googleAvatarUrl, planDisplayName } = await import("@/lib/header-account");
const { Avatar, HeaderAccount, MobileHeaderAccount, PlanPill } = await import("@/components/layout/header-account");
const { esAccountCopy, enAccountCopy } = await import("@/components/layout/account-copy");
const { esHeaderCopy } = await import("@/components/layout/site-header");
const { enHeaderCopy } = await import("@/content/intl/en-nav");
const { accountInitials } = await import("@/components/app/initial");

const call = (lang?: string) => GET(new Request(`http://localhost/api/account/header/${lang ? `?lang=${lang}` : ""}`));
const GOOGLE_USER = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "ana.garcia@example.com",
  user_metadata: { full_name: "Ana García López", avatar_url: "https://lh3.googleusercontent.com/a/abc=s96-c", iss: "https://accounts.google.com" },
};

beforeEach(() => {
  session = { user: null };
  entitlements = { plan: "free", source: "free" };
});

describe("GET /api/account/header/", () => {
  it("sin sesión: solo signedIn false, 200 y sin caché", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ signedIn: false });
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("con sesión: el plan efectivo, las iniciales y la foto, y nada más", async () => {
    session = { user: GOOGLE_USER };
    entitlements = { plan: "control", source: "subscription" };
    const res = await call("en");
    const body = await res.json();
    expect(body).toEqual({ signedIn: true, plan: "Control", initials: "AL", avatarUrl: "https://lh3.googleusercontent.com/a/abc=s96-c" });
    expect(Object.keys(body).sort()).toEqual(["avatarUrl", "initials", "plan", "signedIn"]);
    expect(JSON.stringify(body)).not.toMatch(/example\.com|García|00000000-0000/);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("el nombre del plan sigue el idioma pedido (por defecto español)", async () => {
    session = { user: GOOGLE_USER };
    entitlements = { plan: "free", source: "free" };
    expect((await (await call()).json()).plan).toBe("Gratis");
    expect((await (await call("en")).json()).plan).toBe("Free");
    expect((await (await call("zz")).json()).plan).toBe("Gratis");
  });

  it("sin foto de Google, avatarUrl es null; con un solo dato de nombre, una inicial del correo", async () => {
    session = { user: { email: "zoe@example.com", user_metadata: {} } };
    expect(await (await call()).json()).toEqual({ signedIn: true, plan: "Gratis", initials: "Z", avatarUrl: null });
  });
});

describe("plan efectivo con los nombres de plans.ts", () => {
  it("Free / Control / Enterprise y, por encargo, Managed (es: Gratis / Control / Empresa / Gestión)", () => {
    expect(planDisplayName({ plan: "free", source: "free" }, "en")).toBe("Free");
    expect(planDisplayName({ plan: "control", source: "subscription" }, "en")).toBe("Control");
    expect(planDisplayName({ plan: "control", source: "override" }, "es")).toBe("Control");
    expect(planDisplayName({ plan: "control", source: "engagement" }, "en")).toBe("Managed");
    expect(planDisplayName({ plan: "control", source: "engagement" }, "es")).toBe("Gestión");
    expect(planDisplayName({ plan: "empresa", source: "subscription" }, "en")).toBe("Enterprise");
    expect(planDisplayName({ plan: "empresa", source: "subscription" }, "es")).toBe("Empresa");
  });
  it("cubre todos los planes de la plataforma y no inventa nombres", () => {
    for (const id of PLAN_IDS) {
      const t = plans.find((p) => p.id === id)!;
      expect(planDisplayName({ plan: id, source: "subscription" }, "es")).toBe(t.name);
      expect(planDisplayName({ plan: id, source: "subscription" }, "en")).toBe(t.en.name);
    }
  });
  it("con el cobro apagado (derechos abiertos) no hay plan que enseñar", () => {
    expect(planDisplayName({ plan: "empresa", source: "open" }, "en")).toBeNull();
  });
});

describe("foto e iniciales", () => {
  it("solo se acepta la foto de Google por https", () => {
    expect(googleAvatarUrl({ avatar_url: "https://lh3.googleusercontent.com/a/x" })).toBe("https://lh3.googleusercontent.com/a/x");
    expect(googleAvatarUrl({ picture: "https://lh3.googleusercontent.com/a/y" })).toBe("https://lh3.googleusercontent.com/a/y");
    expect(googleAvatarUrl({ avatar_url: "http://lh3.googleusercontent.com/a/x" })).toBeNull();
    expect(googleAvatarUrl({ avatar_url: "https://evil.example/googleusercontent.com/a.png" })).toBeNull();
    expect(googleAvatarUrl({ avatar_url: "https://googleusercontent.com.evil.example/a.png" })).toBeNull();
    expect(googleAvatarUrl({ avatar_url: "javascript:alert(1)" })).toBeNull();
    expect(googleAvatarUrl({ avatar_url: 7 })).toBeNull();
    expect(googleAvatarUrl(null)).toBeNull();
  });
  it("iniciales: nombre y apellido, un solo nombre o el correo", () => {
    expect(accountInitials("ana garcía lópez", "a@b.c")).toBe("AL");
    expect(accountInitials("Ana", "z@b.c")).toBe("A");
    expect(accountInitials("  ", "zoe@b.c")).toBe("Z");
    expect(accountInitials(null, null)).toBe("?");
  });
  it("buildHeaderAccount no devuelve el correo ni el nombre", () => {
    const out = buildHeaderAccount(GOOGLE_USER, { plan: "free", source: "free" }, "en");
    expect(JSON.stringify(out)).not.toMatch(/ana\.garcia|García|example/i);
  });
});

describe("componentes", () => {
  const out = createElement("span", { "data-testid": "signed-out" }, "Log in");
  it("el servidor pinta siempre lo de sin sesión (la página es estática; la sesión se mira en el navegador)", () => {
    const html = renderToStaticMarkup(createElement(HeaderAccount, { copy: enAccountCopy, signedOut: out }));
    expect(html).toContain("Log in");
    expect(html).not.toContain("Go to my dashboard");
    const mobile = renderToStaticMarkup(createElement(MobileHeaderAccount, { copy: esAccountCopy, signedOut: out }));
    expect(mobile).toContain("Log in");
    expect(mobile).not.toContain("Ir a mi panel");
  });
  it("las dos cabeceras (es y en) traen su texto de cuenta con panel, plan y cierre de sesión", () => {
    expect(esHeaderCopy.account).toMatchObject({ lang: "es", dashboard: "Ir a mi panel", dashboardHref: "/app/", signOut: "Cerrar sesión" });
    expect(enHeaderCopy.account).toMatchObject({ lang: "en", dashboard: "Go to my dashboard", dashboardHref: "/app/", signOut: "Sign out" });
    for (const c of [esAccountCopy, enAccountCopy]) {
      expect(c.menuLabel.length).toBeGreaterThan(3);
      for (const l of c.links) expect(l.href).toMatch(/^\/app\//);
    }
  });
  it("el avatar es decorativo (el nombre accesible lo lleva el botón) y muestra la foto con las iniciales debajo", () => {
    const html = renderToStaticMarkup(createElement(Avatar, { me: { plan: "Control", initials: "AL", avatarUrl: "https://lh3.googleusercontent.com/a/abc" } }));
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("AL");
    expect(html).toContain('src="https://lh3.googleusercontent.com/a/abc"');
    expect(html).toContain('alt=""');
    expect(html).toContain('<img src="https://lh3.googleusercontent.com/a/abc" alt="" referrerPolicy="no-referrer"');
    const initialsOnly = renderToStaticMarkup(createElement(Avatar, { me: { plan: null, initials: "Z", avatarUrl: null } }));
    expect(initialsOnly).toContain(">Z<");
    expect(initialsOnly).not.toContain("<img");
  });
  it("la píldora: Gratis/Free en neutro, el resto en verde", () => {
    expect(renderToStaticMarkup(createElement(PlanPill, { plan: "Free", free: true }))).toContain("bg-cream-200");
    expect(renderToStaticMarkup(createElement(PlanPill, { plan: "Control", free: false }))).toContain("text-success-700");
  });
});
