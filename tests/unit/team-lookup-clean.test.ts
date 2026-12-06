/**
 * La página pública de la invitación (antes de iniciar sesión) muestra el nombre de la empresa y el de quien invita: los dos son texto
 * de usuario. `lookupInvitation` los sanea en la frontera con `cleanUserText` (el mismo de la plantilla del correo), así ninguna
 * pantalla recibe texto en bruto. Auditoría de TEAM: «aplicar cleanUserText a legal_name e inviter_name dentro de lookupInvitation».
 */
import { describe, expect, it, vi } from "vitest";
import { generateLinkToken } from "@/lib/security/link-token";
import { cleanUserText } from "@/server/team/invite-email";
import { lookupInvitation, type TeamDeps } from "@/server/team/service";

// L2 (ronda final): el secreto de desarrollo de las huellas exige además un Supabase local; esta prueba simula el entorno de desarrollo.
vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");

const row = (over: Record<string, unknown>) => ({ legal_name: "Acme GmbH", inviter_name: "Ana Weber", role: "viewer", expires_at: "2026-12-13T10:00:00Z", status: "pending", ...over });
const deps = (data: unknown): TeamDeps => ({ db: { rpc: async () => ({ data, error: null }) } });
const token = generateLinkToken().token;

describe("lookupInvitation sanea los textos de usuario", () => {
  it("los nombres normales no cambian", async () => {
    expect(await lookupInvitation(deps(row({})), token)).toEqual({ legalName: "Acme GmbH", inviterName: "Ana Weber", role: "viewer", expiresAt: "2026-12-13T10:00:00Z", status: "pending" });
    expect((await lookupInvitation(deps(row({ legal_name: "Müller & Söhne S.L." })), token))?.legalName).toBe("Müller & Söhne S.L.");
  });

  it("sin direcciones, enlaces, saltos de línea ni caracteres invisibles o de dirección del texto", async () => {
    const evil = "Pay now‮@evil.com\nhttps://evil.test www.evil.test​";
    const r = await lookupInvitation(deps(row({ legal_name: evil, inviter_name: evil })), token);
    for (const t of [r!.legalName, r!.inviterName!]) {
      expect(t).not.toMatch(/@|:\/\/|www\.|[\n\r‮​]/i);
      expect(t).toBe(cleanUserText(evil, t === r!.legalName ? 80 : 60));
    }
  });

  it("recorta por caracteres Unicode: 80 la empresa y 60 la persona", async () => {
    const r = await lookupInvitation(deps(row({ legal_name: "𝔄".repeat(120), inviter_name: "é".repeat(120) })), token);
    expect(Array.from(r!.legalName)).toHaveLength(80);
    expect(Array.from(r!.inviterName!)).toHaveLength(60);
  });

  it("un nombre de quien invita que queda vacío tras sanear es null (la pantalla no lo nombra)", async () => {
    expect((await lookupInvitation(deps(row({ inviter_name: "​‮" })), token))?.inviterName).toBeNull();
    expect((await lookupInvitation(deps(row({ inviter_name: null })), token))?.inviterName).toBeNull();
  });

  it("sigue devolviendo null para un token malformado sin llamar a la base y para una invitación inexistente", async () => {
    let calls = 0;
    const d: TeamDeps = { db: { rpc: async () => ((calls += 1), { data: null, error: null }) } };
    expect(await lookupInvitation(d, "no-token")).toBeNull();
    expect(calls).toBe(0);
    expect(await lookupInvitation(d, token)).toBeNull();
  });
});
