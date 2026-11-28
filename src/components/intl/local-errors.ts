type E = { name: string; email: string; contact: string; privacy: string };

/** Traduce los campos con error que devuelve /api/leads a los textos del idioma del formulario. */
export function localErrors(fields: Record<string, string>, e: E): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of Object.keys(fields)) {
    if (k === "name") out.name = e.name;
    else if (k === "email" || k === "phone") out.email = e.contact;
    else if (k === "privacy") out.privacy = e.privacy;
  }
  return out;
}
