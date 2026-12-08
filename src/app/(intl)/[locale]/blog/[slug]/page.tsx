import { enBlogRoute as r } from "@/lib/en-blog-route";

/** Solo existe en inglés (D-098): los demás idiomas dan 404. */
export const dynamicParams = false;
export const generateStaticParams = r.generateStaticParams;
export const generateMetadata = r.generateMetadata;
export default r.Page;
