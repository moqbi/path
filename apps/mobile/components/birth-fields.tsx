import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, View, type NativeScrollEvent, type NativeSyntheticEvent, type TextStyle } from "react-native";
import * as Haptics from "expo-haptics";
import { Text } from "./type";
import { ar } from "../lib/format";

/**
 * تاريخُ الميلاد (القاعدة ٥٠١) **عجلاتٌ تُمرَّر** — **بقرار المالك** (القاعدة ٥٠٧)، ونقضاً لقوائم
 * النوافذ في ٥٠٢: يومٌ وشهرٌ وسنة، كلٌّ عمودٌ يقف على صفّه في شريطٍ أوسط، وما بعُد عنه يبهت ويصغر.
 * والقيمةُ «YYYY-MM-DD» **بعد أن تُحرَّك عجلةُ السنة** — عجلةٌ تبدأ على سنةٍ افتراضيّة لا تُرسَل
 * قبل أن يختارها صاحبُها، وإلّا مرّ من لم يلمسها بعمرٍ ليس عمرَه. والخادمُ يفحصها ويحسب العمر.
 * وأيّامُ الشهر تتبع الشهرَ والسنة، فلا يُختار ٣٠ فبراير.
 */

const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

const ITEM = 40;
const VISIBLE = 5;
const PAD = ITEM * Math.floor(VISIBLE / 2);

function daysIn(month: number, year: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

type Item = { value: number; label: string };

const Wheel = memo(function Wheel({
  items,
  value,
  onPick,
  flex,
  ink,
  fontSize,
}: {
  items: Item[];
  value: number;
  onPick: (value: number) => void;
  flex: number;
  ink: string;
  fontSize: number;
}) {
  const index = Math.max(0, items.findIndex((item) => item.value === value));
  const scrollY = useRef(new Animated.Value(index * ITEM)).current;
  const ref = useRef<{ scrollTo: (o: { y: number; animated: boolean }) => void } | null>(null);
  const shown = useRef(index);

  // قيمةٌ تبدّلت من خارج العجلة (يومٌ ضاق عنه الشهر) تُدار إليها.
  useEffect(() => {
    if (shown.current !== index) {
      shown.current = index;
      ref.current?.scrollTo({ y: index * ITEM, animated: true });
    }
  }, [index]);

  const settle = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const at = Math.min(items.length - 1, Math.max(0, Math.round(event.nativeEvent.contentOffset.y / ITEM)));
      if (at !== shown.current) void Haptics.selectionAsync().catch(() => {});
      shown.current = at;
      onPick(items[at].value);
    },
    [items, onPick],
  );

  return (
    <View style={{ flex, height: ITEM * VISIBLE }}>
      <Animated.ScrollView
        ref={ref as never}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
        snapToInterval={ITEM}
        decelerationRate="fast"
        contentOffset={{ x: 0, y: index * ITEM }}
        contentContainerStyle={{ paddingVertical: PAD }}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}
        onMomentumScrollEnd={settle}
        onScrollEndDrag={(event) => {
          // سحبةٌ بلا اندفاع لا تُطلق نهايةَ الاندفاع.
          if (!event.nativeEvent.velocity?.y) settle(event);
        }}
      >
        {items.map((item, i) => {
          const range = [(i - 2) * ITEM, (i - 1) * ITEM, i * ITEM, (i + 1) * ITEM, (i + 2) * ITEM];
          const opacity = scrollY.interpolate({ inputRange: range, outputRange: [0.18, 0.45, 1, 0.45, 0.18], extrapolate: "clamp" });
          const scale = scrollY.interpolate({ inputRange: range, outputRange: [0.82, 0.9, 1, 0.9, 0.82], extrapolate: "clamp" });
          return (
            <Animated.View key={item.value} style={{ height: ITEM, alignItems: "center", justifyContent: "center", opacity, transform: [{ scale }] }}>
              <Text style={{ color: ink, fontSize, fontWeight: "700" }}>{item.label}</Text>
            </Animated.View>
          );
        })}
      </Animated.ScrollView>
    </View>
  );
});

export function BirthFields({
  onChange,
  fieldStyle,
  labelColor,
  placeholderColor,
}: {
  onChange: (value: string) => void;
  fieldStyle: TextStyle;
  labelColor: string;
  placeholderColor: string;
}) {
  const now = new Date().getUTCFullYear();
  const [day, setDay] = useState(1);
  const [month, setMonth] = useState(1);
  const [year, setYear] = useState(now - 20);
  const [touched, setTouched] = useState(false);

  const max = daysIn(month, year);
  // يومٌ لا يتّسع له الشهرُ الجديد ينزل إلى آخر أيّامه.
  useEffect(() => {
    if (day > max) setDay(max);
  }, [day, max]);

  useEffect(() => {
    onChange(touched ? `${year}-${String(month).padStart(2, "0")}-${String(Math.min(day, max)).padStart(2, "0")}` : "");
  }, [day, month, year, max, touched, onChange]);

  const days = useMemo(() => Array.from({ length: max }, (_, i) => ({ value: i + 1, label: ar(i + 1) })), [max]);
  const months = useMemo(() => MONTHS.map((label, i) => ({ value: i + 1, label })), []);
  const years = useMemo(() => Array.from({ length: 101 }, (_, i) => ({ value: now - i, label: ar(now - i) })), [now]);

  const pickYear = useCallback((value: number) => {
    setYear(value);
    setTouched(true);
  }, []);

  const ink = (fieldStyle.color as string) ?? "#fff";
  const fontSize = (fieldStyle.fontSize as number) ?? 16;

  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontSize: 12, color: labelColor }}>تاريخ ميلادك — للتأكد من أهليتك، ولا يظهر لأحد</Text>
      <View style={{ height: ITEM * VISIBLE, justifyContent: "center" }}>
        {/* الشريطُ الأوسط: ما يقف فيه هو المختار. */}
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: PAD,
            height: ITEM,
            borderRadius: 12,
            backgroundColor: fieldStyle.backgroundColor as string,
            borderWidth: fieldStyle.borderWidth ?? 0,
            borderColor: fieldStyle.borderColor as string,
          }}
        />
        <View style={{ flexDirection: "row", gap: 4 }}>
          <Wheel items={days} value={Math.min(day, max)} onPick={setDay} flex={0.8} ink={ink} fontSize={fontSize} />
          <Wheel items={months} value={month} onPick={setMonth} flex={1.4} ink={ink} fontSize={fontSize} />
          <Wheel items={years} value={year} onPick={pickYear} flex={1} ink={ink} fontSize={fontSize} />
        </View>
      </View>
      {!touched ? (
        <Text style={{ fontSize: 11.5, color: placeholderColor, textAlign: "center" }}>مرّر السنة لتختار سنة ميلادك</Text>
      ) : null}
    </View>
  );
}
