import { Linking, Platform, Pressable, View } from "react-native";
import * as StoreReview from "expo-store-review";
import { create } from "zustand";
import { Text } from "./type";
import { MediaImage } from "./media-image";
import type { Notices } from "../lib/notices";
import { colors } from "../theme/tokens";

type Card = NonNullable<Notices["rate"]>;

const useRateCard = create<{ card: Card | null }>(() => ({ card: null }));
/** يفتح بطاقةَ التقييم — من `lib/rate.ts` حين يحلّ موعدُ السؤال واللوحةُ فعّلتها. */
export const showRateCard = (card: Card | null) => useRateCard.setState({ card });

const APP_STORE_ID = "6814671198";

/** نافذةُ المتجر داخل التطبيق، وإلّا صفحةُ كتابة التقييم في المتجر. */
async function rateNow() {
  try {
    if ((await StoreReview.isAvailableAsync()) && (await StoreReview.hasAction())) {
      await StoreReview.requestReview();
      return;
    }
  } catch {
    // يرجع إلى رابط المتجر.
  }
  const url =
    Platform.OS === "ios"
      ? `itms-apps://apps.apple.com/app/id${APP_STORE_ID}?action=write-review`
      : StoreReview.storeUrl();
  if (url) void Linking.openURL(url).catch(() => undefined);
}

/**
 * بطاقةُ التقييم (القاعدة ٥٣٢) — **بقرار المالك**: صورةٌ وعنوانٌ ووصفٌ وزرّ من اللوحة،
 * والزرُّ يفتح نافذةَ تقييم المتجر لكلّ من ضغطه — لا سؤالَ يفرز الراضين (القاعدة ١٠٤ب).
 * طبقةٌ في الجذر لا `Modal` (القاعدة ١٧٣)، بهيئة بطاقة تنبيه المشرف.
 */
export function RateCard() {
  const card = useRateCard((state) => state.card);
  if (!card) return null;
  const close = () => showRateCard(null);
  return (
    <View
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 61,
        elevation: 61,
        backgroundColor: "rgba(14,26,36,.55)",
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 28,
      }}
    >
      <Pressable accessibilityLabel="إغلاق" onPress={close} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />
      <View style={{ width: "100%", maxWidth: 340, borderRadius: 24, backgroundColor: colors.card, overflow: "hidden" }}>
        {card.mediaId ? (
          <View style={{ aspectRatio: 4 / 3, backgroundColor: colors.paper }}>
            <MediaImage mediaId={card.mediaId} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
          </View>
        ) : null}
        <View style={{ padding: 22, gap: 8, alignItems: "center" }}>
          <Text style={{ color: colors.ink, fontSize: 19, fontWeight: "700", textAlign: "center" }}>{card.title}</Text>
          <Text style={{ color: colors.ink2, fontSize: 14, lineHeight: 24, textAlign: "center" }}>{card.text}</Text>
        </View>
        <Pressable
          onPress={() => {
            close();
            void rateNow();
          }}
          style={{ marginHorizontal: 18, marginBottom: 12, height: 48, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.clay }}
        >
          <Text style={{ color: colors.onBrand, fontSize: 15, fontWeight: "700" }}>{card.button}</Text>
        </Pressable>
        <Pressable onPress={close} style={{ height: 48, alignItems: "center", justifyContent: "center", borderTopWidth: 1, borderTopColor: colors.line }}>
          <Text style={{ color: colors.muted, fontSize: 14, fontWeight: "600" }}>لاحقاً</Text>
        </Pressable>
      </View>
    </View>
  );
}
