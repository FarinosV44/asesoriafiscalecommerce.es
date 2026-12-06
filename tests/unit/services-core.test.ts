import { describe, expect, it, vi } from "vitest";
import { CASE_BODY_MAX } from "@/lib/app/case-text";
import { SERVICE_CATALOG } from "@/content/service-catalog";
import { caseTitleFor, mapDbError, requestServiceCore, sendCaseMessageCore, type DbErrorLike, type ServicesRepo } from "@/server/services/core";

const E = "aaaaaaaa-aaaa-4aaa-8aaa-000000000001";
const C = "bbbbbbbb-bbbb-4bbb-8bbb-000000000002";
const U = "cccccccc-cccc-4ccc-8ccc-000000000003";

function repo(over: Partial<ServicesRepo> = {}) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const base = {
    openCase: vi.fn(async (_i: Parameters<ServicesRepo["openCase"]>[0]) => ({ id: C as string | null, error: null as DbErrorLike })),
    findOwnCase: vi.fn(async () => ({ id: C, status: "requested" })),
    insertMessage: vi.fn(async () => ({ error: null })),
  };
  return { ...base, ...over } as typeof base;
}

describe("requestServiceCore", () => {
  it("abre el expediente con el título del catálogo (en español, nunca texto de la persona) y la nota recortada", async () => {
    const r = repo();
    const out = await requestServiceCore({ repo: r }, { entityId: E, country: "DE", input: { serviceId: "oss-registration", note: "  Vendo desde Alemania \r\n a 5 países " } });
    expect(out).toEqual({ ok: true, data: { caseId: C, serviceId: "oss-registration" } });
    expect(r.openCase).toHaveBeenCalledWith({ entityId: E, serviceId: "oss-registration", title: "Alta en la ventanilla única OSS", body: "Vendo desde Alemania \n a 5 países" });
  });

  it("sin nota, un servicio del catálogo deja constancia de lo pedido; la consulta general exige contarlo", async () => {
    const r = repo();
    await requestServiceCore({ repo: r }, { entityId: E, country: "DE", input: { serviceId: "oss-registration", note: "" } });
    expect(r.openCase.mock.calls[0]![0].body).toBe("Solicitud desde el área privada: Alta en la ventanilla única OSS.");
    expect(await requestServiceCore({ repo: r }, { entityId: E, country: "DE", input: { serviceId: "general", note: "  " } })).toEqual({ ok: false, code: "invalid", field: "body" });
    expect(r.openCase).toHaveBeenCalledTimes(1);
    expect((await requestServiceCore({ repo: r }, { entityId: E, country: "DE", input: { serviceId: "general", note: "Necesito ayuda" } })).ok).toBe(true);
    expect(r.openCase.mock.calls[1]![0]).toMatchObject({ serviceId: "general", title: "Consulta general" });
  });

  it("rechaza un servicio desconocido o inyectado sin tocar la base", async () => {
    const r = repo();
    for (const serviceId of ["nope", "", undefined, null, 3, "oss-registration; drop", "../x", ["oss-registration"]]) {
      expect(await requestServiceCore({ repo: r }, { entityId: E, country: "DE", input: { serviceId, note: "" } }), String(serviceId)).toEqual({ ok: false, code: "invalid", field: "serviceId" });
    }
    expect(r.openCase).not.toHaveBeenCalled();
  });

  it("rechaza texto demasiado largo, con caracteres de control o bidi, sin tocar la base", async () => {
    const r = repo();
    for (const note of ["a".repeat(CASE_BODY_MAX + 1), "hola\u0001", "hola‮", "a\ud800b"]) {
      expect(await requestServiceCore({ repo: r }, { entityId: E, country: "DE", input: { serviceId: "oss-registration", note } })).toEqual({ ok: false, code: "invalid", field: "body" });
    }
    expect(r.openCase).not.toHaveBeenCalled();
  });

  it("respeta la elegibilidad por país del catálogo", async () => {
    const r = repo();
    expect(await requestServiceCore({ repo: r }, { entityId: E, country: "DE", input: { serviceId: "weee-registration", note: "" } })).toEqual({ ok: false, code: "ineligible", field: "serviceId" });
    expect(await requestServiceCore({ repo: r }, { entityId: E, country: "CN", input: { serviceId: "ioss-registration", note: "" } })).toEqual({ ok: false, code: "ineligible", field: "serviceId" });
    expect((await requestServiceCore({ repo: r }, { entityId: E, country: "ES", input: { serviceId: "weee-registration", note: "" } })).ok).toBe(true);
    expect((await requestServiceCore({ repo: r }, { entityId: E, country: "FR", input: { serviceId: "ioss-registration", note: "" } })).ok).toBe(true);
  });

  it("traduce los errores de la base a códigos cerrados y no filtra el mensaje", async () => {
    const cases: Array<[{ code?: string; message?: string }, string]> = [
      [{ code: "P0001", message: "case_daily_limit" }, "daily_limit"],
      [{ code: "42501", message: "terms_not_accepted" }, "terms"],
      [{ code: "42501", message: "permission denied for table x" }, "forbidden"],
      [{ code: "23514", message: 'violates check "cases_title_check"' }, "invalid"],
      [{ code: "P0001", message: "message_rate_limit" }, "rate"],
      [{ code: "XX000", message: "secreto interno" }, "unavailable"],
    ];
    for (const [error, code] of cases) {
      const r = repo({ openCase: vi.fn(async () => ({ id: null, error })) });
      const out = await requestServiceCore({ repo: r }, { entityId: E, country: "DE", input: { serviceId: "oss-registration", note: "" } });
      expect(out).toEqual({ ok: false, code });
      expect(JSON.stringify(out)).not.toMatch(/secreto|violates|permission denied/);
    }
  });

  it("un fallo del repositorio o una respuesta sin id es «unavailable»", async () => {
    expect(await requestServiceCore({ repo: repo({ openCase: vi.fn(async () => { throw new Error("red"); }) }) }, { entityId: E, country: "DE", input: { serviceId: "oss-registration", note: "" } })).toEqual({ ok: false, code: "unavailable" });
    expect(await requestServiceCore({ repo: repo({ openCase: vi.fn(async () => ({ id: null, error: null })) }) }, { entityId: E, country: "DE", input: { serviceId: "oss-registration", note: "" } })).toEqual({ ok: false, code: "unavailable" });
  });

  it("cada servicio del catálogo tiene un título de expediente que pasa las reglas", () => {
    for (const s of SERVICE_CATALOG) expect(caseTitleFor(s.id)).toBe(s.title.es);
  });
});

describe("sendCaseMessageCore", () => {
  it("guarda el mensaje recortado en un expediente propio y abierto", async () => {
    const r = repo();
    const out = await sendCaseMessageCore({ repo: r }, { entityId: E, userId: U, caseId: C.toUpperCase(), body: "  Gracias \r\n" });
    expect(out).toEqual({ ok: true, data: { caseId: C } });
    expect(r.findOwnCase).toHaveBeenCalledWith({ entityId: E, caseId: C, userId: U });
    expect(r.insertMessage).toHaveBeenCalledWith({ caseId: C, userId: U, body: "Gracias" });
  });

  it("no escribe en expedientes ajenos, inexistentes o con id mal formado", async () => {
    const r = repo({ findOwnCase: vi.fn(async () => null) });
    expect(await sendCaseMessageCore({ repo: r }, { entityId: E, userId: U, caseId: C, body: "x" })).toEqual({ ok: false, code: "not_found" });
    for (const caseId of ["", "no-uuid", undefined, 5, "../x", `${C}x`]) expect(await sendCaseMessageCore({ repo: r }, { entityId: E, userId: U, caseId, body: "x" })).toEqual({ ok: false, code: "not_found" });
    expect(r.insertMessage).not.toHaveBeenCalled();
  });

  it("expediente cerrado o cancelado: no admite mensajes", async () => {
    for (const status of ["closed", "cancelled"]) {
      const r = repo({ findOwnCase: vi.fn(async () => ({ id: C, status })) });
      expect(await sendCaseMessageCore({ repo: r }, { entityId: E, userId: U, caseId: C, body: "x" })).toEqual({ ok: false, code: "closed" });
      expect(r.insertMessage).not.toHaveBeenCalled();
    }
  });

  it("valida el texto antes de leer la base", async () => {
    const r = repo();
    for (const body of ["", "   ", "a".repeat(CASE_BODY_MAX + 1), "x\u0000", "x⁧", undefined]) {
      expect((await sendCaseMessageCore({ repo: r }, { entityId: E, userId: U, caseId: C, body })).ok).toBe(false);
    }
    expect(r.findOwnCase).not.toHaveBeenCalled();
  });

  it("limita y traduce errores de escritura; una lectura fallida es «unavailable»", async () => {
    expect(await sendCaseMessageCore({ repo: repo({ insertMessage: vi.fn(async () => ({ error: { code: "P0001", message: "message_rate_limit" } })) }) }, { entityId: E, userId: U, caseId: C, body: "x" })).toEqual({ ok: false, code: "rate" });
    expect(await sendCaseMessageCore({ repo: repo({ insertMessage: vi.fn(async () => ({ error: { code: "42501", message: "terms_not_accepted" } })) }) }, { entityId: E, userId: U, caseId: C, body: "x" })).toEqual({ ok: false, code: "terms" });
    expect(await sendCaseMessageCore({ repo: repo({ findOwnCase: vi.fn(async () => { throw new Error("db"); }) }) }, { entityId: E, userId: U, caseId: C, body: "x" })).toEqual({ ok: false, code: "unavailable" });
  });
});

describe("mapDbError", () => {
  it("sin error conocido: unavailable", () => {
    expect(mapDbError(null)).toBe("unavailable");
    expect(mapDbError({})).toBe("unavailable");
    expect(mapDbError({ code: "22P05" })).toBe("invalid");
  });

  it("los rechazos del catálogo y del tope de texto de la base (auditoría D9, hallazgo 3) llegan como códigos cerrados", () => {
    expect(mapDbError({ code: "22023", message: "case_service_unknown" })).toBe("invalid");
    expect(mapDbError({ code: "P0001", message: "case_service_ineligible" })).toBe("ineligible");
    expect(mapDbError({ code: "23514", message: "case_message_too_long" })).toBe("invalid");
  });
});
