import type { MetadataRoute } from "next";
import { SITE_URL, hasSite } from "@athar/shared";

/**
 * ما يُفهرس من النطاق (القاعدة ٥٣٠): الموقعُ العامّ والمدونة. وتطبيقُ الويب `/app`
 * واللوحةُ والتذاكرُ والواجهاتُ وصفحةُ المشاركة `/u` (القاعدة ٨٧ب) خارجه.
 */
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/app", "/admin", "/tickets", "/api/", "/v1/", "/u/", "/beta", "/login"],
    },
    sitemap: hasSite() ? new URL("/sitemap.xml", SITE_URL).toString() : undefined,
  };
}
