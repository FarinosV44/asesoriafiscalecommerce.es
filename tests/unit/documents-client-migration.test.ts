/**
 * Documentos subidos desde la sesión de la persona (unidad D8, supabase/migrations/20261206080000_documents_client.sql) sobre
 * PGlite: `document_register` y `document_delete` (rol, segundo factor, sesión anónima, validación, duplicado, topes), y las
 * políticas de storage.objects del bucket entity-documents (subir solo lo ya registrado por quien sube, borrar solo lo que el
 * cliente gestiona, nada de sobrescribir, techo restrictivo frente a políticas genéricas) y su reversión.
 */
import { randomUUID } from "node:crypto";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, migrationFiles, readSql, rollbackDir, type TestDb } from "./helpers/pglite";

const A = "a0000000-0000-4000-8000-000000000001"; // owner de EA
const M = "a0000000-0000-4000-8000-000000000002"; // member de EA
const V = "a0000000-0000-4000-8000-000000000003"; // viewer de EA
const AD = "a0000000-0000-4000-8000-000000000004"; // admin de EA
const B = "b0000000-0000-4000-8000-000000000001"; // owner de EB (otro cliente)
const MF = "d0000000-0000-4000-8000-000000000001"; // con factor verificado (owner de EF)

const MIGRATION = "20261206080000_documents_client";
let t: TestDb;
let EA: string;
let EB: string;
let EF: string;

const one = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => t.one<T>(sql, params);
const sha = () => randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, "");
const pathIn = (entity: string, ext = "pdf") => `${entity}/${randomUUID()}.${ext}`;
const MIME: Record<string, string> = { pdf: "application/pdf", jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

type Reg = Partial<{ entity: string; path: string; title: string; category: string; mime: string; size: number; sha: string; country: string | null; issued: string | null; expires: string | null }>;
const register = (who: string | null, aal: "aal1" | "aal2", r: Reg = {}, extra: object = {}) => {
  const p = r.path ?? pathIn(r.entity ?? EA);
  const ext = p.split(".").pop()!;
  return t.as<{ id: string }>(
    who,
    aal,
    `select public.document_register($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) as id`,
    [r.entity ?? EA, p, r.title ?? "Certificado", r.category ?? "vat_certificate", r.mime ?? MIME[ext], r.size ?? 2048, r.sha ?? sha(), r.country ?? null, r.issued ?? null, r.expires ?? null],
    extra,
  ).then((rows) => ({ id: rows[0]!.id, path: p }));
};
const putObject = (who: string | null, aal: "aal1" | "aal2", name: string) => t.as(who, aal, `insert into storage.objects (bucket_id, name) values ('entity-documents', $1)`, [name]);
const rmObject = (who: string | null, aal: "aal1" | "aal2", name: string) => t.as(who, aal, `delete from storage.objects where bucket_id = 'entity-documents' and name = $1 returning name`, [name]);
const objectCount = async (name: string) => (await one<{ n: number }>(`select count(*)::int as n from storage.objects where name = $1`, [name])).n;

beforeAll(async () => {
  t = await createTestDb();
  await t.users(A, M, V, AD, B, MF);
  await t.db.query(`update public.profiles set privacy_accepted_at = now(), privacy_policy_version = '2026-12-03'`);
  await t.db.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [MF]);
  EA = (await one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Acme GmbH', 'DE') returning id`, [A])).id;
  EB = (await one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Beta SARL', 'FR') returning id`, [B])).id;
  EF = (await one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Fuerte SL', 'ES') returning id`, [MF])).id;
  await t.db.query(
    `insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'member'), ($1, $4, 'viewer'), ($1, $5, 'admin'), ($6, $7, 'owner'), ($8, $9, 'owner')`,
    [EA, A, M, V, AD, EB, B, EF, MF],
  );
}, 60_000);

describe("la migración existe y no toca las tablas de D1", () => {
  it("tiene su reversión fuera de supabase/migrations y va después de D1", () => {
    const names = migrationFiles().map((f) => path.basename(f));
    expect(names).toContain(`${MIGRATION}.sql`);
    expect(names.indexOf(`${MIGRATION}.sql`)).toBeGreaterThan(names.indexOf("20261203230000_app_domain.sql"));
    expect(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`))).toMatch(/drop function/i);
  });
  it("documents sigue sin INSERT ni DELETE para authenticated: el alta y el borrado pasan por las dos funciones", async () => {
    expect((await one<{ i: boolean; d: boolean }>(`select has_table_privilege('authenticated', 'public.documents', 'insert') as i, has_table_privilege('authenticated', 'public.documents', 'delete') as d`))).toEqual({ i: false, d: false });
    expect((await one<{ a: boolean; n: boolean; p: boolean }>(`select has_function_privilege('anon', 'public.document_register(uuid,text,text,text,text,integer,text,text,date,date)', 'execute') as a, has_function_privilege('authenticated', 'public.document_register(uuid,text,text,text,text,integer,text,text,date,date)', 'execute') as n, has_function_privilege('public', 'public.document_delete(uuid)', 'execute') as p`))).toEqual({ a: false, n: true, p: false });
    await expect(t.as(A, "aal1", `insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at) values ($1, $2, 'x', 'other', 'application/pdf', 1, $3, now())`, [EA, pathIn(EA), sha()])).rejects.toThrow(/permission denied/);
  });
});

describe("document_register", () => {
  it("un member (y owner y admin) registra; la fila lleva a quien sube, sin evidencia ni personal ni encargo", async () => {
    for (const who of [A, M, AD]) {
      const r = await register(who, "aal1", { title: `  Doc de ${who.slice(0, 2)}  `, country: "DE", issued: "2026-01-01", expires: "2027-01-01", category: "tax_residence_certificate" });
      const row = await one<Record<string, unknown>>(`select * from public.documents where id = $1`, [r.id]);
      expect(row).toMatchObject({ entity_id: EA, uploaded_by: who, uploaded_by_staff: false, evidence: false, engagement_id: null, retain_until: null, category: "tax_residence_certificate", country: "DE", title: `Doc de ${who.slice(0, 2)}`, storage_path: r.path });
      expect(row.verified_at).not.toBeNull();
    }
  });
  it("un viewer, otro cliente, anon y una sesión anónima no registran nada", async () => {
    await expect(register(V, "aal1")).rejects.toThrow(/document_forbidden/);
    await expect(register(B, "aal1")).rejects.toThrow(/document_forbidden/);
    await expect(register(B, "aal2", { entity: EA })).rejects.toThrow(/document_forbidden/);
    await expect(register(null, "aal1")).rejects.toThrow(/permission denied|document_forbidden/);
    await expect(register(A, "aal1", {}, { is_anonymous: true })).rejects.toThrow(/document_forbidden/);
    expect((await one<{ n: number }>(`select count(*)::int as n from public.documents where title = 'Certificado'`)).n).toBe(0);
  });
  it("con un factor verificado exige aal2 (el segundo factor se comprueba dentro de la función)", async () => {
    await expect(register(MF, "aal1", { entity: EF })).rejects.toThrow(/document_forbidden/);
    expect((await register(MF, "aal2", { entity: EF })).id).toMatch(/^[0-9a-f-]{36}$/);
  });
  it("rechaza lo mal formado sin texto de la base de datos: ruta ajena o con forma rara, extensión y tipo que no casan, categoría reservada o desconocida, tamaño, hash, título, país y fechas", async () => {
    const bad: Array<[string, Reg]> = [
      ["ruta de otra entidad", { path: pathIn(EB) }],
      ["ruta con forma rara", { path: `${EA}/../x.pdf`, mime: "application/pdf" }],
      ["ruta con mayúsculas", { path: pathIn(EA).toUpperCase(), mime: "application/pdf" }],
      ["extensión svg", { path: `${EA}/${randomUUID()}.svg`, mime: "image/svg+xml" }],
      ["tipo que no casa con la extensión", { path: pathIn(EA, "pdf"), mime: "image/png" }],
      ["html como pdf", { path: pathIn(EA, "pdf"), mime: "text/html" }],
      ["categoría de encargo", { category: "mandate" }],
      ["hoja de encargo", { category: "engagement_letter" }],
      ["justificante de pago", { category: "payment_receipt" }],
      ["categoría desconocida", { category: "kyc" }],
      ["tamaño 0", { size: 0 }],
      ["tamaño de más de 10 MB", { size: 10485761 }],
      ["hash corto", { sha: "abc" }],
      ["hash en mayúsculas", { sha: sha().toUpperCase() }],
      ["título vacío", { title: "   " }],
      ["título de más de 160", { title: "x".repeat(161) }],
      ["país en minúsculas", { country: "de" }],
      ["caduca antes de emitirse", { issued: "2026-05-01", expires: "2026-04-01" }],
    ];
    for (const [label, r] of bad) await expect(register(A, "aal1", r), label).rejects.toThrow(/document_invalid/);
  });
  it("el mismo archivo (mismo hash) en la misma empresa es un duplicado; en otra empresa, no", async () => {
    const h = sha();
    await register(A, "aal1", { sha: h });
    await expect(register(M, "aal1", { sha: h })).rejects.toThrow(/document_duplicate/);
    expect((await register(B, "aal1", { entity: EB, sha: h })).id).toMatch(/^[0-9a-f-]{36}$/);
  });
  it("los topes de D1 siguen valiendo: 2.000 por empresa y 10 GB por cuenta", async () => {
    const E = (await one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Tope SL', 'ES') returning id`, [M])).id;
    await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [E, M]);
    await t.db.query(
      `insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at)
       select $1::uuid, $1::text || '/' || gen_random_uuid() || '.pdf', 'D', 'other', 'application/pdf', 1, encode(sha256(convert_to(i::text, 'UTF8')), 'hex'), now() from generate_series(1, 2000) i`,
      [E],
    );
    await expect(register(M, "aal1", { entity: E })).rejects.toThrow(/hard_limit:documents/);
    const E2 = (await one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Grande SL', 'ES') returning id`, [B])).id;
    await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [E2, B]);
    // 1.023 archivos de 10 MB (más lo que ya tiene B) en la cuenta de B: se rellenan por SQL y otro de 10 MB ya no cabe en 10 GB.
    await t.db.query(
      `insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at)
       select $1::uuid, $1::text || '/' || gen_random_uuid() || '.pdf', 'D', 'other', 'application/pdf', 10485760, encode(sha256(convert_to('b' || i::text, 'UTF8')), 'hex'), now() from generate_series(1, 1023) i`,
      [E2],
    );
    await expect(register(B, "aal1", { entity: E2, size: 10485760 })).rejects.toThrow(/hard_limit:storage/);
  }, 60_000);
});

describe("document_delete", () => {
  it("borra lo del cliente (también lo que subió otro miembro) y no lo ajeno ni lo que no puede gestionar", async () => {
    const mine = await register(M, "aal1");
    await t.as(A, "aal1", `select public.document_delete($1)`, [mine.id]); // el owner borra lo que subió un member
    expect((await one<{ n: number }>(`select count(*)::int as n from public.documents where id = $1`, [mine.id])).n).toBe(0);
    const other = await register(A, "aal1");
    await expect(t.as(B, "aal2", `select public.document_delete($1)`, [other.id])).rejects.toThrow(/document_not_found/);
    await expect(t.as(V, "aal1", `select public.document_delete($1)`, [other.id])).rejects.toThrow(/document_not_found/);
    await expect(t.as(null, "aal1", `select public.document_delete($1)`, [other.id])).rejects.toThrow(/permission denied/);
    await expect(t.as(A, "aal1", `select public.document_delete($1)`, [randomUUID()])).rejects.toThrow(/document_not_found/);
    expect((await one<{ n: number }>(`select count(*)::int as n from public.documents where id = $1`, [other.id])).n).toBe(1);
  });
  it("no borra lo probatorio, lo subido por el personal ni lo del encargo (salvo owner y admin lo no probatorio del encargo)", async () => {
    const ev = await register(A, "aal1");
    await t.db.query(`update public.documents set evidence = true, retain_until = current_date + 365 where id = $1`, [ev.id]);
    await expect(t.as(A, "aal1", `select public.document_delete($1)`, [ev.id])).rejects.toThrow(/document_not_found/);
    const staff = await register(A, "aal1");
    await t.db.query(`update public.documents set uploaded_by_staff = true where id = $1`, [staff.id]);
    await expect(t.as(A, "aal1", `select public.document_delete($1)`, [staff.id])).rejects.toThrow(/document_not_found/);
    const receipt = await register(A, "aal1");
    await t.db.query(`update public.documents set category = 'payment_receipt' where id = $1`, [receipt.id]);
    await expect(t.as(M, "aal1", `select public.document_delete($1)`, [receipt.id])).rejects.toThrow(/document_not_found/);
    await t.as(AD, "aal1", `select public.document_delete($1)`, [receipt.id]);
    expect((await one<{ n: number }>(`select count(*)::int as n from public.documents where id = any ($1)`, [[ev.id, staff.id, receipt.id]])).n).toBe(2);
  });
  it("con un factor verificado exige aal2", async () => {
    const d = await register(MF, "aal2", { entity: EF });
    await expect(t.as(MF, "aal1", `select public.document_delete($1)`, [d.id])).rejects.toThrow(/document_forbidden/);
    await t.as(MF, "aal2", `select public.document_delete($1)`, [d.id]);
  });
});

describe("storage: subir solo lo ya registrado por quien sube", () => {
  it("el flujo completo: registrar → subir el objeto → leerlo → borrar el objeto → borrar la fila", async () => {
    const d = await register(M, "aal1");
    await putObject(M, "aal1", d.path);
    expect(await objectCount(d.path)).toBe(1);
    expect((await t.as(A, "aal1", `select name from storage.objects where name = $1`, [d.path])).length).toBe(1);
    expect((await t.as(V, "aal1", `select name from storage.objects where name = $1`, [d.path])).length).toBe(1);
    expect(await t.as(B, "aal2", `select name from storage.objects where name = $1`, [d.path])).toEqual([]);
    // Orden de la aplicación: primero el objeto (la política exige que la fila exista), luego la fila.
    expect(await rmObject(M, "aal1", d.path)).toEqual([{ name: d.path }]);
    expect(await objectCount(d.path)).toBe(0);
    await t.as(M, "aal1", `select public.document_delete($1)`, [d.id]);
  });
  it("sin fila registrada no se sube nada: ni una ruta inventada ni otra empresa ni la de un huérfano", async () => {
    await expect(putObject(A, "aal2", pathIn(EA))).rejects.toThrow(/row-level security/);
    const theirs = await register(B, "aal1", { entity: EB });
    await expect(putObject(A, "aal2", theirs.path)).rejects.toThrow(/row-level security/);
    await expect(putObject(M, "aal1", `${EA}/${randomUUID()}.pdf`)).rejects.toThrow(/row-level security/);
  });
  it("solo sube quien registró la fila: otro miembro de la empresa no puede subir bytes a una ruta ajena", async () => {
    const d = await register(M, "aal1");
    await expect(putObject(A, "aal1", d.path)).rejects.toThrow(/row-level security/);
    await expect(putObject(AD, "aal1", d.path)).rejects.toThrow(/row-level security/);
    await expect(putObject(V, "aal1", d.path)).rejects.toThrow(/row-level security/);
    await putObject(M, "aal1", d.path);
  });
  it("la ventana de subida es de 30 minutos desde el registro", async () => {
    const d = await register(M, "aal1");
    await t.db.query(`update public.documents set created_at = now() - interval '31 minutes' where id = $1`, [d.id]);
    await expect(putObject(M, "aal1", d.path)).rejects.toThrow(/row-level security/);
  });
  it("no se sube lo probatorio ni lo marcado como del personal, aunque la fila sea suya y reciente", async () => {
    const ev = await register(M, "aal1");
    await t.db.query(`update public.documents set evidence = true, retain_until = current_date + 30 where id = $1`, [ev.id]);
    await expect(putObject(M, "aal1", ev.path)).rejects.toThrow(/row-level security/);
    const st = await register(M, "aal1");
    await t.db.query(`update public.documents set uploaded_by_staff = true where id = $1`, [st.id]);
    await expect(putObject(M, "aal1", st.path)).rejects.toThrow(/row-level security/);
  });
  it("con un factor verificado, subir y borrar objetos exige aal2 (la restrictiva mfa_required de D1 sigue en pie)", async () => {
    const d = await register(MF, "aal2", { entity: EF });
    await expect(putObject(MF, "aal1", d.path)).rejects.toThrow(/row-level security/);
    await putObject(MF, "aal2", d.path);
    expect(await rmObject(MF, "aal1", d.path)).toEqual([]);
    expect(await rmObject(MF, "aal2", d.path)).toEqual([{ name: d.path }]);
  });
  it("anon no sube ni borra, y las sesiones anónimas de Supabase tampoco", async () => {
    const d = await register(M, "aal1");
    await expect(putObject(null, "aal1", d.path)).rejects.toThrow(/row-level security/);
    await expect(t.as(M, "aal1", `insert into storage.objects (bucket_id, name) values ('entity-documents', $1)`, [d.path], { is_anonymous: true })).rejects.toThrow(/row-level security/);
    await putObject(M, "aal1", d.path);
    expect(await rmObject(null, "aal1", d.path)).toEqual([]);
    expect(await t.as(M, "aal1", `delete from storage.objects where name = $1 returning name`, [d.path], { is_anonymous: true })).toEqual([]);
    expect(await objectCount(d.path)).toBe(1);
  });
});

describe("storage: borrar solo lo que el cliente gestiona", () => {
  it("un viewer, otro cliente y anon no borran; un member sí borra lo de su empresa", async () => {
    const d = await register(A, "aal1");
    await putObject(A, "aal1", d.path);
    expect(await rmObject(V, "aal1", d.path)).toEqual([]);
    expect(await rmObject(B, "aal2", d.path)).toEqual([]);
    expect(await rmObject(null, "aal1", d.path)).toEqual([]);
    expect(await objectCount(d.path)).toBe(1);
    expect(await rmObject(M, "aal1", d.path)).toEqual([{ name: d.path }]);
  });
  it("no se borra lo probatorio, lo del personal ni un objeto sin fila (huérfano); lo del encargo, solo owner y admin", async () => {
    const ev = await register(A, "aal1");
    await putObject(A, "aal1", ev.path);
    await t.db.query(`update public.documents set evidence = true, retain_until = current_date + 365 where id = $1`, [ev.id]);
    expect(await rmObject(A, "aal1", ev.path)).toEqual([]);
    const st = await register(A, "aal1");
    await putObject(A, "aal1", st.path);
    await t.db.query(`update public.documents set uploaded_by_staff = true where id = $1`, [st.id]);
    expect(await rmObject(A, "aal1", st.path)).toEqual([]);
    const orphan = pathIn(EA);
    await t.db.query(`insert into storage.objects (bucket_id, name) values ('entity-documents', $1)`, [orphan]);
    expect(await rmObject(A, "aal1", orphan)).toEqual([]);
    const rc = await register(A, "aal1");
    await putObject(A, "aal1", rc.path);
    await t.db.query(`update public.documents set category = 'payment_receipt' where id = $1`, [rc.id]);
    expect(await rmObject(M, "aal1", rc.path)).toEqual([]);
    expect(await rmObject(AD, "aal1", rc.path)).toEqual([{ name: rc.path }]);
    for (const p of [ev.path, st.path, orphan]) expect(await objectCount(p)).toBe(1);
  });
  it("el objeto no se actualiza ni se mueve a otra ruta (sin sobrescribir)", async () => {
    const d = await register(M, "aal1");
    await putObject(M, "aal1", d.path);
    expect(await t.as(M, "aal1", `update storage.objects set metadata = '{"x":1}' where name = $1 returning name`, [d.path])).toEqual([]);
    const other = await register(M, "aal1");
    // Mover un objeto a otra ruta: no hay política de UPDATE, no toca ninguna fila.
    await t.as(M, "aal1", `update storage.objects set name = $2 where name = $1`, [d.path, other.path]);
    expect(await objectCount(other.path)).toBe(0);
    expect(await objectCount(d.path)).toBe(1);
  });
});

describe("el techo restrictivo resiste a una política permisiva genérica posterior", () => {
  it("con generic_insert/generic_delete abiertas, el bucket sigue exigiendo la misma condición", async () => {
    await t.db.query(`insert into storage.buckets (id, name, public) values ('avatars', 'avatars', false) on conflict do nothing`);
    await t.db.query(`create policy generic_insert on storage.objects for insert to anon, authenticated with check (true)`);
    await t.db.query(`create policy generic_delete on storage.objects for delete to anon, authenticated using (true)`);
    try {
      await t.as(A, "aal1", `insert into storage.objects (bucket_id, name) values ('avatars', $1)`, [`${A}/x.png`]); // la genérica abre otros buckets
      await expect(putObject(A, "aal1", pathIn(EA))).rejects.toThrow(/row-level security/);
      await expect(putObject(null, "aal1", pathIn(EA))).rejects.toThrow(/row-level security|permission denied/);
      const d = await register(M, "aal1");
      await expect(putObject(A, "aal1", d.path)).rejects.toThrow(/row-level security/); // no es suya
      await putObject(M, "aal1", d.path);
      const ev = await register(A, "aal1");
      await t.db.query(`update public.documents set evidence = true, retain_until = current_date + 30 where id = $1`, [ev.id]);
      await t.db.query(`insert into storage.objects (bucket_id, name) values ('entity-documents', $1)`, [ev.path]);
      expect(await rmObject(A, "aal1", ev.path)).toEqual([]);
      expect(await rmObject(null, "aal1", ev.path)).toEqual([]);
      expect(await rmObject(V, "aal1", d.path)).toEqual([]); // un viewer no cumple la condición aunque la genérica lo permita
      expect(await rmObject(M, "aal1", d.path)).toEqual([{ name: d.path }]);
    } finally {
      await t.db.exec(`drop policy generic_insert on storage.objects; drop policy generic_delete on storage.objects`);
      await t.db.query(`delete from storage.objects where bucket_id = 'avatars'`);
    }
  });
});

describe("reversión", () => {
  it("revertir restablece las restrictivas de D1 (nadie sube ni borra) y se puede volver a aplicar", async () => {
    const r = await createTestDb();
    await r.users(A);
    await r.db.query(`update public.profiles set privacy_accepted_at = now() where id = $1`, [A]);
    const E = (await r.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'X', 'DE') returning id`, [A])).id;
    await r.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [E, A]);
    const p = `${E}/${randomUUID()}.pdf`;
    await r.as(A, "aal1", `select public.document_register($1, $2, 'T', 'other', 'application/pdf', 10, $3)`, [E, p, sha()]);
    await r.as(A, "aal1", `insert into storage.objects (bucket_id, name) values ('entity-documents', $1)`, [p]);
    await r.db.exec(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`)));
    await expect(r.as(A, "aal1", `insert into storage.objects (bucket_id, name) values ('entity-documents', $1)`, [`${E}/${randomUUID()}.pdf`])).rejects.toThrow(/row-level security/);
    expect(await r.as(A, "aal1", `delete from storage.objects where name = $1 returning name`, [p])).toEqual([]);
    await expect(r.as(A, "aal1", `select public.document_register($1, $2, 'T', 'other', 'application/pdf', 10, $3)`, [E, `${E}/${randomUUID()}.pdf`, sha()])).rejects.toThrow(/does not exist|function/);
    expect((await r.one<{ n: number }>(`select count(*)::int as n from public.documents`)).n).toBe(1); // los datos no se tocan
    await r.db.exec(readSql(path.join(path.dirname(migrationFiles()[0]!), `${MIGRATION}.sql`)));
  }, 60_000);
});
