/**
 * Guardas del seguimiento del alta (D-095) que no cubren las demás pruebas:
 *  - lectura con las tablas sin crear (migración sin aplicar): null, sin lanzar; con otro error de lectura, sí falla (no se pinta «sin seguimiento»);
 *  - columnas explícitas (el cliente no tiene privilegio sobre updated_by);
 *  - panel: sin <select> nativo, botón por defecto desactivado (Intro no marca hecha), motivo visible de los botones desactivados, bloqueo en borrador;
 *  - enlace al seguimiento solo en encargos con alta;
 *  - cronología de fechas en la copia en TypeScript.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { checkTransition, isRegistrationEngagement, REGISTRATION_SCOPES } from "@/lib/registration/phases";
import { servicesCopy } from "@/content/platform/services-copy";

vi.mock("server-only", () => ({}));

const { isMissingTable, loadTracker } = await import("@/server/registration/data");
const { getTracker } = await import("@/server/admin/registration-tracker");

const ENT = "33333333-3333-4333-8333-333333333333";
const ENG = "11111111-1111-4111-8111-111111111111";
type Res = { data: unknown; error: { code?: string; message?: string } | null };

/** Cliente de Supabase mínimo: cada tabla devuelve su resultado; anota las columnas pedidas. */
function fakeClient(res: Record<string, Res>) {
  const selects: Record<string, string> = {};
  return {
    selects,
    client: {
      from: (table: string) => {
        const q: Record<string, unknown> = {
          select: (cols: string) => {
            selects[table] = cols;
            return q;
          },
          eq: () => q,
          neq: () => q,
          limit: () => q,
          maybeSingle: () => Promise.resolve(res[table]),
          then: (a: (v: Res) => unknown, b?: (e: unknown) => unknown) => Promise.resolve(res[table]).then(a, b),
        };
        return q;
      },
    },
  };
}
const eng: Res = { data: { id: ENG, reference: "ECC-E-2026-0001", status: "sent" }, error: null };
const missing = { code: "PGRST205", message: "Could not find the table 'public.registration_phases' in the schema cache" };

describe("lectura con las tablas sin crear", () => {
  it("isMissingTable reconoce PostgREST (PGRST205) y Postgres (42P01) y nada más", () => {
    expect(isMissingTable({ code: "PGRST205" })).toBe(true);
    expect(isMissingTable({ code: "42P01" })).toBe(true);
    expect(isMissingTable({ message: 'relation "public.registration_phases" does not exist' })).toBe(true);
    expect(isMissingTable({ code: "42501", message: "permission denied for table registration_phases" })).toBe(false);
    expect(isMissingTable({ message: "timeout" })).toBe(false);
    expect(isMissingTable(null)).toBe(false);
  });

  it("loadTracker (cliente) devuelve null con las tablas sin crear; con cualquier otro error, falla", async () => {
    const ok: Res = { data: null, error: null };
    const { client } = fakeClient({ engagements: eng, registration_trackers: { data: null, error: missing }, registration_phases: { data: null, error: missing }, registration_checklist: ok });
    expect(await loadTracker(client as never, ENT, ENG)).toBeNull();
    const broken = fakeClient({ engagements: eng, registration_trackers: ok, registration_phases: { data: null, error: { code: "57014", message: "timeout" } }, registration_checklist: ok });
    await expect(loadTracker(broken.client as never, ENT, ENG)).rejects.toThrow(/registration_tracker_unavailable/);
  });

  it("getTracker (panel) devuelve null con las tablas sin crear, para que la ficha se pinte sin el panel; con otro error, falla", async () => {
    const admin = (res: Record<string, Res>) => ({ db: fakeClient(res).client }) as never;
    const ok: Res = { data: null, error: null };
    const e = { id: ENG, reference: "ECC-E-2026-0001", status: "sent" };
    expect(await getTracker(admin({ registration_trackers: { data: null, error: missing }, registration_phases: ok, registration_checklist: ok }), ENG, e)).toBeNull();
    await expect(getTracker(admin({ registration_trackers: ok, registration_phases: { data: null, error: { code: "57014", message: "timeout" } }, registration_checklist: ok }), ENG, e)).rejects.toThrow();
    const view = await getTracker(admin({ registration_trackers: { data: { company_type: "eu" }, error: null }, registration_phases: { data: [{ phase: "documents_received", status: "done", occurred_on: "2026-12-01", note: null }], error: null }, registration_checklist: ok }), ENG, e);
    expect(view?.companyType).toBe("eu");
    expect(view?.phases.documents_received?.status).toBe("done");
  });

  it("el cliente pide columnas explícitas, nunca * ni updated_by", async () => {
    const ok: Res = { data: null, error: null };
    const f = fakeClient({ engagements: eng, registration_trackers: ok, registration_phases: ok, registration_checklist: ok });
    await loadTracker(f.client as never, ENT, ENG);
    for (const table of ["registration_trackers", "registration_phases", "registration_checklist"]) {
      expect(f.selects[table], table).toBeTruthy();
      expect(f.selects[table], table).not.toMatch(/\*|updated_by/);
    }
  });
});

describe("cronología de fechas (copia en TypeScript de la regla de la base)", () => {
  const done = (on: string) => ({ status: "done" as const, on, note: null });
  it("no se acepta una fecha anterior a la de una fase anterior hecha, ni posterior a la de una posterior hecha", () => {
    const state = { documents_received: done("2026-12-03"), nif_provisional: done("2026-12-04") };
    expect(checkTransition(state, "nif_definitive", "done", "2026-12-02", "2026-12-08")).toBe("date_order");
    expect(checkTransition(state, "nif_definitive", "done", "2026-12-04", "2026-12-08")).toBeNull();
    expect(checkTransition(state, "documents_received", "done", "2026-12-05", "2026-12-08")).toBe("date_order");
    expect(checkTransition(state, "documents_received", "done", "2026-12-04", "2026-12-08")).toBeNull();
    // «No aplica» no tiene fecha: no interviene.
    expect(checkTransition({ documents_received: done("2026-12-03") }, "nif_provisional", "not_applicable", null, "2026-12-08")).toBeNull();
  });
});

describe("enlace al seguimiento solo en encargos con alta", () => {
  it("lo son los que incluyen un alta fiscal (IVA, representación, OSS, IOSS o ROI); declaraciones y demás, no", () => {
    expect(isRegistrationEngagement(["vat-registration"])).toBe(true);
    expect(isRegistrationEngagement(["oss-returns", "roi-registration"])).toBe(true);
    expect(isRegistrationEngagement(["oss-returns", "vat-returns"])).toBe(false);
    expect(isRegistrationEngagement([])).toBe(false);
    // Todos los alcances de la lista existen en el catálogo de alcances (un id mal escrito no se nota de otro modo).
    for (const s of REGISTRATION_SCOPES) expect(Object.keys(servicesCopy("es").scopes), s).toContain(s);
  });
});

describe("panel del personal y lista del cliente (guardas sobre el código)", () => {
  const read = (rel: string) => readFileSync(path.resolve(import.meta.dirname, "../../", rel), "utf8");
  const panel = read("src/components/admin/registration-panel.tsx");

  it("sin <select> nativo (el idioma del correo usa el selector premium) y con la columna del idioma de 8rem", () => {
    expect(panel).not.toMatch(/<select\b/);
    expect(panel).toMatch(/<PremiumSelect[\s\S]*?name="lang"/);
    expect(panel).toContain("sm:grid-cols-[10rem_1fr_8rem]");
  });

  it("un Intro en la fecha o la nota no marca la fase hecha: el primer botón de envío del formulario es uno desactivado y oculto", () => {
    const form = panel.slice(panel.indexOf("<form action={setRegistrationPhaseAction}"));
    const firstSubmit = form.indexOf('type="submit"');
    expect(form.slice(form.lastIndexOf("<button", firstSubmit), firstSubmit + 60)).toMatch(/<button type="submit" disabled hidden/);
    expect(form.indexOf("<FilterField label=\"Fecha del hito")).toBeLessThan(form.indexOf('name="to" value="done"'));
    // Y el primer botón de envío va antes que «Marcar hecha» en el orden del árbol.
    expect(firstSubmit).toBeLessThan(form.indexOf('name="to" value="done"'));
  });

  it("el motivo de un botón desactivado se ve como texto (no solo en un title)", () => {
    expect(panel).not.toMatch(/title=\{block\(/);
    expect(panel).toMatch(/id=\{`why-\$\{p\}`\}/);
    expect(panel).toMatch(/aria-describedby=\{blockedText/);
  });

  it("en borrador (o cerrado) no hay formularios de cambio", () => {
    expect(panel).toMatch(/const locked = closed \|\| draft;/);
    expect(panel).toMatch(/\{locked \? null : \(\s*<form action=\{setRegistrationPhaseAction\}/);
    expect(panel).toMatch(/\{locked \? null : \(\s*<form action=\{setRegistrationItemAction\}/);
  });

  it("la lista de Servicios solo enseña el enlace «tracker-link» en encargos con alta", () => {
    const list = read("src/components/app/services/EngagementList.tsx");
    expect(list).toMatch(/isRegistrationEngagement\(e\.scopes\) && \(/);
    expect(list.indexOf("isRegistrationEngagement(e.scopes)")).toBeLessThan(list.indexOf("tracker-link"));
  });
});
