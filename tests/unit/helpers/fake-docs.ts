import type { SupabaseClient } from "@supabase/supabase-js";
import type { DocAccess } from "@/server/documents/core";
import type { EntityRole } from "@/server/app/entity-core";

/**
 * Doble mínimo del cliente de Supabase para las acciones de documentos: una tabla `documents` en memoria, un bucket de objetos y las dos
 * funciones `document_register` y `document_delete`. Registra cada llamada para comprobar el ORDEN (objeto antes que fila al borrar).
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
}

export interface FakeOptions {
  rows?: FakeDocRow[];
  objects?: string[];
  /** Errores o comportamientos forzados. */
  removeError?: boolean;
  /** `remove` devuelve [] sin error (lo que hace storage cuando una política lo impide). */
  removeSilentlyDenied?: boolean;
  existsAfter?: boolean | "error";
  signError?: boolean;
  signUrl?: string;
  uploadError?: boolean;
  rpcError?: { document_register?: { message: string; code?: string }; document_delete?: { message: string; code?: string } };
  selectError?: boolean;
  updateReturnsNoRows?: boolean;
  registerReturns?: unknown;
}

export function fakeDocs(opts: FakeOptions = {}) {
  const rows = [...(opts.rows ?? [])];
  const objects = new Set(opts.objects ?? []);
  const calls: string[] = [];
  const state = { rows, objects, calls, signed: [] as Array<{ path: string; seconds: number; download: unknown }>, registered: [] as Array<Record<string, unknown>>, uploaded: [] as Array<{ path: string; contentType: unknown; size: number; upsert: unknown }>, updated: [] as Array<Record<string, unknown>> };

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
        return resolve({ data: matched(), error: null });
      },
    };
    return b;
  };

  const storage = {
    from: (bucket: string) => ({
      createSignedUrl: async (path: string, seconds: number, o?: { download?: unknown }) => {
        calls.push(`sign:${bucket}`);
        state.signed.push({ path, seconds, download: o?.download });
        if (opts.signError) return { data: null, error: { message: "signing failed secret" } };
        return { data: { signedUrl: opts.signUrl ?? `https://x.test/storage/v1/object/sign/${bucket}/${path}?token=t` }, error: null };
      },
      remove: async (paths: string[]) => {
        calls.push("remove");
        if (opts.removeError) return { data: null, error: { message: "remove failed secret" } };
        if (opts.removeSilentlyDenied) return { data: [], error: null };
        const gone = paths.filter((p) => objects.delete(p));
        return { data: gone.map((name) => ({ name })), error: null };
      },
      exists: async (path: string) => {
        calls.push("exists");
        if (opts.existsAfter === "error") return { data: null, error: { message: "exists failed" } };
        // Como storage-js: un objeto que no está da `data: false` CON el error NoSuchKey.
        const there = opts.existsAfter !== undefined ? opts.existsAfter : objects.has(path);
        return there ? { data: true, error: null } : { data: false, error: { message: "Object not found", code: "NoSuchKey" } };
      },
      upload: async (path: string, body: Uint8Array, o?: { contentType?: unknown; upsert?: unknown }) => {
        calls.push("upload");
        if (opts.uploadError) return { data: null, error: { message: "upload failed secret" } };
        objects.add(path);
        state.uploaded.push({ path, contentType: o?.contentType, size: body.byteLength, upsert: o?.upsert });
        return { data: { path }, error: null };
      },
    }),
  };

  const rpc = async (name: string, args: Record<string, unknown>) => {
    calls.push(`rpc:${name}`);
    const forced = opts.rpcError?.[name as "document_register" | "document_delete"];
    if (forced) return { data: null, error: forced };
    if (name === "document_register") {
      state.registered.push(args);
      const id = (opts.registerReturns as string | undefined) ?? "11111111-1111-4111-8111-111111111111";
      rows.push({ id, entity_id: String(args.p_entity), storage_path: String(args.p_path), title: String(args.p_title), mime_type: String(args.p_mime), category: String(args.p_category), evidence: false, uploaded_by_staff: false, engagement_id: null, size_bytes: Number(args.p_size) });
      return { data: id, error: null };
    }
    if (name === "document_delete") {
      const i = rows.findIndex((r) => r.id === args.p_document);
      if (i < 0) return { data: null, error: { message: "document_not_found", code: "P0001" } };
      rows.splice(i, 1);
      return { data: null, error: null };
    }
    return { data: null, error: { message: "unknown rpc" } };
  };

  const supabase = { from: query, storage, rpc } as unknown as SupabaseClient;
  return { supabase, ...state };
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
