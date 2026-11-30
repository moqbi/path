import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { Text } from "./type";
import { GlobeIcon } from "./icons";
import { getItem, setItem } from "../lib/store";
import { colors } from "../theme/tokens";

/**
 * زرُّ «اكتشف العالم» في رأس اللحظات (القاعدة ٥٠١) — **ينبض حتى يُفتح أوّلَ مرّة** — **بقرار المالك**
 * (القاعدة ٥٠٧): هالتان تتّسعان منه وتبهتان، وتحته فقاعةٌ «جديد: اكتشف العالم». والفتحُ يُختم في
 * المخزن (`athr.world.seen`) فلا تعود بعده، ومن طلب «قلّل الحركة» يرى الفقاعةَ بلا نبض.
 */
const SEEN = "athr.world.seen";

export function WorldButton() {
  const router = useRouter();
  const [fresh, setFresh] = useState(false);
  const [still, setStill] = useState(false);
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let live = true;
    void getItem(SEEN)
      .then((value) => live && setFresh(!value))
      .catch(() => {});
    void AccessibilityInfo.isReduceMotionEnabled().then((on) => live && setStill(on)).catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!fresh || still) return;
    const loop = Animated.loop(
      Animated.timing(pulse, { toValue: 1, duration: 1600, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [fresh, still, pulse]);

  const open = () => {
    if (fresh) {
      setFresh(false);
      void setItem(SEEN, "1").catch(() => {});
    }
    router.push("/world" as never);
  };

  const ring = (delay: number) => {
    const t = Animated.modulo(Animated.add(pulse, delay), 1);
    return (
      <Animated.View
        pointerEvents="none"
        style={{
          position: "absolute",
          width: 40,
          height: 40,
          borderRadius: 20,
          borderWidth: 2,
          borderColor: colors.gold,
          opacity: t.interpolate({ inputRange: [0, 1], outputRange: [0.75, 0] }),
          transform: [{ scale: t.interpolate({ inputRange: [0, 1], outputRange: [1, 1.7] }) }],
        }}
      />
    );
  };

  return (
    <View style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center", zIndex: 20 }}>
      {fresh && !still ? (
        <>
          {ring(0)}
          {ring(0.5)}
        </>
      ) : null}
      <Pressable
        onPress={open}
        hitSlop={6}
        accessibilityLabel="اكتشف العالم"
        style={{
          width: 40,
          height: 40,
          borderRadius: 20,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: fresh ? colors.goldSoft : "rgba(255,255,255,.08)",
          borderWidth: fresh ? 1 : 0,
          borderColor: colors.goldLine,
        }}
      >
        <GlobeIcon size={20} color={fresh ? colors.goldInk : colors.chromeInk} />
      </Pressable>
      {fresh ? (
        <Pressable
          onPress={open}
          style={{
            position: "absolute",
            top: 48,
            width: 140,
            alignItems: "center",
          }}
        >
          <View style={{ width: 10, height: 10, backgroundColor: colors.gold, transform: [{ rotate: "45deg" }], marginBottom: -5 }} />
          <View style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 14, backgroundColor: colors.gold, shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 6 }}>
            <Text style={{ color: "#16212B", fontSize: 12.5, fontWeight: "800", textAlign: "center" }}>جديد: اكتشف العالم</Text>
            <Text style={{ color: "#16212B", fontSize: 11, textAlign: "center", marginTop: 2 }}>تعرّف على ناس جدد وأضفهم</Text>
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}
