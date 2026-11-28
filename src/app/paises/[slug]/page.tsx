import { contentRoute } from "@/lib/content-route";

const r = contentRoute("pais");
export const dynamicParams = false;
export const generateStaticParams = r.generateStaticParams;
export const generateMetadata = r.generateMetadata;
export default r.Page;
