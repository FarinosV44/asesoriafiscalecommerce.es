import zlib from "node:zlib";
/**
 * Ayuda de pruebas para PDF sintéticos (D8): `scanPdf` ancla la revisión en la xref, así que un PDF de prueba que quiera salir limpio
 * necesita una. `withXref` añade una tabla clásica (`xref`, `trailer`, `startxref`) con los objetos «N G obj» que encuentra al
 * principio de línea (salta lo que hay entre una cabecera y su `endobj`, así que no registra cabeceras escondidas en datos de flujos).
 */
export function withXref(input: Buffer | string, trailerExtra = ""): Buffer {
  const body = typeof input === "string" ? Buffer.from(input, "latin1") : input;
  const s = body.toString("latin1");
  const found = new Map<number, { off: number; gen: number }>();
  const re = /(^|[\r\n])(\d+) (\d+) obj/g;
  let pos = 0;
  for (;;) {
    re.lastIndex = pos;
    const m = re.exec(s);
    if (!m) break;
    const off = m.index + m[1]!.length;
    found.set(Number(m[2]), { off, gen: Number(m[3]) });
    const e = s.indexOf("endobj", off);
    pos = e < 0 ? off + m[0].length - m[1]!.length : e;
  }
  const size = Math.max(0, ...found.keys()) + 1;
  let table = `xref\n0 ${size}\n`;
  for (let i = 0; i < size; i++) {
    const f = found.get(i);
    table += f ? `${String(f.off).padStart(10, "0")} ${String(f.gen).padStart(5, "0")} n \n` : `0000000000 ${i === 0 ? "65535" : "00000"} f \n`;
  }
  const tail = `${table}trailer\n<< /Size ${size} /Root 1 0 R ${trailerExtra}>>\nstartxref\n${body.length}\n%%EOF\n`;
  return Buffer.concat([body, Buffer.from(tail, "latin1")]);
}

/** PDF mínimo válido (catálogo y UNA página, con xref): lo que las pruebas de subida necesitan como «un PDF bueno» (la reescritura, D-078, rechaza un PDF sin páginas). */
export function minimalPdf(): Buffer {
  return withXref("%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>\nendobj\n");
}

/**
 * PDF 1.5 con los objetos dados dentro de un flujo de objetos (ObjStm, número 10) y un flujo de referencias (número 11) sin filtro.
 * `objects` son pares [número, texto]; el primero ha de ser el catálogo (/Root). `flate` comprime el ObjStm.
 */
export function objStmPdf(objects: Array<[number, string]>, opts: { flate?: boolean; plain?: Array<[number, string]> } = {}): Buffer {
  let pairs = "";
  let bodies = "";
  for (const [n, text] of objects) {
    pairs += `${n} ${bodies.length} `;
    bodies += `${text}\n`;
  }
  const plainObjStm = Buffer.from(pairs + bodies, "latin1");
  const data = opts.flate ? zlib.deflateSync(plainObjStm) : plainObjStm;
  const parts: Buffer[] = [];
  let len = 0;
  const push = (b: Buffer | string) => {
    const x = typeof b === "string" ? Buffer.from(b, "latin1") : b;
    parts.push(x);
    len += x.length;
  };
  push("%PDF-1.7\n%\xe2\xe3\xcf\xd3\n");
  const off: Record<number, number> = {};
  for (const [n, text] of opts.plain ?? []) {
    off[n] = len;
    push(`${n} 0 obj\n${text}\nendobj\n`);
  }
  off[10] = len;
  push(`10 0 obj\n<< /Type /ObjStm /N ${objects.length} /First ${pairs.length}${opts.flate ? " /Filter /FlateDecode" : ""} /Length ${data.length} >>\nstream\n`);
  push(data);
  push("\nendstream\nendobj\n");
  const row = (t: number, a: number, b: number) => Buffer.from([t, (a >>> 24) & 255, (a >>> 16) & 255, (a >>> 8) & 255, a & 255, (b >>> 8) & 255, b & 255]);
  const rows: Buffer[] = [];
  off[11] = len;
  for (let i = 0; i <= 11; i++) {
    const idx = objects.findIndex(([n]) => n === i);
    if (idx >= 0) rows.push(row(2, 10, idx));
    else if (off[i] !== undefined) rows.push(row(1, off[i]!, 0));
    else rows.push(row(0, 0, i === 0 ? 65535 : 0));
  }
  const xr = Buffer.concat(rows);
  push(`11 0 obj\n<< /Type /XRef /Size 12 /W [1 4 2] /Root ${objects[0]![0]} 0 R /Length ${xr.length} >>\nstream\n`);
  push(xr);
  push(`\nendstream\nendobj\nstartxref\n${off[11]}\n%%EOF\n`);
  return Buffer.concat(parts);
}
