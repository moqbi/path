import type { MetadataRoute } from "next";
import { SITE_URL, hasSite } from "@athar/shared";
import { prisma } from "@/lib/db";

/* يُقرأ لكلّ طلب: مقالٌ نُشر من اللوحة يدخل الخريطةَ بلا بناء (القاعدة ١١٠). */
export const dynamic = "force-dynamic";

const PAGES: { path: string; priority: number; freq: "weekly" | "monthly" | "yearly" }[] = [
  { path: "/", priority: 1, freq: "weekly" },
  { path: "/blog", priority: 0.8, freq: "weekly" },
  { path: "/about", priority: 0.6, freq: "monthly" },
  { path: "/contact", priority: 0.5, freq: "yearly" },
  { path: "/careers", priority: 0.4, freq: "monthly" },
  { path: "/privacy", priority: 0.3, freq: "monthly" },
  { path: "/terms", priority: 0.3, freq: "monthly" },
  { path: "/expression", priority: 0.3, freq: "yearly" },
  { path: "/delete-account", priority: 0.2, freq: "yearly" },
];

/** خريطةُ الموقع لقوقل: الصفحاتُ العامّة ثمّ كلُّ مقالٍ منشور بتاريخ تعديله. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = hasSite() ? SITE_URL.replace(/\/$/, "") : "";
  const posts = await prisma.blogPost
    .findMany({ where: { published: true }, select: { slug: true, updatedAt: true }, orderBy: { publishedAt: "desc" } })
    .catch(() => []);
  return [
    ...PAGES.map((page) => ({ url: base + page.path, changeFrequency: page.freq, priority: page.priority })),
    ...posts.map((post) => ({
      url: `${base}/blog/${encodeURIComponent(post.slug)}`,
      lastModified: post.updatedAt,
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
  ];
}
