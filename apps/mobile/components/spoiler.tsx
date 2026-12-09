import { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Animated, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { colors } from "../theme/tokens";

/** مولّدٌ ثابتٌ بالبذرة — النقاطُ لا تتبدّل مع كلّ رسمة. */
function seeded(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
}

function dots(seed: number, width: number, height: number) {
  const rand = seeded(seed);
  const out: { x: number; y: number; r: number; o: number }[] = [];
  // كلماتٌ متتالية بينها فراغ: النقاطُ تُقرأ سطرَ كلامٍ لا ضباباً.
  let x = width;
  while (x > 8) {
    const word = 18 + rand() * 42;
    const count = Math.round(word * height * 0.16);
    for (let i = 0; i < count; i++) {
      out.push({ x: x - rand() * word, y: 2 + rand() * (height - 4), r: 0.5 + rand() * 0.9, o: 0.35 + rand() * 0.65 });
    }
    x -= word + 6 + rand() * 4;
  }
  return out;
}

/**
 * إجابةٌ مغطّاة بنقاطٍ تتلألأ (القاعدة ٥٣٩) — لا نصَّ تحتها: الخادمُ لا يرسل الإجابات قبل إجابتك،
 * فالنقاطُ شكلُ سطرٍ لا ستارٌ فوق كلامٍ حقيقيّ.
 */
export function SpoilerLine({ seed, width, height = 16 }: { seed: number; width: number; height?: number }) {
  const [a, b] = useMemo(() => [dots(seed, width, height), dots(seed * 7 + 3, width, height)], [seed, width, height]);
  const pulse = useRef(new Animated.Value(0)).current;
  const [still, setStill] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setStill).catch(() => {});
  }, []);
  useEffect(() => {
    if (still) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 900, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 900, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, still]);
  const layer = (list: typeof a) => (
    <Svg width={width} height={height}>
      {list.map((d, i) => (
        <Circle key={i} cx={d.x} cy={d.y} r={d.r} fill={colors.ink} opacity={d.o * 0.75} />
      ))}
    </Svg>
  );
  return (
    <View style={{ width, height }}>
      <Animated.View style={{ position: "absolute", opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 0.35] }) }}>{layer(a)}</Animated.View>
      <Animated.View style={{ position: "absolute", opacity: pulse }}>{layer(b)}</Animated.View>
    </View>
  );
}
