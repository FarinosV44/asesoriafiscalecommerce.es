import { describe, expect, it } from "vitest";
import { ImportError, streamCsv, type CsvInput } from "@/lib/import/stream-csv";

const enc = new TextEncoder();

async function collect(input: CsvInput, opts?: Parameters<typeof streamCsv>[1]): Promise<string[][]> {
  const out: string[][] = [];
  for await (const r of streamCsv(input, opts)) out.push(r);
  return out;
}

async function failure(input: CsvInput, opts?: Parameters<typeof streamCsv>[1]): Promise<ImportError> {
  try {
    await collect(input, opts);
  } catch (e) {
    if (e instanceof ImportError) return e;
    throw e;
  }
  throw new Error("expected ImportError");
}

/** Reparte los bytes en trozos de `size` para probar cortes en mitad de un carácter, de unas comillas o de un CRLF. */
function chunked(bytes: Uint8Array, size: number): ReadableStream<Uint8Array> {
  let i = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (i >= bytes.length) return controller.close();
      controller.enqueue(bytes.slice(i, i + size));
      i += size;
    },
  });
}

describe("streamCsv: formato", () => {
  it("lee comas, CRLF, comillas dobles escapadas y saltos dentro de comillas", async () => {
    const text = 'a,b,c\r\n1,"x, ""y"" z",3\r\n"line1\nline2",,\r\n';
    expect(await collect(text)).toEqual([
      ["a", "b", "c"],
      ["1", 'x, "y" z', "3"],
      ["line1\nline2", "", ""],
    ]);
  });

  it("detecta punto y coma, tabulador y coma por la cabecera, ignorando los separadores entre comillas", async () => {
    expect((await collect("a;b;c\n1;2;3\n"))[1]).toEqual(["1", "2", "3"]);
    expect((await collect("a\tb\tc\n1\t2\t3\n"))[1]).toEqual(["1", "2", "3"]);
    expect((await collect('"a;a;a",b,c\n1,2,3\n'))[0]).toEqual(["a;a;a", "b", "c"]);
  });

  it("respeta el separador fijado por quien llama", async () => {
    expect((await collect("a,b;c\n1,2;3\n", { delimiter: ";" }))[0]).toEqual(["a,b", "c"]);
  });

  it("quita el BOM de UTF-8 y lee UTF-16 con BOM", async () => {
    const withBom = new Uint8Array([0xef, 0xbb, 0xbf, ...enc.encode("a,b\n1,2\n")]);
    expect((await collect(withBom))[0]).toEqual(["a", "b"]);
    const u16 = new Uint8Array([0xff, 0xfe, ...new Uint8Array(new Uint16Array([...("a\tb\n1\t2\n")].map((c) => c.charCodeAt(0))).buffer)]);
    expect(await collect(u16)).toEqual([["a", "b"], ["1", "2"]]);
  });

  it("ignora líneas en blanco y admite última línea sin salto", async () => {
    expect(await collect("a,b\n\n1,2\n\n3,4")).toEqual([["a", "b"], ["1", "2"], ["3", "4"]]);
  });

  it("da el mismo resultado con cualquier tamaño de trozo, también partiendo CRLF, comillas y UTF-8", async () => {
    const text = 'n,t\r\n1,"café ""x"" €"\r\n2,"a\r\nb"\r\n3,z';
    const bytes = enc.encode(text);
    const expected = await collect(bytes);
    for (const size of [1, 2, 3, 5, 7, 64]) {
      expect(await collect(chunked(bytes, size))).toEqual(expected);
    }
    expect(expected[1][1]).toBe('café "x" €');
  });

  it("acepta iterables asíncronos de bytes y ArrayBuffer", async () => {
    async function* gen() {
      yield enc.encode("a,b\n1,");
      yield enc.encode("2\n");
    }
    expect(await collect(gen())).toEqual([["a", "b"], ["1", "2"]]);
    expect(await collect(enc.encode("a,b\n1,2").buffer as ArrayBuffer)).toEqual([["a", "b"], ["1", "2"]]);
  });
});

describe("streamCsv: límites mientras se lee", () => {
  it("por defecto 30 MB y 300.000 filas", async () => {
    const { STREAM_CSV_LIMITS } = await import("@/lib/import/stream-csv");
    expect(STREAM_CSV_LIMITS.maxBytes).toBe(30 * 1024 * 1024);
    expect(STREAM_CSV_LIMITS.maxRows).toBe(300_000);
  });

  it("corta por tamaño sin leer el resto del flujo", async () => {
    let pulled = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(c) {
        pulled += 1;
        c.enqueue(enc.encode("a,b\n1,2\n".repeat(50)));
      },
    });
    const e = await failure(stream, { maxBytes: 1000 });
    expect(e.code).toBe("file_too_large");
    expect(pulled).toBeLessThan(10);
  });

  it("corta por filas de datos (la cabecera no cuenta)", async () => {
    expect((await collect("a\n1\n2\n3\n", { maxRows: 3 })).length).toBe(4);
    expect((await failure("a\n1\n2\n3\n4\n", { maxRows: 3 })).code).toBe("too_many_rows");
  });

  it("corta por columnas, por celdas largas y por comillas sin cerrar", async () => {
    expect((await failure("a,b,c\n1,2,3\n", { maxColumns: 2 })).code).toBe("too_many_columns");
    expect((await failure("a\n" + "x".repeat(50) + "\n", { maxCell: 10 })).code).toBe("cell_too_long");
    // Comillas sin cerrar: la celda crece hasta el tope y se corta, la memoria no.
    expect((await failure('a,b\n1,"' + "x".repeat(5000), { maxCell: 100 })).code).toBe("cell_too_long");
    expect((await failure('a,b\n1,"abc')).code).toBe("unclosed_quotes");
  });

  it("corta por tiempo con reloj inyectado", async () => {
    let t = 0;
    const now = () => (t += 1000);
    const e = await failure("a\n" + "1\n".repeat(2000), { maxMillis: 1500, now });
    expect(e.code).toBe("timeout");
  });

  it("rechaza vacío, solo espacios y binario", async () => {
    expect((await failure("")).code).toBe("empty_file");
    expect((await failure("  \n \n")).code).toBe("empty_file");
    expect((await failure(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00, 0x01]))).code).toBe("not_text");
  });

  it("memoria acotada: 60.000 filas no se acumulan (el generador entrega y olvida)", async () => {
    const header = "a,b,c\n";
    const row = "1,2,3\n";
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(c) {
        if (sent >= 60_000) return c.close();
        c.enqueue(enc.encode(row.repeat(1000)));
        sent += 1000;
      },
      start(c) {
        c.enqueue(enc.encode(header));
      },
    });
    let n = 0;
    for await (const r of streamCsv(stream)) {
      if (r.length === 3) n += 1;
    }
    expect(n).toBe(60_001);
  });

  it("alimenta onBytes con cada trozo (para el sha-256 y el tamaño)", async () => {
    const seen: number[] = [];
    await collect(chunked(enc.encode("a,b\n1,2\n"), 3), { onBytes: (c) => seen.push(c.length) });
    expect(seen.reduce((a, b) => a + b, 0)).toBe(8);
  });

  it("lee 300.000 filas con el tope exacto y falla con una más", async () => {
    const make = (n: number): ReadableStream<Uint8Array> => {
      let sent = 0;
      return new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(enc.encode("a,b,c\n"));
        },
        pull(c) {
          if (sent >= n) return c.close();
          const k = Math.min(10_000, n - sent);
          c.enqueue(enc.encode("1,2,3\n".repeat(k)));
          sent += k;
        },
      });
    };
    let rows = 0;
    for await (const r of streamCsv(make(300_000))) if (r[0] === "1") rows += 1;
    expect(rows).toBe(300_000);
    expect((await failure(make(300_001))).code).toBe("too_many_rows");
  }, 30_000);
});

describe("streamCsv: entrada de un solo bloque (auditoría de seguridad)", () => {
  it("un bloque de 30 MB de «1\\n» falla con too_many_rows leyendo muy poco y sin disparar la memoria", async () => {
    const big = new Uint8Array(30 * 1024 * 1024).fill(0x0a);
    for (let i = 0; i < big.length; i += 2) big[i] = 0x31; // «1\n» repetido
    let seen = 0;
    const before = process.memoryUsage().heapUsed;
    const e = await failure(big, { onBytes: (c) => (seen += c.length) });
    const grown = process.memoryUsage().heapUsed - before;
    expect(e.code).toBe("too_many_rows");
    // 300.001 registros de 2 bytes: unos 600 KB, redondeados a porciones de 64 KB; nunca los 30 MB.
    expect(seen).toBeLessThan(1024 * 1024);
    expect(grown).toBeLessThan(150 * 1024 * 1024);
  }, 30_000);

  it("el mismo bloque entregado por un ReadableStream de un solo trozo también se trocea", async () => {
    const big = new Uint8Array(30 * 1024 * 1024).fill(0x0a);
    for (let i = 0; i < big.length; i += 2) big[i] = 0x31;
    let seen = 0;
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(big);
        c.close();
      },
    });
    const e = await failure(stream, { onBytes: (c) => (seen += c.length) });
    expect(e.code).toBe("too_many_rows");
    expect(seen).toBeLessThan(1024 * 1024);
  }, 30_000);

  it("toda porción que sale hacia onBytes mide como mucho 64 KB y el sha-256 no cambia", async () => {
    const { createHash } = await import("node:crypto");
    const { STREAM_SLICE_BYTES } = await import("@/lib/import/stream-csv");
    const bytes = enc.encode("a,b\n" + "12,34\n".repeat(60_000));
    const sizes: number[] = [];
    const h = createHash("sha256");
    await collect(bytes, {
      onBytes: (c) => {
        sizes.push(c.length);
        h.update(c);
      },
    });
    expect(Math.max(...sizes)).toBeLessThanOrEqual(STREAM_SLICE_BYTES);
    expect(sizes.length).toBeGreaterThan(5);
    expect(h.digest("hex")).toBe(createHash("sha256").update(bytes).digest("hex"));
  });

  it("los límites solo bajan: pasar valores mayores no abre nada", async () => {
    const text = "a\n" + "1\n".repeat(300_001);
    expect((await failure(text, { maxRows: 10_000_000 })).code).toBe("too_many_rows");
    expect((await failure("a\n" + "x".repeat(1001), { maxCell: 1_000_000 })).code).toBe("cell_too_long");
    expect((await failure("a,b\n1,2\n", { maxColumns: 1_000_000, maxBytes: 5 })).code).toBe("file_too_large");
  });
});

describe("streamCsv: plazo real y cancelación", () => {
  it("un flujo que se queda parado acaba en timeout (la lectura compite con un temporizador)", async () => {
    const stalled = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(enc.encode("a,b\n1,2\n"));
      },
      pull: () => new Promise<void>(() => undefined),
    });
    const t0 = Date.now();
    const e = await failure(stalled, { maxMillis: 80 });
    expect(e.code).toBe("timeout");
    expect(Date.now() - t0).toBeLessThan(3000);
  });

  it("un iterable que no responde también acaba en timeout", async () => {
    const stalled: AsyncIterable<Uint8Array> = {
      [Symbol.asyncIterator]: () => ({ next: () => new Promise<IteratorResult<Uint8Array>>(() => undefined) }),
    };
    expect((await failure(stalled, { maxMillis: 50 })).code).toBe("timeout");
  });

  it("un AbortSignal cancela la lectura con aborted", async () => {
    const ac = new AbortController();
    const stalled = new ReadableStream<Uint8Array>({ pull: () => new Promise<void>(() => undefined) });
    setTimeout(() => ac.abort(), 30);
    expect((await failure(stalled, { signal: ac.signal })).code).toBe("aborted");
    const done = new AbortController();
    done.abort();
    expect((await failure("a\n1\n", { signal: done.signal })).code).toBe("aborted");
  });

  it("el reloj se mira también con un chunk vacío o sin filas nuevas", async () => {
    let t = 0;
    const now = () => (t += 2000);
    async function* gen() {
      yield new Uint8Array(0);
      yield enc.encode("a\n");
    }
    expect((await failure(gen(), { maxMillis: 3000, now })).code).toBe("timeout");
  });
});

describe("streamCsv: cabecera y codificación", () => {
  it("una primera línea de 60.000 caracteres en trozos de un byte no se reescanea (tiempo lineal)", async () => {
    const line = enc.encode(Array.from({ length: 100 }, () => "h".repeat(599)).join(",") + "\n1\n");
    let i = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(c) {
        if (i >= line.length) return c.close();
        c.enqueue(line.slice(i, i + 1));
        i += 1;
      },
    });
    const t0 = Date.now();
    const rows = await collect(stream);
    expect(rows).toHaveLength(2);
    expect(Date.now() - t0).toBeLessThan(5000);
  }, 20_000);

  it("en un empate de separadores gana el tabulador, luego «;» y por último «,»", async () => {
    expect((await collect("a\tb;c,d\n1\t2;3,4\n"))[0]).toEqual(["a", "b;c,d"]);
    expect((await collect("a;b,c\n1;2,3\n"))[0]).toEqual(["a", "b,c"]);
    expect((await collect("a,b\n1,2\n"))[0]).toEqual(["a", "b"]);
  });

  it("la detección de comillas de la cabecera es la del analizador: una comilla en mitad de celda no abre campo", async () => {
    const rows = await collect('x"y,z;w;v\n1;2;3\n');
    expect(rows[0]).toEqual(['x"y,z', "w", "v"]);
    expect((await collect('"a;a";b;c\n1;2;3\n'))[0]).toEqual(["a;a", "b", "c"]);
  });

  it("un BOM de UTF-16 partido entre trozos se reconoce igual", async () => {
    const full = new Uint8Array([0xff, 0xfe, ...new Uint8Array(new Uint16Array([..."a\tb\n1\t2\n"].map((c) => c.charCodeAt(0))).buffer)]);
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(full.slice(0, 1));
        c.enqueue(full.slice(1, 2));
        c.enqueue(full.slice(2));
        c.close();
      },
    });
    expect(await collect(stream)).toEqual([["a", "b"], ["1", "2"]]);
  });
});

describe("límites no numéricos del llamante (auditoría N1)", () => {
  it("NaN no apaga el tope: se usa el máximo", async () => {
    const csv = enc.encode("a\n" + "1\n".repeat(5));
    expect(await collect(csv, { maxRows: NaN })).toHaveLength(6);
    expect((await failure(csv, { maxRows: 3 })).code).toBe("too_many_rows");
    const big = enc.encode("a\n" + "x".repeat(5_000) + "\n");
    expect((await failure(big, { maxCell: NaN })).code).toBe("cell_too_long");
    expect((await failure(big, { maxCell: Infinity })).code).toBe("cell_too_long");
  });
});
