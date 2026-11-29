import { NextResponse, type NextRequest } from "next/server";

function authorized(req: NextRequest, user: string, pass: string): boolean {
  const [scheme, encoded] = (req.headers.get("authorization") ?? "").split(" ");
  if (scheme !== "Basic" || !encoded) return false;
  try {
    const [u, ...rest] = atob(encoded).split(":");
    return u === user && rest.join(":") === pass;
  } catch {
    return false;
  }
}

const challenge = (realm: string) =>
  new NextResponse("Autenticación requerida", {
    status: 401,
    headers: { "WWW-Authenticate": `Basic realm="${realm}"`, "X-Robots-Tag": "noindex, nofollow" },
  });

/**
 * - /interno/* y /admin/* (panel de superadmin, D-028): con ADMIN_USER / ADMIN_PASSWORD.
 * - Resto: si STAGING_USER y STAGING_PASSWORD existen (staging), todo el sitio pide contraseña.
 *   El envío de formularios (/api/leads) queda dentro de la protección del navegador ya autenticado.
 */
export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (pathname.startsWith("/interno") || pathname === "/admin" || pathname.startsWith("/admin/")) {
    const user = process.env.ADMIN_USER;
    const pass = process.env.ADMIN_PASSWORD;
    if (!user || !pass) return new NextResponse("Listado desactivado: falta ADMIN_USER / ADMIN_PASSWORD.", { status: 404 });
    if (!authorized(req, user, pass)) return challenge("ECC interno");
    const res = NextResponse.next();
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    res.headers.set("Cache-Control", "no-store");
    return res;
  }

  // Comprobación de despliegue: solo booleanos, sin datos ni secretos (src/app/api/health).
  if (pathname === "/api/health" || pathname === "/api/health/") return NextResponse.next();

  const sUser = process.env.STAGING_USER;
  const sPass = process.env.STAGING_PASSWORD;
  if (sUser && sPass && !authorized(req, sUser, sPass)) return challenge("ECC staging");

  // Agentes de IA: la misma URL en Markdown si lo piden con Accept: text/markdown (como en Mobility).
  const accept = req.headers.get("accept") ?? "";
  if (req.method === "GET" && /\btext\/markdown\b/.test(accept) && !pathname.startsWith("/api/") && !pathname.startsWith("/_next/") && !/\.[a-z0-9]+$/i.test(pathname)) {
    const url = req.nextUrl.clone();
    url.pathname = pathname === "/" ? "/api/md/index/" : `/api/md${pathname.endsWith("/") ? pathname : `${pathname}/`}`;
    return NextResponse.rewrite(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|brand/|og.png).*)"],
};
