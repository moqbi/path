import { View } from "react-native";
import { create } from "zustand";
import { Text } from "./type";
import { GlassSheet } from "./glass-sheet";
import { MediaImage } from "./media-image";
import type { Badge } from "../lib/badges";
import { useHostHere } from "../lib/sheet-host";

const useBadgeSheet = create<{ open: Badge | null }>(() => ({ open: null }));

export function openBadge(badge: Badge) {
  useBadgeSheet.setState({ open: badge });
}

/**
 * نافذةُ الشارة (القاعدة ٥٢٣) — **برسم المالك**: الشارةُ كبيرةً في الوسط، ثمّ اسمُها، ثمّ وصفُها،
 * ثمّ سطرٌ بلونها كالتنبيه. مركّبةٌ في الجذر (القاعدة ١٣٧).
 */
/** يُرسم في مضيفه وحده (`lib/sheet-host`): الجذر، أو نافذةُ اللحظة ما دامت ظاهرة. */
export function BadgeSheet() {
  return useHostHere() ? <BadgeSheetHere /> : null;
}

function BadgeSheetHere() {
  const badge = useBadgeSheet((s) => s.open);
  if (!badge) return null;
  const close = () => useBadgeSheet.setState({ open: null });
  return (
    <GlassSheet title={badge.name} bare onClose={close}>
      <View style={{ alignItems: "center", paddingHorizontal: 24, paddingTop: 18, paddingBottom: 30, gap: 12 }}>
        <View style={{ width: 112, height: 112, borderRadius: 56, alignItems: "center", justifyContent: "center", backgroundColor: badge.mediaId ? "transparent" : badge.color }}>
          {badge.mediaId ? <MediaImage mediaId={badge.mediaId} resizeMode="contain" style={{ width: 112, height: 112 }} /> : null}
        </View>
        <Text style={{ color: "#fff", fontSize: 22, fontWeight: "800", textAlign: "center" }}>{badge.name}</Text>
        {badge.description ? (
          <Text style={{ color: "rgba(255,255,255,.72)", fontSize: 14.5, lineHeight: 24, textAlign: "center" }}>{badge.description}</Text>
        ) : null}
        {badge.note ? (
          <View style={{ borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: `${badge.color}26` }}>
            <Text style={{ color: badge.color, fontSize: 13, fontWeight: "700", textAlign: "center" }}>{badge.note}</Text>
          </View>
        ) : null}
      </View>
    </GlassSheet>
  );
}
