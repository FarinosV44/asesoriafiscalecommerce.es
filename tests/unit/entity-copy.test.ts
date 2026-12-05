import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { entityCopy } from "@/content/platform/entity-copy";

/** Forma de un objeto de textos: las claves y, en las hojas, si son texto o función. */
function shape(v: unknown): unknown {
  if (typeof v === "function") return "fn";
  if (typeof v === "string") return "str";
  return Object.fromEntries(Object.entries(v as object).map(([k, x]) => [k, shape(x)]));
}
function strings(v: unknown): string[] {
  if (typeof v === "string") return [v];
  if (typeof v === "function") return [(v as (...a: unknown[]) => string)("Acme", 2), (v as (...a: unknown[]) => string)("Acme", 1)].filter((x) => typeof x === "string");
  return Object.values(v as object).flatMap(strings);
}

describe("entity-copy (D4)", () => {
  it("inglés y español tienen exactamente las mismas claves", () => {
    expect(shape(entityCopy("es"))).toEqual(shape(entityCopy("en")));
  });
  it("ningún texto está vacío ni son iguales los dos idiomas salvo cognados breves", () => {
    for (const t of [...strings(entityCopy("en")), ...strings(entityCopy("es"))]) expect(t.trim().length).toBeGreaterThan(0);
    const en = strings(entityCopy("en"));
    const es = strings(entityCopy("es"));
    const same = en.filter((t, i) => t === es[i] && t.length > 4);
    expect(same).toEqual([]);
  });
  it("sin marcadores de «próximamente» ni «coming soon» (el propietario no los quiere)", () => {
    for (const t of [...strings(entityCopy("en")), ...strings(entityCopy("es"))]) expect(t).not.toMatch(/pr[oó]ximamente|coming soon|muy pronto|soon available/i);
  });
  it("sin muletillas de IA ni guiones largos en el texto que lee la persona", () => {
    for (const t of [...strings(entityCopy("en")), ...strings(entityCopy("es"))]) {
      expect(t).not.toMatch(/—/);
      expect(t).not.toMatch(/\b(delve|seamless|leverage|robust)\b/i);
    }
  });
  it("el recuento de empresas concuerda en singular y plural", () => {
    expect(entityCopy("en").list.countLabel(1)).toBe("1 company");
    expect(entityCopy("en").list.countLabel(3)).toBe("3 companies");
    expect(entityCopy("es").list.countLabel(1)).toBe("1 empresa");
    expect(entityCopy("es").list.countLabel(3)).toBe("3 empresas");
  });
});

describe("pantallas de empresas (D4): lo que no se muestra no se promete", () => {
  const root = path.join(process.cwd(), "src");
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = path.join(dir, n);
      return statSync(p).isDirectory() ? files(p) : /\.(tsx?|ts)$/.test(n) ? [p] : [];
    });
  const mine = [
    ...files(path.join(root, "app/(plataforma)/app/(shell)/equipo")),
    ...files(path.join(root, "app/(plataforma)/app/(shell)/ajustes/empresa")),
    ...["EntityForm", "EntitySettingsForm", "EntitySwitcher", "ProfileFields"].map((n) => path.join(root, `components/app/${n}.tsx`)),
  ];
  it("ninguna pantalla de empresas lleva «Próximamente» ni «Coming soon»", () => {
    for (const f of mine) expect(readFileSync(f, "utf8"), f).not.toMatch(/pr[oó]ximamente|coming soon/i);
  });
  it("los formularios de cliente mandan el entityId explícito y no leen la cookie", () => {
    const settings = readFileSync(path.join(root, "components/app/EntitySettingsForm.tsx"), "utf8");
    expect(settings).toContain("entityId: initial.entityId");
    for (const f of mine) expect(readFileSync(f, "utf8"), f).not.toContain("ecc_entity");
  });
  it("ninguna acción de entidades usa la cookie como autorización: solo requireEntityAccess o la lista de pertenencias", () => {
    const actions = readFileSync(path.join(root, "app/(plataforma)/app/entity-actions.ts"), "utf8");
    expect(actions).not.toMatch(/cookies\(\)\)\.get/);
    expect(actions).toContain("requireEntityAccess");
    expect(actions).toContain("listMyEntities");
  });
});
