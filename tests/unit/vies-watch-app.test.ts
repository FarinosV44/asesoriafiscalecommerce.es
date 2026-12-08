/**
 * Vigilancia VIES en el área privada (D-097): servicio (dobles, sin base de datos), redes estructurales de la página y las acciones, y la
 * pantalla pintada (lista, textos EN/ES).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { viesCopy, VIES_WATCH_MAX } from "@/content/platform/vies-copy";
import { DbError } from "@/server/db-errors";
import { addWatch, loadWatches, removeWatch, supabaseViesWatchRepo, type ViesWatchRepo, type WatchCheckRow, type WatchRow } from "@/server/vies/watch-service";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {}, replace: () => {} }), usePathname: () => "/app/vies/" }));
vi.mock("@/app/(plataforma)/app/(shell)/vies/actions", () => ({ addViesWatch: async () => ({ ok: true }), removeViesWatch: async () => ({ ok: true }) }));
const { ViesWatchList } = await import("@/components/app/vies/ViesWatchList");
const { ViesWatchForm } = await import("@/components/app/vies/ViesWatchForm");

const ROOT = path.resolve(import.meta.dirname, "../..");
const read = (p: string) => readFileSync(path.join(ROOT, p), "utf8");
const E = "11111111-1111-4111-8111-111111111111";
const W = "22222222-2222-4222-8222-222222222222";

function fakeRepo(over: Partial<ViesWatchRepo> = {}) {
  const calls: Array<[string, unknown[]]> = [];
  const repo: ViesWatchRepo = {
    list: async (...a) => (calls.push(["list", a]), []),
    history: async (...a) => (calls.push(["history", a]), []),
    add: async (...a) => (calls.push(["add", a]), W),
    remove: async (...a) => (calls.push(["remove", a]), true),
    ...over,
  };
  return { repo, calls };
}

describe("addWatch", () => {
  it("normaliza (espacios, puntos, prefijo, mayúsculas) antes de llamar a la base y envía el idioma", async () => {
    const { repo, calls } = fakeRepo();
    const r = await addWatch({ repo, lang: "es" }, { entityId: E.toUpperCase(), country: "es", number: " es b-123.456 78 " });
    expect(r).toEqual({ ok: true, data: { id: W } });
    expect(calls).toEqual([["add", [E, "ES", "B12345678", "es"]]]);
  });

  it("Grecia: el prefijo EL del VIES se acepta y se guarda como GR", async () => {
    const { repo, calls } = fakeRepo();
    await addWatch({ repo, lang: "en" }, { entityId: E, country: "GR", number: "EL123456789" });
    expect(calls[0]![1]).toEqual([E, "GR", "123456789", "en"]);
  });

  it("forma incorrecta: invalid con pista, sin llamar a la base de datos", async () => {
    const { repo, calls } = fakeRepo();
    for (const [country, number, detail] of [["ES", "", "empty"], ["ES", "B1", "format"], ["ES", "B12345678; drop table x", "format"], ["ES", "DE123456789", "prefix"], ["XX", "1", "format"], ["ES", 5, "format"]] as const) {
      const r = await addWatch({ repo, lang: "en" }, { entityId: E, country, number });
      expect(r, `${country} ${number}`).toMatchObject({ ok: false, error: "invalid", detail, fields: ["number"] });
    }
    expect(calls).toEqual([]);
  });

  it("un id de empresa que no es uuid es not_found", async () => {
    const { repo, calls } = fakeRepo();
    expect(await addWatch({ repo, lang: "en" }, { entityId: "no-uuid", country: "ES", number: "B12345678" })).toEqual({ ok: false, error: "not_found" });
    expect(calls).toEqual([]);
  });

  it("errores de la base → resultados cerrados (plan, tope, duplicado, permiso, otros) sin su texto", async () => {
    const run = async (e: unknown) => {
      const { repo } = fakeRepo({ add: async () => { throw e; } });
      const logs: unknown[] = [];
      const r = await addWatch({ repo, lang: "en", log: (x) => logs.push(x) }, { entityId: E, country: "ES", number: "B12345678" });
      return { r, logs };
    };
    expect((await run(new DbError("P0001", "vies_plan_required"))).r).toEqual({ ok: false, error: "plan_limit", detail: "vigilancia_vies" });
    expect((await run(new DbError("P0001", "hard_limit:vies_watches"))).r).toEqual({ ok: false, error: "limit", detail: "vies_watches" });
    expect((await run(new DbError("P0001", "hard_limit:vies_watch_adds"))).r).toEqual({ ok: false, error: "limit", detail: "vies_watch_adds" });
    expect((await run(new DbError("23505", "duplicate key value violates vies_watches_live_unique"))).r).toEqual({ ok: false, error: "conflict", detail: "duplicate" });
    expect((await run(new DbError("42501", "permission denied"))).r).toEqual({ ok: false, error: "forbidden" });
    const odd = await run(new DbError("XX000", "secreto B12345678 interno"));
    expect(odd.r).toEqual({ ok: false, error: "unavailable", });
    expect(JSON.stringify(odd)).not.toContain("B12345678"); // ni el número ni el texto del error salen
  });
});

describe("removeWatch", () => {
  it("quita y devuelve ok; si no hay fila (otra empresa, ya quitado) es not_found", async () => {
    const { repo, calls } = fakeRepo();
    expect(await removeWatch({ repo, lang: "en" }, { entityId: E, id: W.toUpperCase() })).toEqual({ ok: true, data: { removed: true } });
    expect(calls).toEqual([["remove", [E, W]]]);
    const none = fakeRepo({ remove: async () => false });
    expect(await removeWatch({ repo: none.repo, lang: "en" }, { entityId: E, id: W })).toEqual({ ok: false, error: "not_found" });
  });
  it("ids que no son uuid no llegan a la base", async () => {
    const { repo, calls } = fakeRepo();
    expect(await removeWatch({ repo, lang: "en" }, { entityId: E, id: "1; drop" })).toEqual({ ok: false, error: "not_found" });
    expect(calls).toEqual([]);
  });
  it("un fallo de permisos es forbidden", async () => {
    const { repo } = fakeRepo({ remove: async () => { throw new DbError("42501", "permission denied"); } });
    expect(await removeWatch({ repo, lang: "en" }, { entityId: E, id: W })).toEqual({ ok: false, error: "forbidden" });
  });
});

describe("loadWatches y el repositorio de Supabase", () => {
  it("agrupa el historial por número con los 10 últimos", async () => {
    const rows: WatchRow[] = [{ id: W, country: "ES", number: "B12345678", status: "active", checkedAt: "2026-12-08T10:00:00Z", changedAt: null, previousStatus: null }];
    const hist: WatchCheckRow[] = Array.from({ length: 14 }, (_, i) => ({ watchId: W, status: i % 2 ? "active" : "not_active", checkedAt: `2026-12-${String(20 - i).padStart(2, "0")}T10:00:00Z` }));
    const { repo } = fakeRepo({ list: async () => rows, history: async () => hist });
    const out = await loadWatches(repo, E);
    expect(out.history.get(W)).toHaveLength(10);
    expect(out.history.get(W)![0]!.checkedAt).toBe(hist[0]!.checkedAt);
  });

  it("sin números no pide el historial", async () => {
    const { repo, calls } = fakeRepo();
    await loadWatches(repo, E);
    expect(calls.map((c) => c[0])).toEqual(["list"]);
  });

  it("el repositorio lee solo las columnas concedidas, con la sesión (rpc para escribir) y descarta filas con forma rara", async () => {
    const seen: string[] = [];
    const chain = (data: unknown) => {
      const c: Record<string, unknown> = {};
      for (const m of ["eq", "in", "order", "limit"]) c[m] = (...a: unknown[]) => (seen.push(`${m}:${JSON.stringify(a)}`), c);
      c.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(ok);
      return c;
    };
    const rpcs: Array<[string, unknown]> = [];
    const client = {
      from: (t: string) => ({ select: (cols: string) => (seen.push(`${t}:${cols}`), chain(t === "vies_watches" ? [{ id: W, country: "ES", vat_number: "B12345678", status: "otra", checked_at: null, status_changed_at: null, previous_status: "active" }, { id: 5 }, null] : [{ watch_id: W, status: "active", checked_at: "2026-12-08T10:00:00Z" }, { watch_id: W, status: "valid", checked_at: "x" }])) }),
      rpc: async (fn: string, args: unknown) => (rpcs.push([fn, args]), { data: fn === "vies_watch_add" ? W : true, error: null }),
    };
    const repo = supabaseViesWatchRepo(client as never);
    expect(await repo.list(E)).toEqual([{ id: W, country: "ES", number: "B12345678", status: null, checkedAt: null, changedAt: null, previousStatus: "active" }]);
    expect(await repo.history([W])).toEqual([{ watchId: W, status: "active", checkedAt: "2026-12-08T10:00:00Z" }]);
    expect(await repo.add(E, "ES", "B12345678", "en")).toBe(W);
    expect(await repo.remove(E, W)).toBe(true);
    expect(rpcs).toEqual([["vies_watch_add", { p_entity: E, p_country: "ES", p_number: "B12345678", p_lang: "en" }], ["vies_watch_remove", { p_entity: E, p_id: W }]]);
    expect(seen.join("|")).toContain("vies_watches:id, country, vat_number, status, checked_at, status_changed_at, previous_status");
    expect(seen.join("|")).not.toMatch(/added_by|alert_pending|attempted_at/);
  });
});

describe("redes estructurales de /app/vies/", () => {
  const page = read("src/app/(plataforma)/app/(shell)/vies/page.tsx");
  const actions = read("src/app/(plataforma)/app/(shell)/vies/actions.ts");

  it("la página entra por requireEntity y comprueba el plan ANTES de leer ningún dato de vigilancia", () => {
    expect(page).toMatch(/requireEntity\("\/app\/vies\/"\)/);
    expect(page).toMatch(/featureAccess\(await loadEntityEntitlements\(supabase, entity\.id\), "vigilancia_vies"\)/);
    const denied = page.indexOf("if (!access.allowed)");
    expect(denied).toBeGreaterThan(-1);
    expect(denied).toBeLessThan(page.indexOf("loadWatches("));
    expect(page.slice(denied, page.indexOf("loadWatches("))).toMatch(/return \(/);
  });

  it("las acciones: use server, origen primero, limitador y rol admin sobre un entityId explícito, plan en el servidor, sin service_role", () => {
    expect(actions.startsWith('"use server";')).toBe(true);
    expect(actions).toMatch(/requireEntityAccessLimited\(entityId, "admin", allowViesWatchWrite\)/);
    expect(actions).toMatch(/featureAccess\(e, "vigilancia_vies"\)/);
    expect(actions).not.toMatch(/service[-_ ]?role|createServiceClient|createAdminClient/i);
    for (const name of ["addViesWatch", "removeViesWatch"]) {
      const body = actions.slice(actions.indexOf(`export async function ${name}(`));
      expect(body.indexOf("assertSameOrigin()"), name).toBeGreaterThan(-1);
      expect(body.indexOf("assertSameOrigin()"), name).toBeLessThan(body.indexOf("guarded("));
    }
    // quitar no exige el plan
    const remove = actions.slice(actions.indexOf("export async function removeViesWatch("));
    expect(remove).not.toMatch(/featureAccess/);
  });

  it("ni la página ni las acciones registran el número", () => {
    for (const src of [page, actions]) expect(src).not.toMatch(/console\.\w+\([^)]*(number|vat)/i);
  });
});

describe("pantalla", () => {
  const rows: WatchRow[] = [
    { id: W, country: "ES", number: "B12345678", status: "not_active", checkedAt: "2026-12-08T10:00:00Z", changedAt: "2026-12-08T10:00:00Z", previousStatus: "active" },
    { id: "33333333-3333-4333-8333-333333333333", country: "GR", number: "123456789", status: null, checkedAt: null, changedAt: null, previousStatus: null },
  ];
  const history = new Map<string, WatchCheckRow[]>([[W, [{ watchId: W, status: "not_active", checkedAt: "2026-12-08T10:00:00Z" }, { watchId: W, status: "active", checkedAt: "2026-12-01T10:00:00Z" }]]]);

  it("la lista enseña el número (Grecia con EL), el estado como texto, el cambio y el historial, en inglés y en español", () => {
    const en = renderToStaticMarkup(createElement(ViesWatchList, { lang: "en", entityId: E, rows, history, canManage: true }));
    expect(en).toContain("ESB12345678");
    expect(en).toContain("EL123456789");
    expect(en).toContain("Not active in VIES");
    expect(en).toContain("Before: Active in VIES");
    expect(en).toContain("Waiting for the first check");
    expect(en).toContain("Status history");
    expect(en).toContain("Remove");
    const es = renderToStaticMarkup(createElement(ViesWatchList, { lang: "es", entityId: E, rows, history, canManage: false }));
    expect(es).toContain("No activo en el VIES");
    expect(es).toContain("Antes: Activo en el VIES");
    expect(es).not.toContain("Quitar"); // sin permiso de gestión no se ofrece quitar
  });

  it("L3: un número que el VIES rechaza por forma se enseña como tal, con su explicación, sin «Antes:» ni cambio", () => {
    const rejected: WatchRow[] = [{ id: W, country: "ES", number: "B12345678", status: "rejected", checkedAt: "2026-12-08T10:00:00Z", changedAt: "2026-12-08T10:00:00Z", previousStatus: "active" }];
    const en = renderToStaticMarkup(createElement(ViesWatchList, { lang: "en", entityId: E, rows: rejected, history: new Map(), canManage: true }));
    expect(en).toContain("VIES rejected the number format");
    expect(en).toContain("we stopped checking it");
    expect(en).not.toContain("Before:");
    const es = renderToStaticMarkup(createElement(ViesWatchList, { lang: "es", entityId: E, rows: rejected, history: new Map(), canManage: true }));
    expect(es).toContain("El VIES rechaza el formato del número");
    expect(es).not.toContain("Antes:");
  });

  it("M4: el formulario dice que hace falta un motivo legítimo para vigilar números de terceros, en inglés y en español", () => {
    const opts = [{ value: "ES", label: "Spain" }];
    const en = renderToStaticMarkup(createElement(ViesWatchForm, { lang: "en", entityId: E, countries: opts, full: false }));
    expect(en).toContain("as long as you have a legitimate reason to do so");
    expect(en).toContain('data-testid="vies-legit"');
    const es = renderToStaticMarkup(createElement(ViesWatchForm, { lang: "es", entityId: E, countries: opts, full: false }));
    expect(es).toContain("siempre que tengas un motivo legítimo para hacerlo");
    // L7: el contenedor del aviso de éxito existe desde el principio (vacío) para que los lectores de pantalla anuncien el texto al entrar
    expect(en).toMatch(/<p role="status"[^>]*data-testid="vies-add-done"[^>]*><\/p>/);
  });

  it("M4: la pantalla y la política dicen que el equipo de ECC recibe también el aviso (con el número enmascarado), en inglés y en español", () => {
    expect(viesCopy("en").page.team).toBe("When the status of a number changes, the ECC team also receives the notice, with the number masked, so that it can help you if you need it.");
    expect(viesCopy("es").page.team).toBe("Cuando cambia el estado de un número, el equipo de ECC recibe también el aviso, con el número enmascarado, para poder ayudarte si lo necesitas.");
    expect(read("src/app/(plataforma)/app/(shell)/vies/page.tsx")).toContain("{c.page.team}");
  });

  it("M3: los textos hablan de 30 días y de cascada, ya no de 12 meses", () => {
    for (const lang of ["en", "es"] as const) {
      const all = JSON.stringify(viesCopy(lang));
      expect(all, lang).not.toMatch(/12 months|12 meses/);
      expect(all, lang).toMatch(/30 days|30 días/);
    }
  });

  it("los textos EN y ES tienen la misma forma, sin importes ni promesas de cumplimiento", () => {
    const keys = (o: unknown, p = ""): string[] => (o && typeof o === "object" ? Object.entries(o).flatMap(([k, v]) => (typeof v === "function" ? [`${p}${k}`] : keys(v, `${p}${k}.`))) : [p]);
    expect(keys(viesCopy("es")).sort()).toEqual(keys(viesCopy("en")).sort());
    const all = JSON.stringify([viesCopy("en"), viesCopy("es")]);
    expect(all).not.toMatch(/€|\beuros?\b|cumples|está en regla|is compliant|you comply/i);
    expect(VIES_WATCH_MAX).toBe(5);
  });
});
