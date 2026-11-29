import { hubRoute } from "@/lib/content-route";

const r = hubRoute("marketplace");
export const metadata = r.metadata;
export default r.Page;
