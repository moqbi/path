import { Pressable, View } from "react-native";
import { Text } from "./type";
import { LITE_TAG, SUPPORTER_TAG } from "@athar/shared";
import { MediaImage } from "./media-image";
import { openBadge } from "./badge-sheet";
import { useBadgesOf } from "../lib/badges";

export type Tag = { name: string; bg: string; fg: string } | null | undefined;

/**
 * الوسم — نسخةُ `NameTag` في الويب.
 *
 * ما يُعرض بجانب الاسم: وسمٌ يمنحه المشرف أو «داعم» للمشترك (`SUPPORTER_TAG`)، ثمّ **الشاراتُ**
 * متجاورةً (القاعدة ٥٢٣) والضغطُ على إحداها يفتح نافذتَها. ومكانٌ واحد يرسمه في كل شاشة، فلا يختلف
 * شكله بين الخط الزمني والتعليقات والأصدقاء (القاعدة ١٦).
 *
 * **ولا شارةَ توثيقٍ لمشترك آثار+** — **بقرار المالك**، ونقضاً للقاعدة ٢٠٤: الشاراتُ صارت تُمنح.
 */
export function NameTag({
  isPlus,
  isLite,
  tag,
  size = 11,
  userId,
}: {
  isPlus?: boolean;
  /** «آثار لايت» (القاعدة ٥٨٣): وسمٌ فضّيّ «لايت» — وآثار+ فوقه. */
  isLite?: boolean;
  tag?: Tag;
  size?: number;
  /** صاحبُ الاسم — لشاراته (القاعدة ٥٢٣). */
  userId?: string | null;
}) {
  const badges = useBadgesOf(userId);
  const pill = tag ?? (isPlus ? SUPPORTER_TAG : isLite ? LITE_TAG : null);
  if (!pill && badges.length === 0) return null;
  // الشارةُ أكبر من سطر الاسم قليلاً: رسمٌ بهوامشَ شفّافة يظهر أصغرَ من لوحته (القاعدة ٥٢٣).
  const side = Math.min(30, Math.max(20, Math.round(size * 2.1)));

  return (
    <>
      {badges.map((badge) => (
        <Pressable
          key={badge.id}
          accessibilityRole="button"
          accessibilityLabel={`شارة ${badge.name}`}
          hitSlop={6}
          onPress={() => openBadge(badge)}
          style={{ flexShrink: 0 }}
        >
          {badge.mediaId ? (
            <MediaImage mediaId={badge.mediaId} resizeMode="contain" style={{ width: side, height: side }} />
          ) : (
            <View style={{ width: side, height: side, borderRadius: side / 2, backgroundColor: badge.color }} />
          )}
        </Pressable>
      ))}
      {/* الشاراتُ قبل الوسم — **بقرار المالك**. */}
      <TagPill tag={pill} size={size} />
    </>
  );
}

export function TagPill({ tag, size = 11 }: { tag: Tag; size?: number }) {
  if (!tag) return null;

  return (
    <View
      style={{
        flexShrink: 0,
        borderRadius: 999,
        paddingHorizontal: size * 0.64,
        paddingVertical: size * 0.2,
        backgroundColor: tag.bg,
      }}
    >
      <Text style={{ color: tag.fg, fontSize: size, fontWeight: "700" }}>{tag.name}</Text>
    </View>
  );
}
