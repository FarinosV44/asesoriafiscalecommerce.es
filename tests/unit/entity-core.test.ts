import { describe, expect, it, vi } from "vitest";
import {
  canManageRole,
  classifyEntityError,
  createEntityCore,
  entitiesFromRows,
  isSelectRedirect,
  pickActiveEntity,
  roleAtLeast,
  updateEntityCore,
  type CreateEntityDeps,
  type EntityRef,
  type UpdateEntityDeps,
} from "@/server/app/entity-core";
import { EMPTY_PROFILE_INPUT, parseProfileInput, profileFields, profileInputFromStored, profileLabels } from "@/server/app/compliance-profile";
import { answersForEntity } from "@/rules/status";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const FOREIGN = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

const ref = (id: string, createdAt: string, role: EntityRef["role"] = "owner"): EntityRef => ({ id, legalName: id.slice(0, 4), country: "ES", vatNumber: null, createdAt, role });
const row = (id: string, createdAt: string, role: unknown = "owner", embed: "object" | "array" = "object") => {
  const e = { id, legal_name: "Acme", country_of_establishment: "ES", vat_number: "ESB12345678", created_at: createdAt };
  return { role, entities: embed === "array" ? [e] : e };
};

const PROFILE = { markets: ["ES", "DE"], stockMarkets: ["ES"], channels: ["shopify"], crossBorderB2C: "lt10k", importsLowValue: false, products: ["general"], ownBrand: true, manufacturerOutsideEU: false };

describe("roles", () => {
  it("el orden es viewer < member < admin < owner y null no llega a nada", () => {
    expect(roleAtLeast("viewer", "viewer")).toBe(true);
    expect(roleAtLeast("viewer", "member")).toBe(false);
    expect(roleAtLeast("member", "member")).toBe(true);
    expect(roleAtLeast("admin", "member")).toBe(true);
    expect(roleAtLeast("owner", "admin")).toBe(true);
    expect(roleAtLeast(null, "viewer")).toBe(false);
  });
  it("solo owner y admin gestionan (como can_manage_entity)", () => {
    expect(["viewer", "member", "admin", "owner"].map((r) => canManageRole(r as never))).toEqual([false, false, true, true]);
  });
});

describe("entitiesFromRows", () => {
  it("ordena por alta y por id si empatan, con la empresa como objeto o como lista de una", () => {
    const out = entitiesFromRows([row(B, "2026-02-01T00:00:00Z", "admin", "array"), row(A, "2026-03-01T00:00:00Z"), row(FOREIGN, "2026-02-01T00:00:00Z", "member")]);
    expect(out.map((e) => e.id)).toEqual([B, FOREIGN, A]);
    expect(out[0]).toMatchObject({ legalName: "Acme", country: "ES", vatNumber: "ESB12345678", role: "admin" });
  });
  it("descarta filas con rol desconocido, sin empresa o con id que no es un UUID", () => {
    expect(entitiesFromRows([row(A, "x", "superuser"), { role: "owner", entities: null }, row("no-uuid", "x"), null, "x"])).toEqual([]);
    expect(entitiesFromRows(null)).toEqual([]);
  });
});

describe("pickActiveEntity", () => {
  const list = [ref(A, "2026-01-01"), ref(B, "2026-02-01", "viewer")];
  it("usa la cookie solo si es una de las empresas de la persona", () => {
    expect(pickActiveEntity(list, B)?.id).toBe(B);
    expect(pickActiveEntity(list, B.toUpperCase())?.id).toBe(B);
  });
  it("un id ajeno, ausente o mal formado se ignora: primera empresa", () => {
    expect(pickActiveEntity(list, FOREIGN)?.id).toBe(A);
    expect(pickActiveEntity(list, undefined)?.id).toBe(A);
    expect(pickActiveEntity(list, "' or 1=1 --")?.id).toBe(A);
    expect(pickActiveEntity(list, "")?.id).toBe(A);
  });
  it("sin empresas, nada", () => {
    expect(pickActiveEntity([], A)).toBeNull();
  });
});

describe("classifyEntityError", () => {
  it("reconoce los errores de los disparadores y los permisos", () => {
    expect(classifyEntityError({ message: "plan_limit:entities", code: "P0001" })).toBe("plan_limit");
    expect(classifyEntityError({ message: "hard_limit:entities" })).toBe("hard_limit");
    expect(classifyEntityError({ message: "permission denied", code: "42501" })).toBe("denied");
    expect(classifyEntityError({ message: "privacy_not_accepted" })).toBe("denied");
    // LEGAL-2 (M1): create_entity exige la aceptación vigente en la base de datos; sin código, por el mensaje.
    expect(classifyEntityError({ message: "terms_not_accepted" })).toBe("denied");
    expect(classifyEntityError({ message: "boom" })).toBe("other");
    expect(classifyEntityError(null)).toBe("other");
    expect(classifyEntityError(true)).toBe("other");
  });
});

describe("destinos de selectEntity", () => {
  it("solo una lista cerrada", () => {
    expect(isSelectRedirect("/app/ajustes/empresa/")).toBe(true);
    expect(isSelectRedirect("https://evil.example/")).toBe(false);
    expect(isSelectRedirect("//evil.example")).toBe(false);
    expect(isSelectRedirect(undefined)).toBe(false);
  });
});

describe("perfil de cumplimiento", () => {
  it("guarda las ocho claves del evaluador (sin establishment) y las acepta el contrato de D2", () => {
    const parsed = parseProfileInput(PROFILE);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(Object.keys(parsed.value).sort()).toEqual([...profileFields()].sort());
    expect(parsed.value).not.toHaveProperty("establishment");
    const answers = answersForEntity({ country_of_establishment: "ES", compliance_profile: parsed.value });
    expect(answers).not.toBeNull();
    expect(answers?.establishment).toBe("ES");
    expect(answers?.markets).toEqual(["ES", "DE"]);
  });
  it("rechaza sin país, sin producto, con códigos fuera del catálogo o con tipos erróneos", () => {
    expect(parseProfileInput({ ...PROFILE, markets: [] }).ok).toBe(false);
    expect(parseProfileInput({ ...PROFILE, products: [] }).ok).toBe(false);
    expect(parseProfileInput({ ...PROFILE, markets: ["ZZ"] }).ok).toBe(false);
    expect(parseProfileInput({ ...PROFILE, channels: ["<script>"] }).ok).toBe(false);
    expect(parseProfileInput({ ...PROFILE, crossBorderB2C: "huge" }).ok).toBe(false);
    expect(parseProfileInput({ ...PROFILE, ownBrand: "yes" }).ok).toBe(false);
    expect(parseProfileInput(null).ok).toBe(false);
    expect(parseProfileInput([]).ok).toBe(false);
    expect(parseProfileInput(EMPTY_PROFILE_INPUT).ok).toBe(false);
  });
  it("las claves de más no llegan a la base de datos", () => {
    const parsed = parseProfileInput({ ...PROFILE, establishment: "NON_EU", admin: true });
    expect(parsed.ok && Object.keys(parsed.value).sort()).toEqual([...profileFields()].sort());
  });
  it("lo guardado vuelve al formulario; vacío o inválido, no", () => {
    expect(profileInputFromStored(PROFILE)).toMatchObject({ markets: ["ES", "DE"], ownBrand: true });
    expect(profileInputFromStored({})).toBeNull();
    expect(profileInputFromStored({ ...PROFILE, markets: [] })).toBeNull();
    expect(profileInputFromStored(null)).toBeNull();
  });
  it("las opciones salen en los dos idiomas desde las del evaluador", () => {
    const en = profileLabels("en");
    const es = profileLabels("es");
    expect(en.markets.find((m) => m.value === "DE")?.label).toBe("Germany");
    expect(es.markets.find((m) => m.value === "DE")?.label).toBe("Alemania");
    expect(en.products.length).toBe(es.products.length);
    expect(en.crossBorder.map((c) => c.value)).toEqual(["none", "lt10k", "gt10k", "unknown"]);
    expect(en.marketsLegend).not.toBe(es.marketsLegend);
  });
});

function createDeps(over: Partial<CreateEntityDeps> = {}) {
  const calls = { create: [] as unknown[], saveProfile: [] as unknown[] };
  const deps: CreateEntityDeps = {
    lang: "en",
    signedIn: true,
    allow: () => true,
    create: async (a) => {
      calls.create.push(a);
      return { id: A, error: null };
    },
    saveProfile: async (id, patch) => {
      calls.saveProfile.push({ id, patch });
      return { error: null, data: [{ id }] };
    },
    now: () => new Date("2026-12-05T10:00:00Z"),
    ...over,
  };
  return { deps, calls };
}
const goodInput = { legalName: "  Acme Trading GmbH ", country: "DE", vatNumber: "de 123.456-789", profile: null };

describe("createEntityCore", () => {
  it("sin sesión o con demasiadas peticiones no crea nada", async () => {
    const a = createDeps({ signedIn: false });
    expect(await createEntityCore(a.deps, goodInput)).toMatchObject({ ok: false, code: "sign_in" });
    expect(a.calls.create).toEqual([]);
    const b = createDeps({ allow: () => false });
    expect(await createEntityCore(b.deps, goodInput)).toMatchObject({ ok: false, code: "too_many" });
    expect(b.calls.create).toEqual([]);
  });
  it("valida de nuevo nombre, país y NIF-IVA y dice qué campo falla", async () => {
    const { deps, calls } = createDeps();
    expect(await createEntityCore(deps, { ...goodInput, legalName: "   " })).toMatchObject({ ok: false, code: "invalid", field: "legalName" });
    expect(await createEntityCore(deps, { ...goodInput, legalName: "x".repeat(161) })).toMatchObject({ ok: false, field: "legalName" });
    expect(await createEntityCore(deps, { ...goodInput, country: "" })).toMatchObject({ ok: false, field: "country" });
    expect(await createEntityCore(deps, { ...goodInput, country: "ZZZ" })).toMatchObject({ ok: false, field: "country" });
    expect(await createEntityCore(deps, { ...goodInput, vatNumber: "no valido!" })).toMatchObject({ ok: false, field: "vat" });
    expect(await createEntityCore(deps, null)).toMatchObject({ ok: false, field: "legalName" });
    expect(await createEntityCore(deps, { ...goodInput, legalName: 42 })).toMatchObject({ ok: false, field: "legalName" });
    expect(calls.create).toEqual([]);
  });
  it("un perfil inválido no gasta el cupo de empresas: no se llama a create_entity", async () => {
    const { deps, calls } = createDeps();
    expect(await createEntityCore(deps, { ...goodInput, profile: { ...PROFILE, markets: [] } })).toMatchObject({ ok: false, code: "invalid", field: "profile" });
    expect(calls.create).toEqual([]);
  });
  it("crea con los datos normalizados y sin perfil deja la empresa en {}", async () => {
    const { deps, calls } = createDeps();
    expect(await createEntityCore(deps, goodInput)).toMatchObject({ ok: true, entityId: A, profileSaved: false });
    expect(calls.create).toEqual([{ name: "Acme Trading GmbH", country: "DE", vat: "DE123456789" }]);
    expect(calls.saveProfile).toEqual([]);
  });
  it("con perfil lo guarda con sus ocho claves y la fecha", async () => {
    const { deps, calls } = createDeps();
    const r = await createEntityCore(deps, { ...goodInput, profile: PROFILE });
    expect(r).toMatchObject({ ok: true, entityId: A, profileSaved: true });
    const saved = calls.saveProfile[0] as { id: string; patch: { compliance_profile: Record<string, unknown>; profile_updated_at: string } };
    expect(saved.id).toBe(A);
    expect(saved.patch.profile_updated_at).toBe("2026-12-05T10:00:00.000Z");
    expect(Object.keys(saved.patch.compliance_profile).sort()).toEqual([...profileFields()].sort());
  });
  it("si el perfil no se guarda, la empresa existe y se avisa", async () => {
    const a = createDeps({ saveProfile: async () => ({ error: { message: "x" }, data: null }) });
    expect(await createEntityCore(a.deps, { ...goodInput, profile: PROFILE })).toMatchObject({ ok: true, entityId: A, profileSaved: false, profileMessage: expect.stringContaining("could not save") });
    const b = createDeps({ saveProfile: async () => ({ error: null, data: [] }) });
    expect(await createEntityCore(b.deps, { ...goodInput, profile: PROFILE })).toMatchObject({ ok: true, profileSaved: false });
    const c = createDeps({
      saveProfile: async () => {
        throw new Error("red");
      },
    });
    expect(await createEntityCore(c.deps, { ...goodInput, profile: PROFILE })).toMatchObject({ ok: true, profileSaved: false });
  });
  it("traduce el límite del plan, el tope duro, los permisos y cualquier otro fallo", async () => {
    const fails = (error: unknown) => createDeps({ create: async () => ({ id: null, error }) });
    expect(await createEntityCore(fails({ message: "plan_limit:entities", code: "P0001" }).deps, goodInput)).toMatchObject({ ok: false, code: "plan_limit" });
    expect(await createEntityCore(fails({ message: "hard_limit:entities" }).deps, goodInput)).toMatchObject({ ok: false, code: "hard_limit" });
    expect(await createEntityCore(fails({ message: "permission denied", code: "42501" }).deps, goodInput)).toMatchObject({ ok: false, code: "sign_in" });
    expect(await createEntityCore(fails({ message: "boom" }).deps, goodInput)).toMatchObject({ ok: false, code: "failed" });
    const thrown = createDeps({
      create: async () => {
        throw new Error("red");
      },
    });
    expect(await createEntityCore(thrown.deps, goodInput)).toMatchObject({ ok: false, code: "failed" });
  });
  it("un id que no es un UUID no cuenta como creada", async () => {
    const { deps } = createDeps({ create: async () => ({ id: "x", error: null }) });
    expect(await createEntityCore(deps, goodInput)).toMatchObject({ ok: false, code: "failed" });
  });
  it("los mensajes salen en español con lang es", async () => {
    const { deps } = createDeps({ lang: "es", create: async () => ({ id: null, error: { message: "plan_limit:entities" } }) });
    const r = await createEntityCore(deps, goodInput);
    expect(r).toMatchObject({ ok: false, code: "plan_limit", message: expect.stringContaining("plan") });
    expect((r as { message: string }).message).toMatch(/Has llegado/);
  });
});

function updateDeps(role: EntityRef["role"] | null, over: Partial<UpdateEntityDeps> = {}) {
  const calls = { roleOf: [] as string[], update: [] as Array<{ id: string; patch: Record<string, unknown> }> };
  const deps: UpdateEntityDeps = {
    lang: "en",
    signedIn: true,
    allow: () => true,
    roleOf: async (id) => {
      calls.roleOf.push(id);
      return id === A ? role : null;
    },
    update: async (id, patch) => {
      calls.update.push({ id, patch });
      return { error: null, data: [{ id }] };
    },
    now: () => new Date("2026-12-05T10:00:00Z"),
    ...over,
  };
  return { deps, calls };
}
const editInput = { entityId: A, legalName: " Acme  ", vatNumber: "es b-12.345 678", intraEu: "yes", intrastat: "unknown" };

describe("updateEntityCore", () => {
  it("owner y admin guardan; la base recibe nombre, NIF-IVA normalizado y los dos datos, sin el país", async () => {
    for (const role of ["owner", "admin"] as const) {
      const { deps, calls } = updateDeps(role);
      expect(await updateEntityCore(deps, editInput)).toEqual({ ok: true });
      expect(calls.update).toHaveLength(1);
      expect(calls.update[0]!.id).toBe(A);
      expect(calls.update[0]!.patch).toEqual({ legal_name: "Acme", vat_number: "ESB12345678", intra_eu_operations: true, intrastat_obliged: null });
      expect(calls.update[0]!.patch).not.toHaveProperty("country_of_establishment");
      expect(calls.update[0]!.patch).not.toHaveProperty("billing_owner_id");
    }
  });
  it("member y viewer no escriben: se rechaza antes de tocar la base de datos", async () => {
    for (const role of ["member", "viewer"] as const) {
      const { deps, calls } = updateDeps(role);
      expect(await updateEntityCore(deps, editInput)).toMatchObject({ ok: false, code: "forbidden" });
      expect(calls.update).toEqual([]);
    }
  });
  it("una empresa ajena, o un id que no es un UUID, no existe para la persona (cookie de otra empresa rechazada)", async () => {
    const { deps, calls } = updateDeps("owner");
    expect(await updateEntityCore(deps, { ...editInput, entityId: FOREIGN })).toMatchObject({ ok: false, code: "not_found" });
    expect(await updateEntityCore(deps, { ...editInput, entityId: "1; drop table entities" })).toMatchObject({ ok: false, code: "not_found" });
    expect(await updateEntityCore(deps, { ...editInput, entityId: undefined })).toMatchObject({ ok: false, code: "not_found" });
    expect(calls.update).toEqual([]);
    expect(calls.roleOf).toEqual([FOREIGN]);
  });
  it("sin sesión o con demasiadas peticiones, nada", async () => {
    const a = updateDeps("owner", { signedIn: false });
    expect(await updateEntityCore(a.deps, editInput)).toMatchObject({ code: "sign_in" });
    const b = updateDeps("owner", { allow: () => false });
    expect(await updateEntityCore(b.deps, editInput)).toMatchObject({ code: "too_many" });
    expect(a.calls.update.length + b.calls.update.length).toBe(0);
  });
  it("valida de nuevo los campos y los tres estados", async () => {
    const { deps, calls } = updateDeps("owner");
    expect(await updateEntityCore(deps, { ...editInput, legalName: "" })).toMatchObject({ code: "invalid", field: "legalName" });
    expect(await updateEntityCore(deps, { ...editInput, vatNumber: "$$" })).toMatchObject({ code: "invalid", field: "vat" });
    expect(await updateEntityCore(deps, { ...editInput, intraEu: "maybe" })).toMatchObject({ code: "invalid" });
    expect(await updateEntityCore(deps, { ...editInput, intrastat: true })).toMatchObject({ code: "invalid" });
    expect(calls.update).toEqual([]);
  });
  it("un NIF-IVA vacío lo borra", async () => {
    const { deps, calls } = updateDeps("owner");
    await updateEntityCore(deps, { ...editInput, vatNumber: "" });
    expect(calls.update[0]!.patch.vat_number).toBeNull();
  });
  it("con perfil lo valida y lo guarda con la fecha; sin perfil no lo toca", async () => {
    const a = updateDeps("owner");
    await updateEntityCore(a.deps, { ...editInput, profile: PROFILE });
    expect(a.calls.update[0]!.patch.profile_updated_at).toBe("2026-12-05T10:00:00.000Z");
    expect(Object.keys(a.calls.update[0]!.patch.compliance_profile as object).sort()).toEqual([...profileFields()].sort());
    const b = updateDeps("owner");
    await updateEntityCore(b.deps, editInput);
    expect(b.calls.update[0]!.patch).not.toHaveProperty("compliance_profile");
    const c = updateDeps("owner");
    expect(await updateEntityCore(c.deps, { ...editInput, profile: { ...PROFILE, markets: [] } })).toMatchObject({ code: "invalid", field: "profile" });
    expect(c.calls.update).toEqual([]);
  });
  it("una actualización que no toca ninguna fila no es un guardado", async () => {
    const a = updateDeps("owner", { update: async () => ({ error: null, data: [] }) });
    expect(await updateEntityCore(a.deps, editInput)).toMatchObject({ ok: false, code: "failed" });
    const b = updateDeps("owner", { update: async () => ({ error: { message: "x" }, data: null }) });
    expect(await updateEntityCore(b.deps, editInput)).toMatchObject({ ok: false, code: "failed" });
    const c = updateDeps("owner", {
      update: async () => {
        throw new Error("red");
      },
    });
    expect(await updateEntityCore(c.deps, editInput)).toMatchObject({ ok: false, code: "failed" });
  });
  it("si no se puede leer el rol, falla sin escribir", async () => {
    const { deps, calls } = updateDeps("owner", {
      roleOf: async () => {
        throw new Error("red");
      },
    });
    expect(await updateEntityCore(deps, editInput)).toMatchObject({ ok: false, code: "failed" });
    expect(calls.update).toEqual([]);
  });
  it("no consulta nada que no deba: un solo roleOf por llamada", async () => {
    const spy = vi.fn(async () => "owner" as const);
    const { deps } = updateDeps("owner", { roleOf: spy });
    await updateEntityCore(deps, editInput);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
