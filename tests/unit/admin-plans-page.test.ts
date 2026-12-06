/**
 * Página /admin/planes/ (U8b) renderizada de verdad con el administrador simulado y datos de mentira: estructura accesible,
 * avisos de límites frente al cobro, tablas con su contenedor de desplazamiento y que no se pinte nada fuera de lo conocido.
 */
import { renderToReadableStream } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_OK, NOW_S, harness, type Harness } from "./helpers/admin-session";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });
vi.mock("server-only", () => ({}));

let h: Harness;
const st = vi.hoisted(() => ({ client: null as unknown, billing: false }));
vi.mock("@/lib/supabase/server", () => ({ createSessionClient: () => h.createSessionClient(), createServiceClient: () => h.createServiceClient() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {} }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), connection: async () => {} }));
vi.mock("@/server/billing/stripe", async (orig) => ({ ...(await orig<typeof import("@/server/billing/stripe")>()), stripe: () => st.client, billingEnabled: () => st.billing }));

const { default: AdminPlans } = await import("@/app/admin/(panel)/planes/page");

const U1 = "11111111-1111-4111-8111-111111111111";
const render = async (searchParams: Record<string, string> = {}) => {
  const stream = await renderToReadableStream(await AdminPlans({ searchParams: Promise.resolve(searchParams) }));
  await stream.allReady;
  return (await new Response(stream).text()).replaceAll("<!-- -->", "");
};

function seed(opts: { enforce: boolean }) {
  h.db
    .on("admin_list_plan_config", () => [{ plan_id: "control", limits: { entities: 5, seats: null }, updated_at: "2026-12-04T10:00:00Z" }])
    .on("admin_list_user_overrides", () => [
      { user_id: U1, email: "ana@example.org", plan_override: "empresa", limits: { storageMb: 20000 }, note: "Acuerdo piloto <b>x</b>", expires_at: "2020-01-01T00:00:00Z", updated_at: "2026-12-04T10:00:00Z" },
    ])
    .on("admin_get_billing_enforcement", () => opts.enforce)
    .seed("billing_config", [{ id: true, enforce_limits: opts.enforce }])
    .seed("stripe_webhook_events", [{ event_id: "evt_1Pabcdefghij", type: "invoice.paid", status: "failed", attempts: 2, last_error: "boom", received_at: "2026-12-04T10:00:00Z", updated_at: "2026-12-04T10:00:00Z" }])
    .seed("billing_discrepancies", [{ id: "d1", user_id: U1, stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1", kind: "state_mismatch", detail: { fields: [{ field: "status", local: "active", stripe: "canceled" }] }, status: "open", detected_at: "2026-12-04T10:00:00Z" }]);
}

beforeEach(() => {
  h = harness(ADMIN_OK);
  st.client = null;
  st.billing = false;
});

describe("/admin/planes/", () => {
  it("pinta límites por plan, cortesías y desajustes, y deja la fila de auditoría de la vista", async () => {
    seed({ enforce: false });
    const html = await render();
    for (const id of ["limites", "planes", "plan-free", "plan-control", "plan-empresa", "cortesias", "desajustes"]) expect(html, id).toContain(`id="${id}`);
    expect(html).toContain("ana@example.org");
    expect(html).toContain("caducada");
    expect(html).toContain("evt_1Pabcdefghij");
    expect(html).toContain("Estado distinto al de Stripe");
    // El detalle del desajuste se resume por campos, nunca como JSON.
    expect(html).not.toContain("&quot;field&quot;");
    expect(h.db.table("admin_audit_log")[0]).toMatchObject({ action: "plans.view", path: "/admin/planes/" });
  });

  it("el motivo de una cortesía se escapa (sin HTML ni script inyectado)", async () => {
    seed({ enforce: false });
    const html = await render();
    expect(html).not.toContain("<b>x</b>");
    expect(html).toContain("&lt;b&gt;x&lt;/b&gt;");
  });

  it("las tablas van dentro de un contenedor con desplazamiento horizontal (375 px) y con cabeceras de columna", async () => {
    seed({ enforce: false });
    const html = await render();
    const tables = html.match(/<table>/g) ?? [];
    expect(tables.length).toBe(3);
    expect(html.match(/<div class="[^"]*overflow-x-auto[^"]*"><table>/g)?.length).toBe(3);
    expect(html.match(/<th scope="col"/g)?.length).toBeGreaterThanOrEqual(15);
  });

  it("cada campo tiene su etiqueta y cada botón de una fila dice a qué cuenta o evento se refiere", async () => {
    seed({ enforce: false });
    const html = await render();
    expect(html).toMatch(/<label[^>]*><span[^>]*>Correo de la cuenta<\/span><input type="email" required=""[^>]*name="email"/);
    expect(html).toMatch(/<label[^>]*><span[^>]*>Motivo[^<]*<\/span><textarea(?=[^>]*required="")(?=[^>]*name="note")/);
    expect(html).toContain("la cortesía de ana@example.org</span>");
    expect(html).toContain("Reprocesar<span class=\"sr-only\"> evt_1Pabcdefghij</span>");
    expect(html).not.toMatch(/<input[^>]*name="(email|note|expires)"[^>]*type="hidden"/);
  });

  it("límites encendidos con el cobro apagado: aviso grave y el botón apaga; sin confirmación que pedir", async () => {
    seed({ enforce: true });
    const html = await render();
    expect(html).toContain("los topes de Gratis y nadie puede ampliar el plan");
    expect(html).toContain("Apagar los límites");
    expect(html).not.toContain('name="confirm"');
  });

  it("límites apagados con el cobro apagado: el botón enciende y pide la confirmación expresa", async () => {
    seed({ enforce: false });
    const html = await render();
    expect(html).toContain("Encender los límites");
    expect(html).toContain('name="confirm"');
    expect(html).not.toContain("nadie puede ampliar el plan. Apaga");
  });

  it("cobro abierto con límites apagados: aviso, y encender no pide confirmación", async () => {
    st.billing = true;
    seed({ enforce: false });
    const html = await render();
    expect(html).toContain("se cobra, pero los topes aún no se aplican");
    expect(html).not.toContain('name="confirm"');
  });

  it("sin Stripe, los botones de comprobar y reprocesar están desactivados y se dice por qué", async () => {
    seed({ enforce: false });
    const html = await render();
    expect(html).toContain("Stripe no está configurado en este entorno");
    expect(html).toMatch(/<button type="submit" disabled=""[^>]*>Comprobar ahora/);
  });

  it("el aviso de resultado solo pinta claves conocidas, con las cifras acotadas", async () => {
    seed({ enforce: false });
    expect(await render({ r: "comprobado", n: "12", d: "2", e: "0" })).toContain("12 suscripciones revisadas, 2 desajustes y 0 errores. No se ha corregido ninguna suscripción");
    expect(await render({ r: "comprobado", n: "-5", d: "1e9", e: "x" })).toContain("0 suscripciones revisadas, 0 desajustes y 0 errores");
    const evil = await render({ r: "<script>alert(1)</script>" });
    expect(evil).not.toContain("<script>alert(1)");
    expect(await render({ r: "constructor" })).not.toContain("mb-4 border p-3");
    expect(await render({ r: "limite" })).toContain("role=\"alert\"");
  });

  it("sin cortesías ni desajustes muestra los estados vacíos", async () => {
    h.db.on("admin_list_plan_config", () => []).on("admin_list_user_overrides", () => []).on("admin_get_billing_enforcement", () => false);
    const html = await render();
    expect(html).toContain("Ninguna cortesía concedida");
    expect(html).toContain("Ningún desajuste abierto.");
    expect(html).toContain("Ningún evento pendiente.");
    expect(html.match(/<table>/g)).toBeNull();
  });
});

describe("/admin/planes/ tras la auditoría de seguridad", () => {
  const withRiskyData = () => {
    seed({ enforce: false });
    h.db.seed("billing_discrepancies", [
      { id: "d2", user_id: U1, stripe_customer_id: "cus_2", stripe_subscription_id: null, kind: "duplicate_live", detail: { subscriptions: ["sub_1AAAAAAAAAAA", "sub_1BBBBBBBBBBB", "<script>alert(1)</script>", "cus_notasub1234"], local_subscription: "sub_1AAAAAAAAAAA" }, status: "open", detected_at: "2026-12-05T10:00:00Z" },
    ]);
    h.db.seed("stripe_webhook_events", [
      { event_id: "evt_2Pabcdefghij", type: "invoice.paid", status: "failed", attempts: 3, last_error: "connection refused: password=hunter2", received_at: "2026-12-04T11:00:00Z", updated_at: "2026-12-04T11:00:00Z" },
      { event_id: "evt_3Pabcdefghij", type: "invoice.paid", status: "failed", attempts: 3, last_error: "No such customer 'ana@example.org' <b>x</b>", received_at: "2026-12-04T12:00:00Z", updated_at: "2026-12-04T12:00:00Z" },
      { event_id: "evt_4Pabcdefghij", type: "checkout.session.completed", status: "failed", attempts: 8, last_error: "service_payment_amount_mismatch", received_at: "2026-12-04T13:00:00Z", updated_at: "2026-12-04T13:00:00Z" },
    ]);
  };

  it("un duplicate_live enseña las suscripciones de Stripe implicadas (solo ids con forma de sub_…) y la local", async () => {
    withRiskyData();
    const html = await render();
    expect(html).toContain("sub_1AAAAAAAAAAA");
    expect(html).toContain("sub_1BBBBBBBBBBB");
    expect(html).toContain("Dos suscripciones vivas");
    expect(html).not.toContain("<script>alert(1)");
    expect(html).not.toContain("cus_notasub1234");
  });

  it("un duplicate_live escrito por el webhook (kept_subscription / other_subscription) también enseña sus ids (auditoría N2)", async () => {
    seed({ enforce: false });
    h.db.seed("billing_discrepancies", [
      { id: "d3", user_id: U1, stripe_customer_id: "cus_3", stripe_subscription_id: null, kind: "duplicate_live", detail: { kept_subscription: "sub_1KEPTKEPTKEPT", other_subscription: "<b>x</b>" }, status: "open", detected_at: "2026-12-05T10:00:00Z" },
    ]);
    const html = await render();
    expect(html).toContain("sub_1KEPTKEPTKEPT");
    expect(html).toContain("(la de la cuenta)");
    expect(html).not.toContain("<b>x</b>");
  });

  it("el último error de un evento nunca se pinta tal cual: solo una etiqueta cerrada", async () => {
    withRiskyData();
    const html = await render();
    expect(html).not.toContain("hunter2");
    expect(html).not.toContain("ana@example.org'");
    expect(html).not.toContain("No such customer");
    expect(html).toContain("connection refused");
    expect(html).toContain("service_payment_amount_mismatch");
    expect(html).not.toMatch(/<b>x<\/b>/);
  });

  it("cada desajuste y cada evento tienen su formulario de resolver y de descartar, con motivo obligatorio y botones con nombre", async () => {
    withRiskyData();
    const html = await render();
    expect(html.match(/<input type="hidden" name="id" value="(d1|d2)"/g)?.length ?? html.match(/name="id"/g)?.length).toBeGreaterThanOrEqual(2);
    expect(html).toMatch(/<button[^>]*name="resolution"[^>]*value="repaired"|<button[^>]*value="repaired"[^>]*name="resolution"/);
    expect(html).toMatch(/<button[^>]*name="resolution"[^>]*value="ignored"|<button[^>]*value="ignored"[^>]*name="resolution"/);
    expect(html.match(/<input(?=[^>]*required="")(?=[^>]*name="reason")/g)?.length).toBeGreaterThanOrEqual(5);
    expect(html).toContain("Descartar<span class=\"sr-only\"> evt_2Pabcdefghij</span>");
    expect(html).toMatch(/<label[^>]*><span class="sr-only">Motivo del descarte de evt_2Pabcdefghij<\/span>/);
  });

  it("el selector de fecha de una cortesía empieza HOY EN MADRID, no hoy en UTC", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const pinned = new Date("2026-12-05T23:30:00Z");
      vi.setSystemTime(pinned);
      // El TOTP del administrador, un minuto antes del reloj fijado (no del real): si no, pasado ese instante real la sesión
      // parece del futuro, la guarda la rechaza y la página redirige.
      h = harness({ ...ADMIN_OK, totpAgeS: NOW_S - Math.floor(pinned.getTime() / 1000) + 60 });
      seed({ enforce: false });
      expect(await render()).toMatch(/<input(?=[^>]*type="date")(?=[^>]*min="2026-12-06")/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("los avisos de «límites encendidos» y «apagados» solo salen si el estado real lo confirma", async () => {
    seed({ enforce: false });
    expect(await render({ r: "limites-on" })).not.toContain("Límites activados");
    expect(await render({ r: "limites-off" })).toContain("Límites apagados");
    h.db.on("admin_get_billing_enforcement", () => true);
    expect(await render({ r: "limites-on" })).toContain("Límites activados");
    expect(await render({ r: "limites-off" })).not.toContain("Límites apagados");
  });

  it("los avisos nuevos (cuenta propia, de personal, sin confirmar, resolver, descartar) tienen su texto", async () => {
    seed({ enforce: false });
    for (const [key, text] of [
      ["cortesia-propia", "tu propia cuenta"],
      ["cortesia-personal", "cuenta de personal"],
      ["cortesia-sin-confirmar", "no ha confirmado"],
      ["desajuste-resuelto", "Desajuste marcado como resuelto"],
      ["desajuste-ignorado", "Desajuste ignorado"],
      ["desajuste-sin-cambio", "ya no estaba abierto"],
      ["evento-descartado", "Evento descartado"],
      ["evento-sin-cambio", "ya no se puede descartar"],
    ] as const) expect(await render({ r: key }), key).toContain(text);
  });

  it("la comprobación en seco dice lo que escribe de verdad", async () => {
    seed({ enforce: false });
    const html = await render({ r: "comprobado", n: "3", d: "1", e: "0" });
    expect(html).toContain("No se ha corregido ninguna suscripción");
    expect(html).toContain("marcas de última comprobación");
    expect(html).not.toContain("No se ha corregido nada.");
    // Y el panel lo explica antes de pulsar.
    expect(html).toMatch(/No corrige ninguna suscripción[^<]*(marca|informe)/);
  });
});
