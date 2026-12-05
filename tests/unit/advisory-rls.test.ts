/**
 * Solicitudes de encargo profesional (advisory_requests, adaptada a ECC) sobre PGlite: nadie desde el navegador lee ni
 * escribe la tabla ni ejecuta sus funciones (ni un admin con MFA); el alta aplica el límite por correo; el acuse tiene su
 * cupo; la purga respeta la retención; el cambio de estado lo hace solo un admin activo y deja la fila de auditoría sin el
 * enlace ni la nota. Portado de AFD (advisory-rls.test.ts).
 */
import { createHash } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./helpers/pglite";

const A = "11111111-1111-4111-8111-111111111111";
const ADMIN = "44444444-4444-4444-8444-444444444444";
const SUPPORT = "55555555-5555-4555-8555-555555555555";
let t: TestDb;

/** La clave es la huella del correo normalizado (la calcula el servidor); aquí basta con una cadena de 64 hex. */
const key = (email: string) => createHash("sha256").update(email.toLowerCase()).digest("hex");
const MSG = "Vendemos en Amazon desde Alemania y necesitamos representante fiscal en España.";
type Created = { id: string | null; outcome: string };
const create = (email: string, perEmail = 3, k = key(email)) =>
  t.asService<Created>(
    `select * from public.advisory_request_create('representacion-fiscal', 'Ana Weber', $1, $2, '+49 30 1234567', 'Nordlicht GmbH', 'de', 'de 811.907-980', $3, '2026-12-03', 'de', $4)`,
    [email, k, MSG, perEmail],
  );
const createWith = (args: Partial<Record<"service" | "country" | "vat" | "locale" | "email", string | null>>) =>
  t.asService<Created>(`select * from public.advisory_request_create($1, 'Ana', $2, $3, null, null, $4, $5, $6, '2026-12-03', $7)`, [
    args.service ?? null,
    args.email ?? "z@example.test",
    "b".repeat(64),
    args.country ?? null,
    args.vat ?? null,
    MSG,
    args.locale ?? "es",
  ]);
const claimAck = (id: string, k: string, perKey = 1, global = 50) =>
  t.asService<{ ok: boolean }>(`select public.advisory_ack_claim($1, $2, $3, $4) as ok`, [id, k, perKey, global]).then((r) => r[0].ok);

beforeAll(async () => {
  t = await createTestDb();
  for (const [id, email] of [[A, "ana@example.test"], [ADMIN, "admin@example.test"], [SUPPORT, "soporte@example.test"]]) {
    await t.db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, email]);
  }
  await t.db.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [ADMIN]);
  await t.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'Admin'), ($2, 'support', 'Soporte')`, [ADMIN, SUPPORT]);
}, 60_000);

describe("acceso: solo service_role", () => {
  it("ni anónimos, ni clientes, ni un admin con MFA leen o escriben la tabla", async () => {
    for (const who of [null, A, ADMIN]) {
      await expect(t.as(who, "aal2", `select * from public.advisory_requests`)).rejects.toThrow(/permission denied/);
      await expect(
        t.as(who, "aal2", `insert into public.advisory_requests (name, email, email_key, message, consent_version) values ('X Y', 'x@example.test', $1, $2, '2026-12-03')`, ["a".repeat(64), MSG]),
      ).rejects.toThrow(/permission denied/);
    }
  });

  it("ni anónimos, ni clientes, ni un admin con MFA ejecutan sus funciones", async () => {
    const z = "00000000-0000-4000-8000-000000000000";
    const calls = [
      `select * from public.advisory_request_create(null, 'Ana', 'a@example.test', '${"a".repeat(64)}', null, null, null, null, '${MSG}', '2026-12-03')`,
      `select public.advisory_ack_claim('${z}', '${"a".repeat(64)}')`,
      `select public.advisory_requests_purge()`,
      `select * from public.admin_list_advisory_requests()`,
      `select public.admin_advisory_request_detail('${z}')`,
      `select public.admin_update_advisory_request('${z}', '${ADMIN}', 'a@b.c', 'contactada', null, null)`,
    ];
    for (const who of [null, A, ADMIN]) for (const sql of calls) await expect(t.as(who, "aal2", sql)).rejects.toThrow(/permission denied/);
  });

  it("service_role no inserta, borra ni cambia el estado directamente: solo con las funciones", async () => {
    await expect(t.asService(`insert into public.advisory_requests (name, email, email_key, message, consent_version) values ('X Y', 'x@example.test', $1, $2, '2026-12-03')`, ["a".repeat(64), MSG])).rejects.toThrow(/permission denied/);
    await expect(t.asService(`delete from public.advisory_requests`)).rejects.toThrow(/permission denied/);
    await expect(t.asService(`update public.advisory_requests set status = 'activa'`)).rejects.toThrow(/permission denied/);
    await expect(t.asService(`update public.advisory_requests set payment_link = null`)).rejects.toThrow(/permission denied/);
  });
});

describe("alta con límites", () => {
  it("crea la solicitud «nueva» con correo en minúsculas y país, NIF-IVA e idioma normalizados", async () => {
    const [r] = await create("Limite@Example.test");
    expect(r.outcome).toBe("created");
    const [row] = await t.asService(`select status, email, consent_version, country, vat_number, locale, company_name from public.advisory_requests where id = $1`, [r.id]);
    expect(row).toEqual({ status: "nueva", email: "limite@example.test", consent_version: "2026-12-03", country: "DE", vat_number: "DE811907980", locale: "de", company_name: "Nordlicht GmbH" });
  });

  it("hasta 3 por correo en 24 h", async () => {
    await create("limite@example.test");
    await create("limite@example.test");
    expect((await create("limite@example.test"))[0]).toEqual({ id: null, outcome: "limited_email" });
  });

  it("el límite usa la clave normalizada (alias y puntos de Gmail cuentan como el mismo correo)", async () => {
    const k = key("alias@gmail.com");
    await create("al.ias+1@gmail.com", 1, k);
    expect((await create("alias+2@gmail.com", 1, k))[0].outcome).toBe("limited_email");
  });

  it("sin tope global de guardado: muchas solicitudes de correos distintos se guardan", async () => {
    for (let i = 0; i < 12; i++) expect((await create(`masivo${i}@example.test`))[0].outcome).toBe("created");
  });

  it("cupo de acuses: 1 por correo y día y un tope global; si se supera, la solicitud sigue guardada", async () => {
    const [a] = await create("acuse@example.test");
    const [b] = await create("acuse@example.test");
    expect(await claimAck(a.id!, key("acuse@example.test"))).toBe(true);
    expect(await claimAck(a.id!, key("acuse@example.test"))).toBe(false); // ya reclamado
    expect(await claimAck(b.id!, key("acuse@example.test"))).toBe(false); // mismo correo en 24 h
    const [c] = await create("otro-acuse@example.test");
    expect(await claimAck(c.id!, key("otro-acuse@example.test"), 1, 1)).toBe(false); // tope global agotado
    expect((await t.asService<{ n: number }>(`select count(*)::int as n from public.advisory_requests where id in ($1, $2, $3)`, [a.id, b.id, c.id]))[0].n).toBe(3);
  });

  it("las restricciones de la tabla rechazan datos fuera de formato", async () => {
    await expect(createWith({ service: "Servicio Raro!" })).rejects.toThrow(/check/);
    await expect(createWith({ country: "DEU" })).rejects.toThrow(/check/);
    await expect(createWith({ vat: "DE#123" })).rejects.toThrow(/check/);
    await expect(createWith({ locale: "pt" })).rejects.toThrow(/check/);
    for (const bad of ['ana"x@example.test', "ana,x@example.test", "ana@example", "ana@-x.test"]) {
      await expect(createWith({ email: bad }), bad).rejects.toThrow(/check/);
    }
  });
});

describe("backoffice: listado, ficha y cambio de estado", () => {
  it("el listado (busca también por empresa) y la ficha devuelven la solicitud", async () => {
    const rows = await t.asService<{ id: string; company_name: string; country: string; has_payment_link: boolean }>(`select * from public.admin_list_advisory_requests('nueva', 'limite')`);
    expect(rows.length).toBe(3);
    expect(rows[0]).toMatchObject({ company_name: "Nordlicht GmbH", country: "DE", has_payment_link: false });
    expect((await t.asService(`select * from public.admin_list_advisory_requests(null, 'nordlicht')`)).length).toBeGreaterThan(3);
    const [d] = await t.asService<{ d: { email: string } }>(`select public.admin_advisory_request_detail($1) as d`, [rows[0].id]);
    expect(d.d.email).toBe("limite@example.test");
  });

  it("un admin activo cambia estado y enlace de pago; la auditoría no guarda el enlace ni la nota", async () => {
    const [{ id }] = await t.asService<{ id: string }>(`select id from public.advisory_requests order by created_at, id limit 1`);
    const [ok] = await t.asService<{ ok: boolean }>(`select public.admin_update_advisory_request($1, $2, 'admin@example.test', 'encargo_enviado', 'https://buy.stripe.com/test_abc123', 'Llamada hecha') as ok`, [id, ADMIN]);
    expect(ok.ok).toBe(true);
    const [row] = await t.asService(`select status, payment_link, admin_note from public.advisory_requests where id = $1`, [id]);
    expect(row).toEqual({ status: "encargo_enviado", payment_link: "https://buy.stripe.com/test_abc123", admin_note: "Llamada hecha" });
    const [audit] = await t.asService<{ action: string; path: string; meta: Record<string, unknown> }>(`select action, path, meta from public.admin_audit_log where target_id = $1 order by id desc limit 1`, [id]);
    expect(audit.action).toBe("advisory.update");
    // La ruta de la fila es la de la ficha del encargo (/admin/encargos/…), no la de las solicitudes web.
    expect(audit.path).toBe(`/admin/encargos/${id}/`);
    expect(audit.meta).toEqual({ from: "nueva", to: "encargo_enviado", payment_link: true, note_chars: 13 });
    expect(JSON.stringify(audit)).not.toContain("buy.stripe.com");
  });

  it("personal sin rol admin no cambia el estado; un enlace que no es de Stripe o un estado desconocido se rechazan", async () => {
    const [{ id }] = await t.asService<{ id: string }>(`select id from public.advisory_requests order by created_at, id limit 1`);
    await expect(t.asService(`select public.admin_update_advisory_request($1, $2, 's@example.test', 'activa', null, null)`, [id, SUPPORT])).rejects.toThrow(/permission denied/);
    await expect(t.asService(`select public.admin_update_advisory_request($1, $2, 'a@example.test', 'activa', 'https://evil.example/pay', null)`, [id, ADMIN])).rejects.toThrow(/check/);
    await expect(t.asService(`select public.admin_update_advisory_request($1, $2, 'a@example.test', 'pagada', null, null)`, [id, ADMIN])).rejects.toThrow(/estado no válido/);
  });
});

describe("retención", () => {
  it("al pasar a descartada o cerrada se anota la fecha de cierre; al reabrir, se borra", async () => {
    const [a] = await create("cierre@example.test");
    await t.asService(`select public.admin_update_advisory_request($1, $2, 'a@example.test', 'descartada', null, null)`, [a.id, ADMIN]);
    expect((await t.asService<{ closed_at: string | null }>(`select closed_at from public.advisory_requests where id = $1`, [a.id]))[0].closed_at).not.toBeNull();
    await t.asService(`select public.admin_update_advisory_request($1, $2, 'a@example.test', 'contactada', null, null)`, [a.id, ADMIN]);
    expect((await t.asService<{ closed_at: string | null }>(`select closed_at from public.advisory_requests where id = $1`, [a.id]))[0].closed_at).toBeNull();
  });

  it("purga a los 12 meses del cierre y las abiertas sin movimiento en 12 meses; nunca las activas", async () => {
    const ids: Record<string, string> = {};
    for (const n of ["descartada", "cerrada", "activa", "nueva", "cerrada_reciente"]) ids[n] = (await create(`purga-${n}@example.test`))[0].id!;
    await t.db.query(`update public.advisory_requests set status = 'descartada', closed_at = now() - interval '13 months' where id = $1`, [ids.descartada]);
    await t.db.query(`update public.advisory_requests set status = 'cerrada', closed_at = now() - interval '13 months' where id = $1`, [ids.cerrada]);
    await t.db.query(`update public.advisory_requests set status = 'activa', updated_at = now() - interval '30 months' where id = $1`, [ids.activa]);
    await t.db.query(`update public.advisory_requests set updated_at = now() - interval '13 months' where id = $1`, [ids.nueva]);
    await t.db.query(`update public.advisory_requests set status = 'cerrada', closed_at = now() - interval '1 month', updated_at = now() - interval '13 months' where id = $1`, [ids.cerrada_reciente]);
    await t.asService(`select public.advisory_requests_purge()`);
    const left = await t.asService<{ id: string }>(`select id from public.advisory_requests where id = any($1::uuid[])`, [Object.values(ids)]);
    expect(left.map((r) => r.id).sort()).toEqual([ids.activa, ids.cerrada_reciente].sort());
  });
});
