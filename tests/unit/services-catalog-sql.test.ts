/**
 * Paridad entre el catálogo de servicios de la aplicación (`src/content/service-catalog.ts`) y su espejo en SQL
 * (`app_private.client_service_catalog()` de la migración `20261207160000_services.sql`), y entre la lista de la UE de las reglas
 * (`src/rules/countries.ts`) y `app_private.is_eu27()`. La base usa el espejo para validar el servicio, fijar el título y decidir la
 * elegibilidad por país de lo que abre un cliente (auditoría D9, hallazgo 3).
 */
import { beforeAll, describe, expect, it } from "vitest";
import { GENERAL_REQUEST_ID, SERVICE_CATALOG } from "@/content/service-catalog";
import { caseTitleFor } from "@/server/services/core";
import { EU27, isEu27 } from "@/rules/countries";
import { createTestDb, type TestDb } from "./helpers/pglite";

let t: TestDb;
beforeAll(async () => {
  t = await createTestDb();
}, 60_000);

describe("espejo SQL del catálogo", () => {
  it("mismos ids, mismo título en español y misma elegibilidad, también la consulta general", async () => {
    const sql = (await t.db.query<{ id: string; title: string; established_in: string | null }>(
      `select id, title, established_in from app_private.client_service_catalog() order by id`,
    )).rows;
    const ts = [...SERVICE_CATALOG.map((s) => ({ id: s.id, title: caseTitleFor(s.id), established_in: s.eligibility?.establishedIn ?? null })), { id: GENERAL_REQUEST_ID, title: caseTitleFor(GENERAL_REQUEST_ID), established_in: null }]
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    expect(sql).toEqual(ts);
  });

  it("la lista de la UE coincide con las reglas", async () => {
    const codes = [...EU27.map((c) => c.code), "GB", "US", "CH", "NO", "EU", "EL", "OTHER_EU", "", "es"];
    const rows = (await t.db.query<{ c: string; eu: boolean }>(`select c, app_private.is_eu27(c) as eu from unnest($1::text[]) as c`, [codes])).rows;
    for (const r of rows) expect(r.eu, r.c).toBe(isEu27(r.c));
  });
});
