/**
 * LEGAL-2: casillas de aceptación (sin marcar por defecto, enlaces a las condiciones y al encargo en cada idioma) y textos.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BusinessDeclarationCheck, SignupLegalNote, TermsOfUseCheck } from "@/components/auth/ContractAcceptance";
import { authCopy } from "@/content/platform/auth-copy";
import fs from "node:fs";
import path from "node:path";
import { root } from "./helpers/pglite";

const noop = () => {};

describe("casillas de condiciones y declaración empresarial", () => {
  it("sin marcar por defecto, con el nombre para el formulario nativo y sin value cuando no lo llevan", () => {
    const t = renderToStaticMarkup(createElement(TermsOfUseCheck, { lang: "es", checked: false, onChange: noop, name: "terms" }));
    expect(t).toContain('name="terms"');
    expect(t).toContain('value="1"');
    expect(t).not.toMatch(/checked(?!=)/); // ningún atributo checked en el HTML
    const b = renderToStaticMarkup(createElement(BusinessDeclarationCheck, { lang: "es", checked: false, onChange: noop, name: "business" }));
    expect(b).toContain('name="business"');
    expect(b).not.toMatch(/checked(?!=)/);
  });

  it.each([
    ["es", "/condiciones/", "/encargo-tratamiento/", "condiciones de uso", "encargo de tratamiento"],
    ["en", "/en/terms/", "/en/dpa/", "terms of use", "data processing agreement"],
  ] as const)("%s: enlaza a las condiciones y al encargo, en pestaña nueva y con aviso para lectores de pantalla", (lang, terms, dpa, t, d) => {
    const html = renderToStaticMarkup(createElement(TermsOfUseCheck, { lang, checked: false, onChange: noop }));
    expect(html).toContain(`href="${terms}"`);
    expect(html).toContain(`href="${dpa}"`);
    expect(html).toContain(t);
    expect(html).toContain(d);
    expect(html.match(/target="_blank"/g)).toHaveLength(2);
    expect(html.match(/rel="noopener noreferrer"/g)).toHaveLength(2);
    expect(html).toContain("sr-only");
  });

  it("los textos: sin «Próximamente», con la declaración B2B y el botón pedido, en inglés y en español", () => {
    const en = authCopy("en");
    const es = authCopy("es");
    expect(en.accept.submit).toBe("Accept and continue");
    expect(es.accept.submit).toBe("Aceptar y continuar");
    expect(es.accept.signOut).toBe("Cerrar sesión");
    expect(en.consent.business).toMatch(/business or professional activity/);
    expect(es.consent.business).toMatch(/actividad empresarial o profesional/);
    for (const c of [en, es]) {
      const all = JSON.stringify([c.consent.business, c.consent.contract.terms, c.consent.contract.dpa, c.validation.termsContinue, c.validation.businessContinue, c.accept.lead, c.signup.legalNote("a", "b", "c"), c.signup.googleNote]);
      expect(all).not.toMatch(/pr[óo]ximamente|coming soon/i);
    }
  });

  it("el formulario de aceptación: un solo botón de envío, salida «cerrar sesión», casillas sin marcar, mismo formulario nativo", () => {
    const src = fs.readFileSync(path.join(root, "src/components/auth/AcceptTermsForm.tsx"), "utf8");
    expect(src).toContain("useState<Record<Field, boolean>>({ terms: false, business: false, privacy: false })");
    expect(src).toContain("copy.accept.submit");
    expect(src).toContain("copy.accept.signOut");
    expect(src).toContain("action={signOut}");
  });

  it("D-072: el alta no lleva casillas de aceptación ni envía marcas en el metadato; muestra la nota informativa", () => {
    const src = fs.readFileSync(path.join(root, "src/components/auth/AuthForm.tsx"), "utf8");
    for (const needle of ["TermsOfUseCheck", "BusinessDeclarationCheck", "TermsAcceptance", "privacy_accepted", "terms_accepted", "business_declared", "TERMS_VERSION", "PRIVACY_POLICY_VERSION", "consent"]) {
      expect(src, needle).not.toContain(needle);
    }
    expect(src).toContain("<SignupLegalNote lang={lang} />");
    const server = fs.readFileSync(path.join(root, "src/server/auth/email-access.ts"), "utf8");
    for (const needle of ["privacy_accepted", "terms_accepted", "business_declared", "raw.consent", "raw.terms", "raw.business"]) expect(server, needle).not.toContain(needle);
  });

  it.each([
    ["es", "/condiciones/", "/encargo-tratamiento/", "/privacidad/", /Cuando confirmes tu correo/],
    ["en", "/en/terms/", "/en/dpa/", "/en/privacy-notice/", /After you confirm your email/],
  ] as const)("%s: la nota del alta enlaza a condiciones, encargo y privacidad en pestaña nueva, sin casillas", (lang, terms, dpa, privacy, lead) => {
    const html = renderToStaticMarkup(createElement(SignupLegalNote, { lang }));
    expect(html).toMatch(lead);
    for (const href of [terms, dpa, privacy]) expect(html).toContain(`href="${href}"`);
    expect(html.match(/target="_blank"/g)).toHaveLength(3);
    expect(html).not.toContain('type="checkbox"');
    expect(html).toContain('data-testid="signup-legal-note"');
  });
});
