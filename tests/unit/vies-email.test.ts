import { describe, expect, it } from "vitest";
import { maskVat, parseViesAlert, renderViesClientEmail, renderViesTeamEmail, viesDedupeKey, type ViesAlert } from "@/server/vies/vies-email";

const alert = (over: Partial<ViesAlert> = {}): ViesAlert => ({
  id: "11111111-1111-4111-8111-111111111111",
  country: "ES",
  number: "B12345678",
  status: "not_active",
  previous_status: "active",
  status_changed_at: "2026-12-08T10:30:00.000Z",
  lang: "es",
  entity_id: "22222222-2222-4222-8222-222222222222",
  entity_name: "Nordlicht GmbH",
  recipients: [{ user_id: "33333333-3333-4333-8333-333333333333", email: "a@example.test", name: "Ana" }],
  ...over,
});

describe("correos de la Vigilancia VIES", () => {
  it("el del cliente lleva el número, los dos estados y la fecha de Madrid, en el idioma guardado", () => {
    const es = renderViesClientEmail(alert(), "Ana", { lang: "es" });
    expect(es.subject).toBe("VIES: ESB12345678 ahora figura como no activo");
    expect(es.text).toMatch(/ESB12345678/);
    expect(es.text).toMatch(/Activo en el VIES/);
    expect(es.text).toMatch(/No activo en el VIES/);
    expect(es.text).toMatch(/8 de diciembre de 2026, 11:30 \(hora de Madrid\)/);
    expect(es.html).toContain("/app/vies/");
    const en = renderViesClientEmail(alert({ status: "active", previous_status: "not_active" }), null, { lang: "en" });
    expect(en.subject).toBe("VIES: ESB12345678 is now active");
    expect(en.text).toMatch(/8 December 2026, 11:30 \(Madrid time\)/);
    expect(en.text).toMatch(/^Hello,/m);
  });

  it("Grecia se escribe con el prefijo EL del VIES", () => {
    expect(renderViesClientEmail(alert({ country: "GR", number: "123456789" }), null, { lang: "en" }).subject).toBe("VIES: EL123456789 is now not active");
  });

  it("el del equipo va en español, con el número enmascarado y sin el completo", () => {
    const m = renderViesTeamEmail(alert());
    expect(m.subject).toBe("VIES: cambio en ESB1***78 (No activo en el VIES)");
    expect(`${m.html}${m.text}`).not.toContain("B12345678");
    expect(m.text).toContain("Nordlicht GmbH");
    expect(m.html).toContain("/admin/usuarios/33333333-3333-4333-8333-333333333333/");
  });

  it("el nombre de la empresa (texto del cliente) se escapa y no puede colar enlaces ni HTML", () => {
    const evil = alert({ entity_name: '<script>alert(1)</script> http://evil.example/x user@evil.example' });
    for (const m of [renderViesClientEmail(evil, "<b>Ana</b>", { lang: "en" }), renderViesTeamEmail(evil)]) {
      expect(m.html).not.toContain("<script>");
      expect(m.html).not.toContain("<b>Ana</b>");
      expect(m.html).not.toMatch(/href="https?:\/\/evil\.example/);
      expect(m.subject).not.toMatch(/[\r\n]/);
    }
  });

  it("maskVat deja el principio y el final", () => {
    expect(maskVat("ES", "B12345678")).toBe("ESB1***78");
    expect(maskVat("GR", "123456789")).toBe("EL12***89");
    expect(maskVat("ES", "1")).toBe("ES***"); // muy corto: solo el país
  });

  it("la clave de reserva es única por número, cambio y persona; y estable para el mismo cambio", () => {
    const k = (changed: string, who?: string) => viesDedupeKey("w1", changed, "client", who);
    expect(k("2026-12-08T10:30:00Z", "u1xxxxxx")).toBe(k("2026-12-08T10:30:00Z", "u1xxxxxx"));
    expect(k("2026-12-08T10:30:00Z", "u1xxxxxx")).not.toBe(k("2026-12-09T10:30:00Z", "u1xxxxxx"));
    expect(k("2026-12-08T10:30:00Z", "u1xxxxxx")).not.toBe(k("2026-12-08T10:30:00Z", "u2xxxxxx"));
    expect(viesDedupeKey("w1", "2026-12-08T10:30:00Z", "team")).not.toBe(k("2026-12-08T10:30:00Z"));
    expect(k("2026-12-08T10:30:00Z", "u1xxxxxx").length).toBeLessThanOrEqual(200);
  });

  it("parseViesAlert acepta la forma de la base y descarta lo que no la cumple", () => {
    const ok = { ...alert(), recipients: [{ user_id: "u", email: "a@example.test", name: null }, { user_id: 5 }, null] };
    const parsed = parseViesAlert(ok);
    expect(parsed?.recipients).toEqual([{ user_id: "u", email: "a@example.test", name: null }]);
    expect(parseViesAlert(null)).toBeNull();
    expect(parseViesAlert({ ...ok, status: "valid" })).toBeNull();
    expect(parseViesAlert({ ...ok, status_changed_at: "ayer" })).toBeNull();
    expect(parseViesAlert({ ...ok, previous_status: "otra" })).toBeNull();
    expect(parseViesAlert({ ...ok, lang: "fr" })?.lang).toBe("en");
  });
});
