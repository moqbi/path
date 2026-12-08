import { View } from "react-native";
import { Text } from "./type";
import { useNotices } from "../lib/notices";

/**
 * شريطُ التنبيه تحت رأس التبويب (القاعدة ٥٣٢): نصُّه ولوناه من اللوحة، ويبقى حتى يُطفأ هناك.
 * لا يُغلق من الجهاز — هو إعلانُ الإدارة لكلّ أحد.
 */
export function NoticeBanner() {
  const banner = useNotices().data?.banner;
  if (!banner) return null;
  return (
    <View style={{ backgroundColor: banner.bg, paddingHorizontal: 16, paddingVertical: 9 }}>
      <Text style={{ color: banner.fg, fontSize: 13, fontWeight: "700", textAlign: "center", lineHeight: 20 }}>{banner.text}</Text>
    </View>
  );
}
