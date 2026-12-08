import { prisma } from "@/lib/db";

/** شريطُ التنبيه (القاعدة ٥٣٢) — من اللوحة كالخادم (`/v1/site/notices`)، نصف دقيقةٍ في الذاكرة. */
export type Banner = { text: string; bg: string; fg: string };

let cache: { at: number; value: Banner | null } | null = null;

export async function noticeBanner(): Promise<Banner | null> {
  if (cache && Date.now() - cache.at < 30_000) return cache.value;
  const rows = await prisma.siteText
    .findMany({ where: { key: { startsWith: "banner." } }, select: { key: true, value: true } })
    .catch(() => []);
  const v = (key: string) => rows.find((row) => row.key === key)?.value ?? "";
  const value = v("banner.on") === "1" && v("banner.text").trim()
    ? { text: v("banner.text"), bg: v("banner.bg") || "#F6B93B", fg: v("banner.fg") || "#0E1A24" }
    : null;
  cache = { at: Date.now(), value };
  return value;
}
