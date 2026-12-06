import { useQuery } from "@tanstack/react-query";
import { api } from "./api";

export type Badge = { id: string; name: string; description: string; note: string; color: string; mediaId: string | null };
type BadgeMap = { badges: Badge[]; holders: Record<string, string[]> };

/**
 * خريطةُ الشارات وحامليها (القاعدة ٥٢٣) — مرّةً لكلّ دقيقة، يقرؤها كلُّ `NameTag` بمعرّف صاحبه.
 * الشاراتُ يمنحها المشرفُ لقلّة، فخريطةٌ واحدة أوفرُ من حقلٍ في كلّ بابٍ يُرجع شخصاً.
 * وخادمٌ قديمٌ بلا البابِ يردّ ٤٠٤ فلا تُرسم شارة.
 */
export function useBadgeMap() {
  return useQuery({
    queryKey: ["badges"],
    queryFn: () => api<BadgeMap>("/v1/site/badges"),
    staleTime: 60_000,
    retry: false,
  });
}

export function useBadgesOf(userId: string | null | undefined): Badge[] {
  const map = useBadgeMap();
  if (!userId || !map.data) return [];
  const ids = map.data.holders[userId] ?? [];
  return ids.flatMap((id) => map.data.badges.find((badge) => badge.id === id) ?? []);
}
