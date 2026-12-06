/**
 * Consentimientos del perfil sobre PGlite: alta (handle_new_user), consentimiento comercial (set_marketing_consent), RPC
 * accept_privacy_policy y borrado de la aceptación cuando cambia quién controla la cuenta. Portado de AFD
 * (privacy-acceptance.test.ts y el bloque «consentimiento de privacidad» de rls.test.ts).
 * D-072 (LEGAL-2): la casilla del formulario de alta ya no registra la política: quien rellena el alta puede no ser quien controla
 * el buzón. Todo el mundo la acepta en /aceptar-condiciones/, con sesión (accept_privacy_policy).
 */
import { beforeAll, describe, expect, it } from "vitest";
import { PRIVACY_POLICY_VERSION } from "@/content/site";
import { createTestDb, type TestDb } from "./helpers/pglite";

const GOOGLE = "aaaaaaaa-0000-4000-8000-000000000001"; // alta con Google: perfil sin aceptación
const EMAIL = "aaaaaaaa-0000-4000-8000-000000000002"; // alta con correo: marcó la casilla del formulario (ya no cuenta)
const OTHER = "aaaaaaaa-0000-4000-8000-000000000003";
const MFA = "aaaaaaaa-0000-4000-8000-000000000004"; // con factor verificado
let t: TestDb;

const accepted = async (id: string) =>
  t.one<{ privacy_accepted_at: string | null; privacy_policy_version: string | null }>(`select privacy_accepted_at, privacy_policy_version from public.profiles where id = $1`, [id]);
const user = (id: string, meta: object, confirmed: boolean) =>
  t.db.query(`insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values ($1, $2, $3, ${confirmed ? "now()" : "null"})`, [id, `${id}@example.test`, JSON.stringify(meta)]);
const accept = async (id: string, aal: "aal1" | "aal2", v: string | null) => (await t.as<{ ok: boolean }>(id, aal, `select public.accept_privacy_policy($1) as ok`, [v]))[0].ok;

beforeAll(async () => {
  t = await createTestDb();
  await user(GOOGLE, {}, true);
  await user(EMAIL, { privacy_accepted: true, privacy_policy_version: PRIVACY_POLICY_VERSION }, false);
  await user(OTHER, {}, true);
  await user(MFA, {}, true);
  await t.db.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [MFA]);
}, 60_000);

describe("alta (D-072): la casilla del formulario no registra la política", () => {
  it("ni con la marca y la versión VIGENTE ni con una fecha propia: el perfil nace sin aceptación", async () => {
    const id = "aaaaaaaa-0000-4000-8000-000000000020";
    await user(id, { privacy_accepted: true, privacy_policy_version: PRIVACY_POLICY_VERSION, privacy_accepted_at: "2001-01-01" }, false);
    expect(await accepted(id)).toEqual({ privacy_accepted_at: null, privacy_policy_version: null });
    expect(await accepted(EMAIL)).toEqual({ privacy_accepted_at: null, privacy_policy_version: null });
    // Tampoco con la cuenta ya confirmada (alta con Google con metadatos manipulados).
    const g = "aaaaaaaa-0000-4000-8000-000000000021";
    await user(g, { privacy_accepted: true, privacy_policy_version: PRIVACY_POLICY_VERSION }, true);
    expect(await accepted(g)).toEqual({ privacy_accepted_at: null, privacy_policy_version: null });
  });

  it("sin versión, con una versión antigua o inventada, o sin la marca: tampoco consta aceptación", async () => {
    const metas: object[] = [
      { privacy_accepted: true },
      { privacy_accepted: "true", privacy_policy_version: "1999-01-01" },
      { privacy_accepted: true, privacy_policy_version: `${PRIVACY_POLICY_VERSION} ` },
      { privacy_policy_version: PRIVACY_POLICY_VERSION },
      { privacy_accepted_at: "2001-01-01", privacy_accepted: "quizá", privacy_policy_version: "x".repeat(500) },
    ];
    for (const [i, meta] of metas.entries()) {
      const id = `aaaaaaaa-0000-4000-8000-0000000003${String(i).padStart(2, "0")}`;
      await user(id, meta, false);
      expect(await accepted(id), JSON.stringify(meta)).toEqual({ privacy_accepted_at: null, privacy_policy_version: null });
    }
  });

  it("la RPC usa la fuente SQL de la versión vigente; el alta ya no lee la marca", async () => {
    expect((await t.one<{ v: string }>(`select app_private.current_privacy_version() as v`)).v).toBe(PRIVACY_POLICY_VERSION);
    const src = (await t.one<{ s: string }>(`select string_agg(prosrc, ' ') as s from pg_proc where proname in ('handle_new_user', 'accept_privacy_policy')`)).s;
    expect(src).not.toMatch(/\d{4}-\d{2}-\d{2}/); // ninguna fecha escrita a mano en esas funciones
    expect((await t.one<{ s: string }>(`select prosrc as s from pg_proc where proname = 'handle_new_user'`)).s).not.toMatch(/privacy_accepted/);
  });
});

describe("consentimientos: solo por las funciones, con la hora del servidor", () => {
  it("el usuario no cambia sus consentimientos por update directo, pero sí sus datos de empresa", async () => {
    for (const col of ["privacy_accepted_at = '2001-01-01'", "privacy_policy_version = 'vieja'", "marketing_consent_at = '2001-01-01'"]) {
      await expect(t.as(OTHER, "aal1", `update public.profiles set ${col} where id = $1`, [OTHER]), col).rejects.toThrow(/permission denied/i);
    }
    await t.as(OTHER, "aal1", `update public.profiles set full_name = 'Dolores', company_name = 'Dolores BV', country_of_establishment = 'NL' where id = $1`, [OTHER]);
  });

  it("el consentimiento comercial se da y se retira con hora del servidor", async () => {
    await t.as(OTHER, "aal1", `select public.set_marketing_consent(true)`);
    expect((await t.one<{ ok: boolean }>(`select marketing_consent_at > now() - interval '1 minute' as ok from public.profiles where id = $1`, [OTHER])).ok).toBe(true);
    await t.as(OTHER, "aal1", `select public.set_marketing_consent(false)`);
    expect((await t.one<{ m: unknown }>(`select marketing_consent_at as m from public.profiles where id = $1`, [OTHER])).m).toBeNull();
  });
});

describe("accept_privacy_policy", () => {
  it("la versión vigente de la aplicación coincide con la que acepta la base de datos", async () => {
    // Si alguien sube PRIVACY_POLICY_VERSION sin migrar la función, esta prueba falla (y las aceptaciones se rechazarían).
    expect(await accept(OTHER, "aal1", PRIVACY_POLICY_VERSION)).toBe(true);
  });

  it("registra la aceptación del propio usuario con la hora del servidor y no toca a nadie más", async () => {
    expect((await accepted(GOOGLE)).privacy_accepted_at).toBeNull();
    expect(await accept(GOOGLE, "aal1", PRIVACY_POLICY_VERSION)).toBe(true);
    const a = await accepted(GOOGLE);
    expect(a.privacy_policy_version).toBe(PRIVACY_POLICY_VERSION);
    expect(Math.abs(Date.now() - new Date(a.privacy_accepted_at!).getTime())).toBeLessThan(60_000);
    expect((await accepted(MFA)).privacy_accepted_at).toBeNull();
  });

  it("no pisa una aceptación anterior (devuelve false y conserva la fecha)", async () => {
    const before = await accepted(GOOGLE);
    expect(await accept(GOOGLE, "aal1", PRIVACY_POLICY_VERSION)).toBe(false);
    expect(await accepted(GOOGLE)).toEqual(before);
  });

  it("rechaza versiones distintas de la vigente, vacías o nulas", async () => {
    await t.db.query(`update public.profiles set privacy_accepted_at = null, privacy_policy_version = null where id = $1`, [OTHER]);
    for (const v of ["2020-01-01", "", `${PRIVACY_POLICY_VERSION} `, null]) expect(await accept(OTHER, "aal1", v), String(v)).toBe(false);
    expect((await accepted(OTHER)).privacy_accepted_at).toBeNull();
  });

  it("anon no puede llamarla", async () => {
    await expect(t.as(null, "aal1", `select public.accept_privacy_policy($1)`, [PRIVACY_POLICY_VERSION])).rejects.toThrow(/permission denied/i);
  });

  it("con segundo factor verificado, solo con sesión aal2", async () => {
    expect(await accept(MFA, "aal1", PRIVACY_POLICY_VERSION)).toBe(false);
    expect((await accepted(MFA)).privacy_accepted_at).toBeNull();
    expect(await accept(MFA, "aal2", PRIVACY_POLICY_VERSION)).toBe(true);
  });

  it("la función es SECURITY DEFINER con search_path fijo", async () => {
    const r = await t.one<{ cfg: string[] | null; secdef: boolean }>(`select proconfig as cfg, prosecdef as secdef from pg_proc where proname = 'accept_privacy_policy'`);
    expect(r.secdef).toBe(true);
    expect(r.cfg?.some((c) => c.startsWith("search_path="))).toBe(true);
  });
});

describe("la aceptación se borra al confirmar el correo; el metadato ya no cuenta (D-072)", () => {
  const setAccepted = (id: string) => t.db.query(`update public.profiles set privacy_accepted_at = now(), privacy_policy_version = $2 where id = $1`, [id, PRIVACY_POLICY_VERSION]);

  it("cuenta sin confirmar con aceptación (sesión antes de confirmar): al confirmarse, aunque el metadato traiga la marca, se borra", async () => {
    const id = "aaaaaaaa-0000-4000-8000-000000000010";
    await user(id, { privacy_accepted: true, privacy_policy_version: PRIVACY_POLICY_VERSION }, false);
    await setAccepted(id);
    await t.db.query(`update auth.users set email_confirmed_at = now() where id = $1`, [id]);
    expect(await accepted(id)).toEqual({ privacy_accepted_at: null, privacy_policy_version: null });
    // Quien controla el buzón la acepta con la RPC.
    expect(await accept(id, "aal1", PRIVACY_POLICY_VERSION)).toBe(true);
  });

  it("cuenta sin confirmar con aceptación a la que Google confirma el correo y reemplaza el metadato: se borra", async () => {
    const id = "aaaaaaaa-0000-4000-8000-000000000011";
    await user(id, { privacy_accepted: true, privacy_policy_version: PRIVACY_POLICY_VERSION }, false);
    await setAccepted(id);
    await t.db.query(`update auth.users set email_confirmed_at = now(), raw_user_meta_data = '{"full_name":"Víctima"}' where id = $1`, [id]);
    expect(await accepted(id)).toEqual({ privacy_accepted_at: null, privacy_policy_version: null });
  });

  it("quien aceptó con la RPC (cuenta confirmada) no pierde nada al actualizar el metadato ni al volver a guardar la confirmación", async () => {
    const id = "aaaaaaaa-0000-4000-8000-000000000013";
    await user(id, {}, true);
    await setAccepted(id);
    await t.db.query(`update auth.users set raw_user_meta_data = '{"full_name":"Ana"}' where id = $1`, [id]);
    await t.db.query(`update auth.users set email_confirmed_at = now() where id = $1`, [id]);
    expect((await accepted(id)).privacy_accepted_at).not.toBeNull();
  });

  it("quitar o poner la marca en el metadato (cuenta confirmada) no borra ni crea la aceptación", async () => {
    const id = "aaaaaaaa-0000-4000-8000-000000000014";
    await user(id, {}, true);
    await t.db.query(`update auth.users set raw_user_meta_data = $2 where id = $1`, [id, JSON.stringify({ privacy_accepted: true, privacy_policy_version: PRIVACY_POLICY_VERSION })]);
    expect((await accepted(id)).privacy_accepted_at).toBeNull();
    await setAccepted(id);
    await t.db.query(`update auth.users set raw_user_meta_data = '{"full_name":"Ana"}' where id = $1`, [id]);
    expect((await accepted(id)).privacy_accepted_at).not.toBeNull();
  });
});
