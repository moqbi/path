import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, View, Pressable } from "react-native";
import { useRouter } from "expo-router";
import { Text } from "./type";
import { CameraIcon, CoinIcon, SparkIcon, StickerIcon } from "./icons";
import { billingReady, openManage, plans, type Plan } from "../lib/billing";
import { huawei } from "../lib/huawei";
import { useSession } from "../lib/session";
import { MicIcon, PrivateIcon, StoreIcon } from "./icons";
import { LITE_INK, LITE_SOFT } from "./plus-perks";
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
export function PlusCards({ isPlus }: { isPlus: boolean }) {
  const liteShown = useSession((st) => Boolean(st.me?.liteOpen)) && !huawei();
  if (liteShown) return <TierCards isPlus={isPlus} />;
  return <PlanCards isPlus={isPlus} />;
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
    <View style={{ flexDirection: "row", gap: 10, marginBottom: 22 }}>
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

const LITE_ICONS = [PrivateIcon, MicIcon, StoreIcon];

/**
 * «آثار لايت» وآثار+ جنباً إلى جنب أوّلَ «المميز» (القاعدة ٥٨٣) — **بقرار المالك**، مكانَ بطاقتَي الشهريّ
 * والسنويّ ما دامت لايت ظاهرة: لكلٍّ وسمُه وأقراصُ مزاياه وسعرُ شهره من المتجر، والضغطةُ تفتح صفحةَ
 * الاشتراك على باقتها — الشهريُّ والسنويُّ والتجديدُ والشروطُ هناك (3.1.2).
 */
function TierCards({ isPlus }: { isPlus: boolean }) {
  const router = useRouter();
  const isLite = useSession((st) => Boolean(st.me?.isLite));
  const [offers, setOffers] = useState<Plan[] | null>(null);

  useEffect(() => {
    if (!billingReady()) return;
    plans()
      .then(setOffers)
      .catch(() => setOffers([]));
  }, []);

  const card = (lite: boolean) => {
    const monthly = offers?.find((one) => one.tier === (lite ? "lite" : "plus") && !one.yearly) ?? null;
    const ink = lite ? LITE_INK : colors.goldInk;
    const soft = lite ? LITE_SOFT : colors.goldSoft;
    const Icons = lite ? LITE_ICONS : PERK_ICONS;
    // ما يقوله الزرّ بحسب ما عند صاحبه: آثار+ فوق لايت.
    const action = lite
      ? isPlus
        ? { label: "مشمول في آثار+", go: () => router.push("/subscribe" as never), quiet: true }
        : isLite
          ? { label: "إدارة الاشتراك", go: () => void openManage(), quiet: true }
          : { label: "اشتراك", go: () => router.push("/subscribe?tier=lite" as never), quiet: false }
      : isPlus
        ? { label: "إدارة الاشتراك", go: () => void openManage(), quiet: true }
        : { label: isLite ? "رقّ إلى آثار+" : "اشتراك", go: () => router.push("/subscribe?tier=plus" as never), quiet: false };
    return (
      <View
        key={lite ? "lite" : "plus"}
        style={{ flex: 1, borderRadius: 16, borderWidth: 1.5, borderColor: lite ? LITE_INK : colors.gold, backgroundColor: colors.card, padding: 12 }}
      >
        {!lite ? (
          <View style={{ position: "absolute", top: -9, left: 10, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2, backgroundColor: colors.gold }}>
            <Text style={{ color: "#1B1406", fontSize: 10.5, fontWeight: "700" }}>الأكثر قيمة</Text>
          </View>
        ) : null}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 }}>
          <SparkIcon size={15} color={lite ? LITE_INK : colors.gold} />
          <Text style={{ flex: 1, color: colors.ink, fontSize: 14, fontWeight: "700" }}>{lite ? "آثار لايت" : "آثار+"}</Text>
        </View>
        <View style={{ flexDirection: "row", gap: 5, paddingTop: 4, marginBottom: 10 }}>
          {Icons.map((Icon, i) => (
            <View key={i} style={{ width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: soft }}>
              <Icon size={14} color={ink} />
            </View>
          ))}
        </View>
        {/* السعرُ والمدّةُ معاً (3.1.2) — من المتجر لا من الكود. */}
        <Text style={{ color: colors.ink, fontSize: 16, fontWeight: "700", writingDirection: "auto" }}>{monthly?.price ?? " "}</Text>
        <Text style={{ color: colors.muted, fontSize: 11, marginBottom: 10 }}>{monthly ? "كل شهر · وسنوي بخصم" : "شهري وسنوي"}</Text>
        <Pressable
          onPress={action.go}
          style={({ pressed }) => ({
            marginTop: "auto",
            height: 38,
            borderRadius: 10,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: action.quiet ? soft : lite ? LITE_INK : colors.clay,
            opacity: pressed ? 0.85 : 1,
          })}
        >
          <Text style={{ color: action.quiet ? ink : lite ? "#FFFFFF" : colors.onBrand, fontSize: 13, fontWeight: "700" }}>{action.label}</Text>
        </Pressable>
      </View>
    );
  };

  return <View style={{ flexDirection: "row", gap: 10, marginBottom: 22 }}>{[card(true), card(false)]}</View>;
}
