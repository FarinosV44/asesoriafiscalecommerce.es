import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const E = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const C = "bbbbbbbb-bbbb-4bbb-8bbb-000000000002";
const U = "cccccccc-cccc-4ccc-8ccc-000000000003";

const h = vi.hoisted(() => ({
  order: [] as string[],
  originOk: true,
  session: true,
  memberRole: "member" as string | null,
  limitOk: true,
  country: "DE",
  rpc: { data: "bbbbbbbb-bbbb-4bbb-8bbb-000000000002" as unknown, error: null as unknown },
  caseRow: { id: "bbbbbbbb-bbbb-4bbb-8bbb-000000000002", status: "requested" } as unknown,
  insertError: null as unknown,
  inserts: [] as unknown[],
  caseFilters: [] as Array<[string, unknown]>,
  notified: [] as unknown[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => h.order.push("revalidate") }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("404"); }, redirect: () => { throw new Error("redirect"); } }));
vi.mock("@/server/request-origin", () => ({
  assertSameOrigin: async () => {
    h.order.push("origin");
    if (!h.originOk) throw new Error("404");
  },
}));
vi.mock("@/server/auth/limiters", () => ({
  allowServiceRequest: () => {
    h.order.push("limiter");
    return h.limitOk;
  },
  allowCaseMessage: () => {
    h.order.push("limiter");
    return h.limitOk;
  },
}));
vi.mock("@/server/email/account-emails", () => ({
  liveDeliverDeps: () => ({}),
  runAfterResponse: (task: () => Promise<unknown>) => void task(),
}));
vi.mock("@/server/services/notify", () => ({
  notifyTeamCaseOpened: async (_d: unknown, i: unknown) => {
    h.notified.push(i);
    return "sent";
  },
}));

const supabase = {
  from: (table: string) => {
    if (table === "entity_members") {
      return {
        select: () => ({
          eq: async () => {
            h.order.push("membership");
            return { data: h.memberRole ? [{ role: h.memberRole, entities: { id: E, legal_name: "Acme", country_of_establishment: h.country, vat_number: null, created_at: "2026-01-01T00:00:00Z" } }] : [], error: null };
          },
        }),
      };
    }
    if (table === "cases") {
      const chain = {
        eq: (col: string, v: unknown) => {
          h.caseFilters.push([col, v]);
          return chain;
        },
        maybeSingle: async () => ({ data: h.caseRow, error: null }),
      };
      return { select: () => chain };
    }
    if (table === "case_messages") {
      return {
        insert: async (row: unknown) => {
          h.inserts.push(row);
          return { error: h.insertError };
        },
      };
    }
    throw new Error(`consulta inesperada a ${table}`);
  },
  rpc: async (name: string, args: unknown) => {
    h.order.push(`rpc:${name}`);
    h.inserts.push(args);
    return h.rpc;
  },
};
vi.mock("@/server/app/guard", () => ({
  verifiedAcceptedSession: async () => {
    h.order.push("session");
    return h.session ? { supabase, user: { id: U } } : null;
  },
  requireAppUser: async () => ({}),
}));

const { requestService, sendCaseMessage } = await import("@/app/(plataforma)/app/(shell)/servicios/actions");

beforeEach(() => {
  Object.assign(h, { order: [], originOk: true, session: true, memberRole: "member", limitOk: true, country: "DE", rpc: { data: C, error: null }, caseRow: { id: C, status: "requested" }, insertError: null, inserts: [], caseFilters: [], notified: [] });
});

describe("requestService", () => {
  it("origen, sesión, limitador y pertenencia, por ese orden; luego abre el expediente y avisa al equipo", async () => {
    const r = await requestService({ entityId: E, serviceId: "oss-registration", note: "Hola" });
    expect(r).toEqual({ ok: true, data: { caseId: C, serviceId: "oss-registration" } });
    expect(h.order.slice(0, 5)).toEqual(["origin", "session", "limiter", "membership", "rpc:open_client_case"]);
    expect(h.inserts[0]).toEqual({ p_entity: E, p_service_id: "oss-registration", p_title: "Alta en la ventanilla única OSS", p_body: "Hola" });
    expect(h.notified).toEqual([{ userId: U, caseId: C, serviceId: "oss-registration" }]);
  });

  it("el limitador va ANTES de la lectura de pertenencias: con límite alcanzado no se consulta la base", async () => {
    h.limitOk = false;
    expect(await requestService({ entityId: E, serviceId: "oss-registration", note: "" })).toEqual({ ok: false, code: "rate" });
    expect(h.order).not.toContain("membership");
    expect(h.order).not.toContain("rpc:open_client_case");
    expect(h.notified).toEqual([]);
  });

  it("otro origen recibe la 404 sin tocar sesión ni base", async () => {
    h.originOk = false;
    await expect(requestService({ entityId: E, serviceId: "oss-registration", note: "" })).rejects.toThrow("404");
    expect(h.order).toEqual(["origin"]);
  });

  it("sin sesión, con empresa ajena, rol de visor o id mal formado: «forbidden», sin escribir ni avisar", async () => {
    h.session = false;
    expect(await requestService({ entityId: E, serviceId: "oss-registration", note: "" })).toEqual({ ok: false, code: "forbidden" });
    h.session = true;
    h.memberRole = null;
    expect(await requestService({ entityId: E, serviceId: "oss-registration", note: "" })).toEqual({ ok: false, code: "forbidden" });
    h.memberRole = "viewer";
    expect(await requestService({ entityId: E, serviceId: "oss-registration", note: "" })).toEqual({ ok: false, code: "forbidden" });
    h.memberRole = "member";
    expect(await requestService({ entityId: "no-uuid", serviceId: "oss-registration", note: "" })).toEqual({ ok: false, code: "forbidden" });
    expect(await requestService(undefined as never)).toEqual({ ok: false, code: "forbidden" });
    expect(h.order).not.toContain("rpc:open_client_case");
    expect(h.notified).toEqual([]);
  });

  it("valida servicio y país con el país de la empresa comprobada en el servidor, no con un dato del formulario", async () => {
    expect(await requestService({ entityId: E, serviceId: "weee-registration", note: "", country: "ES" } as never)).toEqual({ ok: false, code: "ineligible", field: "serviceId" });
    h.country = "ES";
    expect((await requestService({ entityId: E, serviceId: "weee-registration", note: "" })).ok).toBe(true);
  });

  it("un error de la base no abre nada ni avisa al equipo y llega como código cerrado", async () => {
    h.rpc = { data: null, error: { code: "P0001", message: "case_daily_limit" } };
    expect(await requestService({ entityId: E, serviceId: "oss-registration", note: "" })).toEqual({ ok: false, code: "daily_limit" });
    expect(h.notified).toEqual([]);
  });
});

describe("sendCaseMessage", () => {
  it("filtra el expediente por id, empresa Y cliente (la persona), y escribe como ella", async () => {
    const r = await sendCaseMessage({ entityId: E, caseId: C, body: " Gracias " });
    expect(r).toEqual({ ok: true, data: { caseId: C } });
    expect(h.order.slice(0, 4)).toEqual(["origin", "session", "limiter", "membership"]);
    expect(h.caseFilters).toEqual([["id", C], ["entity_id", E], ["client_id", U]]);
    expect(h.inserts).toEqual([{ case_id: C, author_id: U, body: "Gracias" }]);
  });

  it("limitador antes de la pertenencia; sin permiso o expediente ajeno no escribe", async () => {
    h.limitOk = false;
    expect(await sendCaseMessage({ entityId: E, caseId: C, body: "x" })).toEqual({ ok: false, code: "rate" });
    expect(h.order).not.toContain("membership");
    h.limitOk = true;
    h.caseRow = null;
    expect(await sendCaseMessage({ entityId: E, caseId: C, body: "x" })).toEqual({ ok: false, code: "not_found" });
    h.memberRole = "viewer";
    expect(await sendCaseMessage({ entityId: E, caseId: C, body: "x" })).toEqual({ ok: false, code: "forbidden" });
    expect(h.inserts).toEqual([]);
  });

  it("el límite por hora de la base llega como «rate» y no filtra su mensaje", async () => {
    h.insertError = { code: "P0001", message: "message_rate_limit" };
    expect(await sendCaseMessage({ entityId: E, caseId: C, body: "x" })).toEqual({ ok: false, code: "rate" });
  });
});

describe("el módulo de acciones", () => {
  const src = readFileSync(path.join(process.cwd(), "src/app/(plataforma)/app/(shell)/servicios/actions.ts"), "utf8");
  it("no usa el rol de servicio ni la cookie de empresa, y solo exporta funciones asíncronas", () => {
    expect(src).not.toMatch(/createServiceClient|SUPABASE_SERVICE_ROLE_KEY|service-db|ecc_entity|cookies\(/);
    expect(src.match(/export (async )?function/g)?.every((m) => m.includes("async"))).toBe(true);
  });
  it("cada acción llama primero a assertSameOrigin y luego al guarda con limitador", () => {
    for (const fn of ["requestService", "sendCaseMessage"]) {
      const body = src.slice(src.indexOf(`export async function ${fn}`));
      expect(body.indexOf("assertSameOrigin()")).toBeGreaterThan(-1);
      expect(body.indexOf("assertSameOrigin()")).toBeLessThan(body.indexOf("requireEntityAccessLimited("));
    }
  });
});
