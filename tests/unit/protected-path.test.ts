import { describe, expect, it } from "vitest";
import { isPanelPath } from "@/lib/protected-path";

describe("isPanelPath", () => {
  it.each([
    "/admin", "/admin/", "/admin/solicitudes/", "/interno/solicitudes/", "/interno",
    "/%61dmin/", "/%61dmin/solicitudes/", "/%69nterno/solicitudes/", "/%2561dmin/",
    "/ADMIN/", "/Admin/solicitudes/", "/%41DMIN/", "//admin/", "/\\admin/", "/admin%2Fsolicitudes/",
    "/admin.rsc", "/admin;x/",
  ])("protege %s", (p) => expect(isPanelPath(p)).toBe(true));

  it.each(["/", "/tarifas/", "/servicios/oss-ioss/", "/administracion-de-empresas/", "/blog/admin-de-tienda/", "/%E0%A4%A/"])(
    "no protege %s",
    (p) => expect(isPanelPath(p)).toBe(false),
  );
});
