import { contentRoute } from "@/lib/content-route";

const r = contentRoute("solucion");
export const dynamicParams = false;
export const generateStaticParams = r.generateStaticParams;
export const generateMetadata = r.generateMetadata;
export default r.Page;
