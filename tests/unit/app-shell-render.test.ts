import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ path: "/app/ajustes/" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path, useRouter: () => ({ replace: () => {}, refresh: () => {} }), useSearchParams: () => new URLSearchParams() }));

const { AppNav, MobileMenu } = await import("@/components/app/AppNav");
const { AccountCard } = await import("@/components/app/AccountCard");

const render = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);

describe("AppNav", () => {
  it("pinta las entradas habilitadas (también Plan y facturas), con aria-current en la de la ruta y una única activa", () => {
    nav.path = "/app/ajustes/";
    const html = render(createElement(AppNav, { lang: "en" }));
    expect(html).toContain('aria-label="Private area"');
    expect(html).toContain("Home");
    expect(html).toContain("Settings");
    expect(html).toContain("Security");
    expect(html).toContain("Plan and invoices");
    expect(html).toMatch(/href="\/app\/plan\/?"/);
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-current="page"[^>]*href="\/app\/ajustes\/?"/);
    // Los enlaces entre pantallas de /app/ son internos (next/link) y los grupos sin etiqueta no pintan cabecera vacía.
    expect(html).toContain("Account");
  });
  it("sigue el idioma y marca Inicio solo en /app/", () => {
    nav.path = "/app/";
    const html = render(createElement(AppNav, { lang: "es" }));
    expect(html).toContain('aria-label="Área privada"');
    expect(html).toContain("Inicio");
    expect(html).toContain("Cuenta");
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toMatch(/aria-current="page"[^>]*href="\/app\/?"/);
  });
});

describe("MobileMenu (cerrado)", () => {
  it("botón con nombre accesible, aria-expanded=false y sin panel; el texto visible es la sección actual", () => {
    nav.path = "/app/seguridad/";
    const html = render(createElement(MobileMenu, { lang: "en", children: createElement("p", null, "contenido") }));
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-label="Open menu: Security"');
    expect(html).toContain("Security");
    expect(html).not.toContain('role="dialog"');
    expect(html).not.toContain("contenido");
    expect(html).toContain("lg:hidden");
  });
});

describe("AccountCard", () => {
  it("empresa, correo, selector de idioma y «Cerrar sesión» como botón de un formulario", () => {
    const html = render(createElement(AccountCard, { lang: "es", email: "ana@acme.example", company: "Acme Co." }));
    expect(html).toContain("Acme Co.");
    expect(html).toContain("ana@acme.example");
    expect(html).toContain('data-testid="lang-switch"');
    expect(html).toMatch(/<form[^>]*>[\s\S]*Cerrar sesión[\s\S]*<\/form>/);
    expect(html).toContain(">A<"); // inicial de la empresa
  });
  it("sin empresa, la inicial sale del correo y no hay línea vacía", () => {
    const html = render(createElement(AccountCard, { lang: "en", email: "zoe@acme.example", company: null }));
    expect(html).toContain(">Z<");
    expect(html).toContain("Sign out");
  });
});

describe("AccountCard, píldora de plan y variantes", () => {
  it("con plan, la píldora lleva a Plan y facturas con nombre accesible que contiene el texto visible; sin plan no hay píldora", () => {
    const withPlan = render(createElement(AccountCard, { lang: "en", email: "ana@acme.example", company: "Acme Co.", plan: { label: "Control", title: "Your plan", free: false } }));
    expect(withPlan).toMatch(/data-testid="plan-pill"/);
    expect(withPlan).toMatch(/href="[/]app[/]plan[/]?"/);
    expect(withPlan).toContain('aria-label="Your plan: Control"');
    expect(withPlan).toContain(">Control<");
    const without = render(createElement(AccountCard, { lang: "en", email: "ana@acme.example", company: "Acme Co." }));
    expect(without).not.toContain("plan-pill");
  });
  it("la barra lateral (por defecto) deja «Cerrar sesión» solo con icono y nombre accesible; el panel móvil lo muestra con texto", () => {
    const side = render(createElement(AccountCard, { lang: "es", email: "ana@acme.example", company: "Acme Co." }));
    expect(side).toMatch(/data-testid="sign-out"[\s\S]*<span class="sr-only">Cerrar sesión<[/]span>/);
    expect(side).toContain('title="Cerrar sesión"');
    const drawer = render(createElement(AccountCard, { lang: "es", email: "ana@acme.example", company: "Acme Co.", variant: "drawer" }));
    expect(drawer).toMatch(/data-testid="sign-out"[\s\S]*<span>Cerrar sesión<[/]span>/);
    expect(drawer).not.toContain('title="Cerrar sesión"');
  });
});

describe("AccountCard, avatar e idioma compacto", () => {
  it("con foto, <img> decorativo sin referrer; sin foto, la inicial", () => {
    const photo = render(createElement(AccountCard, { lang: "en", email: "ana@acme.example", company: "Acme Co.", avatarUrl: "https://lh3.googleusercontent.com/a/abc" }));
    expect(photo).toContain('src="https://lh3.googleusercontent.com/a/abc"');
    expect(photo).toContain('referrerPolicy="no-referrer"');
    expect(photo).toContain('alt=""');
    expect(photo).not.toContain(">A<");
    const none = render(createElement(AccountCard, { lang: "en", email: "ana@acme.example", company: "Acme Co." }));
    expect(none).not.toContain("<img");
    expect(none).toContain(">A<");
  });
  it("el idioma es un solo botón con el nombre del otro idioma (sin segmentado), junto a «Cerrar sesión»", () => {
    const en = render(createElement(AccountCard, { lang: "en", email: "ana@acme.example", company: "Acme Co." }));
    expect(en).toContain('data-testid="lang-switch"');
    expect(en).toContain('value="es"');
    expect(en).not.toContain('value="en"');
    expect(en).not.toContain("aria-pressed");
    const es = render(createElement(AccountCard, { lang: "es", email: "ana@acme.example", company: "Acme Co." }));
    expect(es).toContain('value="en"');
  });
});

describe("AppNav, dos instancias en la misma página (barra lateral y panel móvil)", () => {
  it("los ids de los títulos de grupo y los aria-labelledby son únicos y apuntan a su propio título", () => {
    nav.path = "/app/";
    const html = render(createElement("div", null, createElement(AppNav, { lang: "en" }), createElement(AppNav, { lang: "en" })));
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]!);
    expect(ids.length).toBeGreaterThanOrEqual(2);
    expect(new Set(ids).size).toBe(ids.length);
    const labelledBy = [...html.matchAll(/aria-labelledby="([^"]+)"/g)].map((m) => m[1]!);
    expect(labelledBy.length).toBeGreaterThanOrEqual(2);
    expect(new Set(labelledBy).size).toBe(labelledBy.length);
    for (const l of labelledBy) expect(ids).toContain(l);
  });
});
