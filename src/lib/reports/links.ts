/** Direcciones de los informes (unidad REPORTS). La empresa va siempre en la URL (`entity`): la descarga no usa la cookie de empresa activa. */
export const REPORTS_PATH = "/app/informes/";
export const SHEET_PATH = "/app/informes/ficha/";

export function reportCsvHref(entityId: string, report: string, year?: number): string {
  const q = new URLSearchParams({ entity: entityId, report, ...(year ? { year: String(year) } : {}) });
  return `${REPORTS_PATH}csv/?${q.toString()}`;
}

export function sheetHref(year?: number): string {
  return year ? `${SHEET_PATH}?year=${year}` : SHEET_PATH;
}
