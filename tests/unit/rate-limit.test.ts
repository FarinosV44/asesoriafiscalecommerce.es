import { describe, expect, it } from "vitest";
import { clientIp, isPublicClientKey, limitIp } from "@/lib/client-ip";
import { allow, MAX_KEYS, rateLimitSize } from "@/lib/leads/rate-limit";

describe("limitador", () => {
  it("ventana fija: cuenta hasta el máximo y se reinicia al acabar la ventana", () => {
    const t0 = 5_000_000;
    expect([1, 2, 3].map(() => allow("t:fixed", 2, 1000, t0))).toEqual([true, true, false]);
    expect(allow("t:fixed", 2, 1000, t0 + 999)).toBe(false);
    expect(allow("t:fixed", 2, 1000, t0 + 1000)).toBe(true);
  });
  it("con 60.000 claves vivas el mapa no pasa del tope y allow() cuesta menos de 0,1 ms", () => {
    const t0 = 10_000_000;
    for (let i = 0; i < 60_000; i++) allow(`flood:${i}`, 5, 3_600_000, t0 + i);
    expect(rateLimitSize()).toBeLessThanOrEqual(MAX_KEYS);
    expect(MAX_KEYS).toBeLessThanOrEqual(50_000);
    const n = 2000;
    const start = performance.now();
    for (let i = 0; i < n; i++) allow(`flood:probe${i}`, 5, 3_600_000, t0 + 60_000 + i);
    const per = (performance.now() - start) / n;
    expect(per).toBeLessThan(0.1);
    expect(rateLimitSize()).toBeLessThanOrEqual(MAX_KEYS);
  });
  it("desaloja las claves más antiguas y conserva las recientes", () => {
    const t0 = 20_000_000;
    allow("evict:first", 1, 3_600_000, t0);
    for (let i = 0; i < MAX_KEYS + 10; i++) allow(`evict:k${i}`, 5, 3_600_000, t0 + 1 + i);
    // La más antigua ya no cuenta: vuelve a tener cupo. La reciente sigue contada.
    expect(allow("evict:first", 1, 3_600_000, t0 + MAX_KEYS + 100)).toBe(true);
    expect([1, 2, 3, 4, 5, 6].map(() => allow(`evict:k${MAX_KEYS + 9}`, 5, 3_600_000, t0 + MAX_KEYS + 100)).filter(Boolean).length).toBe(4);
  });
  it("barre las caducadas como mucho una vez por minuto", () => {
    const t0 = 30_000_000;
    for (let i = 0; i < 100; i++) allow(`sw:${i}`, 1, 1000, t0);
    const before = rateLimitSize();
    allow("sw:trigger", 1, 1000, t0 + 5000); // <1 min desde el último barrido: no barre
    expect(rateLimitSize()).toBeGreaterThanOrEqual(before);
    allow("sw:trigger2", 1, 1000, t0 + 5000 + 61_000); // pasado el minuto: barre
    expect(rateLimitSize()).toBeLessThan(before);
  });
});

const h = (xff?: string, real?: string) => new Headers({ ...(xff ? { "x-forwarded-for": xff } : {}), ...(real ? { "x-real-ip": real } : {}) });

describe("clientIp", () => {
  it("toma la entrada que añadió el proxy de confianza (la más a la derecha), no las que envía el cliente", () => {
    expect(clientIp(h("6.6.6.6, 1.2.3.4"))).toBe("1.2.3.4");
    expect(clientIp(h("1.1.1.1, 2.2.2.2, 3.3.3.3"))).toBe("3.3.3.3");
    expect(clientIp(h("1.1.1.1, 2.2.2.2, 3.3.3.3"), { TRUSTED_PROXY_HOPS: "2" })).toBe("2.2.2.2");
  });
  it("sin proxy de confianza (0 saltos) usa X-Real-IP e ignora X-Forwarded-For", () => {
    expect(clientIp(h("6.6.6.6", "9.9.9.9"), { TRUSTED_PROXY_HOPS: "0" })).toBe("9.9.9.9");
    expect(clientIp(h("6.6.6.6"), { TRUSTED_PROXY_HOPS: "0" })).toBe("local");
  });
  it("usa X-Real-IP si no hay X-Forwarded-For y devuelve «local» sin cabeceras", () => {
    expect(clientIp(h(undefined, "8.8.8.8"))).toBe("8.8.8.8");
    expect(clientIp(h())).toBe("local");
  });
  it("valida con net.isIP: texto arbitrario, largos o con puerto no crean claves nuevas", () => {
    expect(clientIp(h("1.2.3.4, <script>alert(1)</script>"))).toBe("unknown");
    expect(clientIp(h("x".repeat(5000)))).toBe("unknown");
    expect(clientIp(h("1.2.3.4:5678"))).toBe("1.2.3.4");
    expect(clientIp(h("999.1.1.1"))).toBe("unknown");
  });
  it("agrupa IPv6 por /64 y normaliza IPv4 mapeada", () => {
    expect(clientIp(h("2001:db8:1:2:aaaa:bbbb:cccc:dddd"))).toBe(clientIp(h("2001:DB8:1:2::1")));
    expect(clientIp(h("2001:db8:1:2::1"))).not.toBe(clientIp(h("2001:db8:1:3::1")));
    expect(clientIp(h("::ffff:1.2.3.4"))).toBe("1.2.3.4");
  });
  it("cabeceras falsas delante no cambian la clave de la IP real", () => {
    const keys = new Set(Array.from({ length: 50 }, (_, i) => clientIp(h(`10.0.${i}.1, 203.0.113.7`))));
    expect([...keys]).toEqual(["203.0.113.7"]);
  });
  it("si XFF trae una sola entrada privada y X-Real-IP es pública, usa X-Real-IP; con varias entradas no", () => {
    expect(clientIp(h("10.1.1.1", "203.0.113.5"))).toBe("203.0.113.5");
    expect(clientIp(h("127.0.0.1", "203.0.113.5"))).toBe("203.0.113.5");
    expect(clientIp(h("10.1.1.1", "10.2.2.2"))).toBe("10.1.1.1");
    expect(clientIp(h("6.6.6.6, 10.1.1.1", "203.0.113.5"))).toBe("10.1.1.1"); // X-Real-IP puede escribirla el cliente
  });
  it("TRUSTED_PROXY_HOPS solo acepta un dígito de 0 a 5; cualquier otra cosa vale 1", () => {
    const x = h("1.1.1.1, 2.2.2.2, 3.3.3.3");
    for (const bad of ["", "abc", "-1", "6", "10", "2.5", " 2", "1e1", "0x2"]) expect(clientIp(x, { TRUSTED_PROXY_HOPS: bad }), bad).toBe("3.3.3.3");
    expect(clientIp(x, { TRUSTED_PROXY_HOPS: "3" })).toBe("1.1.1.1");
  });
});

describe("isPublicClientKey y limitIp (a prueba de fallos)", () => {
  it("reconoce como no identificables loopback, privadas, CGNAT, ULA, link-local, «unknown» y «local»", () => {
    for (const k of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.1", "192.168.0.1", "100.64.0.1", "100.127.1.1", "169.254.1.1", "0.0.0.0", "unknown", "local"]) expect(isPublicClientKey(k), k).toBe(false);
    for (const raw of ["::1", "fd12:3456::1", "fe80::1", "::"]) expect(isPublicClientKey(clientIp(h(raw))), raw).toBe(false);
    for (const k of ["203.0.113.1", "8.8.8.8", "172.32.0.1", "100.128.0.1", "172.15.0.1"]) expect(isPublicClientKey(k), k).toBe(true);
    expect(isPublicClientKey(clientIp(h("2001:db8:1:2::1")))).toBe(true);
  });
  it("limitIp devuelve la IP pública o null, y avisa sin la IP como mucho una vez por minuto", () => {
    const warns: string[] = [];
    const orig = console.warn;
    console.warn = (...a: unknown[]) => void warns.push(a.join(" "));
    try {
      const t = 1_000_000_000;
      expect(limitIp(h("203.0.113.4"), {}, t)).toBe("203.0.113.4");
      expect(limitIp(h("10.9.9.9"), {}, t)).toBeNull();
      expect(limitIp(h("10.9.9.8"), {}, t + 1000)).toBeNull();
      expect(warns).toHaveLength(1);
      expect(warns[0]).not.toMatch(/10\.9\.9/);
      expect(limitIp(h(), {}, t + 61_000)).toBeNull();
      expect(warns).toHaveLength(2);
    } finally {
      console.warn = orig;
    }
  });
});
