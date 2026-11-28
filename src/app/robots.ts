import type { MetadataRoute } from "next";
import { isProduction, site } from "@/content/site";

export default function robots(): MetadataRoute.Robots {
  if (!isProduction) return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/interno/"] }],
    sitemap: `${site.url}/sitemap.xml`,
    host: site.url,
  };
}
