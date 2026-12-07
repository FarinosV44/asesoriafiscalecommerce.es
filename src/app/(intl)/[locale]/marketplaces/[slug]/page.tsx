import { enContentRoute } from "@/lib/en-content-route";

/** Solo existe en inglés (D-083): los demás idiomas dan 404. */
const r = enContentRoute("marketplace");
export const dynamicParams = false;
export const generateStaticParams = r.generateStaticParams;
export const generateMetadata = r.generateMetadata;
export default r.Page;
