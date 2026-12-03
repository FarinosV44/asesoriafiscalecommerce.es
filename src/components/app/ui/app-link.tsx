import Link from "next/link";
import type { ComponentProps } from "react";

/**
 * Enlace interno del área privada. Entre pantallas de /app (misma CSP estricta con nonce) navega del lado del cliente
 * con next/link, sin recargar el menú ni el diseño. Hacia el resto del sitio usa un `<a>` normal: son rutas con otra
 * CSP (otro nonce) y una navegación del lado del cliente hacia ellas se quedaría sin scripts o sin estilos.
 */
export function AppLink({ href, children, ...rest }: Omit<ComponentProps<"a">, "href"> & { href: string }) {
  if (href.startsWith("/app/") || href === "/app") {
    return (
      <Link href={href} {...rest}>
        {children}
      </Link>
    );
  }
  return (
    <a href={href} {...rest}>
      {children}
    </a>
  );
}
