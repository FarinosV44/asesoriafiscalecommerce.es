import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PlatformLang } from "@/lib/platform-lang";
import { PRODUCT_CATEGORY_CODES } from "@/lib/app/product-input";
import { emptyAnswers, evaluateProduct } from "@/rules/engine";
import { localiseFinding } from "@/rules/i18n";
import { registrationStatusLabel, type RegistrationStatus } from "@/rules/registrations";
import { countryLabel } from "@/rules/countries";
import { getProductChecklists, type ProductChecklistEntry, type ProductsRepo } from "./service";
import { supabaseProductsRepo } from "./supabase-repo";

/**
 * Lectura de `/app/productos/` (unidad GPSR, interfaz), siempre con el cliente de sesión de la persona (la RLS es la autorización;
 * nunca la clave de servicio). Solo se llama con el derecho `productos` del plan ya comprobado (la página lo hace antes). Una lectura
 * que falla NO equivale a «sin productos»: se propaga a `error.tsx`, porque pintar una lista vacía con datos que no se han podido leer
 * sería decir algo falso.
 */
export interface FindingText {
  title: string;
  detail: string;
}

export interface ProductsView {
  entries: ProductChecklistEntry[];
  /** Texto de cada hallazgo relacionado (`relatedFindings` de la lista), en el idioma de la persona. */
  findings: Record<string, FindingText>;
}

/**
 * Los textos de los hallazgos relacionados salen del motor de reglas (`evaluateProduct`), el mismo que usa la lista: se evalúa con todos
 * los tipos, marca propia y fabricante fuera de la UE para tener el texto de cada id sin duplicar ninguna regla.
 */
export function findingTexts(lang: PlatformLang): Record<string, FindingText> {
  const all = evaluateProduct({ ...emptyAnswers, markets: ["OTHER_EU"], products: [...PRODUCT_CATEGORY_CODES], ownBrand: true, manufacturerOutsideEU: true });
  const out: Record<string, FindingText> = {};
  for (const f of all) {
    const l = localiseFinding(f, lang);
    out[f.id] = { title: l.title, detail: l.detail };
  }
  return out;
}

export async function loadProductsView(opts: { supabase: SupabaseClient; entityId: string; lang: PlatformLang }): Promise<ProductsView> {
  const repo = supabaseProductsRepo(opts.supabase);
  const r = await getProductChecklists({ repo }, { entityId: opts.entityId, lang: opts.lang });
  if (!r.ok) throw new Error("products_unavailable");
  return { entries: r.data, findings: findingTexts(opts.lang) };
}

/** Una sola ficha con su lista (pantalla de edición). `null` si no existe o no se ve. */
export async function loadProduct(opts: { supabase: SupabaseClient; entityId: string; productId: string; lang: PlatformLang }): Promise<ProductChecklistEntry | null> {
  const repo = supabaseProductsRepo(opts.supabase);
  const r = await getProductChecklists({ repo }, { entityId: opts.entityId, productId: opts.productId, lang: opts.lang });
  if (!r.ok) {
    if (r.error === "not_found") return null;
    throw new Error("products_unavailable");
  }
  return r.data[0] ?? null;
}

export interface RpOption {
  value: string;
  label: string;
}

/** Registros «persona responsable (GPSR)» de la empresa para enlazar: país y estado en el idioma de la persona. */
export async function loadRpOptions(opts: { repo: ProductsRepo; lang: PlatformLang }, entityId: string): Promise<RpOption[]> {
  const rows = await opts.repo.listRpRegistrations(entityId);
  return rows.map((r) => ({ value: r.id, label: `${countryLabel(r.country, opts.lang)} · ${registrationStatusLabel[opts.lang][r.status as RegistrationStatus]}` }));
}

export const productsRepoFor = (supabase: SupabaseClient): ProductsRepo => supabaseProductsRepo(supabase);
