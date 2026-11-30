import { describe, expect, it } from "vitest";
import { fitWordsStyle, longestWord } from "@/lib/fit-words";

describe("fit-words", () => {
  it("cuenta la palabra más larga y trata guiones y barras como cortes", () => {
    expect(longestWord("Umsatzsteuerregistrierung in Spanien")).toBe(25);
    expect(longestWord("EPR-Bevollmächtigter in Spanien")).toBe(16);
    expect(longestWord("Amazon/Shopify")).toBe(7);
    expect(longestWord("")).toBe(0);
  });

  it("solo ajusta títulos con palabras de más de 12 letras", () => {
    expect(fitWordsStyle("Asesoría fiscal para ecommerce")).toBeUndefined();
    expect(fitWordsStyle("Verpackungsregistrierung in Spanien")).toEqual({ "--longest": 24 });
  });
});
