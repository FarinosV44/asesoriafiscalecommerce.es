/**
 * Correo `entity_invite` (src/server/team/invite-email.ts y invite-send.ts): español de España e inglés (D-066), texto de usuario escapado
 * y en una línea, sin datos del invitado, token solo en el enlace, y envío por el camino normal (reserva en email_log, idempotencia,
 * tope diario, sin lanzar nunca, registros sin datos personales).
 */
import { describe, expect, it, vi } from "vitest";
import { generateLinkToken } from "@/lib/security/link-token";
import type { ClaimRequest, DeliverDeps, EmailLogStore } from "@/server/email/deliver";
import type { OutgoingEmail } from "@/server/email/resend";
import { inviteAndNotify, inviteDedupeKey, sendInvitationEmail, INVITE_DAILY_MAX } from "@/server/team/invite-send";
import { renderEntityInviteEmail } from "@/server/team/invite-email";
import { invitationUrl } from "@/server/team/links";
import type { Invited, TeamDb } from "@/server/team/service";

const ENTITY = "11111111-1111-4111-8111-111111111111";
const INVITER = "22222222-2222-4222-8222-222222222222";
const INV_ID = "33333333-3333-4333-8333-333333333333";
const EXPIRES = new Date("2026-12-13T10:30:00Z");
const tok = generateLinkToken();
const url = invitationUrl(tok.token, "https://asesoriafiscalecommerce.es");

const input = (over: object = {}) => ({ companyName: "Acme GmbH", role: "member" as const, inviterName: "Ana Weber", expiresAt: EXPIRES, url, ...over });

describe("plantilla", () => {
  it("español de España: asunto, frase fija con quien invita y la empresa, rol, caducidad en hora de Madrid y botón con el enlace", () => {
    const m = renderEntityInviteEmail(input());
    expect(m.subject).toBe("Te han invitado a unirte a Acme GmbH en European Commerce Compliance");
    expect(m.text).toContain("Ana Weber te ha invitado a unirte a Acme GmbH");
    expect(m.text).toContain("con el rol de miembro");
    expect(m.text).toContain("13 de diciembre de 2026, 11:30 (hora de Madrid)");
    expect(m.text).toContain(url);
    expect(m.html).toContain(`href="${url}"`);
    expect(m.html).toContain("Aceptar la invitación");
    expect(m.text).toContain("no volveremos a escribirte salvo que te inviten de nuevo");
    expect(m.text).not.toContain("tienes una cuenta"); // no es el pie por defecto de los correos de cuenta
  });

  it("inglés natural: asunto, frase, rol, caducidad y pie propios", () => {
    const m = renderEntityInviteEmail(input({ role: "viewer" }), { lang: "en" });
    expect(m.subject).toBe("You've been invited to join Acme GmbH on European Commerce Compliance");
    expect(m.text).toContain("Ana Weber has invited you to join Acme GmbH");
    expect(m.text).toContain("as viewer (read-only)");
    expect(m.text).toContain("13 December 2026, 11:30 (Madrid time)");
    expect(m.text).toContain("Accept the invitation");
    expect(m.text).toContain("It is not marketing");
    expect(m.html).toContain('lang="en"');
    expect(m.text).not.toMatch(/Te han|Hola/);
  });

  it("sin quien invita la frase sigue siendo correcta; el rol cambia el texto de lo que podrá hacer", () => {
    expect(renderEntityInviteEmail(input({ inviterName: null })).text).toContain("Te han invitado a unirte a Acme GmbH en European Commerce Compliance, con el rol de miembro.");
    expect(renderEntityInviteEmail(input({ inviterName: "" }), { lang: "en" }).text).toContain("You have been invited to join Acme GmbH on European Commerce Compliance, as member.");
    expect(renderEntityInviteEmail(input({ role: "admin" })).text).toContain("gestionar a los demás usuarios");
    expect(renderEntityInviteEmail(input({ role: "viewer" })).text).toContain("sin modificarlos");
    expect(renderEntityInviteEmail(input({ role: "viewer" }), { lang: "en" }).text).toContain("but not change it");
  });

  it("el texto de usuario se escapa, va en una línea y se recorta; no puede cambiar el enlace", () => {
    const evil = '<img src=x onerror=alert(1)>"\' & Banco\r\nBcc: x@y.test\u2028Pulsa aquí';
    for (const lang of ["es", "en"] as const) {
      const m = renderEntityInviteEmail(input({ companyName: evil, inviterName: evil }), { lang });
      expect(m.html).not.toContain("<img src=x");
      expect(m.html).toContain("&lt;img");
      expect(m.subject).not.toMatch(/[\r\n\u2028]/);
      expect(m.text).not.toContain("\nBcc:");
      expect((m.html.match(/href="https?:\/\/[^"]*"/g) ?? []).every((h) => /asesoriafiscalecommerce\.es/.test(h))).toBe(true);
    }
    const long = renderEntityInviteEmail(input({ companyName: "E".repeat(500), inviterName: "N".repeat(500) }));
    expect(long.subject.length).toBeLessThan(170);
    expect(long.text).not.toContain("E".repeat(81));
    expect(long.text).not.toContain("N".repeat(61));
    expect(renderEntityInviteEmail(input({ companyName: "   " })).text).toContain("a unirte a una empresa");
    expect(renderEntityInviteEmail(input({ companyName: "" }), { lang: "en" }).text).toContain("join a company on");
  });

  it("no contiene el correo del invitado (no se le pasa) y el token solo aparece dentro del enlace", () => {
    const m = renderEntityInviteEmail(input());
    expect(m.html).not.toMatch(/@example\.test/);
    for (const part of [m.html, m.text]) {
      const without = part.split(url).join("").split(url.replace(/&/g, "&amp;")).join("");
      expect(without).not.toContain(tok.token);
    }
  });
});

interface Sent {
  msg: OutgoingEmail;
}
/** Almacén en memoria con la semántica de email_log_claim: una reserva por clave, tope diario, fallidos reintentables. */
function memoryStore(): EmailLogStore & { rows: Map<string, { status: string; attempts: number }>; claims: ClaimRequest[] } {
  const rows = new Map<string, { status: string; attempts: number }>();
  const claims: ClaimRequest[] = [];
  let n = 0;
  return {
    rows,
    claims,
    async claim(req) {
      claims.push(req);
      const key = `${req.userId}|${req.dedupeKey}`;
      const row = rows.get(key);
      if (row) {
        if (row.status === "failed" && row.attempts < 3) {
          row.attempts++;
          row.status = "pending";
          return { id: key, outcome: "claimed", attempts: row.attempts, createdAt: new Date("2026-12-06T10:00:00Z") };
        }
        return { id: key, outcome: "duplicate", attempts: row.attempts, createdAt: new Date("2026-12-06T10:00:00Z") };
      }
      if ([...rows.keys()].filter((k) => k.startsWith(req.userId)).length >= (req.dailyMax ?? 20)) return { id: "", outcome: "suppressed", attempts: 0, createdAt: new Date() };
      rows.set(key, { status: "pending", attempts: ++n && 1 });
      return { id: key, outcome: "claimed", attempts: 1, createdAt: new Date("2026-12-06T10:00:00Z") };
    },
    async finish(id, result) {
      const row = rows.get(id);
      if (row) row.status = result.status;
    },
  };
}
const mkDeps = (over: Partial<DeliverDeps> = {}) => {
  const store = memoryStore();
  const sent: Sent[] = [];
  const log = vi.fn();
  const deps: DeliverDeps = {
    store,
    isConfigured: () => true,
    send: async (msg) => {
      sent.push({ msg });
      return { status: "sent", id: `re_${sent.length}` };
    },
    log,
    ...over,
  };
  return { deps, store, sent, log };
};
const invited = (over: Partial<Invited> = {}): Invited => ({
  invitationId: INV_ID,
  entityId: ENTITY,
  role: "member",
  expiresAt: EXPIRES.toISOString(),
  sendCount: 1,
  resend: false,
  email: "guest@example.test",
  token: tok.token,
  url,
  ...over,
});
const ctx = { inviterId: INVITER, inviterName: "Ana Weber", companyName: "Acme GmbH", origin: "https://asesoriafiscalecommerce.es" };

describe("envío por el camino normal de correos", () => {
  it("reserva en email_log a nombre de quien invita (kind entity_invite, clave por invitación y envío), envía con Idempotency-Key y anota el resultado", async () => {
    const { deps, store, sent } = mkDeps();
    expect(await sendInvitationEmail(deps, invited(), ctx)).toBe("sent");
    expect(store.claims).toEqual([{ userId: INVITER, kind: "entity_invite", dedupeKey: inviteDedupeKey(INV_ID, 1), dailyMax: INVITE_DAILY_MAX, to: "guest@example.test", render: expect.any(Function) }]);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.msg).toMatchObject({ to: "guest@example.test", kind: "entity_invite", idempotencyKey: expect.stringMatching(/^ecc-/) });
    expect(sent[0]!.msg.text).toContain(url);
    expect([...store.rows.values()][0]!.status).toBe("sent");
  });

  it("repetir el mismo envío no vuelve a mandar nada; reinvitar (otro sendCount) sí; el idioma se respeta", async () => {
    const { deps, sent } = mkDeps();
    expect(await sendInvitationEmail(deps, invited(), ctx)).toBe("sent");
    expect(await sendInvitationEmail(deps, invited(), ctx)).toBe("duplicate");
    expect(sent).toHaveLength(1);
    expect(await sendInvitationEmail(deps, invited({ sendCount: 2 }), { ...ctx, lang: "en" })).toBe("sent");
    expect(sent).toHaveLength(2);
    expect(sent[1]!.msg.subject).toMatch(/^You've been invited/);
  });

  it("un envío fallido se puede reintentar (hasta 3 veces) con la misma clave", async () => {
    let fail = true;
    const { deps, sent } = mkDeps({
      send: async (msg) => {
        sent2.push(msg);
        return fail ? { status: "failed", reason: "http" } : { status: "sent", id: "re_ok" };
      },
    });
    const sent2: OutgoingEmail[] = [];
    expect(await sendInvitationEmail(deps, invited(), ctx)).toBe("failed");
    fail = false;
    expect(await sendInvitationEmail(deps, invited(), ctx)).toBe("sent");
    expect(sent2).toHaveLength(2);
    expect(sent).toHaveLength(0);
  });

  it("tope diario por persona que invita: pasado el tope, «suppressed» y no se envía", async () => {
    const { deps, sent } = mkDeps();
    for (let n = 0; n < INVITE_DAILY_MAX; n++) expect(await sendInvitationEmail(deps, invited({ invitationId: `${n}`.padStart(8, "0") + INV_ID.slice(8) }), ctx)).toBe("sent");
    expect(await sendInvitationEmail(deps, invited({ invitationId: "ffffffff" + INV_ID.slice(8) }), ctx)).toBe("suppressed");
    expect(sent).toHaveLength(INVITE_DAILY_MAX);
  });

  it("sin Resend o sin registro de envíos no se manda; sin destinatario válido se salta; nunca lanza y los registros no llevan datos", async () => {
    const off = mkDeps({ isConfigured: () => false });
    expect(await sendInvitationEmail(off.deps, invited(), ctx)).toBe("disabled");
    const noStore = mkDeps({ store: null });
    expect(await sendInvitationEmail(noStore.deps, invited(), ctx)).toBe("disabled");
    const bad = mkDeps();
    expect(await sendInvitationEmail(bad.deps, invited({ email: "no-es-correo" }), ctx)).toBe("skipped");
    const boom = mkDeps({ send: () => Promise.reject(new Error("boom guest@example.test")) });
    expect(await sendInvitationEmail(boom.deps, invited(), ctx)).toBe("failed");
    for (const { log } of [off, noStore, bad, boom]) {
      const logged = JSON.stringify(log.mock.calls);
      expect(logged).not.toContain("guest@example.test");
      expect(logged).not.toContain(tok.token);
      expect(logged).not.toContain("Acme");
    }
  });
});

describe("invitar y avisar", () => {
  const rpcOk = (over: object = {}): TeamDb => ({
    rpc: vi.fn(async () => ({ data: { id: INV_ID, entity_id: ENTITY, role: "viewer", expires_at: EXPIRES.toISOString(), send_count: 1, resend: false, ...over }, error: null })),
  });

  it("crea la invitación, manda el correo con el enlace y NO devuelve ni el token ni el enlace ni el correo", async () => {
    const { deps, sent } = mkDeps();
    const team = { db: rpcOk(), newToken: () => tok };
    const r = await inviteAndNotify(team, deps, { entityId: ENTITY, email: " Guest@Example.TEST ", role: "viewer" }, ctx);
    expect(r).toEqual({ invitationId: INV_ID, role: "viewer", expiresAt: EXPIRES.toISOString(), resend: false, delivery: "sent" });
    expect(JSON.stringify(r)).not.toContain(tok.token);
    expect(sent[0]!.msg.to).toBe("guest@example.test");
    expect(sent[0]!.msg.text).toContain(`/invitacion/${tok.token}/`);
    expect(sent[0]!.msg.text).toContain("con el rol de solo lectura");
  });

  it("si la invitación falla (sin permiso, plazas), no se envía ningún correo y el error se propaga", async () => {
    const { deps, sent } = mkDeps();
    const denied: TeamDb = { rpc: async () => ({ data: null, error: { message: "plan_limit:seats" } }) };
    await expect(inviteAndNotify({ db: denied }, deps, { entityId: ENTITY, email: "a@b.test", role: "viewer" }, ctx)).rejects.toMatchObject({ code: "seat_limit" });
    expect(sent).toHaveLength(0);
  });

  it("si el correo falla, la invitación existe y se informa del resultado (no se lanza)", async () => {
    const { deps } = mkDeps({ send: async () => ({ status: "failed", reason: "timeout" }) });
    const r = await inviteAndNotify({ db: rpcOk({ send_count: 2, resend: true }), newToken: () => tok }, deps, { entityId: ENTITY, email: "a@b.test", role: "viewer" }, ctx);
    expect(r).toMatchObject({ resend: true, delivery: "failed" });
  });
});
