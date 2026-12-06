/**
 * Lógica pura del selector premium (sin React ni DOM), aparte del componente para poder probarla: orden de búsqueda, opción
 * activa inicial y paso con flechas. Una opción deshabilitada se ve pero nunca queda activa ni se elige.
 */
export interface SelectOptionLike {
  label: string;
  value: string;
  disabled?: boolean;
}

/** Sin tildes ni mayúsculas, para buscar y escribir sin fijarse en ellas. */
export const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Opciones cuya etiqueta contiene la búsqueda (sin tildes ni mayúsculas); sin búsqueda, todas. */
export function filterOptions<T extends SelectOptionLike>(options: readonly T[], query: string): readonly T[] {
  const q = fold(query.trim());
  return q ? options.filter((o) => fold(o.label).includes(q)) : options;
}

/** Siguiente opción elegible desde `from` en esa dirección (las deshabilitadas se saltan); si no hay, `from`. */
export function stepFrom(list: readonly SelectOptionLike[], from: number, dir: 1 | -1): number {
  for (let i = from + dir; i >= 0 && i < list.length; i += dir) if (!list[i].disabled) return i;
  return from;
}

/** Primera opción elegible de la lista; 0 si no hay ninguna (la lista vacía o toda deshabilitada no tiene activa real). */
export function firstEnabled(list: readonly SelectOptionLike[]): number {
  const i = list.findIndex((o) => !o.disabled);
  return i < 0 ? 0 : i;
}

/** Última opción elegible de la lista; 0 si no hay ninguna. */
export function lastEnabled(list: readonly SelectOptionLike[]): number {
  for (let i = list.length - 1; i >= 0; i--) if (!list[i].disabled) return i;
  return 0;
}

/** Opción activa al abrir: la elegida si se puede elegir; si no (o si no hay elegida), la primera elegible. */
export function initialActive(list: readonly SelectOptionLike[], value: string): number {
  const i = list.findIndex((o) => o.value === value);
  return i >= 0 && !list[i].disabled ? i : firstEnabled(list);
}

/** Primera opción elegible cuya etiqueta empieza por lo escrito; -1 si ninguna. */
export function typeAheadIndex(list: readonly SelectOptionLike[], text: string): number {
  return list.findIndex((o) => !o.disabled && fold(o.label).startsWith(text));
}

/** Sustituye `{n}` por la cantidad (aviso de resultados para lectores de pantalla). */
export const resultsText = (template: string, n: number) => template.replace("{n}", String(n));
