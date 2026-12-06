import { describe, expect, it } from "vitest";
import { deliveryNotice, failureNotice } from "@/components/app/team/notice";
import { teamCopy } from "@/content/platform/team-copy";

describe("avisos de la pantalla de usuarios", () => {
  const en = teamCopy("en");
  const es = teamCopy("es");

  it("«sent» es éxito; reinvitar dice que el enlace anterior ya no vale", () => {
    expect(deliveryNotice(en, "sent", "a@acme.test", false)).toEqual({ tone: "success", text: "Invitation sent to a@acme.test." });
    expect(deliveryNotice(en, "sent", "a@acme.test", true)).toMatchObject({ tone: "success", text: expect.stringContaining("previous link no longer works") });
    expect(deliveryNotice(es, "sent", "a@acme.test", true).text).toContain("El anterior ya no vale");
  });

  it("todo lo que no sea «sent» avisa de que la invitación existe pero el correo puede no haber salido, y ofrece reenviar", () => {
    for (const d of ["disabled", "skipped", "failed"] as const) {
      expect(deliveryNotice(en, d, "a@acme.test", false)).toMatchObject({ tone: "warn", text: expect.stringContaining("may not have gone out") });
      expect(deliveryNotice(es, d, "a@acme.test", false).text).toContain("puede que el correo no haya salido");
    }
    expect(deliveryNotice(en, "duplicate", "a@acme.test", false).text).toContain("already sent");
    expect(deliveryNotice(en, "suppressed", "a@acme.test", false).text).toContain("today's limit");
  });

  it("los errores son siempre el texto cerrado de su código; solo «seat_limit» ofrece ver los planes", () => {
    expect(failureNotice(en, "resend_cooldown")).toEqual({ tone: "error", text: en.errors.resend_cooldown, plans: false });
    expect(failureNotice(en, "limit_reached").plans).toBe(false);
    expect(failureNotice(es, "seat_limit")).toEqual({ tone: "error", text: es.errors.seat_limit, plans: true });
    // Un código inesperado nunca deja un texto vacío.
    expect(failureNotice(en, "nope" as never).text).toBe(en.errors.unavailable);
  });
});
