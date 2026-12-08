/**
 * /admin/respuestas/ (D-088) renderizada de verdad con el administrador simulado: las respuestas, el aviso «Pendiente de revisión» y
 * los controles accesibles; quien no es administrador recibe la 404 fija (o el desafío del segundo factor) y no toca el servicio; y la
 * acción que alimenta «Insertar respuesta tipo» solo responde a un administrador con origen propio.
 */
import { renderToReadableStream } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { REPLY_TEMPLATES } from "@/content/admin/reply-templates";
import { ADMIN_OK, DENIED, harness, type Harness } from "./helpers/admin-session";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });
vi.mock("server-only", () => ({}));

let h: Harness;
let origin: string | null = "https://ecc.test";
vi.mock("@/lib/supabase/server", () => ({ createSessionClient: () => h.createSessionClient(), createServiceClient: () => h.createServiceClient() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ ...(origin ? { origin } : {}), host: "ecc.test" }), cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {} }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), connection: async () => {} }));

const { default: RepliesPage, generateMetadata } = await import("@/app/admin/(panel)/respuestas/page");
const { loadReplyLibraryAction } = await import("@/app/admin/(panel)/respuestas/actions");

const render = async () => {
  const stream = await renderToReadableStream(await RepliesPage());
  await stream.allReady;
  return (await new Response(stream).text()).replaceAll("<!-- -->", "");
};
const digestOf = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return String((e as { digest?: string }).digest ?? e);
  }
  return "ok";
};

beforeEach(() => {
  origin = "https://ecc.test";
  h = harness(ADMIN_OK);
});

describe("/admin/respuestas/", () => {
  it("pinta la lista, la insignia de pendiente de revisión en cada respuesta, la vista previa y el botón Copiar, y deja la fila de auditoría", async () => {
    const html = await render();
    expect(html).toContain("Respuestas tipo");
    expect(html).toContain(REPLY_TEMPLATES[0].title.es);
    expect(html).toContain(REPLY_TEMPLATES[REPLY_TEMPLATES.length - 1].title.es);
    // Una insignia por respuesta de la lista y otra en la vista previa.
    expect(html.match(/Pendiente de revisión/g)?.length).toBe(REPLY_TEMPLATES.length + 1);
    expect(html).toContain("Copiar");
    expect(html).toContain('aria-label="Idioma de la respuesta"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('aria-label="Vista previa de la respuesta"');
    expect(html).toContain("Fuentes que hay que comprobar antes de enviar");
    // La primera respuesta sale con sus variables sin rellenar resaltadas (no se inventa ningún dato).
    expect(html).toContain("{{plazo}}");
    expect(html).toContain("Respuestas tipo"); // menú lateral
    expect(h.db.table("admin_audit_log")[0]).toMatchObject({ action: "replies.view", path: "/admin/respuestas/" });
  });

  it("el título de la pestaña lo pone la guarda (no es estático) y el noindex del layout del panel cubre la página", async () => {
    expect(JSON.stringify(await generateMetadata())).toContain("Respuestas tipo");
    const { adminLayoutMetadata } = await import("@/server/admin/guard");
    expect(await adminLayoutMetadata()).toMatchObject({ robots: { index: false, follow: false } });
    // Con un no administrador no se publica ni el título.
    h = harness(DENIED[1]);
    expect(await generateMetadata()).toEqual({});
  });

  for (const s of DENIED) {
    it(`${s.name}: 404 fija o desafío del segundo factor, sin tocar el servicio`, async () => {
      h = harness(s);
      const d = await digestOf(RepliesPage());
      expect(d.startsWith("NEXT_HTTP_ERROR_FALLBACK;404") || d.startsWith("NEXT_REDIRECT"), d).toBe(true);
      expect(h.serviceTouched()).toBe(false);
    });
  }
});

describe("loadReplyLibraryAction (selector de la oferta)", () => {
  it("entrega todas las respuestas en los dos idiomas a un administrador y no toca la base", async () => {
    const lib = await loadReplyLibraryAction();
    expect(lib.templates).toHaveLength(REPLY_TEMPLATES.length);
    for (const t of lib.templates) {
      expect(t.body.es.length).toBeGreaterThan(0);
      expect(t.body.en.length).toBeGreaterThan(0);
    }
    expect(lib.categories.map((c) => c.id)).toContain("fuera-de-alcance");
    expect(lib.autoVariables).toContain("enlace_afd");
    // Con la derivación apagada (por defecto en las pruebas) el enlace no se rellena y se avisa.
    expect(lib.autoValues.enlace_afd).toBeUndefined();
    expect(lib.referralOff).toBe(true);
    expect(h.db.calls).toEqual([]);
  });

  it("con la derivación encendida el enlace lleva las UTM de origen y lugar y ningún dato personal", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_SISTER_LIVE", "true");
    try {
      const { loadReplyLibrary } = await import("@/server/admin/reply-library");
      const lib = loadReplyLibrary();
      expect(lib.referralOff).toBe(false);
      const u = new URL(lib.autoValues.enlace_afd!);
      expect(u.origin).toBe("https://asesoriafiscaldigital.es");
      expect(Object.fromEntries(u.searchParams)).toEqual({ utm_source: "asesoriafiscalecommerce", utm_medium: "referral", utm_campaign: "cross-sell", utm_content: "presupuesto" });
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });

  it("otro origen es la 404 aunque sea administrador", async () => {
    origin = "https://evil.example";
    expect((await digestOf(loadReplyLibraryAction())).startsWith("NEXT_HTTP_ERROR_FALLBACK;404")).toBe(true);
  });
});
