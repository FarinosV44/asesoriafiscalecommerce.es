/**
 * Base de datos de prueba para las migraciones y la RLS: PGlite (Postgres embebido) con la imitación mínima de Supabase
 * (tests/db/supabase-stub.sql) y TODAS las migraciones de supabase/migrations en orden. Cada archivo de prueba crea la
 * suya (aisladas entre sí).
 */
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

export const root = path.resolve(import.meta.dirname, "../../..");
export const migrationsDir = path.join(root, "supabase/migrations");
export const rollbackDir = path.join(root, "supabase/rollback");

export const readSql = (file: string) => fs.readFileSync(file, "utf8");
export const migrationFiles = () =>
  fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => path.join(migrationsDir, f));

export type Aal = "aal1" | "aal2";

export interface TestDb {
  db: PGlite;
  /**
   * Como usuario autenticado (userId) o anónimo sin sesión (null), con el aal indicado: igual que PostgREST con un JWT.
   * `extraClaims` añade claims al JWT (p. ej. `{ is_anonymous: true }` para un inicio de sesión anónimo de Supabase).
   */
  as<T = Record<string, unknown>>(userId: string | null, aal: Aal, sql: string, params?: unknown[], extraClaims?: object): Promise<T[]>;
  /** Como service_role (el servidor con la clave de servicio). */
  asService<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  /** Primera fila como propietario (sin RLS): para preparar datos y comprobar resultados. */
  one<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T>;
  /** Crea usuarios en auth.users (el disparador crea los perfiles). */
  users(...ids: string[]): Promise<void>;
}

export async function createTestDb(opts: { migrate?: boolean } = {}): Promise<TestDb> {
  // Sin la extensión pgcrypto: la migración no la usa (gen_random_uuid es del núcleo) y así se comprueba.
  const db = new PGlite();
  await db.exec(readSql(path.join(root, "tests/db/supabase-stub.sql")));
  if (opts.migrate !== false) for (const f of migrationFiles()) await db.exec(readSql(f));

  const run = async <T>(claims: object, role: string, sql: string, params: unknown[]) =>
    db.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)]);
      await tx.query(`set local role ${role}`);
      return (await tx.query<T>(sql, params)).rows;
    });

  return {
    db,
    as: (userId, aal, sql, params = [], extraClaims = {}) =>
      userId ? run({ sub: userId, aal, role: "authenticated", ...extraClaims }, "authenticated", sql, params) : run({ role: "anon" }, "anon", sql, params),
    asService: (sql, params = []) => run({ role: "service_role" }, "service_role", sql, params),
    one: async (sql, params = []) => (await db.query(sql, params)).rows[0] as never,
    users: async (...ids) => {
      for (const id of ids) await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, `${id}@example.test`]);
    },
  };
}
