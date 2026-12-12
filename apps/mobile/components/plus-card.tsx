import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, View, Pressable } from "react-native";
import { useRouter } from "expo-router";
import { Text } from "./type";
import { CameraIcon, CoinIcon, SparkIcon, StickerIcon } from "./icons";
import { billingReady, openManage, plans, type Plan } from "../lib/billing";
import { huawei } from "../lib/huawei";
import { useSession } from "../lib/session";
import { LITE_INK, LITE_SOFT } from "./plus-perks";
import { coinText } from "../lib/format";
import { colors } from "../theme/tokens";

/** أقراصُ المزايا تحت العنوان — النقاط، والصورة المتحركة، والملصقات، وآثار+ نفسُه.
 *  والقائمةُ كاملةً بأسمائها في صفحة آثار+ («المزيد»). */
const PERK_ICONS = [CoinIcon, CameraIcon, StickerIcon, SparkIcon];

/** يدخل صاعداً متتابعاً ثمّ يثبت في مكانه — مرّةً عند الظهور لا حركةً دائمة؛ وساكنٌ لمن طلب «قلّل الحركة». */
function FloatingPerks({ offset }: { offset: number }) {
  const values = useRef(PERK_ICONS.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((still) => {
        if (!alive) return;
        if (still) {
          values.forEach((v) => v.setValue(1));
          return;
        }
        Animated.stagger(
          90,
          values.map((v) =>
            Animated.spring(v, { toValue: 1, friction: 6, tension: 90, useNativeDriver: true }),
          ),
        ).start();
      });
    return () => {
      alive = false;
    };
  }, [values, offset]);

  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5, paddingTop: 6, marginBottom: 10 }}>
      {PERK_ICONS.map((Icon, i) => (
        <Animated.View
          key={i}
          style={{
            width: 26,
            height: 26,
            borderRadius: 13,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: colors.goldSoft,
            opacity: values[i].interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }),
            transform: [
              { translateY: values[i].interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) },
              { scale: values[i].interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) },
            ],
          }}
        >
          <Icon size={14} color={colors.goldInk} />
        </Animated.View>
      ))}
    </View>
  );
}

/**
 * بطاقتا «آثار+ شهري» و«آثار+ سنوي» جنباً إلى جنب أوّلَ «المميز» — **بقرار المالك** (القاعدة ٤٦٥):
 * في كلٍّ العنوانُ، فأقراصُ مزايا تدخل وتثبت (وعلى السنويّ «خصم ١٦٫٧٪»)، فالسعرُ من المتجر والمدّةُ في العنوان (3.1.2)، ثمّ «اشتراك» يفتح صفحةَ الاشتراك
 * ويبدأ شراءَ باقته (`/subscribe?plan=`) و«المزيد» يفتح صفحةَ مزايا آثار+ كما هي.
 */
export function PlusCards({ isPlus, coins }: { isPlus: boolean; coins?: number }) {
  const router = useRouter();
  const liteShown = useSession((st) => Boolean(st.me?.liteOpen)) && !huawei();
  return (
    <View style={{ marginBottom: 22 }}>
      {liteShown ? <TierCards isPlus={isPlus} /> : <PlanCards isPlus={isPlus} />}
      {/*
        لافتةُ الرصيد تحت الباقات (القاعدة ٥٨٣) — **بقرار المالك**، كما في المعاينة: من قرأ ما تعطيه
        الباقةُ من نقاط يرى رصيده ويشحن من مكانه.
      */}
      {coins !== undefined ? (
        <Pressable
          accessibilityLabel="شحن النقاط"
          onPress={() => router.push("/coins" as never)}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            marginTop: 14,
            paddingHorizontal: 16,
            paddingVertical: 12,
            borderRadius: 16,
            // بلون الثيم — **بقرار المالك**: لمسةُ الثيم الفاتحة وحدُّها وحبرُها، والزرُّ لمستُه.
            backgroundColor: colors.goldSoft,
            borderWidth: 1,
            borderColor: colors.goldLine,
            opacity: pressed ? 0.9 : 1,
          })}
        >
          <SparkIcon size={18} color={colors.gold} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.goldInk, fontSize: 14, fontWeight: "700" }}>رصيدك {coinText(coins)}</Text>
            <Text style={{ color: colors.goldInk, opacity: 0.8, fontSize: 12 }}>اشحن من باقات النقاط</Text>
          </View>
          <View style={{ paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.clay }}>
            <Text style={{ color: colors.onBrand, fontSize: 13, fontWeight: "700" }}>اشحن</Text>
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

function PlanCards({ isPlus }: { isPlus: boolean }) {
  const router = useRouter();
  const [offers, setOffers] = useState<Plan[] | null>(null);

  useEffect(() => {
    if (isPlus || !billingReady()) return;
    plans()
      .then((all) => setOffers(all.filter((one) => one.tier === "plus")))
      .catch(() => setOffers([]));
  }, [isPlus]);

  return (
    <View style={{ flexDirection: "row", gap: 10 }}>
      {[false, true].map((yearly) => {
        const offer = offers?.find((one) => one.yearly === yearly) ?? null;
        return (
          <View
            key={yearly ? "y" : "m"}
            style={{
              flex: 1,
              borderRadius: 16,
              borderWidth: yearly ? 1.5 : 1,
              borderColor: yearly ? colors.gold : colors.goldLine,
              backgroundColor: colors.card,
              padding: 12,
            }}
          >
            {yearly ? (
              <View
                style={{
                  position: "absolute",
                  top: -9,
                  left: 10,
                  borderRadius: 8,
                  paddingHorizontal: 7,
                  paddingVertical: 2,
                  backgroundColor: colors.clay,
                }}
              >
                <Text style={{ color: colors.onBrand, fontSize: 10.5, fontWeight: "700" }}>خصم ١٦٫٧٪</Text>
              </View>
            ) : null}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 }}>
              <SparkIcon size={15} color={colors.gold} />
              <Text style={{ flex: 1, color: colors.ink, fontSize: 14, fontWeight: "700" }}>
                {yearly ? "آثار+ سنوي" : "آثار+ شهري"}
              </Text>
            </View>
            <FloatingPerks offset={yearly ? 650 : 0} />

            {/* السعرُ والمدّةُ معاً (3.1.2) — من المتجر لا من الكود، وبلاه المدّةُ وحدها. */}
            <Text style={{ color: colors.ink, fontSize: 16, fontWeight: "700", marginBottom: 10, writingDirection: "auto" }}>
              {offer?.price ?? (yearly ? "سنة" : "شهر")}
            </Text>

            <View style={{ marginTop: "auto", gap: 6 }}>
              <Pressable
                onPress={() =>
                  isPlus ? void openManage() : router.push(`/subscribe?plan=${yearly ? "yearly" : "monthly"}` as never)
                }
                style={({ pressed }) => ({
                  height: 38,
                  borderRadius: 10,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: isPlus ? colors.goldSoft : colors.clay,
                  opacity: pressed ? 0.85 : 1,
                })}
              >
                <Text style={{ color: isPlus ? colors.goldInk : colors.onBrand, fontSize: 13, fontWeight: "700" }}>
                  {isPlus ? "إدارة الاشتراك" : "اشتراك"}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => router.push("/subscribe" as never)}
                style={{ height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.line }}
              >
                <Text style={{ color: colors.ink2, fontSize: 12.5, fontWeight: "600" }}>المزيد</Text>
              </Pressable>
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** أقراصُ المزايا نصّاً كما في المعاينة — الوسمُ أوّلاً بلونه، ثمّ ما يُعرف به كلُّ باقة. */
const CHIPS = {
  lite: ["لايت", "أي إيموجي", "وضع التخفي", "صوت ٦٠ ث"],
  plus: ["داعم", "١٠٠٠ نقطة", "الدوائر", "صورة متحركة"],
} as const;

/**
 * «آثار لايت» وآثار+ جنباً إلى جنب أوّلَ «المميز» (القاعدة ٥٨٣) — **بقرار المالك**، كما في المعاينة:
 * «اشتراكات آثار» وبجانبه «شهري | سنوي»، ثمّ البطاقتان بأقراص مزاياهما وسعرِ المدّة المختارة من المتجر،
 * و«اشتراك» يبدأ شراءَ الباقة بمدّتها في صفحة الاشتراك (التجديدُ والشروطُ هناك — 3.1.2) و«المزيد» يفتحها.
 */
function TierCards({ isPlus }: { isPlus: boolean }) {
  const router = useRouter();
  const isLite = useSession((st) => Boolean(st.me?.isLite));
  const [offers, setOffers] = useState<Plan[] | null>(null);
  const [yearly, setYearly] = useState(true);

  useEffect(() => {
    if (!billingReady()) return;
    plans()
      .then(setOffers)
      .catch(() => setOffers([]));
  }, []);

  const card = (lite: boolean) => {
    const tier = lite ? "lite" : "plus";
    const offer = offers?.find((one) => one.tier === tier && one.yearly === yearly) ?? null;
    const ink = lite ? LITE_INK : colors.goldInk;
    const soft = lite ? LITE_SOFT : colors.goldSoft;
    const period = yearly ? "yearly" : "monthly";
    // ما يقوله الزرّ بحسب ما عند صاحبه: آثار+ فوق لايت.
    const action = lite
      ? isPlus
        ? { label: "مشمول", go: () => router.push("/subscribe?tier=lite" as never), quiet: true }
        : isLite
          ? { label: "إدارة", go: () => void openManage(), quiet: true }
          : { label: "اشتراك", go: () => router.push(`/subscribe?tier=lite&plan=${period}` as never), quiet: false }
      : isPlus
        ? { label: "إدارة", go: () => void openManage(), quiet: true }
        : { label: isLite ? "رقّ" : "اشتراك", go: () => router.push(`/subscribe?tier=plus&plan=${period}` as never), quiet: false };
    return (
      <View
        key={tier}
        style={{ flex: 1, borderRadius: 18, borderWidth: 2, borderColor: lite ? LITE_INK : colors.gold, backgroundColor: colors.card, padding: 12, gap: 10 }}
      >
        {!lite ? (
          <View style={{ position: "absolute", top: -10, right: 12, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 1, backgroundColor: colors.gold }}>
            <Text style={{ color: "#1B1406", fontSize: 10.5, fontWeight: "700" }}>الأكثر قيمة</Text>
          </View>
        ) : null}
        <Text style={{ color: colors.ink, fontSize: 17, fontWeight: "800" }}>{lite ? "آثار لايت" : "آثار+"}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
          {CHIPS[tier].map((chip, i) => (
            <View key={chip} style={{ borderRadius: 999, paddingHorizontal: 8, paddingVertical: 1, backgroundColor: i === 0 ? (lite ? LITE_INK : colors.gold) : soft }}>
              <Text style={{ color: i === 0 ? (lite ? "#FFFFFF" : "#1B1406") : colors.ink2, fontSize: 11, fontWeight: i === 0 ? "700" : "500" }}>{chip}</Text>
            </View>
          ))}
        </View>
        {/* السعرُ والمدّةُ معاً (3.1.2) — من المتجر لا من الكود. */}
        <Text style={{ color: colors.ink, fontSize: 20, fontWeight: "800", writingDirection: "auto", minHeight: 28 }}>{offer?.price ?? " "}</Text>
        <View style={{ flexDirection: "row", gap: 6, marginTop: "auto" }}>
          <Pressable
            onPress={action.go}
            style={({ pressed }) => ({
              flex: 1,
              height: 36,
              borderRadius: 18,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: action.quiet ? soft : lite ? LITE_INK : colors.gold,
              opacity: pressed ? 0.85 : 1,
            })}
          >
            <Text style={{ color: action.quiet ? ink : lite ? "#FFFFFF" : "#1B1406", fontSize: 13, fontWeight: "700" }}>{action.label}</Text>
          </Pressable>
          <Pressable
            onPress={() => router.push(`/subscribe?tier=${tier}` as never)}
            style={({ pressed }) => ({ paddingHorizontal: 10, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: soft, opacity: pressed ? 0.85 : 1 })}
          >
            <Text style={{ color: colors.ink2, fontSize: 12.5, fontWeight: "600" }}>المزيد</Text>
          </Pressable>
        </View>
      </View>
    );
  };

  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
        <Text style={{ color: colors.groundInk, fontSize: 18, fontWeight: "800" }}>اشتراكات آثار</Text>
        <View style={{ flexDirection: "row", padding: 3, borderRadius: 16, backgroundColor: colors.chip }}>
          {[
            { key: "m", label: "شهري", on: !yearly, go: () => setYearly(false) },
            { key: "y", label: "سنوي", on: yearly, go: () => setYearly(true) },
          ].map((seg) => (
            <Pressable
              key={seg.key}
              accessibilityRole="button"
              accessibilityState={{ selected: seg.on }}
              onPress={seg.go}
              style={{ height: 30, paddingHorizontal: 14, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: seg.on ? colors.card : "transparent" }}
            >
              <Text style={{ color: colors.ink, fontSize: 12.5, fontWeight: "700" }}>{seg.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: 12 }}>{[card(true), card(false)]}</View>
      <Text style={{ color: colors.groundMuted, fontSize: 11.5, marginTop: 8 }}>
        {yearly ? "كل سنة" : "كل شهر"} · يتجدد تلقائياً · الشروط والتجديد في صفحة الاشتراك
      </Text>
    </View>
  );
}
