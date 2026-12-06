/**
 * Guardas de higiene de las migraciones (nacidas de la integración de OFFERS O2, que chocó con LEGAL-2 en el mismo prefijo de versión):
 *  - cada versión (prefijo numérico del nombre) es única en supabase/migrations: dos ficheros con la misma versión rompen `supabase db push`;
 *  - todo tipo de correo que el código TypeScript puede reservar en email_log lo admite la restricción FINAL (la que queda tras aplicar todas
 *    las migraciones): una unidad que añade un tipo y otra que reescribe la restricción sin él no pueden pisarse en silencio.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EMAIL_KINDS } from "@/server/email/templates";
import { createTestDb, migrationFiles, root } from "./helpers/pglite";

describe("migraciones", () => {
  it("cada versión (prefijo numérico) es única y las de rollback tienen su migración", () => {
    const names = migrationFiles().map((f) => path.basename(f));
    const versions = names.map((n) => /^(\d{14})_/.exec(n)?.[1] ?? `SIN-VERSION:${n}`);
    const dup = versions.filter((v, i) => versions.indexOf(v) !== i);
    expect(dup, `versiones repetidas: ${[...new Set(dup)].join(", ")}`).toEqual([]);
    expect(versions.filter((v) => v.startsWith("SIN-VERSION"))).toEqual([]);
    expect([...versions].sort()).toEqual(versions);
  });

  it("todo tipo de correo del código (EMAIL_KINDS y ExternalEmailKind) lo admite la restricción final de email_log", async () => {
    const deliver = readFileSync(path.join(root, "src/server/email/deliver.ts"), "utf8");
    const union = /export type ExternalEmailKind\s*=\s*([^;]+);/.exec(deliver)?.[1] ?? "";
    const external = [...union.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]!);
    expect(external.length, "no se pudo leer ExternalEmailKind de deliver.ts").toBeGreaterThan(0);
    const kinds = [...new Set([...EMAIL_KINDS, ...external])];

    const t = await createTestDb();
    const user = "f5000000-0000-4000-8000-000000000001";
    await t.db.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, 'guard@ecc.test', now())`, [user]);
    const rejected: string[] = [];
    for (const kind of kinds) {
      try {
        await t.db.query(`insert into public.email_log (user_id, kind, dedupe_key) values ($1, $2, $3)`, [user, kind, `guard:${kind}`]);
      } catch {
        rejected.push(kind);
      }
    }
    expect(rejected, `email_log_kind_check no admite: ${rejected.join(", ")}`).toEqual([]);
    // y la guarda no es de mentira: un tipo desconocido sigue rechazándose
    await expect(t.db.query(`insert into public.email_log (user_id, kind, dedupe_key) values ($1, 'tipo_inexistente', 'guard:x')`, [user])).rejects.toThrow();
  }, 120_000);
});
