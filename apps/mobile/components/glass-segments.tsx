import { Platform, Pressable, View, type ViewStyle } from "react-native";
import { BlurView } from "expo-blur";
import { Text } from "./type";

export type Segment = { key: string; label: string; on: boolean; sub?: string | null; onPress: () => void };

/**
 * شريطٌ زجاجيّ بأبواب (القاعدة ٥٨٠) — **برسم المالك**: كبسولةٌ داكنةٌ واحدة، والمختارُ قرصٌ ممتلئٌ
 * بلونٍ بنفسجيٍّ رماديّ هادئ ونصُّه أبيض عريض، والبقيّةُ نصٌّ فاتحٌ بلا قرص ولا أيقونة. وما اختير فيه
 * شيءٌ (دائرةٌ بعينها، أو «مضاف») يُكتب صغيراً تحت اسمه. ألوانُه ثابتةٌ لا تتبع الثيم: هو زجاجُ
 * «مين يشوفها» و«تصويت · ستيكر · مكان» في شاشة النشر.
 */
export function GlassSegments({ items, style }: { items: Segment[]; style?: ViewStyle }) {
  return (
    <View style={[{ borderRadius: 26, overflow: "hidden" }, style]}>
      {Platform.OS === "ios" ? (
        <BlurView intensity={45} tint="systemUltraThinMaterialDark" style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0 }} />
      ) : null}
      <View
        style={{
          flexDirection: "row",
          padding: 4,
          gap: 2,
          backgroundColor: Platform.OS === "ios" ? "rgba(58,58,64,.82)" : "rgba(52,52,58,.97)",
        }}
      >
        {items.map((seg) => (
          <Pressable
            key={seg.key}
            accessibilityRole="button"
            accessibilityState={{ selected: seg.on }}
            onPress={seg.onPress}
            style={{
              flex: 1,
              minHeight: 44,
              borderRadius: 22,
              alignItems: "center",
              justifyContent: "center",
              paddingHorizontal: 4,
              backgroundColor: seg.on ? "#474761" : "transparent",
            }}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{ color: seg.on ? "#F4F2FB" : "rgba(235,235,240,.72)", fontSize: 14.5, fontWeight: seg.on ? "800" : "500" }}
            >
              {seg.label}
            </Text>
            {seg.sub ? (
              <Text numberOfLines={1} style={{ color: "#F6B93B", fontSize: 10, fontWeight: "700", marginTop: 1, maxWidth: "100%" }}>
                {seg.sub}
              </Text>
            ) : null}
          </Pressable>
        ))}
      </View>
    </View>
  );
}
