import { describe, expect, it } from "vitest";
import { accountAvatarUrl } from "@/components/app/avatar";

describe("accountAvatarUrl", () => {
  it("acepta la foto de Google (avatar_url o picture) en un subdominio de googleusercontent.com", () => {
    expect(accountAvatarUrl({ avatar_url: "https://lh3.googleusercontent.com/a/abc=s96-c" })).toBe("https://lh3.googleusercontent.com/a/abc=s96-c");
    expect(accountAvatarUrl({ picture: "https://lh4.googleusercontent.com/x" })).toBe("https://lh4.googleusercontent.com/x");
  });
  it("rechaza lo demás: http, otros orígenes, parecidos, credenciales, puerto, esquemas raros y valores que no son texto", () => {
    for (const bad of [
      "http://lh3.googleusercontent.com/a",
      "https://evil.example/a.png",
      "https://googleusercontent.com.evil.example/a",
      "https://evilgoogleusercontent.com/a",
      "https://user:pw@lh3.googleusercontent.com/a",
      "https://lh3.googleusercontent.com:8443/a",
      "javascript:alert(1)",
      "data:image/svg+xml;base64,AAAA",
      "no es una url",
      "",
    ]) expect(accountAvatarUrl({ avatar_url: bad }), bad).toBeNull();
    expect(accountAvatarUrl({ avatar_url: 42 })).toBeNull();
    expect(accountAvatarUrl(null)).toBeNull();
    expect(accountAvatarUrl({})).toBeNull();
  });
  it("si avatar_url no vale, prueba picture", () => {
    expect(accountAvatarUrl({ avatar_url: "https://evil.example/a", picture: "https://lh3.googleusercontent.com/ok" })).toBe("https://lh3.googleusercontent.com/ok");
  });
});
