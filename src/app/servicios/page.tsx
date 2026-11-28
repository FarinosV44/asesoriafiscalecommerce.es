import { hubRoute } from "@/lib/content-route";

const r = hubRoute("servicio");
export const metadata = r.metadata;
export default r.Page;
