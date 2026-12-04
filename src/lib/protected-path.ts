/**
 * ¿La ruta pertenece al panel (/admin) o al listado interno (/interno)?
 *
 * Next enruta también la ruta decodificada, así que una comprobación solo sobre el pathname en bruto deja pasar
 * variantes como /%61dmin/ o /%69nterno/ sin contraseña. Se comprueban todas las formas razonables (en bruto,
 * decodificada hasta tres veces, en minúsculas, con barras invertidas y barras repetidas normalizadas): si
 * cualquiera cae en el panel, se protege. Falla cerrado: ante la duda, se pide contraseña.
 */
export function isPanelPath(pathname: string): boolean {
  const variants = new Set<string>();
  let current = pathname;
  for (let i = 0; i < 4; i++) {
    variants.add(current);
    let next: string;
    try {
      next = decodeURIComponent(current);
    } catch {
      break;
    }
    if (next === current) break;
    current = next;
  }
  for (const v of [...variants]) {
    const n = v.replace(/\\/g, "/").replace(/\/{2,}/g, "/").toLowerCase();
    variants.add(n);
  }
  return [...variants].some((p) => {
    const lower = p.toLowerCase();
    return lower.startsWith("/interno") || lower === "/admin" || lower.startsWith("/admin/") || lower.startsWith("/admin;") || lower.startsWith("/admin.");
  });
}
