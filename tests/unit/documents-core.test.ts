import { describe, expect, it } from "vitest";
import { classifyDocumentError, clientCanManage, deleteDocumentCore, downloadDocumentCore, SIGNED_URL_SECONDS, updateDocumentCore, type DocActionDeps } from "@/server/documents/core";
import type { EntityRole } from "@/server/app/entity-core";
import { accessFor, DOC, docRow, ENTITY, fakeDocs, OTHER_ENTITY, type FakeOptions } from "./helpers/fake-docs";

function setup(role: EntityRole | null, opts: FakeOptions = {}, allow = true, lang: "en" | "es" = "en") {
  const f = fakeDocs({ rows: [docRow()], objects: [docRow().storage_path], ...opts });
  const deps: DocActionDeps = { lang, writer: f.writerFactory, access: accessFor(f.supabase, role), allow: () => allow };
  return { f, deps };
}
const ids = { entityId: ENTITY, documentId: DOC };

describe("descarga de un documento", () => {
  it("un lector descarga: enlace de un minuto con nombre seguro derivado del título y el tipo guardado", async () => {
    const { f, deps } = setup("viewer");
    const r = await downloadDocumentCore(deps, ids);
    expect(r).toMatchObject({ ok: true });
    expect(f.signed).toEqual([{ path: docRow().storage_path, seconds: SIGNED_URL_SECONDS, download: "Certificado-de-IVA.pdf" }]);
    expect(SIGNED_URL_SECONDS).toBeLessThanOrEqual(60);
    // H3: la fila se lee con la sesión (RLS) y el enlace lo firma el servidor; la sesión de la persona no toca el bucket.
    expect(f.calls.indexOf("select:documents")).toBeGreaterThanOrEqual(0);
    expect(f.calls.indexOf("select:documents")).toBeLessThan(f.calls.indexOf("sign"));
    expect(f.clientStorage).toEqual([]);
  });
  it("sin clave de servicio en el servidor no hay enlace (unavailable), y la sesión de la persona no firma por su cuenta", async () => {
    const { f, deps } = setup("owner");
    expect(await downloadDocumentCore({ ...deps, writer: () => null }, ids)).toMatchObject({ ok: false, code: "unavailable" });
    expect(f.clientStorage).toEqual([]);
  });
  it("sin sesión o sin pertenencia: sign_in y no se toca nada", async () => {
    for (const role of [null] as const) {
      const { f, deps } = setup(role);
      expect(await downloadDocumentCore(deps, ids)).toMatchObject({ ok: false, code: "sign_in" });
      expect(f.calls).toEqual([]);
    }
  });
  it("otra empresa: no hay acceso aunque el documento exista", async () => {
    const { f, deps } = setup("owner");
    expect(await downloadDocumentCore(deps, { entityId: OTHER_ENTITY, documentId: DOC })).toMatchObject({ ok: false, code: "sign_in" });
    expect(f.signed).toEqual([]);
  });
  it("el documento es de otra empresa que la indicada: no existe para esta (RLS lo oculta)", async () => {
    const f = fakeDocs({ rows: [docRow({ entity_id: OTHER_ENTITY })] });
    const deps: DocActionDeps = { lang: "en", writer: f.writerFactory, access: accessFor(f.supabase, "owner"), allow: () => true };
    expect(await downloadDocumentCore(deps, ids)).toMatchObject({ ok: false, code: "not_found" });
    expect(f.signed).toEqual([]);
  });
  it("identificadores que no son uuid: not_found sin consultar nada", async () => {
    const { f, deps } = setup("owner");
    for (const documentId of ["1", "../x", "", null, undefined, { a: 1 }, `${DOC}' or 1=1`]) {
      expect(await downloadDocumentCore(deps, { entityId: ENTITY, documentId })).toMatchObject({ ok: false, code: "not_found" });
    }
    expect(f.calls).toEqual([]);
  });
  it("el límite por titular responde too_many", async () => {
    const { f, deps } = setup("owner", {}, false);
    expect(await downloadDocumentCore(deps, ids)).toMatchObject({ ok: false, code: "too_many" });
    expect(f.signed).toEqual([]);
  });
  it("un fallo de la base de datos o de la firma no filtra su texto", async () => {
    for (const opts of [{ selectError: true }, { signError: true }, { signUrl: "javascript:alert(1)" }] as FakeOptions[]) {
      const { deps } = setup("owner", opts);
      const r = await downloadDocumentCore(deps, ids);
      expect(r).toMatchObject({ ok: false, code: "failed" });
      expect(JSON.stringify(r)).not.toMatch(/secret|relation|signing/i);
    }
  });
  it("entrada que no es un objeto: no revienta", async () => {
    const { deps } = setup("owner");
    for (const raw of [null, undefined, "x", 5]) expect(await downloadDocumentCore(deps, raw)).toMatchObject({ ok: false });
  });
});

describe("borrado de un documento", () => {
  it("un miembro borra: primero la reserva, luego el objeto y después la fila (H4)", async () => {
    const { f, deps } = setup("member");
    expect(await deleteDocumentCore(deps, ids)).toEqual({ ok: true });
    expect(f.calls.filter((c) => c === "remove" || c.startsWith("rpc:document_delete"))).toEqual(["rpc:document_delete_begin", "remove", "rpc:document_delete"]);
    expect(f.begun).toEqual([DOC]);
    expect(f.rows).toHaveLength(0);
    expect(f.objects.size).toBe(0);
  });
  it("H4: se quita el objeto de la ruta que devuelve la reserva (la de la fila bloqueada), no la leída antes", async () => {
    const { f, deps } = setup("member");
    const removed: string[] = [];
    const otherPath = `${ENTITY}/9f9f9f9f-9f9f-4f9f-8f9f-9f9f9f9f9f9f.pdf`;
    await deleteDocumentCore({ ...deps, writer: () => ({ ...f.writer, remove: async (p) => (removed.push(p), true) }) }, ids);
    expect(removed).toEqual([docRow().storage_path]);
    // Una reserva que devolviera una ruta de otra empresa (o nada) no quita ningún objeto.
    for (const data of [null, `${OTHER_ENTITY}/0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f.pdf`, 7]) {
      const g = fakeDocs({ rows: [docRow()], objects: [docRow().storage_path, otherPath] });
      const supabase = { ...g.supabase, rpc: async () => ({ data, error: null }) } as unknown as typeof g.supabase;
      const gone: string[] = [];
      const r = await deleteDocumentCore({ lang: "en", writer: () => ({ ...g.writer, remove: async (p) => (gone.push(p), true) }), access: accessFor(supabase, "member"), allow: () => true }, ids);
      expect(r, String(data)).toMatchObject({ ok: false, code: "failed" });
      expect(gone).toEqual([]);
    }
  });
  it("H4: si la reserva falla (la base de datos se niega) no se quita nada; con un borrado en curso o sin permiso dice locked/forbidden", async () => {
    for (const [message, code] of [["document_not_found", "not_found"], ["document_delete_in_progress", "locked"], ["document_forbidden", "forbidden"], ["terms_not_accepted", "forbidden"], ["boom secret", "failed"]] as const) {
      const { f, deps } = setup("member", { rpcError: { document_delete_begin: { message } } });
      const r = await deleteDocumentCore(deps, ids);
      expect(r, message).toMatchObject({ ok: false, code });
      expect(JSON.stringify(r)).not.toMatch(/secret|boom/);
      expect(f.calls.includes("remove")).toBe(false);
      expect(f.objects.size).toBe(1);
    }
  });
  it("H4: si falla la retirada del objeto, la fila sigue y un reintento vuelve a reservar y termina", async () => {
    const first = setup("member", { removeError: true });
    expect(await deleteDocumentCore(first.deps, ids)).toMatchObject({ ok: false, code: "failed" });
    expect(first.f.rows).toHaveLength(1);
    expect(first.f.begun).toEqual([DOC]);
    // Mismo estado, el objeto ya se puede quitar.
    const again = fakeDocs({ rows: first.f.rows, objects: [...first.f.objects] });
    const deps2: DocActionDeps = { lang: "en", writer: again.writerFactory, access: accessFor(again.supabase, "member"), allow: () => true };
    expect(await deleteDocumentCore(deps2, ids)).toEqual({ ok: true });
    expect(again.begun).toEqual([DOC]);
    expect(again.rows).toHaveLength(0);
  });
  it("el escritor (clave de servicio) no se construye hasta que pasan las comprobaciones (borrado y descarga)", async () => {
    for (const run of [deleteDocumentCore, downloadDocumentCore]) {
      for (const [role, allow, input] of [[null, true, ids], ["viewer", true, ids], ["member", false, ids], ["member", true, { entityId: ENTITY, documentId: "no-uuid" }], ["member", true, { entityId: ENTITY, documentId: "99999999-9999-4999-8999-999999999999" }]] as const) {
        const { f, deps } = setup(role, {}, allow);
        await run(deps, input);
        // «viewer» sí puede descargar: allí el escritor se construye (tras leer la fila); en el resto, nunca.
        if (run === downloadDocumentCore && role === "viewer") expect(f.writerBuilt).toBe(1);
        else expect(f.writerBuilt, `${run.name} ${role} ${allow}`).toBe(0);
      }
    }
    // La edición no usa nunca el escritor.
    const { f, deps } = setup("member");
    await updateDocumentCore(deps, { ...ids, title: "x", category: "contract", expiresOn: "" });
    expect(f.writerBuilt).toBe(0);
  });
  it("un lector no puede borrar (sign_in por acceso insuficiente) y no se toca nada", async () => {
    const { f, deps } = setup("viewer");
    expect(await deleteDocumentCore(deps, ids)).toMatchObject({ ok: false });
    expect(f.calls).toEqual([]);
    expect(f.rows).toHaveLength(1);
  });
  it.each([
    ["evidencia de ECC", { evidence: true }],
    ["aportado por ECC", { uploaded_by_staff: true }],
    ["de un encargo", { engagement_id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee" }],
    ["categoría reservada", { category: "payment_receipt" }],
  ])("un miembro no borra un documento %s: locked y ni siquiera se quita el objeto", async (_n, over) => {
    const { f, deps } = setup("member", { rows: [docRow(over)] });
    expect(await deleteDocumentCore(deps, ids)).toMatchObject({ ok: false, code: "locked" });
    expect(f.calls.includes("remove")).toBe(false);
    expect(f.rows).toHaveLength(1);
  });
  it("un administrador sí borra uno de categoría reservada o de un encargo, pero nunca la evidencia ni lo de ECC", async () => {
    expect(clientCanManage(docRow({ category: "engagement_letter" }), "admin")).toBe(true);
    expect(clientCanManage(docRow({ engagement_id: "e" }), "admin")).toBe(true);
    expect(clientCanManage(docRow({ evidence: true }), "owner")).toBe(false);
    expect(clientCanManage(docRow({ uploaded_by_staff: true }), "owner")).toBe(false);
    expect(clientCanManage(docRow(), "viewer")).toBe(false);
  });
  it("si el escritor no puede quitar el objeto, la fila se conserva (nada cambia)", async () => {
    const { f, deps } = setup("member", { removeError: true });
    const r = await deleteDocumentCore(deps, ids);
    expect(r).toMatchObject({ ok: false, code: "failed" });
    expect(f.rows).toHaveLength(1);
    expect(f.calls.includes("rpc:document_delete")).toBe(false);
  });
  it("un escritor que lanza una excepción tampoco avanza ni filtra su texto", async () => {
    const { f, deps } = setup("member");
    const r = await deleteDocumentCore({ ...deps, writer: () => ({ ...f.writer, remove: async () => { throw new Error("service key secret"); } }) }, ids);
    expect(r).toMatchObject({ ok: false, code: "failed" });
    expect(JSON.stringify(r)).not.toMatch(/secret/);
    expect(f.rows).toHaveLength(1);
  });
  it("sin clave de servicio en el servidor (sin escritor), el borrado no está disponible y no cambia nada", async () => {
    const { f, deps } = setup("member");
    expect(await deleteDocumentCore({ ...deps, writer: () => null }, ids)).toMatchObject({ ok: false, code: "unavailable" });
    expect(f.rows).toHaveLength(1);
    expect(f.objects.size).toBe(1);
  });
  it("la base de datos se niega a borrar la fila mientras el objeto exista (F2): borrado a medias, reintentable", async () => {
    const { f, deps } = setup("member");
    // Un escritor que dice haber quitado el objeto sin haberlo hecho: la fila NO se borra y no queda nada inconsistente.
    const r = await deleteDocumentCore({ ...deps, writer: () => ({ ...f.writer, remove: async () => true }) }, ids);
    expect(r).toMatchObject({ ok: false, code: "delete_partial" });
    expect(f.rows).toHaveLength(1);
    expect(f.objects.size).toBe(1);
  });
  it("si el objeto ya no estaba (un intento anterior lo quitó), se termina con la fila", async () => {
    const { f, deps } = setup("member", { objects: [] });
    expect(await deleteDocumentCore(deps, ids)).toEqual({ ok: true });
    expect(f.rows).toHaveLength(0);
  });
  it("objeto quitado y fila que falla: aviso de borrado a medias, reintentable, sin texto de la base de datos", async () => {
    const { f, deps } = setup("member", { rpcError: { document_delete: { message: "deadlock detected secret", code: "40P01" } } });
    const r = await deleteDocumentCore(deps, ids);
    expect(r).toMatchObject({ ok: false, code: "delete_partial" });
    expect(JSON.stringify(r)).not.toMatch(/secret|deadlock/);
    expect(f.objects.size).toBe(0);
    // El reintento ya no encuentra el objeto y termina el trabajo.
    const retry = fakeDocs({ rows: [docRow()], objects: [] });
    const deps2: DocActionDeps = { lang: "en", writer: retry.writerFactory, access: accessFor(retry.supabase, "member"), allow: () => true };
    expect(await deleteDocumentCore(deps2, ids)).toEqual({ ok: true });
  });
  it("sin sesión o límite agotado", async () => {
    expect(await deleteDocumentCore(setup(null).deps, ids)).toMatchObject({ code: "sign_in" });
    expect(await deleteDocumentCore(setup("owner", {}, false).deps, ids)).toMatchObject({ code: "too_many" });
  });
  it("el mensaje sale en el idioma pedido", async () => {
    expect(await deleteDocumentCore(setup("member", { rows: [docRow({ evidence: true })] }, true, "es").deps, ids)).toMatchObject({ message: expect.stringContaining("ECC") });
    const r = await deleteDocumentCore(setup("member", { rows: [docRow({ evidence: true })] }, true, "es").deps, ids);
    expect(r.ok === false && r.message).toMatch(/no se puede cambiar ni borrar/);
  });
});

describe("edición de un documento", () => {
  const edit = { ...ids, title: "Certificado nuevo", category: "contract", expiresOn: "2027-05-01" };
  it("un miembro cambia nombre, categoría y caducidad", async () => {
    const { f, deps } = setup("member");
    expect(await updateDocumentCore(deps, edit)).toEqual({ ok: true });
    expect(f.updated).toEqual([{ title: "Certificado nuevo", category: "contract", expires_on: "2027-05-01" }]);
  });
  it("quitar la caducidad guarda null", async () => {
    const { f, deps } = setup("member");
    await updateDocumentCore(deps, { ...edit, expiresOn: "" });
    expect(f.updated[0]).toMatchObject({ expires_on: null });
  });
  it("un lector no edita", async () => {
    const { f, deps } = setup("viewer");
    expect(await updateDocumentCore(deps, edit)).toMatchObject({ ok: false });
    expect(f.updated).toEqual([]);
  });
  it("no se puede pasar a una categoría reservada ni inventar una", async () => {
    const { f, deps } = setup("owner");
    for (const category of ["engagement_letter", "mandate", "payment_receipt", "x", "", undefined]) {
      expect(await updateDocumentCore(deps, { ...edit, category })).toMatchObject({ ok: false, code: "category_invalid", field: "category" });
    }
    expect(f.updated).toEqual([]);
  });
  it("título vacío o largo y fecha imposible dicen en qué campo", async () => {
    const { deps } = setup("owner");
    expect(await updateDocumentCore(deps, { ...edit, title: "  " })).toMatchObject({ code: "title_required", field: "title" });
    expect(await updateDocumentCore(deps, { ...edit, title: "x".repeat(200) })).toMatchObject({ code: "title_long", field: "title" });
    expect(await updateDocumentCore(deps, { ...edit, expiresOn: "2027-13-01" })).toMatchObject({ code: "date_invalid", field: "expiresOn" });
  });
  it("lo bloqueado (ECC, encargo, evidencia) no se edita", async () => {
    for (const over of [{ evidence: true }, { uploaded_by_staff: true }, { engagement_id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee" }]) {
      const { f, deps } = setup("member", { rows: [docRow(over)] });
      expect(await updateDocumentCore(deps, edit)).toMatchObject({ ok: false, code: "locked" });
      expect(f.updated).toEqual([]);
    }
  });
  it("un UPDATE que no toca ninguna fila (la RLS la oculta) no cuenta como guardado", async () => {
    const { deps } = setup("member", { updateReturnsNoRows: true });
    expect(await updateDocumentCore(deps, edit)).toMatchObject({ ok: false, code: "locked" });
  });
  it("el documento de otra empresa no existe para esta", async () => {
    const f = fakeDocs({ rows: [docRow({ entity_id: OTHER_ENTITY })] });
    const deps: DocActionDeps = { lang: "en", writer: f.writerFactory, access: accessFor(f.supabase, "owner"), allow: () => true };
    expect(await updateDocumentCore(deps, edit)).toMatchObject({ ok: false, code: "not_found" });
    expect(f.updated).toEqual([]);
  });
  it("límite por titular", async () => {
    expect(await updateDocumentCore(setup("owner", {}, false).deps, edit)).toMatchObject({ code: "too_many" });
  });
});

describe("classifyDocumentError: el texto de la base de datos se reduce a un código propio", () => {
  it.each([
    [{ message: "document_duplicate" }, "duplicate"],
    [{ message: "x", code: "23505" }, "duplicate"],
    [{ message: "plan_limit:storageMb exceeded" }, "plan_limit"],
    [{ message: "hard_limit:documents" }, "count_limit"],
    [{ message: "hard_limit:storage" }, "storage_limit"],
    [{ message: "document_not_found" }, "not_found"],
    [{ message: "document_retention_hold" }, "locked"],
    [{ message: "document_forbidden", code: "42501" }, "forbidden"],
    [{ message: "permission denied for table documents" }, "forbidden"],
    [{ message: "connection reset" }, "failed"],
    [null, "failed"],
    ["texto", "failed"],
  ])("%j -> %s", (e, code) => {
    expect(classifyDocumentError(e)).toBe(code);
  });
});
