/**
 * Kit de interfaz del panel y su carcasa (D-094): estructura que no debe romperse al retocar el aspecto. Las primitivas se
 * pintan en servidor; la carcasa y el menú se comprueban por su código (necesitan sesión de administrador y navegador).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EmptyState, Notice, PageHeader, Panel, Pill, Section, StatCard, StatGrid } from "@/components/admin/ui";

const h = createElement as unknown as (type: unknown, props?: unknown, ...children: unknown[]) => ReactNode;
const root = path.resolve(import.meta.dirname, "../..");
const src = (f: string) => readFileSync(path.join(root, f), "utf8");
const html = (el: ReactNode) => renderToStaticMarkup(el as never);

describe("primitivas del panel", () => {
  it("PageHeader: un único h1, descripción, y sin sobretítulo por defecto", () => {
    const out = html(h(PageHeader, { title: "Resumen", description: "Texto", actions: h("button", null, "Hacer") }));
    expect(out.match(/<h1[ >]/g)).toHaveLength(1);
    expect(out).toContain("Texto");
    expect(out).not.toContain("Superadministración");
    expect(html(h(PageHeader, { title: "Ficha", eyebrow: "Cliente" }))).toContain("Cliente");
    expect(html(h(PageHeader, { title: "Ficha", back: { href: "/admin/x/", label: "Volver" } }))).toMatch(/href="[/]admin[/]x[/]?"/);
  });
  it("Panel: región con nombre accesible cuando lleva título, y cuerpo a sangre para tablas", () => {
    const out = html(h(Panel, { id: "p", title: "Listado", flush: true }, "contenido"));
    expect(out).toContain('aria-labelledby="p-h"');
    expect(out).toContain("adm-panel-body");
    expect(html(h(Panel, null, "solo"))).not.toContain("aria-labelledby");
  });
  it("StatCard: la misma caja con y sin enlace, el tono avisa con barra y color, y el activo se marca", () => {
    const plain = html(h(StatCard, { label: "Altas", value: 3, hint: "en 7 días" }));
    expect(plain).toContain("Altas");
    expect(plain).toContain("tabular-nums");
    const warn = html(h(StatCard, { label: "Abiertas", value: 2, tone: "warning" }));
    expect(warn).toContain("before:bg-warning-700");
    expect(warn).toContain("text-warning-700");
    const on = html(h(StatCard, { label: "Todas", value: 9, href: "/admin/x/", active: true }));
    expect(on).toContain('aria-current="true"');
    expect(on).toMatch(/href="[/]admin[/]x[/]?"/);
  });
  it("StatGrid: grupo con nombre cuando se le da etiqueta", () => {
    expect(html(h(StatGrid, { label: "Por estado" }, h(StatCard, { label: "A", value: 1 })))).toContain('role="group" aria-label="Por estado"');
  });
  it("Pill: el tono va en la clase y el texto lleva el significado (no depende solo del color)", () => {
    const out = html(h(Pill, { tone: "danger", children: "urgente" }));
    expect(out).toContain("adm-pill-danger");
    expect(out).toContain("urgente");
  });
  it("Notice: el peligro interrumpe al lector de pantalla, el resto avisa sin interrumpir", () => {
    expect(html(h(Notice, { tone: "danger", title: "Falla" }))).toContain('role="alert"');
    expect(html(h(Notice, { tone: "warning", title: "Ojo" }, "detalle"))).toContain('role="status"');
    expect(html(h(Notice, { title: "Info" }))).toContain("adm-notice-info");
  });
  it("EmptyState y Section", () => {
    const e = html(h(EmptyState, { title: "Nada aquí" }, "Explicación"));
    expect(e).toContain("Nada aquí");
    expect(e).toContain("adm-empty-icon");
    const s = html(h(Section, { title: "Bloque", description: "d", children: "x" }));
    expect(s).toMatch(/<h2[^>]*>Bloque<[/]h2>/);
  });
});

describe("carcasa: barra superior y menú", () => {
  const shell = src("src/components/admin/shell.tsx");
  const nav = src("src/components/admin/sidebar-nav.tsx");
  it("la barra superior ofrece «Vista de cliente» hacia /app/, la web pública y cerrar sesión, con el entorno", () => {
    expect(shell).toContain('href="/app/"');
    expect(shell).toContain("Vista de cliente");
    expect(shell).toContain("Ver la web pública");
    expect(shell).toContain("Cerrar sesión");
    expect(shell).toContain("isProduction");
  });
  it("cada entrada del menú tiene su propio icono", () => {
    const icons = [...shell.matchAll(/icon: "([a-zA-Z]+)"/g)].map((m) => m[1]);
    expect(icons.length).toBeGreaterThanOrEqual(15);
    expect(new Set(icons).size).toBe(icons.length);
  });
  it("el menú se recorre con flechas, Inicio y Fin, y el cajón móvil se cierra con Escape devolviendo el foco", () => {
    for (const k of ["ArrowDown", "ArrowUp", "Home", "End"]) expect(nav).toContain(`"${k}"`);
    expect(nav.match(/onKeyDown=\{onMenuKeyDown\}/g)?.length).toBeGreaterThanOrEqual(3);
    expect(nav).toContain('"Escape"');
    expect(nav).toContain("toggleButton?.focus()");
    expect(nav).toContain("aria-current");
    expect(nav).toContain("aria-expanded");
  });
  it("el logotipo del menú es el monograma aprobado (componente de marca), no una inicial", () => {
    expect(nav).toContain('from "@/components/brand/logo"');
    expect(nav).toContain("<Mark ");
  });
  it("el cajón móvil es modal: Tab da la vuelta dentro de él y el clic en el fondo devuelve el foco al botón", () => {
    expect(nav).toContain('e.key !== "Tab"');
    expect(nav).toMatch(/e\.shiftKey && \(document\.activeElement === first/);
    expect(nav).toMatch(/setDrawer\(false\);\s*toggleRef\.current\?\.focus\(\);/);
  });
  it("el correo del pie no lleva caracteres invisibles y conserva la expresión del segundo factor", () => {
    expect(shell).not.toContain("u200b");
    expect(shell).not.toContain("​");
    expect(shell).toContain('mfaRequired(process.env) ? " · segundo factor activo" : ""');
  });
});

describe("tablas: región desplazable, tope de altura solo para las listas largas", () => {
  const css = src("src/app/admin/admin.css");
  const longLists = ["auditoria", "solicitudes", "usuarios", "suscripciones", "encargos", "expedientes", "gestion", "contenido", "seo", "ofertas"];
  it("el tope de altura y el relleno de desplazamiento solo se aplican al contenedor con tabindex", () => {
    const generic = /\.adm-main div\.overflow-x-auto:has\(> table\) \{[^}]*\}/.exec(css)?.[0] ?? "";
    expect(generic).not.toContain("max-height");
    expect(css).toMatch(/div\.overflow-x-auto\[tabindex\]:has\(> table\) \{[^}]*max-height:[^}]*scroll-padding-top/);
    expect(css).toMatch(/html:has\(\.adm-header\) \{\s*scroll-padding-top: 4rem/);
  });
  it("solo las referencias de fila (enlaces) quedan sin partir: los ids, rutas y JSON siguen envolviendo", () => {
    expect(css).toMatch(/table a\.font-mono \{\s*white-space: nowrap/);
    expect(css).not.toMatch(/table \.font-mono \{/);
  });
  it.each(longLists)("la lista larga de %s es una región con nombre y foco de teclado", (dir) => {
    const page = src(`src/app/admin/(panel)/${dir}/page.tsx`);
    expect(page).toMatch(/overflow-x-auto[^"]*" tabIndex=\{0\} role="region" aria-label="[^"]+, desplazable"/);
  });
  it("el radio forzado de las cajas hechas a mano no alcanza a los botones (el conmutador seleccionado de las respuestas)", () => {
    expect(css).toMatch(/\.adm-main :where\(p, div, section, aside\)\[class~="border"\]/);
  });
  it("los objetivos táctiles del menú llegan a 44 px en puntero grueso", () => {
    const coarse = css.slice(css.indexOf("@media (pointer: coarse)"));
    expect(coarse).toMatch(/\.adm-nav-group \{\s*min-height: 2\.75rem/);
    expect(coarse).toMatch(/\.adm-nav-link-rail \{[^}]*width: 2\.75rem/);
  });
});
