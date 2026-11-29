import { hubRoute } from "@/lib/content-route";

const r = hubRoute("pais");
export const metadata = r.metadata;
export default r.Page;
