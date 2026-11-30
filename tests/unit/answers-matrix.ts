import { establishments, markets, type EstablishmentCode, type MarketCode } from "@/content/catalog";
import type { Answers } from "@/rules/engine";

/** Matriz determinista de respuestas: producto cartesiano acotado de las variables que mueven las reglas. */
export function answerMatrix(): Answers[] {
  const out: Answers[] = [];
  const marketSets: MarketCode[][] = [["ES"], ["ES", "FR"], ["DE", "FR", "IT"], ["GB", "NL", "PL"], ["OTHER_EU", "NON_EU"], markets.map((m) => m.code)];
  const stockSets: MarketCode[][] = [[], ["ES"], ["ES", "DE"], ["GB", "OTHER_EU"], ["FR", "IT", "PL"]];
  const channelSets: string[][] = [[], ["shopify"], ["amazon_fba"], ["amazon_paneu", "etsy_ebay"], ["woocommerce", "tiktok", "miravia"]];
  const volumes: Answers["crossBorderB2C"][] = ["none", "lt10k", "gt10k", "unknown"];
  const productSets: Answers["products"][] = [["general"], ["digital"], ["electronics", "batteries"], ["textiles", "toys", "cosmetics"], ["food"]];
  const programs: Answers["amazonProgram"][] = [undefined, "local", "efn", "paneu", "multi"];
  let n = 0;
  for (const establishment of establishments.map((e) => e.code as EstablishmentCode)) {
    for (const m of marketSets) {
      for (const s of stockSets) {
        out.push({
          establishment,
          markets: m,
          stockMarkets: s,
          channels: channelSets[n % channelSets.length],
          crossBorderB2C: volumes[n % volumes.length],
          importsLowValue: n % 2 === 0,
          products: productSets[n % productSets.length],
          ownBrand: n % 3 === 0,
          manufacturerOutsideEU: n % 4 < 2,
          amazonProgram: programs[n % programs.length],
        });
        n++;
      }
    }
  }
  return out;
}

/** Matriz amplia (varios miles de combinaciones) para recorrer todas las variantes de texto de las reglas. */
export function wideMatrix(): Answers[] {
  const out: Answers[] = [];
  const marketSets: MarketCode[][] = [["ES"], ["ES", "DE"], ["DE", "FR", "IT", "NL", "PL", "BE"], ["GB", "OTHER_EU"], markets.map((m) => m.code)];
  const stockSets: MarketCode[][] = [[], ["ES"], ["ES", "DE", "GB"], ["OTHER_EU", "FR", "IT", "NL", "PL"]];
  const channelSets: string[][] = [[], ["shopify"], ["amazon_paneu", "amazon_fba"], ["etsy_ebay", "woocommerce"]];
  const productSets: Answers["products"][] = [["general"], ["digital"], ["electronics", "batteries", "textiles"], ["toys", "cosmetics", "food"]];
  const programs: Answers["amazonProgram"][] = [undefined, "local", "efn", "paneu", "multi"];
  let n = 0;
  for (const establishment of establishments.map((e) => e.code as EstablishmentCode))
    for (const m of marketSets)
      for (const s of stockSets)
        for (const channels of channelSets)
          for (const crossBorderB2C of ["none", "lt10k", "gt10k", "unknown"] as const)
            for (const importsLowValue of [false, true])
              for (const products of productSets) {
                n++;
                out.push({ establishment, markets: m, stockMarkets: s, channels, crossBorderB2C, importsLowValue, products, ownBrand: n % 2 === 0, manufacturerOutsideEU: n % 3 === 0, amazonProgram: programs[n % programs.length] });
              }
  return out;
}
