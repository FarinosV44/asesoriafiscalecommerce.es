import type { SupabaseClient } from "@supabase/supabase-js";
import { SIGNED_URL_SECONDS, type DocAccess, type DocumentWriter } from "@/server/documents/core";
import type { EntityRole } from "@/server/app/entity-core";

/**
 * Doble mínimo del cliente de Supabase para las acciones de documentos: una tabla `documents` en memoria, un bucket de objetos y las
 * funciones `document_register`, `document_delete_begin` y `document_delete`. Registra cada llamada para comprobar el ORDEN (reserva,
 * objeto y después fila al borrar). El cliente de la persona NO toca el bucket (H3): si lo hiciera, `clientStorage` lo registra.
 */
export interface FakeDocRow {
  id: string;
  entity_id: string;
  storage_path: string;
  title: string;
  mime_type: string;
  category: string;
  evidence: boolean;
  uploaded_by_staff: boolean;
  engagement_id: string | null;
  size_bytes?: number;
  sha256?: string;
}

export interface FakeOptions {
  rows?: FakeDocRow[];
  objects?: string[];
  /** Errores o comportamientos forzados. */
  /** El escritor no puede quitar el objeto. */
  removeError?: boolean;
  signError?: boolean;
  signUrl?: string;
  uploadError?: boolean;
  rpcError?: { document_register?: { message: string; code?: string }; document_delete?: { message: string; code?: string }; document_delete_begin?: { message: string; code?: string } };
  selectError?: boolean;
  updateReturnsNoRows?: boolean;
  registerReturns?: unknown;
  /** El alta se hace en la base de datos pero se pierde la respuesta (H7): la fila existe y el escritor dice que falló. */
  registerLosesAnswer?: boolean;
  /** Las lecturas de lista (`from("documents").select()` sin maybeSingle) fallan. */
  listError?: boolean;
}

export function fakeDocs(opts: FakeOptions = {}) {
  const rows = [...(opts.rows ?? [])];
  const objects = new Set(opts.objects ?? []);
  const calls: string[] = [];
  const state = { rows, objects, calls, signed: [] as Array<{ path: string; seconds: number; download: unknown }>, registered: [] as Array<Record<string, unknown>>, uploaded: [] as Array<{ path: string; contentType: unknown; size: number; upsert: unknown }>, stored: [] as Uint8Array[], updated: [] as Array<Record<string, unknown>>, begun: [] as string[], clientStorage: [] as string[], writerBuilt: 0 };

  const query = (table: string) => {
    const filters: Array<[string, unknown]> = [];
    let patch: Record<string, unknown> | null = null;
    const matched = () => rows.filter((r) => filters.every(([k, v]) => (r as unknown as Record<string, unknown>)[k] === v));
    const b: Record<string, unknown> = {
      select: () => b,
      eq: (k: string, v: unknown) => {
        filters.push([k, v]);
        return b;
      },
      limit: () => b,
      update: (p: Record<string, unknown>) => {
        patch = p;
        return b;
      },
      maybeSingle: async () => {
        calls.push(`select:${table}`);
        if (opts.selectError) return { data: null, error: { message: "select failed: relation \"documents\" secret" } };
        return { data: matched()[0] ?? null, error: null };
      },
      then: (resolve: (v: unknown) => unknown) => {
        if (patch) {
          calls.push(`update:${table}`);
          state.updated.push(patch);
          if (opts.updateReturnsNoRows) return resolve({ data: [], error: null });
          const hit = matched();
          for (const r of hit) Object.assign(r, patch);
          return resolve({ data: hit.map((r) => ({ id: r.id })), error: null });
        }
        calls.push(`list:${table}`);
        if (opts.listError) return resolve({ data: null, error: { message: "list failed secret" } });
        return resolve({ data: matched(), error: null });
      },
    };
    return b;
  };

  const storage = {
    from: (bucket: string) => ({
      // H3: la sesión de la persona ya no lee el bucket. Cualquier uso queda anotado y la prueba lo rechaza.
      createSignedUrl: async (path: string) => {
        state.clientStorage.push(`${bucket}:${path}`);
        return { data: null, error: { message: "client storage must not be used" } };
      },
    }),
  };

  const rpc = async (name: string, args: Record<string, unknown>) => {
    calls.push(`rpc:${name}`);
    const forced = opts.rpcError?.[name as "document_delete"];
    if (forced) return { data: null, error: forced };
    if (name === "document_delete_begin") {
      const row = rows.find((r) => r.id === args.p_document);
      if (!row) return { data: null, error: { message: "document_not_found", code: "P0001" } };
      state.begun.push(row.id);
      return { data: row.storage_path, error: null };
    }
    if (name === "document_delete") {
      const i = rows.findIndex((r) => r.id === args.p_document);
      if (i < 0) return { data: null, error: { message: "document_not_found", code: "P0001" } };
      // Como la base de datos (F2): la fila no se borra mientras su objeto siga en el bucket.
      if (objects.has(rows[i]!.storage_path)) return { data: null, error: { message: "document_object_exists", code: "P0001" } };
      rows.splice(i, 1);
      return { data: null, error: null };
    }
    return { data: null, error: { message: "unknown rpc" } };
  };

  const supabase = { from: query, storage, rpc } as unknown as SupabaseClient;

  /** Escritor del servidor (clave de servicio): el único que toca el bucket y da de alta la fila. Mismas anotaciones en `calls`. */
  const writer: DocumentWriter = {
    put: async (path, body, contentType) => {
      calls.push("upload");
      if (opts.uploadError) return false;
      objects.add(path);
      state.uploaded.push({ path, contentType, size: body.byteLength, upsert: false });
      state.stored.push(body);
      return true;
    },
    remove: async (path) => {
      calls.push("remove");
      if (opts.removeError) return false;
      objects.delete(path);
      return true;
    },
    sign: async (path, downloadName) => {
      calls.push("sign");
      state.signed.push({ path, seconds: SIGNED_URL_SECONDS, download: downloadName });
      if (opts.signError) return null;
      return opts.signUrl ?? `https://x.test/storage/v1/object/sign/entity-documents/${path}?token=t`;
    },
    register: async (r) => {
      calls.push("rpc:document_register");
      const forced = opts.rpcError?.document_register;
      if (forced && !opts.registerLosesAnswer) return { ok: false, error: forced };
      state.registered.push({ p_entity: r.entityId, p_user: r.userId, p_path: r.path, p_title: r.title, p_category: r.category, p_mime: r.mime, p_size: r.size, p_sha256: r.sha256, p_country: null, p_issued_on: null, p_expires_on: r.expiresOn });
      const id = (opts.registerReturns as string | undefined) ?? "11111111-1111-4111-8111-111111111111";
      // Una respuesta que no es un uuid es un fallo de la API sin fila (la base de datos siempre devuelve un uuid).
      if (!/^[0-9a-f-]{36}$/.test(id)) return { ok: true, id };
      rows.push({ id, entity_id: r.entityId, storage_path: r.path, title: r.title, mime_type: r.mime, category: r.category, evidence: false, uploaded_by_staff: false, engagement_id: null, size_bytes: r.size, sha256: r.sha256 });
      if (opts.registerLosesAnswer) return { ok: false, error: forced ?? new Error("respuesta perdida") };
      return { ok: true, id };
    },
  };
  /** Fábrica del escritor, como la que reciben las acciones y la ruta: cuenta cuántas veces se construye. */
  const writerFactory = () => {
    state.writerBuilt += 1;
    return writer;
  };
  return {
    supabase,
    writer,
    writerFactory,
    ...state,
    /** Veces que se ha construido el escritor (un contador que se copia por valor no serviría: va con getter). */
    get writerBuilt() {
      return state.writerBuilt;
    },
  };
}

export const ENTITY = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
export const OTHER_ENTITY = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
export const DOC = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
export const USER = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

export const docRow = (over: Partial<FakeDocRow> = {}): FakeDocRow => ({
  id: DOC,
  entity_id: ENTITY,
  storage_path: `${ENTITY}/0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f.pdf`,
  title: "Certificado de IVA",
  mime_type: "application/pdf",
  category: "vat_certificate",
  evidence: false,
  uploaded_by_staff: false,
  engagement_id: null,
  size_bytes: 1000,
  ...over,
});

const RANK: Record<EntityRole, number> = { viewer: 1, member: 2, admin: 3, owner: 4 };

/** `access` de prueba: la persona es miembro de `ENTITY` con el rol dado; otra empresa, sesión nula o rol corto devuelven null. */
export function accessFor(supabase: SupabaseClient, role: EntityRole | null, userId = USER) {
  return async (entityId: unknown, minRole: EntityRole): Promise<DocAccess | null> => {
    if (!role || String(entityId).toLowerCase() !== ENTITY) return null;
    if (RANK[role] < RANK[minRole]) return null;
    return { supabase, userId, role };
  };
}
