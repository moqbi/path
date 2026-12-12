import { useEffect, useRef, useState } from "react";
import { Animated, Platform, Pressable, View, type LayoutChangeEvent, type ViewStyle } from "react-native";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { Text } from "./type";

export type Segment = { key: string; label: string; on: boolean; sub?: string | null; onPress: () => void };

const BAR = "#34343A";
const H = 48;
const LENS_WIDEN = 18;
const LENS_RISE = 7;
const ZOOM = 1.18;

/**
 * شريطٌ زجاجيّ بعدسةٍ كعدسة التبويبات (القاعدة ٥٨٠) — **برسم المالك**: كبسولةٌ داكنة، والمختارُ تحت عدسةٍ
 * زجاجيّة أطولَ من الشريط وأعرضَ من خانتها، حافّتُها مضيئةٌ وأعلاها وأسفلُها أعتم كزجاجٍ سميك، وفي طرفيها
 * لمعةٌ ملوّنة — وما تحتها **نسخةٌ مكبَّرةٌ من الصفّ** فيُرى المختارُ مكبَّراً وطرفا جاريه مكسورين في حافّتها.
 * وتنزلق إلى ما يُضغط بنابض. وأرضُ العدسة بلون الشريط فلا يُرى النصُّ الأصليّ تحتها مرّتين.
 * بلا زجاج آبل الأصليّ: عدسةٌ فوق زجاجٍ تخرج رماديّةً معتمة (القاعدة ٢٢٨) — فهي مرسومةٌ كعدسة الشريط السفليّ.
 */
export function GlassSegments({ items, style }: { items: Segment[]; style?: ViewStyle }) {
  const [rowW, setRowW] = useState(0);
  const n = items.length;
  const slot = rowW / Math.max(1, n);
  const index = Math.max(0, items.findIndex((one) => one.on));
  const any = items.some((one) => one.on);
  const x = useRef(new Animated.Value(0)).current;
  const shown = useRef(new Animated.Value(any ? 1 : 0)).current;
  const placed = useRef(false);

  useEffect(() => {
    if (!slot) return;
    // التخطيطُ من اليمين: الخانةُ الأولى في الطرف الأيمن.
    const target = rowW - (index + 1) * slot;
    if (!placed.current) {
      x.setValue(target);
      placed.current = true;
    } else {
      Animated.spring(x, { toValue: target, useNativeDriver: false, stiffness: 260, damping: 24, mass: 0.9 }).start();
    }
    Animated.timing(shown, { toValue: any ? 1 : 0, duration: 180, useNativeDriver: false }).start();
  }, [index, slot, rowW, any, x, shown]);

  const lensW = slot + LENS_WIDEN;
  const lensH = H + LENS_RISE * 2;
  // مركزُ العدسة في إحداثيّات الصفّ — منه تُكبَّر النسخة.
  const center = Animated.add(x, slot / 2);

  const label = (seg: Segment, big: boolean) => (
    <View key={seg.key} style={{ width: slot, height: H, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 }}>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        style={{ color: big || seg.on ? "#FFFFFF" : "rgba(235,235,240,.7)", fontSize: 14.5, fontWeight: seg.on ? "800" : "500" }}
      >
        {seg.label}
      </Text>
      {seg.sub ? (
        <Text numberOfLines={1} style={{ color: "#F6B93B", fontSize: 10, fontWeight: "700", marginTop: 1, maxWidth: "100%" }}>
          {seg.sub}
        </Text>
      ) : null}
    </View>
  );

  return (
    <View style={[{ paddingVertical: LENS_RISE }, style]}>
      <View style={{ height: H, borderRadius: H / 2, overflow: "hidden" }}>
        {Platform.OS === "ios" ? (
          <BlurView intensity={45} tint="systemUltraThinMaterialDark" style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0 }} />
        ) : null}
        <View
          onLayout={(event: LayoutChangeEvent) => setRowW(event.nativeEvent.layout.width)}
          style={{ flex: 1, flexDirection: "row", backgroundColor: Platform.OS === "ios" ? "rgba(52,52,58,.86)" : BAR }}
        >
          {items.map((seg) => (
            <Pressable key={seg.key} accessibilityRole="button" accessibilityState={{ selected: seg.on }} onPress={seg.onPress} style={{ flex: 1 }}>
              {label(seg, false)}
            </Pressable>
          ))}
        </View>
      </View>

      {slot ? (
        <Animated.View
          pointerEvents="none"
          style={{
            position: "absolute",
            top: 0,
            left: -LENS_WIDEN / 2,
            width: lensW,
            height: lensH,
            opacity: shown,
            transform: [{ translateX: x }],
          }}
        >
          {/* ما تحت العدسة: الصفُّ كلُّه مكبَّراً حول مركزها — `transformOrigin` يسارُها فالمعادلةُ خطّيّة. */}
          <View style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, borderRadius: lensH / 2, overflow: "hidden", backgroundColor: BAR }}>
            <Animated.View
              style={{
                position: "absolute",
                top: LENS_RISE,
                left: 0,
                width: rowW,
                height: H,
                flexDirection: "row",
                transformOrigin: "0% 50%",
                transform: [{ translateX: lensW / 2 }, { scale: ZOOM }, { translateX: Animated.multiply(center, -1) }],
              }}
            >
              {/* الصفُّ من اليمين كالأصل (يرث اتجاه الجذر): الخانةُ الأولى في طرفه الأيمن. */}
              {items.map((seg) => label(seg, seg.on))}
            </Animated.View>
            {/* زجاجٌ سميك: أعلى العدسة وأسفلُها أعتم، ووسطُها صافٍ. */}
            <LinearGradient
              colors={["rgba(0,0,0,.5)", "rgba(0,0,0,0)", "rgba(0,0,0,0)", "rgba(0,0,0,.5)"]}
              locations={[0, 0.28, 0.72, 1]}
              style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0 }}
            />
          </View>
          {/* الحافّةُ المضيئة، ولمعةٌ ملوّنة في الطرفين كانكسار الضوء. */}
          <View style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, borderRadius: lensH / 2, borderWidth: 1.5, borderColor: "rgba(255,255,255,.42)" }} />
          <View style={{ position: "absolute", top: 3, bottom: 3, left: 1, width: 10, borderTopLeftRadius: lensH, borderBottomLeftRadius: lensH, borderLeftWidth: 2, borderColor: "rgba(255,140,200,.35)" }} />
          <View style={{ position: "absolute", top: 3, bottom: 3, right: 1, width: 10, borderTopRightRadius: lensH, borderBottomRightRadius: lensH, borderRightWidth: 2, borderColor: "rgba(120,210,255,.38)" }} />
        </Animated.View>
      ) : null}
    </View>
  );
}
