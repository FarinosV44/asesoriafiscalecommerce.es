/**
 * Acciones del seguimiento del alta (D-095) con una sesión de administrador simulada y la base de datos y el correo de mentira. Cada caso sale de
 * un requisito: la entrada se valida ANTES de llegar a la base; cada escritura pasa la identidad del administrador a la función SQL; el correo al
 * cliente sale SOLO si la base dice que hubo un cambio real, nunca al repetir el mismo estado, y no se repite en un reintento (clave con la
 * revisión); el correo no lleva la nota del equipo; los avisos viajan como clave cerrada. (El rechazo de quien no es administrador lo prueba
 * admin-guard.test.ts con las mismas acciones.)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseItemForm, parsePhaseForm, parseTypeForm, REGISTRATION_MESSAGES, registrationReason } from "@/server/admin/registration-form";
import { registrationDedupeKey, renderRegistrationPhaseEmail, sendRegistrationPhaseEmail } from "@/server/registration/phase-email";
import { ADMIN_OK, harness, type Harness } from "./helpers/admin-session";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });
vi.mock("server-only", () => ({}));

let h: Harness;
const mail = vi.hoisted(() => ({ sent: [] as { to: string; subject: string; html: string; text: string; kind: string }[], keys: new Set<string>(), configured: true, claims: [] as { kind: string; dedupeKey: string; userId: string }[] }));
vi.mock("@/lib/supabase/server", () => ({ createSessionClient: () => h.createSessionClient(), createServiceClient: () => h.createServiceClient() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ origin: "https://ecc.test", host: "ecc.test" }), cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {} }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
// Envío de mentira: el registro de email_log con clave única (como la función SQL) y un «Resend» que guarda lo enviado.
vi.mock("@/server/email/account-emails", () => ({
  liveDeliverDeps: () => ({
    isConfigured: () => mail.configured,
    store: {
      claim: async (r: { kind: string; dedupeKey: string; userId: string }) => {
        mail.claims.push({ kind: r.kind, dedupeKey: r.dedupeKey, userId: r.userId });
        if (mail.keys.has(`${r.kind}|${r.dedupeKey}`)) return { id: "", outcome: "duplicate" as const, attempts: 1, createdAt: new Date() };
        mail.keys.add(`${r.kind}|${r.dedupeKey}`);
        return { id: `log-${mail.keys.size}`, outcome: "claimed" as const, attempts: 1, createdAt: new Date("2026-12-08T10:00:00Z") };
      },
      finish: async () => undefined,
    },
    send: async (m: { to: string; subject: string; html: string; text: string; kind: string }) => {
      mail.sent.push(m);
      return { status: "sent" as const, id: "re_1" };
    },
  }),
  runAfterResponse: (t: () => Promise<unknown>) => void t(),
}));

const actions = await import("@/app/admin/(panel)/gestion/actions");

const ADMIN = "00000000-0000-4000-8000-0000000000aa";
const ENG = "11111111-1111-4111-8111-111111111111";
const OWNER = "22222222-2222-4222-8222-222222222222";
const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const digestOf = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return String((e as { digest?: string }).digest ?? e);
  }
  return "ok";
};
const phaseForm = (o: Record<string, string> = {}) => form({ id: ENG, phase: "documents_received", to: "done", on: TODAY, note: "", lang: "es", ...o });

function seed(changed: boolean, revision = 1, statusChanged = changed) {
  h.db.seed("engagements", [
    {
      id: ENG, reference: "ECC-E-2026-0001", status: "accepted", entity_id: "33333333-3333-4333-8333-333333333333", scopes: ["roi-registration"], countries: ["ES"], mode: "direct", collaborator_names: [],
      includes_app: false, starts_on: null, ends_on: null, conflict_checked_at: null, kyc_completed_at: null, engagement_letter_signed_at: null, mandate_signed_at: null, end_reason: null,
      created_at: "2026-12-01T00:00:00Z", entities: { legal_name: "Nordlicht GmbH", billing_owner_id: OWNER },
    },
  ]);
  h.db.on("admin_registration_phase_set", () => [{ o_changed: changed, o_revision: revision, o_status_changed: statusChanged }]);
  h.db.on("admin_registration_item_set", () => true);
  h.db.on("admin_registration_type_set", () => true);
  h.db.on("admin_user_detail", () => ({
    id: OWNER, email: "cliente@example.test", email_confirmed_at: null, last_sign_in_at: null, created_at: "2026-01-01T00:00:00Z", full_name: null, company_name: null,
    country_of_establishment: null, has_vat_number: false, onboarding_step: "done", marketing_consent_at: null, privacy_accepted_at: null, privacy_policy_version: null, subscription: null, cases_total: 0, cases_open: 0,
  }));
}

beforeEach(() => {
  h = harness(ADMIN_OK);
  mail.sent.length = 0;
  mail.keys.clear();
  mail.claims.length = 0;
  mail.configured = true;
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe("setRegistrationPhaseAction", () => {
  it("con un cambio real: escribe con la identidad del administrador y avisa al cliente UNA vez, en el idioma elegido", async () => {
    seed(true, 3);
    const d = await digestOf(actions.setRegistrationPhaseAction(phaseForm({ phase: "roi_requested", note: "Presentado hoy", lang: "en" })));
    expect(d).toContain(`/admin/gestion/${ENG}/?r=reg-fase-ok#seguimiento`);
    expect(h.db.calls.find((c) => c.rpc === "admin_registration_phase_set")?.args).toEqual({
      p_admin: ADMIN, p_admin_email: "admin@example.test", p_engagement: ENG, p_phase: "roi_requested", p_status: "done", p_on: TODAY, p_note: "Presentado hoy",
    });
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0].to).toBe("cliente@example.test");
    expect(mail.sent[0].kind).toBe("registration_phase");
    expect(mail.sent[0].subject).toBe("Registration update: ROI requested (ECC-E-2026-0001)");
    // El titular del registro es el propietario de la cuenta y la clave lleva fase y revisión.
    expect(mail.claims).toEqual([{ kind: "registration_phase", dedupeKey: `registration_phase:${ENG}:roi_requested:3`, userId: OWNER }]);
  });

  it("SIN cambio real (mismo estado, fecha y nota): no hay correo ni se busca al cliente", async () => {
    seed(false, 1);
    const d = await digestOf(actions.setRegistrationPhaseAction(phaseForm()));
    expect(d).toContain("r=reg-sin-cambio");
    expect(mail.sent).toHaveLength(0);
    expect(mail.claims).toHaveLength(0);
    expect(h.db.calls.map((c) => c.rpc)).toEqual(["admin_registration_phase_set"]);
  });

  it("solo cambia la fecha o la nota (el estado sigue igual): se guarda, pero NO se avisa al cliente", async () => {
    seed(true, 4, false);
    const d = await digestOf(actions.setRegistrationPhaseAction(phaseForm({ note: "Fecha corregida" })));
    expect(d).toContain("r=reg-fase-ok-sin-aviso#seguimiento");
    expect(mail.sent).toHaveLength(0);
    expect(mail.claims).toHaveLength(0);
    expect(h.db.calls.map((c) => c.rpc)).toEqual(["admin_registration_phase_set"]);
  });

  it("si leer el encargo para el correo falla, el cambio ya guardado no se deshace ni la acción lanza", async () => {
    seed(true, 2);
    h.db.failing.add("engagements");
    const d = await digestOf(actions.setRegistrationPhaseAction(phaseForm()));
    expect(d).toContain("r=reg-fase-ok-sin-aviso#seguimiento");
    expect(mail.sent).toHaveLength(0);
    expect(h.db.calls.some((c) => c.rpc === "admin_registration_phase_set")).toBe(true);
  });

  it("un encargo en borrador: la base lo rechaza, vuelve la clave propia y no se envía nada ni se busca al cliente", async () => {
    seed(true, 1);
    h.db.on("admin_registration_phase_set", () => {
      throw new Error("registration_engagement_draft");
    });
    const d = await digestOf(actions.setRegistrationPhaseAction(phaseForm()));
    expect(d).toContain("r=reg-borrador#seguimiento");
    expect(mail.sent).toHaveLength(0);
    expect(h.db.calls.map((c) => c.rpc)).toEqual(["admin_registration_phase_set"]);
    for (const [key, rpc] of [["registration_engagement_draft", "admin_registration_type_set"], ["registration_engagement_draft", "admin_registration_item_set"]] as const) {
      h.db.on(rpc, () => {
        throw new Error(key);
      });
    }
    expect(await digestOf(actions.setRegistrationTypeAction(form({ id: ENG, company_type: "eu" })))).toContain("r=reg-borrador#seguimiento");
    expect(await digestOf(actions.setRegistrationItemAction(form({ id: ENG, item: "incorporation", to: "received" })))).toContain("r=reg-borrador#seguimiento");
  });

  it("una fecha fuera de orden cronológico vuelve como su propia clave", async () => {
    seed(true, 1);
    h.db.on("admin_registration_phase_set", () => {
      throw new Error("registration_phase_date_order");
    });
    expect(await digestOf(actions.setRegistrationPhaseAction(phaseForm({ phase: "nif_provisional" })))).toContain("r=reg-fecha-orden#seguimiento");
  });

  it("un reintento del mismo cambio (misma revisión) no manda un segundo correo; otro cambio posterior sí manda el suyo", async () => {
    seed(true, 2);
    await digestOf(actions.setRegistrationPhaseAction(phaseForm()));
    await digestOf(actions.setRegistrationPhaseAction(phaseForm()));
    expect(mail.sent).toHaveLength(1);
    h.db.on("admin_registration_phase_set", () => [{ o_changed: true, o_revision: 3, o_status_changed: true }]);
    await digestOf(actions.setRegistrationPhaseAction(phaseForm({ note: "Nota nueva" })));
    expect(mail.sent).toHaveLength(2);
  });

  it("el correo no lleva la nota del equipo, el nombre de la empresa ni el correo del cliente en el cuerpo", async () => {
    seed(true, 1);
    await digestOf(actions.setRegistrationPhaseAction(phaseForm({ note: "NOTA-INTERNA-XYZ", lang: "es" })));
    const m = mail.sent[0];
    for (const s of [m.subject, m.html, m.text]) expect(s).not.toMatch(/NOTA-INTERNA-XYZ|Nordlicht|cliente@example\.test/);
    expect(m.html).toContain(`/app/servicios/encargos/${ENG}/`);
    expect(m.subject).toBe("Actualización del alta: Documentos recibidos (ECC-E-2026-0001)");
  });

  it("sin correo configurado, el cambio se guarda igual y la pantalla avisa de que no hubo correo", async () => {
    seed(true, 1);
    mail.configured = false;
    const d = await digestOf(actions.setRegistrationPhaseAction(phaseForm()));
    expect(d).toContain("r=reg-fase-ok-sin-aviso");
    expect(mail.sent).toHaveLength(0);
  });

  it("un cliente sin correo no rompe la acción", async () => {
    seed(true, 1);
    h.db.on("admin_user_detail", () => null);
    const d = await digestOf(actions.setRegistrationPhaseAction(phaseForm()));
    expect(d).toContain("r=reg-fase-ok-sin-aviso");
    expect(mail.sent).toHaveLength(0);
  });

  it("la entrada se valida antes de llegar a la base: fase, estado, fecha y nota", async () => {
    seed(true, 1);
    const cases: [Record<string, string>, string][] = [
      [{ phase: "nada" }, "reg-fase"],
      [{ to: "en_curso" }, "reg-fase"],
      [{ on: "2999-01-01" }, "reg-fecha"],
      [{ on: "2026-02-30" }, "reg-fecha"],
      [{ on: "08/12/2026" }, "reg-fecha"],
      [{ note: "a".repeat(301) }, "reg-nota"],
      [{ note: "dos\nlíneas" }, "reg-nota"],
    ];
    for (const [bad, key] of cases) expect(await digestOf(actions.setRegistrationPhaseAction(phaseForm(bad))), JSON.stringify(bad)).toContain(`r=${key}#seguimiento`);
    expect(h.db.calls).toHaveLength(0);
    expect(mail.sent).toHaveLength(0);
  });

  it("un identificador que no es uuid es la 404", async () => {
    const d = await digestOf(actions.setRegistrationPhaseAction(phaseForm({ id: "no-es-uuid" })));
    expect(d.startsWith("NEXT_HTTP_ERROR_FALLBACK;404")).toBe(true);
    expect(h.db.calls).toHaveLength(0);
  });

  it("«hecha» sin fecha usa hoy (Madrid): un solo clic", async () => {
    seed(true, 1);
    await digestOf(actions.setRegistrationPhaseAction(phaseForm({ on: "" })));
    expect(h.db.calls.find((c) => c.rpc === "admin_registration_phase_set")?.args.p_on).toBe(TODAY);
  });

  it("reabrir o «no aplica» no mandan fecha; los errores de la base vuelven como clave cerrada, nunca como su texto", async () => {
    seed(true, 1);
    await digestOf(actions.setRegistrationPhaseAction(phaseForm({ to: "not_applicable", phase: "nif_provisional" })));
    expect(h.db.calls.find((c) => c.rpc === "admin_registration_phase_set")?.args).toMatchObject({ p_status: "not_applicable", p_on: null });
    h.db.on("admin_registration_phase_set", () => {
      throw new Error("registration_phase_order: detalle interno SECRETO");
    });
    const d = await digestOf(actions.setRegistrationPhaseAction(phaseForm({ phase: "nif_definitive" })));
    expect(d).toContain("r=reg-orden#seguimiento");
    expect(d).not.toContain("SECRETO");
    expect(mail.sent).toHaveLength(1); // solo el de la primera llamada (el cambio que sí se guardó)
  });
});

describe("tipo de empresa y documentos", () => {
  it("el tipo se guarda con la identidad del administrador; vacío lo quita; uno desconocido no llega a la base", async () => {
    seed(true);
    expect(await digestOf(actions.setRegistrationTypeAction(form({ id: ENG, company_type: "eu_with_nif" })))).toContain("r=reg-tipo-ok#seguimiento");
    expect(h.db.calls[0]).toEqual({ rpc: "admin_registration_type_set", args: { p_admin: ADMIN, p_admin_email: "admin@example.test", p_engagement: ENG, p_type: "eu_with_nif" } });
    await digestOf(actions.setRegistrationTypeAction(form({ id: ENG, company_type: "" })));
    expect(h.db.calls[1].args.p_type).toBeNull();
    const n = h.db.calls.length;
    expect(await digestOf(actions.setRegistrationTypeAction(form({ id: ENG, company_type: "martian" })))).toContain("r=reg-tipo#seguimiento");
    expect(h.db.calls).toHaveLength(n);
  });

  it("el documento y su estado son de la lista cerrada; el resultado dice si cambió", async () => {
    seed(true);
    expect(await digestOf(actions.setRegistrationItemAction(form({ id: ENG, item: "incorporation", to: "received" })))).toContain("r=reg-documento-ok");
    expect(h.db.calls[0].args).toEqual({ p_admin: ADMIN, p_admin_email: "admin@example.test", p_engagement: ENG, p_item: "incorporation", p_status: "received" });
    h.db.on("admin_registration_item_set", () => false);
    expect(await digestOf(actions.setRegistrationItemAction(form({ id: ENG, item: "incorporation", to: "received" })))).toContain("r=reg-sin-cambio");
    const n = h.db.calls.length;
    for (const bad of [{ item: "inventado", to: "received" }, { item: "incorporation", to: "enviado" }]) {
      expect(await digestOf(actions.setRegistrationItemAction(form({ id: ENG, ...bad }))), JSON.stringify(bad)).toContain("r=reg-documento#seguimiento");
    }
    expect(h.db.calls).toHaveLength(n);
  });
});

describe("correo (plantilla y envío)", () => {
  const input = { engagementId: ENG, reference: "ECC-E-2026-0001", phase: "vies_active" as const, status: "done" as const, on: "2026-12-05" };

  it("en inglés y en español, con la fecha del hito y el enlace al área privada; una fase reabierta o «no aplica» lo dice", () => {
    const en = renderRegistrationPhaseEmail(input, { lang: "en" });
    expect(en.subject).toBe("Registration update: Active in VIES (ECC-E-2026-0001)");
    expect(en.text).toMatch(/Done on 5\sDec\s2026/); // la fecha lleva espacios duros
    const es = renderRegistrationPhaseEmail(input, { lang: "es" });
    expect(es.subject).toBe("Actualización del alta: Activo en VIES (ECC-E-2026-0001)");
    expect(es.text).toMatch(/Hecho el 5\sdic\s2026/);
    for (const m of [en, es]) expect(m.html).toContain(`/app/servicios/encargos/${ENG}/`);
    expect(renderRegistrationPhaseEmail({ ...input, status: "pending", on: null }, { lang: "es" }).text).toMatch(/reabierto/);
    expect(renderRegistrationPhaseEmail({ ...input, status: "not_applicable", on: null }, { lang: "en" }).text).toMatch(/does not apply/);
    // Sin idioma, inglés (D-066).
    expect(renderRegistrationPhaseEmail(input).subject).toMatch(/^Registration update/);
  });

  it("la referencia y el nombre de la fase no pueden meter caracteres raros en el asunto", () => {
    const m = renderRegistrationPhaseEmail({ ...input, reference: "ECC-E-1\r\nBcc: x@y.z" }, { lang: "en" });
    expect(m.subject).not.toMatch(/[\r\n]/);
    expect(m.subject).not.toMatch(/[:@]\s*[a-z]+@/i); // ni cabeceras ni direcciones: solo letras, cifras y guiones de la referencia
  });

  it("sendRegistrationPhaseEmail nunca lanza y no envía sin destinatario válido", async () => {
    const deps = { isConfigured: () => true, store: null, send: async () => ({ status: "sent" as const, id: "x" }) };
    expect(await sendRegistrationPhaseEmail(deps, input, { userId: OWNER, to: "cliente@example.test", revision: 1 })).toBe("disabled");
    const live = (await import("@/server/email/account-emails")).liveDeliverDeps();
    expect(await sendRegistrationPhaseEmail(live, input, { userId: OWNER, to: null, revision: 1 })).toBe("skipped");
    expect(mail.sent).toHaveLength(0);
    expect(registrationDedupeKey(ENG, "vies_active", 4)).toBe(`registration_phase:${ENG}:vies_active:4`);
  });
});

describe("entrada y claves de la pantalla", () => {
  it("parsePhaseForm devuelve la fase validada; las claves de error de la base se traducen a claves cerradas con su mensaje", () => {
    const ok = parsePhaseForm(phaseForm({ note: "  hola  " }), TODAY);
    expect(ok).toEqual({ ok: true, value: { id: ENG, phase: "documents_received", status: "done", on: TODAY, note: "hola", lang: "es" } });
    expect(parseItemForm(form({ id: ENG, item: "apostille", to: "pending" }))).toMatchObject({ ok: true });
    expect(parseTypeForm(form({ id: ENG, company_type: "eu" }))).toEqual({ ok: true, value: { id: ENG, type: "eu" } });
    const cases: [string, string][] = [
      ["registration_phase_order", "reg-orden"], ["registration_phase_reopen", "reg-reabrir"], ["registration_phase_na", "reg-no-aplica"], ["registration_phase_date", "reg-fecha"],
      ["registration_note_invalid", "reg-nota"], ["registration_phases_note_check", "reg-nota"], ["registration_engagement_missing", "reg-no-existe"], ["engagement_closed", "reg-cerrado"],
      ["registration_phase_date_order", "reg-fecha-orden"], ["registration_engagement_draft", "reg-borrador"], ["registration_phase_invalid", "reg-fase"], ["registration_item_invalid", "reg-documento"], ["registration_type_invalid", "reg-tipo"], ["algo raro de postgres", "reg-error"],
    ];
    for (const [msg, key] of cases) {
      expect(registrationReason(msg), msg).toBe(key);
      expect(Object.hasOwn(REGISTRATION_MESSAGES, key), key).toBe(true);
    }
  });
});
