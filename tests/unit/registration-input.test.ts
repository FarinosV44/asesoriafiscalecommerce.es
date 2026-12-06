import { describe, expect, it } from "vitest";
import { EMPTY_REGISTRATION_INPUT, REGISTRATION_COUNTRIES, inputFromRow, isIsoDate, looksReservedName, prefillInput, validateRegistration, type RegistrationInput } from "@/lib/app/registration-input";

const base = (over: Partial<RegistrationInput> = {}): RegistrationInput => ({ ...EMPTY_REGISTRATION_INPUT, country: "DE", kind: "vat", ...over });
const bad = (over: Partial<RegistrationInput>) => {
  const r = validateRegistration(base(over));
  if (r.ok) throw new Error("se esperaba un error");
  return r;
};

describe("validateRegistration", () => {
  it("un registro mínimo vale y deja en null lo que no se ha rellenado", () => {
    const r = validateRegistration(base());
    expect(r).toEqual({
      ok: true,
      row: {
        country: "DE",
        kind: "vat",
        stream: null,
        identifier: null,
        status: "planned",
        not_required_reason: null,
        requested_on: null,
        granted_on: null,
        valid_until: null,
        deregistered_on: null,
        managed_by: "client",
        managed_by_name: null,
        representative: "none",
        representative_name: null,
        notes: null,
      },
    });
  });

  it("recorta, pone el país en mayúsculas y normaliza EL a GR", () => {
    const r = validateRegistration(base({ country: " el ", identifier: "  EL123456789  ", notes: "  hola  " }));
    expect(r.ok && r.row.country).toBe("GR");
    expect(r.ok && r.row.identifier).toBe("EL123456789");
    expect(r.ok && r.row.notes).toBe("hola");
  });

  it("no acepta países fuera del catálogo ni pseudofilas", () => {
    for (const c of ["", "XX", "EU", "OTHER_EU", "NON_EU", "DEU", "de ", "1A"]) {
      const r = validateRegistration(base({ country: c }));
      if (c.trim().toUpperCase() === "DE") expect(r.ok).toBe(true);
      else expect(r.ok, c).toBe(false);
    }
    expect(bad({ country: "XX" }).code).toBe("country_invalid");
    expect(REGISTRATION_COUNTRIES).toContain("GB");
    expect(REGISTRATION_COUNTRIES).toContain("ES");
  });

  it("OSS e IOSS solo en un Estado de la UE", () => {
    for (const kind of ["oss_union", "oss_non_union", "ioss"]) {
      expect(bad({ kind, country: "GB" }).code).toBe("country_eu_only");
      expect(validateRegistration(base({ kind, country: "FR" })).ok).toBe(true);
    }
    expect(validateRegistration(base({ kind: "vat", country: "GB" })).ok).toBe(true);
    expect(validateRegistration(base({ kind: "eori", country: "GB" })).ok).toBe(true);
  });

  it("el flujo es obligatorio en EPR y se descarta en el resto", () => {
    expect(bad({ kind: "epr" }).code).toBe("stream_required");
    expect(bad({ kind: "epr", stream: "paper" }).code).toBe("stream_invalid");
    const epr = validateRegistration(base({ kind: "epr", stream: "weee" }));
    expect(epr.ok && epr.row.stream).toBe("weee");
    const vat = validateRegistration(base({ kind: "vat", stream: "weee" }));
    expect(vat.ok && vat.row.stream).toBeNull();
  });

  it("tipo, estado y límites de longitud", () => {
    expect(bad({ kind: "ecc" }).code).toBe("kind_invalid");
    expect(bad({ status: "done" }).code).toBe("status_invalid");
    expect(bad({ identifier: "x".repeat(65) }).code).toBe("identifier_length");
    expect(validateRegistration(base({ identifier: "x".repeat(64) })).ok).toBe(true);
    expect(bad({ notes: "x".repeat(1001) }).code).toBe("notes_length");
    expect(validateRegistration(base({ notes: "x".repeat(1000) })).ok).toBe(true);
  });

  it("«no necesario» exige motivo y el motivo se descarta con otros estados", () => {
    expect(bad({ status: "not_required" })).toMatchObject({ field: "notRequiredReason", code: "reason_required" });
    expect(bad({ status: "not_required", notRequiredReason: "   " }).code).toBe("reason_required");
    expect(bad({ status: "not_required", notRequiredReason: "x".repeat(301) }).code).toBe("reason_length");
    const ok = validateRegistration(base({ status: "not_required", notRequiredReason: "Sin stock allí" }));
    expect(ok.ok && ok.row.not_required_reason).toBe("Sin stock allí");
    const other = validateRegistration(base({ status: "granted", notRequiredReason: "olvidado" }));
    expect(other.ok && other.row.not_required_reason).toBeNull();
  });

  it("fechas reales y la concesión no es anterior a la solicitud", () => {
    expect(isIsoDate("2026-02-28")).toBe(true);
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("26-02-28")).toBe(false);
    expect(isIsoDate("1999-12-31")).toBe(false);
    expect(isIsoDate("2101-01-01")).toBe(false);
    expect(bad({ requestedOn: "2026-02-30" })).toMatchObject({ field: "requestedOn", code: "date_invalid" });
    expect(bad({ validUntil: "mañana" })).toMatchObject({ field: "validUntil", code: "date_invalid" });
    expect(bad({ requestedOn: "2026-05-01", grantedOn: "2026-04-30" })).toMatchObject({ field: "grantedOn", code: "dates_order" });
    expect(validateRegistration(base({ requestedOn: "2026-05-01", grantedOn: "2026-05-01" })).ok).toBe(true);
  });

  it("el cliente solo declara filas suyas o de terceros: ECC queda fuera", () => {
    expect(bad({ managedBy: "ecc" }).code).toBe("managed_by_invalid");
    expect(bad({ managedBy: "ecc_collaborator" }).code).toBe("managed_by_invalid");
    expect(bad({ representative: "ecc" }).code).toBe("representative_invalid");
    expect(bad({ representative: "ecc_collaborator" }).code).toBe("representative_invalid");
  });

  it("un tercero lleva nombre; con el cliente o sin representante, el nombre se descarta", () => {
    expect(bad({ managedBy: "third_party" })).toMatchObject({ field: "managedByName", code: "managed_name_required" });
    expect(bad({ managedBy: "third_party", managedByName: "x".repeat(121) }).code).toBe("managed_name_length");
    expect(bad({ representative: "third_party" })).toMatchObject({ field: "representativeName", code: "representative_name_required" });
    expect(bad({ representative: "third_party", representativeName: "x".repeat(161) }).code).toBe("representative_name_length");
    const ok = validateRegistration(base({ managedBy: "third_party", managedByName: " Gestoría Müller ", representative: "third_party", representativeName: "Müller & Co." }));
    expect(ok.ok && [ok.row.managed_by_name, ok.row.representative_name]).toEqual(["Gestoría Müller", "Müller & Co."]);
    const dropped = validateRegistration(base({ managedBy: "client", managedByName: "Alguien", representative: "none", representativeName: "Otro" }));
    expect(dropped.ok && [dropped.row.managed_by_name, dropped.row.representative_name]).toEqual([null, null]);
  });

  it("un tercero no puede llevar el nombre del despacho ni caracteres de control", () => {
    for (const n of ["ECC", "E.C.C.", "Grupo ECC", "European Commerce Compliance Ltd", "Praetoria", "PRAETORIA SL", "ecc"]) {
      expect(bad({ managedBy: "third_party", managedByName: n }).code, n).toBe("name_reserved");
      expect(bad({ representative: "third_party", representativeName: n }).code, n).toBe("name_reserved");
    }
    for (const n of ["Ecco Shoes", "Deccan Ltd", "3CC Logistics", "Ecc1", "Accountants Ltd"]) expect(validateRegistration(base({ managedBy: "third_party", managedByName: n })).ok, n).toBe(true);
    expect(bad({ managedBy: "third_party", managedByName: "Línea\nDos" }).code).toBe("name_characters");
    expect(bad({ managedBy: "third_party", managedByName: "Con​cero" }).code).toBe("name_characters");
    expect(looksReservedName("Aeccu")).toBe(false);
  });

  const cp = (...n: number[]) => String.fromCodePoint(...n);
  it("el identificador no admite controles, saltos de línea, invisibles ni controles bidireccionales (mismos rangos que los nombres)", () => {
    for (const id of ["A\nB", "A\u0007B", "A\u0000B", `ES${cp(0x202e)}B1${cp(0x202c)}`, `A${cp(0x200b)}B`, `A${cp(0x2066)}B`, `A${cp(0xe0041)}B`, `A${cp(0x2028)}B`, `A${cp(0x00ad)}B`]) {
      const r = bad({ identifier: id });
      expect([r.field, r.code], JSON.stringify(id)).toEqual(["identifier", "identifier_characters"]);
    }
    for (const id of ["SE556677889901", "DK 12 34 56 78", "FR-12.345/6", "Ñandú 1", "  B12345678  "]) expect(validateRegistration(base({ identifier: id })).ok, id).toBe(true);
  });

  it("las notas no admiten controles bidireccionales ni de control (salvo saltos de línea); el motivo, ninguno", () => {
    for (const n of [`a${cp(0x202e)}b`, `a${cp(0x2067)}b`, `a${cp(0x200f)}b`, `a${cp(0x061c)}b`, "a\u0007b"]) {
      const r = bad({ notes: n });
      expect([r.field, r.code], JSON.stringify(n)).toEqual(["notes", "text_characters"]);
    }
    expect(validateRegistration(base({ notes: "Línea uno\nLínea dos\r\nTres\tcon tabulador" })).ok).toBe(true);
    for (const n of [`x${cp(0x202e)}y`, "x\ny", "x\u0007y", `x${cp(0x2066)}y`]) {
      const r = bad({ status: "not_required", notRequiredReason: n });
      expect([r.field, r.code], JSON.stringify(n)).toEqual(["notRequiredReason", "text_characters"]);
    }
    expect(validateRegistration(base({ status: "not_required", notRequiredReason: "Solo vende a empresas" })).ok).toBe(true);
  });

  it("OSS e IOSS solo con un Estado miembro; «EU» no es un país", () => {
    for (const kind of ["oss_union", "oss_non_union", "ioss"]) expect(bad({ country: "US", kind }).code, kind).toBe("country_eu_only");
    expect(bad({ country: "EU", kind: "vat" }).code).toBe("country_invalid");
    expect(bad({ country: "EU", kind: "oss_union" }).code).toBe("country_invalid");
  });

  it("entrada que no es un objeto o con tipos raros no rompe", () => {
    for (const raw of [null, undefined, 5, "x", [], { country: 5, kind: {} }]) expect(validateRegistration(raw).ok).toBe(false);
  });
});

describe("prefillInput", () => {
  it("rellena país, tipo y flujo válidos; el estado inicial es «previsto»", () => {
    expect(prefillInput({ country: "de", kind: "epr", stream: "packaging" })).toMatchObject({ country: "DE", kind: "epr", stream: "packaging", status: "planned", managedBy: "client" });
    expect(prefillInput({ country: "EL", kind: "vat" }).country).toBe("GR");
  });
  it("ignora lo que el formulario no aceptaría", () => {
    expect(prefillInput({ country: "EU", kind: "nope", stream: "x" })).toMatchObject({ country: "", kind: "", stream: "" });
    expect(prefillInput({ country: "<script>", kind: ["vat"] })).toMatchObject({ country: "", kind: "" });
    expect(prefillInput({ kind: "vat", stream: "packaging" }).stream).toBe("");
    expect(prefillInput({ kind: "epr", stream: "paper" }).stream).toBe("");
    expect(prefillInput({ kind: "oss_union", country: "GB" }).country).toBe("");
    expect(prefillInput({})).toEqual(EMPTY_REGISTRATION_INPUT);
  });
});

describe("inputFromRow", () => {
  it("convierte una fila de la base de datos en valores de formulario", () => {
    const f = inputFromRow({ country: "FR", kind: "epr", stream: "packaging", identifier: "FR123", status: "granted", granted_on: "2026-01-02", valid_until: null, managed_by: "third_party", managed_by_name: "Acme", representative: "none", representative_name: null, notes: null });
    expect(f).toMatchObject({ country: "FR", kind: "epr", stream: "packaging", identifier: "FR123", status: "granted", grantedOn: "2026-01-02", validUntil: "", managedByName: "Acme", representativeName: "" });
    expect(validateRegistration(f).ok).toBe(true);
  });
  it("una fila con tipo o estado desconocidos se descarta", () => {
    expect(inputFromRow({ kind: "x", status: "granted" })).toBeNull();
    expect(inputFromRow({ kind: "vat", status: "?" })).toBeNull();
  });
});
