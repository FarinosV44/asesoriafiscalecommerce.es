/**
 * /admin/ofertas/nueva/ con plantilla (D-092), renderizada de verdad con el administrador simulado: el selector «Plantilla», el formulario
 * precargado con los importes vigentes, los avisos internos, el caso de una plantilla desconocida y que quien no es administrador recibe
 * la 404 fija sin que se lea ninguna plantilla. Más el bloque «Usar plantilla» de la lista.
 */
import { renderToReadableStream } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_OK, DENIED, harness, type Harness } from "./helpers/admin-session";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });
vi.mock("server-only", () => ({}));

let h: Harness;
vi.mock("@/lib/supabase/server", () => ({ createSessionClient: () => h.createSessionClient(), createServiceClient: () => h.createServiceClient() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ origin: "https://ecc.test", host: "ecc.test" }), cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {} }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), connection: async () => {} }));

const { default: NewOffer } = await import("@/app/admin/(panel)/ofertas/nueva/page");
const { OfferTemplateList } = await import("@/components/admin/offer-template-picker");
const { listOfferTemplates, OFFER_TEMPLATE_DEFS } = await import("@/server/offers/templates");

const html = async (node: unknown) => {
  const stream = await renderToReadableStream(node as never);
  await stream.allReady;
  return (await new Response(stream).text()).replaceAll("<!-- -->", "");
};
const renderNew = async (sp: Record<string, string | string[]> = {}) => html(await NewOffer({ searchParams: Promise.resolve(sp) }));
const digestOf = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return String((e as { digest?: string }).digest ?? e);
  }
  return "ok";
};
/** El texto entre comillas de un atributo `value="…"` del HTML ya sin entidades. */
const unescape = (s: string) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

beforeEach(() => {
  h = harness(ADMIN_OK);
});

describe("/admin/ofertas/nueva/", () => {
  it("sin plantilla: selector «Plantilla», formulario vacío y ningún aviso de plantilla", async () => {
    const out = await renderNew();
    expect(out).toContain("Elegir plantilla de oferta");
    expect(out).toContain("Plantilla de presupuesto");
    expect(out).toContain("Idioma de la plantilla");
    expect(out).not.toContain('role="search"');
    expect(out).toContain("Sin plantilla (formulario vacío)");
    expect(out).toContain("Aplicar plantilla");
    expect(out).not.toContain("Plantilla aplicada");
    expect(out).not.toContain("{{precio}}");
    expect(out).toContain('name="plantilla"');
  });

  it("?plantilla= precarga título, partidas, importes y condiciones, y avisa de lo que falta", async () => {
    const out = unescape(await renderNew({ plantilla: "alta-iva-extracomunitaria" }));
    expect(out).toContain("Plantilla aplicada: Alta de IVA en España para empresa de fuera de la UE (Amazon FBA / Pan-EU)");
    expect(out).toContain('value="Alta de IVA en España y representación fiscal"');
    expect(out).toContain("Obtención del NIF (NIF-N, para entidades extranjeras)");
    expect(out).toContain("NIF-M del representante legal");
    expect(out).toContain("{{precio}}");
    expect(out).toContain('value="24,00"');
    expect(out).toContain("Importes por completar");
    expect(out).toContain("Importes de partida a confirmar");
    expect(out).toContain("sujeta a la aceptación previa del encargo");
    expect(out).toContain("Hay partidas con un hueco entre llaves");
    // Los suplidos entran como tipo suplido (el valor del selector viaja en un campo oculto).
    expect(out.match(/name="item_kind"[^>]*value="suplido"|value="suplido"[^>]*name="item_kind"/g)?.length).toBe(4);
  });

  it("?idioma=en pone los textos en inglés y el idioma de la oferta en inglés", async () => {
    const out = unescape(await renderNew({ plantilla: "oss-alta-declaraciones", idioma: "en" }));
    expect(out).toContain('value="One-Stop Shop (OSS) registration and quarterly returns"');
    expect(out).toContain("Quarterly OSS return (form 369), first year");
    expect(out).toContain('name="offer_lang"');
    expect(out).toMatch(/name="offer_lang"[^>]*value="en"|value="en"[^>]*name="offer_lang"/);
  });

  it("una plantilla recurrente avisa de que la cuota está cerrada", async () => {
    const out = await renderNew({ plantilla: "gestion-iva-espana" });
    expect(out).toContain("Cuota recurrente cerrada");
  });

  it("una plantilla desconocida, repetida o hostil se ignora: formulario vacío y aviso", async () => {
    for (const p of ["nada", "../../etc/passwd", "<script>alert(1)</script>", ["alta-iva-extracomunitaria", "x"]]) {
      const out = await renderNew({ plantilla: p });
      if (Array.isArray(p)) continue; // el primero de la lista manda, como en el resto de pantallas
      expect(out, String(p)).toContain("No existe esa plantilla");
      expect(out).not.toContain("Plantilla aplicada");
      expect(out).not.toContain("<script>alert(1)</script>");
    }
  });

  it("cada plantilla se pinta en los dos idiomas sin error", async () => {
    for (const d of OFFER_TEMPLATE_DEFS) for (const idioma of ["es", "en"]) expect(await renderNew({ plantilla: d.id, idioma })).toContain("Plantilla aplicada");
  });

  for (const s of DENIED) {
    it(`${s.name}: 404 fija o desafío del segundo factor, sin leer plantillas ni tocar el servicio`, async () => {
      h = harness(s);
      const d = await digestOf(NewOffer({ searchParams: Promise.resolve({ plantilla: "alta-iva-extracomunitaria" }) }));
      expect(d.startsWith("NEXT_HTTP_ERROR_FALLBACK;404") || d.startsWith("NEXT_REDIRECT"), d).toBe(true);
      expect(h.serviceTouched()).toBe(false);
    });
  }
});

describe("«Usar plantilla» en /admin/ofertas/", () => {
  it("lista todas las plantillas con su enlace en español e inglés a ?plantilla=", async () => {
    const out = await html(OfferTemplateList({ templates: listOfferTemplates(), open: true }));
    expect(out).toContain("Usar plantilla");
    expect(out).toContain("<details open");
    for (const d of OFFER_TEMPLATE_DEFS) {
      expect(out).toContain(d.name.es.replace(/&/g, "&amp;"));
      expect(out).toContain(`href="/admin/ofertas/nueva?plantilla=${d.id}"`);
      expect(out).toContain(`href="/admin/ofertas/nueva?plantilla=${d.id}&amp;idioma=en"`);
    }
    expect(out).toContain("importes por completar");
    // Cada enlace dice a qué plantilla se refiere para los lectores de pantalla.
    expect(out).toContain('Usar en español<span class="sr-only">: Envases: preparación del registro LUCID en Alemania</span>');
  });

  it("plegada cuando ya hay ofertas", async () => {
    const out = await html(OfferTemplateList({ templates: listOfferTemplates() }));
    expect(out).toContain("<details");
    expect(out).not.toContain("<details open");
  });
});
