import zlib from "node:zlib";

/**
 * Generadores de PDF hostiles para la reescritura del servidor (D-078). Se ejecutan SIN pasar por la revisión de entrada (`scanPdf`),
 * porque lo que se prueba aquí es la reescritura: lo que sale tiene que estar limpio aunque la entrada no lo esté.
 */
const L = (s: string): Buffer => Buffer.from(s, "latin1");

/** PDF construido a mano con contenido activo a nivel de catálogo, de página, de formulario y de adjuntos (nombres codificados incluidos). */
export function buildHostile(opts: { encodedNames?: boolean } = {}): Buffer {
  const objs: string[] = [];
  const o = (n: number, body: string) => objs.push(`${n} 0 obj\n${body}\nendobj\n`);
  const stream = (n: number, dict: string, data: string) => objs.push(`${n} 0 obj\n<< ${dict} /Length ${data.length} >>\nstream\n${data}\nendstream\nendobj\n`);
  const js = opts.encodedNames ? "/Java#53cript" : "/JavaScript";
  const jsKey = opts.encodedNames ? "/J#53" : "/JS";
  o(1, `<< /Type /Catalog /Pages 2 0 R /OpenAction 6 0 R /AA << /WC 6 0 R >> /Names << /JavaScript << /Names [(a) 6 0 R] >> /EmbeddedFiles << /Names [(f.exe) 8 0 R] >> >> /AcroForm << /Fields [9 0 R] /XFA 10 0 R >> >>`);
  o(2, "<< /Type /Pages /Kids [3 0 R 12 0 R] /Count 2 /MediaBox [0 0 200 200] /Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> /XObject << /Fm1 17 0 R >> >> >>");
  o(3, "<< /Type /Page /Parent 2 0 R /Contents 4 0 R /Annots [5 0 R 9 0 R 13 0 R] /AA << /O 6 0 R >> /AF [8 0 R] /Metadata 14 0 R /B [15 0 R] /Thumb 14 0 R >>");
  stream(4, "", "BT /F1 12 Tf 10 100 Td (hello) Tj ET /Fm1 Do");
  o(5, "<< /Type /Annot /Subtype /Link /Rect [0 0 100 100] /A << /S /URI /URI (http://evil.example) >> >>");
  o(6, `<< /S ${js} ${jsKey} (app.alert\\(1\\)) >>`);
  o(8, "<< /Type /Filespec /F (f.exe) /EF << /F 11 0 R >> >>");
  o(9, "<< /Type /Annot /Subtype /Widget /FT /Btn /T (b) /Rect [0 0 10 10] /A << /S /Launch /F (cmd.exe) >> /AA << /E 6 0 R >> /P 3 0 R >>");
  stream(10, "", "<xdp>xfa</xdp>");
  stream(11, "/Type /EmbeddedFile", "MZ-payload");
  o(12, "<< /Type /Page /Parent 2 0 R /Contents 4 0 R /Annots [16 0 R] >>");
  o(13, "<< /Type /Annot /Subtype /Link /Rect [0 0 5 5] /Dest [12 0 R /Fit] >>");
  stream(14, "/Type /Metadata /Subtype /XML", "<x:xmpmeta/>");
  o(15, "<< /Type /Bead /P 12 0 R /T 15 0 R /N 15 0 R /V 15 0 R /R [0 0 1 1] >>");
  o(16, "<< /Type /Annot /Subtype /Widget /Rect [0 0 1 1] /AA << /E << /S /SubmitForm /F (http://x) >> >> >>");
  // Form XObject con /AF, /Ref, /OC y un Filespec: llega por /Resources, que sí se conserva.
  stream(17, "/Type /XObject /Subtype /Form /BBox [0 0 10 10] /F (/etc/passwd) /FFilter /FlateDecode /FDecodeParms << /Predictor 12 >> /AF [8 0 R] /Ref << /F 8 0 R /Page 1 >> /Metadata 14 0 R /PieceInfo << /X << /Private 6 0 R >> >> /OPI << /2.0 6 0 R >>", "0 0 5 5 re f");
  const body = "%PDF-1.7\n" + objs.join("") + "trailer\n<< /Root 1 0 R /Size 18 >>\nstartxref\n0\n%%EOF\n";
  return L(body);
}

/** Servidor de pruebas: PDF mínimo de N páginas (árbol plano). */
export function buildPages(n: number): Buffer {
  let kids = "";
  let objs = "";
  for (let i = 0; i < n; i++) {
    kids += `${3 + i} 0 R `;
    objs += `${3 + i} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 10 10] >>\nendobj\n`;
  }
  return L(`%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [${kids}] /Count ${n} >>\nendobj\n${objs}trailer\n<< /Root 1 0 R /Size ${n + 3} >>\nstartxref\n0\n%%EOF\n`);
}

/** Un archivo de ~N objetos pequeños (rendimiento). */
export function buildManyObjects(n: number): Buffer {
  let s = "%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 10 10] >>\nendobj\n";
  for (let i = 4; i < n + 4; i++) s += `${i} 0 obj\n<< /K [${i + 1} 0 R] /V (aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa) >>\nendobj\n`;
  return L(s + `trailer\n<< /Root 1 0 R /Size ${n + 4} >>\nstartxref\n0\n%%EOF\n`);
}

/** Árbol de páginas con MediaBox, Rotate y Resources HEREDADOS del nodo /Pages (la hoja no los lleva). */
export function buildInherited(): Buffer {
  return L(
    [
      "%PDF-1.7",
      "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj",
      "2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 /MediaBox [0 0 595 842] /Rotate 90 /Resources 6 0 R >>\nendobj",
      "3 0 obj\n<< /Type /Page /Parent 2 0 R /Contents 5 0 R >>\nendobj",
      "4 0 obj\n<< /Type /Page /Parent 2 0 R /Contents 5 0 R /MediaBox [0 0 300 400] /Rotate 0 >>\nendobj",
      "5 0 obj\n<< /Length 38 >>\nstream\nBT /F1 12 Tf 10 100 Td (inherited) Tj ET\nendstream\nendobj",
      "6 0 obj\n<< /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >>\nendobj",
      "trailer\n<< /Root 1 0 R /Size 7 >>\nstartxref\n0\n%%EOF\n",
    ].join("\n"),
  );
}

const SPACES_MIB = Buffer.alloc(1024 * 1024, 0x20);

/**
 * Flujo zlib que se infla a `mib` MiB de espacios con unos pocos KB: una cabecera, la parte inicial en un bloque y N bloques vaciados
 * (sync flush) de 1 MiB de espacios. El lector de pdf.js que usa la biblioteca no comprueba el Adler-32.
 */
export function zlibOfSpaces(head: Buffer, mib: number): Buffer {
  const first = zlib.deflateRawSync(head, { finishFlush: zlib.constants.Z_SYNC_FLUSH });
  const seg = zlib.deflateRawSync(SPACES_MIB, { finishFlush: zlib.constants.Z_SYNC_FLUSH });
  return Buffer.concat([Buffer.from([0x78, 0x9c]), first, ...Array.from({ length: mib }, () => seg), Buffer.from([0x03, 0x00, 0, 0, 0, 0])]);
}

const ent = (t: number, a: number, b: number): Buffer => Buffer.from([t, (a >>> 24) & 255, (a >>> 16) & 255, (a >>> 8) & 255, a & 255, (b >>> 8) & 255, b & 255]);

/**
 * Bomba de descompresión (port de mkbomb2.mjs): un PDF válido con flujo de referencias cuyo ÚNICO flujo de objetos se infla a `mib` MiB
 * y lleva el catálogo y el árbol de páginas, de modo que cualquier lector tiene que descomprimirlo.
 */
export function buildObjStmBomb(mib: number): Buffer {
  const o1 = "<< /Type /Catalog /Pages 2 0 R >>";
  const o2 = "<< /Type /Pages /Kids [] /Count 0 >>";
  const hdr = `1 0 2 ${o1.length + 1} `;
  const z = zlibOfSpaces(L(hdr + o1 + " " + o2 + " "), mib);
  let pdf = L("%PDF-1.5\n");
  const off3 = pdf.length;
  pdf = Buffer.concat([pdf, L(`3 0 obj\n<< /Type /ObjStm /N 2 /First ${hdr.length} /Filter /FlateDecode /Length ${z.length} >>\nstream\n`), z, L("\nendstream\nendobj\n")]);
  const off4 = pdf.length;
  const xr = Buffer.concat([ent(0, 0, 65535), ent(2, 3, 0), ent(2, 3, 1), ent(1, off3, 0), ent(1, off4, 0)]);
  return Buffer.concat([pdf, L(`4 0 obj\n<< /Type /XRef /Size 5 /W [1 4 2] /Root 1 0 R /Length ${xr.length} >>\nstream\n`), xr, L(`\nendstream\nendobj\nstartxref\n${off4}\n%%EOF\n`)]);
}

/** Variante con tabla clásica: el flujo de objetos bomba no lo referencia nadie, pero la biblioteca lo descomprime al cargar. */
export function buildClassicObjStmBomb(mib: number): Buffer {
  const z = zlibOfSpaces(L("1 0 "), mib);
  return Buffer.concat([
    L("%PDF-1.5\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n3 0 obj\n<< /Type /ObjStm /N 1 /First 4 /Filter /FlateDecode /Length " + z.length + " >>\nstream\n"),
    z,
    L("\nendstream\nendobj\ntrailer\n<< /Root 1 0 R /Size 4 >>\nstartxref\n0\n%%EOF\n"),
  ]);
}

/** Variante en la que la bomba es el propio flujo de referencias (el camino de `PDFXRefStreamParser`). */
export function buildXRefStreamBomb(mib: number): Buffer {
  const z = zlibOfSpaces(Buffer.concat([ent(0, 0, 65535), ent(1, 9, 0)]), mib);
  const head = L("%PDF-1.5\n");
  const body = L("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n");
  const off3 = head.length + body.length;
  return Buffer.concat([head, body, L(`3 0 obj\n<< /Type /XRef /Size 3 /W [1 4 2] /Root 1 0 R /Filter /FlateDecode /Length ${z.length} >>\nstream\n`), z, L(`\nendstream\nendobj\nstartxref\n${off3}\n%%EOF\n`)]);
}

/** PDF clásico a mano: `objs[i]` es el cuerpo del objeto i+1; el 1 es el catálogo. */
function assemble(objs: string[]): Buffer {
  let out = "%PDF-1.7\n";
  const offs: number[] = [];
  objs.forEach((body, i) => {
    offs.push(Buffer.byteLength(out, "latin1"));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefAt = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return L(out);
}

/**
 * Amplificación (H1 de la verificación de 5a2652c): un nodo /Pages con un /Resources DIRECTO y largo, y `pages` páginas vacías que lo
 * heredan. El copiador lo deduplica por identidad pero el escritor lo cuenta una vez por página (`pages` x `pad` bytes en un solo búfer).
 */
export function buildResourcesAmplification(pages: number, pad: number): Buffer {
  const kids = Array.from({ length: pages }, (_, i) => `${i + 3} 0 R`).join(" ");
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Count ${pages} /Kids [${kids}] /MediaBox [0 0 200 200] /Resources << /ProcSet [/PDF] /Pad (${"A".repeat(pad)}) >> >>`];
  for (let i = 0; i < pages; i++) objs.push("<< /Type /Page /Parent 2 0 R >>");
  return assemble(objs);
}

/**
 * Exponencial (L-a de la verificación de b846557): una cadena de nodos /Pages fuera del árbol, cada uno con un /Resources directo que
 * lleva dos diccionarios /Type /Page directos cuyo /Parent es el nodo siguiente, y un diccionario /Type /Page directo en el flujo de
 * contenido de la página real. El copiador los convierte en páginas y reparte los mismos contenedores directos entre ellas: el tamaño
 * que calcula el escritor crece como 2^niveles aunque el archivo mida unos KB.
 */
export function buildExpDag(levels: number, leafPad: number): Buffer {
  const node = (k: number) => 5 + k;
  const data = "q Q";
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R >>",
    `<< /X << /Type /Page /Parent ${node(0)} 0 R >> /Length ${data.length} >>
stream
${data}
endstream`,
  ];
  for (let k = 0; k < levels; k++) objs.push(`<< /Type /Pages /Count 0 /Kids [] /Resources << /K1 << /Type /Page /Parent ${node(k + 1)} 0 R >> /K2 << /Type /Page /Parent ${node(k + 1)} 0 R >> >> >>`);
  objs.push(`<< /Type /Pages /Count 0 /Kids [] /Resources << /Pad (${"A".repeat(leafPad)}) >> >>`);
  return assemble(objs);
}

/** Variante: UNA página con /Resources directo y largo, listada `times` veces en /Kids. */
export function buildDuplicateKids(times: number, pad: number): Buffer {
  const kids = Array.from({ length: times }, () => "3 0 R").join(" ");
  return assemble(["<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Count ${times} /Kids [${kids}] >>`, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Resources << /Pad (${"A".repeat(pad)}) >> >>`]);
}
