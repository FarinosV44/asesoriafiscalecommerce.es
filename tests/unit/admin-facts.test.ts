/**
 * loadAdminFacts (R2, info): un error de PostgREST al leer la fila de staff cierra igual que «no es personal» (staff null), pero
 * se registra aparte y sin datos personales.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadAdminFacts } from "@/server/admin/facts";
import type { SessionMfaState } from "@/lib/supabase/mfa-session";

const state = { user: { id: "11111111-2222-4333-8444-555555555555", email: "persona@example.test", email_confirmed_at: "2026-01-01T00:00:00Z", factors: [] }, aal: "aal2", amr: [] } as unknown as SessionMfaState;
const session = (result: { data: unknown; error: unknown }) =>
  ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => result }) }) }) }) as unknown as SupabaseClient;

afterEach(() => vi.restoreAllMocks());

describe("loadAdminFacts: fallo al leer staff", () => {
  it("devuelve staff null (cierra) y registra el código de error sin ids ni correos", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const facts = await loadAdminFacts(session({ data: { role: "admin", active: true, totp_factor_id: "f1" }, error: { code: "42P01", message: "relation public.staff persona@example.test does not exist" } }), state, {});
    expect(facts.staff).toBeNull();
    expect(err).toHaveBeenCalledTimes(1);
    const line = String(err.mock.calls[0][0]);
    expect(line).toContain("42P01");
    expect(line).not.toContain("persona@example.test");
    expect(line).not.toContain(state.user.id);
  });

  it("sin error y sin fila no registra nada (es un cliente); con fila la devuelve", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await loadAdminFacts(session({ data: null, error: null }), state, {})).staff).toBeNull();
    expect((await loadAdminFacts(session({ data: { role: "admin", active: true, totp_factor_id: "f1" }, error: null }), state, {})).staff).toEqual({ role: "admin", active: true, totpFactorId: "f1" });
    expect(err).not.toHaveBeenCalled();
  });
});
