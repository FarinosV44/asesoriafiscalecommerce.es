import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { sessionMfaState } from "@/lib/supabase/mfa-session";

/** Una sesión anónima de Supabase (`signInAnonymously`) es un JWT `authenticated` sin cuenta: no entra en el área privada. */
function client(user: Record<string, unknown> | null): SupabaseClient {
  return {
    auth: {
      getUser: async () => ({ data: { user } }),
      getClaims: async () => ({ data: { claims: { aal: "aal1", amr: [], session_id: "s1" } } }),
    },
  } as unknown as SupabaseClient;
}

describe("sessionMfaState y las sesiones anónimas", () => {
  it("is_anonymous = true se trata como «sin sesión»", async () => {
    expect(await sessionMfaState(client({ id: "u1", is_anonymous: true, factors: [] }))).toBeNull();
  });
  it("una sesión normal sigue pasando", async () => {
    expect(await sessionMfaState(client({ id: "u1", is_anonymous: false, email: "a@b.es", factors: [] }))).toMatchObject({ user: { id: "u1" }, blocked: false });
    expect(await sessionMfaState(client({ id: "u1", email: "a@b.es" }))).not.toBeNull();
  });
});
