/**
 * Documentos de la empresa (unidad D8, supabase/migrations/20261206080000_documents_client.sql) sobre PGlite. Modelo tras la
 * auditoría de seguridad (F2, F3, F6, F7): el SERVIDOR (service_role) es el único que escribe objetos y da de alta filas
 * (`document_register`, solo service_role, que comprueba que el objeto existe con el tamaño declarado); el cliente conserva sin
 * INSERT ni DELETE el bucket (D1 intacto); `document_delete` (sesión de la persona) se niega mientras el objeto exista; el título
 * lleva un CHECK con el conjunto prohibido de `safeDisplayName`; y `admin_document_retention_set` no marca como probatorio un
 * documento sin objeto.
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
const STAFF = "e0000000-0000-4000-8000-000000000001"; // admin del despacho (staff)

const MIGRATION = "20261206080000_documents_client";
let t: TestDb;
let EA: string;
let EB: string;
let EF: string;

const one = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => t.one<T>(sql, params);
const sha = () => randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, "");
const pathIn = (entity: string, ext = "pdf") => `${entity}/${randomUUID()}.${ext}`;
const MIME: Record<string, string> = { pdf: "application/pdf", jpg: "image/jpeg", png: "image/png", webp: "image/webp" };

/** Lo que haría el servidor al escribir el objeto (storage-api guarda el tamaño en metadata.size). */
const writeObject = (name: string, size: number | null = 2048, bucket = "entity-documents") =>
  t.db.query(`insert into storage.objects (bucket_id, name, metadata) values ($1, $2, $3::jsonb)`, [bucket, name, size === null ? "{}" : JSON.stringify({ size })]);
const removeObject = (name: string) => t.db.query(`delete from storage.objects where bucket_id = 'entity-documents' and name = $1`, [name]);
const objectCount = async (name: string) => (await one<{ n: number }>(`select count(*)::int as n from storage.objects where name = $1`, [name])).n;

type Reg = Partial<{ entity: string; user: string | null; path: string; title: string; category: string; mime: string; size: number; sha: string; country: string | null; issued: string | null; expires: string | null; object: boolean | number }>;
/** Como el servidor: escribe el objeto (salvo `object: false`) y da de alta la fila con la clave de servicio. */
const register = async (r: Reg = {}) => {
  const p = r.path ?? pathIn(r.entity ?? EA);
  const ext = p.split(".").pop()!;
  const size = r.size ?? 2048;
  if (r.object !== false) await writeObject(p, typeof r.object === "number" ? r.object : size);
  const rows = await t.asService<{ id: string }>(
    `select public.document_register($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) as id`,
    [r.entity ?? EA, r.user === undefined ? M : r.user, p, r.title ?? "Certificado", r.category ?? "vat_certificate", r.mime ?? MIME[ext], size, r.sha ?? sha(), r.country ?? null, r.issued ?? null, r.expires ?? null],
  );
  return { id: rows[0]!.id, path: p };
};
const del = (who: string | null, aal: "aal1" | "aal2", id: string, extra: object = {}) => t.as(who, aal, `select public.document_delete($1)`, [id], extra);

beforeAll(async () => {
  t = await createTestDb();
  await t.users(A, M, V, AD, B, MF, STAFF);
  await t.db.query(`update public.profiles set privacy_accepted_at = now(), privacy_policy_version = '2026-12-03'`);
  await t.db.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [MF]);
  await t.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'Admin')`, [STAFF]);
  EA = (await one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Acme GmbH', 'DE') returning id`, [A])).id;
  EB = (await one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Beta SARL', 'FR') returning id`, [B])).id;
  EF = (await one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Fuerte SL', 'ES') returning id`, [MF])).id;
  await t.db.query(
    `insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner'), ($1, $3, 'member'), ($1, $4, 'viewer'), ($1, $5, 'admin'), ($6, $7, 'owner'), ($8, $9, 'owner')`,
    [EA, A, M, V, AD, EB, B, EF, MF],
  );
}, 60_000);

const REG_SIG = "public.document_register(uuid,uuid,text,text,text,text,integer,text,text,date,date)";

describe("la migración existe y deja a D1 como estaba", () => {
  it("tiene su reversión fuera de supabase/migrations y va después de D1", () => {
    const names = migrationFiles().map((f) => path.basename(f));
    expect(names).toContain(`${MIGRATION}.sql`);
    expect(names.indexOf(`${MIGRATION}.sql`)).toBeGreaterThan(names.indexOf("20261203230000_app_domain.sql"));
    expect(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`))).toMatch(/drop function/i);
  });
  it("document_register solo lo ejecuta service_role; document_delete, las personas con sesión", async () => {
    expect(
      await one(
        `select has_function_privilege('anon', '${REG_SIG}', 'execute') as a, has_function_privilege('authenticated', '${REG_SIG}', 'execute') as n, has_function_privilege('public', '${REG_SIG}', 'execute') as p, has_function_privilege('service_role', '${REG_SIG}', 'execute') as s,
                has_function_privilege('anon', 'public.document_delete(uuid)', 'execute') as da, has_function_privilege('authenticated', 'public.document_delete(uuid)', 'execute') as dn, has_function_privilege('public', 'public.document_delete(uuid)', 'execute') as dp`,
      ),
    ).toEqual({ a: false, n: false, p: false, s: true, da: false, dn: true, dp: false });
    await expect(t.as(M, "aal1", `select public.document_register($1, $2, $3, 'T', 'other', 'application/pdf', 10, $4)`, [EA, M, pathIn(EA), sha()])).rejects.toThrow(/permission denied|does not exist/);
    await expect(t.as(null, "aal1", `select public.document_register($1, $2, $3, 'T', 'other', 'application/pdf', 10, $4)`, [EA, M, pathIn(EA), sha()])).rejects.toThrow(/permission denied|does not exist/);
  });
  it("documents sigue sin INSERT ni DELETE para authenticated", async () => {
    expect(await one(`select has_table_privilege('authenticated', 'public.documents', 'insert') as i, has_table_privilege('authenticated', 'public.documents', 'delete') as d`)).toEqual({ i: false, d: false });
    await expect(t.as(A, "aal1", `insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at) values ($1, $2, 'x', 'other', 'application/pdf', 1, $3, now())`, [EA, pathIn(EA), sha()])).rejects.toThrow(/permission denied/);
  });
  it("el cliente no tiene INSERT ni DELETE en el bucket (las restrictivas de D1 siguen), registrado o no (F3)", async () => {
    const d = await register();
    const mine = pathIn(EA);
    for (const who of [A, M, AD, V, null]) {
      await expect(t.as(who, "aal1", `insert into storage.objects (bucket_id, name, metadata) values ('entity-documents', $1, '{"size":10}')`, [mine]), String(who)).rejects.toThrow(/row-level security/);
      // La ruta con fila y objeto tampoco se puede volver a escribir, y el cliente no borra lo suyo.
      await expect(t.as(who, "aal1", `insert into storage.objects (bucket_id, name) values ('entity-documents', $1)`, [d.path]), String(who)).rejects.toThrow(/row-level security/);
      expect(await t.as(who, "aal1", `delete from storage.objects where bucket_id = 'entity-documents' and name = $1 returning name`, [d.path]), String(who)).toEqual([]);
    }
    expect(await objectCount(d.path)).toBe(1);
    expect(await objectCount(mine)).toBe(0);
    // Y no hay políticas permisivas propias de D8 en storage.objects.
    const names = (await t.db.query<{ policyname: string }>(`select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects'`)).rows.map((r) => r.policyname);
    expect(names.filter((n) => /^entity_documents_client_|^entity_documents_(insert|delete)_guard$|no_anon_(insert|delete)/.test(n))).toEqual([]);
    expect(names).toEqual(expect.arrayContaining(["entity_documents_no_client_insert", "entity_documents_no_client_delete"]));
  });
});

describe("document_register (solo el servidor)", () => {
  it("registra a nombre de un member (y owner y admin); la fila lleva a quien sube, sin evidencia ni personal ni encargo", async () => {
    for (const who of [A, M, AD]) {
      const r = await register({ user: who, title: `  Doc de ${who.slice(0, 2)}  `, country: "DE", issued: "2026-01-01", expires: "2027-01-01", category: "tax_residence_certificate" });
      const row = await one<Record<string, unknown>>(`select * from public.documents where id = $1`, [r.id]);
      expect(row).toMatchObject({ entity_id: EA, uploaded_by: who, uploaded_by_staff: false, evidence: false, engagement_id: null, retain_until: null, category: "tax_residence_certificate", country: "DE", title: `Doc de ${who.slice(0, 2)}`, storage_path: r.path, size_bytes: 2048 });
      expect(row.verified_at).not.toBeNull();
    }
  });
  it("no registra a nombre de un viewer, de otro cliente, de nadie o de alguien que no existe", async () => {
    const title = "Intruso";
    await expect(register({ user: V, title })).rejects.toThrow(/document_forbidden/);
    await expect(register({ user: B, title })).rejects.toThrow(/document_forbidden/);
    await expect(register({ user: null, title })).rejects.toThrow(/document_forbidden/);
    await expect(register({ user: randomUUID(), title })).rejects.toThrow(/document_forbidden/);
    await expect(register({ entity: EB, user: M, title })).rejects.toThrow(/document_forbidden/);
    expect((await one<{ n: number }>(`select count(*)::int as n from public.documents where title = $1`, [title])).n).toBe(0);
  });
  it("exige que el objeto exista con el tamaño declarado: sin objeto, con otro tamaño, sin metadatos o en otro bucket, no hay fila (F3)", async () => {
    await expect(register({ object: false })).rejects.toThrow(/document_object_missing/);
    await expect(register({ size: 2048, object: 4096 })).rejects.toThrow(/document_object_missing/);
    const noMeta = pathIn(EA);
    await writeObject(noMeta, null);
    await expect(register({ path: noMeta, object: false })).rejects.toThrow(/document_object_missing/);
    const other = pathIn(EA);
    await t.db.query(`insert into storage.buckets (id, name, public) values ('avatars', 'avatars', false) on conflict do nothing`);
    await writeObject(other, 2048, "avatars");
    await expect(register({ path: other, object: false })).rejects.toThrow(/document_object_missing/);
    const textual = pathIn(EA);
    await t.db.query(`insert into storage.objects (bucket_id, name, metadata) values ('entity-documents', $1, '{"size":"mucho"}')`, [textual]);
    await expect(register({ path: textual, object: false })).rejects.toThrow(/document_object_missing/);
    expect((await one<{ n: number }>(`select count(*)::int as n from public.documents where storage_path = any ($1)`, [[noMeta, other, textual]])).n).toBe(0);
    // El caso feliz de control.
    expect((await register({ size: 3000 })).id).toMatch(/^[0-9a-f-]{36}$/);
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
    for (const [label, r] of bad) await expect(register({ ...r, object: false }), label).rejects.toThrow(/document_invalid/);
  });
  it("el mismo archivo (mismo hash) en la misma empresa es un duplicado; en otra empresa, no", async () => {
    const h = sha();
    await register({ sha: h });
    await expect(register({ sha: h, user: A })).rejects.toThrow(/document_duplicate/);
    expect((await register({ entity: EB, user: B, sha: h })).id).toMatch(/^[0-9a-f-]{36}$/);
  });
  it("los topes de D1 siguen valiendo: 2.000 por empresa y 10 GB por cuenta", async () => {
    const E = (await one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Tope SL', 'ES') returning id`, [M])).id;
    await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [E, M]);
    await t.db.query(
      `insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at)
       select $1::uuid, $1::text || '/' || gen_random_uuid() || '.pdf', 'D', 'other', 'application/pdf', 1, encode(sha256(convert_to(i::text, 'UTF8')), 'hex'), now() from generate_series(1, 2000) i`,
      [E],
    );
    await expect(register({ entity: E })).rejects.toThrow(/hard_limit:documents/);
    const E2 = (await one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Grande SL', 'ES') returning id`, [B])).id;
    await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [E2, B]);
    await t.db.query(
      `insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at)
       select $1::uuid, $1::text || '/' || gen_random_uuid() || '.pdf', 'D', 'other', 'application/pdf', 10485760, encode(sha256(convert_to('b' || i::text, 'UTF8')), 'hex'), now() from generate_series(1, 1023) i`,
      [E2],
    );
    await expect(register({ entity: E2, user: B, size: 10485760 })).rejects.toThrow(/hard_limit:storage/);
  }, 60_000);
});

describe("título seguro: CHECK con el mismo conjunto prohibido que safeDisplayName (F7)", () => {
  const FORBIDDEN: Array<[string, string]> = [
    ["etiqueta", "<b>Factura</b>"],
    ["comillas dobles", 'Factura "final"'],
    ["apóstrofo", "Factura d'octubre"],
    ["acento grave", "Factura `1`"],
    ["barra invertida", "Factura\\1"],
    ["salto de línea", "Factura\nfinal"],
    ["retorno de carro", "Factura\rfinal"],
    ["tabulador", "Factura\tfinal"],
    ["carácter de control", "Factura\u0007"],
    ["DEL y C1", "Factura\u007f\u0085"],
    ["guion blando", "Fac­tura"],
    ["marca de dirección (RLM)", "Factura‏"],
    ["anulación de dirección (RLO)", "Factura‮gnp.exe"],
    ["aislamiento de dirección", "Factura⁦x⁩"],
    ["espacio de ancho cero", "Fac​tura"],
    ["separador de línea U+2028", "Factura final"],
    ["marca de orden de bytes", "﻿Factura"],
    ["caracteres de anotación", "Factura￹x"],
    ["letra árabe de marca", "Factura؜"],
    ["separador mongol", "Factura᠎"],
    ["word joiner", "Factura⁠"],
  ];
  it("un member no puede poner un título con esos caracteres editando por PostgREST (documents_update)", async () => {
    const d = await register();
    for (const [label, title] of FORBIDDEN) {
      await expect(t.as(M, "aal1", `update public.documents set title = $2 where id = $1`, [d.id, title]), label).rejects.toThrow(/documents_title_safe/);
    }
    expect((await one<{ title: string }>(`select title from public.documents where id = $1`, [d.id])).title).toBe("Certificado");
  });
  it("el alta del servidor tampoco los admite (la base de datos no se fía del código que escribe)", async () => {
    for (const [label, title] of FORBIDDEN.slice(0, 6)) await expect(register({ title }), label).rejects.toThrow(/documents_title_safe/);
  });
  it("los títulos normales, con acentos, ñ, guiones, paréntesis y alfabetos no latinos, siguen valiendo", async () => {
    const d = await register();
    for (const title of ["Certificado de IVA – Ñandú (2026) n.º 4/7", "Récépissé de déclaration 2026", "Rechnung Nr. 1234 & Co.", "発注書 2026", "Квитанция", "Ünïcödé; coma, punto. 100% [ok] {x}"]) {
      await t.as(M, "aal1", `update public.documents set title = $2 where id = $1`, [d.id, title]);
      expect((await one<{ title: string }>(`select title from public.documents where id = $1`, [d.id])).title).toBe(title);
    }
  });
});

describe("document_delete (sesión de la persona; solo con el objeto ya quitado)", () => {
  it("se niega mientras el objeto exista; con el objeto quitado, borra la fila (F2)", async () => {
    const d = await register();
    await expect(del(M, "aal1", d.id)).rejects.toThrow(/document_object_exists/);
    await expect(del(A, "aal1", d.id)).rejects.toThrow(/document_object_exists/);
    expect((await one<{ n: number }>(`select count(*)::int as n from public.documents where id = $1`, [d.id])).n).toBe(1);
    await removeObject(d.path);
    await del(M, "aal1", d.id);
    expect((await one<{ n: number }>(`select count(*)::int as n from public.documents where id = $1`, [d.id])).n).toBe(0);
  });
  it("sin la aceptación vigente de las condiciones (LEGAL-2) no borra nada, aunque sea miembro y el objeto ya no esté", async () => {
    const P = "dddddddd-0000-4000-8000-0000000000f9";
    await t.pendingUsers(P);
    await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'member')`, [EA, P]);
    const d = await register({ user: P });
    await removeObject(d.path);
    await expect(del(P, "aal1", d.id)).rejects.toThrow(/terms_not_accepted/);
    expect((await one<{ n: number }>(`select count(*)::int as n from public.documents where id = $1`, [d.id])).n).toBe(1);
    await t.acceptCurrent(P);
    await del(P, "aal1", d.id);
    expect((await one<{ n: number }>(`select count(*)::int as n from public.documents where id = $1`, [d.id])).n).toBe(0);
  });
  it("quien no puede gestionar el documento recibe «no existe», no el estado del objeto", async () => {
    const d = await register({ user: A });
    for (const who of [V, B]) await expect(del(who, who === B ? "aal2" : "aal1", d.id)).rejects.toThrow(/document_not_found/);
    await expect(del(null, "aal1", d.id)).rejects.toThrow(/permission denied/);
    await expect(del(A, "aal1", randomUUID())).rejects.toThrow(/document_not_found/);
    await removeObject(d.path);
    expect((await one<{ n: number }>(`select count(*)::int as n from public.documents where id = $1`, [d.id])).n).toBe(1);
  });
  it("borra lo del cliente (también lo que subió otro miembro) y no lo ajeno ni lo que no puede gestionar", async () => {
    const mine = await register({ user: M });
    await removeObject(mine.path);
    await del(A, "aal1", mine.id); // el owner borra lo que subió un member
    expect((await one<{ n: number }>(`select count(*)::int as n from public.documents where id = $1`, [mine.id])).n).toBe(0);
    const ev = await register({ user: A });
    await t.db.query(`update public.documents set evidence = true, retain_until = current_date + 365 where id = $1`, [ev.id]);
    await removeObject(ev.path);
    await expect(del(A, "aal1", ev.id)).rejects.toThrow(/document_not_found/);
    const staff = await register({ user: A });
    await t.db.query(`update public.documents set uploaded_by_staff = true where id = $1`, [staff.id]);
    await removeObject(staff.path);
    await expect(del(A, "aal1", staff.id)).rejects.toThrow(/document_not_found/);
    const receipt = await register({ user: A });
    await t.db.query(`update public.documents set category = 'payment_receipt' where id = $1`, [receipt.id]);
    await removeObject(receipt.path);
    await expect(del(M, "aal1", receipt.id)).rejects.toThrow(/document_not_found/);
    await del(AD, "aal1", receipt.id); // owner y admin sí borran lo del encargo no probatorio
    expect((await one<{ n: number }>(`select count(*)::int as n from public.documents where id = any ($1)`, [[ev.id, staff.id, receipt.id]])).n).toBe(2);
  });
  it("con un factor verificado exige aal2; una sesión anónima de Supabase no borra", async () => {
    const d = await register({ entity: EF, user: MF });
    await removeObject(d.path);
    await expect(del(MF, "aal1", d.id)).rejects.toThrow(/document_forbidden/);
    await expect(del(MF, "aal2", d.id, { is_anonymous: true })).rejects.toThrow(/document_forbidden/);
    await del(MF, "aal2", d.id);
  });
});

describe("admin_document_retention_set: lo probatorio exige un objeto que exista (F6)", () => {
  const setEvidence = (id: string, evidence: boolean, until: string | null = "current_date + 30") =>
    t.asService(`select public.admin_document_retention_set($1, 'a@x.test', $2, $3, ${until}, 'Plazo legal cumplido') as ok`, [STAFF, id, evidence]);
  it("no pasa a probatorio un documento cuyo objeto ya no está (borrado a medias)", async () => {
    const d = await register({ user: A });
    await removeObject(d.path);
    await expect(setEvidence(d.id, true)).rejects.toThrow(/document_object_missing/);
    expect((await one<{ evidence: boolean }>(`select evidence from public.documents where id = $1`, [d.id])).evidence).toBe(false);
    // Y la fila se puede terminar de borrar (el cliente no ha perdido nada).
    await del(A, "aal1", d.id);
  });
  it("con el objeto presente sí; y quien ya era probatorio conserva sus opciones aunque falte el objeto", async () => {
    const d = await register({ user: A });
    expect(await setEvidence(d.id, true)).toEqual([{ ok: true }]);
    await removeObject(d.path);
    expect(await setEvidence(d.id, true, "current_date + 90")).toEqual([{ ok: true }]);
    expect(await setEvidence(d.id, false, "null")).toEqual([{ ok: true }]);
  });
  it("sigue siendo solo para service_role y administrador del despacho", async () => {
    const d = await register({ user: A });
    await expect(t.as(A, "aal2", `select public.admin_document_retention_set($1, 'a@x.test', $2, true, null, 'Plazo legal cumplido')`, [STAFF, d.id])).rejects.toThrow(/permission denied/);
    await expect(t.asService(`select public.admin_document_retention_set($1, 'a@x.test', $2, true, null, 'Plazo legal cumplido')`, [A, d.id])).rejects.toThrow(/permission denied/);
  });
});

describe("reversión", () => {
  it("revertir quita las funciones y el CHECK, devuelve la función de D1 y se puede volver a aplicar", async () => {
    const r = await createTestDb();
    await r.users(A);
    await r.db.query(`update public.profiles set privacy_accepted_at = now() where id = $1`, [A]);
    const E = (await r.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'X', 'DE') returning id`, [A])).id;
    await r.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [E, A]);
    const p = `${E}/${randomUUID()}.pdf`;
    await r.db.query(`insert into storage.objects (bucket_id, name, metadata) values ('entity-documents', $1, '{"size":10}')`, [p]);
    await r.asService(`select public.document_register($1, $2, $3, 'T', 'other', 'application/pdf', 10, $4)`, [E, A, p, sha()]);
    await r.db.exec(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`)));
    await expect(r.asService(`select public.document_register($1, $2, $3, 'T', 'other', 'application/pdf', 10, $4)`, [E, A, `${E}/${randomUUID()}.pdf`, sha()])).rejects.toThrow(/does not exist|function/);
    expect((await r.one<{ n: number }>(`select count(*)::int as n from pg_constraint where conname = 'documents_title_safe'`)).n).toBe(0);
    expect((await r.one<{ n: number }>(`select count(*)::int as n from public.documents`)).n).toBe(1); // los datos no se tocan
    // El cliente sigue sin INSERT ni DELETE en el bucket, antes y después.
    await expect(r.as(A, "aal1", `insert into storage.objects (bucket_id, name) values ('entity-documents', $1)`, [`${E}/${randomUUID()}.pdf`])).rejects.toThrow(/row-level security/);
    await r.db.exec(readSql(path.join(path.dirname(migrationFiles()[0]!), `${MIGRATION}.sql`)));
  }, 60_000);
});
