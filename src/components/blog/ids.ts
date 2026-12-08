/** Identificadores de ancla de las secciones de un artículo: minúsculas, sin acentos, únicos y estables entre servidor y navegador. */
export function slugifyHeading(text: string): string {
  const s = text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return s || "section";
}

/** Un id por cada título, en orden; los repetidos llevan -2, -3… Los ids reservados (`faq`, `sources`) nunca se reutilizan. */
export function sectionIds(headings: string[], reserved: string[] = []): string[] {
  const used = new Set(reserved);
  return headings.map((h) => {
    const base = slugifyHeading(h);
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
    used.add(id);
    return id;
  });
}
