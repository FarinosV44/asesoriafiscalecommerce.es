/**
 * `/oferta/<token>/` (src/app/(plataforma)/(acceso)/oferta/[token]/route.ts, docs/OFFERS.md O3): el GET no consulta ni escribe en la base
 * (los escáneres de correo abren los enlaces); cambia el token del camino por la cookie httpOnly `ecc_offer` (2 h) y redirige a
 * /oferta/continuar/, que no lleva ningún secreto. Más las reglas de la cookie única (src/server/offers/links.ts).
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { generateLinkToken } from "@/lib/security/link-token";
import {
  clearOfferCookies,
  dropDuplicateOfferCookies,
  OFFER_CONTINUE_PATH,
  OFFER_COOKIE,
  OFFER_COOKIE_HOST,
  offerCookieName,
  offerCookieOptions,
  singleOfferCookie,
} from "@/server/offers/links";

const { GET } = await import("@/app/(plataforma)/(acceso)/oferta/[token]/route");
const call = (token: string) => GET(new Request(`https://ecc.test/oferta/${token}/`) as never, { params: Promise.resolve({ token }) });
const cookieHeader = (res: Response) => res.headers.get("set-cookie") ?? "";

describe("GET /oferta/<token>/", () => {
  it("fija la cookie httpOnly de 2 h con el token y redirige (303) a /oferta/continuar/ sin el token, sin caché, sin Referer y sin indexar", async () => {
    const { token } = generateLinkToken();
    const res = await call(token);
    expect(res.status).toBe(303);
    const location = res.headers.get("location")!;
    expect(location).toBe(OFFER_CONTINUE_PATH);
    expect(location).not.toContain(token);
    expect(location).not.toMatch(/next=/);
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    expect(res.headers.get("cache-control")).toMatch(/no-store/);
    expect(res.headers.get("x-robots-tag")).toMatch(/noindex/);
    const c = cookieHeader(res);
    expect(offerCookieName()).toBe(OFFER_COOKIE_HOST);
    expect(c).toContain(`${OFFER_COOKIE_HOST}=${token}`);
    expect(c).not.toMatch(/Domain=/i);
    expect(c).toMatch(/HttpOnly/i);
    expect(c).toMatch(/SameSite=lax/i);
    expect(c).toMatch(/Path=\/(;|$)/);
    expect(c).toMatch(/Max-Age=7200/);
    expect(c).toMatch(/Secure/i);
  });

  it("un token mal formado no guarda nada: borra las dos variantes de la cookie y sigue al mismo destino", async () => {
    for (const bad of ["x", "../../etc/passwd", "a".repeat(80), "%00"]) {
      const res = await call(bad);
      expect(res.status).toBe(303);
      expect(res.headers.get("location")).toBe(OFFER_CONTINUE_PATH);
      const c = cookieHeader(res);
      expect(c).toMatch(new RegExp(`${OFFER_COOKIE_HOST}=;`));
      expect(c).toMatch(new RegExp(`(^|, )${OFFER_COOKIE}=;`));
      expect(c).toMatch(/Max-Age=0/);
      expect(c).not.toContain(`=${bad}`);
    }
  });

  it("no toca la base ni registra nada: el módulo no importa Supabase ni el servicio de ofertas y solo exporta GET", () => {
    const src = readFileSync("src/app/(plataforma)/(acceso)/oferta/[token]/route.ts", "utf8");
    expect(src).not.toMatch(/supabase|offers\/service|lookupOffer|acceptOffer|markOffer|console\./i);
    expect(src).not.toMatch(/export (async )?function (POST|PUT|PATCH|DELETE)/);
  });
});

describe("cookie de la oferta", () => {
  it("con http local (sin producción) usa el nombre sin prefijo, también httpOnly y Path=/; con https o en producción, __Host- y Secure", () => {
    expect(offerCookieName("http://localhost:3000", false)).toBe(OFFER_COOKIE);
    expect(offerCookieOptions("http://localhost:3000", false)).toEqual({ httpOnly: true, secure: false, sameSite: "lax", path: "/", maxAge: 7200 });
    expect(offerCookieName("http://localhost:3000", true)).toBe(OFFER_COOKIE_HOST);
    expect(offerCookieOptions("https://ecc.test", false)).toMatchObject({ secure: true, path: "/" });
  });
  it("singleOfferCookie: dos cookies con el mismo nombre (una plantada desde un subdominio) → ninguna", () => {
    expect(singleOfferCookie(`${OFFER_COOKIE_HOST}=abc`, "abc", OFFER_COOKIE_HOST)).toBe("abc");
    expect(singleOfferCookie(`${OFFER_COOKIE_HOST}=abc; ${OFFER_COOKIE_HOST}=evil`, "abc", OFFER_COOKIE_HOST)).toBeNull();
    expect(singleOfferCookie(null, undefined, OFFER_COOKIE_HOST)).toBeNull();
    expect(singleOfferCookie(`otra=1`, "abc", OFFER_COOKIE_HOST)).toBeNull();
  });
  it("dropDuplicateOfferCookies borra los duplicados y los nombres con espacios antes de refrescar la sesión", () => {
    const del = vi.fn();
    const n = dropDuplicateOfferCookies({
      headers: { get: () => `${OFFER_COOKIE_HOST}=a; ${OFFER_COOKIE_HOST}=b; ecc_offer =c; sb-x=1` },
      cookies: { delete: del, getAll: () => [{ name: OFFER_COOKIE_HOST }, { name: "ecc_offer " }, { name: "sb-x" }] },
    });
    expect(n).toBe(2);
    expect(del).toHaveBeenCalledWith(OFFER_COOKIE_HOST);
    expect(del).toHaveBeenCalledWith("ecc_offer ");
    expect(del).not.toHaveBeenCalledWith("sb-x");
  });
  it("clearOfferCookies borra las dos variantes con Max-Age=0", () => {
    const set = vi.fn();
    clearOfferCookies(set, "https://ecc.test", false);
    expect(set.mock.calls.map((c) => [c[0], c[1], c[2].maxAge])).toEqual([
      [OFFER_COOKIE_HOST, "", 0],
      [OFFER_COOKIE, "", 0],
    ]);
  });
});

describe("el token nunca sale en ?next=, en registros ni en la página", () => {
  it("las acciones, la página y la precarga leen el token solo de la cookie y no lo registran", () => {
    for (const file of ["src/app/(plataforma)/(acceso)/oferta/actions.ts", "src/app/(plataforma)/(acceso)/oferta/continuar/page.tsx", "src/server/offers/prefill.ts"]) {
      const src = readFileSync(file, "utf8");
      expect(src, file).toMatch(/singleOfferCookie/);
      expect(src, file).not.toMatch(/console\.(log|info|error|warn)\([^)]*token/);
      expect(src, file).not.toMatch(/form\.get\(["']token/);
    }
  });
  it("el formulario de acceso y alta solo precarga el correo que da el servidor (prop), nunca de la URL", () => {
    const form = readFileSync("src/components/auth/AuthForm.tsx", "utf8");
    expect(form).toMatch(/useState\(initialEmail\)/);
    expect(form).not.toMatch(/params\.get\(["']email/);
    const prefill = readFileSync("src/server/offers/prefill.ts", "utf8");
    expect(prefill).toMatch(/next !== OFFER_CONTINUE_PATH/);
    expect(prefill).toMatch(/allowOfferLookup/);
  });
  it("L4: con la oferta aceptada por otra cuenta la página no enseña el pago, sino un aviso neutro (acceptedByMe del servidor)", () => {
    const src = readFileSync("src/app/(plataforma)/(acceso)/oferta/continuar/page.tsx", "utf8");
    expect(src).toMatch(/o.status === "accepted" && view.acceptedByMe !== true/);
    expect(src).toMatch(/offer-not-acceptor/);
    expect(src.indexOf("view.acceptedByMe !== true")).toBeLessThan(src.indexOf("<OfferPayForm"));
  });
  it("todas las acciones de la oferta empiezan comprobando el origen", () => {
    const src = readFileSync("src/app/(plataforma)/(acceso)/oferta/actions.ts", "utf8");
    const bodies = src.split(/export async function /).slice(1);
    expect(bodies).toHaveLength(5);
    for (const b of bodies) expect(b.slice(0, b.indexOf("\n", b.indexOf("{")) + 60), b.slice(0, 30)).toMatch(/\{\s*\r?\n\s*await assertSameOrigin\(\);/);
  });
});

describe("avisos al equipo (aceptada y pagada)", () => {
  const ID = "f3000000-0000-4000-8000-000000000123";
  const USER = "f3000000-0000-4000-8000-000000000003";
  it("el correo lleva referencia, importe y enlace a la ficha; ningún dato del cliente", async () => {
    const { renderOfferTeamEmail } = await import("@/server/offers/notify");
    for (const event of ["accepted", "paid"] as const) {
      const m = renderOfferTeamEmail(event, { offerId: ID, reference: "ECC-O-2026-0007", amountCents: 135_000 });
      expect(m.subject).toContain("ECC-O-2026-0007");
      expect(m.text).toContain(`/admin/ofertas/${ID}/`);
      expect(m.text).toMatch(/1\.350,00/);
      expect(m.text).not.toContain(USER);
    }
    // Una referencia que no tiene la forma de la base no se pinta.
    expect(renderOfferTeamEmail("paid", { offerId: ID, reference: "<script>", amountCents: null }).html).not.toContain("<script>");
  });
  it("notifyTeamOffer: reserva deduplicada por oferta y evento, va al buzón del equipo y nunca lanza", async () => {
    const { notifyTeamOffer } = await import("@/server/offers/notify");
    const claim = vi.fn(async () => ({ id: "log-1", outcome: "claimed" as const, attempts: 1, createdAt: new Date() }));
    const finish = vi.fn(async () => undefined);
    const send = vi.fn(async () => ({ status: "sent" as const, id: "em_1" }));
    const out = await notifyTeamOffer({ store: { claim, finish }, send, isConfigured: () => true }, "paid", { offerId: ID, reference: "ECC-O-2026-0008", amountCents: 1000, userId: USER }, { EMAIL_TEAM_TO: "equipo@ecc.test" });
    expect(out).toBe("sent");
    expect((claim.mock.calls[0] as unknown[])[0]).toMatchObject({ kind: "offer_paid", dedupeKey: `offer_paid:${ID}`, userId: USER });
    expect((send.mock.calls[0] as unknown[])[0]).toMatchObject({ to: "equipo@ecc.test" });
    const boom = await notifyTeamOffer(
      { store: { claim: async () => Promise.reject(new Error("db")), finish }, send, isConfigured: () => true },
      "accepted",
      { offerId: ID, reference: "ECC-O-2026-0009", amountCents: 1000, userId: USER },
      { EMAIL_TEAM_TO: "equipo@ecc.test" },
    );
    expect(boom).toBe("failed");
  });
});
