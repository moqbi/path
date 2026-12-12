import { useEffect, useRef, useState } from "react";
import { Animated, Platform, Pressable, View, type LayoutChangeEvent, type ViewStyle } from "react-native";
import { BlurView } from "expo-blur";
import { Text } from "./type";
import { LiquidContainer, LiquidGlass } from "../lib/liquid-glass";
import { NativeSegments } from "../lib/native-segments";

export type Segment = { key: string; label: string; on: boolean; sub?: string | null; onPress: () => void };

const H = 48;
const INSET = 4;

/**
 * شريطٌ بزجاج آبل الأصليّ (القاعدة ٥٨١) — **بقرار المالك**، ونقضاً للعدسة المرسومة في ٥٨٠: على iOS 26
 * الشريطُ والمختارُ زجاجتان من زجاج النظام (`GlassView`) في حاويةٍ واحدة (`GlassContainer`) كقوائم آبل —
 * الشريطُ زجاجٌ داكن، والمختارُ زجاجٌ صافٍ تفاعليّ (`isInteractive`) ينزلق بنابض ويستجيب للّمس بنفسه.
 * لا شيءَ مرسومٌ بأيدينا. **وعلى ما قبل iOS 26 وأندرويد** كبسولةٌ مغبّشة وقرصٌ أفتح — لا زجاجَ أصليّاً هناك.
 * وزجاجُ آبل لا يُرسم تحت `opacity` ولا داخل `overflow: hidden` (القاعدة ٢٢٨)، فلا يُلبس أيّاً منهما.
 */
export function GlassSegments({ items, style }: { items: Segment[]; style?: ViewStyle }) {
  // شريطُ آبل نفسُه حيث تُبنى الوحدة (القاعدة ٥٨٢) — وبعده ما يلي احتياطٌ لبناءٍ قبلها ولأندرويد.
  if (NativeSegments) return <NativeSegments items={items} style={style} />;
  return <DrawnSegments items={items} style={style} />;
}

function DrawnSegments({ items, style }: { items: Segment[]; style?: ViewStyle }) {
  const [rowW, setRowW] = useState(0);
  const slot = (rowW - INSET * 2) / Math.max(1, items.length);
  const index = items.findIndex((one) => one.on);
  const x = useRef(new Animated.Value(0)).current;
  const placed = useRef(false);

  useEffect(() => {
    if (!slot || index < 0) return;
    // الصفُّ من اليمين: الخانةُ الأولى في الطرف الأيمن.
    const target = rowW - INSET - (index + 1) * slot;
    if (!placed.current) {
      x.setValue(target);
      placed.current = true;
    } else {
      Animated.spring(x, { toValue: target, useNativeDriver: true, stiffness: 300, damping: 26, mass: 0.9 }).start();
    }
  }, [index, slot, rowW, x]);

  const labels = (
    <View
      onLayout={(event: LayoutChangeEvent) => setRowW(event.nativeEvent.layout.width)}
      style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, flexDirection: "row", paddingHorizontal: INSET }}
    >
      {items.map((seg) => (
        <Pressable
          key={seg.key}
          accessibilityRole="button"
          accessibilityState={{ selected: seg.on }}
          onPress={seg.onPress}
          style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 }}
        >
          <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: seg.on ? "#FFFFFF" : "rgba(235,235,240,.7)", fontSize: 14.5, fontWeight: seg.on ? "800" : "500" }}>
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
  );

  const pill = (inner: React.ReactNode) =>
    slot && index >= 0 ? (
      <Animated.View
        pointerEvents="none"
        style={{ position: "absolute", top: INSET, left: 0, width: slot, height: H - INSET * 2, transform: [{ translateX: x }] }}
      >
        {inner}
      </Animated.View>
    ) : null;

  if (LiquidGlass && LiquidContainer) {
    const Glass = LiquidGlass;
    const Box = LiquidContainer;
    return (
      <Box spacing={6} style={[{ height: H }, style]}>
        <Glass glassEffectStyle="regular" colorScheme="dark" style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, borderRadius: H / 2 }} />
        {pill(<Glass glassEffectStyle="clear" isInteractive colorScheme="dark" style={{ flex: 1, borderRadius: (H - INSET * 2) / 2 }} />)}
        {labels}
      </Box>
    );
  }

  return (
    <View style={[{ height: H, borderRadius: H / 2, overflow: "hidden" }, style]}>
      {Platform.OS === "ios" ? (
        <BlurView intensity={45} tint="systemUltraThinMaterialDark" style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0 }} />
      ) : null}
      <View style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0, backgroundColor: Platform.OS === "ios" ? "rgba(40,40,46,.78)" : "#2E2E34" }} />
      {pill(<View style={{ flex: 1, borderRadius: (H - INSET * 2) / 2, backgroundColor: "rgba(255,255,255,.16)", borderWidth: 1, borderColor: "rgba(255,255,255,.22)" }} />)}
      {labels}
    </View>
  );
}
