import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Alert, AppIcon, AppLink, Card, DataTable, EmptyState, FilterBar, Pill, PremiumSelect, RouteTabs, StatCard, StatGrid, formatCents, formatMoney, shortDate, type Column } from "@/components/app/ui";
import { CheckField, FormAlert, FormSuccess, SelectField, SubmitButton, TextField } from "@/components/ui/form";

const render = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);

describe("formato de importes", () => {
  it("siempre con separador de miles, también en cuatro cifras", () => {
    expect(formatMoney(5560.8).replace(/\s/g, " ")).toBe("5.560,80 €");
    expect(formatMoney(1234, { round: true }).replace(/\s/g, " ")).toBe("1.234 €");
    expect(formatMoney(1234.5, { locale: "en-GB" })).toBe("€1,234.50");
  });
  it("céntimos y fechas", () => {
    expect(formatCents(123456).replace(/\s/g, " ")).toBe("1.234,56 €");
    expect(formatCents(null)).toBe("—");
    expect(shortDate("2026-01-15")).toBe("15/01/2026");
    expect(shortDate("2026-01-15T10:00:00Z")).toBe("15/01/2026");
    // A las 23:30 UTC ya es el día siguiente en Madrid.
    expect(shortDate("2026-01-15T23:30:00Z")).toBe("16/01/2026");
    expect(shortDate("no es una fecha")).toBe("no es una fecha");
  });
});

describe("piezas del kit", () => {
  type Row = { id: string; name: string; amount: number };
  const cols: Column<Row>[] = [
    { key: "name", header: "Nombre", primary: true, cell: (r) => r.name },
    { key: "amount", header: "Importe", align: "right", cell: (r) => formatMoney(r.amount) },
  ];
  it("DataTable: tabla accesible con cabecera fija y tarjetas para móvil; importes con miles", () => {
    const html = render(createElement(DataTable<Row>, { caption: "Servicios", columns: cols, rows: [{ id: "1", name: "<b>x</b>", amount: 5560.8 }], rowKey: (r: Row) => r.id }));
    expect(html).toContain('role="region"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain("<caption");
    expect(html).toContain('scope="col"');
    expect(html).toContain("sticky top-0");
    expect(html).toContain("md:hidden"); // tarjetas
    expect(html).toContain("5.560,80");
    expect(html).not.toContain("<b>x</b>");
  });
  it("DataTable: estado vacío y de carga", () => {
    const empty = render(createElement(DataTable<Row>, { caption: "Servicios", columns: cols, rows: [], rowKey: (r: Row) => r.id, empty: createElement(EmptyState, { title: "Nada aquí" }) }));
    expect(empty).toContain("Nada aquí");
    expect(empty).not.toContain("<table");
    const loading = render(createElement(DataTable<Row>, { caption: "Servicios", columns: cols, rows: [], rowKey: (r: Row) => r.id, loading: true }));
    expect(loading).toContain('aria-busy="true"');
  });
  it("AppIcon: trazo por defecto de Icon salvo que se indique otro", () => {
    expect(render(createElement(AppIcon, { name: "check" }))).toContain('stroke-width="1.75"');
    expect(render(createElement(AppIcon, { name: "check", strokeWidth: 2.4 }))).toContain('stroke-width="2.4"');
  });
  it("DataTable en carga anuncia «Cargando…» a lectores de pantalla", () => {
    const html = render(createElement(DataTable<Row>, { caption: "Servicios", columns: cols, rows: [], rowKey: (r: Row) => r.id, loading: true }));
    expect(html).toMatch(/<p role="status" class="sr-only">Cargando…<\/p>/);
  });
  it("PremiumSelect: combobox accesible con valor en un input oculto (sirve en formularios GET)", () => {
    const html = render(createElement(PremiumSelect, { name: "tipo", label: "Tipo", defaultValue: "alta", options: [{ value: "", label: "Todos" }, { value: "alta", label: "Solo altas" }] }));
    expect(html).toContain('role="combobox"');
    expect(html).toContain('aria-haspopup="listbox"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('<input type="hidden" name="tipo" value="alta"');
    expect(html).toContain("Solo altas");
    expect(html).not.toMatch(/<script|onclick=/i);
  });
  it("FilterBar: formulario GET con chips para quitar cada filtro", () => {
    const html = render(createElement(FilterBar, { action: "/app/documentos/", label: "Filtrar", chips: [{ label: "Estado: Pendiente", removeHref: "/app/documentos/" }], resetHref: "/app/documentos/", children: createElement("span", null, "campos") }));
    expect(html).toContain('method="get"');
    expect(html).toContain('role="search"');
    expect(html).toContain('aria-label="Quitar el filtro Estado: Pendiente"');
    expect(html).toContain('href="/app/documentos');
  });
  it("RouteTabs marca solo la pestaña actual", () => {
    const items = [
      { id: "a", href: "/app/uno/", label: "Uno" },
      { id: "b", href: "/app/dos/", label: "Dos" },
    ];
    const tabs = render(createElement(RouteTabs, { label: "Secciones", items, current: "b" }));
    expect(tabs.match(/aria-current="page"/g)).toHaveLength(1);
    expect(tabs).toMatch(/aria-current="page"[^>]*>Dos</);
  });
  it("Pill y Alert llevan icono y texto, y los errores se anuncian", () => {
    expect(render(createElement(Pill, { tone: "warn", children: "Pendiente" }))).toContain("Pendiente");
    const alert = render(createElement(Alert, { tone: "error", title: "Ojo", children: "texto" }));
    expect(alert).toContain('role="alert"');
    expect(alert).toContain("<svg");
    expect(render(createElement(Alert, { tone: "info", children: "x", live: false }))).not.toContain("role=");
  });
  it("Card con título enlaza la sección con su encabezado; StatCard usa dl/dt/dd", () => {
    const card = render(createElement(Card, { id: "plan", title: "Tu plan", children: "contenido" }));
    expect(card).toContain('aria-labelledby="plan-h"');
    expect(card).toContain('<h2 id="plan-h"');
    const stats = render(createElement(StatGrid, { label: "Resumen", children: createElement(StatCard, { label: "Servicios", value: "3", hint: "activos" }) }));
    expect(stats).toContain("<dl");
    expect(stats).toContain("<dt");
  });
  it("AppLink: next/link dentro de /app y <a> normal hacia el resto del sitio", () => {
    expect(render(createElement(AppLink, { href: "/app/ajustes/", children: "Ajustes" }))).toContain('href="/app/ajustes');
    expect(render(createElement(AppLink, { href: "/tarifas/", children: "Tarifas" }))).toBe('<a href="/tarifas/">Tarifas</a>');
  });
});

describe("formularios", () => {
  it("TextField: etiqueta, error enlazado con aria-describedby y aria-invalid", () => {
    const html = render(createElement(TextField, { label: "Correo", value: "", onChange: () => {}, error: "Falta el correo", hint: "El de trabajo", type: "email" }));
    expect(html).toMatch(/<label for="([^"]+)" class="form-label">Correo/);
    expect(html).toContain('aria-invalid="true"');
    const id = /<input id="([^"]+)"/.exec(html)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`aria-describedby="${id}-hint ${id}-err"`);
    expect(html).toContain('class="form-error"');
  });
  it("TextField: obligatorio por defecto, opcional si se marca, y ayuda, error y extra en un solo bloque", () => {
    const base = { label: "Empresa", value: "", onChange: () => {} };
    expect(render(createElement(TextField, base))).toContain("required");
    const opt = render(createElement(TextField, { ...base, optional: true }));
    expect(opt).not.toContain("required");
    expect(opt).toContain("(opcional)");
    expect(render(createElement(TextField, { ...base, optional: true, required: true }))).toContain("required");
    // Sin mensajes no hay bloque; con ayuda, error y extra hay uno solo (la subcuadrícula de globals.css cuenta tres hijos).
    expect(render(createElement(TextField, base))).not.toContain("form-hint");
    const all = render(createElement(TextField, { ...base, hint: "ayuda", error: "mal", extra: createElement("ul", null, "req") }));
    expect(all.match(/<div>/g)).toHaveLength(2); // el campo y el bloque de mensajes
    expect(all.indexOf('<div><p id=')).toBeGreaterThan(all.indexOf("</div>")); // mensajes tras el control
  });
  it("SelectField opcional lo indica y no exige valor", () => {
    const html = render(createElement(SelectField, { label: "País", value: "", onChange: () => {}, options: [], optional: true }));
    expect(html).toContain("(opcional)");
    expect(html).not.toContain("required");
    expect(html).not.toContain("<select");
  });
  it("TextField de contraseña: botón de mostrar con aria-pressed", () => {
    const html = render(createElement(TextField, { label: "Contraseña", value: "", onChange: () => {}, type: "password" }));
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('aria-label="Mostrar contraseña"');
  });
  it("SelectField, CheckField, FormAlert, FormSuccess y SubmitButton", () => {
    // SelectField es el selector premium (un combobox con su etiqueta); la lista no se pinta hasta abrirla.
    const select = render(createElement(SelectField, { label: "País", value: "es", onChange: () => {}, options: [{ value: "es", label: "España" }], hint: "Donde estás", error: "Elige un país" }));
    expect(select).toContain('role="combobox"');
    expect(select).toContain('data-value="es"');
    expect(select).toContain("España");
    expect(select).toContain('aria-invalid="true"');
    expect(select).toContain('aria-required="true"');
    expect(select).toContain("Donde estás");
    expect(select).toContain("Elige un país");
    expect(select).not.toContain("<select");
    expect(select).not.toContain("<option");
    expect(render(createElement(CheckField, { label: "Acepto", checked: false, onChange: () => {}, error: "Obligatorio" }))).toContain('aria-invalid="true"');
    expect(render(createElement(FormAlert, { children: "Credenciales incorrectas" }))).toContain('role="alert"');
    expect(render(createElement(FormSuccess, { title: "Enviado", children: "Gracias" }))).toContain('role="status"');
    const busy = render(createElement(SubmitButton, { loading: true, children: "Enviar" }));
    expect(busy).toContain('aria-busy="true"');
    expect(busy).toContain("disabled");
    expect(busy).toContain("Un momento");
  });
});
