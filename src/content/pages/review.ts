import type { ContentPage } from "../schema";

/** Borrador redactado en la Fase 1, pendiente de revisión por Praetoria Abogados. */
export function pending(jurisdiction: string, notes?: string): ContentPage["review"] {
  return {
    status: "pending",
    jurisdiction,
    author: "Redacción ECC (borrador técnico)",
    updatedAt: "2026-11-28",
    nextReview: "2027-02-28",
    notes,
  };
}

export const S = {
  ivaDirective: { label: "Directiva 2006/112/CE del IVA (EUR-Lex)", url: "https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:32006L0112" },
  ossPortal: { label: "Comisión Europea, ventanilla única OSS", url: "https://vat-one-stop-shop.ec.europa.eu/index_es" },
  aeatOss: { label: "Agencia Tributaria, regímenes especiales de ventanilla única", url: "https://sede.agenciatributaria.gob.es/Sede/iva/regimenes-especiales-ventanilla-unica.html" },
  liva: { label: "Ley 37/1992 del IVA (BOE)", url: "https://www.boe.es/buscar/act.php?id=BOE-A-1992-28740" },
  refundDirective: { label: "Directiva 2008/9/CE, devolución del IVA a no establecidos (EUR-Lex)", url: "https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:32008L0009" },
  gpsr: { label: "Reglamento (UE) 2023/988 de seguridad general de los productos (EUR-Lex)", url: "https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:32023R0988" },
  surveillance: { label: "Reglamento (UE) 2019/1020 de vigilancia del mercado (EUR-Lex)", url: "https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:32019R1020" },
  ppwr: { label: "Reglamento (UE) 2025/40 de envases y residuos de envases (EUR-Lex)", url: "https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:32025R0040" },
  rdEnvases: { label: "Real Decreto 1055/2022 de envases y residuos de envases (BOE)", url: "https://www.boe.es/buscar/act.php?id=BOE-A-2022-22690" },
  ley7: { label: "Ley 7/2022 de residuos y suelos contaminados (BOE)", url: "https://www.boe.es/buscar/act.php?id=BOE-A-2022-5809" },
  lucid: { label: "Zentrale Stelle Verpackungsregister (LUCID)", url: "https://www.verpackungsregister.org/" },
  ademe: { label: "ADEME, identificador único (IDU) de la REP", url: "https://www.ecologie.gouv.fr/politiques-publiques/responsabilite-elargie-producteurs-rep" },
  p2b: { label: "Reglamento (UE) 2019/1150 (P2B) sobre plataformas en línea (EUR-Lex)", url: "https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:32019R1150" },
  dsa: { label: "Reglamento (UE) 2022/2065 de Servicios Digitales (EUR-Lex)", url: "https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:32022R2065" },
  dac7: { label: "Directiva (UE) 2021/514 (DAC7) (EUR-Lex)", url: "https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:32021L0514" },
  lgt: { label: "Ley 58/2003 General Tributaria (BOE)", url: "https://www.boe.es/buscar/act.php?id=BOE-A-2003-23186" },
  lssi: { label: "Ley 34/2002 de servicios de la sociedad de la información (BOE)", url: "https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758" },
  trlgdcu: { label: "Real Decreto Legislativo 1/2007, Ley General de Consumidores (BOE)", url: "https://www.boe.es/buscar/act.php?id=BOE-A-2007-20555" },
  rgpd: { label: "Reglamento (UE) 2016/679 (RGPD) (EUR-Lex)", url: "https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:32016R0679" },
  bzst: { label: "Bundeszentralamt für Steuern (BZSt)", url: "https://www.bzst.de/" },
  impots: { label: "Direction générale des Finances publiques (impots.gouv.fr)", url: "https://www.impots.gouv.fr/international-professionnel" },
  agenzia: { label: "Agenzia delle Entrate", url: "https://www.agenziaentrate.gov.it/" },
  hmrc: { label: "GOV.UK, VAT for overseas sellers", url: "https://www.gov.uk/guidance/vat-overseas-businesses-selling-goods-into-the-uk" },
  belasting: { label: "Belastingdienst (Países Bajos)", url: "https://www.belastingdienst.nl/" },
  afvalfonds: { label: "Afvalfonds Verpakkingen (Países Bajos)", url: "https://afvalfondsverpakkingen.nl/" },
  amazonVat: { label: "Amazon Seller Central, obligaciones de IVA en Europa", url: "https://sellercentral-europe.amazon.com/" },
} as const;
