import { contentRoute } from "@/lib/content-route";

const r = contentRoute("marketplace");
export const dynamicParams = false;
export const generateStaticParams = r.generateStaticParams;
export const generateMetadata = r.generateMetadata;
export default r.Page;
