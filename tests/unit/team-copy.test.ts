import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { teamCopy } from "@/content/platform/team-copy";
import type { TeamErrorCode } from "@/server/team/errors";
import type { TeamActionCode } from "@/server/team/actions-core";

function shape(v: unknown): unknown {
  if (typeof v === "function") return "fn";
  if (typeof v === "string") return "str";
  return Object.fromEntries(Object.entries(v as object).map(([k, x]) => [k, shape(x)]));
}
function strings(v: unknown): string[] {
  if (typeof v === "string") return [v];
  if (typeof v === "function") {
    const f = v as (...a: unknown[]) => unknown;
    return [f("Acme", 2, "Viewer"), f("Acme", 1, "Viewer"), f(3, 4)].filter((x): x is string => typeof x === "string");
  }
  return Object.values(v as object).flatMap(strings);
}

describe("team-copy (TEAM)", () => {
  it("inglés y español tienen exactamente las mismas claves", () => {
    expect(shape(teamCopy("es"))).toEqual(shape(teamCopy("en")));
  });
  it("ningún texto está vacío ni son iguales los dos idiomas salvo cognados breves", () => {
    const en = strings(teamCopy("en"));
    const es = strings(teamCopy("es"));
    for (const t of [...en, ...es]) expect(t.trim().length).toBeGreaterThan(0);
    expect(en.filter((t, i) => t === es[i] && t.length > 4)).toEqual([]);
  });
  it("D-075: las confirmaciones de salir y de quitar avisan de que las solicitudes de servicio abiertas pasan al propietario, en los dos idiomas", () => {
    const en = teamCopy("en");
    const es = teamCopy("es");
    expect(en.leave.casesNotice).toBe("Your open service requests will pass to the company owner, who will be able to read them and reply.");
    expect(en.members.removeCasesNotice).toBe("Their open service requests will pass to the company owner, who will be able to read them and reply.");
    expect(es.leave.casesNotice).toBe("Tus solicitudes de servicio abiertas pasarán al propietario de la empresa, que podrá leerlas y responder.");
    expect(es.members.removeCasesNotice).toBe("Sus solicitudes de servicio abiertas pasarán al propietario de la empresa, que podrá leerlas y responder.");
  });
  it("sin «próximamente» ni «coming soon» (D-069), sin muletillas de IA ni guiones largos", () => {
    for (const t of [...strings(teamCopy("en")), ...strings(teamCopy("es"))]) {
      expect(t).not.toMatch(/pr[oó]ximamente|coming soon|muy pronto|soon available|not available yet|todavía no (está|se puede) disponible/i);
      expect(t).not.toMatch(/—/);
      expect(t).not.toMatch(/\b(delve|seamless|leverage|robust)\b/i);
    }
  });
  it("cada código cerrado de las acciones tiene su mensaje, sin texto de la base de datos", () => {
    const codes: Array<TeamErrorCode | TeamActionCode> = [
      "invalid", "forbidden", "invitation_not_found", "invitation_unavailable", "email_mismatch", "already_member", "seat_limit", "limit_reached",
      "resend_cooldown", "owner_protected", "self_change", "member_not_found", "last_admin", "privacy_not_accepted", "unavailable", "rate_limited", "owner_only",
    ];
    for (const lang of ["en", "es"] as const) {
      const e = teamCopy(lang).errors;
      for (const c of codes) {
        expect(e[c], `${lang} ${c}`).toBeTruthy();
        expect(e[c]).not.toMatch(/team_|plan_limit|hard_limit|permission denied|postgres/i);
      }
    }
  });
  it("la traza nombra al sistema cuando no hay autor", () => {
    expect(teamCopy("en").activity.system).toBe("System (account deleted)");
    expect(teamCopy("es").activity.system).toBe("Sistema (cuenta eliminada)");
  });
  it("las plazas concuerdan en singular y plural", () => {
    expect(teamCopy("en").seats.freeLeft(1)).toBe("1 seat left");
    expect(teamCopy("en").seats.freeLeft(2)).toBe("2 seats left");
    expect(teamCopy("es").seats.freeLeft(1)).toBe("Queda 1 plaza");
    expect(teamCopy("es").seats.freeLeft(2)).toBe("Quedan 2 plazas");
  });
});

describe("pantallas de usuarios (TEAM): lo que no se muestra no se promete", () => {
  const root = path.join(process.cwd(), "src");
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = path.join(dir, n);
      return statSync(p).isDirectory() ? files(p) : /\.(tsx?|ts)$/.test(n) ? [p] : [];
    });
  const mine = [
    ...files(path.join(root, "app/(plataforma)/app/(shell)/ajustes/usuarios")),
    ...files(path.join(root, "app/(plataforma)/(acceso)/invitacion")),
    ...files(path.join(root, "components/app/team")),
    path.join(root, "content/platform/team-copy.ts"),
  ];
  it("ninguna pantalla de usuarios o de invitación lleva «Próximamente» ni «Coming soon»", () => {
    expect(mine.length).toBeGreaterThan(3);
    for (const f of mine) expect(readFileSync(f, "utf8"), f).not.toMatch(/pr[oó]ximamente|coming soon/i);
  });
});
