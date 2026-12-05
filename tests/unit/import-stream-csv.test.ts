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
