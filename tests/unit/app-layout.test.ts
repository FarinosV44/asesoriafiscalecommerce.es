import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  lang: "en" as "en" | "es",
  queued: [] as unknown[],
}));

// next/font/google solo existe compilado por Next: en Vitest el módulo está vacío y la fuente no es una función.
vi.mock("next/font/google", () => ({ Schibsted_Grotesk: () => ({ className: "font-app", variable: "--font-archivo", style: { fontFamily: "Schibsted Grotesk" } }) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "user-agent": "UA-de-prueba" }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/app/", useRouter: () => ({ replace: () => {}, refresh: () => {} }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/platform-i18n", () => ({ platformLang: async () => h.lang }));
vi.mock("@/server/app/guard", () => ({
  requireAppSession: async () => ({ user: { id: "u1", email: "ana@acme.example", factors: [] }, amr: [{ method: "password" }], sessionId: "s1", profile: { company_name: "Acme Co." } }),
}));
vi.mock("@/server/email/account-emails", () => ({ queueSessionEmails: (input: unknown) => void h.queued.push(input) }));

const AppLayout = (await import("@/app/(plataforma)/app/(shell)/layout")).default;

beforeEach(() => {
  h.queued = [];
});

/** Reglas de la revisión de U6: el layout manda el idioma de la persona a los correos de sesión (bienvenida y aviso de inicio de sesión). */
describe("AppLayout", () => {
  it.each(["en", "es"] as const)("pasa el idioma (%s), la sesión y el user-agent a queueSessionEmails", async (lang) => {
    h.lang = lang;
    await AppLayout({ children: null });
    expect(h.queued).toHaveLength(1);
    expect(h.queued[0]).toMatchObject({ lang, sessionId: "s1", userAgent: "UA-de-prueba", user: { id: "u1" } });
  });
});
