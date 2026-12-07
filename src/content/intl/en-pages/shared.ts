import { S } from "@/content/pages/review";

/** Fuentes inglesas: misma URL que la española, pero con la versión inglesa de EUR-Lex y de la ventanilla única cuando existe. */
const toEn = (url: string) => url.replace("/legal-content/ES/", "/legal-content/EN/").replace("index_es", "index_en");

/** `src(S.liva, "…")`: reutiliza la URL de la fuente española con una etiqueta inglesa. */
export const src = (s: { url: string }, label: string) => ({ label, url: toEn(s.url) });

export { S };
