import { isAdminAreaPath, isInternalPath } from "@/lib/security/private-paths";

/** ¿La ruta pertenece al panel (/admin) o al listado interno (/interno)? Ver `pathVariants` (hotfix 0.12.1). */
export function isPanelPath(pathname: string): boolean {
  return isAdminAreaPath(pathname) || isInternalPath(pathname);
}
