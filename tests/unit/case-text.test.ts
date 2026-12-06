import { describe, expect, it } from "vitest";
import { CASE_BODY_MAX, CASE_TITLE_MAX, cleanCaseText, cleanCaseTitle } from "@/lib/app/case-text";

describe("cleanCaseText: texto de solicitudes y mensajes (§2.12.1)", () => {
  it("recorta, normaliza los saltos de línea y conserva tabulaciones y saltos", () => {
    expect(cleanCaseText("  hola\r\nmundo\r\n\tfin  ")).toEqual({ ok: true, value: "hola\nmundo\n\tfin" });
    expect(cleanCaseText("a\rb")).toEqual({ ok: true, value: "a\nb" });
  });

  it("rechaza vacío, solo espacios y lo que no es texto", () => {
    for (const v of ["", "   ", "\n\t \n", undefined, null, 5, {}, ["a"]]) expect(cleanCaseText(v), String(v)).toEqual({ ok: false, reason: "empty" });
  });

  it("cuenta caracteres (puntos de código), no unidades UTF-16, y acepta justo el tope", () => {
    expect(cleanCaseText("a".repeat(CASE_BODY_MAX))).toMatchObject({ ok: true });
    expect(cleanCaseText("a".repeat(CASE_BODY_MAX + 1))).toEqual({ ok: false, reason: "too_long" });
    expect(cleanCaseText("😀".repeat(CASE_BODY_MAX))).toMatchObject({ ok: true });
    expect(cleanCaseText("😀".repeat(CASE_BODY_MAX + 1))).toEqual({ ok: false, reason: "too_long" });
    // Los espacios de los extremos ya se han recortado: no gastan tope.
    expect(cleanCaseText(`a${" ".repeat(CASE_BODY_MAX)}`)).toEqual({ ok: true, value: "a" });
    // Los intermedios sí cuentan.
    expect(cleanCaseText(`a${" ".repeat(CASE_BODY_MAX)}b`)).toEqual({ ok: false, reason: "too_long" });
  });

  it("rechaza caracteres de control, de dirección de texto y separadores raros", () => {
    const bad = ["\u0000", "\u0001", "\u0008", "\u000b", "\u000c", "\u001b", "\u007f", "\u0085", "\u009f", "‎", "‏", "؜", " ", " ", "‪", "‮", "⁦", "⁩", "﻿"];
    for (const ch of bad) expect(cleanCaseText(`hola${ch}mundo`), JSON.stringify(ch)).toEqual({ ok: false, reason: "chars" });
  });

  it("rechaza sustitutos sueltos (el JSON los manda y la base los rechaza con un error de datos)", () => {
    expect(cleanCaseText("a\ud800b")).toEqual({ ok: false, reason: "chars" });
    expect(cleanCaseText("a\udc00b")).toEqual({ ok: false, reason: "chars" });
    expect(cleanCaseText("par 😀 completo")).toMatchObject({ ok: true });
  });

  it("acepta texto normal con acentos, ñ, símbolos, CJK y emoji", () => {
    for (const v of ["Quiero darme de alta en el OSS; ¿cuánto tarda? 100 % seguro", "注文のVAT登録", "Ünïcödé € £ ¥ 🙂"]) expect(cleanCaseText(v)).toMatchObject({ ok: true });
  });

  it("el máximo propio puede ser menor", () => {
    expect(cleanCaseText("abcd", 3)).toEqual({ ok: false, reason: "too_long" });
    expect(cleanCaseText("abc", 3)).toMatchObject({ ok: true });
  });
});

describe("cleanCaseTitle", () => {
  it("una sola línea, sin saltos ni tabulaciones", () => {
    expect(cleanCaseTitle("  Alta en OSS  ")).toEqual({ ok: true, value: "Alta en OSS" });
    expect(cleanCaseTitle("Alta\nOSS")).toEqual({ ok: false, reason: "chars" });
    expect(cleanCaseTitle("Alta\tOSS")).toEqual({ ok: false, reason: "chars" });
    expect(cleanCaseTitle("a".repeat(CASE_TITLE_MAX + 1))).toEqual({ ok: false, reason: "too_long" });
    expect(cleanCaseTitle("a".repeat(CASE_TITLE_MAX))).toMatchObject({ ok: true });
  });
});
