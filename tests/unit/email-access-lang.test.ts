import { describe, expect, it } from "vitest";
import { AUTH_TEMPLATES, ACCESS_TEMPLATES_EN, renderAccessEmail, renderAuthTemplate, AUTH_TEMPLATE_NAMES } from "@/server/email/auth-templates";
import { renderEmailHtml, renderEmailText } from "@/server/email/layout";

const BASE = "https://asesoriafiscalecommerce.es";
const URL = `${BASE}/auth/confirm/?token_hash=abcdefabcdefabcdef12&type=signup&next=%2Fauth%2Fcontinue%2F`;

describe("correos de acceso en inglés y español (D-058)", () => {
  it.each(["confirmation", "recovery"] as const)("%s: mismo contenido útil en los dos idiomas, sin variables sin sustituir", (name) => {
    for (const lang of ["en", "es"] as const) {
      const mail = renderAccessEmail(name, { url: URL, email: "ana@example.com" }, { baseUrl: BASE, lang });
      expect(mail.html, lang).toContain(`<html lang="${lang}"`);
      expect(mail.html).not.toContain("{{");
      expect(mail.text).toContain(URL);
      expect(mail.html).toContain(URL.replaceAll("&", "&amp;"));
      expect(mail.subject.length).toBeGreaterThan(5);
    }
    const en = renderAccessEmail(name, { url: URL, email: "ana@example.com" }, { baseUrl: BASE, lang: "en" });
    const es = renderAccessEmail(name, { url: URL, email: "ana@example.com" }, { baseUrl: BASE });
    expect(en.subject).not.toBe(es.subject);
    expect(en.html).toContain("If the button does not work");
    expect(es.html).toContain("Si el botón no funciona");
    expect(en.text).toContain("Questions? Reply to this email");
    expect(es.text).toContain("¿Dudas? Responde a este correo");
  });

  it("el idioma por defecto sigue siendo español (las plantillas de Supabase y sus archivos no cambian)", () => {
    for (const name of AUTH_TEMPLATE_NAMES) expect(renderAuthTemplate(name)).toContain('<html lang="es"');
    expect(Object.keys(ACCESS_TEMPLATES_EN).sort()).toEqual(["confirmation", "recovery"]);
    expect(AUTH_TEMPLATES.confirmation.subject).toMatch(/Confirma/);
  });

  it("el enlace del botón sigue limitado a /auth/confirm/ en los dos idiomas", () => {
    for (const lang of ["en", "es"] as const) {
      expect(() => renderAccessEmail("recovery", { url: "https://evil.example/auth/confirm/?x=1", email: "a@b.es" }, { baseUrl: BASE, lang })).toThrow();
    }
  });

  it("el correo del destinatario se escapa en el HTML en inglés", () => {
    const mail = renderAccessEmail("recovery", { url: URL, email: 'a"<b>@x.es' }, { baseUrl: BASE, lang: "en" });
    expect(mail.html).not.toContain("<b>@x.es");
  });

  it("la plantilla base respeta el idioma en pie y texto plano", () => {
    const c = { preheader: "p", heading: "h", paragraphs: ["x"] };
    expect(renderEmailHtml(c, { lang: "en" })).toContain("Questions? Reply to this email");
    expect(renderEmailHtml(c)).toContain("¿Dudas? Responde a este correo");
    expect(renderEmailText(c, { lang: "en" })).toContain("no advertising");
    expect(renderEmailText(c)).toContain("sin publicidad");
  });
});
